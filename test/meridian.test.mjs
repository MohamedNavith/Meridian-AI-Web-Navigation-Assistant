import test from 'node:test';
import assert from 'node:assert/strict';
import { snapshotHtml } from '../snapshot.mjs';
import { createAnswer, relatedLinks, webUrl } from '../extension/engine.js';
import { publicAddress } from '../server.mjs';

test('extracts heading context and actual links across ordinary HTML layouts', () => {
  const page = snapshotHtml(`<title>Example</title><nav aria-label="Catalog"><a href="/hours">Opening hours</a>
    <a href="javascript:void(0)">Script link</a></nav><main><h1>Schedule</h1>
    <p>On Saturdays the service desk opens at noon.</p><p hidden>Hidden copy</p></main>`,
  'https://example.org/');
  assert.equal(page.title, 'Example');
  assert.equal(page.items.find(item => item.kind === 'text').section, 'Schedule');
  assert.deepEqual(page.items.filter(item => item.kind === 'link').map(item => item.url), ['https://example.org/hours']);
  assert.equal(page.items.some(item => item.text.includes('Hidden copy')), false);
});

test('attributes facts and navigation to the pages that supplied them', () => {
  const home = snapshotHtml('<title>Library</title><nav><a href="/visit">Opening hours</a></nav>', 'https://library.example/');
  const destination = snapshotHtml('<title>Visit</title><h1>Opening hours</h1><p>The library opens Tuesday through Saturday at 10 am.</p>', 'https://library.example/visit');
  const question = 'Where are the opening hours?';
  assert.deepEqual(relatedLinks(question, home), [destination.url]);
  const result = createAnswer(question, [home, destination]);
  assert.match(result.answer[0].text, /Tuesday through Saturday/);
  assert.equal(result.evidence[result.answer[0].cites[0] - 1].source, destination.url);
  assert.equal(result.steps[0].url, destination.url);
  assert.deepEqual(createAnswer('What are the telescope specifications?', [home]).evidence, []);
});

test('limits related retrieval to relevant same-site pages', () => {
  const page = snapshotHtml(`<a href="https://outside.example/hours">Opening hours</a>
    <a href="/leave?redirect=somewhere">Opening hours</a><a href="/hours">Opening hours</a>
    <a href="/hours#schedule">Opening hours</a><a href="/logout">Opening hours</a>`, 'https://example.org/');
  assert.deepEqual(relatedLinks('Opening hours', page), ['https://example.org/hours']);
});

test('rejects private, loopback, and non-navigation destinations', () => {
  for (const address of ['127.0.0.1', '169.254.169.254', '10.0.0.1', '192.168.0.1', '100.64.0.1', '::1', '::ffff:127.0.0.1', 'fd00::1']) {
    assert.equal(publicAddress(address), false, address);
  }
  assert.equal(publicAddress('93.184.216.34'), true);
  assert.equal(webUrl('https://user:password@example.org'), '');
  assert.equal(webUrl('javascript:alert(1)'), '');
});
