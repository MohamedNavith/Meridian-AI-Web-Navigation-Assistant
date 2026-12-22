import { clean, webUrl } from './engine.js';

const storageKey = 'meridian.saved-sources';
const maxSources = 100;

function sourceEntry(value) {
  const url = webUrl(value?.url);
  const text = clean(value?.text);
  if (!url || !text || url.length > 2200) return null;
  return { url, text, title: clean(value.title, 160) || new URL(url).hostname };
}

function sameSource(first, second) {
  return first.url === second.url && first.text === second.text;
}

function openLink(entry) {
  const link = document.createElement('a');
  link.href = entry.url;
  link.textContent = entry.title;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

export function mountSavedSources(root) {
  const list = root.querySelector('ul');
  const empty = root.querySelector('.saved-empty');
  const status = root.querySelector('[role=status]');
  const buttons = new Map();

  function read() {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || '[]');
      return Array.isArray(stored) ? stored.map(sourceEntry).filter(Boolean).slice(0, maxSources) : [];
    } catch {
      return [];
    }
  }

  function write(entries, message) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(entries));
      status.textContent = message;
      render(entries);
      return true;
    } catch {
      status.textContent = 'Saved sources are unavailable in this browser session.';
      return false;
    }
  }

  function syncButton(button, entry, entries) {
    const saved = entries.some(current => sameSource(entry, current));
    button.textContent = saved ? 'View saved source' : 'Save source';
  }

  function render(entries = read()) {
    empty.hidden = entries.length > 0;
    list.replaceChildren(...entries.map(entry => {
      const row = document.createElement('li');
      const excerpt = document.createElement('p');
      excerpt.textContent = entry.text;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.className = 'save-source';
      remove.setAttribute('aria-label', `Remove saved source from ${entry.title}`);
      remove.addEventListener('click', () => {
        if (write(read().filter(current => !sameSource(entry, current)), 'Source removed.')) {
          (list.querySelector('button') || root.querySelector('summary'))?.focus();
        }
      });
      row.append(openLink(entry), excerpt, remove);
      return row;
    }));
    for (const [button, entry] of buttons) {
      if (button.isConnected) syncButton(button, entry, entries);
      else buttons.delete(button);
    }
  }

  window.addEventListener('storage', event => { if (event.key === storageKey || event.key === null) render(); });
  render();
  return function makeSaveButton(evidence) {
    const entry = sourceEntry({ url: evidence.source, text: evidence.text, title: evidence.page });
    if (!entry) return null;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'save-source';
    syncButton(button, entry, read());
    buttons.set(button, entry);
    button.addEventListener('click', () => {
      const entries = read();
      if (entries.some(current => sameSource(entry, current))) {
        root.open = true;
        status.textContent = 'This excerpt is already in Saved sources.';
        return;
      }
      if (entries.length >= maxSources) {
        root.open = true;
        status.textContent = 'Remove a saved source to make room for another.';
        return;
      }
      // Keep the saved list visible so the user can immediately find the excerpt.
      root.open = true;
      write([entry, ...entries], 'Source saved.');
    });
    return button;
  };
}
