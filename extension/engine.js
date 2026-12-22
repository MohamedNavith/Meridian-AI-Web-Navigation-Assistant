const stop = new Set('a an and are at be by can could did do does for from get give go had has have how i in is it its me my of on or page please show site tell that the their them there this to use was what when where which who will with would you your'.split(' '));
const queryFiller = new Set('about button control detail find here information know learn link locate long looking menu open policy read see step tab website'.split(' '));
const groups = [
  'join signup register membership member enroll registration joining',
  'cancel cancellation unsubscribe terminate',
  'return returning refund reimbursement exchange',
  'shipping delivery ship postage dispatch',
  'price cost pricing fee charge amount',
  'support help contact assistance',
  'borrow borrowed borrowing loan lending lend',
  'hour opening open opens closing closed shut schedule timing',
  'documentation docs guide manual tutorial',
  'download export save',
  'install installation setup configure',
  'address location directions visit visiting',
  'accessibility accessible disability',
  'reservation reserve booking appointment',
];
const phrases = [
  [/\b(?:stop|come|drop|pop|swing) (?:by|in)\b/gi, 'visit'],
  [/\b(?:sign|signing) up\b/gi, 'signup'],
  [/\b(?:money back|get reimbursed)\b/gi, 'refund'],
  [/\b(?:send|give|take) (?:an? |the |my )?(?:item |order |product |it |this )?back\b/gi, 'return'],
  [/\bget in touch\b/gi, 'contact'],
  [/\b(?:set|setting) up\b/gi, 'setup'],
  [/\b(?:keep|take home) (?:an? |the |my )?books?\b/gi, 'borrow'],
  [/\blibrary cards?\b/gi, 'library membership card'],
];
const navigation = /^(?:please )?(?:take me|open|go to|show me|navigate|find|locate|where (?:can|do|is|are))\b/i;
const lookup = /^(?:please )?(?:take me|open|go to|navigate|find|locate|show me (?:the|where))\b/i;
const overview = /^(?:what can i do|what does (?:this|the) (?:page|site) (?:do|offer)|(?:give me an? )?overview|summarize|walk me through (?:this|the) (?:page|site))\b/i;
const countLinks = /^(?:please )?(?:(?:tell me )?how many|count(?: the| all)?|(?:what is the )?(?:total )?number of) (?:visible )?(?:hyper)?links?(?:(?: (?:are there|are|do you see|can you see))?(?: (?:on|in) (?:it|(?:the |this )?(?:current )?(?:page|tab)))?| does (?:it|this (?:page|tab)) have)[.!?]*$/i;
const followUp = /^(?:(?:(?:and )?(?:what|how) about|and)\b|(?:what|where|when|how|is|are|does|can|will)\b.*\b(?:it|that|those|them|they)\b)/i;
const days = /\b(?:weekdays?|weekends?|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;
const clockTime = /\b\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)\b|\b\d{1,2}:\d{2}\b/i;
const duration = /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|several)\s+(?:business )?(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?)\b/i;
const sentences = new Intl.Segmenter('en', { granularity: 'sentence' });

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

const aliases = new Map(groups.flatMap(group => {
  const terms = words(group);
  return terms.map(term => [term, terms]);
}));

export function planQuestion(value, previousTopic = '') {
  const query = clean(value, 500);
  const count = countLinks.test(query);
  const isOverview = overview.test(query);
  const isNavigation = navigation.test(query);
  const isLookup = lookup.test(query);
  const asksDuration = /^how long\b/i.test(query);
  const isDefinition = /^(?:define |what (?:is|are) )/i.test(query) && !isOverview
    && !/\b(?:used for|cost|price|fee|hours|schedule|policy)\b/i.test(query);
  let normalized = phrases.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), query);
  const timing = /^(?:when|what time|how (?:late|early))\b/i.test(query) && /\b(?:visits?|open|close|shut|hours)\b/i.test(normalized);
  if (timing) normalized += ' opening hours';
  if (/\b(?:how much|what does .+ cost)\b/i.test(query)) normalized += ' price';
  const terms = words(normalized).filter(term => !queryFiller.has(term)).slice(0, 12);
  const previous = words(clean(previousTopic, 140)).slice(0, 12);
  const refersBack = !count && !isOverview && previous.length > 0
    && (followUp.test(query) || (terms.length <= 2 && days.test(query)));
  const focus = refersBack ? terms.filter(term => !previous.includes(term)) : [];
  const anchors = refersBack ? previous : terms;
  const topic = count || isOverview ? '' : anchors.join(' ');
  let definition;
  if (isDefinition && anchors.length > 0 && !refersBack) {
    const phrase = anchors.join('\\s+') + 's?';
    definition = new RegExp(`(?:\\b${phrase}\\s*,\\s*(?:a|an|the)\\b|(?:^|[.!?]\\s+)(?:(?:a|an|the)\\s+)?${phrase}\\s+(?:is|are|means|refers to)\\b)`, 'i');
  }
  return { count, isOverview, isNavigation, isLookup, timing, asksDuration, refersBack, focus, anchors, topic, definition };
}

function match(terms, text) {
  const tokens = new Set(words(text));
  return terms.reduce((score, term) => {
    if (tokens.has(term)) return score + 1;
    return score + (aliases.get(term)?.some(alias => tokens.has(alias)) ? 0.7 : 0);
  }, 0);
}

function rankFacts(plan, pages) {
  return pages.flatMap(page => page.items.filter(item => item.kind === 'text').map(item => {
    const body = match(plan.anchors, item.text);
    const section = match(plan.anchors, item.section || '');
    const focus = match(plan.focus, `${item.text} ${item.section || ''}`);
    const isChrome = ['navigation', 'footer', 'header'].includes(item.region);
    let score = 0;
    if (plan.isOverview) score = isChrome ? 0 : 6;
    else if (body >= (plan.anchors.length > 1 ? 1.35 : 0.7) || (body && section) || (section && focus)) {
      score = body * 3 + section * 0.8 + focus * 4;
      if (plan.definition?.test(item.text)) score += 12;
      if (plan.timing && (days.test(item.text) || clockTime.test(item.text))) score += 3;
      if (plan.asksDuration && duration.test(item.text)) score += 7;
      if (isChrome) score *= 0.35;
    }
    return { ...item, page: page.title, source: page.url, score, focus };
  })).filter(item => item.score >= 2.1 && (!plan.focus.length || item.focus > 0))
    .sort((a, b) => b.score - a.score);
}

function rankActions(plan, page, kinds) {
  return page.items.filter(item => kinds.includes(item.kind)).flatMap(item => {
    if (item.kind === 'link' && !webUrl(item.url)) return [];
    const terms = plan.anchors;
    const label = match(terms, item.text);
    const path = item.url ? match(terms, new URL(item.url).pathname.replace(/[-_]/g, ' ')) : 0;
    const minimum = terms.length > 1 ? Math.max(1.3, terms.length * 0.52) : 0.7;
    if (!plan.isOverview && (!terms.length || label < minimum)) return [];
    const score = plan.isOverview ? 1 : label * 4 + path * 0.6
      + match(plan.focus, item.text) + (item.kind === 'heading' ? -1 : 0);
    return [{ ...item, page: page.title, source: page.url, score }];
  }).sort((a, b) => b.score - a.score);
}

function samePage(first, second) {
  const left = new URL(first);
  const right = new URL(second);
  left.hash = '';
  right.hash = '';
  return left.href === right.href;
}

function answerExcerpt(item, focus) {
  if (!focus.length) return item.text;
  const relevant = [...sentences.segment(item.text)].filter(sentence => match(focus, sentence.segment) > 0);
  return relevant.length ? relevant.slice(0, 2).map(sentence => sentence.segment.trim()).join(' ') : item.text;
}

export function relatedLinks(query, page, previousTopic = '') {
  const plan = planQuestion(query, previousTopic);
  if (plan.count || plan.isOverview || !plan.anchors.length) return [];
  const origin = new URL(page.url).origin;
  const seen = new Set();
  return rankActions(plan, page, ['link']).flatMap(item => {
    const url = new URL(item.url);
    if (url.origin !== origin || url.search || samePage(url, page.url)
      || /(?:^|[/-])(?:logout|signout|delete|remove|checkout|purchase)(?:[/-]|$)/i.test(url.pathname)) return [];
    url.hash = '';
    if (seen.has(url.href)) return [];
    seen.add(url.href);
    return [url.href];
  }).slice(0, 2);
}

export function summarizePage(page) {
  const links = page.items.filter(item => item.kind === 'link');
  return {
    title: page.title, url: page.url, count: page.items.length,
    outline: page.items.filter(item => item.kind === 'heading').slice(0, 8),
    links: links.slice(0, 12), linkCount: links.length,
  };
}

export function createAnswer(query, pages, previousTopic = '') {
  const plan = planQuestion(query, previousTopic);
  const current = pages[0];
  if (current && plan.count) {
    const page = summarizePage(current);
    const quantity = `${page.linkCount} ${page.linkCount === 1 ? 'link' : 'links'}`;
    return {
      answer: [{ text: `I found ${quantity} in the inspected content on this page.`, cites: [1] }],
      steps: [],
      evidence: [{ text: `${quantity} among ${page.count} captured page elements.`, page: page.title, source: page.url }],
      mode: 'Page inspection', candidates: [], topic: '',
    };
  }
  const facts = rankFacts(plan, pages);
  const kinds = plan.isNavigation ? ['link', 'control', 'heading'] : ['link', 'control'];
  const actions = current ? rankActions(plan, current, kinds)
    .filter(item => !item.url || item.url !== current.url) : [];
  const strongest = facts[0]?.score || 0;
  const selected = (plan.isLookup && actions.length ? [] : facts.filter(item => item.score >= strongest * 0.7))
    .filter((item, index, all) => all.findIndex(other => other.text === item.text) === index)
    .slice(0, plan.isOverview ? 3 : 2);
  const supported = actions.filter(item => item.url && selected.some(fact =>
    !samePage(fact.source, current.url) && samePage(item.url, fact.source)));
  const steps = (plan.isNavigation || plan.isOverview || (!selected.length && !plan.definition && !plan.focus.length)
    ? actions : supported).slice(0, plan.isOverview ? 3 : 1).map(item => ({ ...item, label: item.text }));
  const evidence = [...selected, ...steps];
  const answer = selected.length
    ? selected.map((item, index) => ({ text: answerExcerpt(item, plan.focus), cites: [index + 1] }))
    : steps.length
      ? [{ text: `“${steps[0].text}” is available${steps[0].section ? ` in ${steps[0].section}` : ''} on ${steps[0].page}.`, cites: [1] }]
      : [{ text: 'I couldn’t find an answer in the available page content. Try a term used on the site or inspect the page that covers this topic.', cites: [] }];
  const candidates = facts.length ? facts : pages.flatMap(page => page.items
    .filter(item => item.kind === 'text' && !['navigation', 'footer', 'header'].includes(item.region))
    .map(item => ({ ...item, page: page.title, source: page.url })));
  return {
    answer, steps, evidence, mode: 'Page search',
    candidates: plan.isLookup && steps.length ? [] : candidates.slice(0, 10),
    topic: evidence.length ? plan.topic : '',
    ...(plan.refersBack ? { contextTopic: plan.topic } : {}),
  };
}
