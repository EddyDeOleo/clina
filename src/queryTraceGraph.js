// "query-traceability-graph" Rovo action (GET): TWG traceability matrix.
//
// Calls the SAME getTraceabilityMatrix core service the panel will use:
// stored seal links plus live Teamwork Graph curated queries (page
// contributors, owners, creator, linked pages, issue hierarchy). Actions run
// WITH a user context, so api.asUser().requestTeamworkGraph is available --
// TWG cannot be called as the app, which is why the trigger never calls it.
//
// The cloudId (needed for ARIs) comes from getAppContext().installation
// .contexts (verified in the Forge docs): the first context carrying one.
import api, { getAppContext } from '@forge/api';
import { getTraceabilityMatrix } from './core/clina.js';

function resolveCloudId() {
  const appContext = getAppContext();
  const contexts =
    appContext && appContext.installation && Array.isArray(appContext.installation.contexts)
      ? appContext.installation.contexts
      : [];
  const withCloud = contexts.find((c) => c && c.cloudId);
  return withCloud ? withCloud.cloudId : null;
}

export async function run(payload) {
  const input = payload || {};
  const issueKey =
    (typeof input.issueKey === 'string' && input.issueKey.trim()) ||
    (input.context && input.context.jira && input.context.jira.issueKey
      ? String(input.context.jira.issueKey)
      : '');
  if (!issueKey) {
    return {
      traced: false,
      error: 'No issue key provided. Ask which issue to trace, for example "trace PLAT-123".',
    };
  }
  const requestJira = (path, options) => api.asUser().requestJira(path, options);
  const requestTeamworkGraph = (query, variables, operationName) =>
    api.asUser().requestTeamworkGraph(query, variables, operationName);
  const matrix = await getTraceabilityMatrix(issueKey, {
    requestJira,
    requestTeamworkGraph,
    cloudId: resolveCloudId(),
  });
  console.log(`[clina] action query-traceability-graph ${issueKey}: hierarchy ${matrix.hierarchyStatus}, links ${(matrix.linkedIssues || []).length}.`);
  return { traced: true, ...matrix };
}
