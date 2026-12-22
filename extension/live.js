export function captureLive() {
  const trim = (value, max = 400) => value?.replace(/\s+/g, ' ').trim().slice(0, max) || '';
  const heading = 'h1,h2,h3,h4,h5,h6,[role=heading]';
  const control = 'button,[role=button],[role=tab],input[type=button],input[type=submit],summary,label';
  const text = 'p,li,dt,dd,td,blockquote,article,div,span';
  const skip = 'script,style,template,noscript,svg,[hidden],[inert],[aria-hidden=true],input:not([type=button],[type=submit]),textarea,select,[contenteditable],[role=textbox]';
  const landmark = 'nav,header,footer,main,aside,[role=navigation],[role=main],[role=banner],[role=contentinfo]';
  const sectionNames = { NAV: 'Navigation', HEADER: 'Header', FOOTER: 'Footer', MAIN: 'Main content', ASIDE: 'Sidebar' };
  const regions = { NAV: 'navigation', HEADER: 'header', FOOTER: 'footer', MAIN: 'main', ASIDE: 'sidebar' };
  const landmarkRoles = { navigation: 'navigation', main: 'main', banner: 'header', contentinfo: 'footer' };
  const sections = new WeakMap();
  const items = [];
  const targets = new Map();
  const key = Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16)).join('-');
  const visible = node => {
    if (node.closest(skip) || !node.getClientRects().length) return false;
    const style = getComputedStyle(node);
    return style.visibility === 'visible' && style.display !== 'none';
  };
  function label(node) {
    const labelled = (node.getAttribute('aria-labelledby') || '').split(/\s+/)
      .map(id => document.getElementById(id)?.innerText || '').join(' ');
    return trim(labelled) || trim(node.getAttribute('aria-label')) || trim(node.innerText)
      || trim(node.querySelector('img[alt]')?.alt)
      || trim(node instanceof HTMLInputElement ? node.value : node.title);
  }
  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT, {
    acceptNode: node => node.matches(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  for (let node = walker.nextNode(), visited = 0; node && visited < 15000 && items.length < 420; node = walker.nextNode(), visited++) {
    if (!node.matches(`a[href],${heading},${control},${text}`) || !visible(node)) continue;
    const region = node.closest(landmark) || document.body || document.documentElement;
    const section = sections.get(region) || trim(region.getAttribute('aria-label'), 100) || sectionNames[region.tagName] || '';
    let kind;
    let url;
    if (node.matches(heading)) kind = 'heading';
    else if (node.matches('a[href]') && /^https?:$/.test(node.protocol) && !node.username && !node.password) {
      kind = 'link';
      url = node.href;
    } else if (node.matches(control) && !node.matches(':disabled,[aria-disabled=true]')) kind = 'control';
    else if (node.matches(text) && !node.closest('a,button,[role=button],[role=tab]')) {
      if (node.matches('article,div,span') && (node.children.length || node.closest('p,li,dd,dt,td,blockquote'))) continue;
      if (node.querySelector(skip)) continue;
      kind = 'text';
    }
    if (!kind) continue;
    const content = label(node);
    if (!content || (kind === 'text' && content.length < 16)) continue;
    const id = String(items.length + 1);
    const regionType = landmarkRoles[region.getAttribute('role')] || regions[region.tagName] || '';
    items.push({ id, kind, text: content, section, region: regionType, ...(url ? { url } : {}) });
    if (kind === 'heading') sections.set(region, content);
    if (kind !== 'text') targets.set(id, { node, kind, url, content });
  }
  const captures = globalThis.__meridianCaptures ??= new Map();
  captures.set(key, { targets, url: location.href, label });
  if (captures.size > 6) captures.delete(captures.keys().next().value);
  return { key, url: location.href, title: trim(document.title, 160) || location.hostname, items };
}

export function performLive(key, id, open) {
  const capture = globalThis.__meridianCaptures?.get(key);
  const target = capture?.targets.get(id);
  if (capture?.url !== location.href || !target?.node.isConnected
    || !target.node.getClientRects().length || getComputedStyle(target.node).visibility !== 'visible'
    || target.node.closest('[hidden],[inert],[aria-hidden=true]') || capture.label(target.node) !== target.content
    || (target.kind === 'link' && target.node.href !== target.url)) return false;
  if (open) {
    if (target.kind !== 'link') return false;
    location.assign(target.url);
    return true;
  }
  target.node.scrollIntoView({ block: 'center', inline: 'nearest' });
  target.node.animate(
    [{ outline: '4px solid #6545b5', outlineOffset: '5px' }, { outline: '4px solid #6545b5', outlineOffset: '5px' }],
    { duration: 4000 },
  );
  return true;
}
