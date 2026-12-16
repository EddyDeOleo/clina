# Clina demo script (running notes, target: under 5 minutes on video)

Demo site: https://one-atlas-fthd.atlassian.net (Forge demo site, active until 2027-03-15).
Environment: development. Run `forge install list` to confirm the version.

## 0. One-time setup (before recording)

Verified pair (Dec 16): issue PLAT-33510 + Confluence page 3571713
("Requisito REQ-1: Alarma de bomba de infusión"). PLAT is company-managed.

1. On the demo site, pick a Jira project with at least one issue (note its key).
   For step 4 the project MUST be company-managed (validator attaches only there).
2. Pick a Confluence page to link to that issue (copy its page ID from the URL).
3. Confirm Rovo Chat is visible (Chat button in top nav in Jira/Confluence).
   Verified Dec 16: "Ask Rovo" button + chat bubble visible on the demo site.

## 1. Seal a baseline (4A + 4B) — 60 seconds

1. Open the Jira issue, click "View app actions" (near the summary), then "Clina".
   The panel renders inline (DEV badge) — it is NOT auto-visible on the issue.
2. Panel shows Status UNSEALED ("No pages sealed for this issue yet").
3. Paste the Confluence page ID (or full URL) plus a note, click "Seal baseline".
4. Panel now shows VERIFIED with "Baseline vN vs current vN".

## 2. Cause drift and re-verify live (4B) — 60 seconds

1. Edit the Confluence page: change a real sentence, publish.
2. Back on the issue, click "Re-verify now" in the Clina panel (instant, no waiting).
3. Panel shows DRIFT with "Baseline vN vs current vN+1", change time and author.
4. Formatting-only check (optional): bold a word, publish, re-verify -> still
   VERIFIED, showing "(formatting-only change, still verified)".

## 3. Background trigger (4B) — mention, do not wait

1. Within ~3 minutes of the page edit, the trigger adds the
   `clina-drift-detected` label, a drift comment, and the
   `clina-drift-status` issue property.
2. Show `forge logs -e development --since 15m` with the
   `[clina] page <id> refresh: DRIFT ...` line.

## 4. Closure blocking (4C) — 90 seconds

Attach the validator once (Jira admin, company-managed project):
1. Top-right gear -> Jira settings -> Issues -> Workflows.
2. Search the project workflow (e.g. "PLAT") -> row Actions (...) -> Edit.
3. In the editor, switch Diagram -> Text, click the "Done" transition.
4. In the transition panel: "Add validate details rule" -> "Clina drift check"
   (under MARKETPLACE RULES) -> Select -> Add -> "Update workflow".
Then demo it:
4. With drift open, move the issue to Done -> transition is rejected with the
   Clina error message.
5. In the Clina panel, click "Seal baseline" again (re-seal clears drift).
6. Move the issue to Done -> transition succeeds.

## 5. Always-visible status (4G) — 20 seconds

1. Look at the issue sidebar: the Clina entry shows a live lozenge
   (VERIFIED green / DRIFT red / UNSEALED grey) without opening anything.
2. Expand it for the same panel; the issue panel ("View app actions" -> Clina)
   keeps the full workspace. No clicks needed to see the state.

## 6. Rovo agent (4D + 4F) — 60 seconds

1. Click "Ask Rovo", @-mention the "Clina Audit Assistant" agent, ask:
   "audit drift for PLAT-33510". The agent calls the audit action and reports
   status, versions and change author.
2. Ask "which issues are in drift?" — portfolio answer from the drift label.
3. Ask "seal a baseline for PLAT-33510 with page 3571713": Rovo shows a
   confirmation card first (CREATE verb), then seals and returns the evidence
   (hash, versions, author, timestamp).

## 7. Traceability matrix + Teamwork Graph (4E + 4G) — 60 seconds

1. In the Clina panel, open "Traceability tree": related work plus per-page
   authors, approvers, creator and linked pages from live Teamwork Graph
   curated queries (each section shows ok/empty/error honestly).
2. Header Apps menu -> "Clina traceability matrix": portfolio table of drifted
   issues with a project filter and CSV export for audit evidence.

Total: about 5 minutes (sections 1+2+4+6+7; section 3 is voiceover only).
