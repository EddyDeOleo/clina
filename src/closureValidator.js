// Clina closure validator: blocks Done transitions while drift is open.
//
// Manifest wiring: `jira:workflowValidator` module key
// "clina-closure-validator" points here (handler "closureValidator.validate").
// A Jira admin attaches it to a transition (see DEMO_SCRIPT.md); Jira then
// invokes validate(args) on every such transition attempt.
//
// Contract (verified in the Forge docs):
// - args = { issue: { id, key }, context, user, transition,
//            modifiedFields }. Only issue.key is needed here.
// - Return { result: true } to allow, or { result: false, errorMessage }
//   to block; Jira shows errorMessage on the transition screen.
// - Runs WITHOUT a user context, so only api.asApp() is used.
//
// Behaviour: recompute the LIVE drift status for the issue (same shared
// core as the panel, so both always agree). Block only when status is
// DRIFT. UNSEALED issues pass: the validator guards sealed content, it does
// not force teams to seal. On unexpected API errors it fails OPEN and logs
// loudly, so a transient Confluence outage can never lock every issue out
// of Done; flip to fail-closed here if your process requires it.
import api from '@forge/api';
import { getLiveStatus, STATUS_DRIFT } from './core/clina.js';

export async function validate(args) {
  const issueKey = args && args.issue && args.issue.key ? args.issue.key : null;
  if (!issueKey) {
    console.log('[clina] validator invoked without an issue key; allowing.');
    return { result: true };
  }
  const requestConfluence = (path, options) => api.asApp().requestConfluence(path, options);
  let live;
  try {
    live = await getLiveStatus(issueKey, requestConfluence);
  } catch (error) {
    // Fail open on infrastructure errors (see header comment for why).
    console.error(`[clina] validator error for ${issueKey}, allowing: ${error.message}`);
    return { result: true };
  }
  // One line per verdict so duty admins can see which installation env
  // allowed or blocked a transition (logs are per-environment).
  console.log(`[clina] validator verdict for ${issueKey}: ${live.status}.`);
  if (live.status !== STATUS_DRIFT) {
    return { result: true };
  }
  // Name the first drifted page concretely so the user knows what to fix.
  const drifted = live.pages.find((page) => page.pageStatus === STATUS_DRIFT) || {};
  const pageRef = drifted.pageId ? `page ${drifted.pageId}` : 'a linked page';
  const versions =
    drifted.baselineVersion !== undefined
      ? ` (v${drifted.baselineVersion} -> v${drifted.currentVersion})`
      : '';
  return {
    result: false,
    errorMessage:
      `Clina drift check: linked Confluence content changed since its sealed baseline ` +
      `(${pageRef}${versions}). Re-verify in the Clina panel and re-seal before closing. ` +
      `Traceability evidence for audits.`,
  };
}
