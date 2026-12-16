// Unit tests for the Clina drift engine (pure functions only, no Forge mocks).
//
// Run with: npm test   (which runs `vitest run` from the app root)
//
// The contract under test:
// - Whitespace-only and formatting-only edits MUST produce the same hash
//   (no false drift for auditors).
// - Any real text change MUST produce a different hash (no missed drift).
import { describe, expect, it } from 'vitest';
import {
  computePageHash,
  decodeEntities,
  extractPageId,
  hashesMatch,
  normalizeStorageToText,
  sha256Hex,
  summarizeWordDiff,
} from './driftEngine.js';

describe('normalizeStorageToText', () => {
  it('strips tags but keeps words separated', () => {
    expect(normalizeStorageToText('<p>Hello</p><p>world</p>')).toBe('Hello world');
  });

  it('collapses whitespace, tabs and newlines', () => {
    expect(normalizeStorageToText('  Hello\t\n  world  ')).toBe('Hello world');
  });

  it('drops XML comments', () => {
    expect(normalizeStorageToText('Hello<!-- a comment -->world')).toBe('Hello world');
  });

  it('handles null, undefined and empty input without throwing', () => {
    expect(normalizeStorageToText(null)).toBe('');
    expect(normalizeStorageToText(undefined)).toBe('');
    expect(normalizeStorageToText('')).toBe('');
  });
});

describe('decodeEntities', () => {
  it('decodes named entities Confluence emits', () => {
    expect(decodeEntities('fish &amp; chips &lt;tag&gt;')).toBe('fish & chips <tag>');
  });

  it('decodes decimal and hexadecimal numeric references', () => {
    expect(decodeEntities('A&#38;B&#x26;C')).toBe('A&B&C');
  });

  it('leaves unknown entities untouched', () => {
    expect(decodeEntities('a &bogus; b')).toBe('a &bogus; b');
  });
});

describe('formatting-only edits produce the same hash', () => {
  // Each pair below is the same sentence saved with different formatting.
  // Every pair MUST hash identically or auditors get false drift alerts.
  const sameMeaningPairs = [
    // Bold / italic wrappers.
    ['<p>Verify the dosage table.</p>', '<p>Verify the <strong>dosage</strong> <em>table</em>.</p>'],
    // Heading level change with identical words.
    ['<h1>Dosage table</h1>', '<h3>Dosage table</h3>'],
    // Paragraph versus list item with identical words.
    ['<p>Wash hands</p>', '<ul><li>Wash hands</li></ul>'],
    // Whitespace and line-break differences.
    ['<p>Verify   the\ndosage\ttable.</p>', '<p>Verify the dosage table.</p>'],
    // Entity-escaped versus literal characters.
    ['<p>fish &amp; chips</p>', '<p>fish & chips</p>'],
    // Storage-format macro wrappers around the same text.
    [
      '<ac:structured-macro ac:name="note"><ac:rich-text-body><p>Check dosage.</p></ac:rich-text-body></ac:structured-macro>',
      '<p>Check dosage.</p>',
    ],
  ];

  for (const [first, second] of sameMeaningPairs) {
    it(`"${first.slice(0, 40)}..." matches`, () => {
      expect(computePageHash(first).hash).toBe(computePageHash(second).hash);
    });
  }
});

describe('real text changes produce a different hash', () => {
  // Each pair below differs in meaning, so the hashes MUST differ.
  const changedPairs = [
    ['<p>Dosage is 5mg.</p>', '<p>Dosage is 50mg.</p>'],
    ['<p>Wash hands.</p>', '<p>Wash hands twice.</p>'],
    ['<p>Step one.</p><p>Step two.</p>', '<p>Step one.</p>'],
    ['<p>5 &lt; 10</p>', '<p>5 &gt; 10</p>'],
  ];

  for (const [first, second] of changedPairs) {
    it(`"${first}" differs from "${second}"`, () => {
      expect(computePageHash(first).hash).not.toBe(computePageHash(second).hash);
    });
  }
});

describe('sha256Hex', () => {
  it('returns the well-known SHA-256 digest of the empty string', () => {
    // echo -n "" | sha256sum  (standard test vector)
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('is stable across repeated calls', () => {
    expect(sha256Hex('dosage 5mg')).toBe(sha256Hex('dosage 5mg'));
  });

  it('treats null as the empty string', () => {
    expect(sha256Hex(null)).toBe(sha256Hex(''));
  });
});

describe('hashesMatch', () => {
  it('matches identical digests ignoring case', () => {
    expect(hashesMatch('ABC123', 'abc123')).toBe(true);
  });

  it('rejects different digests and non-strings', () => {
    expect(hashesMatch('abc', 'abd')).toBe(false);
    expect(hashesMatch(null, 'abc')).toBe(false);
    expect(hashesMatch('abc', undefined)).toBe(false);
  });
});

describe('extractPageId', () => {
  it('accepts a bare numeric ID', () => {
    expect(extractPageId('123456')).toBe('123456');
  });

  it('extracts the ID from a full Confluence URL', () => {
    expect(extractPageId('https://site.atlassian.net/wiki/spaces/ABC/pages/123456/Title')).toBe('123456');
  });

  it('extracts the ID from a legacy pageId URL', () => {
    expect(extractPageId('https://site.atlassian.net/wiki/pages/viewpage.action?pageId=123456')).toBe('123456');
  });

  it('rejects empty input, tiny links and garbage', () => {
    expect(extractPageId('')).toBe(null);
    expect(extractPageId(null)).toBe(null);
    expect(extractPageId('https://site.atlassian.net/wiki/x/AbCdEf')).toBe(null);
    expect(extractPageId('not a page')).toBe(null);
  });
});

describe('summarizeWordDiff', () => {
  it('reports added and removed words with samples', () => {
    const diff = summarizeWordDiff('Dosage is 5mg daily', 'Dosage is 50mg daily now');
    expect(diff.addedCount).toBe(2);
    expect(diff.removedCount).toBe(1);
    expect(diff.addedSample).toContain('50mg');
    expect(diff.removedSample).toContain('5mg');
  });

  it('reports zero changes for identical text', () => {
    const diff = summarizeWordDiff('Wash hands twice', 'Wash hands twice');
    expect(diff.addedCount).toBe(0);
    expect(diff.removedCount).toBe(0);
  });

  it('ignores pure word reordering', () => {
    const diff = summarizeWordDiff('step one step two', 'step two step one');
    expect(diff.addedCount).toBe(0);
    expect(diff.removedCount).toBe(0);
  });

  it('counts repeated words as a multiset, not a set', () => {
    const diff = summarizeWordDiff('rinse rinse', 'rinse rinse rinse');
    expect(diff.addedCount).toBe(1);
    expect(diff.removedCount).toBe(0);
  });

  it('caps samples at eight words', () => {
    const oldText = 'anchor';
    const newText = 'anchor w1 w2 w3 w4 w5 w6 w7 w8 w9 w10';
    const diff = summarizeWordDiff(oldText, newText);
    expect(diff.addedCount).toBe(10);
    expect(diff.addedSample.length).toBe(8);
  });

  it('handles null input without throwing', () => {
    const diff = summarizeWordDiff(null, 'hello');
    expect(diff.addedCount).toBe(1);
    expect(diff.removedCount).toBe(0);
  });
});
