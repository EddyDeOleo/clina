# Clina demo video script (under 4:30, English)

Site: https://one-atlas-fthd.atlassian.net (Jira + Confluence, light mode).
Recording issue: **TD-3** (To Do, VERIFIED). Page: **4718594**
"Infusion Pump - Alarm Requirements (REQ-ALARM-001)", baseline v22 = page v22.
The TD project has the production "Clina drift check" validator on its Done
transition. Dry-run verified Dec 18; Rovo answers can take 30–60 s: leave
the chat open and narrate over the wait, and pre-open the chat before
recording.

## 0:00–0:20 — Problem (voiceover, show the issue)

"Regulated medical software must prove its requirements did not change
silently after approval. Clina seals Confluence requirement pages against
Jira issues and produces traceability evidence for audits."

## 0:20–0:40 — Always-visible status (20s)

1. Point at the right sidebar: the Clina entry shows a VERIFIED lozenge.
2. "View app actions" → Clina: hero VERIFIED, baseline v22 vs current v22,
   sealed hash with copy, sealed-by/at attestation, audit timeline.

## 0:40–1:30 — Cause drift (50s)

1. Switch to the Confluence tab (page 4718594), Edit, change one real
   sentence (e.g. threshold 700 → 800 events), Publish.
2. Back in Jira, panel → "Re-verify now": DRIFT, baseline v22 vs current v23,
   sealed vs current hash, word-diff as tracked changes, changed-by/at.
3. "One real sentence — not formatting — flips the verdict instantly,
   because the panel recomputes the hash live."

## 1:30–1:50 — Closure blocking (20s)

1. Status dropdown → Done. Rejected: "Clina drift check: linked Confluence
   content changed since its sealed baseline (page 4718594 (v22 -> v23))."
2. "Done stays closed while the evidence is drifted."

## 1:50–2:10 — Traceability matrix (20s)

1. Apps → "Clina traceability matrix": TD-3 (and the other TD issues) now
   flagged DRIFT. Click "Export CSV" (mention it downloads; do not open).
2. Pointer line: "The matrix is powered by live Teamwork Graph queries;
   empty branches stay empty."

## 2:10–3:00 — Rovo audit (50s)

Pre-open the chat. First make Clina Audit Assistant the active agent:
type `@Clina` and select it from the suggestions. Then type exactly:
`audit drift for TD-3`
Agent answers with baseline v22 vs page v23, hash evidence, and the added
sentence. While it thinks, narrate: "The agent cites tool output —
hashes, versions, authors, timestamps."

## 3:00–3:45 — Rovo seal with confirmation (45s)

If the chat header does not show Clina Audit Assistant, type `@Clina`
and select it first. The general chat cannot run the seal action.
Then type exactly: `seal a baseline for TD-3 with page 4718594`
Point at the "Please review" confirmation card → Confirm → sealed.
"The seal is a CREATE action: Rovo asks before executing."

## 3:45–4:00 — Done succeeds (15s)

Move TD-3 to Done: succeeds now. Panel shows VERIFIED v23 vs v23.

## 4:00–4:30 — Close (voiceover, 30s)

"Every claim Clina makes is backed by tool output: hashes, versions,
authors, timestamps. Never 'compliant' — traceability evidence for
audits. Honest limits: the validator fails open on infrastructure
errors, background refresh can lag a few minutes, external MCP clients
are Preview. The panel always recomputes live."

Total: ~4:20. Cut if needed: the CSV click (1:50 shot shrinks to 10s),
or the close limits sentence — never cut the blocking rejection.
