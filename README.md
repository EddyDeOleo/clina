<p align="center">
  <img src="docs/images/clina-banner.png" alt="Clina - catch silent requirement changes before the audit does" width="800">
</p>

# Clina — traceability evidence for audits

Clina is a Forge app for regulated medical-software teams (IEC 62304 /
21 CFR Part 11 style processes). It seals Confluence requirement pages as
baselines linked to Jira issues, detects when page content drifts from the
seal, blocks closure on drift, and exposes the evidence through a Rovo
agent, MCP tools, and Teamwork Graph queries.

Built for Atlassian Codegeist 2026 (Specialized Industries). Clina is not a
certified compliance tool: it produces **traceability evidence for audits**,
and every claim it makes is backed by tool output (hashes, versions,
authors, timestamps).

## Who it is for

- Quality/regulatory engineers who must show that requirements did not
  change silently after approval.
- Developers and auditors who need a fast answer to "did the spec move
  since we sealed it?".

## How it works

1. **Seal.** An engineer seals a Confluence page against a Jira issue. Clina
   normalizes the page body (formatting-only edits do not count), takes a
   SHA-256 hash, and stores `{issueKey, pageId, versionNumber, hash,
   sealedBy, sealedAt, note}` plus the sealed text (capped at 20,000
   characters; `textTruncated` records when the cap applied).
2. **Verify (instant).** Opening the Jira panel recomputes the hash of the
   page's current version and compares it with the seal: `VERIFIED`, `DRIFT`
   (with a word-diff summary), or `UNSEALED`.
3. **Refresh (background).** A Confluence `avi:confluence:updated:page`
   trigger re-checks affected issues within a few minutes and marks drifted
   ones (label + comment + issue property).
4. **Block.** A Jira workflow validator rejects transitions to Done while
   the issue is in drift.
5. **Ask.** The "Clina Audit Assistant" Rovo agent answers drift questions
   using the same core functions as the panel. Its tools are also exposed
   over MCP, and the traceability tree is powered by live Teamwork Graph
   queries.

## Architecture

```mermaid
flowchart LR
    subgraph UI[UI Kit / Custom UI]
        Panel[jira:issuePanel]
        Context[jira:issueContext]
        Matrix[jira:globalPage]
    end
    subgraph Rovo[Rovo]
        Agent[rovo:agent]
        Skill[rovo:skill]
        MCP[rovo:mcp]
        Actions[action x4]
    end
    subgraph Core[Backend functions]
        Resolver[resolver]
        Trigger[Confluence trigger]
        Validator[workflow validator]
        DynProps[dynamic properties]
        Lib[src/core: drift engine, store, jira, confluence, twg]
    end
    Panel --> Resolver
    Context --> Resolver
    Matrix --> Resolver
    Agent --> Skill
    Agent --> Actions
    MCP --> Actions
    Actions --> Lib
    Resolver --> Lib
    Trigger --> Lib
    Validator --> Lib
    DynProps --> Lib
    Lib --> Jira[(Jira REST)]
    Lib --> Conf[(Confluence REST)]
    Lib --> TWG[(Teamwork Graph)]
    Lib --> KVS[(Forge storage)]
```

All entry points (panel, trigger, validator, actions) call the same
`src/core/*` services. No logic is duplicated, and Clina makes zero Forge
LLM calls anywhere.

## Modules and bonus prizes

| Module | Keys | Bonus it supports |
| --- | --- | --- |
| `rovo:agent` | `clina-audit-agent` (skill + 4 actions) | Rovo Agent |
| `rovo:skill` | `audit-drift` (`skills/audit-drift/SKILL.md`) | Rovo Agent |
| `action` x4 | `audit-issue-drift`, `seal-baseline`, `list-drifted-issues`, `query-traceability-graph` | Rovo Agent |
| `rovo:mcp` | `clina-mcp` (the 4 actions as tools) | rovo:mcp |
| Teamwork Graph (curated queries, `api.asUser().requestTeamworkGraph`) | see below | Teamwork Graph |
| `jira:issuePanel`, `jira:issueContext` (+ dynamic lozenge), `jira:globalPage` | `clina-hello-world-panel`, `clina-issue-context`, `clina-global-page` | - |
| `trigger` (`avi:confluence:updated:page`), `jira:workflowValidator` | `confluence-page-drift-trigger`, `clina-closure-validator` ("Clina drift check") | - |
| `scheduledTrigger` (daily) | `privacy-report-trigger` (Personal Data Reporting job) | - |

### Teamwork Graph queries used

Five curated typed queries in `src/core/twg.js`, each called with
`operationName` identical to the query name (`clina_` prefix):

- `clina_issueHierarchy` — related work items for an issue (parent,
  children, linked issues).
- `clina_pageContributors` — authors of a Confluence page.
- `clina_pageOwners` — approvers/owners of a page.
- `clina_pageCreator` — creator of a page.
- `clina_linkedPages` — pages linked from a page.

Results are valid only with `data` and no `errors` (failures can return
HTTP 200); transient errors retry, and every UI section shows its own
ok/empty/error status. Raw `cypherQuery` is not used (unavailable to new
apps); no persisted query was needed.

### External MCP clients (Preview, optional)

Tools are always available to Rovo agents. External clients (Cursor,
Claude Code, …) need a site/org admin to enable exposure per installation:
Atlassian Administration → Apps → Sites → your site → Connected apps →
Clina → app details → Tools → turn on the tools. Endpoint:
`https://mcp.atlassian.com/forge/<appId-UUID>`. Connecting opens an OAuth
consent screen (site + scopes + tools); tool calls run with the invoking
user's site permissions. Verified on our demo site: sharing enabled,
Tools toggled on in Connected apps, OAuth discovery / dynamic client
registration / consent / token minting all work. Not verified: an actual
tool call from an external client. Tokens minted through the standard
flow carry the Jira/Confluence audiences, not the Forge resource, and
the endpoint answers 401 to them; the pushed-authorization path with an
explicit `resource` parameter additionally requires a manually
configured developer-console app rather than a dynamically registered
client. No stronger claim is made: the `rovo:mcp` module is deployed
with its tools list, and the Rovo agent calls its actions through the
`rovo:agent` module, not through `rovo:mcp`. An external `tools/call`
is not verified (see Limits).

## Install (judges)

Prerequisites: a Jira + Confluence Cloud site where you are admin, and the
installation link from the developer (Distribution → Sharing).

Rovo features (the Clina Audit Assistant agent and its tools) need a
Rovo-enabled site. On a site without Rovo, the issue panel, the
traceability matrix page, the drift engine and the workflow validator
still work exactly as described below; only the agent chat is absent.

1. Open the installation link, choose your site, and install on **both**
   Jira and Confluence (the app needs both products; one install per
   product from the same link).
2. Review the scope consent screen (Jira read/write, Confluence read and
   page create for the demo seeder, app storage, Teamwork Graph reads,
   personal-data reporting — 10 scopes in total)
   and accept. You must be a site admin to install an app. The site must
   run **both** Jira and Confluence: the app is registered for both
   products, so the install link only works on sites that have both.
   The link always installs the latest production version. Minor
   production updates apply automatically; a new major version (added
   scopes) is not applied automatically — a site admin must upgrade and
   re-consent. The developer can keep deploying to production after
   sharing is enabled; sites simply pick up the new version as above.
3. In Jira, open any issue: the Clina sidebar entry shows a live status
   lozenge; "View app actions" → Clina opens the full panel.
4. In the header, Apps → "Clina traceability matrix" opens the portfolio
   page.
5. Optional — to enforce closure blocking: Project settings → Workflows →
   edit the workflow → Done transition → Validators → Add → "Clina drift
   check" → Publish (company-managed project, admin). Note: with both the
   development and production installs on one site, two identical "Clina
   drift check" entries appear. Attach one, try to close a drifted issue,
   and check which environment logs
   `[clina] validator verdict for <KEY>: DRIFT.` (`forge logs -e
   production` or `-e development`); the one that logged is the one you
   attached. On a judge's site only production exists, so there is no
   ambiguity.

## Try it in 3 minutes (judges)

On your own site, with any Jira issue and any Confluence page:

1. Open the issue → Clina panel → enter the page ID or URL → Seal
   baseline. Status becomes VERIFIED.
2. Edit one real sentence on the Confluence page → back in Jira,
   Re-verify. Status becomes DRIFT with versions, author, and a word-diff
   summary. (A bold-only edit keeps VERIFIED: formatting is ignored.)
3. Try to move the issue to Done: the validator rejects it with the drift
   evidence. Re-seal, then Done succeeds.
   **Project type matters for this step.** New Jira projects are
   team-managed by default. The Done-blocking validator works only in
   **company-managed** projects: when creating the project (Templates →
   pick a template → step 2, "Select how your space is managed"), choose
   **Company-managed** ("Select a company-managed space"). Every other
   feature — issue panel, sidebar status, traceability matrix, demo
   seeder, CSV export, and Rovo — works in any project type.
4. In Rovo Chat: `@Clina Audit Assistant audit drift for <KEY>`, then
   `which issues are in drift?`, then `seal a baseline for <KEY> with
   page <ID>` (note the confirmation card before the seal runs).
5. Open Apps → "Clina traceability matrix": the drifted-issues table with
   a project filter and CSV export.

A one-click "Create demo content" seeder on the matrix page creates the
sample requirements page ("Infusion Pump - Alarm Requirements
(REQ-ALARM-001)") plus linked epic, implementation, test and risk issues
with sealed baselines, in any space and project you choose: enter a
space ID (or any page URL in the space) and a project key. It is
idempotent — running it again reuses the same page and issues and
reports `already-sealed` instead of duplicating anything. There is no
automated reset button: deleting pages and issues would need destructive
delete scopes, so to clean up, delete the seeded page and the issues
labelled `clina-demo` manually (or simply leave them; re-running the
seeder reuses them).

**Finding the seeder values.** Confluence shows only the space *key*
(for example `MFS`), but the seeder accepts the numeric space ID or any
page URL in the space. To get the numeric ID: while logged in to your
site, open `https://<your-site>.atlassian.net/wiki/api/v2/spaces`, find
your space by name or key, and copy its numeric `id` field. The Jira
project key is the prefix of your issue keys (for example `DEMO` in
`DEMO-1`).

## Develop

- `npm install` (root and `static/hello-world`), `npm test` (unit tests
  for the drift engine, the TWG client, seal/refresh cleanup, drift-notify
  dedupe, the validator verdict message, the privacy job and the demo
  seeder).
- `forge lint` after every manifest change; `forge deploy -e development`
  often; install with `forge install --site <url> --product <jira|
  confluence> --environment development`.
- Agent skills folders (`.claude/skills`, …) are generated and not
  committed: regenerate with `forge skills install`.

## Limits and tradeoffs

- The validator is **fail-open by design**: if it cannot reach Confluence
  or storage (infrastructure error), it allows the transition and logs the
  error rather than freezing every closure in the project. Drift verdicts
  themselves always block.
- **UNSEALED issues are not blocked**: only issues with a sealed baseline
  that drifted are rejected. Sealing is the explicit act that opts an
  issue into enforcement.
- The validator guards whatever project shares the workflow it is
  attached to. On our demo site the TD project shares the MOBL workflow
  scheme, so the "Clina drift check" on that Done transition also
  governs MOBL. That is harmless there (fail-open, and MOBL issues are
  UNSEALED), but on a judge's site check your workflow scheme before
  attaching: one validator on a shared Done transition covers every
  project in the scheme.
- The Confluence trigger can lag (observed up to ~3 minutes); the panel
  always recomputes live, so the demo never depends on the trigger.
- Baselines are stored **per page, not per issue** (`baseline:<pageId>`
  in Forge storage). When several issues are sealed against the same
  page, the last issue to seal owns the baseline: the background trigger
  labels and comments only that issue, so one page edit flags one issue
  in the matrix. The panels of the other linked issues still recompute
  DRIFT live against the shared page baseline, and the validator blocks
  them the same way. Re-sealing any one linked issue replaces the shared
  baseline for all of them. This is a known design limitation; per-issue
  baselines are a possible next step.
- Preview modules are used (`jira:workflowValidator`, `rovo:mcp`,
  `rovo:skill`, Teamwork Graph): stable and supported, but subject to shorter
  deprecation windows than GA.
- Teamwork Graph runs as the user only (`asUser`); background contexts
  (trigger, validator, lozenge) never call it.
- Single-site, multi-app compatibility (Jira required, Confluence
  connected): the app must be installed on both products of the same site.
- External MCP exposure is Preview and per-installation. Verified:
  admin enablement (Tools on in Connected apps), OAuth discovery,
  dynamic client registration, consent and token minting. Not verified:
  a tool call from an external MCP client — tokens minted through the
  standard flow do not carry the Forge resource as audience and the
  endpoint returns 401 (details above). The `rovo:mcp` module is
  deployed with its tools list; the Rovo agent's actions run via
  `rovo:agent`, and no stronger MCP claim is made.
- Clina is traceability evidence for audits, not a certified compliance
  tool. It never says "compliant" or "certified", and the agent refuses to
  certify anything without tool output.

