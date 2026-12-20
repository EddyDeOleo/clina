# Clina demo video — shot list (rehearsed Dec 19, prod 4.11.0)

Total budget ~3:35 (hard cap 4:15). One issue, one page, no dead air:
every wait is either pre-warmed off-camera or narrated over.

## Recording card

- Issue: **TD-5** "REQ-ALARM-001 occlusion alarm verification -
  recording" (To Do, VERIFIED, zero comments). Page: **4718594**.
  Baseline v34 = page v34. TD-5 sealed last, so the trigger labels
  TD-5 on drift: the matrix shows exactly 1 flagged row.
- The live edit changes 700 → 800 events (makes page v35). Rovo seal
  then sets baseline v35. Done succeeds at the end.

## Setup (off-camera, before recording)

1. Edge maximized at 1920x1080. Zoom 125%: ⋯ menu → Zoom + twice.
   Hide the bookmarks bar (Ctrl+Shift+B). Close unrelated tabs.
2. Pre-open four tabs:
   - TD-5 issue: open the Clina panel, scroll the page so the
     "Clina drift status" heading sits near the top, panel at top.
   - Confluence page 4718594 (view mode, ready for Edit). The Edit
     button is the pencil **Edit** link top-right, next to Share.
     First editor open shows an "Organize your content with tabs"
     popup: click **Done** to dismiss it during setup, then
     **Close** without changes. The publish button is labeled
     **Update** (blue, top-right), not Publish.
   - Clina traceability matrix: load once so it is warm, scroll so
     the table header + "No drifted issues" area is in view.
   - Rovo chat: open it on the TD-4 tab now, click the **Rovo**
     header button, type `Clina` in **Search agents**, click
     **Clina Audit Assistant**. Never type "@" in the chat box
     (the people picker shows names/emails).
3. Park the mouse bottom-left. Never hover the top-right avatar
   (profile popup shows the email), never click the bell.

## Shots

### 0:00–0:20 — Status (start state: TD-5 VERIFIED v34)

TD-5 tab is already framed. Point at the sidebar Clina lozenge
(VERIFIED), then the hero: baseline v34 vs page v34, short hash
with copy button, sealed-by/at. Say: "Status is visible without
opening anything; the panel is the evidence record."

### 0:20–0:50 — Edit one real sentence (Confluence)

Click **Edit** (pencil, top-right). Double-click the number
**700** in this sentence and type **800** followed by a space
(the double-click also selects the trailing space), then click
the blue **Update** button top-right:

> "The occlusion alarm threshold is 700 events within the
> detection window."

Result: about 3 s later you are back in view mode with an
"Updated!" toast bottom-left; page is v35. Switch to Jira then.

### 0:50–1:20 — Drift (back on TD-5)

Click **Re-verify now**. Within ~5 s the hero flips to DRIFT
(v34 vs v35) with the tracked-changes word diff below it.
If the diff sits below the fold, scroll inside the panel a touch.
Say: "One real sentence — not formatting — flips the verdict
instantly, because the panel recomputes the hash live."

### 1:20–1:35 — Blocking (same tab)

Click the **To Do** status button (top-right). Pause 1 second
for the menu to render, then click **Done** (5th row).
A "Transition failed" toast appears bottom-left with the Clina
rejection naming page 4718594 (v34 -> v35). Hold still for the
full 5 seconds — the toast stays about 8 seconds.
Say: "Done stays closed while the evidence is drifted."

### 1:35–2:10 — Rovo audit (unavoidable wait ~25 s; narrate)

Chat is pre-opened with Clina Audit Assistant selected.
Type exactly: `audit drift for TD-5` then Enter.
First useful text ~5 s, complete answer ~25 s (budget 35 s).
Narrate over the wait: "The agent cites tool output — hashes,
versions, authors, timestamps." The status trigger also labels
TD-5 during this wait, which the matrix beat needs. One edit,
one flagged issue: only the baseline-owning issue is labeled.

### 2:10–2:35 — Matrix (pre-warmed tab)

Switch to the matrix tab. Expected: "1 issue(s) flagged" with
the TD-5 DRIFT row (only TD-5 is labeled; the other seeded
issues share the baseline but stay unlabeled). If it still
says 0, click **Apply** once (refresh ~1 s). Click **Export
CSV** once; do not open the file. Say: "One edit, one flagged
issue — the background trigger labels the baseline-owning issue;
the matrix is the portfolio view."

### 2:35–3:10 — Rovo seal (unavoidable wait ~15 s to the card)

Same chat. Type exactly:
`seal a baseline for TD-5 with page 4718594` then Enter.
The "Please review" confirmation card appears (Seal baseline,
Page ID 4718594, Issue key TD-5). Dwell 3 seconds, click
**Confirm selected**. Say: "Sealing is a CREATE action:
Rovo asks before executing."

### 3:10–3:35 — Done succeeds (close)

TD-5 tab → **Re-verify now** → VERIFIED v35 vs v35.
Status dropdown → pause 1 s → **Done**. It succeeds now;
the pill shows Done beside the VERIFIED hero.
Close (VO): "Every claim is backed by tool output. Never
'compliant' — traceability evidence for audits. Honest limits:
the validator is fail-open, the background refresh can lag,
external MCP and rovo:skill are Preview — but the panel always recomputes live."

## If something misbehaves on camera

- Done menu empty: wait 2 s and click the status button again.
- Matrix shows 0 flagged after Apply: say the trigger is still
  refreshing and move on; do not reload repeatedly (fresh loads
  take 4–8 s even warm — that is why the tab is pre-opened).
- Rovo slow (>60 s): keep narrating; the seal card follows the
  audit answer in the same chat. Never queue a second prompt.

## State reset (after a take, back to the clean start)

1. TD-5 status back to **To Do** (status dropdown).
2. Confluence: Edit → change **800** back to **700** (type a
   trailing space too) → **Update**.
3. Immediately on TD-5: panel → **Re-verify now** → **Re-seal
   baseline**. Do this within seconds of the edit, before the
   background trigger fires (~15 s or more): the seal then
   clears the label with no extra comment. Verify: VERIFIED
   at the new version, labels only `clina-demo`, matrix 0.

Comment math per take: the live edit posts exactly **1** Clina
comment on TD-5 (one per drift episode, de-duplicated), and
the reset edit posts **0** if you re-seal fast, 1 if the
trigger wins the race. The feed is never in frame during the
shots, and panel/matrix/labels always reset clean, so the
setup supports many takes; expect roughly one visible comment
per take accumulating in TD-5's feed. If that ever bothers
you, create another recording issue the same way (TD-5 was
created fresh and sealed via the panel at the then-current
page version; no page edit was needed to prepare it).

## Privacy — do not do

- Never type "@" in Rovo chat (people picker shows emails).
  Select the agent via header → Search agents instead.
- Never hover/click the top-right avatar (email popup).
- Never click the notifications bell (badge count is fine).
- Never hover reporter/assignee names (hover cards).
- Keep mouse parked bottom-left between clicks.
- Record the browser window only, not the full desktop.
