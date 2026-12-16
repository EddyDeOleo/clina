// Clina Confluence client: fetch page bodies through the v2 REST API.
//
// Every function takes a `requestConfluence` function as its first argument
// instead of importing api directly. Callers pass
// api.asUser().requestConfluence (panel resolver, Rovo actions: a user is
// present) or api.asApp().requestConfluence (trigger, validator: no user
// context). This keeps one code path for both contexts and keeps the core
// unit-testable without Forge mocks.
//
// Verified API shape (Confluence v2, scope read:page:confluence):
//   GET /wiki/api/v2/pages/{id}?body-format=storage
//   -> { id, title, version: { number, authorId, createdAt },
//        body: { storage: { value } } }
import { route } from '@forge/api';
import { computePageHash } from './driftEngine.js';

// Fetch one page's current published content plus its hash inputs.
// Returns { pageId, title, versionNumber, changedBy, changedAt, hash }.
// Throws a descriptive Error when the page cannot be read (unknown ID,
// missing permission), so entry points can surface it instead of guessing.
export async function fetchPageSnapshot(requestConfluence, pageId) {
  // route`` safely interpolates the page ID into the request path.
  const response = await requestConfluence(
    route`/wiki/api/v2/pages/${pageId}?body-format=storage`
  );
  if (!response.ok) {
    throw new Error(
      `Could not read Confluence page ${pageId} (HTTP ${response.status}). ` +
      'Check the page ID and that the app is installed in Confluence.'
    );
  }
  const page = await response.json();
  const storageValue =
    page && page.body && page.body.storage && typeof page.body.storage.value === 'string'
      ? page.body.storage.value
      : '';
  const { hash, normalizedText } = computePageHash(storageValue);
  return {
    pageId: String(page.id),
    title: page.title || '',
    versionNumber: page.version && typeof page.version.number === 'number' ? page.version.number : 0,
    changedBy: page.version && page.version.authorId ? page.version.authorId : '',
    changedAt: page.version && page.version.createdAt ? page.version.createdAt : '',
    hash,
    // Canonical text, kept so seals can store it for word-diff summaries.
    text: normalizedText,
  };
}
