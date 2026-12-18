// Clina demo-content seeder (Phase 5.2): one-click judge-ready sample data.
//
// An admin enters a Confluence space (numeric space ID, or any page URL in
// that space) and a Jira project key. The seeder then creates - or reuses -
//   * one English requirements page:
//       "Infusion Pump - Alarm Requirements (REQ-ALARM-001)"
//   * four Jira issues in the project, all labelled "clina-demo":
//       an epic (parent) plus implementation, test and risk children
//   * a remote link from every issue to the page (so the Teamwork Graph
//     tree is non-empty), parent links epic -> children, and
//   * a sealed Clina baseline for the page on every issue.
//
// Idempotency is structural, not hopeful:
//   * the page is found by (space, exact title) before creating;
//   * issues are found by (project, demo label, exact summary) first;
//   * remote links carry a stable globalId, which Jira treats as
//     create-or-update, so re-runs update instead of duplicating;
//   * baselines are skipped when the issue already verifies against the
//     current page version.
//
// Honesty rules: every step reports its real outcome ('created', 'reused',
// 'ok', or the verbatim error). Empty Teamwork Graph branches elsewhere in
// the app stay empty - this seeder only makes real links, never fake data.
//
// Scopes used (all already declared except the page-create one):
//   POST /wiki/api/v2/pages          write:page:confluence (the one addition)
//   GET  /wiki/api/v2/pages          read:page:confluence  (already declared)
//   POST /rest/api/3/issue           write:jira-work       (already declared)
//   POST /rest/api/3/issueLink       write:jira-work       (already declared)
//   POST .../issue/{key}/remotelink  write:jira-work       (already declared)
//   POST /rest/api/3/search/jql      read:jira-work        (already declared)
//   GET  /rest/api/3/project/{key}   read:jira-work        (already declared)
import { route } from '@forge/api';
import { extractPageId } from './driftEngine.js';
import { getLiveStatus, sealBaseline } from './clina.js';

export const DEMO_PAGE_TITLE = 'Infusion Pump - Alarm Requirements (REQ-ALARM-001)';
export const DEMO_LABEL = 'clina-demo';
const DEMO_MARKER = 'REQ-ALARM-001';

// The four demo issues. `role` is the stable matching key used on re-runs;
// `summary` must stay byte-identical across runs or idempotency breaks.
export const DEMO_ISSUES = [
  {
    role: 'epic',
    summary: `${DEMO_MARKER} epic: infusion pump occlusion alarm`,
    description:
      'Parent epic for the REQ-ALARM-001 demo set. '
      + 'Children cover implementation, test evidence and risk assessment '
      + 'for the occlusion alarm requirements.',
  },
  {
    role: 'implementation',
    summary: `${DEMO_MARKER} implementation: occlusion alarm detection and annunciation`,
    description:
      'Implement occlusion detection, audible alarm annunciation and the '
      + 'event log required by REQ-ALARM-001. Seeded by Clina demo content.',
  },
  {
    role: 'test',
    summary: `${DEMO_MARKER} test: occlusion alarm verification protocol`,
    description:
      'Verify the REQ-ALARM-001 alarm requirements, including threshold '
      + 'accuracy and audible alarm timing. Seeded by Clina demo content.',
  },
  {
    role: 'risk',
    summary: `${DEMO_MARKER} risk: false-alarm fatigue assessment`,
    description:
      'Assess false-alarm fatigue risk for the occlusion alarm and record '
      + 'mitigations. Seeded by Clina demo content.',
  },
];

// Validate the two admin inputs before any API call. Pure: unit-tested.
export function validateDemoInputs(spaceIdOrPageUrl, projectKey) {
  const spaceInput = typeof spaceIdOrPageUrl === 'string' ? spaceIdOrPageUrl.trim() : '';
  const project = typeof projectKey === 'string' ? projectKey.trim().toUpperCase() : '';
  if (!spaceInput) {
    throw new Error('Enter a Confluence space ID, or any page URL in that space.');
  }
  if (!/^[A-Z][A-Z0-9_]{1,9}$/.test(project)) {
    throw new Error('Enter a valid Jira project key, for example PLAT.');
  }
  return { spaceInput, projectKey: project };
}

// English sample requirements body in Confluence storage format.
// Pure builder: unit-tested for content and marker presence.
export function buildDemoPageStorage() {
  const sections = [
    ['Purpose', 'REQ-ALARM-001 defines the audible and visual alarm behaviour of the '
      + 'infusion pump when an occlusion is detected in the delivery line. '
      + 'This page is seeded demo content created by Clina so evaluators can '
      + 'try sealing, drift detection and closure blocking on realistic data.'],
    ['Requirements', ''],
    ['REQ-ALARM-001.1', 'The pump shall detect an occlusion when line pressure exceeds the configured threshold for more than two seconds.'],
    ['REQ-ALARM-001.2', 'The pump shall raise an audible alarm within one second of confirmed occlusion detection.'],
    ['REQ-ALARM-001.3', 'The alarm log shall retain the last 500 events with timestamps for audit review.'],
    ['REQ-ALARM-001.4', 'Silencing the alarm shall not stop infusion therapy unless a clinician confirms the stop action.'],
    ['Audit note', 'Every change to this page after sealing is traceability evidence for audits: Clina compares the current text with the sealed baseline and reports added and removed words.'],
  ];
  return sections
    .map(([heading, text]) => (text ? `<h2>${heading}</h2><p>${text}</p>` : `<h2>${heading}</h2>`))
    .join('');
}

// Turn a failed Jira/Confluence response into a short, honest message.
// Jira bodies carry errorMessages[] and errors{field: message}; Confluence
// v2 bodies carry message (string or object) and errors (array/object).
export async function errorText(response, fallback) {
  try {
    const data = await response.json();
    const parts = [];
    if (data && Array.isArray(data.errorMessages)) {
      parts.push(...data.errorMessages.filter((m) => typeof m === 'string'));
    }
    if (data && typeof data.message === 'string' && data.message) {
      parts.push(data.message);
    }
    if (data && data.message && typeof data.message === 'object') {
      parts.push(JSON.stringify(data.message));
    }
    if (data && Array.isArray(data.errors)) {
      for (const entry of data.errors) {
        parts.push(typeof entry === 'string' ? entry : JSON.stringify(entry));
      }
    }
    if (data && data.errors && typeof data.errors === 'object' && !Array.isArray(data.errors)) {
      for (const [field, message] of Object.entries(data.errors)) {
        parts.push(`${field}: ${typeof message === 'string' ? message : JSON.stringify(message)}`);
      }
    }
    const cleaned = parts.map((p) => String(p).trim()).filter(Boolean);
    if (cleaned.length > 0) {
      return cleaned.join('; ').slice(0, 300);
    }
  } catch (ignored) {
    // Non-JSON error body: fall through to the status-based message.
  }
  return `${fallback} (HTTP ${response.status})`;
}

// Minimal ADF document (one paragraph) for issue descriptions.
function adfText(text) {
  return {
    type: 'doc',
    version: 1,
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

// Resolve the admin input to a numeric space ID.
// - digits: already a space ID.
// - otherwise: treat as a page URL, read that page, use its spaceId.
// Reading one page needs only read:page:confluence (already declared),
// which is why this avoids a space-listing scope.
async function resolveSpaceId(requestConfluence, spaceInput) {
  if (/^\d+$/.test(spaceInput)) {
    return { spaceId: spaceInput, spaceSource: 'space-id' };
  }
  const pageId = extractPageId(spaceInput);
  if (!pageId) {
    throw new Error(
      'Could not read a space ID or page ID from your input. '
      + 'Enter the numeric space ID, or paste any page URL from the space.'
    );
  }
  const response = await requestConfluence(route`/wiki/api/v2/pages/${pageId}`);
  if (!response.ok) {
    throw new Error(`Could not read page ${pageId} to find its space (HTTP ${response.status}).`);
  }
  const page = await response.json();
  if (!page || !page.spaceId) {
    throw new Error(`Page ${pageId} did not report a space ID; cannot seed into its space.`);
  }
  return { spaceId: String(page.spaceId), spaceSource: `page ${pageId}` };
}

// Absolute web URL for a page from v2 _links (base + webui). Remote-link
// objects need absolute URLs. The list endpoint puts `base` on the
// collection _links while each page carries only a relative webui, and the
// create response carries both - so callers pass the collection base as
// fallbackBase when the page itself has none.
export function pageWebUrl(page, fallbackBase) {
  const links = page && page._links ? page._links : {};
  const webui = links.webui || '';
  const base = links.base || fallbackBase || '';
  if (webui && /^https?:\/\//.test(webui)) {
    return webui;
  }
  if (webui && base) {
    return `${base.replace(/\/$/, '')}${webui.startsWith('/') ? webui : `/${webui}`}`;
  }
  return webui;
}

// Find the demo page by (space, exact title), or create it. Returns
// { pageId, url, action: 'created' | 'reused' }.
async function findOrCreateDemoPage(requestConfluence, spaceId) {
  // NOTE: route`` URL-encodes interpolations itself; do not pre-encode the
  // title or the filter silently matches nothing (found in dev testing).
  const listResponse = await requestConfluence(
    route`/wiki/api/v2/pages?space-id=${spaceId}&title=${DEMO_PAGE_TITLE}&status=current&limit=5`
  );
  if (listResponse.ok) {
    const list = await listResponse.json();
    const results = list && Array.isArray(list.results) ? list.results : [];
    const existing = results.find((page) => page.title === DEMO_PAGE_TITLE);
    if (existing) {
      const listBase = list._links && list._links.base ? list._links.base : '';
      let url = pageWebUrl(existing, listBase);
      if (url && !/^https?:\/\//.test(url)) {
        // Still relative: read the page directly for its own _links.base.
        const single = await requestConfluence(route`/wiki/api/v2/pages/${existing.id}`);
        if (single.ok) {
          url = pageWebUrl(await single.json(), listBase);
        }
      }
      return { pageId: String(existing.id), url, action: 'reused' };
    }
  }
  const createResponse = await requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      spaceId,
      status: 'current',
      title: DEMO_PAGE_TITLE,
      body: { storage: { representation: 'storage', value: buildDemoPageStorage() } },
    }),
  });
  if (!createResponse.ok) {
    throw new Error(`Could not create the demo page: ${await errorText(createResponse, 'page create failed')}.`);
  }
  const created = await createResponse.json();
  return { pageId: String(created.id), url: pageWebUrl(created), action: 'created' };
}

// Pick the parent/child issue type names from a project payload. The REST
// API returns the list as `issueTypes` with a `subtask` flag per type; the
// legacy `issuetypes` spelling is honored as a fallback. Parent prefers
// Epic, then Task, then the first standard (non-subtask) type. Child
// prefers Task, then Story, then the first standard non-Epic type, so
// projects without Story (common on fresh sites) still seed. Pure helper
// so the mapping is unit-testable without a network.
export function resolveIssueTypes(project) {
  const raw = Array.isArray(project && project.issueTypes)
    ? project.issueTypes
    : Array.isArray(project && project.issuetypes)
      ? project.issuetypes
      : [];
  const types = raw
    .map((type) => ({ name: type && type.name, subtask: Boolean(type && type.subtask) }))
    .filter((type) => typeof type.name === 'string');
  const typeNames = types.map((type) => type.name);
  const firstStandard = types.find((type) => !type.subtask);
  const firstNonEpicStandard = types.find((type) => !type.subtask && type.name !== 'Epic');
  const parentType = typeNames.includes('Epic')
    ? 'Epic'
    : typeNames.includes('Task')
      ? 'Task'
      : firstStandard
        ? firstStandard.name
        : 'Task';
  const childType = typeNames.includes('Task')
    ? 'Task'
    : typeNames.includes('Story')
      ? 'Story'
      : firstNonEpicStandard
        ? firstNonEpicStandard.name
        : firstStandard
          ? firstStandard.name
          : 'Task';
  return { parentType, childType, typeNames };
}

// Read the target project and its issue types, so the seeder uses an Epic
// for the parent only when the project actually offers one. Throws a clear
// error when the project does not exist or is not readable.
async function fetchProject(requestJira, projectKey) {
  const response = await requestJira(route`/rest/api/3/project/${projectKey}`);
  if (!response.ok) {
    throw new Error(
      `Could not read project ${projectKey} (HTTP ${response.status}). `
      + 'Check the key and that you can create issues in it.'
    );
  }
  const project = await response.json();
  return { key: project.key || projectKey, ...resolveIssueTypes(project) };
}

// Find already-seeded demo issues in the project (demo label + exact
// summary). Returns a Map from summary to issue key.
async function findDemoIssueKeys(requestJira, projectKey) {
  const response = await requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jql: `project = ${projectKey} AND labels = ${DEMO_LABEL} ORDER BY created ASC`,
      fields: ['summary'],
      maxResults: 25,
    }),
  });
  if (!response.ok) {
    throw new Error(`Could not search for existing demo issues: ${await errorText(response, 'issue search failed')}.`);
  }
  const data = await response.json();
  const bySummary = new Map();
  for (const issue of Array.isArray(data.issues) ? data.issues : []) {
    const summary = issue.fields && issue.fields.summary ? issue.fields.summary : '';
    if (summary && issue.key && !bySummary.has(summary)) {
      bySummary.set(summary, issue.key);
    }
  }
  return bySummary;
}

// Create one demo issue. Children ask for the epic as `parent` first; if
// Jira rejects that (some company-managed schemes differ), retry once
// without a parent and let the caller add explicit links instead.
// Returns { key, parentOutcome } or throws an Error with Jira's message.
async function createDemoIssue(requestJira, spec, projectKey, issueTypeName, parentKey) {
  const fields = {
    project: { key: projectKey },
    issuetype: { name: issueTypeName },
    summary: spec.summary,
    description: adfText(spec.description),
    labels: [DEMO_LABEL],
  };
  let withParent = Boolean(parentKey);
  for (let attempt = 0; attempt < 2; attempt++) {
    const body = { fields: { ...fields } };
    if (withParent) {
      body.fields.parent = { key: parentKey };
    }
    const response = await requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.ok) {
      const created = await response.json();
      return { key: created.key, parentOutcome: withParent ? 'parent-set' : 'no-parent' };
    }
    const message = await errorText(response, 'issue create failed');
    if (withParent && attempt === 0) {
      withParent = false;
      continue;
    }
    throw new Error(message);
  }
  throw new Error('issue create failed');
}

// Link one issue to the demo page. The stable globalId makes Jira treat
// this as create-or-update, so re-runs never duplicate the remote link.
async function linkIssueToPage(requestJira, issueKey, page) {
  const response = await requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      globalId: `clina-demo-page-${page.pageId}`,
      object: { url: page.url, title: DEMO_PAGE_TITLE },
      relationship: 'links to',
    }),
  });
  if (!response.ok) {
    return `error: ${await errorText(response, 'remote link failed')}`;
  }
  return 'ok';
}

// Best-effort "Relates" link child -> epic, used only when the parent
// field could not be set at create time. Outcome is reported verbatim.
async function relateChildToEpic(requestJira, childKey, epicKey) {
  const response = await requestJira(route`/rest/api/3/issueLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: { name: 'Relates' },
      inwardIssue: { key: childKey },
      outwardIssue: { key: epicKey },
    }),
  });
  if (!response.ok) {
    return `link-error: ${await errorText(response, 'issue link failed')}`;
  }
  return 'relates-link';
}

// Seal the demo page for one issue unless it already verifies against the
// current page version (the idempotent fast path for re-runs).
async function sealDemoIssue(issueKey, pageId, actor, clients) {
  try {
    const live = await getLiveStatus(issueKey, clients.requestConfluence);
    const entry = (live.pages || []).find((page) => page.pageId === pageId);
    if (entry && entry.pageStatus === 'VERIFIED') {
      return 'already-sealed';
    }
  } catch (ignored) {
    // Status read failed; sealing below will surface the real error.
  }
  const baseline = await sealBaseline({
    issueKey,
    pageIdOrUrl: pageId,
    note: 'Clina demo content (REQ-ALARM-001)',
    actor,
    requestConfluence: clients.requestConfluence,
    requestJira: clients.requestJira,
  });
  return `sealed v${baseline.versionNumber}`;
}

// Create (or reuse) the full demo set and report every outcome honestly.
//
// Arguments: { spaceIdOrPageUrl, projectKey, actor, requestConfluence,
// requestJira }. All API work runs as the invoking user (the resolver binds
// asUser), so the admin's own space/project permissions decide what can be
// created; failures come back per issue instead of aborting the whole run.
//
// Returns {
//   spaceId, spaceSource, projectKey,
//   page: { pageId, title, url, action },
//   issues: [{ key|null, role, summary, action, parent, remoteLink, baseline }]
// }
export async function createDemoContent(args) {
  const { spaceIdOrPageUrl, projectKey, actor, requestConfluence, requestJira } = args;
  const { spaceInput, projectKey: project } = validateDemoInputs(spaceIdOrPageUrl, projectKey);
  const { spaceId, spaceSource } = await resolveSpaceId(requestConfluence, spaceInput);
  const projectInfo = await fetchProject(requestJira, project);
  const page = await findOrCreateDemoPage(requestConfluence, spaceId);
  const existingBySummary = await findDemoIssueKeys(requestJira, project);

  const issues = [];
  let epicKey = null;
  for (const spec of DEMO_ISSUES) {
    const isEpic = spec.role === 'epic';
    const issueTypeName = isEpic ? projectInfo.parentType : projectInfo.childType;
    const reusedKey = existingBySummary.get(spec.summary) || null;
    let key = reusedKey;
    let action = reusedKey ? 'reused' : 'created';
    let parentOutcome = isEpic ? 'n/a' : 'unknown';
    if (!key) {
      try {
        const created = await createDemoIssue(
          requestJira, spec, project, issueTypeName, isEpic ? null : epicKey
        );
        key = created.key;
        parentOutcome = created.parentOutcome;
      } catch (error) {
        issues.push({
          key: null, role: spec.role, summary: spec.summary, action: 'failed',
          parent: parentOutcome, remoteLink: 'skipped', baseline: 'skipped',
          error: error.message,
        });
        continue;
      }
    } else if (!isEpic) {
      parentOutcome = 'reused';
    }
    if (isEpic) {
      epicKey = key;
    }
    // Children whose parent could not be set at create time get an explicit
    // Relates link to the epic, so the graph still shows the connection.
    if (!isEpic && epicKey && parentOutcome === 'no-parent') {
      parentOutcome = await relateChildToEpic(requestJira, key, epicKey);
    }
    const remoteLink = page.url
      ? await linkIssueToPage(requestJira, key, page)
      : 'error: page URL unavailable from Confluence response';
    let baselineOutcome;
    try {
      baselineOutcome = await sealDemoIssue(key, page.pageId, actor || 'app', {
        requestConfluence,
        requestJira,
      });
    } catch (error) {
      baselineOutcome = `error: ${error.message}`;
    }
    issues.push({
      key,
      role: spec.role,
      summary: spec.summary,
      action,
      parent: parentOutcome,
      remoteLink,
      baseline: baselineOutcome,
    });
  }

  console.log(
    `[clina] demo-content project ${project} space ${spaceId}: `
    + `page ${page.action} ${page.pageId}, `
    + `${issues.filter((i) => i.key).length}/${DEMO_ISSUES.length} issues ready.`
  );
  return {
    spaceId,
    spaceSource,
    projectKey: project,
    page: { pageId: page.pageId, title: DEMO_PAGE_TITLE, url: page.url, action: page.action },
    issues,
  };
}


