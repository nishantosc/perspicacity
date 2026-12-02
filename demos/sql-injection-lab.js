// SQL injection lab: a fully simulated login form and staff directory over a fake in-memory table.
// Nothing leaves the browser. Learn how glued-together SQL breaks, and how parameterised queries fix it.
export const meta = { id: 'sql-injection-lab', title: 'SQL injection lab' };

const RM = () => document.documentElement.classList.contains('reduce-motion');
const COLS = ['id', 'username', 'password', 'role'];
const SEED = [
  [1, 'admin', 'S3cret-Admin!', 'admin'],
  [2, 'alice', 'sunflower88', 'staff'],
  [3, 'bob', 'bobby-tables', 'staff'],
  [4, 'carol', 'lettuce-pray', 'staff'],
  [5, 'dave', 'hunter2', 'intern'],
];
const PASSWORDS = new Set(SEED.map(r => r[2]));

// ---------- a tiny SQL engine (a small subset of SQLite-flavoured SQL)
class SQLError extends Error {}
const KW = new Set(['SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'LIKE', 'UNION', 'ALL', 'DROP', 'TABLE', 'NULL']);

export function tokenize(sql) {
  const t = [];
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && sql[i + 1] === '-') break; // comment: ignore the rest
    if (c === '#') break;
    if (c === "'") {
      let s = '', j = i + 1, closed = false;
      while (j < sql.length) {
        if (sql[j] === "'") { if (sql[j + 1] === "'") { s += "'"; j += 2; continue; } closed = true; break; }
        s += sql[j++];
      }
      if (!closed) throw new SQLError(`unrecognized token: "${sql.slice(i, i + 12)}${sql.length - i > 12 ? '...' : ''}" (a quote was opened but never closed)`);
      t.push({ k: 'str', v: s }); i = j + 1; continue;
    }
    if (/[0-9]/.test(c)) { let j = i; while (j < sql.length && /[0-9.]/.test(sql[j])) j++; t.push({ k: 'num', v: Number(sql.slice(i, j)) }); i = j; continue; }
    if (/[A-Za-z_]/.test(c)) {
      let j = i; while (j < sql.length && /[A-Za-z0-9_]/.test(sql[j])) j++;
      const w = sql.slice(i, j), up = w.toUpperCase();
      t.push(KW.has(up) ? { k: 'kw', v: up } : { k: 'id', v: w.toLowerCase() }); i = j; continue;
    }
    const two = sql.slice(i, i + 2);
    if (two === '<>' || two === '!=' || two === '<=' || two === '>=') { t.push({ k: 'op', v: two }); i += 2; continue; }
    if ('=<>(),*;'.includes(c)) { t.push({ k: 'op', v: c }); i++; continue; }
    throw new SQLError(`near "${c}": syntax error`);
  }
  return t;
}

export function run(sql, db) {
  const toks = tokenize(sql);
  let p = 0;
  const peek = () => toks[p];
  const isKw = v => peek() && peek().k === 'kw' && peek().v === v;
  const isOp = v => peek() && peek().k === 'op' && peek().v === v;
  const near = () => peek() ? `near "${peek().v}"` : 'at end of input';
  const expectKw = v => { if (!isKw(v)) throw new SQLError(`${near()}: syntax error (expected ${v})`); p++; };

  function primary() {
    const t = peek();
    if (!t) throw new SQLError('incomplete input');
    if (t.k === 'str' || t.k === 'num') { p++; return () => t.v; }
    if (t.k === 'kw' && t.v === 'NULL') { p++; return () => null; }
    if (t.k === 'id') { p++; if (!COLS.includes(t.v)) throw new SQLError(`no such column: ${t.v}`); const ci = COLS.indexOf(t.v); return row => row[ci]; }
    if (isOp('(')) { p++; const e = orE(); if (!isOp(')')) throw new SQLError(`${near()}: syntax error (missing ")")`); p++; return e; }
    throw new SQLError(`${near()}: syntax error`);
  }
  const num = v => typeof v === 'number' ? v : (v != null && /^\s*-?\d+(\.\d+)?\s*$/.test(String(v)) ? Number(v) : NaN);
  function cmp() {
    const a = primary();
    const t = peek();
    if (t && ((t.k === 'op' && ['=', '<>', '!=', '<', '>', '<=', '>='].includes(t.v)) || (t.k === 'kw' && t.v === 'LIKE'))) {
      p++;
      const b = primary();
      const op = t.v;
      return row => {
        const x = a(row), y = b(row);
        if (x == null || y == null) return 0;
        if (op === 'LIKE') {
          const re = new RegExp('^' + String(y).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 'is');
          return re.test(String(x)) ? 1 : 0;
        }
        const nx = num(x), ny = num(y);
        const both = typeof x === 'number' || typeof y === 'number' ? !isNaN(nx) && !isNaN(ny) : false;
        const L = both ? nx : String(x), R = both ? ny : String(y);
        switch (op) {
          case '=': return L === R ? 1 : 0;
          case '<>': case '!=': return L !== R ? 1 : 0;
          case '<': return L < R ? 1 : 0;
          case '>': return L > R ? 1 : 0;
          case '<=': return L <= R ? 1 : 0;
          default: return L >= R ? 1 : 0;
        }
      };
    }
    return a;
  }
  const truthy = v => { const n = num(v); return !isNaN(n) && n !== 0; };
  function notE() { if (isKw('NOT')) { p++; const e = notE(); return row => truthy(e(row)) ? 0 : 1; } return cmp(); }
  function andE() { let e = notE(); while (isKw('AND')) { p++; const l = e, r = notE(); e = row => truthy(l(row)) && truthy(r(row)) ? 1 : 0; } return e; }
  function orE() { let e = andE(); while (isKw('OR')) { p++; const l = e, r = andE(); e = row => truthy(l(row)) || truthy(r(row)) ? 1 : 0; } return e; }

  function select() {
    expectKw('SELECT');
    let items = [];
    if (isOp('*')) { p++; items = COLS.map((c, i) => ({ name: c, f: row => row[i] })); }
    else {
      do {
        const start = peek();
        const f = orE();
        items.push({ name: start && start.k === 'id' ? start.v : start && start.k === 'str' ? `'${start.v}'` : String(start ? start.v : '?'), f });
      } while (isOp(',') && ++p);
    }
    expectKw('FROM');
    const t = peek();
    if (!t || t.k !== 'id') throw new SQLError(`${near()}: syntax error (expected a table name)`);
    p++;
    if (t.v !== 'users' || !db.rows) throw new SQLError(`no such table: ${t.v}`);
    let where = () => 1;
    if (isKw('WHERE')) { p++; where = orE(); }
    const rows = db.rows.filter(r => truthy(where(r))).map(r => items.map(it => it.f(r)));
    return { cols: items.map(i => i.name), rows };
  }
  function statement() {
    if (!peek()) return null;
    if (isKw('DROP')) {
      p++; expectKw('TABLE');
      const t = peek(); if (!t || t.k !== 'id') throw new SQLError(`${near()}: syntax error`);
      p++;
      if (t.v !== 'users' || !db.rows) throw new SQLError(`no such table: ${t.v}`);
      db.rows = null; db.dropped = true;
      return { cols: [], rows: [], dropped: true };
    }
    if (!isKw('SELECT')) throw new SQLError(`${near()}: syntax error (this lab only understands SELECT and DROP TABLE)`);
    const first = select();
    while (isKw('UNION')) {
      p++; if (isKw('ALL')) p++;
      const next = select();
      if (next.cols.length !== first.cols.length) throw new SQLError('SELECTs to the left and right of UNION do not have the same number of result columns');
      first.rows = first.rows.concat(next.rows);
      first.union = true;
    }
    return first;
  }
  const results = [];
  for (;;) {
    const r = statement();
    if (r) results.push(r);
    if (isOp(';')) { p++; continue; }
    if (peek()) throw new SQLError(`${near()}: syntax error`);
    break;
  }
  return results;
}

const CSS = `
.sq .sq-safe{border:1px solid var(--warn);border-left-width:5px;border-radius:var(--radius);padding:.55rem .8rem;font-size:.85rem;background:color-mix(in srgb,var(--warn) 9%,var(--surface))}
.sq .sq-safe p{margin:0}
.sq .sq-mode{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--border);border-radius:12px;overflow:hidden}
.sq .sq-mode button{font:inherit;font-size:.85rem;min-height:48px;border:0;background:var(--surface);color:var(--muted);cursor:pointer;padding:.3rem .5rem;line-height:1.2;touch-action:manipulation}
.sq .sq-mode button.on.v{background:color-mix(in srgb,var(--bad) 16%,var(--surface));color:var(--bad);font-weight:700}
.sq .sq-mode button.on.s{background:color-mix(in srgb,var(--good) 16%,var(--surface));color:var(--good);font-weight:700}
.sq .sq-goals{display:flex;flex-direction:column;gap:.3rem;font-size:.88rem}
.sq .sq-goal{display:flex;gap:.5rem;align-items:flex-start}
.sq .sq-goal i{flex:none;width:1.35rem;height:1.35rem;border-radius:50%;border:2px solid var(--border);display:grid;place-items:center;font-style:normal;font-size:.75rem;font-weight:700;margin-top:.1rem}
.sq .sq-goal.done i{background:var(--good);border-color:var(--good);color:var(--surface);animation:sq-pop .4s ease}
.sq .sq-goal.cur{font-weight:600}
.sq .sq-goal.done span{color:var(--muted);text-decoration:line-through}
.sq .sq-app{border:1px solid var(--border);border-radius:var(--radius);padding:.8rem;display:flex;flex-direction:column;gap:.5rem;background:var(--surface)}
.sq .sq-app h4{margin:0;font-size:.95rem}
.sq .sq-app label{font-size:.78rem;color:var(--muted);display:flex;flex-direction:column;gap:.15rem}
.sq .sq-app input{width:100%;font-family:var(--mono);font-size:.95rem;min-height:44px}
.sq .sq-sql{font-family:var(--mono);font-size:.78rem;line-height:1.5;background:var(--surface-2);border-radius:10px;padding:.5rem .6rem;word-break:break-all;white-space:pre-wrap}
.sq .sq-sql .tpl{color:var(--muted)}
.sq .sq-sql .dat{color:var(--accent);font-weight:700}
.sq .sq-sql .inj{color:var(--bad);font-weight:700;background:color-mix(in srgb,var(--bad) 14%,transparent);border-radius:3px}
.sq .sq-sql .cmt{color:var(--muted);text-decoration:line-through;opacity:.7}
.sq .sq-sql .prm{color:var(--good);font-weight:700}
.sq .sq-res{font-size:.88rem;border-radius:10px;padding:.5rem .7rem;border:1px solid var(--border);min-height:2.6rem}
.sq .sq-res.good{border-color:var(--good);background:color-mix(in srgb,var(--good) 10%,var(--surface))}
.sq .sq-res.bad{border-color:var(--bad);background:color-mix(in srgb,var(--bad) 9%,var(--surface))}
.sq .sq-res.flash{animation:sq-pop .35s ease}
.sq .sq-res p{margin:0}
.sq table{border-collapse:collapse;width:100%;font-family:var(--mono);font-size:.8rem;margin-top:.3rem}
.sq th,.sq td{text-align:left;padding:.25rem .4rem;border-bottom:1px solid var(--border);word-break:break-all}
.sq th{color:var(--muted);font-weight:600}
.sq td.leak{color:var(--bad);font-weight:700}
.sq .sq-small{font-size:.8rem}
.sq details summary{cursor:pointer;font-size:.88rem;color:var(--accent);min-height:36px;display:flex;align-items:center}
.sq .sq-end{border:2px solid var(--good);border-radius:var(--radius);padding:.9rem;text-align:center;animation:sq-pop .5s ease}
.sq .sq-end h3{margin:.1rem 0}
@keyframes sq-pop{0%{transform:scale(.95)}60%{transform:scale(1.03)}100%{transform:scale(1)}}
`;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

export function mount(root, ctx = {}) {
  const box = el('div', 'sq stack');
  const style = el('style'); style.textContent = CSS; box.append(style);
  const db = { rows: SEED.map(r => r.slice()), dropped: false };
  let safe = false, finished = false, alive = true;
  const done = [false, false, false];
  const tried = { login: false, search: false };
  const hintLvl = [0, 0, 0];

  const banner = el('div', 'sq-safe');
  banner.innerHTML = '<p><b>Safe simulation.</b> This "website" and its database are fake and live only inside this page; nothing is sent anywhere. Trying these tricks on real sites without permission is illegal (unauthorised access, under laws like the UK Computer Misuse Act and the US CFAA). Security testers always get written permission first.</p>';

  const mode = el('div', 'sq-mode');
  const mV = el('button', 'v', 'Glued-together strings (vulnerable)'); mV.dataset.mode = 'v';
  const mS = el('button', 's', 'Parameterised queries (safe)'); mS.dataset.mode = 's';
  mode.append(mV, mS);

  const goals = el('div', 'sq-goals');
  const hintRow = el('div', 'row');
  const hintBtn = el('button', 'btn', 'Hint'); hintBtn.dataset.act = 'hint';
  hintRow.append(hintBtn);
  const hintText = el('div', 'muted sq-small');

  // login app
  const login = el('div', 'sq-app');
  login.append(el('h4', '', 'MegaCorp staff portal: log in'));
  const uIn = el('input'); uIn.placeholder = 'username'; uIn.autocomplete = 'off'; uIn.spellcheck = false; uIn.setAttribute('autocapitalize', 'off');
  const pIn = el('input'); pIn.placeholder = 'password'; pIn.autocomplete = 'off'; pIn.spellcheck = false; pIn.setAttribute('autocapitalize', 'off');
  const lu = el('label'); lu.append('Username', uIn);
  const lp = el('label'); lp.append('Password (shown as text, since it is all fake)', pIn);
  const loginBtn = el('button', 'btn primary', 'Log in'); loginBtn.dataset.act = 'login';
  const loginSql = el('div', 'sq-sql');
  const loginRes = el('div', 'sq-res');
  login.append(lu, lp, loginBtn, el('div', 'muted sq-small', 'The query the server will run:'), loginSql, loginRes);

  // directory app
  const dir = el('div', 'sq-app');
  dir.append(el('h4', '', 'Staff directory: search by name'));
  const qIn = el('input'); qIn.placeholder = 'e.g. al'; qIn.autocomplete = 'off'; qIn.spellcheck = false; qIn.setAttribute('autocapitalize', 'off');
  const lq = el('label'); lq.append('Name contains', qIn);
  const searchBtn = el('button', 'btn primary', 'Search'); searchBtn.dataset.act = 'search';
  const searchSql = el('div', 'sq-sql');
  const searchRes = el('div', 'sq-res');
  dir.append(lq, searchBtn, el('div', 'muted sq-small', 'The query the server will run:'), searchSql, searchRes);

  // schema peek
  const peek = el('details');
  const sum = el('summary', '', 'Peek at the database schema');
  const peekBody = el('div', 'sq-small');
  peek.append(sum, peekBody);
  const restoreBtn = el('button', 'btn', 'Restore the users table'); restoreBtn.dataset.act = 'restore'; restoreBtn.style.display = 'none';
  const endBox = el('div');

  box.append(banner, mode, goals, hintRow, hintText, login, dir, restoreBtn, peek, endBox);
  root.append(box);

  const GOALS = [
    'Log in as admin without knowing the password.',
    'Dump the table: make the staff directory show everyone\'s passwords.',
    'Flip the switch to parameterised queries and try both attacks again. Watch them fail.',
  ];
  const HINTS = [
    ['The server glues your text in between quote marks. What happens if your username contains a quote mark of its own?',
      'Try username  admin\' --  with any password. The quote closes the string early, and -- turns the rest of the query (the password check) into a comment. Or try password  \' OR \'1\'=\'1  which makes the WHERE clause true for every row.'],
    ['The directory shows 2 columns. UNION SELECT glues the rows of a second query onto the first one, as long as it also has 2 columns. Peek at the schema for column names.',
      'Search for:  \' UNION SELECT username, password FROM users --'],
    ['Tap "Parameterised queries (safe)" above, then try your login attack and your directory attack again.'],
  ];
  const cur = () => done.findIndex(d => !d);

  function drawGoals() {
    goals.textContent = '';
    GOALS.forEach((g, i) => {
      const d = el('div', 'sq-goal' + (done[i] ? ' done' : i === cur() ? ' cur' : ''));
      d.append(el('i', '', done[i] ? '\u2713' : String(i + 1)), el('span', '', g));
      goals.append(d);
    });
    hintBtn.disabled = cur() < 0;
    mV.classList.toggle('on', !safe); mS.classList.toggle('on', safe);
    mV.setAttribute('aria-pressed', String(!safe)); mS.setAttribute('aria-pressed', String(safe));
  }
  function drawPeek() {
    peekBody.innerHTML = '';
    peekBody.append(el('p', '', db.rows ? `Table users(${COLS.join(', ')}) has ${db.rows.length} rows. Normal visitors never see this.` : 'Table users: gone. Someone dropped it.'));
    peekBody.append(el('p', 'muted', 'The login page runs the first query, the directory runs the second. Real sites should store only salted password hashes, never the passwords themselves, so a dump would be far less useful. This fake site makes that mistake on purpose.'));
  }

  // Show the built SQL with the user's text coloured: data in blue, escaped code in red, commented-out part struck through.
  function sqlHTML(parts) {
    const out = [];
    let commented = false;
    const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    for (const [txt, isUser] of parts) {
      if (!isUser) { out.push(`<span class="${commented ? 'cmt' : 'tpl'}">${esc(txt)}</span>`); continue; }
      // find where the user's text escapes the quotes (first lone quote)
      let k = -1;
      for (let i = 0; i < txt.length; i++) { if (txt[i] === "'") { if (txt[i + 1] === "'") { i++; continue; } k = i; break; } }
      if (k < 0) { out.push(`<span class="dat">${esc(txt)}</span>`); continue; }
      out.push(`<span class="dat">${esc(txt.slice(0, k))}</span>`);
      const rest = txt.slice(k);
      const c = rest.search(/--|#/);
      if (c >= 0) { out.push(`<span class="inj">${esc(rest.slice(0, c))}</span><span class="cmt">${esc(rest.slice(c))}</span>`); commented = true; }
      else out.push(`<span class="inj">${esc(rest)}</span>`);
    }
    return out.join('');
  }
  const loginParts = () => [["SELECT * FROM users WHERE username = '", 0], [uIn.value, 1], ["' AND password = '", 0], [pIn.value, 1], ["'", 0]];
  const searchParts = () => [["SELECT username, role FROM users WHERE username LIKE '%", 0], [qIn.value, 1], ["%'", 0]];
  const jsq = s => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
  function drawSql() {
    if (safe) {
      loginSql.innerHTML = `<span class="tpl">SELECT * FROM users WHERE username = </span><span class="prm">?</span><span class="tpl"> AND password = </span><span class="prm">?</span>\n<span class="tpl">parameters, sent separately as plain data: </span><span class="dat">[${jsq(uIn.value).replace(/&/g, '&amp;').replace(/</g, '&lt;')}, ${jsq(pIn.value).replace(/&/g, '&amp;').replace(/</g, '&lt;')}]</span>`;
      searchSql.innerHTML = `<span class="tpl">SELECT username, role FROM users WHERE username LIKE '%' || </span><span class="prm">?</span><span class="tpl"> || '%'</span>\n<span class="tpl">parameter: </span><span class="dat">[${jsq(qIn.value).replace(/&/g, '&amp;').replace(/</g, '&lt;')}]</span>`;
    } else {
      loginSql.innerHTML = sqlHTML(loginParts());
      searchSql.innerHTML = sqlHTML(searchParts());
    }
  }

  function result(elm, html, tone) {
    elm.innerHTML = html;
    elm.className = 'sq-res' + (tone ? ' ' + tone : '');
    if (!RM()) { void elm.offsetWidth; elm.classList.add('flash'); }
  }
  const esc = s => String(s == null ? 'NULL' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const injected = s => /['";]|--|#/.test(s);

  function complete(i, msg) {
    if (done[i]) return;
    done[i] = true;
    hintText.textContent = msg;
    drawGoals();
    if (done.every(Boolean) && !finished) {
      finished = true;
      endBox.innerHTML = '';
      const d = el('div', 'sq-end');
      d.append(el('div', 'muted sq-small', 'Lab complete'), el('h3', '', 'You broke it, then you fixed it'),
        el('p', 'sq-small', 'The bug was never the quote mark. It was mixing code and data in one string. Parameterised queries send the query shape and the values separately, so input can never become code. Every modern database library supports them, and they are the standard fix (OWASP lists injection among the top web risks).'));
      endBox.append(d);
      try { ctx.done && ctx.done(); } catch (e) { /* ignore */ }
    }
  }

  function doLogin() {
    const u = uIn.value, pw = pIn.value;
    if (safe) {
      if (injected(u) || injected(pw)) tried.login = true;
      if (!db.rows) { result(loginRes, '<p>Database error: no such table: users. (Restore the table below.)</p>', 'bad'); return; }
      const row = db.rows.find(r => r[1] === u && r[2] === pw);
      if (row) result(loginRes, `<p>Welcome, <b>${esc(row[1])}</b> (${esc(row[3])}). Correct username and password, so this works exactly as it should.</p>`, 'good');
      else result(loginRes, `<p>Wrong username or password.${injected(u) || injected(pw) ? ' Your quote marks and dashes were just characters in a (very odd) username or password. No user is called that, so: no entry.' : ''}</p>`, 'bad');
      checkSafe();
      return;
    }
    const sql = loginParts().map(x => x[0]).join('');
    try {
      const res = run(sql, db);
      const sel = res.find(r => !r.dropped);
      if (res.some(r => r.dropped)) { result(loginRes, '<p><b>DROP TABLE ran.</b> The whole users table is gone (classic "Little Bobby Tables"). Many database drivers refuse to run two statements at once, but some do. Restore it below.</p>', 'bad'); afterDrop(); return; }
      if (!sel || !sel.rows.length) { result(loginRes, '<p>Wrong username or password. (The query returned 0 rows.)</p>', 'bad'); return; }
      const row = sel.rows[0];
      const name = row[1] != null ? row[1] : row[0];
      result(loginRes, `<p>Welcome, <b>${esc(name)}</b>${row[3] != null ? ' (' + esc(row[3]) + ')' : ''}. The query returned ${sel.rows.length} row${sel.rows.length === 1 ? '' : 's'}; the app just logs you in as the first one.</p>`, String(name) === 'admin' ? 'good' : '');
      if (String(name) === 'admin' && pw !== SEED[0][2]) complete(0, 'Challenge 1 done: you are admin and never typed the password. The database did exactly what the (rewritten) query told it to.');
    } catch (e) {
      if (!(e instanceof SQLError)) throw e;
      result(loginRes, `<p><b>SQL error:</b> ${esc(e.message)}</p><p class="muted sq-small">An error like this tells an attacker their input is reaching the database as code. That is the first clue.</p>`, 'bad');
    }
  }
  function doSearch() {
    const q = qIn.value;
    if (safe) {
      if (injected(q)) tried.search = true;
      if (!db.rows) { result(searchRes, '<p>Database error: no such table: users.</p>', 'bad'); return; }
      const rows = db.rows.filter(r => r[1].toLowerCase().includes(q.toLowerCase())).map(r => [r[1], r[3]]);
      showTable(['username', 'role'], rows, injected(q) ? 'The whole input was treated as a name to look for. No name contains that text, so nothing comes back. No passwords, no errors.' : '');
      checkSafe();
      return;
    }
    const sql = searchParts().map(x => x[0]).join('');
    try {
      const res = run(sql, db);
      if (res.some(r => r.dropped)) { result(searchRes, '<p><b>DROP TABLE ran.</b> The users table is gone. Restore it below.</p>', 'bad'); afterDrop(); return; }
      const sel = res[0] || { cols: ['username', 'role'], rows: [] };
      const leaked = sel.rows.some(r => r.some(v => PASSWORDS.has(v)));
      showTable(sel.cols, sel.rows, leaked ? 'Passwords on a public page. That is a full dump of the users table.' : sel.union ? 'Your UNION worked. Now choose columns that leak something juicier.' : '');
      if (leaked) complete(1, 'Challenge 2 done: UNION let you bolt a second query onto the first and read a column the page was never meant to show.');
    } catch (e) {
      if (!(e instanceof SQLError)) throw e;
      result(searchRes, `<p><b>SQL error:</b> ${esc(e.message)}</p>`, 'bad');
    }
  }
  function showTable(cols, rows, note) {
    const head = cols.map(c => `<th>${esc(c)}</th>`).join('');
    const body = rows.map(r => '<tr>' + r.map(v => `<td class="${PASSWORDS.has(v) ? 'leak' : ''}">${esc(v)}</td>`).join('') + '</tr>').join('');
    const leaked = rows.some(r => r.some(v => PASSWORDS.has(v)));
    result(searchRes, `<p>${rows.length} result${rows.length === 1 ? '' : 's'}${note ? ': ' + esc(note) : ''}</p>${rows.length ? `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>` : ''}`, leaked ? 'bad' : '');
  }
  function checkSafe() {
    if (!safe) return;
    if (tried.login && tried.search) complete(2, 'Challenge 3 done: same inputs, zero effect. With parameters, the database never mixes your text into the code.');
    else if (tried.login || tried.search) hintText.textContent = `Good: that attack bounced off. Now try one on the ${tried.login ? 'staff directory' : 'login form'} too.`;
  }
  function afterDrop() { restoreBtn.style.display = ''; drawPeek(); }

  const onClick = e => {
    const b = e.target.closest('button');
    if (!b || !box.contains(b)) return;
    if (b.dataset.mode) { safe = b.dataset.mode === 's'; drawGoals(); drawSql(); hintText.textContent = safe ? 'Safe mode: the query shape is fixed first, and your input is sent separately as data.' : 'Vulnerable mode: your input is pasted straight into the SQL text.'; return; }
    const a = b.dataset.act;
    if (a === 'login') doLogin();
    else if (a === 'search') doSearch();
    else if (a === 'restore') { db.rows = SEED.map(r => r.slice()); db.dropped = false; restoreBtn.style.display = 'none'; drawPeek(); hintText.textContent = 'Table restored from backup. (Real teams test their backups for exactly this reason.)'; }
    else if (a === 'hint') {
      const c = cur(); if (c < 0) return;
      const h = HINTS[c]; hintText.textContent = h[Math.min(hintLvl[c], h.length - 1)]; hintLvl[c]++;
    }
  };
  const onInput = () => drawSql();
  const onKey = e => { if (e.key === 'Enter') { if (e.target === qIn) doSearch(); else if (e.target === uIn || e.target === pIn) doLogin(); } };
  box.addEventListener('click', onClick);
  box.addEventListener('input', onInput);
  box.addEventListener('keydown', onKey);

  drawGoals(); drawSql(); drawPeek();
  result(loginRes, '<p class="muted">Try a normal login first: alice / sunflower88.</p>');
  result(searchRes, '<p class="muted">Try searching for "a".</p>');

  return () => {
    alive = false;
    box.removeEventListener('click', onClick);
    box.removeEventListener('input', onInput);
    box.removeEventListener('keydown', onKey);
    box.remove();
  };
}
