// Feed text, made readable. RSS and Atom feeds carry HTML, entities (&nbsp; &rsquo;), tag attributes that
// leak when a tag is cut, bare links, and boilerplate ("Article URL: … Comments URL: …", "The post … appeared
// first on …"). Used by tools/fetch-feed.mjs when the feed is fetched, and again in the app for anything already stored.
// No DOM needed, so it runs in Node too.

const NAMED = {
  nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', sbquo: '‚', bdquo: '„',
  laquo: '«', raquo: '»', middot: '·', bull: '•', copy: '©', reg: '®', trade: '™', deg: '°', times: '×', divide: '÷',
  minus: '−', plusmn: '±', frac12: '½', frac14: '¼', frac34: '¾', prime: '′', Prime: '″', euro: '€', pound: '£', yen: '¥', cent: '¢',
  eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë', aacute: 'á', agrave: 'à', acirc: 'â', auml: 'ä', aring: 'å', atilde: 'ã',
  iacute: 'í', igrave: 'ì', icirc: 'î', iuml: 'ï', oacute: 'ó', ograve: 'ò', ocirc: 'ô', ouml: 'ö', otilde: 'õ', oslash: 'ø',
  uacute: 'ú', ugrave: 'ù', ucirc: 'û', uuml: 'ü', ccedil: 'ç', ntilde: 'ñ', szlig: 'ß', aelig: 'æ', oelig: 'œ',
  Eacute: 'É', Aacute: 'Á', Oacute: 'Ó', Uacute: 'Ú', Ccedil: 'Ç', Ntilde: 'Ñ', Ouml: 'Ö', Uuml: 'Ü', Auml: 'Ä',
  shy: '', zwj: '', zwnj: '', lrm: '', rlm: '', larr: '←', rarr: '→', uarr: '↑', darr: '↓', harr: '↔', rArr: '⇒', hearts: '♥', sect: '§', para: '¶', iexcl: '¡', iquest: '¿',
};
const ENTITY = /&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]{1,7});?/gi;
const one = s => s.replace(ENTITY, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1); try { return n ? String.fromCodePoint(n) : ''; } catch { return ''; } }
  return e in NAMED ? NAMED[e] : m;
});
// Entities are often encoded twice (&amp;nbsp;), so decode until nothing changes.
export function decodeEntities(s) {
  let out = String(s ?? ''), prev;
  for (let i = 0; i < 4 && out !== prev; i++) { prev = out; out = one(out); }
  return out;
}

// A tag whose attribute values hold ">" defeats a simple <[^>]+>, so quoted values are skipped as a whole.
const TAG = /<\/?[a-z!][^>"']*(?:(?:"[^"]*"|'[^']*')[^>"']*)*>/gi;
// What is left when a tag was cut before the feed was saved: ` " data-x="1" data-y="2">`
const ATTR_TAIL = /(?:\s*["']?\s*(?:[\w:-]+=(?:"[^"]*"|'[^']*'|[^\s>]+)\s*)+\/?>)/g;
export function stripHtml(s) {
  let t = String(s ?? '').replace(/<!\[CDATA\[|\]\]>/g, '');
  t = t.replace(/<(script|style|noscript|iframe|svg)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  t = t.replace(/<\/(p|div|li|h[1-6]|blockquote|tr)>|<br\s*\/?>/gi, '\n');
  // decode first: a feed may carry its HTML as &lt;p&gt;…
  t = decodeEntities(t.replace(TAG, ' '));
  t = t.replace(TAG, ' ').replace(ATTR_TAIL, ' ');
  return t;
}

const BOILER = [
  /\bArticle URL:\s*\S+/gi, /\bComments URL:\s*\S+/gi, /\bPoints:\s*\d+/gi, /#?\s*Comments:\s*\d+/gi,
  /\bThe post\b[^]{0,240}?\bappeared first on\b[^.]{0,80}\.?/gi,
  /\b(?:Continue|Keep) reading\b[^.]{0,80}(?:→|»|\.\.\.|…)?/gi, /\bRead (?:more|the rest|the full (?:story|article))\b\s*(?:»|→|\.\.\.|…)?/gi,
  /\[(?:…|\.\.\.|&hellip;)\]/g, /\(more…\)/gi, /\bSource:\s*$/i,
  /\bThis (?:article|story) (?:was )?originally appeared on\b[^.]{0,120}\./gi,
];
// Bare links say nothing to a reader; "2016: https://…" labels go with them.
const URL_RUN = /(?:\b[\w.-]{1,24}:\s*)?\(?\bhttps?:\/\/[^\s)<>"]+\)?/gi;

export function cleanFeedText(s, { title = '' } = {}) {
  let t = stripHtml(s);
  for (const re of BOILER) t = t.replace(re, ' ');
  t = t.replace(URL_RUN, ' ').replace(/\bwww\.[^\s)]+/gi, ' ');
  t = t.replace(/[\u0080-\u009f ​]/g, ' ').replace(/[ \t\r\f\v]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n');
  t = t.split('\n').map(x => x.trim()).filter(x => x && !/^[\W_]{1,4}$/.test(x)).join(' ');
  t = t.replace(/\s+([,.;:!?])/g, '$1').replace(/([(“"‘])\s+/g, '$1').replace(/\s+/g, ' ').trim();
  t = t.replace(/^[,.;:–—-]\s*/, '');
  const bare = x => x.toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (title && t && bare(t).startsWith(bare(title)) && bare(t).length - bare(title).length < 12) return '';
  return t.length < 12 ? '' : t;
}
// Keep whole sentences: cut at the last sentence end before `n` characters and add an ellipsis.
export function clipSentences(t, n) {
  if (!t || t.length <= n) return t || '';
  const cut = t.slice(0, n), end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return (end > n * 0.5 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '') + '…').trim();
}
// Hacker News items carry their score in the text; keep it as a short note instead.
export function hnNote(s) {
  const raw = String(s || ''), p = raw.match(/Points:\s*(\d+)/i)?.[1], c = raw.match(/Comments:\s*(\d+)/i)?.[1];
  return p ? `${p} points${c ? ` · ${c} comments` : ''} on Hacker News` : '';
}
