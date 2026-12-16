// Clina drift engine: pure functions with no Forge dependencies.
//
// The engine answers one question: "does this Confluence page still match
// the content that was sealed as its baseline?" It does that by reducing a
// page body to a canonical text string and hashing it with SHA-256.
//
// Why text-only hashing: the baseline must ignore whitespace and formatting
// changes (bold, italic, headings, lists) so auditors are not spammed with
// false drift, but must catch any real text change. Stripping markup and
// collapsing whitespace gives exactly that property. The trade-off is that
// purely structural edits (turning a paragraph into a heading with identical
// words) do not count as drift; that is the documented, intended behaviour.
//
// This file is intentionally dependency-free (apart from node:crypto, which
// ships with the Forge nodejs24.x runtime) so the unit tests can import it
// without any Forge mocks.
import { createHash } from 'node:crypto';

// A small HTML entity decoder. Storage-format bodies escape characters such
// as & < > as entities, and two saves of the same text must decode to the
// same string or the hash would flap. We decode the named entities Confluence
// emits plus numeric character references (&#38; and &#x26; forms).
const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeEntities(text) {
  // Guard against null/undefined so callers never have to null-check first.
  if (text === null || text === undefined) {
    return '';
  }
  const input = String(text);
  // Numeric references first (&#38; decimal and &#x26; hexadecimal).
  const decodedNumeric = input.replace(/&#(x?[0-9a-fA-F]+);/g, (match, code) => {
    const charCode = code.toLowerCase().startsWith('x')
      ? parseInt(code.slice(1), 16)
      : parseInt(code, 10);
    // If the reference is malformed, keep the original text untouched.
    if (Number.isNaN(charCode)) {
      return match;
    }
    return String.fromCodePoint(charCode);
  });
  // Named references from our allow-list; unknown ones are left as-is.
  return decodedNumeric.replace(/&([a-zA-Z]+);/g, (match, name) => {
    if (Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, name)) {
      return NAMED_ENTITIES[name];
    }
    return match;
  });
}

// Reduce a Confluence storage-format (XHTML) body to canonical plain text.
//
// Steps: drop XML comments, replace every tag with a single space (so that
// "a<br/>b" becomes "a b" rather than "ab"), decode entities, then collapse
// all runs of whitespace (spaces, tabs, newlines, non-breaking spaces that
// slipped through) into one space and trim the ends.
export function normalizeStorageToText(storageValue) {
  if (storageValue === null || storageValue === undefined) {
    return '';
  }
  const withoutComments = String(storageValue).replace(/<!--[\s\S]*?-->/g, ' ');
  const withoutTags = withoutComments.replace(/<[^>]*>/g, ' ');
  const decoded = decodeEntities(withoutTags);
  const collapsed = decoded.replace(/\s+/g, ' ').trim();
  // Re-attach punctuation that tag-stripping separated from its word, so
  // "table</em>." and "table." canonicalise identically. Only closing
  // punctuation is glued; comparison operators such as "5 < 10" keep spaces.
  const gluedClosing = collapsed.replace(/\s+([.,;:!?)\]}])/g, '$1');
  return gluedClosing.replace(/([(\[{])\s+/g, '$1');
}

// SHA-256 hex digest of a string. node:crypto ships with the Forge runtime,
// so this works identically in unit tests, resolvers, triggers and actions.
export function sha256Hex(text) {
  const input = text === null || text === undefined ? '' : String(text);
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

// Convenience wrapper: canonical text plus its hash, for logging and audit.
export function computePageHash(storageValue) {
  const normalizedText = normalizeStorageToText(storageValue);
  return {
    normalizedText,
    hash: sha256Hex(normalizedText),
  };
}

// Strict comparison of two hashes. Both sides are normalised to lowercase
// strings first so a differently-cased but identical digest still matches.
export function hashesMatch(firstHash, secondHash) {
  if (typeof firstHash !== 'string' || typeof secondHash !== 'string') {
    return false;
  }
  return firstHash.toLowerCase() === secondHash.toLowerCase();
}

// Summarise a word-level diff between sealed text and current text.
//
// Both inputs are canonical normalized text. The diff is a multiset
// comparison: each distinct word is counted on both sides, and the surplus
// on either side is reported. Word ORDER changes alone (moving a sentence)
// do not count as added/removed words. Note the hash DOES see order, so a
// pure reorder still flags DRIFT while this summary reports zero word
// changes - the caller shows the version/author line for exactly that case.
//
// Returns { addedCount, removedCount, addedSample, removedSample } with at
// most SAMPLE_WORDS example words per side, longest-first so the most
// meaningful words surface. Pure function, safe to unit-test.
const SAMPLE_WORDS = 8;

function countWords(text) {
  const counts = new Map();
  const input = text === null || text === undefined ? '' : String(text);
  for (const word of input.split(' ')) {
    if (word === '') {
      continue;
    }
    counts.set(word, (counts.get(word) || 0) + 1);
  }
  return counts;
}

export function summarizeWordDiff(oldText, newText) {
  const oldCounts = countWords(oldText);
  const newCounts = countWords(newText);
  const added = [];
  const removed = [];
  for (const [word, newCount] of newCounts) {
    const surplus = newCount - (oldCounts.get(word) || 0);
    for (let i = 0; i < surplus; i++) {
      added.push(word);
    }
  }
  for (const [word, oldCount] of oldCounts) {
    const deficit = oldCount - (newCounts.get(word) || 0);
    for (let i = 0; i < deficit; i++) {
      removed.push(word);
    }
  }
  const byLengthDesc = (a, b) => b.length - a.length;
  return {
    addedCount: added.length,
    removedCount: removed.length,
    addedSample: [...new Set(added)].sort(byLengthDesc).slice(0, SAMPLE_WORDS),
    removedSample: [...new Set(removed)].sort(byLengthDesc).slice(0, SAMPLE_WORDS),
  };
}

// Accept either a bare numeric Confluence page ID ("123456") or a full page
// URL (https://site.atlassian.net/wiki/spaces/ABC/pages/123456/Title or
// ...?pageId=123456) and return the numeric ID as a string. Returns null when
// no page ID can be found, so callers can show a clear error instead of
// calling the API with garbage. Tiny links (/x/xxxx) cannot be resolved
// without an API call, so they are rejected here on purpose.
export function extractPageId(input) {
  if (input === null || input === undefined) {
    return null;
  }
  const text = String(input).trim();
  if (text === '') {
    return null;
  }
  // Bare numeric ID, e.g. "123456".
  if (/^\d+$/.test(text)) {
    return text;
  }
  // Full URL containing /pages/<id>/ (the standard Confluence v2 URL shape).
  const pagesMatch = text.match(/\/pages\/(\d+)/);
  if (pagesMatch) {
    return pagesMatch[1];
  }
  // Legacy URL shape with a pageId query parameter.
  const paramMatch = text.match(/[?&]pageId=(\d+)/);
  if (paramMatch) {
    return paramMatch[1];
  }
  return null;
}
