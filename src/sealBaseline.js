// "seal-baseline" Rovo action (CREATE): seal a page baseline for an issue.
//
// This calls the SAME sealBaseline core service as the panel: fetch the
// live page, hash it, store { issueKey, pageId, versionNumber, hash,
// sealedBy, sealedAt, note }, link issue to page, audit it, clear the drift
// label and set the drift property. The agent-facing return carries the
// full evidence (hash, versions, author, timestamp) for the answer.
//
// Identity: sealedBy comes from the function context's principal.accountId
// (the invoking user; verified in the Function Arguments docs), never from
// an input, per the docs warning not to trust inputs for identity.
// Rovo surfaces its own confirmation UX for CREATE-verb actions; that
// behaviour is verified empirically in Rovo Chat, not configured here.
import api from '@forge/api';
import { sealBaseline } from './core/clina.js';

export async function run(payload, context) {
  const input = payload || {};
  // Explicit inputs first, deterministic product context as fallback.
  const pageIdOrUrl =
    (typeof input.pageId === 'string' && input.pageId.trim()) ||
    (input.context && input.context.confluence && input.context.confluence.contentId
      ? String(input.context.confluence.contentId)
      : '');
  const issueKey =
    (typeof input.issueKey === 'string' && input.issueKey.trim()) ||
    (input.context && input.context.jira && input.context.jira.issueKey
      ? String(input.context.jira.issueKey)
      : '');
  if (!pageIdOrUrl || !issueKey) {
    return {
      sealed: false,
      error:
        'Need both a Confluence page (ID or URL) and a Jira issue key. ' +
        'Ask the user for whichever is missing.',
    };
  }
  // Function context identity (Function Arguments docs): the invoking user
  // is context.principal.accountId. context.accountId does not exist on
  // action contexts, which previously recorded every agent seal as 'app'.
  const actor =
    (context && context.principal && context.principal.accountId) ||
    (context && context.accountId) ||
    'app';
  const requestConfluence = (path, options) => api.asUser().requestConfluence(path, options);
  const requestJira = (path, options) => api.asUser().requestJira(path, options);
  const baseline = await sealBaseline({
    issueKey,
    pageIdOrUrl,
    note: typeof input.note === 'string' ? input.note : '',
    actor,
    requestConfluence,
    requestJira,
  });
  console.log(`[clina] action seal-baseline ${issueKey} page ${baseline.pageId} v${baseline.versionNumber}.`);
  return { sealed: true, ...baseline };
}
