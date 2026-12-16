# Clina demo video script (under 4:30, English)

Site: https://one-atlas-fthd.atlassian.net (Jira + Confluence).
Starting state: issue PLAT-33510 is Done and VERIFIED (baseline v7 vs
current v7). If it shows DRIFT when you record, click "Re-verify now",
then "Seal baseline" with page 3571713 first (20 seconds).

## 0:00–0:20 — Problem (voiceover, show the issue)

"Regulated medical software must prove its requirements did not change
silently after approval. Clina seals Confluence requirement pages against
Jira issues and produces traceability evidence for audits."

## 0:20–0:50 — Always-visible status (30s)

1. Open PLAT-33510.
2. Point at the right sidebar: the Clina entry shows a green VERIFIED
   lozenge without opening anything.
3. Expand it: same live status. Open "View app actions" → Clina: the full
   panel (status, versions v7 vs v7, author, timestamp).

## 0:50–1:40 — Cause drift (50s)

1. Open the linked Confluence page 3571713 ("Requisito REQ-1").
2. Click Edit, change one real sentence (e.g. alter a dosage number),
   click Publish/Update.
3. Back in Jira, panel → "Re-verify now": status flips to DRIFT, baseline
   v7 vs current v8, word-diff summary (+N/−M with sample words).
4. Scroll the sidebar: the lozenge is now red DRIFT.

## 1:40–2:10 — Closure blocking (30s)

1. Status dropdown → move the issue to In Progress, then back to Done.
2. The transition is rejected: "Clina drift check: linked Confluence
   content changed since its sealed baseline (page 3571713 (v7 -> v8))."
3. Panel → "Seal baseline" with page 3571713 → VERIFIED → move to Done:
   succeeds.

## 2:10–3:10 — Rovo agent (60s)

1. Click "Ask Rovo", type `@Clina`, pick "Clina Audit Assistant".
2. Prompt 1: `audit drift for PLAT-33510` → versions, hash, author.
3. Prompt 2: `which issues are in drift?` → portfolio answer.
4. Prompt 3: `seal a baseline for PLAT-33510 with page 3571713` →
   point at the "Please review" confirmation card → Confirm → sealed
   evidence (version, hash, timestamp).

## 3:10–3:50 — Traceability matrix (40s)

1. Panel → "Traceability tree": related work plus per-page authors,
   approvers, creator and linked pages from live Teamwork Graph queries
   (each section shows ok/empty/error).
2. Header Apps → "Clina traceability matrix": drifted-issues table,
   type a project key → Apply, then Export CSV (open the downloaded
   `clina-drift-matrix.csv`).

## 3:50–4:20 — Close (voiceover, 30s)

"Every claim Clina makes is backed by tool output: hashes, versions,
authors, timestamps. It never calls it compliant — it is traceability
evidence for audits. Validator fails open on infrastructure errors by
design; background refresh can lag a few minutes; the panel always
recomputes live."

Total: ~4:20.
