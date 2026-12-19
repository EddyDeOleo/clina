import React, { useEffect, useState } from 'react';
import { events, invoke, view } from '@forge/bridge';

import './App.css';

// Clina Custom UI. One bundle serves three modules: the issue panel and
// the issue context panel (both render <Panel/>), and the global page
// (renders <Matrix/>). The branch is the module type from
// view.getContext(), verified on every load.
//
// Design (frontend-only pass, Dec 2026): the surface reads as an audit
// record. A status hero (icon + word + one-line summary) leads, each
// sealed page is an evidence record with version/hash/attestation rows, a
// word diff rendered as tracked changes, and an audit timeline. Colors
// come from Atlassian design tokens enabled via view.theme.enable(); see
// App.css. Status is never color-only: icon and word always accompany it.

// --- Small inline icons (stroke style, currentColor, decorative) ---
function IconCheck({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}
function IconAlert({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}
function IconUnsealed({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9" strokeDasharray="3.5 3" />
      <path d="M12 8v4" />
      <path d="M12 16h.01" />
    </svg>
  );
}
function IconCopy({ size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function statusIcon(status, size) {
  if (status === 'VERIFIED') return <IconCheck size={size} />;
  if (status === 'DRIFT') return <IconAlert size={size} />;
  return <IconUnsealed size={size} />;
}

// Status lozenge: icon + word, with an accessible name that spells out
// what the state means (never rely on color alone).
function StatusLozenge({ status, meaning }) {
  const cls = status === 'VERIFIED' ? 'verified' : status === 'DRIFT' ? 'drift' : 'unsealed';
  return (
    <span
      className={`clina-lozenge clina-lozenge--${cls}`}
      role="status"
      aria-label={meaning ? `Status: ${status}. ${meaning}` : `Status: ${status}`}
    >
      {statusIcon(status, 12)}
      {status}
    </span>
  );
}

// Short hash with a copy button for the full value. Clipboard access can
// fail inside iframes, so this degrades gracefully: the full hash is in
// the title tooltip and selectable text either way.
function HashValue({ hash }) {
  const [copied, setCopied] = useState(false);
  if (!hash) return <span className="clina-muted">—</span>;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(hash);
    } catch (err) {
      const area = document.createElement('textarea');
      area.value = hash;
      document.body.appendChild(area);
      area.select();
      try { document.execCommand('copy'); } catch (e) { /* tooltip remains */ }
      area.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <span className="clina-hash">
      <span className="clina-mono" title={hash}>{hash.slice(0, 12)}…</span>
      <button
        type="button"
        className="clina-copy-btn"
        onClick={copy}
        aria-label={copied ? 'Copied' : 'Copy full hash'}
        title={copied ? 'Copied' : 'Copy full hash'}
      >
        {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
      </button>
    </span>
  );
}

function Loading({ text }) {
  return (
    <div className="clina-loading" role="status">
      <span className="clina-spinner" aria-hidden="true" />
      {text}
    </div>
  );
}

function App() {
  const [moduleType, setModuleType] = useState(null);

  useEffect(() => {
    // Enable Atlassian theming (design tokens + light/dark) for Custom UI.
    // Progressive enhancement: if it fails, CSS fallbacks keep the UI
    // legible in light mode.
    view.theme.enable().catch(() => {});
    // view.getContext resolves { extension: { type, issue? }, ... }. The
    // global page has no issue; panels always do.
    view.getContext().then(
      (context) => {
        const type =
          context && context.extension && context.extension.type ? context.extension.type : '';
        setModuleType(type);
      },
      () => setModuleType('unknown')
    );
  }, []);

  if (moduleType === null) {
    return (
      <div className="clina-root">
        <Loading text="Loading Clina…" />
      </div>
    );
  }
  if (moduleType === 'jira:globalPage') {
    return <Matrix />;
  }
  return <Panel compact={moduleType === 'jira:issueContext'} />;
}

// Issue view: live drift status hero, per-page evidence records, seal /
// re-seal form, and the Teamwork Graph traceability tree. The context
// panel version is identical but starts with the tree collapsed
// (compact), since that surface is a narrow sidebar slot.
function Panel({ compact }) {
  const [status, setStatus] = useState(null);
  const [matrix, setMatrix] = useState(null);
  const [matrixError, setMatrixError] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pageIdOrUrl, setPageIdOrUrl] = useState('');
  const [note, setNote] = useState('');
  const [showTree, setShowTree] = useState(!compact);

  const load = async () => {
    setError(null);
    try {
      const result = await invoke('getDriftStatus');
      setStatus(result);
    } catch (err) {
      setError(err && err.message ? err.message : String(err));
    }
  };

  const loadTree = async () => {
    setMatrixError(null);
    try {
      const result = await invoke('getTraceabilityMatrix');
      setMatrix(result);
    } catch (err) {
      setMatrixError(err && err.message ? err.message : String(err));
    }
  };

  useEffect(() => {
    load();
    if (!compact) {
      loadTree();
    }
    // Refresh whenever the issue changes underneath the open panel.
    const subscription = events.on('JIRA_ISSUE_CHANGED', load);
    return () => {
      subscription.then((sub) => sub.unsubscribe());
    };
  }, []);

  const seal = async () => {
    setBusy(true);
    setError(null);
    try {
      await invoke('sealBaseline', { pageIdOrUrl, note });
      setPageIdOrUrl('');
      setNote('');
      await load();
    } catch (err) {
      setError(err && err.message ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (!status && !error) {
    return (
      <div className="clina-root clina-root--panel">
        <Loading text="Loading Clina drift status…" />
      </div>
    );
  }

  const drifted = Boolean(status && status.pages.some((p) => p.pageStatus === 'DRIFT'));
  const heroSentence = !status
    ? ''
    : status.status === 'VERIFIED'
      ? 'Every sealed page matches its baseline. The evidence below is the record an auditor would ask for.'
      : status.status === 'DRIFT'
        ? 'At least one sealed page no longer matches its baseline. Review the tracked changes, then re-seal if the change is approved.'
        : 'No sealed baseline yet. Seal a page below to start collecting traceability evidence for this issue.';

  return (
    <div className="clina-root clina-root--panel">
      <h3 className="clina-h">Clina drift status</h3>
      {error && (
        <div className="clina-alert" role="alert">
          <strong>Error: </strong>
          <span>{error}</span>
        </div>
      )}
      {status && (
        <>
          <div
            className={`clina-hero clina-hero--${status.status === 'VERIFIED' ? 'verified' : status.status === 'DRIFT' ? 'drift' : 'unsealed'}`}
            role="status"
            aria-label={`Clina status for ${status.issueKey}: ${status.status}`}
          >
            <span className="clina-hero-icon" aria-hidden="true">{statusIcon(status.status, 22)}</span>
            <div>
              <div className="clina-hero-word">{status.status}</div>
              <div className="clina-hero-summary">{heroSentence}</div>
              <div className="clina-small clina-muted" style={{ marginTop: 4 }}>
                Issue {status.issueKey}
              </div>
            </div>
          </div>

          {status.pages.length === 0 && (
            <div className="clina-empty">
              No pages are sealed for this issue yet. Enter a Confluence page ID or URL in the
              seal form below to create the first baseline.
            </div>
          )}
          {status.pages.map((page) => (
            <PageRecord key={page.pageId} page={page} />
          ))}
        </>
      )}

      <h4 className="clina-h4">Seal a baseline</h4>
      {drifted && (
        <p className="clina-small clina-muted" style={{ marginTop: 0 }}>
          Re-sealing replaces the baseline with the page&apos;s current version. The previous
          seal stays visible in the audit timeline, so the history is not lost.
        </p>
      )}
      <div className="clina-field">
        <label className="clina-label" htmlFor="clina-page-input">Page ID or URL</label>
        <input
          id="clina-page-input"
          className="clina-input"
          type="text"
          value={pageIdOrUrl}
          onChange={(e) => setPageIdOrUrl(e.target.value)}
          placeholder="123456 or full page URL"
          aria-describedby="clina-page-help"
        />
        <div id="clina-page-help" className="clina-small clina-muted" style={{ marginTop: 4 }}>
          The page whose current content becomes the sealed baseline for this issue.
        </div>
      </div>
      <div className="clina-field">
        <label className="clina-label" htmlFor="clina-note-input">Note (optional)</label>
        <input
          id="clina-note-input"
          className="clina-input"
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. sealed for release 2.4 audit"
        />
      </div>
      <div className="clina-btn-row">
        <button
          type="button"
          className="clina-btn clina-btn--primary"
          onClick={seal}
          disabled={busy || !pageIdOrUrl}
          aria-busy={busy}
        >
          {busy ? 'Sealing…' : drifted ? 'Re-seal baseline' : 'Seal baseline'}
        </button>
        <button type="button" className="clina-btn" onClick={load} disabled={busy}>
          Re-verify now
        </button>
      </div>

      <h4 className="clina-h4">
        Traceability tree{' '}
        <button
          type="button"
          className="clina-btn clina-btn-small"
          aria-expanded={showTree}
          onClick={() => {
            const next = !showTree;
            setShowTree(next);
            if (next && !matrix) {
              loadTree();
            }
          }}
        >
          {showTree ? 'Hide' : 'Show'}
        </button>
      </h4>
      {showTree && !matrix && !matrixError && <Loading text="Loading Teamwork Graph data…" />}
      {showTree && matrixError && (
        <div className="clina-alert" role="alert">
          <strong>Tree error: </strong>
          <span>{matrixError}</span>
        </div>
      )}
      {showTree && matrix && <Tree matrix={matrix} />}
    </div>
  );
}

// One sealed page as an evidence record: identity + status in the head,
// version/hash/attestation rows, the word diff as tracked changes, and
// the audit timeline. A linked page without a baseline shows an honest
// unsealed record instead of pretending there is evidence.
function PageRecord({ page }) {
  const meaning =
    page.pageStatus === 'VERIFIED'
      ? 'content matches the sealed baseline'
      : page.pageStatus === 'DRIFT'
        ? 'content differs from the sealed baseline'
        : 'no sealed baseline for this page';
  return (
    <section className="clina-record" aria-label={`Page ${page.pageId}`}>
      <div className="clina-record-head">
        <span className="clina-record-title">
          {page.title || page.pageId} <span className="clina-muted clina-small">({page.pageId})</span>
        </span>
        <StatusLozenge status={page.pageStatus} meaning={meaning} />
      </div>

      {page.pageStatus === 'UNSEALED' && (
        <div className="clina-section clina-muted">
          No sealed baseline for this page yet. Seal it below to start tracking changes.
        </div>
      )}

      {page.baselineVersion !== undefined && (
        <>
          <dl className="clina-rows">
            <div className="clina-row">
              <dt>Baseline version</dt>
              <dd>v{page.baselineVersion}</dd>
            </div>
            <div className="clina-row">
              <dt>Current version</dt>
              <dd>
                v{page.currentVersion}
                {page.formatOnlyBump ? (
                  <span className="clina-muted"> (formatting-only change — still verified)</span>
                ) : null}
              </dd>
            </div>
            <div className="clina-row">
              <dt>Sealed hash</dt>
              <dd><HashValue hash={page.hash} /></dd>
            </div>
            {page.pageStatus === 'DRIFT' && (
              <div className="clina-row">
                <dt>Current hash</dt>
                <dd><HashValue hash={page.currentHash} /></dd>
              </div>
            )}
            {page.sealedBy && (
              <div className="clina-row">
                <dt>Sealed by</dt>
                <dd>{page.sealedBy}</dd>
              </div>
            )}
            {page.sealedAt && (
              <div className="clina-row">
                <dt>Sealed at</dt>
                <dd>{page.sealedAt}</dd>
              </div>
            )}
            {page.changedAt && (
              <div className="clina-row">
                <dt>Last page change</dt>
                <dd>{page.changedAt}{page.changedBy ? ` by ${page.changedBy}` : ''}</dd>
              </div>
            )}
          </dl>

          {page.diff && (
            <div className="clina-diff">
              <div className="clina-diff-counts">
                Word changes: +{page.diff.addedCount} added, −{page.diff.removedCount} removed
              </div>
              {page.diff.addedSample.length > 0 && (
                <div className="clina-diff-line">
                  <span className="clina-diff-label clina-diff-label--add">Added</span>
                  <span className="clina-diff-words">
                    {page.diff.addedSample.slice(0, 8).map((word, i) => (
                      <span key={`add-${i}`} className="clina-ins">{word}</span>
                    ))}
                  </span>
                </div>
              )}
              {page.diff.removedSample.length > 0 && (
                <div className="clina-diff-line">
                  <span className="clina-diff-label clina-diff-label--del">Removed</span>
                  <span className="clina-diff-words">
                    {page.diff.removedSample.slice(0, 8).map((word, i) => (
                      <span key={`del-${i}`} className="clina-del">{word}</span>
                    ))}
                  </span>
                </div>
              )}
            </div>
          )}
          {page.diffUnavailableReason && (
            <div className="clina-section clina-muted">{page.diffUnavailableReason}</div>
          )}

          {Array.isArray(page.auditTrail) && page.auditTrail.length > 0 && (
            <ol className="clina-timeline" aria-label="Audit timeline">
              {page.auditTrail.map((event, i) => (
                <li key={`audit-${i}`}>
                  <div>{event.detail || event.event}</div>
                  <div className="clina-timeline-time">
                    {event.ts}
                    {event.actor ? ` · ${event.actor}` : ''}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

// Read-only rendering of the getTraceabilityMatrix result with
// per-section honesty (each section shows its ok/empty/error status;
// empty stays empty). Page authors render first because TWG page queries
// return data on the demo site, while issue hierarchy is often empty for
// leaf issues; related work (TWG hierarchy plus explicit Jira links,
// labelled as such) closes the tree.
function Tree({ matrix }) {
  const linkedIssues = Array.isArray(matrix.linkedIssues) ? matrix.linkedIssues : [];
  return (
    <div className="clina-record">
      {matrix.pages.map((page) => (
        <div key={page.pageId}>
          <div className="clina-section">
            <div className="clina-section-title">Page {page.pageId}</div>
            <div>
              <strong>Authors</strong>{' '}
              <span className="clina-section-status">({page.contributorsStatus})</span>:{' '}
              {page.contributors.length === 0
                ? <span className="clina-none">none</span>
                : page.contributors.map((u) => u.name || u.accountId).join(', ')}
            </div>
            <div>
              <strong>Approvers / owners</strong>{' '}
              <span className="clina-section-status">({page.ownersStatus})</span>:{' '}
              {page.owners.length === 0
                ? <span className="clina-none">none</span>
                : page.owners.map((u) => u.name || u.accountId).join(', ')}
            </div>
            <div>
              <strong>Creator</strong>{' '}
              <span className="clina-section-status">({page.creatorStatus})</span>:{' '}
              {page.creator
                ? page.creator.name || page.creator.accountId
                : <span className="clina-none">none</span>}
            </div>
            <div>
              <strong>Linked pages</strong>{' '}
              <span className="clina-section-status">({page.linkedPagesStatus})</span>:{' '}
              {page.linkedPages.length === 0
                ? <span className="clina-none">none</span>
                : page.linkedPages.map((p) => p.title || p.id).join(', ')}
            </div>
          </div>
        </div>
      ))}
      <div className="clina-section">
        <div className="clina-section-title">
          Related work{' '}
          <span className="clina-section-status">(Teamwork Graph hierarchy: {matrix.hierarchyStatus})</span>
        </div>
        {matrix.relatedIssues.length === 0 ? (
          <span className="clina-none">none found</span>
        ) : (
          <span>{matrix.relatedIssues.map((r) => `${r.key} ${r.summary}`).join('; ')}</span>
        )}
        {linkedIssues.length > 0 && (
          <div>
            <strong>Jira links</strong>{' '}
            <span className="clina-section-status">({matrix.linksStatus || 'ok'})</span>:{' '}
            <span>
              {linkedIssues
                .map((l) => `${l.key} ${l.summary}${l.type ? ` (${l.type})` : ''}`)
                .join('; ')}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

// Admin demo seeder (Phase 5.2): creates the English requirements page plus
// epic/implementation/test/risk issues with remote links and sealed
// baselines. Idempotent: the backend reuses the same objects on re-runs and
// reports created-vs-reused for every step, including verbatim errors.
// onSeeded(result) lets the guided tour below mark its first step done.
function DemoSeed({ onSeeded }) {
  const [spaceInput, setSpaceInput] = useState('');
  const [projectKey, setProjectKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const outcome = await invoke('createDemoContent', {
        spaceIdOrPageUrl: spaceInput,
        projectKey,
      });
      setResult(outcome);
      if (onSeeded) onSeeded(outcome);
    } catch (err) {
      setError(err && err.message ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h4 className="clina-h4" style={{ marginTop: 0 }}>Create demo content (admin)</h4>
      <p className="clina-muted" style={{ marginTop: 0 }}>
        Creates the English page &quot;Infusion Pump - Alarm Requirements
        (REQ-ALARM-001)&quot;, four linked issues (epic, implementation, test,
        risk) and sealed baselines. Safe to run again: existing objects
        are reused, never duplicated.
      </p>
      <div className="clina-field">
        <label className="clina-label" htmlFor="clina-seed-space">Space ID or any page URL in the space</label>
        <input
          id="clina-seed-space"
          className="clina-input"
          type="text"
          value={spaceInput}
          onChange={(e) => setSpaceInput(e.target.value)}
          placeholder="Space ID, or /wiki/spaces/KEY/pages/123... URL"
          aria-describedby="clina-seed-space-help"
        />
        <div id="clina-seed-space-help" className="clina-small clina-muted" style={{ marginTop: 4 }}>
          Tip: while logged in to your site, open /wiki/api/v2/spaces to find the numeric id for your space.
        </div>
      </div>
      <div className="clina-field">
        <label className="clina-label" htmlFor="clina-seed-project">Jira project key</label>
        <input
          id="clina-seed-project"
          className="clina-input"
          type="text"
          value={projectKey}
          onChange={(e) => setProjectKey(e.target.value)}
          placeholder="Project key, e.g. PLAT"
        />
      </div>
      <button
        type="button"
        className="clina-btn clina-btn--primary"
        onClick={create}
        disabled={busy || !spaceInput || !projectKey}
        aria-busy={busy}
      >
        {busy ? 'Creating…' : 'Create demo content'}
      </button>
      {error && (
        <div className="clina-alert" role="alert" style={{ marginTop: 16 }}>
          <strong>Error: </strong>
          <span>{error}</span>
        </div>
      )}
      {result && (
        <div aria-live="polite" style={{ marginTop: 16 }}>
          <p style={{ marginTop: 0 }}>
            Page {result.page.action}: {result.page.title} (ID {result.page.pageId})
            {result.page.url ? ` — ${result.page.url}` : ' (no URL returned)'}
            {' '}in space {result.spaceId} via {result.spaceSource}, project{' '}
            {result.projectKey}.
          </p>
          <ul>
            {result.issues.map((issue) => (
              <li key={issue.role}>
                {issue.role}: {issue.key || '(not created)'} — {issue.action};
                parent: {issue.parent}; page link: {issue.remoteLink}; baseline:{' '}
                {issue.baseline}
                {issue.error ? `; error: ${issue.error}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// Global page (Apps menu): portfolio drift matrix with a project filter
// and CSV export. Lists issues carrying the drift label via
// listDriftedIssues. The search box filters the already-loaded rows on
// the client (presentation only; the server query is unchanged).
function Matrix() {
  const [filter, setFilter] = useState('');
  const [appliedFilter, setAppliedFilter] = useState('');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [seeded, setSeeded] = useState(false);

  const load = async (projectKey) => {
    setError(null);
    try {
      // Bound the wait: a wedged resolver must reach an honest error
      // state instead of spinning on "Loading drifted issues…" forever.
      const result = await Promise.race([
        invoke('listDriftedIssues', { projectKey }),
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error('Loading drifted issues timed out after 15 seconds. Click Apply to try again.')),
            15000
          )
        ),
      ]);
      setRows(result);
    } catch (err) {
      setError(err && err.message ? err.message : String(err));
    }
  };

  useEffect(() => {
    load('');
  }, []);

  const apply = () => {
    setAppliedFilter(filter.trim());
    load(filter.trim());
  };

  // Client-side CSV: quoted cells, CRLF rows, Blob download. No backend
  // round-trip needed since the rows are already on the page.
  const exportCsv = () => {
    if (!rows) {
      return;
    }
    const quote = (value) => `"${String(value === null || value === undefined ? '' : value).replace(/"/g, '""')}"`;
    const lines = ['key,summary,status,updated'];
    for (const issue of rows.issues) {
      lines.push(
        [issue.key, issue.summary, issue.status, issue.updated].map(quote).join(',')
      );
    }
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'clina-drift-matrix.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const needle = search.trim().toLowerCase();
  const visibleIssues = rows && needle
    ? rows.issues.filter(
        (issue) =>
          issue.key.toLowerCase().includes(needle) ||
          (issue.summary || '').toLowerCase().includes(needle)
      )
    : rows ? rows.issues : [];

  const steps = [
    {
      done: seeded,
      text: 'Open a Jira issue → Clina panel → seal the page → VERIFIED. (Running the seeder above does this for you.)',
    },
    {
      done: false,
      text: 'Edit one real sentence on the page → Re-verify → DRIFT with the word-diff shown as tracked changes.',
    },
    {
      done: false,
      text: 'Move the issue to Done: blocked on drift. Re-seal, then Done succeeds.',
    },
    {
      done: false,
      text: 'Ask Rovo: @Clina Audit Assistant `audit drift for KEY`, `which issues are in drift?`.',
    },
    {
      done: Boolean(rows && rows.count > 0),
      text: 'This table lists drifted issues; filter by project or Export CSV for audit evidence.',
    },
  ];

  return (
    <div className="clina-root">
      <h3 className="clina-h">Clina traceability matrix</h3>

      <div className="clina-panel-box">
        <DemoSeed onSeeded={() => setSeeded(true)} />
      </div>

      <div className="clina-panel-box">
        <h4 className="clina-h4" style={{ marginTop: 0 }}>Try it in 3 minutes (any issue + any Confluence page)</h4>
        <ol className="clina-steps">
          {steps.map((step, i) => (
            <li key={i} className={step.done ? 'clina-step-done' : undefined}>
              <span className="clina-step-num" aria-hidden="true">
                {step.done ? <IconCheck size={13} /> : i + 1}
              </span>
              <span className="clina-step-text">
                {step.done && <span className="clina-sr-only">Done: </span>}
                {step.text}
              </span>
            </li>
          ))}
        </ol>
      </div>

      <p className="clina-muted" style={{ marginTop: 0 }}>
        Drifted issues{appliedFilter ? ` in project ${appliedFilter}` : ' across all projects'}.
      </p>
      <div className="clina-filter-row">
        <div className="clina-field">
          <label className="clina-label" htmlFor="clina-matrix-project">Project filter (optional)</label>
          <input
            id="clina-matrix-project"
            className="clina-input"
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="e.g. PLAT"
          />
        </div>
        <button type="button" className="clina-btn" onClick={apply}>
          Apply
        </button>
        <div className="clina-field">
          <label className="clina-label" htmlFor="clina-matrix-search">Search loaded rows</label>
          <input
            id="clina-matrix-search"
            className="clina-input"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Key or summary contains…"
          />
        </div>
        <button type="button" className="clina-btn" onClick={exportCsv} disabled={!rows || rows.count === 0}>
          Export CSV
        </button>
      </div>

      {error && (
        <div className="clina-alert" role="alert">
          <strong>Error: </strong>
          <span>{error}</span>
        </div>
      )}
      {!rows && !error && <Loading text="Loading drifted issues…" />}
      {rows && (
        <div>
          <div className="clina-counts">
            <StatusLozenge
              status="DRIFT"
              meaning={`${rows.count} issue(s) flagged with the drift label`}
            />
            <span className="clina-muted" aria-live="polite">
              {rows.count} issue(s) flagged with the drift label ({rows.projectKey})
              {needle ? ` · ${visibleIssues.length} match “${search.trim()}”` : ''}.
            </span>
          </div>
          {rows.count === 0 ? (
            <div className="clina-empty">
              No issues carry the drift label yet. Seal a page on any issue, edit one real
              sentence on that page, then click “Re-verify now” in the issue panel — the
              issue will appear here.
            </div>
          ) : visibleIssues.length === 0 ? (
            <div className="clina-empty">
              No flagged issues match “{search.trim()}”.{' '}
              <button type="button" className="clina-btn clina-btn-small" onClick={() => setSearch('')}>
                Clear search
              </button>
            </div>
          ) : (
            <div className="clina-table-wrap">
              <table className="clina-table">
                <caption className="clina-sr-only">
                  Issues currently flagged as drifted{appliedFilter ? ` in project ${appliedFilter}` : ''}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Issue</th>
                    <th scope="col">Summary</th>
                    <th scope="col">Status</th>
                    <th scope="col">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleIssues.map((issue) => (
                    <tr key={issue.key}>
                      <td>{issue.key}</td>
                      <td>{issue.summary}</td>
                      <td>
                        <StatusLozenge status="DRIFT" meaning="content differs from the sealed baseline" />
                      </td>
                      <td>{issue.updated}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
