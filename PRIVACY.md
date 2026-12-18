# Clina — Privacy Policy

Clina is a prototype Forge app built by Eddy De Oleo (independent
developer) for Atlassian Codegeist 2026. It detects when Confluence
requirement pages change after a SHA-256 baseline was sealed against a
Jira issue, and records traceability evidence for audits. This page
states exactly what the app stores, based on a code audit.

## Where data is stored

All Clina data lives in Forge Key-Value Storage (KVS), provisioned per
installation on the customer's own Atlassian site, in the same data
residency location as the host Atlassian app. KVS is accessible only to
the app itself — not to other apps or directly to site users. The app
runs no external servers and sends nothing to the developer's systems.
The only network calls the app makes are to the customer's own Jira,
Confluence and Teamwork Graph APIs through Forge. The app makes no LLM
calls of its own.

## What is stored

Per sealed Confluence page (`baseline:<pageId>`):

- Jira issue key and Confluence page ID (strings)
- Sealed page version number and SHA-256 hash of the normalized text
- `sealedBy`: the Atlassian **account ID** of the user who sealed
- `sealedAt`: sealing timestamp
- `note`: optional free text entered by the user at seal time (empty by
  default)
- `text`: the sealed normalized page text, capped at 20,000 characters,
  kept only to produce a word-diff summary if the page later drifts.
  This can contain whatever is written on the sealed page.

Per issue (`links:<issueKey>`): the list of linked page IDs.

Per page background check (`status:<pageId>`): drift status, baseline
and current versions, last-change timestamp, `changedBy` (the Atlassian
account ID of the page's last editor), and check timestamp.

Per page audit trail (`audit:<pageId>`, capped at 50 events): timestamp,
event type, actor (account ID, or `app` for background checks) and a
short detail string containing the issue key, versions and hash prefix.

On Jira issues, the app writes only: the `clina-drift-detected` label,
a drift comment (page ID and version numbers), and a
`clina-drift-status` issue property (status, page ID, versions,
timestamp). The optional demo seeder also writes the `clina-demo`
label and fixed demo text that it created itself.

App logs contain issue keys, page IDs, statuses and error messages.
They do not contain emails, display names or account IDs.

Clina does **not** store email addresses or display names. Display
names shown in the traceability matrix are fetched live from Atlassian
Teamwork Graph at view time and are not persisted by the app.

The `text` field of a baseline is the sealed page's own content. If a
Confluence page contains personal data written on the page itself
(names, emails, free text), that content is copied into the sealed
baseline (capped at 20,000 characters) so drift diffs can be shown.

## Personal data reporting

Because Clina stores Atlassian account IDs (`sealedBy`, `changedBy`,
and audit `actor`), it reports them to Atlassian under the Personal
Data Reporting API (`privacy.reportPersonalData`, scope
`report:personal-data`), as described in Atlassian's user privacy
guide for app developers. A scheduled job runs daily; per the guide's
7-day cycle it reports each stored account ID at most once every 7
days, with the oldest stored timestamp for that account.

Atlassian answers per account:

- **No action required**: nothing changes.
- **Updated**: the account's data changed. Clina stores no names or
  emails to refresh, so it records a refresh timestamp and reports
  from that timestamp in the next cycle.
- **Closed**: the account is deleted. Clina replaces the account ID
  with the fixed placeholder `deleted-account` in every baseline,
  status record and audit entry that held it. Hashes, versions and
  timestamps are kept, so the audit trail stays valid without the ID.

Reporting sends only account IDs and timestamps, and only to
Atlassian. Nothing in this job's data leaves Atlassian infrastructure.

## Retention and deletion

Data is kept while the app is installed. On uninstall, Atlassian
soft-deletes the installation's Forge storage; per Atlassian's Forge
storage lifecycle documentation it is retained for 28 days (to allow
installation recovery) and then destroyed. Labels, comments and issue
properties written on Jira issues remain part of the customer's Jira
content after uninstall.

## Your rights and contact

Questions or erasure requests: use the support page at
https://github.com/EddyDeOleo/clina/issues . Because stored account IDs
sit in the installation's own Forge storage, uninstalling the app from
a site deletes them with that storage (subject to the 28-day recovery
retention above).

Clina is a hackathon prototype and is not a certified compliance tool.
It provides traceability evidence for audits; it does not certify that
any process or product is compliant.
