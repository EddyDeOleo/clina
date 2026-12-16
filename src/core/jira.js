// Clina Jira client: labels, comments and issue properties for drift marking.
//
// Like the Confluence client, every function takes a `requestJira` function
// as its first argument so the same code runs as the user (resolver) or as
// the app (trigger, validator).
//
// Verified scopes (all classic write:jira-work):
// - PUT /rest/api/3/issue/{key}                        labels (read-modify-write)
// - POST /rest/api/3/issue/{key}/comment               ADF comment
// - PUT /rest/api/3/issue/{key}/properties/{propKey}   JSON property
import { route } from '@forge/api';

// Jira labels cannot contain spaces, so the drift marker uses hyphens.
// Displayed to users as "clina drift detected" in panel copy instead.
export const DRIFT_LABEL = 'clina-drift-detected';

// Issue property key holding the machine-readable drift status. Property
// keys must be unique per issue; prefixing with the app name avoids clashes.
export const DRIFT_PROPERTY_KEY = 'clina-drift-status';

// Read the current label list for an issue. Always returns an array.
export async function getLabels(requestJira, issueKey) {
  const response = await requestJira(route`/rest/api/3/issue/${issueKey}?fields=labels`);
  if (!response.ok) {
    throw new Error(`Could not read labels for ${issueKey} (HTTP ${response.status}).`);
  }
  const data = await response.json();
  const labels = data && data.fields && data.fields.labels;
  return Array.isArray(labels) ? labels : [];
}

// Fetch one issue by key or numeric ID with the given fields.
// Returns the raw issue JSON ({ id, key, fields }). Used to resolve numeric
// IDs (for TWG ARIs) and to map TWG issue ARIs back to human keys.
export async function getIssue(requestJira, keyOrId, fields) {
  const fieldParam = Array.isArray(fields) && fields.length > 0 ? fields.join(',') : 'summary';
  const response = await requestJira(route`/rest/api/3/issue/${keyOrId}?fields=${fieldParam}`);
  if (!response.ok) {
    throw new Error(`Could not read issue ${keyOrId} (HTTP ${response.status}).`);
  }
  return response.json();
}

// Overwrite the label list. Jira has no add-one-label endpoint, so marking
// drift is always read-modify-write: getLabels, push, setLabels.
export async function setLabels(requestJira, issueKey, labels) {
  const response = await requestJira(route`/rest/api/3/issue/${issueKey}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { labels } }),
  });
  if (!response.ok) {
    throw new Error(`Could not set labels for ${issueKey} (HTTP ${response.status}).`);
  }
}

// Add the drift label unless it is already present (idempotent).
export async function addDriftLabel(requestJira, issueKey) {
  const labels = await getLabels(requestJira, issueKey);
  if (!labels.includes(DRIFT_LABEL)) {
    labels.push(DRIFT_LABEL);
    await setLabels(requestJira, issueKey, labels);
  }
  return labels;
}

// Remove the drift label (used on re-seal). No-op when absent.
export async function removeDriftLabel(requestJira, issueKey) {
  const labels = await getLabels(requestJira, issueKey);
  if (labels.includes(DRIFT_LABEL)) {
    await setLabels(
      requestJira,
      issueKey,
      labels.filter((label) => label !== DRIFT_LABEL)
    );
  }
  return labels.filter((label) => label !== DRIFT_LABEL);
}

// Build a minimal Atlassian Document Format (ADF) paragraph. Jira Cloud v3
// comments require ADF bodies; a one-paragraph doc is all we need.
function adfParagraph(text) {
  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text }],
      },
    ],
  };
}

// Post a drift comment on the issue. Copy rule: never say "compliant" or
// "certified"; always say "traceability evidence for audits".
export async function addDriftComment(requestJira, issueKey, detail) {
  const response = await requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: adfParagraph(detail) }),
  });
  if (!response.ok) {
    throw new Error(`Could not comment on ${issueKey} (HTTP ${response.status}).`);
  }
}

// Search issues carrying the drift label (portfolio view). Uses the current
// JQL enhanced search endpoint (POST /rest/api/3/search/jql, classic
// read:jira-work scope). projectKey is optional scoping, e.g. "PLAT".
// Returns the raw issue list; callers shape it for their audience.
export async function searchIssuesByLabel(requestJira, label, projectKey) {
  const scoped = projectKey ? ` AND project = ${projectKey}` : '';
  const response = await requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jql: `labels = ${label}${scoped} ORDER BY updated DESC`,
      fields: ['summary', 'status', 'labels', 'updated'],
      maxResults: 25,
    }),
  });
  if (!response.ok) {
    throw new Error(`Issue search failed (HTTP ${response.status}).`);
  }
  const data = await response.json();
  return Array.isArray(data.issues) ? data.issues : [];
}

// Write the machine-readable drift status as an issue property (upsert).
export async function setDriftProperty(requestJira, issueKey, value) {
  const response = await requestJira(
    route`/rest/api/3/issue/${issueKey}/properties/${DRIFT_PROPERTY_KEY}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    }
  );
  if (!response.ok) {
    throw new Error(`Could not set drift property on ${issueKey} (HTTP ${response.status}).`);
  }
}
