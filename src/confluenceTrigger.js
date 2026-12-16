// Clina Confluence trigger: background refresher for drift status.
//
// Manifest wiring: `trigger` module key "confluence-page-drift-trigger"
// subscribes to avi:confluence:updated:page and points here
// (handler "confluenceTrigger.run").
//
// Behaviour: when any Confluence page is updated, look up its sealed
// baseline by pageId (null when never sealed: nothing to do), recompute the
// hash, cache the outcome, and on drift mark the linked Jira issue with a
// label, a comment and an issue property. All shared logic lives in
// src/core/clina.js (refreshPageStatus).
//
// Constraints:
// - This runs WITHOUT a user context, so only api.asApp() is available.
// - Never call Teamwork Graph here (it requires a user).
// - Product triggers can lag up to ~3 minutes, so the panel and validator
//   recompute live instead of depending on this; this is a refresher only.
import api from '@forge/api';
import { refreshPageStatus } from './core/clina.js';

export async function run(event) {
  const pageId =
    event && event.content && event.content.id ? String(event.content.id) : null;
  if (!pageId) {
    console.log('[clina] trigger fired without a content id; ignoring.');
    return;
  }
  const requestConfluence = (path, options) => api.asApp().requestConfluence(path, options);
  const requestJira = (path, options) => api.asApp().requestJira(path, options);
  const record = await refreshPageStatus(pageId, { requestConfluence, requestJira });
  if (!record) {
    console.log(`[clina] page ${pageId} updated but has no sealed baseline; nothing to do.`);
    return;
  }
  console.log(
    `[clina] page ${pageId} refresh: ${record.status} ` +
      `(baseline v${record.baselineVersion}, current v${record.currentVersion}).`
  );
}
