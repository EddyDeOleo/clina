// "audit-issue-drift" Rovo action (GET): live drift audit for one issue.
//
// Action contract (verified in the Forge docs):
// - Rovo calls run(payload, context). payload carries the declared inputs
//   at the top level (here: issueKey) plus, in product contexts, a
//   deterministic payload.context object (Jira issueKey, Confluence
//   contentId). The second argument, context, carries the user's accountId.
// - The return value (string or JSON) is passed back to the agent, which
//   turns it into a natural-language answer. Structured JSON is returned so
//   the agent can reason over versions and hashes precisely.
// - Actions run WITH a user context, so api.asUser() is used.
//
// This calls the SAME getLiveStatus core service as the panel and the
// validator: one implementation, three entry points, zero duplicated logic.
import api from '@forge/api';
import { getLiveStatus } from './core/clina.js';

export async function run(payload, context) {
  // Prefer the explicit input; fall back to the deterministic Jira context
  // when the agent is invoked from an issue view without an explicit key.
  const inputKey = payload && typeof payload.issueKey === 'string' ? payload.issueKey.trim() : '';
  const contextKey =
    payload && payload.context && payload.context.jira && payload.context.jira.issueKey
      ? String(payload.context.jira.issueKey)
      : '';
  const issueKey = inputKey || contextKey;
  if (!issueKey) {
    return {
      audited: false,
      error: 'No issue key provided. Ask which issue to audit, for example "audit PLAT-123".',
    };
  }
  const requestConfluence = (path, options) => api.asUser().requestConfluence(path, options);
  const live = await getLiveStatus(issueKey, requestConfluence);
  console.log(`[clina] action audit-issue-drift ${issueKey}: ${live.status}.`);
  return { audited: true, issueKey, ...live };
}
