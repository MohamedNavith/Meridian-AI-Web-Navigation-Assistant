const stop = new Set('a an and are at be by can could do does for from get give go has have how i in is it its me my of on or page please show site tell that the their this to use was what when where which who will with would you your'.split(' '));
const groups = [
  'join signup register membership member account enroll',
  'return refund exchange cancellation cancel',
  'shipping delivery ship postage dispatch',
  'price cost pricing fee fees charge payment pay',
  'help support contact assistance faq',
  'borrow loan checkout lending',
  'hours open opening closes schedule timing',
  'documentation docs guide manual tutorial',
  'download install installation setup',
  'search find locate look',
  'address location directions visit',
  'access accessibility accessible disability',
  'reserve reservation book booking hold',
];
const navigation = /^(?:please\s+)?(?:take me|open|go to|show me (?:the|where)|navigate|find|where (?:can|do|is|are))\b/i;
const overview = /\b(?:what (?:can|does|is) (?:i|this|the site)|overview|summarize|walk me through (?:this|the) (?:page|site))\b/i;
const countLinks = /^(?:please )?(?:(?:tell me )?how many|count(?: the| all)?|(?:what is the )?(?:total )?number of) (?:visible )?(?:hyper)?links?(?:(?: (?:are there|are|do you see|can you see))?(?: (?:on|in) (?:it|(?:the |this )?(?:current )?(?:page|tab)))?| does (?:it|this (?:page|tab)) have)[.!?]*$/i;

export function clean(value, max = 400) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

export function webUrl(value, base) {
  try {
    const url = new URL(value, base);
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url.href;
  } catch {}
  return '';
}

function stem(word) {
  if (word.length > 5 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (word.length > 4 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function words(text) {
  return [...new Set((text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) || [])
    .filter(word => word.length > 1 && !stop.has(word)).map(stem))];
}

const vocabulary = groups.map(group => words(group));
const aliases = new Map(vocabulary.flatMap(group => group.map(word => [word, group])));

function match(terms, text) {
  const tokens = new Set(words(text));
  return terms.reduce((score, term) => {
    if (tokens.has(term)) return score + 1;
    return score + (aliases.get(term)?.some(word => tokens.has(word)) ? 0.55 : 0);
  }, 0);
}

export function rank(query, pages) {
  const terms = words(query);
  const isOverview = overview.test(query);
  return pages.flatMap(page => page.items.map(item => {
    const body = match(terms, item.text);
    const section = match(terms, item.section || '');
    const score = isOverview
      ? ({ text: 4, heading: 3, link: 2, control: 1 }[item.kind] || 0)
      : body * (item.kind === 'heading' ? 3.2 : 3) + section * (body ? 1.1 : 0.9);
    return { ...item, page: page.title, source: page.url, score };
  })).filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score);
}

export function relatedLinks(query, page) {
  if (countLinks.test(clean(query))) return [];
  const origin = new URL(page.url).origin;
  const current = new URL(page.url);
  current.hash = '';
  const seen = new Set([current.href]);
  return rank(query, [page]).filter(item => {
    if (item.kind !== 'link' || !item.url || item.score < 1.6) return false;
    const url = new URL(item.url);
    if (url.origin !== origin || url.search || /(?:^|[/-])(?:logout|signout|delete|remove|checkout|purchase)(?:[/-]|$)/i.test(url.pathname)) return false;
    url.hash = '';
    if (seen.has(url.href)) return false;
    seen.add(url.href);
    item.url = url.href;
    return true;
  }).slice(0, 2).map(item => item.url);
}

export function summarizePage(page) {
  const links = page.items.filter(item => item.kind === 'link');
  return {
    title: page.title, url: page.url, count: page.items.length,
    outline: page.items.filter(item => item.kind === 'heading').slice(0, 8),
    links: links.slice(0, 12),
    linkCount: links.length,
  };
}

export function createAnswer(query, pages) {
  if (pages[0] && countLinks.test(clean(query))) {
    const page = summarizePage(pages[0]);
    const quantity = `${page.linkCount} ${page.linkCount === 1 ? 'link' : 'links'}`;
    return {
      answer: [{ text: `I found ${quantity} in the inspected content on this page.`, cites: [1] }],
      steps: [],
      evidence: [{ text: `${quantity} among ${page.count} captured page elements.`, page: page.title, source: page.url }],
      mode: 'Page inspection',
      candidates: [],
    };
  }
  const ranked = rank(query, pages);
  const isOverview = overview.test(query);
  const facts = ranked.filter(item => item.kind === 'text' && (isOverview || item.score >= 2.5));
  const strongest = facts[0]?.score || 0;
  const selected = facts.filter(item => item.score >= strongest * 0.63)
    .filter((item, index, all) => all.findIndex(other => other.text === item.text) === index)
    .slice(0, isOverview ? 3 : 2);
  const actions = ranked.filter(item => ['link', 'control'].includes(item.kind) && item.score >= (isOverview ? 1 : 1.6));
  const bestAction = actions[0];
  const steps = (navigation.test(query) || isOverview ? actions.slice(0, isOverview ? 3 : 1) : actions.slice(0, 1))
    .map(item => ({ ...item, label: item.text }));
  const evidence = [...selected, ...steps].filter((item, index, all) =>
    all.findIndex(other => other.source === item.source && other.text === item.text) === index);
  const answer = selected.length
    ? selected.map(item => ({ text: item.text, cites: [evidence.indexOf(item) + 1] }))
    : bestAction
      ? [{ text: `“${bestAction.text}” is available${bestAction.section ? ` in ${bestAction.section}` : ''} on ${bestAction.page}.`, cites: [1] }]
      : [{ text: 'I couldn’t find an answer in the available page content. Try a term used on the site or inspect the page that covers this topic.', cites: [] }];
  const matching = ranked.filter(item => item.kind === 'text' && (isOverview || item.score >= 2.5));
  const candidates = matching.length ? matching : pages.flatMap(page => page.items
    .filter(item => item.kind === 'text')
    .map(item => ({ ...item, page: page.title, source: page.url })));
  return {
    answer, steps, evidence,
    mode: 'Page search',
    candidates: candidates.slice(0, 10),
  };
}
