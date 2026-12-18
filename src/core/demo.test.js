// Unit tests for the demo seeder's pure helpers (no network).
//
// Run with: npm test
//
// The contract under test:
// - validateDemoInputs accepts a space ID or page URL + project key and
//   rejects empty/garbage input before any API call happens.
// - buildDemoPageStorage is English storage-format HTML carrying the
//   REQ-ALARM-001 marker and requirement lines.
// - DEMO_ISSUES has exactly one epic plus implementation/test/risk, with
//   unique summaries (summary equality is the idempotency key) and no
//   forbidden compliance wording.
import { describe, expect, it } from 'vitest';
import {
  DEMO_ISSUES,
  DEMO_PAGE_TITLE,
  buildDemoPageStorage,
  errorText,
  pageWebUrl,
  resolveIssueTypes,
  validateDemoInputs,
} from './demo.js';

describe('validateDemoInputs', () => {
  it('accepts a numeric space ID and uppercases the project key', () => {
    const result = validateDemoInputs(' 12345 ', 'plat');
    expect(result).toEqual({ spaceInput: '12345', projectKey: 'PLAT' });
  });

  it('accepts a page URL as the space reference', () => {
    const url = 'https://x.atlassian.net/wiki/spaces/ITO/pages/3571713/Title';
    expect(validateDemoInputs(url, 'PLAT').spaceInput).toBe(url);
  });

  it('rejects empty space input', () => {
    expect(() => validateDemoInputs('', 'PLAT')).toThrow(/space ID/i);
    expect(() => validateDemoInputs(null, 'PLAT')).toThrow(/space ID/i);
  });

  it('rejects invalid project keys', () => {
    expect(() => validateDemoInputs('123', '')).toThrow(/project key/i);
    expect(() => validateDemoInputs('123', '1PLAT')).toThrow(/project key/i);
    expect(() => validateDemoInputs('123', 'P L A T')).toThrow(/project key/i);
  });
});

describe('buildDemoPageStorage', () => {
  it('contains the marker, requirement lines and judge guidance', () => {
    const html = buildDemoPageStorage();
    expect(html).toContain('REQ-ALARM-001.1');
    expect(html).toContain('REQ-ALARM-001.4');
    expect(html).toContain('500 events');
    expect(html).toContain('<h2>');
    expect(html).toContain('<p>');
  });

  it('never uses compliant or certified wording', () => {
    const html = buildDemoPageStorage().toLowerCase();
    expect(html).not.toContain('compliant');
    expect(html).not.toContain('certified');
  });
});

describe('errorText', () => {
  const fake = (status, body) => ({ status, json: async () => body });

  it('reads Jira-shaped errors', async () => {
    const text = await errorText(
      fake(400, { errorMessages: ['bad field'], errors: { summary: 'required' } }),
      'fallback'
    );
    expect(text).toContain('bad field');
    expect(text).toContain('summary: required');
  });

  it('reads Confluence-shaped errors without [object Object]', async () => {
    const text = await errorText(
      fake(400, { message: { key: 'already exists' }, errors: ['duplicate title'] }),
      'fallback'
    );
    expect(text).not.toContain('[object Object]');
    expect(text).toContain('already exists');
    expect(text).toContain('duplicate title');
  });

  it('falls back to status when the body has no message', async () => {
    const text = await errorText(fake(503, {}), 'service down');
    expect(text).toBe('service down (HTTP 503)');
  });
});

describe('pageWebUrl', () => {
  it('keeps absolute webui as-is', () => {
    expect(pageWebUrl({ _links: { webui: 'https://s.atlassian.net/wiki/x' } })).toBe(
      'https://s.atlassian.net/wiki/x'
    );
  });

  it('joins relative webui with the page base', () => {
    expect(
      pageWebUrl({ _links: { webui: '/spaces/MFS/pages/1', base: 'https://s.atlassian.net/' } })
    ).toBe('https://s.atlassian.net/spaces/MFS/pages/1');
  });

  it('joins relative webui with the collection fallback base', () => {
    expect(
      pageWebUrl({ _links: { webui: 'spaces/MFS/pages/1' } }, 'https://s.atlassian.net')
    ).toBe('https://s.atlassian.net/spaces/MFS/pages/1');
  });

  it('returns the relative path when no base exists anywhere', () => {
    expect(pageWebUrl({ _links: { webui: '/spaces/MFS/pages/1' } })).toBe('/spaces/MFS/pages/1');
  });
});

describe('resolveIssueTypes', () => {
  it('reads issueTypes (REST spelling) and picks Epic parent + Task child', () => {
    // Mirrors a fresh free site: Epic, Subtask, Task, Idea, Item, Request —
    // notably no Story, which broke the seeder before the fix.
    const project = {
      issueTypes: [
        { name: 'Epic', subtask: false },
        { name: 'Subtask', subtask: true },
        { name: 'Task', subtask: false },
        { name: 'Idea', subtask: false },
        { name: 'Item', subtask: false },
        { name: 'Request', subtask: false },
      ],
    };
    const resolved = resolveIssueTypes(project);
    expect(resolved.parentType).toBe('Epic');
    expect(resolved.childType).toBe('Task');
  });

  it('falls back to Story child when Task is absent but Story exists', () => {
    const project = {
      issueTypes: [
        { name: 'Epic', subtask: false },
        { name: 'Story', subtask: false },
      ],
    };
    const resolved = resolveIssueTypes(project);
    expect(resolved.parentType).toBe('Epic');
    expect(resolved.childType).toBe('Story');
  });

  it('honors the legacy issuetypes spelling', () => {
    const project = {
      issuetypes: [
        { name: 'Story', subtask: false },
        { name: 'Bug', subtask: false },
      ],
    };
    const resolved = resolveIssueTypes(project);
    expect(resolved.parentType).toBe('Story');
    expect(resolved.childType).toBe('Story');
  });

  it('defaults to Task/Task when no types are reported', () => {
    expect(resolveIssueTypes({}).parentType).toBe('Task');
    expect(resolveIssueTypes({}).childType).toBe('Task');
    expect(resolveIssueTypes(null).childType).toBe('Task');
  });

  it('never picks a subtask type', () => {
    const project = {
      issueTypes: [
        { name: 'Subtask', subtask: true },
        { name: 'Idea', subtask: false },
      ],
    };
    const resolved = resolveIssueTypes(project);
    expect(resolved.parentType).toBe('Idea');
    expect(resolved.childType).toBe('Idea');
  });
});

describe('DEMO_ISSUES', () => {
  it('is one epic plus implementation, test and risk, in order', () => {
    expect(DEMO_ISSUES.map((issue) => issue.role)).toEqual([
      'epic',
      'implementation',
      'test',
      'risk',
    ]);
  });

  it('summaries are unique and carry the marker (idempotency keys)', () => {
    const summaries = DEMO_ISSUES.map((issue) => issue.summary);
    expect(new Set(summaries).size).toBe(summaries.length);
    for (const summary of summaries) {
      expect(summary).toContain(DEMO_PAGE_TITLE.split('(')[1].replace(')', ''));
    }
  });
});
