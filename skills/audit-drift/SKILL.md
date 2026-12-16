---
name: audit-drift
description: Detect drift between sealed Confluence baselines and current page content for a Jira issue, and report traceability evidence for audits.
allowed-tools: audit-issue-drift seal-baseline list-drifted-issues query-traceability-graph
---

# Audit drift

Use this skill when the user asks whether a Jira issue's linked Confluence
content has changed since its baseline was sealed, or asks for traceability
evidence for an audit.

## Workflow

1. Call `query-traceability-graph` with the issue key to find the Confluence
   pages linked to the issue.
2. Call `audit-issue-drift` with the issue key to compare the sealed
   baselines against current page content.
3. Summarize per page: sealed version and hash, current version and hash,
   and whether drift was detected.
4. If the user confirms the current content is correct, offer to call
   `seal-baseline` with the page ID and issue key to seal a new baseline.
5. For portfolio questions ("which issues are in drift?"), call
   `list-drifted-issues`, optionally scoped with a project key, and list
   each issue key with its summary and status.

## Rules

- Never describe results as "compliant" or "certified". Use the phrase
  "traceability evidence for audits".
- If an action returns a STUB response, tell the user that step is not
  implemented yet instead of inventing results.
- If no baseline exists for a page, say so explicitly; do not guess.
