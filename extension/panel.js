import { createAnswer, summarizePage } from './engine.js';
import { captureLive, performLive } from './live.js';
import { mountSavedSources } from './saved.js';

const byId = id => document.getElementById(id);
const status = byId('status');
const answers = byId('answers');
const input = byId('query');
const makeSaveButton = mountSavedSources(byId('saved-sources'));
const localServer = 'http://127.0.0.1:4173/api/live';
let activeTabId;
let pageAddress;
let pageOrigin;
let previousTopic = '';
let generation = 0;
let busy = false;

function notice(message = '', error = false) {
  status.textContent = message;
  status.hidden = !message;
  status.classList.toggle('error', error);
}

function setBusy(value) {
  busy = value;
  byId('scan').disabled = value;
  byId('ask').querySelector('button').disabled = value;
}

function invalidate(changedTab = false) {
  generation++;
  pageAddress = undefined;
  if (changedTab) {
    pageOrigin = undefined;
    previousTopic = '';
  }
  answers.replaceChildren();
  byId('site').textContent = 'Connect to this page';
  byId('site-url').textContent = 'Inspect the current tab to refresh page context.';
  notice();
}

async function getTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function scan() {
  const tab = await getTab();
  if (!tab?.id || !/^https?:/.test(tab.url || '')) {
    throw new Error('Open a website and click the Meridian toolbar icon to grant tab access.');
  }
  activeTabId = tab.id;
  const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: captureLive });
  const snapshot = result?.result;
  if (!snapshot?.items.length) throw new Error('No readable content was found in the main page.');
  if ((await getTab())?.id !== tab.id) throw new Error('The active tab changed. Inspect it again.');
  if (pageAddress !== snapshot.url) answers.replaceChildren();
  const address = new URL(snapshot.url);
  if (address.origin !== pageOrigin) previousTopic = '';
  pageOrigin = address.origin;
  pageAddress = snapshot.url;
  byId('site').textContent = snapshot.title;
  const { count, linkCount } = summarizePage(snapshot);
  byId('site-url').textContent = `${address.hostname} · ${count} readable elements · ${linkCount} ${linkCount === 1 ? 'link' : 'links'}`;
  return { snapshot, tabId: tab.id, documentId: result.documentId };
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

async function runAction(context, step, open) {
  try {
    const tab = await getTab();
    if (tab?.id !== context.tabId || tab.url !== context.snapshot.url) throw new Error();
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: context.tabId, documentIds: [context.documentId] },
      func: performLive,
      args: [context.snapshot.key, step.id, open],
    });
    if (!result?.result) throw new Error();
    if (!open) notice(`Highlighted “${step.label}” on the page.`);
  } catch {
    notice('The page changed. Ask again to find the current control or link.', true);
  }
}

function render(query, result, context) {
  const article = node('article');
  article.append(node('h3', query));
  if (result.contextTopic) article.append(node('small', 'Follow-up to your previous topic'));
  const sources = node('details');
  const referencePrefix = `ref-${context.snapshot.key}`;
  for (const item of result.answer) {
    const paragraph = node('p', item.text);
    for (const id of item.cites) {
      const anchor = node('a', ` [${id}]`);
      anchor.href = `#${referencePrefix}-${id}`;
      anchor.addEventListener('click', () => { sources.open = true; });
      const sup = node('sup');
      sup.append(anchor);
      paragraph.append(sup);
    }
    article.append(paragraph);
  }
  for (const step of result.steps) {
    const highlight = node('button', `Show “${step.label}”`, 'result-action');
    highlight.addEventListener('click', () => runAction(context, step, false));
    article.append(highlight);
    if (step.url) {
      const open = node('button', `Open “${step.label}” ↗`, 'result-action');
      open.title = step.url;
      open.addEventListener('click', () => runAction(context, step, true));
      article.append(open);
    }
  }
  if (result.evidence.length) {
    const list = node('ol');
    result.evidence.forEach((entry, index) => {
      const row = node('li', entry.text);
      row.id = `${referencePrefix}-${index + 1}`;
      if (entry.section) row.append(node('small', entry.section));
      const save = makeSaveButton(entry);
      if (save) row.append(save);
      list.append(row);
    });
    sources.append(node('summary', `Page evidence (${result.evidence.length}) · ${result.mode}`), list);
    article.append(sources);
  }
  answers.append(article);
}

async function ask(query, context) {
  const local = createAnswer(query, [context.snapshot], previousTopic);
  if (!byId('use-ai').checked || !local.candidates.length) return local;
  try {
    const response = await fetch(localServer, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, previousTopic, snapshot: context.snapshot }),
      signal: AbortSignal.timeout(14000),
    });
    if (!response.ok) throw new Error();
    const answer = await response.json();
    return { ...answer, steps: local.steps };
  } catch {
    notice('Local AI server unavailable. Showing page search results.');
    return local;
  }
}

byId('scan').addEventListener('click', async () => {
  setBusy(true);
  notice('Reading the live page…');
  const revision = generation;
  try {
    await scan();
    if (revision === generation) notice('Page ready.');
  } catch (error) {
    if (revision === generation) notice(error.message, true);
  } finally { setBusy(false); }
});

byId('ask').addEventListener('submit', async event => {
  event.preventDefault();
  const query = input.value.trim();
  if (!query || busy) return;
  setBusy(true);
  notice('Looking for relevant page content…');
  const revision = generation;
  try {
    const context = await scan();
    if (revision !== generation) return;
    notice();
    const result = await ask(query, context);
    if (revision !== generation) return;
    if (result.mode !== 'Page inspection') previousTopic = result.topic || '';
    render(query, result, context);
    input.value = '';
  } catch (error) {
    if (revision === generation) notice(error.message, true);
  } finally { setBusy(false); }
});

const panelWindow = await chrome.windows.getCurrent();
chrome.tabs.onActivated.addListener(info => {
  if (info.windowId === panelWindow.id && info.tabId !== activeTabId) {
    activeTabId = info.tabId;
    invalidate(true);
  }
});
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (tabId === activeTabId && (change.url || change.status === 'loading')) invalidate();
});
byId('scan').click();
