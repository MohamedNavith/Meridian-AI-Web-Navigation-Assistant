import test from 'node:test';
import assert from 'node:assert/strict';
import { snapshotHtml } from '../snapshot.mjs';
import { createAnswer, relatedLinks, summarizePage, webUrl } from '../extension/engine.js';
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

test('answers link counts from the current snapshot without guessing or crawling', () => {
  const page = snapshotHtml(`<title>Example</title><h1>Site links</h1><p>Read about our website.</p>
    <a href="/home">Home</a><a href="/home">Return home</a><a hidden href="/hidden">Hidden</a>`,
  'https://example.org/');
  for (const query of [
    'how many links', 'how many links in it', 'How many links are in it?',
    'How many hyperlinks are there on this page?', 'How many links does it have?', 'Count the links',
  ]) {
    const result = createAnswer(query, [page]);
    assert.equal(result.answer[0].text, 'I found 2 links in the inspected content on this page.');
    assert.deepEqual(result.answer[0].cites, [1]);
    assert.equal(result.evidence[0].source, page.url);
    assert.deepEqual(result.candidates, []);
    assert.deepEqual(relatedLinks(query, page), []);
  }
  assert.equal(summarizePage(page).linkCount, 2);
  assert.notEqual(createAnswer('How many links point to YouTube?', [page]).mode, 'Page inspection');
  const noLinks = snapshotHtml('<h1>About</h1>', 'https://example.org/about');
  assert.match(createAnswer('How many links?', [noLinks]).answer[0].text, /found 0 links/);
});

test('resolves paraphrased timing questions and follows up with the previous topic', () => {
  const home = snapshotHtml('<nav><a href="/visit">Visiting and Opening Hours</a><a href="/loans">Borrowing</a></nav>',
    'https://library.example/');
  const visit = snapshotHtml('<h1>Opening hours</h1><p>We open from 10 am to 4 pm on Saturday. It is closed on Sunday.</p>',
    'https://library.example/visit');
  const query = 'When can I stop by?';
  assert.deepEqual(relatedLinks(query, home), [visit.url]);
  const first = createAnswer(query, [home, visit]);
  assert.match(first.answer[0].text, /10 am to 4 pm/);
  const followUp = 'What about Saturday?';
  assert.deepEqual(relatedLinks(followUp, home, first.topic), [visit.url]);
  const next = createAnswer(followUp, [home, visit], first.topic);
  assert.equal(next.contextTopic, first.topic);
  assert.equal(next.answer[0].text, 'We open from 10 am to 4 pm on Saturday.');
  assert.equal(next.evidence[0].source, visit.url);
  assert.equal(createAnswer('Find borrowing', [home], first.topic).contextTopic, undefined);
});

test('ranks a definition ahead of related mentions and favors a verified action for lookup', () => {
  const page = snapshotHtml(`<nav><a href="/arpa">.ARPA domain registry</a><a href="#create">Creating virtual environments</a></nav>
    <main><h1>Virtual environments</h1><p>A virtual environment is an isolated directory containing an installation and packages.</p>
    <h2>Creating virtual environments</h2><p>The module used to create and manage virtual environments is called venv.</p></main>`,
  'https://docs.example/venv');
  const definition = createAnswer('What is a virtual environment?', [page]);
  assert.match(definition.answer[0].text, /isolated directory/);
  assert.deepEqual(definition.steps, []);
  const lookup = createAnswer('Find Creating virtual environments', [page]);
  assert.equal(lookup.steps[0].url, 'https://docs.example/venv#create');
  assert.match(lookup.answer[0].text, /Creating virtual environments/);
  assert.deepEqual(lookup.candidates, []);
  const unrelated = createAnswer('What is a domain name used for?', [page]);
  assert.deepEqual(unrelated.steps, []);
});

test('uses duration evidence for a paraphrased loan question', () => {
  const home = snapshotHtml('<a href="/borrow">Borrowing and returns</a><p>Members can renew loans at the desk.</p>', 'https://library.example/');
  const loans = snapshotHtml('<h1>Loan periods</h1><p>Books can be borrowed for 21 days.</p>', 'https://library.example/borrow');
  const query = 'How long can I keep a book?';
  assert.deepEqual(relatedLinks(query, home), [loans.url]);
  const result = createAnswer(query, [home, loans]);
  assert.match(result.answer[0].text, /21 days/);
  assert.equal(result.steps[0].url, loans.url);
});

test('rejects private, loopback, and non-navigation destinations', () => {
  for (const address of ['127.0.0.1', '169.254.169.254', '10.0.0.1', '192.168.0.1', '100.64.0.1', '::1', '::ffff:127.0.0.1', 'fd00::1']) {
    assert.equal(publicAddress(address), false, address);
  }
  assert.equal(publicAddress('93.184.216.34'), true);
  assert.equal(webUrl('https://user:password@example.org'), '');
  assert.equal(webUrl('javascript:alert(1)'), '');
});
