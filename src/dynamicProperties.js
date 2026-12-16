// Clina jira:issueContext dynamic properties: the live status lozenge.
//
// The issue context panel sits auto-visible in the issue sidebar (unlike the
// issue panel, which opens on click). When the context panel is COLLAPSED,
// Jira calls this function and shows the returned status as a lozenge next
// to the panel label, so judges see VERIFIED / DRIFT / UNSEALED without
// opening anything.
//
// Handler contract (verified in the jira:issueContext docs): the function
// receives { cloudId, extension: { type, issue: { key, ... }, project } }
// and returns { status: { type: 'lozenge', value: { label, type } } } where
// the lozenge type is one of default/inprogress/moved/new/removed/success.
//
// Pages render for many issues, so this runs WITHOUT a user context: it uses
// api.asApp() exactly like the trigger. Fail-open like the validator: any
// error returns a neutral lozenge rather than breaking issue render.
import api from '@forge/api';
import { getLiveStatus, STATUS_DRIFT, STATUS_UNSEALED, STATUS_VERIFIED } from './core/clina.js';

function lozenge(label, type) {
  return { status: { type: 'lozenge', value: { label, type } } };
}

export async function run(payload) {
  const issueKey =
    payload && payload.extension && payload.extension.issue && payload.extension.issue.key
      ? String(payload.extension.issue.key)
      : '';
  if (!issueKey) {
    return lozenge('Unknown', 'default');
  }
  try {
    const requestConfluence = (path, options) => api.asApp().requestConfluence(path, options);
    const { status } = await getLiveStatus(issueKey, requestConfluence);
    if (status === STATUS_DRIFT) {
      return lozenge('DRIFT', 'removed');
    }
    if (status === STATUS_UNSEALED) {
      return lozenge('UNSEALED', 'default');
    }
    if (status === STATUS_VERIFIED) {
      return lozenge('VERIFIED', 'success');
    }
    return lozenge('Unknown', 'default');
  } catch (error) {
    console.log(`[clina] dynamic properties for ${issueKey} failed open: ${error.message}`);
    return lozenge('Unknown', 'default');
  }
}
