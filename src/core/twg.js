// Clina Teamwork Graph client: curated queries only, no registration needed.
//
// What this does (for readers new to Forge and TWG):
// - Teamwork Graph (TWG) is Atlassian's cross-product graph (Jira issues,
//   Confluence pages, users, teams) queried via GraphQL.
// - "Curated queries" are typed GraphQL fields maintained by Atlassian
//   (no Cypher, no registration step). Raw cypherQuery is unavailable to
//   new apps, so curated fields are the only zero-setup path.
// - Every call runs AS THE USER (api.asUser()). TWG cannot be called as the
//   app, so this client is used from the panel resolver and Rovo actions
//   only -- never from the trigger or validator.
// - Objects are addressed by ARI (Atlassian Resource Identifier), e.g.
//   ari:cloud:confluence:<cloudId>:page/3571713. The cloudId comes from
//   getAppContext().installation.contexts (verified in the Forge docs).
//
// Hard-won TWG rules applied here:
// - A result is valid ONLY when it has `data` AND no `errors`: failures
//   can arrive as HTTP 200 with an errors array, and missing scopes fail
//   SILENTLY as empty results. Empty edges with no errors are valid (means
//   "nothing linked"), but the caller is told to double-check scopes.
// - Operation names use a "clina_" prefix and are passed both in the query
//   text and as the operationName argument (verified backend signature:
//   requestTeamworkGraph(query, variables, operationName, ...)).

// Curated field selections. Only fields verified in the TWG reference docs
// are selected: AtlassianUser { id accountId name }, ConfluencePage
// { id title webUrl }, JiraWorkItem { id summary }. Guessing extra fields
// fails the whole query, so matrix enrichment (issue keys) resolves ARIs
// through the Jira REST API instead.
export const TWG_QUERIES = {
  pageContributors: `
query clina_pageContributors($id: ID!) {
  confluencePageContributors(id: $id, first: 25) {
    edges { node { __typename ... on AtlassianUser { id accountId name } } }
    pageInfo { hasNextPage endCursor }
  }
}`,
  pageOwners: `
query clina_pageOwners($id: ID!) {
  confluencePageOwners(id: $id, first: 25) {
    edges { node { __typename ... on AtlassianUser { id accountId name } } }
    pageInfo { hasNextPage endCursor }
  }
}`,
  pageCreator: `
query clina_pageCreator($id: ID!) {
  confluencePageCreator(id: $id, first: 5) {
    edges { node { __typename ... on AtlassianUser { id accountId name } } }
    pageInfo { hasNextPage endCursor }
  }
}`,
  linkedPages: `
query clina_linkedPages($id: ID!) {
  confluencePageLinkedConfluencePages(id: $id, first: 25) {
    edges { node { __typename ... on ConfluencePage { id title webUrl } } }
    pageInfo { hasNextPage endCursor }
  }
}`,
  // kinds: omitted on purpose (verified example values exist, but the full
  // enum is undocumented; omitting returns all hierarchy relations).
  issueHierarchy: `
query clina_issueHierarchy($id: ID!) {
  jiraWorkItemHierarchy(id: $id, first: 25) {
    edges { node { __typename ... on JiraWorkItem { id summary } } }
    pageInfo { hasNextPage endCursor }
  }
}`,
};

export const TWG_OPERATION_NAMES = {
  pageContributors: 'clina_pageContributors',
  pageOwners: 'clina_pageOwners',
  pageCreator: 'clina_pageCreator',
  linkedPages: 'clina_linkedPages',
  issueHierarchy: 'clina_issueHierarchy',
};

// ARI builders. Formats follow the canonical Atlassian ARI shapes; the user
// identity ARI carries no cloudId (verified in the TWG examples).
export function pageAri(cloudId, pageId) {
  return `ari:cloud:confluence:${cloudId}:page/${pageId}`;
}

export function issueAri(cloudId, issueId) {
  return `ari:cloud:jira:${cloudId}:issue/${issueId}`;
}

export function userAri(accountId) {
  return `ari:cloud:identity::user/${accountId}`;
}

// Extract the trailing resource ID from an ARI (".../3571713" -> "3571713").
export function idFromAri(ari) {
  if (typeof ari !== 'string') {
    return null;
  }
  const parts = ari.split('/');
  return parts.length > 0 ? parts[parts.length - 1] : null;
}

// HTTP statuses worth retrying (rate limits and transient server errors).
const RETRYABLE_STATUSES = [429, 500, 502, 503, 504];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Execute one TWG GraphQL operation with validation and retries.
//
// requestTeamworkGraph is injected (api.asUser().requestTeamworkGraph bound
// by the caller) so unit tests can substitute a mock. It resolves to a
// Response-like with .status and .json() (verified backend signature).
//
// Returns the `data` object on success. Throws otherwise:
// - errors array non-empty -> Error listing each message verbatim.
// - missing data -> Error (HTTP 200 failures land here).
// - transient HTTP/network failure -> retried 3x with backoff, then thrown.
export async function executeTwg(requestTeamworkGraph, queryKey, variables) {
  const query = TWG_QUERIES[queryKey];
  const operationName = TWG_OPERATION_NAMES[queryKey];
  if (!query || !operationName) {
    throw new Error(`Unknown TWG query key: ${queryKey}`);
  }
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await requestTeamworkGraph(query, variables, operationName);
      if (RETRYABLE_STATUSES.includes(response.status)) {
        lastError = new Error(`TWG HTTP ${response.status} (attempt ${attempt}/3).`);
        await sleep(500 * attempt);
        continue;
      }
      const json = await response.json();
      const errors = Array.isArray(json.errors) ? json.errors : [];
      if (errors.length > 0) {
        const messages = errors.map((e) => (e && e.message ? e.message : JSON.stringify(e)));
        throw new Error(`TWG query ${operationName} failed: ${messages.join(' | ')}`);
      }
      if (!json.data) {
        throw new Error(
          `TWG query ${operationName} returned no data and no errors. ` +
          'If this persists, check that the read:graph:* scopes are granted: ' +
          'missing TWG scopes fail silently with empty results.'
        );
      }
      return json.data;
    } catch (error) {
      // Non-retryable TWG error payloads (thrown above) propagate at once.
      if (error && error.message && error.message.startsWith('TWG query')) {
        throw error;
      }
      lastError = error;
      await sleep(500 * attempt);
    }
  }
  throw new Error(
    `TWG query ${operationName} failed after 3 attempts: ` +
    `${lastError && lastError.message ? lastError.message : lastError}`
  );
}

// Pull node objects out of a Relay-style curated connection.
// data: the validated `data` object; field: e.g. "confluencePageContributors".
// Returns { nodes, hasNextPage }. Empty nodes with no errors is VALID and
// means "nothing linked" -- callers must not treat it as failure.
export function edgesToNodes(data, field) {
  const connection = data ? data[field] : null;
  const edges = connection && Array.isArray(connection.edges) ? connection.edges : [];
  const nodes = edges
    .map((edge) => (edge ? edge.node : null))
    .filter((node) => node !== null && node !== undefined);
  return {
    nodes,
    hasNextPage: !!(connection && connection.pageInfo && connection.pageInfo.hasNextPage),
  };
}
