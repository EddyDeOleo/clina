// Unit tests for the drift-episode dedupe helper (pure function).
//
// Run with: npm test
//
// Contract: same (baselineVersion -> currentVersion) as a DRIFT cache is
// the same episode (do not re-notify); anything else notifies again.
import { describe, expect, it } from 'vitest';
import { isSameDriftEpisode } from './driftNotify.js';

describe('isSameDriftEpisode', () => {
  it('recognizes a repeat sighting of the same drift', () => {
    const prev = { status: 'DRIFT', baselineVersion: 6, currentVersion: 7 };
    expect(isSameDriftEpisode(prev, 6, 7)).toBe(true);
  });

  it('treats a newer page version as a new episode', () => {
    const prev = { status: 'DRIFT', baselineVersion: 6, currentVersion: 7 };
    expect(isSameDriftEpisode(prev, 6, 8)).toBe(false);
  });

  it('treats a re-sealed baseline as a new episode', () => {
    const prev = { status: 'DRIFT', baselineVersion: 6, currentVersion: 7 };
    expect(isSameDriftEpisode(prev, 8, 9)).toBe(false);
  });

  it('notifies after a VERIFIED cache or with no cache', () => {
    expect(
      isSameDriftEpisode({ status: 'VERIFIED', baselineVersion: 6, currentVersion: 6 }, 6, 7)
    ).toBe(false);
    expect(isSameDriftEpisode(null, 6, 7)).toBe(false);
    expect(isSameDriftEpisode(undefined, 6, 7)).toBe(false);
  });
});
