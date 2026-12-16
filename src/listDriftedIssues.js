// "list-drifted-issues" Rovo action (GET): portfolio-level drift overview.
//
// Answers "which issues are in drift?" by JQL-searching the drift label the
// trigger applies (POST /rest/api/3/search/jql, read:jira-work scope). Calls
// the SAME listDriftedIssues core service the global page will use.
// Optional projectKey input scopes the answer to one project.
import api from '@forge/api';
import { listDriftedIssues } from './core/clina.js';

export async function run(payload) {
  const input = payload || {};
  const projectKey =
    typeof input.projectKey === 'string' && input.projectKey.trim()
      ? input.projectKey.trim()
      : undefined;
  const requestJira = (path, options) => api.asUser().requestJira(path, options);
  const result = await listDriftedIssues(requestJira, projectKey);
  console.log(`[clina] action list-drifted-issues (${projectKey || 'all'}): ${result.count} issue(s).`);
  return { ...result, projectKey: projectKey || 'all projects' };
}
