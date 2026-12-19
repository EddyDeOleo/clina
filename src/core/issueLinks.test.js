// Unit tests for the issuelinks extractor (pure function, no network).
//
// Run with: npm test
//
// Contract:
// - outward + inward links -> { key, summary, type } in payload order
// - duplicate keys collapse to the first occurrence
// - missing issuelinks / malformed entries -> skipped, never throws
import { describe, expect, it } from 'vitest';
import { extractLinkedIssues } from './issueLinks.js';

describe('extractLinkedIssues', () => {
  it('extracts outward and inward links with summary and type', () => {
    const issue = {
      fields: {
        issuelinks: [
          {
            type: { name: 'Relates' },
            outwardIssue: { key: 'TD-1', fields: { summary: 'Epic: alarm reqs' } },
          },
          {
            type: { name: 'Blocks' },
            inwardIssue: { key: 'TD-9', fields: { summary: 'Blocker task' } },
          },
        ],
      },
    };
    expect(extractLinkedIssues(issue)).toEqual([
      { key: 'TD-1', summary: 'Epic: alarm reqs', type: 'Relates' },
      { key: 'TD-9', summary: 'Blocker task', type: 'Blocks' },
    ]);
  });

  it('de-duplicates repeated keys, keeping the first occurrence', () => {
    const issue = {
      fields: {
        issuelinks: [
          { outwardIssue: { key: 'TD-1', fields: { summary: 'first' } } },
          { inwardIssue: { key: 'TD-1', fields: { summary: 'second' } } },
        ],
      },
    };
    expect(extractLinkedIssues(issue)).toEqual([
      { key: 'TD-1', summary: 'first', type: '' },
    ]);
  });

  it('returns [] when issuelinks is absent or malformed', () => {
    expect(extractLinkedIssues({ fields: {} })).toEqual([]);
    expect(extractLinkedIssues({})).toEqual([]);
    expect(extractLinkedIssues(null)).toEqual([]);
    expect(extractLinkedIssues(undefined)).toEqual([]);
    expect(extractLinkedIssues({ fields: { issuelinks: 'nope' } })).toEqual([]);
  });

  it('skips malformed entries and tolerates a missing summary', () => {
    const issue = {
      fields: {
        issuelinks: [
          null,
          'junk',
          {},
          { outwardIssue: { fields: { summary: 'no key' } } },
          { outwardIssue: { key: 'TD-2' } },
        ],
      },
    };
    expect(extractLinkedIssues(issue)).toEqual([
      { key: 'TD-2', summary: '', type: '' },
    ]);
  });
});
