// Clina issue-panel resolver: the backend behind the Custom UI panel.
//
// How resolvers work (for readers new to Forge):
// - The frontend calls invoke('someName', payload) from @forge/bridge.
// - Each resolver.define('someName', handler) below handles one such call.
// - The handler receives req = { payload, context }. For an issue panel,
//   req.context.extension.issue.key is the open issue's key and
//   req.context.accountId is the viewing user.
// - Handlers run WITH a user context, so api.asUser() is used throughout
//   (preferred over asApp whenever a user is present).
// - All real logic lives in src/core/* so the trigger, validator and Rovo
//   actions share it; these definitions are thin wiring.
import Resolver from '@forge/resolver';
import api, { getAppContext } from '@forge/api';
import {
  getLiveStatus,
  getTraceabilityMatrix,
  listDriftedIssues,
  sealBaseline,
} from './core/clina.js';
import { createDemoContent } from './core/demo.js';

const resolver = new Resolver();

// Live drift status for the open issue. Recomputes on every call by
// re-hashing each linked page's current content: instant, deterministic, and
// independent of the background trigger's ~3 minute delivery lag.
resolver.define('getDriftStatus', async (req) => {
  const issueKey = req.context.extension.issue.key;
  const requestConfluence = (path, options) => api.asUser().requestConfluence(path, options);
  const result = await getLiveStatus(issueKey, requestConfluence);
  return { issueKey, ...result };
});

// Seal a baseline: link a Confluence page to the open issue and record its
// current hash. Payload: { pageIdOrUrl, note }. Re-sealing overwrites the
// old baseline (the audit trail keeps the history).
resolver.define('sealBaseline', async (req) => {
  const issueKey = req.context.extension.issue.key;
  const actor = req.context.accountId || 'app';
  const { pageIdOrUrl, note } = req.payload || {};
  const requestConfluence = (path, options) => api.asUser().requestConfluence(path, options);
  const requestJira = (path, options) => api.asUser().requestJira(path, options);
  const baseline = await sealBaseline({
    issueKey,
    pageIdOrUrl,
    note,
    actor,
    requestConfluence,
    requestJira,
  });
  return baseline;
});

// Traceability matrix for the open issue: stored seal links plus live
// Teamwork Graph sections (contributors, owners, creator, linked pages,
// related work). Same core service as the query-traceability-graph action.
// The cloudId (for TWG ARIs) comes from the installation contexts.
resolver.define('getTraceabilityMatrix', async (req) => {
  const issueKey = req.context.extension.issue.key;
  const requestJira = (path, options) => api.asUser().requestJira(path, options);
  const requestTeamworkGraph = (query, variables, operationName) =>
    api.asUser().requestTeamworkGraph(query, variables, operationName);
  const appContext = getAppContext();
  const contexts =
    appContext && appContext.installation && Array.isArray(appContext.installation.contexts)
      ? appContext.installation.contexts
      : [];
  const withCloud = contexts.find((c) => c && c.cloudId);
  const matrix = await getTraceabilityMatrix(issueKey, {
    requestJira,
    requestTeamworkGraph,
    cloudId: withCloud ? withCloud.cloudId : null,
  });
  return matrix;
});

// Portfolio drift list for the global page matrix. Payload: { projectKey }
// (optional). Same core service as the list-drifted-issues action. The
// global page runs WITH a user context, so asUser applies here too.
resolver.define('listDriftedIssues', async (req) => {
  const projectKey =
    req.payload && typeof req.payload.projectKey === 'string' && req.payload.projectKey.trim()
      ? req.payload.projectKey.trim()
      : undefined;
  const requestJira = (path, options) => api.asUser().requestJira(path, options);
  const result = await listDriftedIssues(requestJira, projectKey);
  return { ...result, projectKey: projectKey || 'all projects' };
});

// One-click demo content (global page button). Payload:
// { spaceIdOrPageUrl, projectKey }. Runs as the invoking admin, so their
// own space/project permissions decide what can be created. Idempotent:
// re-running reuses the same page and issues instead of duplicating them.
resolver.define('createDemoContent', async (req) => {
  const actor = req.context.accountId || 'app';
  const { spaceIdOrPageUrl, projectKey } = req.payload || {};
  const requestConfluence = (path, options) => api.asUser().requestConfluence(path, options);
  const requestJira = (path, options) => api.asUser().requestJira(path, options);
  const result = await createDemoContent({
    spaceIdOrPageUrl,
    projectKey,
    actor,
    requestConfluence,
    requestJira,
  });
  return result;
});

export const handler = resolver.getDefinitions();
