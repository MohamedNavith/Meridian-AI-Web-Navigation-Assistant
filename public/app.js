import { webUrl } from './engine.js';
import { mountSavedSources } from './saved.js';

const byId = id => document.getElementById(id);
const siteForm = byId('site-form');
const askForm = byId('ask-form');
const urlInput = byId('site-url');
const question = byId('question');
const conversation = byId('conversation');
const status = byId('site-status');
const context = byId('context-body');
const prompts = byId('prompts');
const makeSaveButton = mountSavedSources(byId('saved-sources'));
const hosted = document.documentElement.dataset.mode === 'hosted';
let current = '';
let previousTopic = '';
let busy = false;
let exchangeCount = 0;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function link(text, url, className) {
  const node = element('a', text, className);
  node.href = webUrl(url) || '#';
  node.target = '_blank';
  node.rel = 'noopener noreferrer';
  return node;
}

function setBusy(value) {
  busy = value;
  byId('inspect').disabled = value;
  byId('load-demo').disabled = value;
  question.disabled = value || !current;
  byId('send').disabled = question.disabled;
  for (const button of prompts.querySelectorAll('button')) button.disabled = value;
}

function notice(message = '', error = false) {
  status.textContent = message;
  status.hidden = !message;
  status.classList.toggle('error', error);
}

async function request(path, data) {
  if (hosted) {
    const { readHosted } = await import('./hosted.js');
    return readHosted(path, data);
  }
  const response = await fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Meridian could not complete the request.');
  return result;
}

function showContext(page, readCount = 1) {
  context.className = 'site-context';
  const title = link(page.title, page.url, 'site-title');
  const address = element('p', new URL(page.url).hostname, 'site-url');
  const stats = element('p', `${page.count} page elements · ${page.linkCount} ${page.linkCount === 1 ? 'link' : 'links'} · ${readCount} ${readCount === 1 ? 'page read' : 'pages read'}`);
  context.replaceChildren(title, address, stats);

  for (const [label, entries] of [['Page outline', page.outline], ['Links on this page', page.links]]) {
    if (!entries.length) continue;
    const details = element('details', '', 'outline');
    const list = element('ul');
    for (const entry of entries) {
      const row = element('li');
      row.append(entry.url ? link(entry.text, entry.url) : entry.text);
      list.append(row);
    }
    details.append(element('summary', label), list);
    context.append(details);
  }
}

async function inspect(demo = false) {
  if (busy) return false;
  const input = urlInput.value.trim();
  const address = /^(?:https?:\/\/|[a-z][a-z\d+.-]*:\/\/)/i.test(input) ? input : `https://${input}`;
  setBusy(true);
  notice('Reading the website…');
  try {
    const page = await request('/api/inspect', { url: address, demo });
    current = page.url;
    previousTopic = '';
    urlInput.value = page.url;
    showContext(page);
    conversation.replaceChildren();
    conversation.hidden = true;
    notice('Page ready. Ask a question below.');
    return true;
  } catch (error) {
    notice(error.message, true);
    return false;
  } finally {
    setBusy(false);
  }
}

function showAnswer(query, result) {
  const number = ++exchangeCount;
  const exchange = element('article', '', 'exchange');
  const answer = element('div', '', 'answer');
  const sources = element('details', '', 'sources');
  exchange.append(element('h3', query, 'query'));
  if (result.contextTopic) exchange.append(element('p', 'Follow-up to your previous topic'));
  for (const item of result.answer) {
    const line = element('p', item.text);
    for (const cite of item.cites) {
      const reference = element('a', ` [${cite}]`);
      reference.href = `#source-${number}-${cite}`;
      reference.addEventListener('click', () => { sources.open = true; });
      const sup = element('sup');
      sup.append(reference);
      line.append(sup);
    }
    answer.append(line);
  }
  exchange.append(answer);
  if (result.steps.length) {
    const actions = element('div', '', 'result-actions');
    for (const step of result.steps) {
      if (step.url) actions.append(link(`Open ${step.label} ↗`, step.url));
      else actions.append(element('p', `Look for “${step.label}” on ${step.page}.`));
    }
    exchange.append(actions);
  }
  if (result.evidence.length) {
    sources.append(element('summary', `Sources (${result.evidence.length}) · ${result.mode}`));
    const list = element('ol');
    result.evidence.forEach((entry, index) => {
      const source = element('li');
      source.id = `source-${number}-${index + 1}`;
      source.append(link(entry.page, entry.source), element('p', entry.text));
      const save = makeSaveButton(entry);
      if (save) source.append(save);
      list.append(source);
    });
    sources.append(list);
    exchange.append(sources);
  }
  conversation.hidden = false;
  conversation.append(exchange);
  exchange.scrollIntoView({ block: 'nearest' });
}

siteForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (await inspect()) question.focus();
});
byId('load-demo').addEventListener('click', async () => {
  if (await inspect(true)) question.focus();
});
askForm.addEventListener('submit', async event => {
  event.preventDefault();
  const query = question.value.trim();
  if (!current || busy || !query) return;
  setBusy(true);
  notice('Looking for relevant information…');
  try {
    const result = await request('/api/ask', { url: current, query, previousTopic });
    if (result.mode !== 'Page inspection') previousTopic = result.topic || '';
    showContext(result.pages[0], result.pages.length);
    showAnswer(query, result);
    question.value = '';
    notice();
  } catch (error) {
    notice(error.message, true);
  } finally {
    setBusy(false);
    question.focus({ preventScroll: true });
  }
});
for (const button of prompts.querySelectorAll('button')) {
  button.addEventListener('click', async () => {
    if (!current && !await inspect(true)) return;
    question.value = button.textContent;
    askForm.requestSubmit();
  });
}

for (const button of document.querySelectorAll('[data-view]')) {
  button.addEventListener('click', () => {
    const view = button.dataset.view;
    byId('workspace').hidden = view !== 'workspace';
    byId('extension-view').hidden = view !== 'extension';
    byId('breadcrumb').textContent = view === 'extension' ? 'Browser extension' : 'Site assistant';
    for (const item of document.querySelectorAll('.nav-item')) {
      const active = item.dataset.view === view;
      item.classList.toggle('active', active);
      if (active) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    }
    window.scrollTo(0, 0);
  });
}

if (hosted) {
  byId('hosted-note').hidden = false;
  byId('engine').textContent = 'Browser page search ready';
} else {
  fetch('/api/status').then(response => response.json()).then(result => {
    if (result.ai) byId('engine').textContent = 'AI synthesis available';
  }).catch(() => {});
}
