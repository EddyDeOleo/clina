// Pure helper: extract linked Jira issues from an issue payload's
// `issuelinks` field (Jira REST API).
//
// Why this exists: seeded demo issues whose epic parent could not be set at
// create time carry an explicit "Relates" issue LINK to the epic instead of
// a parent/child hierarchy relation. Teamwork Graph hierarchy traversal
// (jiraWorkItemHierarchy) does not return issue links, so the traceability
// tree supplements hierarchy results with these REST links, labelled as
// Jira links (never presented as Teamwork Graph output).
//
// Input shape (v3 REST, fields=issuelinks requested):
//   issue.fields.issuelinks = [
//     { type: { name: 'Relates' }, outwardIssue: { key, fields: { summary } } },
//     { type: { name: 'Blocks' }, inwardIssue: { key, fields: { summary } } },
//   ]
// Output: [{ key, summary, type }] de-duplicated by key, in payload order.
// Malformed entries are skipped; missing issuelinks yields [].

export function extractLinkedIssues(issue) {
  const links =
    issue && issue.fields && Array.isArray(issue.fields.issuelinks)
      ? issue.fields.issuelinks
      : [];
  const seen = new Set();
  const out = [];
  for (const link of links) {
    if (!link || typeof link !== 'object') {
      continue;
    }
    const other = link.outwardIssue || link.inwardIssue || null;
    if (!other || typeof other.key !== 'string' || other.key.length === 0) {
      continue;
    }
    if (seen.has(other.key)) {
      continue;
    }
    seen.add(other.key);
    out.push({
      key: other.key,
      summary:
        other.fields && typeof other.fields.summary === 'string'
          ? other.fields.summary
          : '',
      type: link.type && typeof link.type.name === 'string' ? link.type.name : '',
    });
  }
  return out;
}
