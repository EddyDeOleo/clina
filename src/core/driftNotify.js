// Pure helper: decide whether a background drift sighting is the SAME
// episode as the previous cached status (already notified) or a new one.
//
// Why: one Confluence page edit can deliver the pageupdated trigger more
// than once, and every delivery recomputes the same drift. Without this
// check, each delivery posted another "Clina drift check" comment and
// audit entry on the issue (observed: 13 near-identical comments on the
// demo issue). The label and issue property are idempotent ensures and
// still run every time; only the comment + audit notification is gated.
//
// An episode is identified by (baselineVersion -> currentVersion) while
// the cached status is DRIFT. A VERIFIED cache, a different pair of
// versions, or no cache means "notify again".
export function isSameDriftEpisode(previous, baselineVersion, currentVersion) {
  return Boolean(
    previous &&
      previous.status === 'DRIFT' &&
      previous.baselineVersion === baselineVersion &&
      previous.currentVersion === currentVersion
  );
}
