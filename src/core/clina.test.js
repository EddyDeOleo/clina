// Unit tests for the seal/refresh marker cleanup in src/core/clina.js.
//
// Regression context (take 2): after a Rovo seal-baseline, the issue panel
// showed VERIFIED and the issue reached Done, while the drift label still
// appeared to be present. Production evidence (Jira changelog + forge logs)
// showed the seal itself removes the label synchronously — the on-screen
// chip was a stale, already-loaded issue page. The same investigation found
// one real stale-marker path: refreshPageStatus computed VERIFIED (content
// reverted to the baseline hash) but returned without clearing the drift
// label/property, leaving them DRIFT indefinitely until the next seal.
// These tests pin: seal cleanup (both entry points share this core),
// previous-sealer cleanup, VERIFIED-refresh clearing, and DRIFT marking.
//
// Run with: npm test
import { describe, expect, it, vi, beforeEach } from 'vitest';

// In-memory Forge KVS + route tag, so the real core code runs unmocked.
const hoisted = vi.hoisted(() => ({ store: new Map() }));
vi.mock('@forge/kvs', () => ({
  kvs: {
    get: async (key) => hoisted.store.get(key),
    set: async (key, value) => { hoisted.store.set(key, value); },
    query: () => { throw new Error('kvs.query not used in these tests'); },
  },
  WhereConditions: { beginsWith: () => ({}) },
}));
vi.mock('@forge/api', () => ({
  default: {},
  route: (strings, ...values) => strings.map((s, i) => s + (values[i] ?? '')).join(''),
}));

import { sealBaseline, refreshPageStatus } from './clina.js';
import { setBaseline } from './store.js';
import { computePageHash } from './driftEngine.js';

const PAGE_ID = '6782977';
const GAMMA = '<p>Scratch probe content token GAMMA</p>';
const DELTA = '<p>Scratch probe content token DELTA</p>';

// Fake Jira: labels + drift property + comments per issue key.
function makeJira(seed = {}) {
  const issues = new Map();
  const ensure = (key) => {
    if (!issues.has(key)) issues.set(key, { labels: [], property: null, comments: [] });
    return issues.get(key);
  };
  for (const [key, labels] of Object.entries(seed)) ensure(key).labels = [...labels];
  const ok = (body) => ({ ok: true, status: 200, json: async () => body });
  const requestJira = async (path, options = {}) => {
    const keyMatch = String(path).match(/\/issue\/([^/?]+)/);
    const key = keyMatch && keyMatch[1];
    const issue = ensure(key);
    if (String(path).includes('/properties/clina-drift-status')) {
      issue.property = JSON.parse(options.body);
      return ok({});
    }
    if (String(path).endsWith('/comment')) {
      issue.comments.push(JSON.parse(options.body));
      return ok({});
    }
    if (options.method === 'PUT') {
      issue.labels = [...JSON.parse(options.body).fields.labels];
      return ok({});
    }
    return ok({ fields: { labels: [...issue.labels] } });
  };
  return { issues, ensure, requestJira };
}

// Fake Confluence page read: fixed storage body + version.
function makeConfluence(storage, versionNumber) {
  return async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      id: PAGE_ID,
      title: 'Scratch page',
      version: { number: versionNumber, authorId: 'user-1', createdAt: '2026-01-01T00:00:00.000Z' },
      body: { storage: { value: storage } },
    }),
  });
}

function seedBaseline(issueKey, storage, versionNumber) {
  return setBaseline({
    issueKey,
    pageId: PAGE_ID,
    versionNumber,
    hash: computePageHash(storage).hash,
    sealedBy: 'user-1',
    sealedAt: '2026-01-01T00:00:00.000Z',
    note: '',
    text: computePageHash(storage).normalizedText,
  });
}

beforeEach(() => {
  hoisted.store.clear();
});

describe('sealBaseline marker cleanup (shared by panel and Rovo action)', () => {
  it('removes the drift label and sets VERIFIED property on the sealing issue', async () => {
    const jira = makeJira({ 'TD-6': ['clina-demo', 'clina-drift-detected'] });
    await sealBaseline({
      issueKey: 'TD-6',
      pageIdOrUrl: PAGE_ID,
      note: '',
      actor: 'user-1',
      requestConfluence: makeConfluence(GAMMA, 3),
      requestJira: jira.requestJira,
    });
    const issue = jira.ensure('TD-6');
    expect(issue.labels).toEqual(['clina-demo']);
    expect(issue.property).toMatchObject({
      status: 'VERIFIED',
      pageId: PAGE_ID,
      baselineVersion: 3,
      currentVersion: 3,
    });
  });

  it('also clears the previous sealer when a different issue re-seals the page', async () => {
    await seedBaseline('TD-6', DELTA, 2);
    const jira = makeJira({
      'TD-6': ['clina-drift-detected'],
      'TD-4': ['clina-demo', 'clina-drift-detected'],
    });
    jira.ensure('TD-6').property = { status: 'DRIFT', pageId: PAGE_ID };
    await sealBaseline({
      issueKey: 'TD-4',
      pageIdOrUrl: PAGE_ID,
      note: '',
      actor: 'user-1',
      requestConfluence: makeConfluence(GAMMA, 3),
      requestJira: jira.requestJira,
    });
    expect(jira.ensure('TD-6').labels).toEqual([]);
    expect(jira.ensure('TD-6').property).toMatchObject({ status: 'VERIFIED' });
    expect(jira.ensure('TD-4').labels).toEqual(['clina-demo']);
    expect(jira.ensure('TD-4').property).toMatchObject({ status: 'VERIFIED' });
  });
});

describe('refreshPageStatus marker ensures', () => {
  it('VERIFIED refresh clears a stale drift label and DRIFT property', async () => {
    await seedBaseline('TD-6', GAMMA, 3);
    const jira = makeJira({ 'TD-6': ['clina-drift-detected'] });
    jira.ensure('TD-6').property = {
      status: 'DRIFT', pageId: PAGE_ID, baselineVersion: 3, currentVersion: 4,
    };
    // Content reverted to the sealed hash at a newer version (format bump).
    const record = await refreshPageStatus(PAGE_ID, {
      requestConfluence: makeConfluence(GAMMA, 5),
      requestJira: jira.requestJira,
    });
    expect(record.status).toBe('VERIFIED');
    expect(jira.ensure('TD-6').labels).toEqual([]);
    expect(jira.ensure('TD-6').property).toMatchObject({
      status: 'VERIFIED',
      pageId: PAGE_ID,
      baselineVersion: 3,
      currentVersion: 5,
    });
  });

  it('DRIFT refresh adds label + DRIFT property and comments once per episode', async () => {
    await seedBaseline('TD-6', GAMMA, 3);
    const jira = makeJira({ 'TD-6': ['clina-demo'] });
    const clients = {
      requestConfluence: makeConfluence(DELTA, 4),
      requestJira: jira.requestJira,
    };
    const first = await refreshPageStatus(PAGE_ID, clients);
    expect(first.status).toBe('DRIFT');
    expect(jira.ensure('TD-6').labels).toEqual(['clina-demo', 'clina-drift-detected']);
    expect(jira.ensure('TD-6').property).toMatchObject({ status: 'DRIFT', currentVersion: 4 });
    expect(jira.ensure('TD-6').comments).toHaveLength(1);
    // Same episode sighted again (duplicate trigger delivery): no new comment.
    await refreshPageStatus(PAGE_ID, clients);
    expect(jira.ensure('TD-6').comments).toHaveLength(1);
  });
});
