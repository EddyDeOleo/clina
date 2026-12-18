// Unit tests for the closure validator handler (src/closureValidator.js).
//
// Regression context (Track B anomaly): production verdict logs once named
// TD-1 while TD-2 was being transitioned in browser automation. Root cause
// was the automation clicking TD-1's inline linked-item status dropdown —
// the validator itself always evaluates and logs args.issue.key (the docs
// payload: issue = { id, key } of the work item being transitioned). These
// tests pin that contract: two issues linked to the SAME page must be
// judged by their own key, never each other's.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Fake live-status core: verdicts keyed by issue key, so the test proves
// the handler passes args.issue.key through untouched.
const liveByKey = new Map();
vi.mock('./core/clina.js', () => ({
  STATUS_DRIFT: 'DRIFT',
  getLiveStatus: vi.fn(async (issueKey) => liveByKey.get(issueKey)),
}));
vi.mock('@forge/api', () => ({
  default: { asApp: () => ({ requestConfluence: vi.fn(), requestJira: vi.fn() }) },
}));

import { validate } from './closureValidator.js';

const drifted = (pageId, baselineVersion, currentVersion) => ({
  status: 'DRIFT',
  pages: [{ pageId, pageStatus: 'DRIFT', baselineVersion, currentVersion }],
});

beforeEach(() => {
  liveByKey.clear();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('closureValidator.validate', () => {
  it('blocks TD-2 on drift and logs TD-2 (not another issue on the same page)', async () => {
    liveByKey.set('TD-2', drifted('4718594', 2, 3));
    liveByKey.set('TD-3', { status: 'VERIFIED', pages: [{ pageId: '4718594', pageStatus: 'VERIFIED' }] });
    const result = await validate({ issue: { id: '100', key: 'TD-2' } });
    expect(result.result).toBe(false);
    expect(result.errorMessage).toContain('page 4718594 (v2 -> v3)');
    const verdict = console.log.mock.calls.map((c) => String(c[0])).find((l) => l.includes('validator verdict'));
    expect(verdict).toContain('for TD-2: DRIFT');
  });

  it('allows TD-3 on the same page when TD-3 itself is verified', async () => {
    liveByKey.set('TD-2', drifted('4718594', 2, 3));
    liveByKey.set('TD-3', { status: 'VERIFIED', pages: [{ pageId: '4718594', pageStatus: 'VERIFIED' }] });
    const result = await validate({ issue: { id: '101', key: 'TD-3' } });
    expect(result).toEqual({ result: true });
    const verdict = console.log.mock.calls.map((c) => String(c[0])).find((l) => l.includes('validator verdict'));
    expect(verdict).toContain('for TD-3: VERIFIED');
  });

  it('allows UNSEALED issues (validator guards sealed content only)', async () => {
    liveByKey.set('TD-4', { status: 'UNSEALED', pages: [] });
    const result = await validate({ issue: { id: '102', key: 'TD-4' } });
    expect(result).toEqual({ result: true });
  });

  it('fails open when the live check throws', async () => {
    const { getLiveStatus } = await import('./core/clina.js');
    getLiveStatus.mockRejectedValueOnce(new Error('Confluence 503'));
    const result = await validate({ issue: { id: '103', key: 'TD-2' } });
    expect(result).toEqual({ result: true });
  });

  it('allows when no issue key is present', async () => {
    const result = await validate({ issue: {} });
    expect(result).toEqual({ result: true });
  });
});
