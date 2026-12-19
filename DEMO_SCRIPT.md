# Clina demo video — shot list (rehearsed Dec 19, prod 4.10.0)

Total budget ~3:35 (hard cap 4:15). One issue, one page, no dead air:
every wait is either pre-warmed off-camera or narrated over.

## Recording card

- Issue: **TD-4** "REQ-ALARM-001 risk: false-alarm fatigue assessment"
  (To Do, VERIFIED). Page: **4718594**. Baseline v30 = page v30.
- The live edit changes 700 → 800 events (makes page v31). Rovo seal
  then sets baseline v31. Done succeeds at the end.

## Setup (off-camera, before recording)

1. Edge maximized at 1920x1080. Zoom 125%: ⋯ menu → Zoom + twice.
   Hide the bookmarks bar (Ctrl+Shift+B). Close unrelated tabs.
2. Pre-open four tabs:
   - TD-4 issue: open the Clina panel, scroll the page so the
     "Clina drift status" heading sits near the top, panel at top.
   - Confluence page 4718594 (view mode, ready for Edit).
   - Clina traceability matrix: load once so it is warm, scroll so
     the table header + "No drifted issues" area is in view.
   - Rovo chat: open it on the TD-4 tab now, click the **Rovo**
     header button, type `Clina` in **Search agents**, click
     **Clina Audit Assistant**. Never type "@" in the chat box
     (the people picker shows names/emails).
3. Park the mouse bottom-left. Never hover the top-right avatar
   (profile popup shows the email), never click the bell.

## Shots

### 0:00–0:20 — Status (start state: TD-4 VERIFIED v30)

TD-4 tab is already framed. Point at the sidebar Clina lozenge
(VERIFIED), then the hero: baseline v30 vs page v30, short hash
with copy button, sealed-by/at. Say: "Status is visible without
opening anything; the panel is the evidence record."

### 0:20–0:50 — Edit one real sentence (Confluence)

Click **Edit**. Double-click the number **700** in this sentence
and type **800**, then **Publish**:

> "The occlusion alarm threshold is 700 events within the
> detection window."

Result: page v31. (Double-click selects the word; typing replaces it.)

### 0:50–1:20 — Drift (back on TD-4)

Click **Re-verify now**. Within ~5 s the hero flips to DRIFT
(v30 vs v31) with the tracked-changes word diff below it.
If the diff sits below the fold, scroll inside the panel a touch.
Say: "One real sentence — not formatting — flips the verdict
instantly, because the panel recomputes the hash live."

### 1:20–1:35 — Blocking (same tab)

Click the **To Do** status button (top-right). Pause 1 second
for the menu to render, then click **Done** (4th row).
A "Transition failed" toast appears bottom-left with the Clina
rejection naming page 4718594 (v30 -> v31). Hold still for the
full 5 seconds — the toast stays about 8 seconds.
Say: "Done stays closed while the evidence is drifted."

### 1:35–2:10 — Rovo audit (unavoidable wait ~25 s; narrate)

Chat is pre-opened with Clina Audit Assistant selected.
Type exactly: `audit drift for TD-4` then Enter.
First useful text ~5 s, complete answer ~25 s (budget 35 s).
Narrate over the wait: "The agent cites tool output — hashes,
versions, authors, timestamps." The status trigger also labels
TD-4 during this wait, which the matrix beat needs.

### 2:10–2:35 — Matrix (pre-warmed tab)

Switch to the matrix tab. Expected: "1 issue(s) flagged" with
the TD-4 DRIFT row. If it still says 0, click **Apply** once
(refresh ~1 s). Click **Export CSV** once; do not open the file.
Say: "The background trigger flagged the issue; the matrix is
the portfolio view."

### 2:35–3:10 — Rovo seal (unavoidable wait ~15 s to the card)

Same chat. Type exactly:
`seal a baseline for TD-4 with page 4718594` then Enter.
The "Please review" confirmation card appears (Seal baseline,
Page ID 4718594, Issue key TD-4). Dwell 3 seconds, click
**Confirm selected**. Say: "Sealing is a CREATE action:
Rovo asks before executing."

### 3:10–3:35 — Done succeeds (close)

TD-4 tab → **Re-verify now** → VERIFIED v31 vs v31.
Status dropdown → pause 1 s → **Done**. It succeeds now;
the pill shows Done beside the VERIFIED hero.
Close (VO): "Every claim is backed by tool output. Never
'compliant' — traceability evidence for audits. Honest limits:
the validator is fail-open, the background refresh can lag,
external MCP is Preview — but the panel always recomputes live."

## If something misbehaves on camera

- Done menu empty: wait 2 s and click the status button again.
- Matrix shows 0 flagged after Apply: say the trigger is still
  refreshing and move on; do not reload repeatedly (fresh loads
  take 4–8 s even warm — that is why the tab is pre-opened).
- Rovo slow (>60 s): keep narrating; the seal card follows the
  audit answer in the same chat. Never queue a second prompt.

## Privacy — do not do

- Never type "@" in Rovo chat (people picker shows emails).
  Select the agent via header → Search agents instead.
- Never hover/click the top-right avatar (email popup).
- Never click the notifications bell (badge count is fine).
- Never hover reporter/assignee names (hover cards).
- Keep mouse parked bottom-left between clicks.
- Record the browser window only, not the full desktop.
