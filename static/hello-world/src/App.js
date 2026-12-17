import React, { useEffect, useState } from 'react';
import { events, invoke, view } from '@forge/bridge';

// Functional UI (Phase 4G), minimal styling by design. One bundle serves
// three modules: the issue panel, the issue context panel (both render
// <Panel/>), and the global page (renders <Matrix/>). The branch is the
// module type from view.getContext(), verified on every load.
function App() {
  const [moduleType, setModuleType] = useState(null);

  useEffect(() => {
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
    return <div>Loading Clina...</div>;
  }
  if (moduleType === 'jira:globalPage') {
    return <Matrix />;
  }
  return <Panel compact={moduleType === 'jira:issueContext'} />;
}

// Issue view: live drift status, diff summary, seal/re-certify, TWG tree.
// The context panel version is identical but starts with the tree collapsed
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
    return <div>Loading Clina drift status...</div>;
  }

  return (
    <div>
      <h3>Clina drift status</h3>
      {error && (
        <div>
          <strong>Error: </strong>
          <span>{error}</span>
        </div>
      )}
      {status && (
        <div>
          <div>
            <strong>Issue: </strong>
            <span>{status.issueKey}</span>
          </div>
          <div>
            <strong>Status: </strong>
            <span>{status.status}</span>
          </div>
          {status.pages.length === 0 && <div>No pages sealed for this issue yet.</div>}
          {status.pages.map((page) => (
            <div key={page.pageId}>
              <div>
                <strong>Page: </strong>
                <span>
                  {page.title || page.pageId} ({page.pageId})
                </span>
              </div>
              <div>
                <strong>Page status: </strong>
                <span>{page.pageStatus}</span>
              </div>
              {page.baselineVersion !== undefined && (
                <div>
                  <span>
                    Baseline v{page.baselineVersion} vs current v{page.currentVersion}
                    {page.formatOnlyBump ? ' (formatting-only change, still verified)' : ''}
                  </span>
                </div>
              )}
              {page.changedAt && (
                <div>
                  <span>
                    Last change: {page.changedAt} by {page.changedBy}
                  </span>
                </div>
              )}
              {page.diff && (
                <div>
                  <span>
                    Word changes: +{page.diff.addedCount} / -{page.diff.removedCount}
                    {page.diff.addedSample.length > 0 &&
                      ` (added e.g. ${page.diff.addedSample.slice(0, 4).join(', ')})`}
                    {page.diff.removedSample.length > 0 &&
                      ` (removed e.g. ${page.diff.removedSample.slice(0, 4).join(', ')})`}
                  </span>
                </div>
              )}
              {page.diffUnavailableReason && <div><span>{page.diffUnavailableReason}</span></div>}
            </div>
          ))}
        </div>
      )}
      <div>
        <h4>Seal a baseline</h4>
        <div>
          <label>
            Page ID or URL:{' '}
            <input
              type="text"
              value={pageIdOrUrl}
              onChange={(e) => setPageIdOrUrl(e.target.value)}
              placeholder="123456 or full page URL"
            />
          </label>
        </div>
        <div>
          <label>
            Note (optional):{' '}
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. sealed for release 2.4 audit"
            />
          </label>
        </div>
        <button type="button" onClick={seal} disabled={busy || !pageIdOrUrl}>
          {busy ? 'Sealing...' : 'Seal baseline'}
        </button>{' '}
        <button type="button" onClick={load} disabled={busy}>
          Re-verify now
        </button>
      </div>
      <div>
        <h4>
          Traceability tree{' '}
          <button
            type="button"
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
        {showTree && !matrix && !matrixError && <div>Loading Teamwork Graph data...</div>}
        {showTree && matrixError && (
          <div>
            <strong>Tree error: </strong>
            <span>{matrixError}</span>
          </div>
        )}
        {showTree && matrix && <Tree matrix={matrix} />}
      </div>
    </div>
  );
}

// Read-only rendering of the getTraceabilityMatrix result: related work,
// then per-page authors/approvers/linked pages with per-section honesty
// (each section shows its ok/empty/error status).
function Tree({ matrix }) {
  return (
    <div>
      <div>
        <strong>Related work (Teamwork Graph hierarchy: {matrix.hierarchyStatus}): </strong>
        <span>
          {matrix.relatedIssues.length === 0
            ? 'none found'
            : matrix.relatedIssues.map((r) => `${r.key} ${r.summary}`).join('; ')}
        </span>
      </div>
      {matrix.pages.map((page) => (
        <div key={page.pageId}>
          <div>
            <strong>Page {page.pageId}: </strong>
          </div>
          <div>
            <span>
              Authors ({page.contributorsStatus}):{' '}
              {page.contributors.length === 0
                ? 'none'
                : page.contributors.map((u) => u.name || u.accountId).join(', ')}
            </span>
          </div>
          <div>
            <span>
              Approvers/owners ({page.ownersStatus}):{' '}
              {page.owners.length === 0 ? 'none' : page.owners.map((u) => u.name || u.accountId).join(', ')}
            </span>
          </div>
          <div>
            <span>
              Creator ({page.creatorStatus}):{' '}
              {page.creator ? page.creator.name || page.creator.accountId : 'none'}
            </span>
          </div>
          <div>
            <span>
              Linked pages ({page.linkedPagesStatus}):{' '}
              {page.linkedPages.length === 0
                ? 'none'
                : page.linkedPages.map((p) => p.title || p.id).join(', ')}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

// Admin demo seeder (Phase 5.2): creates the English requirements page plus
// epic/implementation/test/risk issues with remote links and sealed
// baselines. Idempotent: the backend reuses the same objects on re-runs and
// reports created-vs-reused for every step, including verbatim errors.
function DemoSeed() {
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
    } catch (err) {
      setError(err && err.message ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h4>Create demo content (admin)</h4>
      <div>
        <span>
          Creates the English page &quot;Infusion Pump - Alarm Requirements
          (REQ-ALARM-001)&quot;, four linked issues (epic, implementation, test,
          risk) and sealed baselines. Safe to run again: existing objects
          are reused, never duplicated.
        </span>
      </div>
      <div>
        <label>
          Space ID or any page URL in the space:{' '}
          <input
            type="text"
            value={spaceInput}
            onChange={(e) => setSpaceInput(e.target.value)}
            placeholder="Space ID, or /wiki/spaces/KEY/pages/123... URL"
          />
        </label>
      </div>
      <div>
        <label>
          Jira project key:{' '}
          <input
            type="text"
            value={projectKey}
            onChange={(e) => setProjectKey(e.target.value)}
            placeholder="Project key, e.g. PLAT"
          />
        </label>{' '}
        <button type="button" onClick={create} disabled={busy || !spaceInput || !projectKey}>
          {busy ? 'Creating...' : 'Create demo content'}
        </button>
      </div>
      {error && (
        <div>
          <strong>Error: </strong>
          <span>{error}</span>
        </div>
      )}
      {result && (
        <div>
          <div>
            <span>
              Page {result.page.action}: {result.page.title} (ID {result.page.pageId})
              {result.page.url ? ` — ${result.page.url}` : ' (no URL returned)'}
              {' '}in space {result.spaceId} via {result.spaceSource}, project{' '}
              {result.projectKey}.
            </span>
          </div>
          <ul>
            {result.issues.map((issue) => (
              <li key={issue.role}>
                <span>
                  {issue.role}: {issue.key || '(not created)'} — {issue.action};
                  parent: {issue.parent}; page link: {issue.remoteLink}; baseline:{' '}
                  {issue.baseline}
                  {issue.error ? `; error: ${issue.error}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// Global page (Apps menu): portfolio drift matrix with a project filter and
// CSV export. Lists issues carrying the drift label via listDriftedIssues.
function Matrix() {
  const [filter, setFilter] = useState('');
  const [appliedFilter, setAppliedFilter] = useState('');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);

  const load = async (projectKey) => {
    setError(null);
    try {
      const result = await invoke('listDriftedIssues', { projectKey });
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

  return (
    <div>
      <h3>Clina traceability matrix</h3>
      <DemoSeed />
      <div>
        <h4>Try it in 3 minutes (any issue + any Confluence page)</h4>
        <ol>
          <li>Open a Jira issue → Clina panel → seal the page → VERIFIED.</li>
          <li>Edit one real sentence on the page → Re-verify → DRIFT with a word-diff summary.</li>
          <li>Move the issue to Done: blocked on drift. Re-seal, then Done succeeds.</li>
          <li>Ask Rovo: @Clina Audit Assistant `audit drift for KEY`, `which issues are in drift?`.</li>
          <li>This table lists drifted issues; filter by project or Export CSV for audit evidence.</li>
        </ol>
      </div>
      <div>
        <span>Drifted issues{appliedFilter ? ` in project ${appliedFilter}` : ' across all projects'}.</span>
      </div>
      <div>
        <label>
          Project filter (optional):{' '}
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="e.g. PLAT"
          />
        </label>{' '}
        <button type="button" onClick={apply}>
          Apply
        </button>{' '}
        <button type="button" onClick={exportCsv} disabled={!rows || rows.count === 0}>
          Export CSV
        </button>
      </div>
      {error && (
        <div>
          <strong>Error: </strong>
          <span>{error}</span>
        </div>
      )}
      {!rows && !error && <div>Loading drifted issues...</div>}
      {rows && (
        <div>
          <div>
            <span>
              {rows.count} issue(s) flagged with the drift label ({rows.projectKey}).
            </span>
          </div>
          {rows.count > 0 && (
            <table>
              <thead>
                <tr>
                  <th>Issue</th>
                  <th>Summary</th>
                  <th>Status</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {rows.issues.map((issue) => (
                  <tr key={issue.key}>
                    <td>{issue.key}</td>
                    <td>{issue.summary}</td>
                    <td>{issue.status}</td>
                    <td>{issue.updated}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
