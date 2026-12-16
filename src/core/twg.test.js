// Unit tests for the TWG client wrapper (no network: mock request function).
//
// Run with: npm test
//
// The contract under test:
// - data + no errors            -> returns data
// - errors present              -> throws with messages verbatim (even on HTTP 200)
// - missing data                -> throws with the silent-scope hint
// - transient HTTP (429/5xx)    -> retries, then succeeds or throws
import { describe, expect, it } from 'vitest';
import {
  edgesToNodes,
  executeTwg,
  idFromAri,
  issueAri,
  pageAri,
  userAri,
} from './twg.js';

function mockResponse(status, json) {
  return { status, json: async () => json };
}

describe('ARI builders', () => {
  it('builds page, issue and user ARIs in canonical form', () => {
    expect(pageAri('cloud-1', '3571713')).toBe('ari:cloud:confluence:cloud-1:page/3571713');
    expect(issueAri('cloud-1', '10001')).toBe('ari:cloud:jira:cloud-1:issue/10001');
    expect(userAri('abc')).toBe('ari:cloud:identity::user/abc');
  });

  it('extracts trailing IDs from ARIs', () => {
    expect(idFromAri('ari:cloud:confluence:c:page/3571713')).toBe('3571713');
    expect(idFromAri(null)).toBe(null);
  });
});

describe('executeTwg', () => {
  it('returns data when there are no errors', async () => {
    const fake = async () => mockResponse(200, { data: { confluencePageContributors: { edges: [] } } });
    const data = await executeTwg(fake, 'pageContributors', { id: 'x' });
    expect(data.confluencePageContributors.edges).toEqual([]);
  });

  it('throws with verbatim messages when errors are present on HTTP 200', async () => {
    const fake = async () =>
      mockResponse(200, { data: null, errors: [{ message: 'scope missing' }, { message: 'nope' }] });
    await expect(executeTwg(fake, 'pageContributors', { id: 'x' })).rejects.toThrow(
      'TWG query clina_pageContributors failed: scope missing | nope'
    );
  });

  it('throws a scope hint when data is missing entirely', async () => {
    const fake = async () => mockResponse(200, {});
    await expect(executeTwg(fake, 'pageContributors', { id: 'x' })).rejects.toThrow(
      /read:graph/
    );
  });

  it('retries transient statuses and then succeeds', async () => {
    let calls = 0;
    const fake = async () => {
      calls += 1;
      if (calls < 3) {
        return mockResponse(429, {});
      }
      return mockResponse(200, { data: { ok: true } });
    };
    const data = await executeTwg(fake, 'pageContributors', { id: 'x' });
    expect(data).toEqual({ ok: true });
    expect(calls).toBe(3);
  });

  it('throws after exhausting retries', async () => {
    const fake = async () => mockResponse(503, {});
    await expect(executeTwg(fake, 'pageContributors', { id: 'x' })).rejects.toThrow(
      /failed after 3 attempts/
    );
  });

  it('rejects unknown query keys without calling', async () => {
    let calls = 0;
    const fake = async () => {
      calls += 1;
      return mockResponse(200, { data: {} });
    };
    await expect(executeTwg(fake, 'nope', {})).rejects.toThrow('Unknown TWG query key');
    expect(calls).toBe(0);
  });
});

describe('edgesToNodes', () => {
  it('unwraps nodes and hasNextPage', () => {
    const data = {
      confluencePageContributors: {
        edges: [{ node: { accountId: 'a' } }, { node: null }, {}],
        pageInfo: { hasNextPage: true },
      },
    };
    expect(edgesToNodes(data, 'confluencePageContributors')).toEqual({
      nodes: [{ accountId: 'a' }],
      hasNextPage: true,
    });
  });

  it('treats missing connections as empty (valid, not an error)', () => {
    expect(edgesToNodes({}, 'confluencePageContributors')).toEqual({ nodes: [], hasNextPage: false });
    expect(edgesToNodes(null, 'confluencePageContributors')).toEqual({ nodes: [], hasNextPage: false });
  });
});
