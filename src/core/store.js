// Clina storage layer: all Forge KVS access lives here and nowhere else.
//
// Key layout (all keys are plain strings; values are JSON-serialisable):
// - baseline:<pageId>  -> sealed baseline { issueKey, pageId, versionNumber,
//                            hash, sealedBy, sealedAt, note }
// - links:<issueKey>   -> array of pageId strings sealed against that issue
// - status:<pageId>    -> last background check { status, baselineVersion,
//                            currentVersion, changedAt, changedBy, checkedAt }
// - audit:<pageId>     -> append-only (capped) array of seal / drift /
//                            reverify events for the audit trail
//
// Why Forge KVS instead of Jira issue entity properties: the Confluence
// trigger must look a baseline up by pageId alone, without knowing the issue
// first. KVS gives direct key lookup from any entry point in the same
// installation (resolver, trigger, validator, actions). Entity properties
// would force a pageId -> issueKey index anyway, plus one REST call per
// issue, and the trigger would still need that index from somewhere else.
import { kvs, WhereConditions } from '@forge/kvs';

// The audit trail is append-only from the app's point of view: entries are
// never edited or deleted by normal flows, only appended. It is capped at
// AUDIT_CAP entries per page so a very chatty page cannot grow a value
// without bound (KVS bills writes and values have size limits).
const AUDIT_CAP = 50;

function baselineKey(pageId) {
  return `baseline:${pageId}`;
}

function linksKey(issueKey) {
  return `links:${issueKey}`;
}

function statusKey(pageId) {
  return `status:${pageId}`;
}

function auditKey(pageId) {
  return `audit:${pageId}`;
}

// Read the sealed baseline for a page, or undefined when none was sealed.
export async function getBaseline(pageId) {
  return kvs.get(baselineKey(pageId));
}

// Write (or overwrite on re-seal) the sealed baseline for a page.
export async function setBaseline(baseline) {
  await kvs.set(baselineKey(baseline.pageId), baseline);
  return baseline;
}

// Read the page IDs linked to an issue. Always returns an array.
export async function getLinkedPageIds(issueKey) {
  const stored = await kvs.get(linksKey(issueKey));
  return Array.isArray(stored) ? stored : [];
}

// Record that a page is linked to an issue (idempotent: no duplicates).
export async function addIssueLink(issueKey, pageId) {
  const current = await getLinkedPageIds(issueKey);
  if (!current.includes(pageId)) {
    current.push(pageId);
    await kvs.set(linksKey(issueKey), current);
  }
  return current;
}

// Background-refresher cache written by the Confluence trigger. The panel
// and validator recompute live and do not depend on this; it exists so the
// trigger's findings are visible even before anyone opens the issue.
export async function getCachedStatus(pageId) {
  return kvs.get(statusKey(pageId));
}

export async function setCachedStatus(pageId, statusRecord) {
  await kvs.set(statusKey(pageId), statusRecord);
  return statusRecord;
}

// Append one event to the page audit trail and enforce the cap by dropping
// the oldest entries. Returns the event that was stored.
export async function appendAuditEvent(pageId, event) {
  const key = auditKey(pageId);
  const stored = await kvs.get(key);
  const trail = Array.isArray(stored) ? stored : [];
  trail.push(event);
  while (trail.length > AUDIT_CAP) {
    trail.shift();
  }
  await kvs.set(key, trail);
  return event;
}

// Read the audit trail for a page. Always returns an array (possibly empty).
export async function getAuditTrail(pageId) {
  const stored = await kvs.get(auditKey(pageId));
  return Array.isArray(stored) ? stored : [];
}

// List every record whose key starts with a prefix, following KVS query
// cursors until exhausted (query page limit max is 100). Used by the
// privacy job to enumerate baseline/status/audit records by account ID;
// key-only filtering is the only condition KVS queries support.
export async function listByPrefix(prefix) {
  const out = [];
  let cursor;
  for (;;) {
    let query = kvs
      .query()
      .where('key', WhereConditions.beginsWith(prefix))
      .limit(100);
    if (cursor) {
      query = query.cursor(cursor);
    }
    const page = await query.getMany();
    for (const result of page.results || []) {
      out.push({ key: result.key, value: result.value });
    }
    if (!page.nextCursor) {
      break;
    }
    cursor = page.nextCursor;
  }
  return out;
}

// Raw single-key access for module-owned keys (the privacy throttle
// index). Kept here so ALL KVS access stays in the storage layer.
export async function getStoredValue(key) {
  return kvs.get(key);
}

export async function setStoredValue(key, value) {
  await kvs.set(key, value);
  return value;
}
