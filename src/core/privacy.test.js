// Unit tests for the privacy job core (src/core/privacy.js).
//
// The job is tested against an in-memory fake KVS and a fake
// reportPersonalData, covering: collection + oldest-timestamp semantics,
// 7-day throttle, closed-account anonymization across baseline/status/
// audit records, 'updated' refresh, batching passthrough (>90 accounts in
// one call — the Forge helper batches internally), and idempotency.
import { describe, it, expect, vi } from 'vitest';
import {
  DELETED_ACCOUNT,
  collectAccounts,
  dueAccounts,
  anonymizeAccount,
  runPrivacyJob,
} from './privacy.js';

const NOW = '2026-12-16T00:00:00.000Z';

// In-memory storage fake. listByPrefix deep-clones values so tests catch
// accidental aliasing (real KVS returns fresh copies).
function fakeStore(seed = {}) {
  const data = new Map(Object.entries(seed));
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  return {
    data,
    listByPrefix: async (prefix) =>
      [...data.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => ({ key, value: clone(value) })),
    getValue: async (key) => clone(data.get(key)),
    setValue: async (key, value) => {
      data.set(key, clone(value));
    },
  };
}

function seededStore() {
  return fakeStore({
    'baseline:111': {
      issueKey: 'TD-2', pageId: '111', versionNumber: 1, hash: 'abc123',
      sealedBy: 'acct-a', sealedAt: '2026-12-01T10:00:00.000Z', note: '', text: 'x',
    },
    'baseline:222': {
      issueKey: 'TD-3', pageId: '222', versionNumber: 2, hash: 'def456',
      sealedBy: 'acct-b', sealedAt: '2026-12-05T10:00:00.000Z', note: '', text: 'y',
    },
    'status:111': {
      status: 'DRIFT', baselineVersion: 1, currentVersion: 2,
      changedAt: '2026-12-03T10:00:00.000Z', changedBy: 'acct-a', checkedAt: '2026-12-03T10:01:00.000Z',
    },
    'audit:111': [
      { ts: '2026-12-01T10:00:00.000Z', event: 'sealed', actor: 'acct-a', detail: 'Sealed v1…' },
      { ts: '2026-12-04T10:00:00.000Z', event: 'drift', actor: 'app', detail: 'Drift v1 -> v2.' },
      { ts: '2026-12-02T10:00:00.000Z', event: 'sealed', actor: 'acct-a', detail: 'Earlier event.' },
    ],
    'audit:222': [
      { ts: '2026-12-05T10:00:00.000Z', event: 'sealed', actor: 'acct-b', detail: 'Sealed v2…' },
    ],
  });
}

const noVerdicts = async () => [];

describe('collectAccounts', () => {
  it('collects unique accounts with the oldest timestamp, skipping app/unknown/placeholder', async () => {
    const store = seededStore();
    store.data.set('status:333', { changedBy: 'unknown', changedAt: '2026-12-01T00:00:00.000Z' });
    store.data.set('baseline:444', { sealedBy: DELETED_ACCOUNT, sealedAt: '2026-12-01T00:00:00.000Z' });
    const accounts = await collectAccounts(store.listByPrefix);
    expect([...accounts.keys()].sort()).toEqual(['acct-a', 'acct-b']);
    // acct-a: sealed 12-01 (baseline + audit) is older than status 12-03.
    expect(accounts.get('acct-a')).toBe('2026-12-01T10:00:00.000Z');
    expect(accounts.get('acct-b')).toBe('2026-12-05T10:00:00.000Z');
  });
});

describe('dueAccounts (7-day throttle)', () => {
  it('reports never-reported accounts with their oldest timestamp', () => {
    const oldest = new Map([['acct-a', '2026-12-01T00:00:00.000Z']]);
    expect(dueAccounts(oldest, {}, NOW)).toEqual([
      { accountId: 'acct-a', updatedAt: '2026-12-01T00:00:00.000Z' },
    ]);
  });

  it('skips accounts reported within the cycle; includes them after', () => {
    const oldest = new Map([['acct-a', '2026-12-01T00:00:00.000Z']]);
    expect(dueAccounts(oldest, { 'acct-a': { lastReportedAt: '2026-12-13T00:00:00.000Z' } }, NOW)).toEqual([]);
    expect(dueAccounts(oldest, { 'acct-a': { lastReportedAt: '2026-12-08T00:00:00.000Z' } }, NOW)).toHaveLength(1);
  });

  it('uses the refresh timestamp as updatedAt after an update verdict', () => {
    const oldest = new Map([['acct-a', '2026-12-01T00:00:00.000Z']]);
    const index = { 'acct-a': { refreshedAt: '2026-12-10T00:00:00.000Z', lastReportedAt: '2026-12-01T00:00:00.000Z' } };
    expect(dueAccounts(oldest, index, NOW)).toEqual([
      { accountId: 'acct-a', updatedAt: '2026-12-10T00:00:00.000Z' },
    ]);
  });
});

describe('anonymizeAccount', () => {
  it('replaces the account everywhere and keeps hash/versions/timestamps', async () => {
    const store = seededStore();
    const rewritten = await anonymizeAccount(store.listByPrefix, store.setValue, 'acct-a');
    expect(rewritten).toBe(3); // baseline:111, status:111, audit:111
    const baseline = store.data.get('baseline:111');
    expect(baseline.sealedBy).toBe(DELETED_ACCOUNT);
    expect(baseline.hash).toBe('abc123');
    expect(baseline.versionNumber).toBe(1);
    expect(baseline.sealedAt).toBe('2026-12-01T10:00:00.000Z');
    expect(store.data.get('status:111').changedBy).toBe(DELETED_ACCOUNT);
    expect(store.data.get('status:111').currentVersion).toBe(2);
    const audit = store.data.get('audit:111');
    expect(audit.map((e) => e.actor)).toEqual([DELETED_ACCOUNT, 'app', DELETED_ACCOUNT]);
    // Other accounts untouched.
    expect(store.data.get('baseline:222').sealedBy).toBe('acct-b');
    expect(store.data.get('audit:222')[0].actor).toBe('acct-b');
    // Idempotent: second call rewrites nothing.
    expect(await anonymizeAccount(store.listByPrefix, store.setValue, 'acct-a')).toBe(0);
  });
});

describe('runPrivacyJob', () => {
  it('reports due accounts once, stamps the throttle index, and logs the verdict line', async () => {
    const store = seededStore();
    const report = vi.fn(async (accounts) => {
      expect(accounts.map((a) => a.accountId).sort()).toEqual(['acct-a', 'acct-b']);
      return [];
    });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const summary = await runPrivacyJob({ ...store, reportPersonalData: report, nowIso: NOW });
    expect(summary).toEqual({ reported: 2, closed: 0, updated: 0 });
    expect(report).toHaveBeenCalledTimes(1);
    const index = store.data.get('privacy:index');
    expect(index['acct-a'].lastReportedAt).toBe(NOW);
    expect(index['acct-b'].lastReportedAt).toBe(NOW);
    expect(log.mock.calls.some((c) => String(c[0]).includes('[clina] privacy job: 2 accounts reported, 0 closed, 0 updated.'))).toBe(true);
    log.mockRestore();
  });

  it('applies closed (anonymize + index removal) and updated (refresh stamp)', async () => {
    const store = seededStore();
    const report = async () => [
      { accountId: 'acct-a', status: 'closed' },
      { accountId: 'acct-b', status: 'updated' },
    ];
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const summary = await runPrivacyJob({ ...store, reportPersonalData: report, nowIso: NOW });
    expect(summary).toEqual({ reported: 2, closed: 1, updated: 1 });
    expect(store.data.get('baseline:111').sealedBy).toBe(DELETED_ACCOUNT);
    expect(store.data.get('status:111').changedBy).toBe(DELETED_ACCOUNT);
    expect(store.data.get('audit:111').every((e) => e.actor !== 'acct-a')).toBe(true);
    const index = store.data.get('privacy:index');
    expect(index['acct-a']).toBeUndefined();
    expect(index['acct-b']).toEqual({ refreshedAt: NOW, lastReportedAt: NOW });
    console.log.mockRestore();
  });

  it('sends >90 accounts in a single call (helper batches internally)', async () => {
    const seed = {};
    for (let i = 0; i < 150; i += 1) {
      seed[`baseline:${1000 + i}`] = {
        sealedBy: `acct-${i}`, sealedAt: '2026-12-01T00:00:00.000Z', hash: 'h', versionNumber: 1,
      };
    }
    const store = fakeStore(seed);
    const report = vi.fn(noVerdicts);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const summary = await runPrivacyJob({ ...store, reportPersonalData: report, nowIso: NOW });
    expect(summary.reported).toBe(150);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0][0]).toHaveLength(150);
    console.log.mockRestore();
  });

  it('is idempotent: a second run inside the cycle reports nothing and rewrites nothing', async () => {
    const store = seededStore();
    const report = vi.fn(async () => [{ accountId: 'acct-a', status: 'closed' }]);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await runPrivacyJob({ ...store, reportPersonalData: report, nowIso: NOW });
    const before = JSON.stringify([...store.data.entries()]);
    const summary2 = await runPrivacyJob({ ...store, reportPersonalData: report, nowIso: NOW });
    expect(summary2).toEqual({ reported: 0, closed: 0, updated: 0 });
    expect(report).toHaveBeenCalledTimes(1); // not called again
    expect(JSON.stringify([...store.data.entries()])).toBe(before);
    console.log.mockRestore();
  });

  it('never throws when reporting fails, and does not stamp the index', async () => {
    const store = seededStore();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const summary = await runPrivacyJob({
      ...store,
      reportPersonalData: async () => { throw new Error('503 unavailable'); },
      nowIso: NOW,
    });
    expect(summary).toEqual({ reported: 0, closed: 0, updated: 0 });
    expect(store.data.get('privacy:index')).toBeUndefined();
    console.log.mockRestore();
    console.error.mockRestore();
  });
});
