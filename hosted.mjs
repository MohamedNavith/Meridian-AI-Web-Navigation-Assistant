import { snapshotHtml } from './snapshot.mjs';
import { clean, createAnswer, relatedLinks, summarizePage, webUrl } from './extension/engine.js';

const errorMessage = 'This website could not be read from the hosted workspace. Open it in the Meridian extension or run the local app.';
const maxPageBytes = 1600 * 1024;

async function readPage(url) {
  if (new URL(url).origin !== location.origin && !url.startsWith('https://')) {
    throw new Error('Enter an HTTPS website URL in the hosted workspace.');
  }

  let response;
  try {
    response = await fetch(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(8500),
    });
  } catch {
    throw new Error(errorMessage);
  }
  const contentType = response.headers.get('content-type') || '';
  if (!response.ok || !response.body || !/^(?:text\/html|application\/xhtml\+xml)(?:;|$)/i.test(contentType)) {
    throw new Error(errorMessage);
  }

  const reader = response.body.getReader();
  const encoding = contentType.match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1];
  let decoder;
  try { decoder = new TextDecoder(encoding || 'utf-8'); } catch { decoder = new TextDecoder(); }
  let html = '';
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxPageBytes) {
        await reader.cancel();
        throw new Error('This page is too large for the hosted reader.');
      }
      html += decoder.decode(value, { stream: true });
    }
    return snapshotHtml(html + decoder.decode(), response.url);
  } finally {
    reader.releaseLock();
  }
}

export async function readHosted(path, data) {
  const url = data.demo ? new URL('./demo/', document.baseURI).href : webUrl(clean(data.url, 2200));
  if (!url) throw new Error('Enter a valid website URL.');
  const page = await readPage(url);
  if (!page.items.length) throw new Error(errorMessage);
  if (path === '/api/inspect') return summarizePage(page);
  const query = clean(data.query, 500);
  if (!query) throw new Error('Enter a question about the website.');
  const previousTopic = clean(data.previousTopic, 140);
  const found = await Promise.allSettled(relatedLinks(query, page, previousTopic).map(readPage));
  const pages = [page, ...found.filter(result => result.status === 'fulfilled').map(result => result.value)];
  const { candidates, ...answer } = createAnswer(query, pages, previousTopic);
  return { ...answer, pages: pages.map(summarizePage) };
}
