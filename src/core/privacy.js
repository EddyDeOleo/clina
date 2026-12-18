// Clina privacy job core: Personal Data Reporting for stored account IDs.
//
// Why this exists (Atlassian user privacy guide): Clina stores Atlassian
// account IDs in Forge KVS — `sealedBy` on baselines, `changedBy` on the
// cached page status, and `actor` in audit events. The guide requires apps
// that store personal data to periodically report every stored account ID
// via the Personal data reporting API (Forge: privacy.reportPersonalData
// from @forge/api, scope report:personal-data). Atlassian answers per
// account with 'closed' (account deleted: erase our copy) or 'updated'
// (account data changed: re-read fresh data). The default reporting cycle
// is 7 days per account, so a daily scheduled job may only re-report an
// account once 7 days have passed since its last report.
//
// What the job does, in order:
// 1. Scan KVS (baseline:*, status:*, audit:*) and collect every unique
//    account ID with the OLDEST timestamp we hold for it (the guide: the
//    age sent must correspond to the oldest retrieval).
// 2. Drop accounts reported within the last 7 days (throttle index kept
//    under the `privacy:index` KVS key by this module only).
// 3. Report the due accounts in ONE reportPersonalData call — the Forge
//    helper itself batches requests over 90 accounts.
// 4. Apply verdicts: 'closed' anonymizes the account everywhere (the ID
//    becomes the fixed placeholder 'deleted-account'; hashes, versions
//    and timestamps stay so the audit trail remains valid) and removes
//    its throttle-index entry; 'updated' records a refresh timestamp
//    (we store no names or emails, so there is nothing else to refresh)
//    and uses it as the reported age next cycle.
// 5. Log one verdict line and persist the throttle index.
//
// Everything is injected (listByPrefix/getValue/setValue/report fn/clock)
// so the logic is unit-testable without Forge mocks. The job never throws:
// a scheduled trigger error is swallowed by the platform, so failures are
// logged loudly here and simply retried next run (idempotent by design).

// Fixed placeholder written in place of a closed account's ID. Kept
// constant so anonymization is idempotent and greppable in storage.
export const DELETED_ACCOUNT = 'deleted-account';

// IDs that must never be reported: background flows ('app'), the Jira
// 'unknown' sentinel (guide: never store/report it), our own placeholder,
// and empty values.
const SKIP_IDS = new Set(['', 'app', 'unknown', DELETED_ACCOUNT]);

// Per-account reporting floor from the privacy guide (default 7-day cycle).
const REPORT_CYCLE_MS = 7 * 24 * 60 * 60 * 1000;

// KVS key holding the throttle index: { accountId: { lastReportedAt, refreshedAt } }.
// Written and read only by this module.
export const PRIVACY_INDEX_KEY = 'privacy:index';

// Storage prefixes that can hold account IDs (see store.js key layout).
const SCAN_PREFIXES = ['baseline:', 'status:', 'audit:'];

// True when an ID is a real Atlassian account worth reporting.
function isReportable(accountId) {
  return typeof accountId === 'string' && !SKIP_IDS.has(accountId);
}

// Earlier of two ISO timestamps (string compare is safe for ISO-8601 UTC).
function older(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return a < b ? a : b;
}

// Scan all account-bearing records and return Map accountId -> oldest
// timestamp (ISO string) we hold for that account.
export async function collectAccounts(listByPrefix) {
  const oldest = new Map();
  const note = (accountId, ts) => {
    if (!isReportable(accountId) || !ts) return;
    oldest.set(accountId, older(oldest.get(accountId) || null, ts));
  };
  for (const prefix of SCAN_PREFIXES) {
    const records = await listByPrefix(prefix);
    for (const { value } of records || []) {
      if (!value || typeof value !== 'object') continue;
      if (prefix === 'baseline:') {
        note(value.sealedBy, value.sealedAt);
      } else if (prefix === 'status:') {
        note(value.changedBy, value.changedAt);
      } else if (Array.isArray(value)) {
        for (const event of value) {
          if (event && typeof event === 'object') note(event.actor, event.ts);
        }
      }
    }
  }
  return oldest;
}

// Pick the accounts due for a report now: never reported, or last reported
// at least one cycle ago. Returns [{ accountId, updatedAt }] where
// updatedAt is the refresh timestamp when one exists, else the oldest
// stored timestamp (the age semantics the guide requires).
export function dueAccounts(oldestByAccount, index, nowIso) {
  const nowMs = Date.parse(nowIso);
  const due = [];
  for (const [accountId, oldestAt] of oldestByAccount.entries()) {
    const entry = index[accountId] || {};
    const lastMs = entry.lastReportedAt ? Date.parse(entry.lastReportedAt) : NaN;
    if (!Number.isNaN(lastMs) && nowMs - lastMs < REPORT_CYCLE_MS) {
      continue; // Reported this cycle already; guide forbids reporting sooner.
    }
    due.push({ accountId, updatedAt: entry.refreshedAt || oldestAt });
  }
  return due;
}

// Replace one account ID with the placeholder in every record that holds
// it. Hashes, versions and timestamps are preserved untouched. Returns
// the number of records rewritten. Idempotent: after anonymization the
// placeholder ID no longer matches, so a second call rewrites nothing.
export async function anonymizeAccount(listByPrefix, setValue, accountId) {
  let rewritten = 0;
  for (const prefix of SCAN_PREFIXES) {
    const records = await listByPrefix(prefix);
    for (const { key, value } of records || []) {
      if (!value || typeof value !== 'object') continue;
      let changed = false;
      if (prefix === 'baseline:' && value.sealedBy === accountId) {
        value.sealedBy = DELETED_ACCOUNT;
        changed = true;
      } else if (prefix === 'status:' && value.changedBy === accountId) {
        value.changedBy = DELETED_ACCOUNT;
        changed = true;
      } else if (Array.isArray(value)) {
        for (const event of value) {
          if (event && typeof event === 'object' && event.actor === accountId) {
            event.actor = DELETED_ACCOUNT;
            changed = true;
          }
        }
      }
      if (changed) {
        await setValue(key, value);
        rewritten += 1;
      }
    }
  }
  return rewritten;
}

// One full privacy job run. Adapters:
// - listByPrefix(prefix) -> Promise<[{ key, value }]>
// - getValue(key) -> Promise<value|undefined>, setValue(key, value)
// - reportPersonalData([{ accountId, updatedAt }]) -> Promise<[{ accountId, status }]>
// - nowIso: current timestamp (injected clock for tests)
// Returns a summary { reported, closed, updated }. Never throws.
export async function runPrivacyJob(adapters) {
  const { listByPrefix, getValue, setValue, reportPersonalData } = adapters;
  const nowIso = adapters.nowIso || new Date().toISOString();
  let reported = 0;
  let closed = 0;
  let updated = 0;
  try {
    const oldestByAccount = await collectAccounts(listByPrefix);
    const storedIndex = await getValue(PRIVACY_INDEX_KEY);
    const index =
      storedIndex && typeof storedIndex === 'object' && !Array.isArray(storedIndex)
        ? storedIndex
        : {};
    const due = dueAccounts(oldestByAccount, index, nowIso);
    if (due.length > 0) {
      // One call for all due accounts: the Forge helper batches >90 itself.
      const verdicts = (await reportPersonalData(due)) || [];
      const byAccount = new Map(verdicts.map((v) => [v.accountId, v.status]));
      for (const { accountId } of due) {
        reported += 1;
        const status = byAccount.get(accountId);
        if (status === 'closed') {
          closed += 1;
          await anonymizeAccount(listByPrefix, setValue, accountId);
          delete index[accountId];
        } else if (status === 'updated') {
          updated += 1;
          // We store no names/emails to refresh; record the refresh time
          // and report from it next cycle.
          index[accountId] = { ...(index[accountId] || {}), refreshedAt: nowIso, lastReportedAt: nowIso };
        } else {
          // No action required (204-style silence): still stamp the report
          // time so the 7-day throttle applies.
          index[accountId] = { ...(index[accountId] || {}), lastReportedAt: nowIso };
        }
      }
      await setValue(PRIVACY_INDEX_KEY, index);
    }
  } catch (error) {
    // Fail soft per phase design: log and end; next scheduled run retries.
    // Throttle index is only persisted after successful reporting, so a
    // failed report is never mistaken for a completed one.
    console.error(`[clina] privacy job error: ${error && error.message ? error.message : error}`);
  }
  console.log(`[clina] privacy job: ${reported} accounts reported, ${closed} closed, ${updated} updated.`);
  return { reported, closed, updated };
}
