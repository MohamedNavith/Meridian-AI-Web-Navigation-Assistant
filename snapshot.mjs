import { parse } from 'parse5';
import { clean, webUrl } from './extension/engine.js';

const excluded = new Set(['script', 'style', 'template', 'noscript', 'svg', 'dialog']);
const headings = /^h[1-6]$/;
const attrs = node => Object.fromEntries((node.attrs || []).map(({ name, value }) => [name, value]));
const regions = new Map([
  ['nav', ['navigation', 'Navigation']], ['footer', ['footer', 'Footer']],
  ['header', ['header', 'Header']], ['aside', ['sidebar', 'Sidebar']], ['main', ['main', 'Main content']],
]);
const landmarkRoles = new Map([['navigation', 'nav'], ['contentinfo', 'footer'], ['banner', 'header'], ['main', 'main']]);

function hidden(node) {
  const attr = attrs(node);
  return excluded.has(node.tagName) || 'hidden' in attr || attr['aria-hidden'] === 'true'
    || /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(attr.style || '');
}

function nodeText(node) {
  if (node.nodeName === '#text') return node.value;
  if (hidden(node)) return '';
  if (node.tagName === 'img') return attrs(node).alt || '';
  return (node.childNodes || []).map(nodeText).join(' ');
}

export function snapshotHtml(html, url) {
  const items = [];
  let title = '';
  let base = url;
  const document = parse(html);
  const head = document.childNodes.find(node => node.tagName === 'html')?.childNodes.find(node => node.tagName === 'head');
  const titleNode = head?.childNodes.find(node => node.tagName === 'title');
  const baseNode = head?.childNodes.find(node => node.tagName === 'base');
  if (titleNode) title = clean(nodeText(titleNode), 160);
  if (baseNode && attrs(baseNode).href) base = webUrl(attrs(baseNode).href, url) || url;

  function visit(node, context = { section: '' }) {
    if (hidden(node) || items.length >= 420) return;
    const tag = node.tagName;
    const attr = attrs(node);
    const landmark = regions.get(landmarkRoles.get(attr.role) || tag);
    if (landmark) {
      context = { section: attr['aria-label'] || landmark[1], region: landmark[0] };
    }

    let kind;
    let target;
    if (headings.test(tag || '')) kind = 'heading';
    if (tag === 'a' && attr.href) {
      target = webUrl(attr.href, base);
      if (target) kind = 'link';
    }
    if ((['button', 'label', 'summary'].includes(tag) || attr.role === 'button' || attr.role === 'tab') && !('disabled' in attr)) kind ||= 'control';
    if (['p', 'li', 'dt', 'dd', 'td', 'blockquote', 'summary'].includes(tag)) kind ||= 'text';
    if (kind) {
      const text = clean(attr['aria-label'] || nodeText(node));
      if (text && (kind !== 'text' || text.length > 15)) {
        items.push({
          id: String(items.length + 1), kind, text, section: clean(context.section, 100),
          region: context.region || '', ...(target ? { url: target } : {}),
        });
        if (kind === 'heading') context.section = text;
      }
    }
    for (const child of node.childNodes || []) visit(child, context);
  }

  const body = document.childNodes.find(node => node.tagName === 'html')?.childNodes.find(node => node.tagName === 'body');
  if (body) visit(body);
  return { url, title: title || items.find(item => item.kind === 'heading')?.text || new URL(url).hostname, items };
}
