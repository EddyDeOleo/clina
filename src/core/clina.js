// Clina service layer: the use-cases every entry point shares.
//
// The panel resolver, the Confluence trigger, the workflow validator and the
// Rovo actions all call these functions, so sealing and drift checks behave
// identically everywhere. Each function takes the API clients it needs
// ({ requestConfluence, requestJira }) as an argument, already bound to the
// right identity (asUser where a user is present, asApp otherwise).
//
// Status vocabulary (returned everywhere, including the issue panel):
// - VERIFIED: every linked page matches its sealed baseline hash.
// - DRIFT:    at least one linked page differs from its sealed baseline.
// - UNSEALED: the issue has no linked pages, or a page has no baseline yet.
import { extractPageId, hashesMatch, summarizeWordDiff } from './driftEngine.js';
import { fetchPageSnapshot } from './confluence.js';
import {
  addDriftComment,
  addDriftLabel,
  getIssue,
  removeDriftLabel,
  searchIssuesByLabel,
  setDriftProperty,
  DRIFT_LABEL,
} from './jira.js';
import { edgesToNodes, executeTwg, idFromAri, issueAri, pageAri } from './twg.js';
import { extractLinkedIssues } from './issueLinks.js';
import {
  addIssueLink,
  appendAuditEvent,
  getAuditTrail,
  getBaseline,
  getCachedStatus,
  getLinkedPageIds,
  setBaseline,
  setCachedStatus,
} from './store.js';
import { isSameDriftEpisode } from './driftNotify.js';

export const STATUS_VERIFIED = 'VERIFIED';
export const STATUS_DRIFT = 'DRIFT';
export const STATUS_UNSEALED = 'UNSEALED';

// Seal the CURRENT Confluence content as the baseline for an issue.
//
// Arguments: { issueKey, pageIdOrUrl, note, actor, requestConfluence,
// requestJira }. pageIdOrUrl accepts a bare ID or a full page URL; actor is
// the accountId sealing the baseline (or 'app' for background flows).
// Re-sealing the same page overwrites the old baseline, clears the drift
// label, and appends a 'sealed' audit event (the audit trail keeps history).
export async function sealBaseline(args) {
  const { issueKey, pageIdOrUrl, note, actor, requestConfluence, requestJira } = args;
  const pageId = extractPageId(pageIdOrUrl);
  if (!pageId) {
    throw new Error(
      `Could not find a Confluence page ID in "${pageIdOrUrl}". ` +
      'Paste a numeric page ID or a full page URL (tiny links are not supported).'
    );
  }
  // Read the live page first: the seal records exactly what is current now.
  const snapshot = await fetchPageSnapshot(requestConfluence, pageId);
  const baseline = {
    issueKey,
    pageId,
    versionNumber: snapshot.versionNumber,
    hash: snapshot.hash,
    sealedBy: actor || 'app',
    sealedAt: new Date().toISOString(),
    note: note || '',
    // Sealed canonical text (capped) powers the word-diff summary shown on
    // drift. Baselines sealed before this field existed simply lack it, and
    // getLiveStatus reports "re-seal to enable diff" for those.
    text: (snapshot.text || '').slice(0, 20000),
    textTruncated: (snapshot.text || '').length > 20000,
  };
  // Remember who sealed this page before: the trigger labels only the
  // baseline's issueKey, so a re-seal by a different issue must also clear
  // the previous sealer's drift label (otherwise that issue shows the
  // drift label while its panel correctly computes VERIFIED).
  const previousBaseline = await getBaseline(pageId).catch(() => null);
  await setBaseline(baseline);
  await addIssueLink(issueKey, pageId);
  await appendAuditEvent(pageId, {
    ts: baseline.sealedAt,
    event: 'sealed',
    actor: baseline.sealedBy,
    detail: `Sealed v${snapshot.versionNumber} (${snapshot.hash.slice(0, 12)}…) for ${issueKey}.`,
  });
  // A fresh seal means "no drift": clear the marker label and property on
  // the sealing issue AND on the previous sealer's issue (see above).
  const verifiedProperty = {
    status: STATUS_VERIFIED,
    pageId,
    baselineVersion: snapshot.versionNumber,
    currentVersion: snapshot.versionNumber,
    checkedAt: baseline.sealedAt,
  };
  const cleanupKeys = Array.from(
    new Set([issueKey, previousBaseline && previousBaseline.issueKey].filter(Boolean))
  );
  for (const key of cleanupKeys) {
    await removeDriftLabel(requestJira, key);
    await setDriftProperty(requestJira, key, verifiedProperty);
  }
  return baseline;
}

// Compute the LIVE drift status for one issue by re-hashing every linked
// page's current content and comparing with the sealed baselines. This is
// instant and deterministic (one Confluence read per page), so the panel and
// the validator use it instead of waiting for the background trigger.
// Returns { status, pages: [{ pageId, title, pageStatus, baselineVersion,
// currentVersion, hash, currentHash, sealedBy, sealedAt, auditTrail,
// changedAt, changedBy, diff, diffUnavailableReason }] }.
export async function getLiveStatus(issueKey, requestConfluence) {
  const pageIds = await getLinkedPageIds(issueKey);
  if (pageIds.length === 0) {
    return { status: STATUS_UNSEALED, pages: [] };
  }
  const pages = [];
  for (const pageId of pageIds) {
    const baseline = await getBaseline(pageId);
    if (!baseline) {
      pages.push({ pageId, pageStatus: STATUS_UNSEALED });
      continue;
    }
    const snapshot = await fetchPageSnapshot(requestConfluence, pageId);
    const drifted = !hashesMatch(snapshot.hash, baseline.hash);
    // Word-diff summary, only when drifted. Old baselines without stored
    // text report null with a reason instead of guessing.
    let diff = null;
    let diffUnavailableReason = null;
    if (drifted) {
      if (typeof baseline.text === 'string' && baseline.text !== '') {
        diff = summarizeWordDiff(baseline.text, snapshot.text || '');
      } else {
        diffUnavailableReason = 'Sealed text was not stored with this baseline; re-seal to enable the word-diff summary.';
      }
    }
    // Evidence-record fields for the panel (display only; verdicts above
    // are unchanged). The audit trail is capped in storage; send the most
    // recent events so the payload stays small.
    const auditTrail = await getAuditTrail(pageId);
    pages.push({
      pageId,
      title: snapshot.title,
      pageStatus: drifted ? STATUS_DRIFT : STATUS_VERIFIED,
      baselineVersion: baseline.versionNumber,
      currentVersion: snapshot.versionNumber,
      hash: baseline.hash,
      currentHash: snapshot.hash,
      sealedBy: baseline.sealedBy,
      sealedAt: baseline.sealedAt,
      auditTrail: auditTrail.slice(-10),
      // Same hash at a newer version means a formatting-only edit: still
      // verified, and the versions tell the story in the UI.
      formatOnlyBump: !drifted && snapshot.versionNumber !== baseline.versionNumber,
      changedAt: snapshot.changedAt,
      changedBy: snapshot.changedBy,
      diff,
      diffUnavailableReason,
    });
  }
  // Overall status is the worst page status: any drift wins, otherwise any
  // unsealed page wins, otherwise everything verified.
  let status = STATUS_VERIFIED;
  if (pages.some((page) => page.pageStatus === STATUS_DRIFT)) {
    status = STATUS_DRIFT;
  } else if (pages.some((page) => page.pageStatus === STATUS_UNSEALED)) {
    status = STATUS_UNSEALED;
  }
  return { status, pages };
}

// Portfolio view: list issues currently marked as drifted (via the drift
// label the trigger applies). Powers the list-drifted-issues action and,
// later, the global page matrix. Returns { count, issues: [{ key, summary,
// status, updated }] }. Empty count is a valid answer, not an error:
// it means no drift is currently flagged.
export async function listDriftedIssues(requestJira, projectKey) {
  const issues = await searchIssuesByLabel(requestJira, DRIFT_LABEL, projectKey);
  return {
    count: issues.length,
    issues: issues.map((issue) => ({
      key: issue.key,
      summary: issue.fields && issue.fields.summary ? issue.fields.summary : '',
      status:
        issue.fields && issue.fields.status && issue.fields.status.name
          ? issue.fields.status.name
          : '',
      updated: issue.fields && issue.fields.updated ? issue.fields.updated : '',
    })),
  };
}

// Traceability matrix for one issue, blending stored seal links (page to
// issue, deterministic) with live Teamwork Graph traversals (authors and
// approvers via contributors/owners/creator, related pages, related work).
// clients: { requestJira, requestTeamworkGraph, cloudId }.
//
// Each TWG section is attempted independently: a failure marks that section
// { status: 'error', error } while the rest still return. Empty edges are
// { status: 'empty' } (valid: nothing linked). This per-section honesty is
// what the demo reports ("which queries returned data, which were empty").
//
// Caps keep action/panel latency sane: 3 pages x 4 queries, 5 issue
// resolutions, 25 rows per query (TWG maximum).
export async function getTraceabilityMatrix(issueKey, clients) {
  const { requestJira, requestTeamworkGraph, cloudId } = clients;
  if (!cloudId) {
    throw new Error('Missing cloudId: cannot build Teamwork Graph ARIs.');
  }
  const issue = await getIssue(requestJira, issueKey, ['summary', 'status', 'issuelinks']);
  const issueId = String(issue.id);
  const pageIds = (await getLinkedPageIds(issueKey)).slice(0, 3);

  async function trySection(queryKey, id, field) {
    try {
      const data = await executeTwg(requestTeamworkGraph, queryKey, { id });
      const { nodes, hasNextPage } = edgesToNodes(data, field);
      return { status: nodes.length > 0 ? 'ok' : 'empty', nodes, hasNextPage };
    } catch (error) {
      return { status: 'error', error: error.message, nodes: [] };
    }
  }

  // Related Jira work (hierarchy: parent/child/blocking/linked).
  const hierarchy = await trySection('issueHierarchy', issueAri(cloudId, issueId), 'jiraWorkItemHierarchy');
  // Map TWG issue nodes back to human keys via REST (cap 5).
  const relatedIssues = [];
  for (const node of hierarchy.nodes.slice(0, 5)) {
    const nodeId = node && node.id ? idFromAri(node.id) : null;
    if (!nodeId) {
      continue;
    }
    try {
      const related = await getIssue(requestJira, nodeId, ['summary', 'status']);
      relatedIssues.push({ key: related.key, summary: related.fields.summary || '' });
    } catch (error) {
      relatedIssues.push({ key: `id:${nodeId}`, summary: `(unresolvable: ${error.message})` });
    }
  }

  // Explicit Jira issue links (REST issuelinks). Hierarchy traversal does
  // not return issue links, but seeded demo issues carry a "Relates" link
  // to their epic when a parent could not be set. Reported separately and
  // labelled as Jira links in the UI, never as TWG output. Keys already
  // found via hierarchy are not repeated.
  const linkedIssues = extractLinkedIssues(issue).filter(
    (link) => !relatedIssues.some((r) => r.key === link.key)
  );

  // Per-page authors, approvers and related pages.
  const pages = [];
  for (const pageId of pageIds) {
    const ari = pageAri(cloudId, pageId);
    const [contributors, owners, creator, linkedPages] = await Promise.all([
      trySection('pageContributors', ari, 'confluencePageContributors'),
      trySection('pageOwners', ari, 'confluencePageOwners'),
      trySection('pageCreator', ari, 'confluencePageCreator'),
      trySection('linkedPages', ari, 'confluencePageLinkedConfluencePages'),
    ]);
    pages.push({
      pageId,
      contributors: contributors.nodes.map((u) => ({ accountId: u.accountId || '', name: u.name || '' })),
      contributorsStatus: contributors.status,
      owners: owners.nodes.map((u) => ({ accountId: u.accountId || '', name: u.name || '' })),
      ownersStatus: owners.status,
      creator: creator.nodes.length > 0 ? { accountId: creator.nodes[0].accountId || '', name: creator.nodes[0].name || '' } : null,
      creatorStatus: creator.status,
      linkedPages: linkedPages.nodes.map((p) => ({ id: p.id || '', title: p.title || '', webUrl: p.webUrl || '' })),
      linkedPagesStatus: linkedPages.status,
    });
  }

  return {
    issueKey,
    issueId,
    hierarchyStatus: hierarchy.status,
    relatedIssues,
    linkedIssues,
    linksStatus: linkedIssues.length > 0 ? 'ok' : 'empty',
    pages,
  };
}

// Background refresh for ONE page, used by the Confluence trigger. Re-reads
// the page, compares with the sealed baseline, caches the outcome, and when
// drift is found marks the linked issue (label + comment + property) and
// appends a 'drift' audit event. Returns the cached status record, or null
// when the page has no baseline (nothing to compare, so nothing to do).
export async function refreshPageStatus(pageId, clients) {
  const { requestConfluence, requestJira } = clients;
  const baseline = await getBaseline(pageId);
  if (!baseline) {
    return null;
  }
  const snapshot = await fetchPageSnapshot(requestConfluence, pageId);
  const drifted = !hashesMatch(snapshot.hash, baseline.hash);
  const checkedAt = new Date().toISOString();
  const record = {
    status: drifted ? STATUS_DRIFT : STATUS_VERIFIED,
    baselineVersion: baseline.versionNumber,
    currentVersion: snapshot.versionNumber,
    changedAt: snapshot.changedAt,
    changedBy: snapshot.changedBy,
    checkedAt,
  };
  const previous = await getCachedStatus(pageId).catch(() => null);
  await setCachedStatus(pageId, record);
  if (!drifted) {
    // Verified: clear stale drift markers on the baseline's issue. Sealing
    // already clears them, but content can also return to the baseline hash
    // without a re-seal (edit reverted), and a raced trigger can in principle
    // re-mark after a seal. Ensuring the markers here (idempotent label
    // removal + VERIFIED property) keeps label, property and live status in
    // agreement instead of leaving a stale DRIFT flag behind.
    await removeDriftLabel(requestJira, baseline.issueKey);
    await setDriftProperty(requestJira, baseline.issueKey, {
      status: STATUS_VERIFIED,
      pageId,
      baselineVersion: baseline.versionNumber,
      currentVersion: snapshot.versionNumber,
      checkedAt,
    });
    return record;
  }
  // Drift found: mark the issue three ways (label, comment, property) and
  // log it. One page edit can deliver the trigger more than once for the
  // same content, so the comment and audit event fire only for a NEW drift
  // episode (isSameDriftEpisode). Label and property ensures are
  // idempotent and run every time, so the marker cannot go stale.
  await addDriftLabel(requestJira, baseline.issueKey);
  await setDriftProperty(requestJira, baseline.issueKey, {
    status: STATUS_DRIFT,
    pageId,
    baselineVersion: baseline.versionNumber,
    currentVersion: snapshot.versionNumber,
    checkedAt,
  });
  if (!isSameDriftEpisode(previous, baseline.versionNumber, snapshot.versionNumber)) {
    await addDriftComment(
      requestJira,
      baseline.issueKey,
      `Clina drift check: linked Confluence page ${pageId} changed since its ` +
        `sealed baseline (v${baseline.versionNumber} -> v${snapshot.versionNumber}). ` +
        'See the Clina panel for traceability evidence for audits.'
    );
    await appendAuditEvent(pageId, {
      ts: checkedAt,
      event: 'drift',
      actor: 'app',
      detail: `Drift v${baseline.versionNumber} -> v${snapshot.versionNumber} on ${baseline.issueKey}.`,
    });
  }
  return record;
}
