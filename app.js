{
document.querySelectorAll('[data-ic]').forEach(e => e.insertAdjacentHTML('afterbegin', Goose.icon(e.dataset.ic)));
document.getElementById('mark').innerHTML = Goose.bust('glare');
document.getElementById('mode').innerHTML = Goose.icon('moon'); document.getElementById('snd').innerHTML = Goose.icon('on');
const {seats, ents, MODS, ACTS, blank, isF7, scores, history, status, cards, label} = F7;
/* root holds the header, its band and the page itself; app is the page */
const $ = i => document.getElementById(i), app = $('app'), root = $('page');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ls = {get(k, d) { try { return JSON.parse(localStorage.getItem('f7v-' + k)) ?? d } catch { return d } }, set(k, v) { try { localStorage.setItem('f7v-' + k, JSON.stringify(v)) } catch {} }};
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7), copy = o => JSON.parse(JSON.stringify(o));
const neg = v => v < 0 ? '−' + -v : '' + v, plus = v => v < 0 ? neg(v) : '+' + v, pct = x => x > 0 && x < .01 ? 'under 1%' : x < 1 && x > .99 ? 'over 99%' : Math.round(x * 100) + '%';
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
/* each player's own colour. Games from before colours could be picked fall back to seat order. */
const HUES = ['Red', 'Blue', 'Orange', 'Teal', 'Purple', 'Green', 'Navy', 'Pink', 'Gold', 'Lime', 'Sky', 'Grey'];
const hueOf = (ps, i) => i < 0 ? 0 : ps[i].c ?? i % 12;
const hue = (g, id) => hueOf(g.players, g.players.findIndex(p => p.id === id));
const tint = (g, id) => `var(--s${hue(g, id)})`;
let picking = false, from = null;
const COL = HUES.map((_, i) => `var(--s${i})`);

/* ---- storage: shared store, with unsaved games held on this device ---- */
const me = uid();
let db = null, remote = {}, lives = {}, dirty = ls.get('dirty', {}), loaded = false, chain = Promise.resolve(), sample = null, dl = null, ask = null;
const gone = new Set();
/* two copies of one game: keep the newer settings and every round from both, except deleted ones */
function merge(a, b) {
  if (!a || !b || a === b) return a || b;
  const [x, y] = a.up >= b.up ? [a, b] : [b, a], del = [...new Set([...(x.del || []), ...(y.del || [])])], m = new Map(x.rounds.map(r => [r.id, r]));
  for (const r of y.rounds) { const o = m.get(r.id); if (!o || (r.up || 0) > (o.up || 0)) m.set(r.id, r) }
  const rounds = [...m.values()].filter(r => !del.includes(r.id)); if (rounds.every(r => r.at)) rounds.sort((p, q) => p.at - q.at);
  const t = (y.tt || 0) > (x.tt || 0) ? {title: y.title || '', tt: y.tt} : {};
  return {...x, ...t, del, rounds};
}
const games = () => { const o = {...remote}; for (const k in dirty) o[k] = merge(dirty[k], o[k]); for (const k of gone) delete o[k]; return o };
const note = m => { $('note').textContent = m || '' };
const LOCAL = 'Scores are being kept on this device only for now.';
const soon = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow')), 15000))]);
function push(id) {
  if (!db) return;
  chain = chain.then(async () => {
    const g = dirty[id]; if (!g) return; const out = copy(merge(g, remote[id]));
    try {
      await soon(db.doc('games/' + id).set(out));
      if (dirty[id] === g) { remote[id] = out; delete dirty[id]; ls.set('dirty', dirty) }
      const left = Object.keys(dirty); if (!left.length) note(''); else if (failed) { failed = false; left.forEach(push) }
    } catch { failed = true; note('Couldn’t save online, so it’s kept on this device. Still trying.') }
  });
}
let failed = false;
const flush = () => { if (db && Object.keys(dirty).length) Object.keys(dirty).forEach(push) };
addEventListener('online', flush); setInterval(() => { if (failed) flush() }, 15000);
function save(g) { g.up = Math.max(Date.now(), (g.up || 0) + 1); dirty[g.id] = g; ls.set('dirty', dirty); push(g.id) }
/* keep: leave the game's photo and roast, because other rounds or an Undo may still need them */
function del(id, keep) {
  if (!keep && typeof snaps !== 'undefined' && !/-r\d+$/.test(id)) { snaps.drop(id); snaps.drop('roast:' + id) }
  gone.add(id); delete dirty[id]; ls.set('dirty', dirty);
  if (db) chain = chain.then(async () => { await db.doc('games/' + id).delete(); await db.doc('live/' + id).delete() }).catch(() => { gone.delete(id); note('Couldn’t delete that online.'); render() });
}
/* the round in progress, so other people with the page open can follow or take over */
const nx = g => g.next || 'n' + g.rounds.length;
let liveT = 0;
const sendLive = () => { const d = D(); if (d && !d.rid) sendRound() };
function sendRound() {
  const d = round(); if (!d) return;
  d.up = Math.max(Date.now(), (d.up || 0) + 1);
  if (!db) return;
  clearTimeout(liveT);
  liveT = setTimeout(() => { chain = chain.then(async () => { if (ui.drafts[d.gid] === d) await soon(db.doc('live/' + d.gid).set({s: JSON.stringify(d), up: d.up, by: me, key: d.key})) }).catch(() => {}) }, 400);
}
function endLive(id) { clearTimeout(liveT); if (db) chain = chain.then(() => soon(db.doc('live/' + id).delete())).catch(() => {}) }
function adopt() { pull(); const g = cur(), d = round(); if (g && d) d.sit = g.dealerPlays ? null : F7.dealer(g) }
function pull() {
  const g = cur(); if (!g) return;
  let d = round(); if (d && d.key && d.key !== nx(g)) { delete ui.drafts[g.id]; d = null }
  const l = lives[g.id]; if (!l || l.key !== nx(g) || d && (l.by === me || l.up === d.seen)) return;
  let n; try { n = JSON.parse(l.s) } catch { return }
  if (d && (d.turn || n.turn) && l.up <= (d.up || 0)) return;
  let mine = false;
  if (d) {
    if (!d.turn && !n.turn) { for (const k in d.e) if (d.e[k] && (!n.e[k] || (d.e[k].t || 0) > (n.e[k].t || 0))) { if (touched(d.e[k]) || n.e[k]) mine = true; n.e[k] = d.e[k] } n.hist = d.hist }
    n.live = d.live; if (!n.live && d.p) n.p = d.p;
  }
  n.seen = l.up; n.up = Math.max(l.up, d ? d.up || 0 : 0); ui.drafts[g.id] = n; sel = [];
  if (mine) sendRound();
}

/* ---- view state ---- */
let ui = {view: 'start', play: 'start', gid: null, setup: null, drafts: {}, fix: null}, arm = null, msg = '', lastPlay = 0, sel = [], open = new Set(), photo = '';
const round = () => ui.drafts[ui.gid] || null, D = () => ui.fix && ui.fix.gid === ui.gid ? ui.fix : round();
const keep = () => ls.set('ui', ui), cur = () => games()[ui.gid];
let sound = ls.get('sound', true), odds = ls.get('odds', true);
const oldest = () => Object.values(games()).sort((a, b) => b.at - a.at);
function newSetup(from) {
  const last = from || oldest()[0];
  return {edit: false, title: '', brutal: last ? last.brutal : false, dealerPlays: last ? !!last.dealerPlays : true, wins: last ? last.wins || 0 : 0, target: last ? last.target : 200, players: last ? last.players.map((p, i) => ({id: uid(), name: p.name, c: hueOf(last.players, i)})) : [0, 1, 2].map(() => ({id: uid(), name: ''}))};
}
/* remembered by name on this phone, and from saved games */
function favourite(name) {
  const k = name.trim().toLowerCase(); if (!k) return null; const f = ls.get('hues', {})[k]; if (f != null) return f;
  for (const g of oldest()) { const p = g.players.find(p => keyOf(p) === k && p.c != null); if (p) return p.c }
  return null;
}
const remember = (name, c) => { if (name.trim()) ls.set('hues', {...ls.get('hues', {}), [name.trim().toLowerCase()]: c}) };
/* anyone without a colour gets their usual one if it's free, otherwise the first free one */
function fillHues(ps) {
  const used = new Set(ps.map(p => p.c).filter(c => c != null)), free = () => HUES.findIndex((_, i) => !used.has(i));
  for (const p of ps) if (p.c == null) { const f = favourite(p.name), c = f != null && !used.has(f) ? f : null; if (c != null) { p.c = c; p.auto = true; used.add(c) } }
  ps.forEach((p, i) => { if (p.c == null) { const c = free(); p.c = c < 0 ? i % 12 : c; p.auto = true; used.add(p.c) } });
}
/* taking a colour someone else has swaps the two */
function setHue(ps, id, c) { const a = ps.find(p => p.id === id), b = ps.find(p => p.id !== id && p.c === c); if (b) b.c = a.c; a.c = c; a.auto = false; return b }
/* tour: everyone picks in turn, seat by seat. Colours already picked on the way round are locked. */
let painting = null, tour = null;
function showPaint() { const x = app.querySelector('.hues .on'); if (!x) return; x.focus({preventScroll: true}); const y = app.querySelector('.paint').getBoundingClientRect(); if (y.bottom > innerHeight - 130) scrollBy(0, y.bottom - innerHeight + 140); else if (y.top < 60) scrollBy(0, y.top - 110) }
function hueHTML(ps, id) {
  const a = ps.find(p => p.id === id), who = a.name.trim() || `Player ${ps.indexOf(a) + 1}`, nm = p => p.name.trim() || 'another player', ini = p => { const n = nm(p), t = n.slice(0, 2); return ps.some(q => q !== p && nm(q).slice(0, 2).toLowerCase() === t.toLowerCase()) ? n[0] + n[n.length - 1] : t };
  return `<div class="panel paint" role="group" aria-label="Colour for ${esc(who)}"><div><p><b>${esc(who)}</b>, pick your colour${tour ? ` <span class="dim">${ps.indexOf(a) + 1} of ${ps.length}</span>` : ''}</p><button data-a="paint" data-p="${id}" class="icon" aria-label="Close colours">✕</button></div><div class="hues">${HUES.map((h, i) => { const o = ps.find(p => p.id !== id && p.c === i), on = a.c === i, lock = !!(o && tour && tour.has(o.id)); return `<button ${lock ? 'disabled' : ''} data-a="hue" data-c="${i}" class="${on ? 'on' : ''}" style="background:var(--s${i})" aria-pressed="${on}" aria-label="${h}${on ? ', yours' : o ? `, ${lock ? 'taken by' : 'swap with'} ${esc(nm(o))}` : ''}">${on ? '<span aria-hidden="true">✓</span>' : o ? `<span aria-hidden="true">${esc(ini(o))}</span>` : ''}</button>` }).join('')}</div>${ps.some(p => p.id !== id && p.c != null) ? `<p class="dim">${tour ? 'Pass it round. Tap ✓ to keep yours.' : 'Picking a taken colour swaps the two of you.'}</p>` : ''}</div>`;
}
function go(v, swap) { settle(); extra = false; hinting = false; allDeals = false; aim = null; painting = null; tour = null; follow = null; ui.view = v; if (!TABS.includes(v)) ui.play = v; arm = null; msg = ''; photo = ''; render(); scrollTo(0, 0); place(swap) }
/* where you are is in the address, so Back steps out of a deal or the setup page, and refresh lands in the same place */
const HASH = {stats: 'stats', games: 'games', rules: 'rules', entry: 'deal', setup: 'setup'};
function place(swap) { const h = '#' + (HASH[ui.view] || 'play'); if (location.hash !== h && (location.hash || h !== '#play')) try { swap ? location.replace(h) : location.hash = h } catch {} }
function placed() {
  const h = location.hash.slice(1); if (TABS.includes(h)) return h;
  if (h === 'deal' && cur() && D()) return 'entry';
  return h === 'setup' && ui.setup ? 'setup' : 'start';
}
addEventListener('hashchange', () => { if (!loaded) return; for (const d of document.querySelectorAll('dialog[open]')) d.close(); const v = placed(); if (HASH[v] !== HASH[ui.view]) go(v, true) });
const TABS = ['stats', 'games', 'rules'];
let allDeals = false;
const touched = e => !!e && (e.bust || e.stay || e.man != null || e.nums.length > 0 || e.mods.length > 0 || e.half);

/* ---- a game is a series of rounds. Each stored document is one round: a race to the target, made of deals (its "rounds" list).
   Rounds of one game share sid; the newest round holds the game's settings: wins (0 = open-ended) and ended ---- */
const sid = g => g.sid || g.id;
const legs = g => Object.values(games()).filter(x => sid(x) === sid(g)).sort((a, b) => a.at - b.at);
const allSeries = () => { const m = new Map(); for (const g of Object.values(games()).sort((a, b) => a.at - b.at)) m.has(sid(g)) ? m.get(sid(g)).push(g) : m.set(sid(g), [g]); return [...m.values()].reverse() };
const keyOf = p => p.name.trim().toLowerCase();
/* who was in front when a game stopped before anyone won a round */
const ahead = x => { const s = status(x.last); return x.last.rounds.length && !s.over ? `${s.top.map(p => p.name).join(' and ')} ${s.top.length > 1 ? 'were level' : 'was ahead'} on ${neg(s.max)}` : '' };
/* where a game stands: rounds won first, then total points */
/* a game without a title goes by the day it was made; a second one that day is "game 2". Never stored, so clearing a title brings it back */
const when = t => new Date(t).toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'});
function dayName(g) {
  const at = g ? g.at : Date.now(), k = g && sid(g), day = new Date(at).toDateString(), first = new Map();
  for (const q of Object.values(games())) if (!first.has(sid(q)) || q.at < first.get(sid(q))) first.set(sid(q), q.at);
  let n = 1; for (const [id, t] of first) if (id !== k && new Date(t).toDateString() === day && (t < at || t === at && (!g || id < k))) n++;
  return when(at) + (n > 1 ? `, game ${n}` : '');
}
function series(l) {
  const last = l[l.length - 1], m = new Map(last.players.map(p => [p.id, {id: p.id, name: p.name, c: hue(last, p.id), out: p.out, won: 0, pts: 0}]));
  for (const g of l) { const s = status(g); for (const p of g.players) { const o = m.get(p.id) || {id: p.id, name: p.name, c: hue(g, p.id), out: true, won: 0, pts: 0}; o.pts += s.t[p.id]; if (s.over && s.top[0].id === p.id) o.won++; m.set(p.id, o) } }
  const rank = [...m.values()].sort((a, b) => b.won - a.won || b.pts - a.pts), a = rank[0], b = rank[1], played = l.filter(g => status(g).over).length;
  const done = !!last.ended || !!(last.wins && a.won >= last.wins), tied = a.won === b.won && a.pts === b.pts;
  const named = l.reduce((a, g) => (g.tt || 0) >= (a.tt || 0) ? g : a, l[0]);
  return {title: named.title || '', get name() { return this.title || dayName(l[0]) }, tt: named.tt, rank, played, done, tied, winner: done && a.won && !tied ? a : null, onPoints: a.won === b.won && !tied, wins: last.wins || 0, last};
}

/* ---- sound and celebration ---- */
let ac;
function beep(notes, type = 'triangle') {
  if (!sound) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume();
    notes.forEach(([f, at, len]) => { const o = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.value = f; v.gain.setValueAtTime(.12, t); v.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(v).connect(ac.destination); o.start(t); o.stop(t + len) });
  } catch {}
}
const honk = at => { if (!sound) return; try {
  ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume();
  const t = ac.currentTime + at, v = ac.createGain(), f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 950; f.Q.value = 2; v.gain.setValueAtTime(.001, t); v.gain.linearRampToValueAtTime(.32, t + .03); v.gain.exponentialRampToValueAtTime(.001, t + .3); f.connect(v).connect(ac.destination);
  for (const m of [1, 1.52]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(230 * m, t); o.frequency.linearRampToValueAtTime(330 * m, t + .07); o.frequency.linearRampToValueAtTime(210 * m, t + .28); o.connect(f); o.start(t); o.stop(t + .32) }
} catch {} };
const SND = {tap: () => beep([[520, 0, .06]]), bust: () => { honk(0); beep([[190, 0, .22], [120, .3, .4]], 'sawtooth') }, f7: () => { honk(.5); honk(.8); beep([[523, 0, .15], [659, .11, .15], [784, .22, .15], [1047, .33, .45]]) }, win: () => { honk(1.1); honk(1.4); honk(1.7); beep([[392, 0, .2], [523, .16, .2], [659, .32, .2], [784, .48, .25], [1047, .7, .7]]) }};
let calmed = false; addEventListener('pointerdown', () => { calmed = true }, true);
function confetti() {
  calmed = false;
  if (still()) return;
  const c = $('fx'), x = c.getContext('2d'), W = c.width = innerWidth, H = c.height = innerHeight, t0 = performance.now(), cs = ['#fff7d7', '#fedf52', '#ef6352', '#4ac1bb'];
  const ps = Array.from({length: 44}, (_, i) => ({x: Math.random() * W, y: -Math.random() * H * .5, v: 380 + Math.random() * 380, s: 10 + Math.random() * 12, r: Math.random() * 6, w: Math.random() * 4 - 2, c: cs[i % 4]}));
  c.hidden = false;
  requestAnimationFrame(function f(t) {
    const s = (t - t0) / 1000; x.clearRect(0, 0, W, H);
    for (const p of ps) { x.save(); x.translate(p.x + Math.sin(s * 2 + p.r) * 20, p.y + p.v * s); x.rotate(p.r + p.w * s); x.fillStyle = p.c; x.beginPath(); x.ellipse(0, 0, p.s * .34, p.s, 0, 0, 7); x.fill(); x.strokeStyle = '#1e2475'; x.beginPath(); x.moveTo(0, -p.s * .8); x.lineTo(0, p.s * 1.3); x.stroke(); x.restore() }
    if (s < 1.8 && !calmed) requestAnimationFrame(f); else c.hidden = true;
  });
}
let toastT;
function toast(text, undo) {
  const t = $('toast'); t.textContent = ''; const s = document.createElement('span'); s.textContent = text; t.append(s); t.hidden = false; document.body.style.setProperty('--room', t.offsetHeight + 12 + 'px');
  if (undo) { const b = document.createElement('button'); b.textContent = 'Undo'; b.onclick = () => { t.hidden = true; undo() }; t.append(b) }
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true }, undo ? 7000 : 3500);
}

/* ---- pieces ---- */
const mini = (e, pick, pid) => cards(e).map(c => { const k = c === 'L' ? 's c13' : c === 'U' ? 's k-U' : c === 'h' || c[0] === 'm' ? 'm' : 'c' + c.slice(1), on = sel.some(s => s.p === pid && s.c === c); return pick ? `<button data-a="card" data-p="${pid}" data-c="${c}" class="${k} ${on ? 'on' : ''}" aria-pressed="${on}">${label(c)}</button>` : `<span class="${k}">${label(c)}</span>` }).join('');
const dot = c => `<i class="dot" style="background:${c}"></i>`;
function handsHTML(g, d, now, others) {
  const s = scores(g, ents(d));
  return `<div class="hands">${g.players.filter(p => (!p.out || touched(d.e[p.id])) && !(others && p.id === now)).map(p => { const e = ents(d)[p.id] || blank(); return `<div class="${e.bust ? 'out' : ''} ${p.id === now ? 'now' : ''}"><span class="who">${dot(tint(g, p.id))}<span><b>${esc(p.name)}</b>${p.id === dealerId(g, d) ? '<span class="dim">Dealer</span>' : ''}</span></span><span class="mini">${p.id === d.sit ? '<i class="dim">Only dealing</i>' : e.man != null ? '<i class="dim">Total typed in</i>' : mini(e) || '<i class="dim">No cards</i>'}</span><span><b>${e.bust && !s[p.id] ? 'Bust' : neg(s[p.id])}</b>${e.stay ? ' <span class="dim">stayed</span>' : ''}</span></div>` }).join('')}</div>`;
}
function oddsHTML(g, d, id, forced) {
  const e = d.e[id]; if (e.bust || isF7(e) || !e.nums.length) return '<div class="odds"><div class="meter"></div></div>';
  const k = F7.deck(g, d), f = F7.flip(e, k, g.brutal); if (!f) return '';
  const t = history(g).pop(), s = scores(g, ents(d)), mine = t[id] + s[id], diff = Math.round(f.ev - f.now);
  const rival = seats(g).filter(p => p.id !== id && (p.id === d.sit || !F7.inPlay(d.e[p.id]))).map(p => ({p, v: t[p.id] + s[p.id]})).sort((a, b) => b.v - a.v)[0];
  const say = forced ? 'This hit is forced.' : f.must ? 'The Zero means they must hit.'
    : rival && rival.v >= g.target && rival.v >= mine ? `<b>${rival.v === mine ? `Level with ${esc(rival.p.name)} on ${rival.v}.` : `${esc(rival.p.name)} is safe on ${rival.v}, so staying on ${mine} can’t win.`}</b>`
    : mine >= g.target && seats(g).every(p => p.id === id || t[p.id] + s[p.id] < mine) ? `Staying puts them on ${mine}, ahead of everyone right now.`
    : diff > 0 ? `A hit gains about ${plural(diff, 'point')} this deal, on average.` : diff < 0 ? `Staying is better for this deal: a hit loses about ${plural(-diff, 'point')} on average.` : 'Hitting and staying are about equal for this deal.';
  return `<div class="odds"><div class="meter"><i style="width:${f.bust * 100}%"></i></div><p><b>${pct(f.bust)} chance to bust</b>${f.f7 ? `, ${pct(f.f7)} to Flip 7` : ''}. ${say}</p></div>`;
}
/* when the count says the deck is nearly out */
const lowHTML = (g, d) => { const k = F7.deck(g, d); return `${odds && k.left <= 18 && !d.shuf ? `<div class="row"><span class="dim grow">Only about ${k.left} cards left by this count.</span><button data-a="shuffled">Already reshuffled</button></div>` : ''}` };
function deckHTML(g, d) {
  const k = F7.deck(g, d);
  return `<details data-d="deck" ${open.has('deck') ? 'open' : ''}><summary>Deck tracker: about ${plural(k.left, 'card')} left</summary><p class="dim">Counts the cards logged since the last shuffle${k.typed ? '. Some totals were typed in, so those cards are missing' : ''}.</p><div class="dk">${k.n.map((c, n) => `<div><b>${n}</b><i style="--w:${c / k.full[n] * 100}%"></i><span>${c} of ${k.full[n]}</span></div>`).reverse().join('')}</div><p class="dim">Also left: ${k.mod} minus and ${k.act} action cards${k.L ? ', Lucky 13' : ''}${k.U ? ', Unlucky 7' : ''}.</p><button data-a="shuffled">Deck reshuffled</button></details>`;
}
const oddsBtn = () => `<button data-a="odds" aria-pressed="${odds}">${odds ? 'Hide odds' : 'Show odds'}</button>`;

/* ---- setup ---- */
const running = () => allSeries().find(q => { const x = series(q); return !x.done && Date.now() - x.last.up < 432e5 });
const joinHTML = () => { const s = ui.setup, q = !s.edit && !s.next && running(), t = q && series(q).title; return q ? `<div class="deal note"><p><b>${t ? `${esc(t)} is in progress:` : 'A game is in progress:'}</b> ${q[q.length - 1].players.filter(p => !p.out).map(p => esc(p.name)).join(', ')}</p><button data-a="join">Go to game</button></div>` : '' };
const PRESETS = [100, 200, 300];
function setupHTML() {
  const s = ui.setup; fillHues(s.players);
  return `<div class="col"><div id="join">${joinHTML()}</div>
  <section><div class="headed"><h2>Players</h2><p class="dim">${s.edit ? 'Sit out anyone who leaves. They keep their score.' : 'In seat order, clockwise'}</p></div>
  <div class="seats">${s.players.map((p, i) => `<div class="seat ${p.old ? 'old' : ''}"><button class="me" style="--me:${COL[p.c]}" data-a="paint" data-p="${p.id}" aria-expanded="${painting === p.id}" aria-label="Colour for player ${i + 1}: ${HUES[p.c]}">${Goose.run(COL[p.c])}</button><input type="text" id="nm-${p.id}" data-nm="${i}" maxlength="24" autocomplete="off" list="known" aria-label="Player ${i + 1} name" placeholder="Player ${i + 1}" value="${esc(p.name)}"><button data-a="up" data-i="${i}" aria-label="Move player ${i + 1} up" ${i ? '' : 'disabled'}>↑</button>${p.old ? `<button data-a="sit" data-i="${i}" aria-pressed="${!!p.out}">${p.out ? 'Rejoin' : 'Sit out'}</button>` : `<button data-a="rm" data-i="${i}" aria-label="Remove player ${i + 1}" ${s.players.length < 4 ? 'disabled' : ''}>✕</button>`}</div>${painting === p.id ? hueHTML(s.players, p.id) : ''}`).join('')}</div></section>
  <div id="ren">${renHTML()}</div>
  <datalist id="known">${stats().people.map(p => `<option value="${esc(p.name)}">`).join('')}</datalist>
  ${s.next && pastPlayers().length ? `<div class="chips"><span class="lab">Add back</span>${pastPlayers().map((p, i) => `<button data-a="back" data-i="${i}"><span>${esc(p.name)}</span></button>`).join('')}</div>` : ''}
  <div class="three"><button data-a="addp">Add player</button><button data-a="mix">Shuffle seats</button><button data-a="tour" aria-pressed="${!!tour}">Pick colours</button></div></div>
  <div class="col"><div class="goal" role="group" aria-label="Points to win a round"><span class="lab">Each round to</span>${PRESETS.map(n => `<button data-a="goal" data-n="${n}" class="${+s.target === n ? 'on' : ''}" aria-pressed="${+s.target === n}">${n}</button>`).join('')}<input type="text" inputmode="numeric" id="target" aria-label="Another target" placeholder="Other" value="${PRESETS.includes(+s.target) ? '' : esc(s.target)}"></div>
  <div class="goal" role="group" aria-label="Rounds to win the game"><span class="lab">Game goes to</span>${[2, 3, 5, 0].map(n => `<button data-a="wins" data-n="${n}" class="${(s.wins || 0) === n ? 'on' : ''}" aria-pressed="${(s.wins || 0) === n}">${n ? n + ' wins' : 'No limit'}</button>`).join('')}</div>
  <label class="opt"><input type="checkbox" id="dplays" ${s.dealerPlays ? 'checked' : ''}><span><b>Dealer plays too</b><span class="dim">Turn off if the dealer only deals and gets no score.</span></span></label>
  <label class="opt"><input type="checkbox" id="brutal" ${s.brutal ? 'checked' : ''}><span><b>Brutal Mode</b><span class="dim">Scores can go below zero, and rivals can lose 15.</span></span></label>
  ${msg ? `<p class="err" role="alert">${esc(msg)}</p>` : ''}
  <div class="cta">${s.edit || cur() ? '<button data-a="board">Cancel</button>' : ''}<button class="go" data-a="start">${s.next ? 'Start round' : s.edit ? 'Save changes' : 'Start game'}</button></div></div>`;
}

/* ---- scoreboard ---- */
/* gold, silver and bronze for the top three with points on the board; level scores share a medal */
const MEDAL = ['', 'gold medal', 'silver medal', 'bronze medal'];
const medalOf = (v, all) => { const m = 1 + all.filter(x => x > v).length; return v > 0 && m < 4 && all.some(x => x !== v) ? m : 0 };
let naming = null, slide = 0;
/* ---- game titles ---- */
const TMAX = 40;
let hinting = false;
/* a few ready-made titles: the next one after the last title used, the holiday, the day, who's playing. Never one that's taken */
function ideas(at) {
  const used = new Set(), l = allSeries().map(q => series(q).title).filter(t => { const k = t.toLowerCase(); if (!t || used.has(k)) return false; used.add(k); return true });
  const next = t => { let m = t.match(/^(.*?)(\d{1,3})$/), a = m ? m[1] : /\d$/.test(t) ? t + ', game ' : t + ' ', n = m ? +m[2] : 1; do n++; while (used.has((a + n).toLowerCase())); return a + n }, free = t => used.has(t.toLowerCase()) ? next(t) : t;
  const d = new Date(at), h = d.getHours(), y = d.getFullYear(), md = (d.getMonth() + 1) * 100 + d.getDate();
  const day = {1224: `Noche Buena ${y}`, 1225: `Christmas ${y}`, 1231: `New Year’s Eve ${y}`, 101: `New Year ${y}`, 214: 'Valentine’s grudge', 1031: `Halloween ${y}`}[md];
  const out = [l.length ? next(l[0]) : '', day ? free(day) : '', free(h < 5 ? 'Way past bedtime' : `${d.toLocaleDateString('en', {weekday: 'long'})} ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'night'}`), free('Grudge match')];
  return [...new Set(out)].filter(t => t && t.length <= TMAX);
}
/* one title field, used for a new game, for editing one and for renaming on the scoreboard */
const fieldHTML = (id, v, hint, at, show, day) => `<div class="tf ${v ? 'has' : ''} ${count(v) ? 'near' : ''}"><input type="text" id="${id}" maxlength="${TMAX}" dir="auto" autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="done" aria-label="${hint}" placeholder="Title: ${esc(day)}" value="${esc(v)}"><span class="cnt" aria-hidden="true">${count(v)}</span><button type="button" data-a="wipe" aria-label="Clear title">✕</button></div><div class="ideas" role="group" aria-label="Title ideas" ${show && !v ? '' : 'hidden'}>${ideas(at).map(t => `<button type="button" data-a="idea">${esc(t)}</button>`).join('')}</div>`;
const count = v => v.length >= TMAX - 10 ? `${v.length}/${TMAX}` : '';
function patchTitle(i) {
  const f = i.parentElement, n = i.value.length; f.classList.toggle('has', n > 0); f.classList.toggle('near', !!count(i.value)); f.classList.toggle('full40', n >= TMAX); f.querySelector('.cnt').textContent = count(i.value); f.nextElementSibling.hidden = n > 0;
  if (n >= TMAX) $('say').textContent = `That’s the longest a title can be, ${TMAX} characters.`;
}
const PEN = '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M3 17l1-4.5L13.5 3 17 6.5 7.5 16z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>';
const TO = '<svg viewBox="0 0 8 14" width="7" height="12" aria-hidden="true"><path d="m1 1 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/* the header holds the page's title. For a game it is the game's own name, with the rules it is played to */
const isNaming = x => naming && naming.sid === sid(x.last);
function titleHTML(v) {
  if (v === 'stats' || v === 'games' || v === 'rules') return {stats: 'Stats', games: 'Games', rules: 'Rules'}[v];
  if (v === 'setup') { const s = ui.setup; return s.next ? `Round ${games()[s.next] ? legs(games()[s.next]).length + 1 : ''} players` : s.edit ? 'Edit game' : 'New game' }
  const g = cur(), x = series(legs(g)); if (isNaming(x)) return 'Rename game';
  return `<button id="ttl" data-a="name"><span><b dir="auto">${esc(x.name)}</b>${PEN}</span><small>Rounds to ${g.target}${g.brutal ? ', Brutal' : ''}${x.wins ? `, game to ${x.wins} wins` : ''}</small><span class="sr">Rename game</span></button>`;
}
/* under the title: the round switch, or the title field. The switch stays put, so its arrows are under the finger from one round to the next */
function bandHTML(v) {
  if (v === 'setup') { const s = ui.setup, l = s.edit && cur() ? legs(cur()) : null; return s.next ? '' : `<div>${fieldHTML('gtitle0', s.title || '', 'Game title (optional)', l ? l[0].at : Date.now(), hinting, l ? dayName(l[0]) : dayName())}</div>` }
  if (v !== 'board') return '';
  const g = cur(), l = legs(g), x = series(l), no = l.findIndex(q => q.id === g.id) + 1, whole = ui.part === 'game';
  return `${isNaming(x) ? `<div>${fieldHTML('gtitle', naming.v, 'Game title', l[0].at, true, dayName(l[0]))}</div><div class="acts"><button data-a="unname">Cancel</button><button class="go" data-a="named">Save title</button></div>` : ''}<div class="seg" role="group" aria-label="What to show">${whole || l.length < 2 ? `<button data-a="view" data-v="round" class="${whole ? '' : 'on'}" aria-pressed="${!whole}">Round ${no}</button>` : `<div class="pager on"><button data-a="step" data-d="-1" aria-label="Round ${no - 1}" ${no > 1 ? '' : 'disabled'}><svg viewBox="0 0 12 20" width="12" height="20" aria-hidden="true"><path d="M10 2 2 10l8 8"/></svg></button><span>Round ${no} <small>of ${l.length}</small></span><button data-a="step" data-d="1" aria-label="Round ${no + 1}" ${no < l.length ? '' : 'disabled'}><svg viewBox="0 0 12 20" width="12" height="20" aria-hidden="true"><path d="m2 2 8 8-8 8"/></svg></button></div>`}<button data-a="view" data-v="game" class="${whole ? 'on' : ''}" aria-pressed="${whole}">Whole game</button></div>`;
}
/* close the title field. What was typed is kept, unless nothing changed: then a friend's newer title is left alone */
function settle() {
  const n = naming; naming = null; if (!n) return; const g = games()[n.gid], t = clean(n.v); if (!g || t === clean(n.was)) return;
  const old = series(legs(g)).title; if (t === old) return; retitle(g, t);
  toast(t ? 'Title saved.' : 'Title removed. It goes by the date again.', () => { const q = games()[n.gid]; if (q) retitle(q, old); render() });
}
const eggs = n => n ? `<em class="egg" aria-hidden="true">${n}</em><span class="sr">, ${plural(n, 'round')} won</span>` : '';
/* the whole game: standings, every round, highlights */
/* the standings as a tower of geese: rounds won, then points. The higher you are the happier you look.
   Players who are level feel the same, and nobody is flattened unless they are last on their own */
let poked = null, landing = false;
const rankKey = p => p.won * 1e6 + p.pts;
const pt = v => `${neg(v)} ${Math.abs(v) === 1 ? 'point' : 'points'}`;
const listOf = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
function tower(x) {
  const ps = x.rank, ks = ps.map(rankKey), n = ps.length, level = ks.every(k => k === ks[0]), mid = n < 4 ? [3] : n === 4 ? [2, 4] : n === 5 ? [2, 3, 4] : null;
  const t = ps.map((p, i) => { const r = ks.filter(k => k > ks[i]).length, tied = ks.filter(k => k === ks[i]).length > 1;
    const mood = level ? 1 : !i ? 0 : !r ? 1 : r === n - 1 ? 5 : tied && ks[i] === ks[n - 1] ? 4 : mid ? mid[r - 1] : 1 + Math.round((r - 1) * 3 / (n - 3));
    return {p, i, r, tied, level, mood, joy: !level && !r, king: !r && !tied && n > 1 && ks[0] > 0, medal: medalOf(ks[i], ks)} });
  let y = 0; for (const o of [...t].reverse()) { o.y = y; y += Goose.pitch(o.mood) } // where each one's feet are, from the ground up
  return t;
}
const QUIP = ['Lovely view. Nobody move.', 'I can almost reach that crown.', 'Is it me, or is it getting heavy?', 'Somebody is standing on my dignity.', 'Tell my eggs I love them.', 'Flattened. Not finished.'];
const quip = o => o.level ? 'So far, so friendly.' : !o.r && o.tied ? 'Sharing the top is fine. For now.' : QUIP[o.mood];
function gapSay(q, t) {
  const nm = o => esc(o.p.name), mates = t.filter(o => o !== q && o.r === q.r); if (t.length < 2) return '';
  if (mates.length) return `Level with ${listOf(mates.map(nm))}`;
  const o = q.i ? t[q.i - 1] : t[1], [hi, lo] = q.i ? [o, q] : [q, o];
  return `${hi.p.won !== lo.p.won ? plural(hi.p.won - lo.p.won, 'round') : pt(hi.p.pts - lo.p.pts)} ${q.i ? 'behind' : 'ahead of'} ${nm(o)}`;
}
/* what a tapped goose has to say, above its head */
const bubbleHTML = (o, t) => o ? `<div class="say ${o.i % 2 ? 'l' : ''}" style="--y:${o.y + (o.i ? (o.mood === 5 ? 34 : Goose.middle(o.mood) + [0, 42, 34, 26, 18][o.mood]) : o.king ? 100 : 78)}"><div class="bub">${quip(o)}<small>${gapSay(o, t)}</small></div><i></i></div>` : '';
/* who was where last time this phone looked, so an overtaking can be shown */
function climbers(x, t) {
  const all = ls.get('seen', {}), k = sid(x.last), was = all[k], now = t.map(o => o.p.id); delete all[k]; all[k] = now; const ks = Object.keys(all); if (ks.length > 30) delete all[ks[0]]; ls.set('seen', all);
  if (!was || was.length !== now.length || !now.every(i => was.includes(i))) return null;
  const from = now.map(i => was.indexOf(i)); return from.some((f, i) => f !== i) ? from : null;
}
let prior = null;
function standHTML(x) {
  const t = tower(x), n = t.length, any = t.some(o => o.p.won), top = t[0].y + (t[0].mood ? 68 : 101); let drop = false;
  if (landing) { landing = false; prior = climbers(x, t); drop = !prior }
  return `<section class="stand"><h2 class="sr">Standings</h2><button class="shr icon" data-a="story" aria-label="See the standings picture full screen"><svg viewBox="0 0 20 20" width="19" height="19" aria-hidden="true"><path d="M12 2.5h5.5V8M17 3l-6 6M8 17.5H2.5V12M3 17l6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
  <div class="tower ${drop ? 'drop' : ''} ${t[0].king ? 'lit' : ''}" style="--n:${n};--top:${top};--c:${t[0].y + Goose.middle(t[0].mood) + 8}"><ol role="list">${t.map(({p, i, r, medal, mood, y}) => { const won = plural(p.won, 'round'), long = Math.max(...p.name.split(/\s+/).map(w => w.length)) > 9;
    return `<li style="--y:${y + Goose.middle(mood)};--d:${n - 1 - i}"><button data-a="perch" data-p="${esc(p.id)}" aria-pressed="${poked === p.id}"><span class="who">${medal ? `${Goose.medal(medal)}<span class="sr">${MEDAL[medal]}</span>` : `<i class="rk">${r + 1}</i>`}<span class="${long ? 'long' : ''}" style="--me:${COL[p.c]}"><b>${esc(p.name)}</b>${p.out ? '<small>sitting out</small>' : ''}</span></span><span class="val">${any ? `<span><b>${p.won}</b> ${p.won === 1 ? 'round' : 'rounds'}</span><small>${pt(p.pts)}</small>` : `<span><b>${neg(p.pts)}</b> ${Math.abs(p.pts) === 1 ? 'point' : 'points'}</span>`}</span></button></li>` }).join('')}</ol>
  <div class="geese" aria-hidden="true">${t.map(({p, i, king, joy, mood, y}) => `<span class="gs" data-a="perch" data-p="${esc(p.id)}" style="--y:${y};--z:${n - i};--d:${n - 1 - i}">${Goose.perch(mood, COL[p.c], i % 2 === 1, king, joy)}</span>`).join('')}<span id="bub">${bubbleHTML(poked && t.find(o => o.p.id === poked), t)}</span></div></div></section>`;
}
/* ---- the roast: a chat with Claude about one game. It runs on the usage of whoever taps the button, and is kept on their phone ---- */
let chat = null;
const WAIT = ['Reading every deal…', 'Counting the busts…', 'Consulting the geese…', 'Sharpening the beak…', 'Finding the worst decision…'];
const WHY = {rate_limited: 'Claude is busy, or you’ve reached your usage limit. Try again later.', session_expired: 'Sign in to Claude again, then try once more.', refused: 'Claude wouldn’t touch that one. Try again, or ask for something else.', not_granted: 'The roast needs your OK to use Claude. Reopen the app to be asked again.', sampling_disabled: 'Claude isn’t available for this account.'};
const stampOf = l => l.map(q => q.id + ':' + q.rounds.length + ':' + q.up).join('|') + (series(l).done ? '!' : '');
const prose = t => t.split(/\n{2,}|\n/).filter(q => q.trim()).map(q => `<p>${esc(q.trim()).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</p>`).join('');
function roastPartHTML(t) {
  const tw = tower(series(chat.l));
  return Roast.parts(t).map(p => { const o = tw.find(o => o.p.name.trim().toLowerCase() === p.who.trim().toLowerCase()), end = /^verdict$/i.test(p.who);
    return !p.who ? prose(p.text) : `<section class="burn ${end ? 'end' : ''}">${o ? `<span class="gg">${Goose.perch(o.i ? Math.max(3, o.mood) : o.mood, COL[o.p.c], false, false)}</span>` : ''}<div><h3>${end ? 'The verdict' : esc(o ? o.p.name : p.who)}</h3><p class="nick">${esc(p.title)}</p></div>${prose(p.text)}</section>` }).join('');
}
function roastDraw(live) {
  const b = $('rbody'), low = b.scrollHeight - b.scrollTop - b.clientHeight < 60, t = chat.turns;
  b.innerHTML = t.map(q => q.role === 'user' ? `<div class="mine">${esc(q.content)}</div>` : roastPartHTML(q.content)).join('') + (live ? roastPartHTML(live) : '') + (chat.ctl && !live ? `<p class="wait"><i></i><span>${WAIT[0]}</span></p>` : '') + (chat.note ? `<p class="note">${chat.note}</p>` : '');
  if (t.length > 1 && low) b.scrollTop = b.scrollHeight;
  $('rgo').textContent = chat.ctl ? 'Stop' : 'Send'; $('ragain').disabled = $('rcopy').disabled = !!chat.ctl || !t.some(q => q.role === 'assistant'); if (chat.note && !chat.ctl) $('ragain').disabled = false;
}
async function roastAsk() {
  const my = chat, ctl = my.ctl = new AbortController(); my.note = ''; roastDraw(); let n = 0;
  const tick = setInterval(() => { const w = chat === my && $('rbody').querySelector('.wait span'); if (w) w.textContent = WAIT[++n % WAIT.length] }, 2600);
  const show = t => { if (chat === my && $('roast').open) roastDraw(t) };
  try {
    const old = my.turns.slice(1), r = await ask([{role: 'user', content: my.brief}, ...(my.turns.length ? [my.turns[0], ...old.slice(-11)] : [])], {cache: false, signal: ctl.signal, onText: ({text}) => show(text)});
    my.turns.push({role: 'assistant', content: r.text}); if (r.truncated) my.note = 'Cut short. Ask Claude to go on.';
    snaps.set('roast:' + my.sid, {stamp: my.stamp, turns: my.turns});
  } catch (e) {
    const c = e && e.code; if (e && e.text && c !== 'refused') my.turns.push({role: 'assistant', content: e.text});
    if (c !== 'cancelled') my.note = WHY[c] || 'The connection dropped. Try again.';
    if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(c)) { ask = null; calm() }
  }
  clearInterval(tick); my.ctl = null; if (chat === my) { roastDraw(); $('say').textContent = my.note || 'The roast is ready.' }
}
function roastStart() { chat.turns = []; $('rbody').scrollTop = 0; roastAsk() }
/* the group photo for a game's picture. It stays on this phone (in the browser's own storage), and goes out only inside a picture someone shares */
const snaps = (() => {
  const mem = new Map(), open = () => new Promise((ok, no) => { const q = indexedDB.open('f7v', 1); q.onupgradeneeded = () => q.result.createObjectStore('snaps'); q.onsuccess = () => ok(q.result); q.onerror = q.onblocked = () => no(q.error) });
  const run = async (mode, f) => { const d = await open(); try { return await new Promise((ok, no) => { const t = d.transaction('snaps', mode), q = f(t.objectStore('snaps')); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error) }) } finally { d.close() } };
  return {
    async get(k) { if (mem.has(k)) return mem.get(k); try { const v = await run('readonly', s => s.get(k)); if (v) mem.set(k, v); return v || null } catch { return null } },
    async set(k, v) { mem.set(k, v); try { await run('readwrite', s => s.put(v, k)) } catch {} },
    async drop(k) { mem.delete(k); try { await run('readwrite', s => s.delete(k)) } catch {} }
  };
})();
const picOf = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src });
/* everything the story picture needs, worked out from the same tower as on screen */
let shot = null;
function storyOf(x) {
  const t = tower(x), css = getComputedStyle(document.documentElement), paint = c => css.getPropertyValue(`--s${c}`).trim(), tops = t.filter(o => !o.r), any = t.some(o => o.p.won), a = t[0].p;
  return {title: x.name, who: x.winner ? x.winner.name : x.done || tops.length > 1 ? '' : a.name, head: x.winner ? ' wins!' : x.done ? 'Dead level' : t[0].level ? 'All level' : tops.length > 1 ? 'Neck and neck' : ' is on top',
    sub: x.winner ? `${x.winner.won} of ${plural(x.played, 'round')}${x.onPoints ? ', most points' : ''}` : x.played ? `After ${plural(x.played, 'round')}` : 'Round 1 in progress',
    foot: x.title ? new Date(legs(x.last)[0].at).toLocaleDateString('en', {day: 'numeric', month: 'long', year: 'numeric'}) : '', // an untitled game already has its date as the title
    lead: paint(a.c), lit: t[0].king, bust: Goose.bust('smug', paint(a.c), false), nest: Goose.nest(7), medals: [1, 2, 3].reduce((o, m) => ({...o, [m]: Goose.medal(m).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace('width="20" height="24"', 'width="200" height="240"').replace(/<text.*?<\/text>/, '')}), {}),
    tall: t[0].y + (t[0].mood ? 68 : 101),
    geese: t.map(({p, i, r, king, joy, mood, y, medal}) => ({i, svg: Goose.perch(mood, paint(p.c), i % 2 === 1, king, joy), name: p.name, color: paint(p.c), rank: r + 1, medal, big: any ? '' + p.won : neg(p.pts), unit: any ? (p.won === 1 ? 'round' : 'rounds') : Math.abs(p.pts) === 1 ? 'point' : 'points', small: any ? pt(p.pts) : '', y, mid: y + Goose.middle(mood)}))};
}
const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
/* after an overtaking: everyone starts where they stood last time and hops to where they stand now */
function hopOver() {
  const f = prior; prior = null; const e = [...app.querySelectorAll('.gs')]; if (!f || !e.length || still()) return;
  const y = e.map(q => q.getBoundingClientRect().bottom);
  e.forEach((q, i) => { const d = y[f[i]] - y[i]; if (f[i] !== i) q.animate([{transform: `translateY(${d}px)`}, {transform: `translateY(${d}px)`, offset: .3}, {transform: `translate(${d > 0 ? 70 : -70}px,${d * .45 - 20}px) rotate(${d > 0 ? 14 : -14}deg)`, offset: .62}, {transform: 'translateY(-6px)', offset: .88}, {transform: 'none'}], {duration: 1150, easing: 'ease-in-out'}) });
  honk(.45);
}
function gameHTML(l, x, cta) {
  const {people, rec} = stats(l), ps = x.rank;
  return `<div class="col">${standHTML(x)}${cta}</div>
  <div class="col"><section><h2>Rounds</h2><div class="scroll"><table><thead><tr><th>Round</th>${ps.map(p => `<th class="own" style="--me:${COL[p.c]}">${esc(p.name)}</th>`).join('')}</tr></thead><tbody>${l.map((q, i) => { const s = status(q); return `<tr data-a="leg" data-id="${esc(q.id)}"><td><button class="to" id="leg-${i}" aria-label="Open round ${i + 1}">${i + 1}${TO}</button></td>${ps.map(p => `<td>${p.id in s.t ? s.over && s.top[0].id === p.id ? `<span class="gold">${neg(s.t[p.id])}</span>` : neg(s.t[p.id]) : '–'}</td>`).join('')}</tr>` }).join('')}</tbody></table></div><p class="dim">${l.some(q => status(q).over) ? 'Gold won the round. ' : ''}Open a round to correct or delete it.</p></section>
  ${people.length ? `<section><h2>Player stats</h2>${tableHTML(people, false)}</section><section><h2>Highlights</h2>${recHTML(rec)}</section>${grudgeHTML(people)}` : '<p class="dim">Player stats and highlights appear once a deal is saved.</p>'}
  <div class="row">${ask && people.length && ps.length > 1 ? '<button class="flame" data-a="roast"><svg viewBox="0 0 20 22" width="17" height="19" aria-hidden="true"><path d="M10 1.5c1 4 6 6 6 11.5a6 6.5 0 0 1-12 0c0-2.5 1.2-4 2.5-5.5.3 1.8 1 2.5 1.8 2.8C8 7 8.5 4 10 1.5z" fill="#ef6352" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>Roast the losers</button>' : ''}${people.length ? `<button data-a="copy">Copy results</button>${dl ? '<button data-a="csv">Download CSV</button>' : ''}` : ''}${x.done || status(x.last).over ? '' : '<button data-a="finish">Finish game</button>'}</div></div>`;
}
/* what it takes from here: one hand that would do it, how often that happens, and their own pace */
let aim = null;
function aimHTML(g, s, ch) {
  const p = g.players.find(p => p.id === aim); if (!p) return '';
  const n = F7.need(g, s.t, p.id), h = F7.handFor(n), sc = g.rounds.filter(r => r.e[p.id]).map(r => scores(g, r.e)[p.id]), pace = sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : 0, odds = h ? F7.push(n) : 0;
  const often = odds >= .95 ? 'nearly always' : odds >= .1 ? `about ${Math.round(odds * 10)} ${Math.round(odds * 10) === 1 ? 'time' : 'times'} in 10` : odds >= .02 ? `about 1 time in ${Math.round(1 / odds)}` : 'hardly ever';
  const rival = s.max >= g.target && s.t[p.id] < s.max || s.tied;
  return `<div class="panel aim" role="group" aria-label="What ${esc(p.name)} needs"><div><p><b>${esc(p.name)} needs ${n}</b>${rival ? ` to pass ${s.max}` : ` to reach ${g.target}`}</p><button data-a="paint" data-p="${p.id}">Colour</button><button data-a="aim" data-p="${p.id}" class="icon" aria-label="Close">✕</button></div>
  ${h ? `<div class="mini" aria-label="For example ${h.join(', ')}${h.length === 7 ? ', plus 15 for the Flip 7' : ''}">${h.map(c => `<span class="c${c}">${c}</span>`).join('')}${h.length === 7 ? '<em>+15</em>' : ''}<em>= ${n}</em></div><p>${h.length === 7 ? 'Only a Flip 7 gets there in one deal' : h.length === 1 ? 'One card can do it' : `It takes at least ${h.length} cards in one deal`}. Going for it works ${often}.</p>` : `<p>${n <= 91 ? 'One deal could only do it with a Flip 7 that includes both 13s.' : `Too much for one deal. It takes at least ${Math.ceil(n / 91)}.`}</p>`}
  ${pace >= 1 ? `<p>Scoring ${Math.round(pace)} a deal so far, they’d need about ${plural(Math.ceil(n / pace), 'more deal')}.</p>` : ''}${ch && p.id in ch ? `<p class="dim">“${pct(ch[p.id])} win” is an estimate from 1,500 simulated finishes of this round.</p>` : ''}</div>`;
}
/* long rounds show their latest deals first, and the rest on request */
const RECENT = 12;
function dealsHTML(g) {
  const n = g.rounds.length, cut = n > RECENT + 1 && !allDeals, any = g.rounds.some(r => Object.values(r.e).some(isF7));
  return `<section><h2>Deals</h2><p class="dim">Tap a deal to correct it. D dealt${any ? ', gold is a Flip 7' : ''}.</p><div class="scroll"><table><thead><tr><th>Deal</th>${g.players.map(p => `<th class="own" style="--me:${tint(g, p.id)}">${esc(p.name)}</th>`).join('')}</tr></thead><tbody>${g.rounds.map((r, i) => { const c = scores(g, r.e); return `<tr data-a="fix" data-i="${i}"><td><button class="to" id="fix-${i}" aria-label="Correct deal ${i + 1}">${i + 1}${PEN}</button></td>${g.players.map(p => { const e = r.e[p.id], v = neg(c[p.id]); return `<td>${!e ? (c[p.id] ? v : '–') : e.bust && !c[p.id] ? 'Bust' : isF7(e) ? `<span class="gold">${v}</span>` : v}${r.dealer === p.id ? ' <abbr title="Dealer">D</abbr>' : ''}</td>` }).join('')}</tr>` }).reverse().slice(0, cut ? RECENT : n).join('')}</tbody></table></div>${n > RECENT + 1 ? `<div class="row"><button id="alld" data-a="alldeals" aria-expanded="${!cut}">${cut ? `Show all ${n} deals` : 'Show fewer'}</button></div>` : ''}</section>`;
}
function boardHTML(g) {
  const s = status(g), n = g.rounds.length, last = n ? scores(g, g.rounds[n - 1].e) : null, order = [...g.players].sort((a, b) => s.t[b.id] - s.t[a.id]), ch = n && !s.over ? F7.chances(g) : null;
  const l = legs(g), x = series(l), no = l.findIndex(q => q.id === g.id) + 1, newest = g.id === x.last.id, won = Object.fromEntries(x.rank.map(p => [p.id, p.won])), idle = x.done && !s.over && newest;
  const nm = id => g.players.find(p => p.id === id), dealer = nm(F7.dealer(g)), first = nm(F7.firstPlayer(g)), d = round(), going = d && Object.values(ents(d)).some(touched), was = from && from.id === g.id ? from.t : s.t;
  const at = t => Math.max(0, Math.min(1, t / g.target)), recent = p => { const e = g.rounds[n - 1].e[p.id], v = last[p.id]; return !e && !v ? (g.rounds[n - 1].dealer === p.id ? 'Dealt' : 'Not in') : e && e.bust && !v ? 'Bust' : plus(v) };
  const enter = `<button data-a="score" data-live="1">Card by card</button><button class="go" data-a="score" data-live="0">${going ? `Continue deal ${n + 1}` : 'Enter final hands'}</button>`;
  const cta = `<div class="cta">${!newest && !s.over ? enter : !newest ? `<button class="go" data-a="leg" data-id="${esc(x.last.id)}">Go to round ${l.length}</button>` : x.done ? '<button data-a="more">Keep playing</button><button class="go" data-a="rematch">New game</button>' : s.over ? `<button data-a="finish" aria-label="Finish game">Finish</button><button data-a="swap">Change players</button><button class="go" data-a="nextleg">Start round ${no + 1}</button>`
    : going ? `<button class="go" data-a="score">Continue deal ${n + 1}</button>` : enter}</div>`;
  if (ui.part === 'game') {
    const crown = x.winner ? `<div class="win">${Goose.bust('smug', COL[x.winner.c], true)}<div><h2>${esc(x.winner.name)} wins the game!</h2><p class="tally"><b>${x.winner.won}</b> <span>of ${plural(x.played, 'round')}${x.onPoints ? ', most points' : ''}</span></p></div></div>` : x.done ? `<div class="strip"><h2>Game finished</h2><p>${x.played ? 'It ended level' : esc(ahead(x)) || 'Nothing scored'}</p></div>` : '';
    return `${crown ? `<div class="full">${crown}</div>` : ''}${gameHTML(l, x, cta)}`;
  }
  /* a round's page crowns the round's winner; the game's winner gets a line there and the banner under Whole game */
  const took = x.winner && newest ? `${esc(x.winner.name)} wins the game${x.onPoints ? ' on total points.' : '!'}` : x.done && newest ? `Game finished${x.played ? ', level' : ''}.` : '';
  const row = p => { const t = s.t[p.id], top = n && t === s.max, win = s.over && t === s.max, need = s.over ? s.max - t : F7.need(g, s.t, p.id), sub = p.out ? 'Sitting out' : last ? recent(p) + (ch ? `, ${pct(ch[p.id])} win` : '') : '', on = aim === p.id, tail = win ? 'Winner' : s.over ? `${need} behind` : `${need} to go`;
    return `<li class="r ${top ? 'top' : ''}"><button id="row-${p.id}" data-a="${s.over ? 'paint' : 'aim'}" data-p="${p.id}" style="--me:${tint(g, p.id)}" aria-expanded="${s.over ? painting === p.id : on}"><span class="nm"><b>${esc(p.name)}${eggs(won[p.id])}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="lane" style="--to:${at(t)};--from:${at(was[p.id] ?? t)}"><u></u><i>${Goose.run(tint(g, p.id), top)}</i></span><span class="sc"><span class="n">${neg(t)}</span><small>${tail}</small></span><span class="sr">. ${s.over ? 'Change colour' : 'See what it takes'}</span></button></li>${on && !s.over ? `<li class="more">${aimHTML(g, s, ch)}</li>` : ''}${painting === p.id ? `<li class="more">${hueHTML(g.players.map((p, i) => ({...p, c: hueOf(g.players, i)})), painting)}</li>` : ''}` };
  return `<div class="col">${s.over ? `<div class="win">${Goose.bust('smug', tint(g, s.top[0].id), true)}<div><h2>${esc(s.top[0].name)} wins round ${no}!</h2><p class="tally"><b>${s.max}</b> <span>in ${plural(n, 'deal')}</span></p>${took ? `<p>${took}</p>` : ''}</div></div>`
    : idle ? `<div class="strip"><h2>Round ${no} wasn’t finished</h2><p>${took}</p></div>` : `<h2 class="sr">Round ${no}, deal ${n + 1}</h2>`}
  <ol class="race ${slide ? (slide > 0 ? 'fwd' : 'rev') : ''}">${order.map(row).join('')}</ol>
  ${!newest && !s.over ? `<p class="note"><b>Round ${no} has no winner now.</b> Log another deal to settle it, or correct a deal below.</p>` : ''}
  ${s.over || idle ? '' : `<div class="deal"><p>${s.tied ? `<b>Tied at ${s.max}.</b> Play another deal to settle it. ` : ''}Deal ${n + 1}: <b>${esc(dealer.name)}</b> deals${g.dealerPlays ? '' : ' and sits out'}, <b>${esc(first.name)}</b> goes first.</p>${`<button data-a="picker" aria-expanded="${picking}" aria-label="${picking ? 'Close dealer list' : 'Change dealer'}">${picking ? 'Close' : 'Change'}</button>`}${picking ? `<div class="chips" role="group" aria-label="Who deals?">${seats(g).map(p => `<button data-a="deals" data-p="${p.id}" class="${p === dealer ? 'on' : ''}" aria-pressed="${p === dealer}"><span>${esc(p.name)}</span></button>`).join('')}</div>` : ''}</div>`}
  ${n || l.length > 1 || going ? '' : '<p class="note">Play the deal, then enter everyone’s final hands. Card by card also tracks turns and bust odds as you play.</p>'}${cta}</div>
  <div class="col">${going && !s.over ? `<section><h2>On the table</h2>${handsHTML(g, d, d.live && !d.over ? F7.who(d) : null)}</section>` : ''}
  ${n ? `<section><h2>Score after each deal</h2><p id="story" aria-live="polite"></p><div class="rib"><svg id="chart" role="img" style="height:${chartH(g)}px"></svg><div id="ends"></div></div><p class="dim" id="key"></p></section>
  ${dealsHTML(g)}
  <section><h2>Highlights</h2>${recHTML(Object.fromEntries(Object.entries(stats([g]).rec).filter(([k]) => ['Biggest deal', 'Most busts', 'Most Flip 7s', 'Biggest comeback', 'Biggest margin'].includes(k))))}</section>` : ''}
  <div class="row"><button data-a="editg">Edit game</button>${n && newest && !s.over && !x.done ? '<button data-a="finish">Finish game</button>' : ''}<button data-a="new">New game</button></div>${dropHTML(g, l, no)}</div>`;
}
/* deleting one round asks first, where the button was. Keep takes the far side, so a double tap can't delete */
function dropHTML(g, l, no) {
  if (arm !== 'leg:' + g.id) return `<div class="row"><button class="del" data-a="dropleg">Delete round ${no}</button></div>`;
  const s = status(g), what = [s.over ? `${esc(s.top[0].name)}’s win` : '', g.rounds.length ? plural(g.rounds.length, 'deal') : ''].filter(Boolean).join(' and ');
  const then = l.length < 2 ? ' It’s the only round, so the whole game goes too.' : no < l.length ? ' Later rounds move up a number.' : '';
  return `<div class="game sure" role="group" aria-label="Delete round ${no}?"><p><b>Delete round ${no}?</b> ${what ? `This removes ${what} for everyone.` : 'Nothing is saved in it yet.'}${then}</p><button class="del" data-a="dropleg">Delete</button><button data-a="keepleg">Keep</button></div>`;
}
const ro = new ResizeObserver(() => { const v = $('chart'); if (v && v.clientWidth !== chartW) requestAnimationFrame(chart) });
/* order after each deal, leader first. A tie keeps whoever was in front, so level scores never look like an overtake. */
function standings(g) {
  let prev = g.players.map(p => p.id);
  return history(g).slice(1).map(t => { const was = new Map(prev.map((id, i) => [id, i])); prev = [...prev].sort((a, b) => t[b] - t[a] || was.get(a) - was.get(b)); return {t, rank: prev} });
}
let follow = null, chartW = 0;
/* the chart in words: who leads, by how much, how far to go, and when it last changed hands */
function story(g) {
  const cols = standings(g), n = cols.length, {t, rank} = cols[n - 1], nm = id => g.players.find(p => p.id === id).name, max = t[rank[0]], tied = rank.filter(id => t[id] === max), left = g.target - max, over = status(g).over;
  if (follow && follow in t) { const led = cols.filter(c => c.rank[0] === follow).length, d = max - t[follow]; return `${nm(follow)} is on ${neg(t[follow])}${d ? `, ${d} behind` : ''}. ${led ? `In front after ${led} of ${plural(n, 'deal')}.` : 'Not in front yet.'}` }
  let swaps = 0, last = 0; cols.forEach((c, i) => { if (i && c.rank[0] !== cols[i - 1].rank[0]) { swaps++; last = i + 1 } });
  const now = tied.length === rank.length && rank.length > 2 ? `Everyone is level on ${neg(max)}` : tied.length > 1 ? `${listOf(tied.map(nm))} are tied on ${neg(max)}` : over ? `${nm(rank[0])} won by ${max - t[rank[1]]}` : `${nm(rank[0])} leads by ${max - t[rank[1]]}`;
  return `${now}${!over && left > 0 ? ` with ${left} to go` : ''}.${n < 2 ? '' : swaps ? ` The lead changed ${swaps === 1 ? 'once, at' : swaps === 2 ? 'twice, last at' : `${swaps} times, last at`} deal ${last}.` : tied.length > 1 ? '' : ` In front since deal 1.`}`;
}
const spoken = g => { const low = standings(g).flatMap(({t}, i) => g.players.filter(p => t[p.id] < 0).map(p => `${p.name} ${neg(t[p.id])} after deal ${i + 1}`)); return `Ribbon chart of totals after each deal. ${story(g)}${low.length ? ` Below zero: ${low.slice(0, 12).join('; ')}.` : ''}` };
const chartH = g => Math.max(214, g.players.length * 16 + 50);
const ink2d = document.createElement('canvas').getContext('2d');
const wide = (s, px) => { ink2d.font = `700 ${px}px Roboto, Arial, sans-serif`; return ink2d.measureText(s).width };
function chart() {
  const v = $('chart'), g = cur(); if (!v || !g || !g.rounds.length) return;
  const W = chartW = v.clientWidth; if (!W) return;
  const cols = standings(g), n = cols.length, k = g.players.length, H = chartH(g), gap = 2, last = cols[n - 1], pick = follow && follow in last.t ? follow : null;
  const cut = s => s.length > 10 ? s.slice(0, 9) + '…' : s, tag = p => `${cut(p.name)} ${neg(last.t[p.id])}`, R = Math.min(W * .34, Math.max(...g.players.map(p => wide(tag(p), 14))) + 12);
  const sum = (t, f) => Object.values(t).filter(f).reduce((a, x) => a + Math.abs(x), 0), up = Math.max(0, ...cols.map(c => sum(c.t, x => x > 0))), down = Math.max(0, ...cols.map(c => sum(c.t, x => x < 0)));
  const head = 19, foot = 20 + (down ? 15 : 0), unit = (H - head - foot - (k + 1) * gap - 4) / Math.max(1, up + down), size = x => Math.max(2, Math.abs(x) * unit);
  const seg = cols.map(({t, rank}) => {
    const o = {}; let y = -1;
    for (const id of rank.filter(id => t[id] >= 0).reverse()) { const h = size(t[id]); o[id] = [y - h, y]; y -= h + gap }
    y = 1 + gap; for (const id of rank.filter(id => t[id] < 0)) { const h = size(t[id]); o[id] = [y, y + h]; y += h + gap }
    return o;
  });
  const zero = head - Math.min(0, ...seg.flatMap(o => Object.values(o).map(a => a[0]))), f1 = x => +x.toFixed(1), Y = y => f1(y + zero);
  const room = W - R - 4, span = room / n, cw = n === 1 ? Math.min(90, span) : Math.max(6, Math.min(40, span * .42)), X = i => n === 1 ? 1 : f1(1 + i * (room - cw - 1) / (n - 1)), mid = i => X(i) + cw / 2, pitch = n > 1 ? X(1) - X(0) : W, xe = X(n - 1) + cw;
  const by = new Map(g.players.map(p => [p.id, p])), order = [...last.rank].reverse().sort((a, b) => (a === pick) - (b === pick)), fade = id => pick && id !== pick ? ' class="off"' : '';
  const ribbons = order.map(id => `<g data-a="follow" data-p="${id}"${fade(id)}>` + seg.slice(1).map((o, i) => { const [a, b] = seg[i][id].map(Y), [c, d] = o[id].map(Y), x0 = X(i) + cw, x1 = X(i + 1), m = f1((x0 + x1) / 2); return `<path style="fill:${tint(g, id)};stroke:none" fill-opacity=".5" d="M${x0} ${a}C${m} ${a} ${m} ${c} ${x1} ${c}V${d}C${m} ${d} ${m} ${b} ${x0} ${b}Z"/><path style="stroke:var(--p${hue(g, id)})" class="edge" d="M${x0} ${a}C${m} ${a} ${m} ${c} ${x1} ${c}M${x0} ${b}C${m} ${b} ${m} ${d} ${x1} ${d}"/>` }).join('')
    + seg.map((o, i) => { const [a, b] = o[id].map(Y), z = cols[i].t[id] === 0; return z ? `<rect class="nil" x="${X(i)}" y="${a}" width="${f1(cw)}" height="2" style="fill:${tint(g, id)}"/>` : `<rect class="bar" x="${X(i)}" y="${a}" width="${f1(cw)}" height="${f1(b - a)}" rx="${f1(Math.min(3, (b - a) / 2))}" style="fill:${tint(g, id)}"/>` }).join('') + '</g>').join('');
  /* a number over every column (the leader's total) and under it (the lowest negative), thinned from the latest back; or one player's own totals */
  const val = i => pick ? cols[i].t[pick] : cols[i].t[cols[i].rank[0]], low = i => { const x = cols[i].t[cols[i].rank[k - 1]]; return x < 0 ? x : null };
  const thin = need => Math.max(1, Math.ceil(need / pitch)), shown = (i, s) => (n - 1 - i) % s === 0, num = (x, y, t, id) => { const h = wide(t, 13) / 2; return `<text style="fill:var(--p${hue(g, id)})" x="${f1(Math.max(h + 1, x))}" y="${f1(y)}" text-anchor="middle">${t}</text>` };
  const s1 = thin(Math.max(...cols.map((_, i) => wide(neg(val(i)), 13))) + 3), lows = cols.map((_, i) => low(i)), s2 = thin(Math.max(0, ...lows.map(x => x == null ? 0 : wide(neg(x), 13))) + 3);
  const nums = cols.map((_, i) => { if (pick) { if (!shown(i, s1)) return ''; const [a, b] = seg[i][pick], t = val(i); return num(mid(i), t < 0 ? Y(b) + 13 : Y(a) - 4, neg(t), pick) }
    const o = seg[i], t = val(i); return (shown(i, s1) && t >= 0 ? num(mid(i), Y(Math.min(...Object.values(o).map(a => a[0]))) - 4, neg(t), cols[i].rank[0]) : '') + (lows[i] != null && (shown(i, s2) || lows[i] === Math.min(...lows.filter(x => x != null)) && !lows.some((x, j) => j !== i && x != null && shown(j, s2) && Math.abs(j - i) < s2)) ? num(mid(i), Y(Math.max(...Object.values(o).map(a => a[1]))) + 13, neg(lows[i]), cols[i].rank[k - 1]) : '') }).join('');
  const s3 = thin(18), ends = last.rank.map(id => ({id, y: (seg[n - 1][id][0] + seg[n - 1][id][1]) / 2 + zero})), line = Math.min(17, (H - 20) / k);
  ends.forEach((e, i) => { e.y = Math.max(e.y, i ? ends[i - 1].y + line : 9) }); for (let i = k - 1, m = H - 26; i >= 0; i--, m -= line) ends[i].y = Math.min(ends[i].y, m);
  v.setAttribute('viewBox', `0 0 ${W} ${H}`);
  v.innerHTML = ribbons + (down ? `<line x1="0" x2="${f1(xe)}" y1="${Y(0.5)}" y2="${Y(0.5)}" style="stroke:var(--ink)" stroke-width="2"/>` : '') + nums
    + cols.map((_, i) => shown(i, s3) ? `<text class="ax" x="${f1(mid(i))}" y="${H - 4}" text-anchor="middle">${i + 1}</text>` : '').join('');
  /* names are real buttons, each as tall as the space around it allows */
  const box = $('ends'), had = box.contains(document.activeElement) && document.activeElement.dataset.p;
  box.innerHTML = ends.map((e, i) => { const a = i ? (ends[i - 1].y + e.y) / 2 : Math.max(0, e.y - 20), b = i < k - 1 ? (e.y + ends[i + 1].y) / 2 : e.y + 20, h = Math.min(e.y - a, b - e.y, 20), p = by.get(e.id); return `<button data-a="follow" data-p="${e.id}" class="${pick && pick !== e.id ? 'off' : ''}" aria-pressed="${pick === e.id}" style="left:${f1(xe + 3)}px;top:${f1(e.y - h)}px;height:${f1(h * 2)}px;color:var(--p${hue(g, e.id)})">${esc(tag(p))}</button>` }).join('');
  if (had) { const b = box.querySelector(`[data-p="${had}"]`); if (b) b.focus({preventScroll: true}) }
  $('story').textContent = story(g); $('key').textContent = `Numbers show ${pick ? `${by.get(pick).name}’s` : 'the leader’s'} total${down && !pick ? ', and the lowest below zero' : ''}.${ls.get('tapped', false) ? '' : ' Tap a name or ribbon to follow one player.'}`; v.setAttribute('aria-label', spoken(g));
}

/* ---- card by card ---- */
const TITLE = {f4: 'Flip Four: who takes the next four cards?', j1: 'Just One More: who takes one card, then stays?', steal: 'Steal: which card do they take?', swap: 'Swap: which two cards change places?', disc: 'Discard: which card goes?'};
function askHTML(g, d) {
  const a = d.ask, by = g.players.find(p => p.id === a.by), ts = F7.targets(g, d), pick = ['steal', 'swap', 'disc'].includes(a.k);
  const from = ts.filter(p => (a.k !== 'steal' || p.id !== a.by) && cards(d.e[p.id]).length);
  return `<div class="ask"><h2 id="turn" tabindex="-1">${a.k in TITLE ? TITLE[a.k] : `${label(a.k)}: who gets it?`}</h2><p>${esc(by.name)} chooses${a.k === 'swap' ? ' one card from each of two players' : ''}.</p>
  ${pick ? (from.length ? from.map(p => `<div class="from"><p class="lab">${esc(p.name)}</p><div class="mini">${mini(d.e[p.id], true, p.id)}</div></div>`).join('') : '<p>There’s no card to pick.</p>') 
    : `<div class="chips">${ts.map(p => `<button data-a="choose" data-p="${p.id}"><span>${esc(p.name)}${p.id === a.by ? ' (themselves)' : d.e[p.id].stay ? ' (stayed)' : ''}</span></button>`).join('')}</div>`}</div>`;
}
const atkHTML = (g, p, e) => `<div class="slide"><p class="lab">${esc(p.name)}’s Flip 7 reward</p><div class="chips"><button data-a="atk" data-w="${p.id}" data-p="" class="${e.atk ? '' : 'on'}" aria-pressed="${!e.atk}">Take +15</button>${g.players.filter(q => q.id !== p.id).map(q => `<button data-a="atk" data-w="${p.id}" data-p="${q.id}" class="${e.atk === q.id ? 'on' : ''}" aria-pressed="${e.atk === q.id}"><span>−15 to ${esc(q.name)}</span></button>`).join('')}</div></div>`;
/* seven places for number cards: an egg waits in each until its card lands. Minus cards, ÷2 and the bonus read as a sum below */
let fresh = false;
function trayHTML(g, e, sit) {
  if (sit) return '';
  if (e.man != null) return '<p class="typed">No cards needed with a typed total</p>';
  const n = Math.min(7, e.nums.length), c = cards(e).slice(0, n), face = x => x === 'L' ? '13' : x === 'U' ? '7' : label(x), k = x => x === 'L' ? 'c13 lucky' : x === 'U' ? 'k-U' : 'c' + x.slice(1);
  const parts = [...(e.half ? ['÷ 2'] : []), ...e.mods.map(m => '− ' + m), ...(isF7(e) && !(g.brutal && e.atk) ? ['+ 15'] : [])], sum = e.nums.reduce((x, y) => x + y, 0), wiped = e.nums.includes(0) && !isF7(e);
  const calc = !parts.length || e.bust && !g.brutal ? '' : [...(e.bust || wiped ? [] : [sum]), ...(e.bust ? e.mods.map(m => '− ' + m) : parts)].join(' ');
  return `<div class="slots" role="img" aria-label="${n ? `Cards: ${c.map(label).join(', ')}. ` : ''}${n} of 7 for a Flip 7">${[0, 1, 2, 3, 4, 5, 6].map(i => i < n ? `<span class="${k(c[i])} ${fresh && i === n - 1 ? 'new' : ''}">${face(c[i])}</span>` : '<i></i>').join('')}</div><p class="calc">${calc}</p>`;
}
/* everyone at the table in seat order, for card by card: each hand in one small tile */
function tableTiles(g, d, id) {
  const s = scores(g, ents(d)), dl = dealerId(g, d), ps = g.players.filter(p => !p.out || touched(d.e[p.id]));
  return `<div class="tot table" role="list" aria-label="Everyone’s hand" style="--n:${ps.length === 4 ? 2 : Math.min(3, ps.length)}">${ps.map(p => { const e = ents(d)[p.id] || blank(), c = cards(e).map(x => x === 'L' ? '13' : x === 'U' ? '7' : label(x)).join(' '), bust = e.bust && !s[p.id];
    return `<div role="listitem" class="t ${p.id === id ? 'on' : ''} ${e.bust ? 'gone' : ''}" ${p.id === id ? 'aria-current="true"' : ''}><span class="who">${dot(tint(g, p.id))}${esc(p.name)}</span>${p.id === dl ? '<em title="Dealer" aria-label="Dealer">D</em>' : '<span></span>'}<b>${bust ? '' : neg(s[p.id])}</b><small>${p.id === d.sit ? 'Dealing' : e.bust ? 'Bust' : e.man != null ? 'Total typed in' : `${e.stay ? '<span class="ok">Stayed</span> ' : ''}${c || 'No cards'}`}</small></div>` }).join('')}</div>`;
}
let extra = false;
/* the hand being entered. live: card-by-card play, where the cards themselves are shown too */
function headHTML(g, d, p, e, score, line, live) {
  const mood = p.id === d.sit ? 'smug' : e.bust ? 'dizzy' : isF7(e) ? 'shout' : e.stay ? 'smug' : 'glare';
  return `<div class="head ${e.bust ? 'cooked' : isF7(e) ? 'seven' : ''}" style="--me:${tint(g, p.id)}">${Goose.bust(mood, tint(g, p.id))}<div><h2 id="${live ? 'turn' : 'who'}" tabindex="-1">${esc(p.name)}</h2><p>${line}</p></div>${e.bust && !score ? '<span class="burst" aria-hidden="true">Bust!</span>' : ''}<span class="n" id="sc" ${live ? '' : 'aria-live="polite"'}>${neg(score)}</span><div id="nest">${trayHTML(g, e, p.id === d.sit)}</div></div>`;
}
const SHORT = {j1: 'One More', f4: 'Flip Four', steal: 'Steal', swap: 'Swap', disc: 'Discard'};
function dockHTML(d, main) {
  const h = d.hist && d.hist.length ? d.hist[d.hist.length - 1].t : '';
  return `<div class="dock"><button data-a="board">Scores</button><button data-a="undo" ${h ? '' : 'disabled'}>Undo${h ? `<small>${esc(h)}</small>` : ''}</button>${main}</div>`;
}
function liveHTML(g) {
  const d = D(), id = F7.who(d), p = g.players.find(x => x.id === id), e = d.e[id], s = scores(g, ents(d)), t = history(g).pop(), k = F7.deck(g, d), f7 = g.players.find(x => isF7(ents(d)[x.id])), deal = !d.force && F7.dealing(g, d);
  const small = c => odds ? ` <small>${c} left</small>` : '', news = d.last ? `<p class="lab note">${esc(d.last)}</p>` : '';
  const more = `<div class="row tools"><button data-a="mode" data-m="0">Fix hands or turn</button>${oddsBtn()}<button data-a="tab" data-v="rules">Rules</button></div>`;
  if (d.over) return `<div class="col"><div class="win">${Goose.bust(f7 ? 'shout' : 'smug', f7 ? tint(g, f7.id) : COL[2])}<div><h2 id="turn" tabindex="-1">${f7 ? `${esc(f7.name)} has a Flip 7!` : 'Deal over'}</h2><p>${f7 ? 'Seven number cards ends the deal for everyone.' : 'Everyone has stayed or gone bust.'}</p></div></div>${news}${g.brutal && f7 ? atkHTML(g, f7, d.e[f7.id]) : ''}</div><div class="col">${handsHTML(g, d)}${more}</div>${dockHTML(d, `<button class="go" data-a="saver">Save deal ${d.no}</button>`)}`;
  if (d.ask) {
    const pick = ['steal', 'swap', 'disc'].includes(d.ask.k), ok = d.ask.k === 'swap' ? sel.length === 2 : sel.length === 1;
    return `<div class="col">${news}${askHTML(g, d)}</div>${pick ? '' : `<div class="col">${handsHTML(g, d, id)}</div>`}${dockHTML(d, pick ? (ok ? '<button class="go" data-a="move">Confirm</button>' : '<button data-a="skip">Skip, no effect</button>') : '<span class="dim">Pick a player above</span>')}`;
  }
  const sb0 = d.force ? `${d.force.stay ? 'Just One More' : 'Flip Four'}: ${plural(d.force.n, 'card')} to go` : deal ? 'Opening card' : '', sb = sb0 ? sb0 + '. ' : '';
  return `<div class="col">${tableTiles(g, d, id)}${headHTML(g, d, p, e, s[id], sb ? `${sb}Total ${neg(t[id] + s[id])}` : `Total ${neg(t[id] + s[id])}, ${toGo(g, t[id] + s[id])}`, true)}
  ${odds ? oddsHTML(g, d, id, !!d.force) : ''}
  ${lowHTML(g, d)}${d.later.length ? `<p class="dim">Waiting until these flips are done: ${d.later.map(x => ACTS[x.k] || label(x.k)).join(', ')}.</p>` : ''}</div>
  <div class="col ${extra ? 'extra' : ''}"><div class="live keys" role="group" aria-label="Card ${esc(p.name)} flipped"><div class="say1"><p class="lab">${d.last ? `${esc(d.last)} Next: ${esc(p.name)}` : `Tap the card ${esc(p.name)} flips`}</p><button data-a="extra" aria-expanded="${extra}">${extra ? 'Back to cards' : 'More'}</button></div><div class="cards">${[...Array(14).keys()].map(n => { const h = e.nums.includes(n); return `<button data-a="draw" data-c="n${n}" class="c${n} ${h ? 'on' : ''}" aria-label="${n}${odds ? ` ${n === 7 ? k.n[7] - k.U : n === 13 ? k.n[13] - k.L : k.n[n]} left` : ''}${h && !(n === 13 && e.lucky && e.nums.filter(x => x === 13).length < 2) ? ', bust' : ''}">${n}${small(n === 7 ? k.n[7] - k.U : n === 13 ? k.n[13] - k.L : k.n[n])}</button>` }).join('')}</div>
  <div class="cards sp"><button data-a="draw" data-c="U" class="k-U">Unlucky 7</button><button data-a="draw" data-c="L" class="k-L">Lucky 13</button></div>
  <div class="cards mods">${['h', ...MODS.map(m => 'm' + m)].map(c => `<button data-a="draw" data-c="${c}">${label(c)}</button>`).join('')}</div>
  <div class="cards five">${Object.entries(SHORT).map(([c, x]) => `<button data-a="draw" data-c="${c}" class="k-${c}" >${x}</button>`).join('')}</div></div>
  <div class="aside">${more}<section class="all"><h2>All hands</h2>${handsHTML(g, d, id)}</section>${deckHTML(g, d)}</div></div>
  ${dockHTML(d, d.force || deal || e.nums.includes(0) ? `<span class="dim">${d.force ? 'Forced flip' : deal ? 'Everyone gets one card first' : 'The Zero can’t stay'}</span>` : `<button class="go" data-a="stay">Stay on ${neg(s[id])}</button>`)}`;
}

/* ---- entering or correcting whole hands ---- */
const missing = (g, d) => g.players.filter(p => (d.rid || !p.out) && p.id !== d.sit && !touched(d.e[p.id]) && !(d.skip || []).includes(p.id));
function warns(g, d) {
  const w = [], es = g.players.map(p => ents(d)[p.id]).filter(Boolean), on = f => es.filter(e => e.man == null && f(e)).length;
  if (g.players.length <= 18) {
    for (const m of MODS) if (on(e => e.mods.includes(m)) > 1) w.push(`−${m}`);
    if (on(e => e.half) > 1) w.push('÷2');
    if (on(e => e.nums.includes(0)) > 1) w.push('Zero');
    if (on(e => e.lucky) > 1) w.push('Lucky 13');
    if (on(e => e.unl) > 1) w.push('Unlucky 7');
  }
  const o = w.length ? [`There is only one ${w.join(' and one ')} in the deck, but more than one player has it.`] : [];
  if (on(isF7) > 1) o.push('Two players have a Flip 7, but the first one ends the round.');
  return o.join(' ');
}
const dealerId = (g, d) => d.rid ? d.dealer : F7.dealer(g);
/* totals without the round being entered, so each player shows as "124 + 20 = 144" */
const before = (g, d) => history({...g, rounds: g.rounds.filter(r => r.id !== d.rid)}).pop();
const chipsHTML = (g, d, s) => { const t = before(g, d), dl = dealerId(g, d); return g.players.filter(p => d.rid || !p.out).map(p => {
  const e = ents(d)[p.id], v = s[p.id], was = t[p.id], done = touched(e) || v;
  return `<button data-a="pick" data-p="${p.id}" id="ch-${p.id}" class="${p.id === d.p ? 'on' : ''}" aria-pressed="${p.id === d.p}"><span class="who">${dot(tint(g, p.id))}${esc(p.name)}</span>${p.id === dl ? '<em title="Dealer" aria-label="Dealer">D</em>' : ''}<small>${p.id === d.sit && !v ? `Total <b>${neg(was)}</b>` : !done ? `Total <b>${neg(was)}</b>` : e && e.bust && !v ? `Bust, total <b>${neg(was)}</b>` : `${neg(was)} ${v < 0 ? '−' : '+'} ${Math.abs(v)} = <b>${neg(was + v)}</b>`}</small></button>` }).join('') };
const toGo = (g, t) => t >= g.target ? `reaches ${g.target}!` : `${g.target - t} to go`;
const leftHTML = (g, d, s) => toGo(g, before(g, d)[d.p] + s[d.p]).replace(/^r/, 'R');
function sub(g, e) {
  if (!touched(e)) return 'Tap their final cards.';
  if (e.man != null) return 'Total typed in.';
  if (e.bust) return 'Bust.';
  if (isF7(e)) return g.brutal && e.atk ? 'Flip 7, taking 15 from a rival.' : 'Flip 7, +15 included.';
  if (e.nums.includes(0)) return 'The Zero wipes it.';
  if (e.lucky && e.nums.filter(x => x === 13).length < 2) return 'Tap 13 again for a second.';
  return '';
}
/* the next player clockwise who still needs a score */
function nextUp(g, d) { const m = new Set(missing(g, d).map(p => p.id)), i = g.players.findIndex(p => p.id === d.p); for (let k = 1; k < g.players.length; k++) { const p = g.players[(i + k) % g.players.length]; if (m.has(p.id)) return p } }
const warnHTML = (g, d) => { const w = warns(g, d); return w ? `<p class="err">${esc(w)}</p>` : '' };
function footHTML(g, d) {
  const m = missing(g, d), nxt = nextUp(g, d), h = d.hist && d.hist.length ? d.hist[d.hist.length - 1].t : '';
  return `<div class="dock"><button data-a="board">${d.rid ? 'Cancel' : 'Scores'}</button>${d.rid ? '<button class="del" data-a="delr">Delete deal</button>' : `<button data-a="undo" ${h ? '' : 'disabled'}>Undo${h ? `<small>${esc(h)}</small>` : ''}</button>`}${m.length ? `<button class="go" data-a="next" ${(touched(d.e[d.p]) || d.p === d.sit) && nxt ? '' : 'disabled'}>${nxt ? 'Next: ' + esc(nxt.name) : 'Enter this score'}</button>` : `<button class="go" data-a="saver">Save deal ${d.no}</button>`}</div>`;
}
/* everything for one player's hand on a single phone screen */
function entryHTML(g) {
  const d = D(), p = g.players.find(x => x.id === d.p && (d.rid || !x.out)) || seats(g)[0]; d.p = p.id;
  const e = d.e[p.id] || blank(), s = scores(g, ents(d)), full = e.nums.length >= 7, man = e.man != null, dl = g.players.find(x => x.id === dealerId(g, d)), sit = p.id === d.sit;
  const whoDealt = `<div class="chips" role="group" aria-label="Who dealt?">${g.players.filter(x => d.rid || !x.out).map(x => `<button data-a="deals" data-p="${x.id}" class="${x === dl ? 'on' : ''}" aria-pressed="${x === dl}"><span>${esc(x.name)}</span></button>`).join('')}</div>`;
  /* two by two for four players, otherwise up to three to a line */
  const cs = g.players.filter(p => d.rid || !p.out).length;
  return `<div class="col"><div class="tot" id="chips" style="--n:${cs === 4 ? 2 : Math.min(3, cs)}">${chipsHTML(g, d, s)}</div>
  ${headHTML(g, d, p, sit ? blank() : e, s[p.id], `<span id="sub">${sit ? 'Dealing, no score this deal.' : esc(sub(g, e))}</span> <span id="tot">${leftHTML(g, d, s)}</span>`)}
  ${photo && photo !== 'busy' ? `<p class="note" role="status">${esc(photo)}</p>` : ''}${d.rid ? `<div class="fixing"><p>Correcting deal ${d.no}${dl ? `. <b>${esc(dl.name)}</b> dealt` : ''}.</p><button data-a="picker" aria-expanded="${picking}" aria-label="${picking ? 'Close dealer list' : 'Change dealer'}">${picking ? 'Close' : 'Change dealer'}</button></div>${picking ? whoDealt : ''}` : ''}${g.brutal && !sit && isF7(e) ? atkHTML(g, p, e) : ''}<div id="warn">${warnHTML(g, d)}</div></div>
  <div class="col"><div class="keys">${sit ? `<p class="note"><b>Nothing to log for ${esc(p.name)}.</b> If someone else dealt, pick them.</p>${whoDealt}` : `<div class="row"><button class="bust ${e.bust ? 'on' : ''}" data-a="bust" aria-pressed="${e.bust}">Bust</button>${!d.rid && d.turn ? `<button class="bust ${e.stay ? 'on' : ''}" data-a="stayed" aria-pressed="${!!e.stay}">Stayed</button>` : ''}${sample ? `<label class="photo"><input type="file" id="photo" accept="image/*" aria-label="Read cards from a photo"><span>${photo === 'busy' ? 'Reading…' : 'Photo'}</span></label>` : ''}</div>
  <div class="cards" role="group" aria-label="Number cards">${[...Array(14).keys()].map(n => { const c = e.nums.filter(x => x === n).length; return `<button data-a="num" data-n="${n}" class="c${n} ${c ? 'on' : ''}" aria-pressed="${c > 0}" aria-label="${n}${c > 1 ? ', two held' : ''}" ${e.bust || man || (!c && full) ? 'disabled' : ''}>${n}${c > 1 ? '<sup>×2</sup>' : ''}</button>` }).join('')}</div>
  <div class="cards sp"><button data-a="spec" data-s="unl" class="k-U ${e.unl ? 'on' : ''}" aria-pressed="${!!e.unl}" ${e.bust || man || (!e.nums.includes(7) && full) ? 'disabled' : ''}>Unlucky 7</button><button data-a="spec" data-s="lucky" class="k-L ${e.lucky ? 'on' : ''}" aria-pressed="${!!e.lucky}" ${e.bust || man || (!e.nums.includes(13) && full) ? 'disabled' : ''}>Lucky 13</button></div>
  <div class="cards mods" role="group" aria-label="Minus cards"><button data-a="half" class="${e.half ? 'on' : ''}" aria-pressed="${e.half}" aria-label="÷2, halve" ${e.bust || man ? 'disabled' : ''}>÷2</button>${MODS.map(m => `<button data-a="mod" data-n="${m}" class="${e.mods.includes(m) ? 'on' : ''}" aria-pressed="${e.mods.includes(m)}" ${(e.bust && !g.brutal) || man ? 'disabled' : ''}>−${m}</button>`).join('')}</div>
  <div class="row"><input type="text" id="man" inputmode="numeric" enterkeyhint="next" autocomplete="off" aria-label="Type the total for this deal instead" placeholder="Or type total" value="${man ? e.man : ''}">${g.brutal ? '<button class="icon" data-a="flipsign" aria-label="Plus or minus">±</button>' : ''}${d.rid ? '' : d.turn ? `<button data-a="turnto">${esc(p.name)}’s turn</button>` : '<button data-a="mode" data-m="1">Card by card</button>'}</div>`}</div>
  <div id="foot">${footHTML(g, d)}</div></div>`;
}

/* ---- stats, games, rules ---- */
/* who: only these players' rows and records (all when empty); together: only rounds every one of them played */
const played = (g, k) => g.players.some(p => keyOf(p) === k && (!p.out || g.rounds.some(r => r.e[p.id])));
function stats(list = Object.values(games()), who = [], together = false) {
  if (together) list = list.filter(g => who.every(k => played(g, k)));
  const m = {}, rec = {}, mine = p => !who.length || who.includes(keyOf(p)), up = (p, k, v, t) => { if (!mine(p)) return; const x = t.slice(p.name.length).replace(/^, /, ''); if (!rec[k] || v > rec[k].v) rec[k] = {v, who: [p.name], x: t.startsWith(p.name + ',') ? ', ' + x : t.slice(p.name.length)}; else if (v === rec[k].v && !rec[k].who.includes(p.name)) rec[k].who.push(p.name) };
  const of = p => { const o = m[keyOf(p)] = m[keyOf(p)] || {name: p.name, games: 0, gwon: 0, rounds: 0, wins: 0, deals: 0, pts: 0, busts: 0, f7: 0, best: null, foes: {}}; o.name = p.name; return o };
  const used = list.filter(g => g.rounds.length).sort((a, b) => a.at - b.at), sets = new Map();
  for (const g of used) {
    const st = status(g); sets.has(sid(g)) ? sets.get(sid(g)).push(g) : sets.set(sid(g), [g]);
    g.rounds.forEach(r => { const s = scores(g, r.e); for (const p of g.players) { const e = r.e[p.id], v = s[p.id]; if (!e) { if (v) of(p).pts += v; continue } const o = of(p); o.deals++; o.pts += v; if (e.bust) o.busts++; if (isF7(e)) o.f7++; if (o.best == null || v > o.best) o.best = v; if (v > 0) up(p, 'Biggest deal', v, `${p.name}, ${v}`) } });
    if (st.over) {
      const w = st.top[0], h = history(g), o = [...Object.values(st.t)].sort((a, b) => b - a), gap = Math.max(...h.map(t => Math.max(...Object.values(t)) - t[w.id]));
      g.players.forEach(p => { if (!p.out || g.rounds.some(r => r.e[p.id])) of(p).rounds++ }); of(w).wins++; g.players.forEach(p => { if (p.id !== w.id) { const f = of(p).foes; f[keyOf(w)] = (f[keyOf(w)] || 0) + 1 } });
      up(w, 'Highest winning score', st.max, `${w.name}, ${st.max}`); up(w, 'Fastest round win', -g.rounds.length, `${w.name}, ${plural(g.rounds.length, 'deal')}`); up(w, 'Closest finish', o[1] - o[0], `${w.name} by ${o[0] - o[1]}`); up(w, 'Biggest margin', o[0] - o[1], `${w.name} by ${o[0] - o[1]}`); if (gap > 0) up(w, 'Biggest comeback', gap, `${w.name}, from ${gap} behind`);
    }
  }
  for (const l of sets.values()) { const all = legs(l[0]), x = series(all); if (x.done && x.played) { x.rank.forEach(p => of(p).games++); if (x.winner) of(x.winner).gwon++ } }
  for (const o of Object.values(m)) o.foes = Object.fromEntries(Object.entries(o.foes).map(([k, v]) => [m[k].name, v]));
  const every = Object.values(m), ps = every.filter(mine), lead = (k, f, label) => { const v = Math.max(0, ...ps.map(f)); if (v) rec[k] = {v, who: ps.filter(p => f(p) === v).map(p => p.name), x: `, ${label ? label(v) : v}`} };
  lead('Most busts', p => p.busts); lead('Most Flip 7s', p => p.f7);
  return {every, people: ps.sort((a, b) => b.gwon - a.gwon || b.wins - a.wins || b.pts / (b.deals || 1) - a.pts / (a.deals || 1)), rec};
}
const avg = p => p.deals ? neg(Math.round(p.pts / p.deals * 10) / 10) : '–';
const tableHTML = (people, all) => `<div class="scroll" tabindex="0" role="region" aria-label="Player stats"><table class="book"><thead><tr><th><span class="sr">Player</span></th>${all ? '<th>Games<br>won</th><th>Rounds<br>won</th>' : ''}<th>Average<br>deal</th><th>Best<br>deal</th><th>Busts</th><th>Flip 7s</th></tr></thead><tbody>${people.map((p, i) => `<tr class="${!i && people.length > 1 && (p.gwon || p.wins) ? 'best' : ''}"><td>${esc(p.name)}</td>${all ? `<td>${p.gwon}/${p.games}</td><td>${p.wins}/${p.rounds}</td>` : ''}<td>${avg(p)}</td><td>${p.best == null ? '–' : neg(p.best)}</td><td>${p.deals ? Math.round(p.busts / p.deals * 100) + '%' : '–'}</td><td>${p.f7}</td></tr>`).join('')}</tbody></table></div>`;
const both = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`;
/* a tie between more than three people is a count, not a list */
const recHTML = rec => `<ul class="rec">${Object.entries(rec).map(([k, r]) => `<li class="kv"><span>${k}</span><b>${esc((r.who.length > 3 ? `${r.who.length} players tied` : both(r.who)) + r.x)}</b></li>`).join('')}</ul>`;
/* each player's worst rival, with everyone who shares one on the same line */
function grudgeHTML(people) {
  const m = new Map();
  for (const p of people) { const f = Object.entries(p.foes).sort((a, b) => b[1] - a[1])[0]; if (f) { const k = f[0] + '\n' + f[1]; m.set(k, [...(m.get(k) || []), p.name]) } }
  return m.size ? `<section><h2>Grudges</h2><ul class="rec">${[...m].map(([k, l]) => { const [foe, n] = k.split('\n'); return `<li>${both(l.map(x => `<b>${esc(x)}</b>`))} ${l.length > 1 ? 'each ' : ''}lost ${plural(+n, 'round')} to <b>${esc(foe)}</b></li>` }).join('')}</ul></section>` : '';
}
/* with players picked, every rivalry in full: one player against everyone, or the picked ones against each other */
function rivalHTML(people, every, who) {
  const list = (o, f) => Object.entries(o).filter(([n]) => who.length < 2 || who.includes(n.trim().toLowerCase())).sort((a, b) => b[1] - a[1]).map(([n, v], i) => f(esc(n), v, i)).join(', ');
  const li = people.flatMap(p => {
    const lost = list(p.foes, (n, v, i) => `${i ? v : plural(v, 'round')} to <b>${n}</b>`), beat = who.length > 1 ? '' : list(Object.fromEntries(every.filter(q => q.foes[p.name]).map(q => [q.name, q.foes[p.name]])), (n, v, i) => `<b>${n}</b> in ${i ? v : plural(v, 'round')}`);
    return [lost && `<b>${esc(p.name)}</b> lost ${lost}`, beat && `<b>${esc(p.name)}</b> beat ${beat}`].filter(Boolean);
  });
  return li.length ? `<section><h2>Grudges</h2><ul class="rec">${li.map(x => `<li>${x}</li>`).join('')}</ul></section>` : '';
}
/* everyone who can be picked, most rounds played first, so the order holds still while picking */
const bookPeople = () => stats().every.map(p => ({...p, k: keyOf(p)})).sort((a, b) => b.deals - a.deals || a.name.localeCompare(b.name));
const book = all => { const b = ui.book || {}, who = (b.who || []).filter(k => all.some(p => p.k === k)); return {who, together: !!b.together && who.length > 1, more: !!b.more} };
const FEW = 8;
function statsHTML() {
  const all = bookPeople();
  if (!all.length) return `<div class="none full"><p>Everyone’s record builds up here once you save a deal.</p><button class="go" data-a="tab" data-v="start">${cur() ? 'Go to your game' : 'Start a game'}</button></div>`;
  const {who, together, more} = book(all), {people, rec, every} = stats(undefined, who, together), long = all.length > FEW + 1;
  const chip = (p, i) => long && !more && i >= FEW && !who.includes(p.k) ? '' : `<button data-a="pickp" data-i="${i}" class="${who.includes(p.k) ? 'on' : ''}" aria-pressed="${who.includes(p.k)}"><span>${dot(COL[favourite(p.name) ?? i % HUES.length])}${esc(p.name)}</span></button>`;
  const pick = all.length < 2 ? '' : `<div class="pick full"><div class="chips" role="group" aria-label="Players to show"><button data-a="pickp" data-i="-1" class="${who.length ? '' : 'on'}" aria-pressed="${!who.length}" aria-label="All players">All</button>${all.map(chip).join('')}${long ? `<button data-a="whomore" aria-expanded="${more}">${more ? 'Fewer' : `${all.length - all.filter((p, i) => i < FEW || who.includes(p.k)).length} more`}</button>` : ''}</div>${who.length > 1 ? `<label class="tick"><input type="checkbox" id="together" ${together ? 'checked' : ''}><span>Only rounds ${who.length === 2 ? 'they both' : 'they all'} played</span></label>` : ''}</div>`;
  const none = !people.length;
  return `${pick}
  ${none ? `<p class="full">They haven’t played a round together yet.</p>` : `<div class="col">${tableHTML(people, true)}<p class="dim">2/5 means 2 won of 5 finished.</p>${who.length ? rivalHTML(people, every, who) : grudgeHTML(people)}</div>
  ${Object.keys(rec).length ? `<section><h2>${who.length ? 'Their records' : 'Records'}</h2>${recHTML(rec)}</section>` : ''}`}`;
}
const BIN = '<svg viewBox="0 0 20 20" width="19" height="19" aria-hidden="true"><path d="M3 5.5h14M8 5V3h4v2M5 5.5l1 12h8l1-12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function gamesHTML() {
  const l = allSeries();
  if (!l.length) return `<div class="none"><p>No games yet.</p><button class="go" data-a="new">New game</button></div>`;
  return `<button class="go" data-a="new">New game</button><div class="games">${l.map(q => { const x = series(q), g = x.last, a = x.rank[0], k = esc(sid(g)), size = `${plural(q.length, 'round')}, ${plural(q.reduce((n, r) => n + r.rounds.length, 0), 'deal')}`;
    /* Keep sits where the bin was, so a double tap can't delete */
    if (arm === sid(g)) return `<div class="game sure" role="group" aria-label="Delete ${esc(x.name)}?"><p><b>Delete ${esc(x.name)}?</b> This removes ${size} for everyone.</p><button class="del" data-a="delg" data-id="${k}">Delete</button><button data-a="keepg">Keep</button></div>`;
    const line = x.winner ? `${esc(a.name)} won` : x.done ? (x.played ? 'Ended level' : `Finished${ahead(x) ? ', ' + esc(ahead(x)) : ''}`) : !x.played ? 'Round 1 in progress' : `In progress, ${x.tied || x.onPoints ? 'level on rounds' : `${esc(a.name)} leads`}`;
    return `<div class="game"><button class="open" data-a="open" data-id="${esc(g.id)}">${Goose.run(COL[a.c], !!x.winner)}<span><b class="gt">${esc(x.name)}</b>${line}${x.played ? ` (${x.rank.filter(p => p.won).map(p => `${esc(p.name)} ${p.won}`).join(', ')})` : ''}<br><span class="dim">${x.title ? when(q[0].at) + ', ' : ''}${size}</span></span></button><button class="icon bin" data-a="delg" data-id="${k}" aria-label="Delete ${esc(x.name)}">${BIN}</button></div>` }).join('')}</div>`;
}
const rulesHTML = () => `<div class="rules col"><section><h2>Game, round, deal</h2><p>A <b>deal</b> is one pass of the cards, scored at the end. A <b>round</b> is as many deals as it takes for someone to reach the target. A <b>game</b> is several rounds, won by whoever takes the most rounds, with total points as the tiebreak. The printed rules call a deal a round.</p></section>
<section><h2>How a round goes</h2><ol><li>The dealer turns up one card for each player, starting on their left.</li><li>On your turn, <b>hit</b> to take a card, or <b>stay</b> to keep your points.</li><li>Hit a number you already have and you <b>bust</b>, scoring nothing this deal.</li><li>The deal ends when nobody is still playing, or the moment someone has seven number cards. That’s a <b>Flip 7</b>, worth 15 extra.</li><li>The deal passes left. When a deal ends with someone on the target, the highest total wins the round.</li></ol></section>
<section><h2>Special numbers</h2><dl><dt>Zero</dt><dd>You score nothing unless you Flip 7, and you can’t stay. It does count as one of your seven cards.</dd><dt>Unlucky 7</dt><dd>Lose your other number and minus cards. Only this 7 stays. It never busts you itself.</dd><dt>Lucky 13</dt><dd>You may hold a second 13, and both score and count towards seven. A third one busts you.</dd></dl></section></div>
<div class="rules col"><section><h2>Action cards</h2><p>Use at once on anyone who isn’t bust, even if they’ve stayed. If you’re the only one left, it’s on you.</p><dl><dt>Just One More</dt><dd>They take one card, then must stay.</dd><dt>Flip Four</dt><dd>They take four cards, stopping early on a bust or Flip 7. Action and minus cards among them wait until all four are out.</dd><dt>Steal</dt><dd>Take a face-up card for yourself.</dd><dt>Swap</dt><dd>Two face-up cards from different players change places.</dd><dt>Discard</dt><dd>A player loses one card you choose.</dd></dl></section>
<section><h2>Scoring order</h2><ol><li>Add the number cards.</li><li>Halve with ÷2, rounding down.</li><li>Take off minus cards, stopping at zero.</li><li>Add 15 for a Flip 7.</li></ol></section>
<section><h2>Brutal Mode</h2><p>Scores can fall below zero, minus cards can go to bust players, and a Flip 7 can take 15 from a rival instead of giving you 15.</p></section>
<section><h2>House rules</h2><p>The dealer plays every deal like everyone else. If your group’s dealer only deals, turn off “Dealer plays too” in the game’s settings. Guides differ on a Flip 7 that includes the Zero: this app counts all the cards plus 15. For a tie at the target, it asks for another deal.</p></section></div>`;

/* ---- drawing the page ---- */
function render() {
  if (!loaded) return;
  adopt();
  const g = cur();
  if (ui.view === 'entry' && (!g || !D())) ui.view = 'board';
  if (ui.view === 'board' && !g) ui.view = 'start';
  if (ui.view === 'start') {
    if (!cur()) { const l = allSeries().filter(q => !series(q).done).sort((a, b) => Math.max(...b.map(g => g.up)) - Math.max(...a.map(g => g.up)))[0]; if (l) ui.gid = l[l.length - 1].id }
    ui.view = cur() ? 'board' : 'setup';
  }
  if (ui.view === 'setup' && !ui.setup) ui.setup = newSetup();
  adopt();
  const f = document.activeElement, k = f && f !== document.body && root.contains(f) ? f.id || [...f.attributes].filter(a => a.name.startsWith('data-')).map(a => `[${a.name}="${a.value}"]`).join('') : '', v = ui.view, live = v === 'entry' && D().live;
  if (!TABS.includes(v)) ui.play = v;
  ro.disconnect();
  if (live) F7.begin(cur(), D());
  document.body.className = live ? 'playing' : v === 'entry' ? 'playing entering' : 'v-' + v;
  app.className = v === 'games' ? '' : 'wide'; app.removeAttribute('aria-busy');
  $('head').className = ''; if (v !== 'entry') { $('head').innerHTML = titleHTML(v); $('band').innerHTML = bandHTML(v) }
  app.innerHTML = (v === 'entry' ? `<h1 class="sr">Deal ${D().no || cur().rounds.length + 1}</h1>` : '') + (v === 'setup' ? setupHTML() : v === 'entry' ? (live ? liveHTML(cur()) : entryHTML(cur())) : v === 'games' ? gamesHTML() : v === 'stats' ? statsHTML() : v === 'rules' ? rulesHTML() : boardHTML(cur()));
  if ($('chart')) { chart(); ro.observe($('chart')) }
  if (v === 'board') from = null;
  if (prior) hopOver();
  if (k) { const x = k[0] === '[' ? root.querySelector(k) : $(k); if (x) x.focus({preventScroll: true}); else ($('turn') || $('who') || $('head')).focus({preventScroll: true}) }
  document.querySelectorAll('nav button').forEach(b => { const on = b.dataset.v === (TABS.includes(v) ? v : 'start'); b.className = on ? 'on' : ''; on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current') });
  { const n = document.documentElement.classList.contains('night'); $('mode').innerHTML = Goose.icon(n ? 'sun' : 'moon'); $('mode').setAttribute('aria-label', n ? 'Switch to light mode' : 'Switch to dark mode') }
  $('snd').innerHTML = Goose.icon(sound ? 'on' : 'off'); $('snd').setAttribute('aria-pressed', sound); keep();
}

/* ---- photo reading ---- */
async function readPhoto(file) {
  const d = D(), pid = d.p; photo = 'busy'; render();
  let out = '';
  try {
    const im = await createImageBitmap(file, {imageOrientation: 'from-image'}), z = Math.min(1, 1500 / Math.max(im.width, im.height)), c = document.createElement('canvas');
    c.width = im.width * z; c.height = im.height * z; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
    const r = await sample.json('The photo shows one player’s face-up cards from the card game Flip 7: With a Vengeance. List what you can see. Number cards run 0 to 13. Special ones: The Zero, Unlucky 7, Lucky 13. Minus cards are -2, -4, -6, -8, -10 and a divide-by-2 card. Ignore action cards. Count each physical card once. Reply with JSON only: {"numbers":[ints],"unlucky7":bool,"lucky13":bool,"minus":[positive ints],"half":bool,"unsure":bool}. Set unsure to true if any card is hidden or hard to read. If there are no such cards, return empty lists.', {images: [blob]});
    const e = blank(), nums = (Array.isArray(r.numbers) ? r.numbers : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 13);
    let twice = false;
    for (const n of nums) { const h = e.nums.filter(x => x === n).length; if (!h || n === 13 && h < 2) { if (e.nums.length < 7) e.nums.push(n) } else twice = true }
    e.lucky = e.nums.includes(13) && (r.lucky13 === true || e.nums.filter(x => x === 13).length > 1); e.unl = r.unlucky7 === true && e.nums.includes(7);
    e.mods = [...new Set((Array.isArray(r.minus) ? r.minus : []).map(x => Math.abs(Number(x))))].filter(x => MODS.includes(x)); e.half = r.half === true;
    if (!touched(e)) out = 'No cards found in that photo. Try again closer up, or tap them in.';
    else { markHand(d, pid, 'photo'); d.e[pid] = {...blank(), ...e, t: Date.now()}; sendLive(); out = twice ? 'Saw the same number twice. If that’s a bust, tap Bust.' : r.unsure ? 'Some cards were hard to read. Check these before saving.' : 'Cards filled in. Check them against the table.' }
  } catch (x) { out = x && x.code === 'rate_limited' ? 'Too many photos just now. Wait a little, or tap the cards in.' : x && x.code === 'not_granted' ? 'Photo reading wasn’t allowed. You can tap the cards in instead.' : 'Couldn’t read that photo. Tap the cards in instead.' }
  photo = out; render();
}

/* ---- actions ---- */
const LK = ['e', 'turn', 'dealt', 'force', 'later', 'ask', 'acts', 'x', 'over', 'shuf', 'last'];
/* every change to a round in progress can be undone, also after a reload or on another device */
function mark(d, t) {
  if (d.rid) return;
  const was = {}; for (const k of LK) was[k] = d[k];
  log(d, {t, s: JSON.stringify(was)});
}
function log(d, h) { if (!d.rid) d.hist = [...(d.hist || []), {p: d.p, ...h}].slice(Object.keys(d.e).length > 10 ? -8 : -20) }
/* a change to one player's hand: undoing it leaves everyone else's alone */
const markHand = (d, k, t) => log(d, {t: `${nameOf(k)}: ${t}`, k, h: d.e[k] ? JSON.stringify(d.e[k]) : ''});
function restart(d) { d.shuf = true; d.x = []; d.acts = 0; for (const e of Object.values(d.e)) { e.lost = []; e.by = null } }
function play(t, f) {
  if (performance.now() - lastPlay < 350) return;
  lastPlay = performance.now();
  const g = cur(), d = D(), busted = seats(g).filter(p => d.e[p.id].bust).map(p => p.id), f0 = Object.values(d.e).some(isF7);
  mark(d, t); f(g, d); sel = [];
  const out = seats(g).filter(p => d.e[p.id].bust && !busted.includes(p.id));
  d.last = out.map(p => `${p.name} is bust${d.e[p.id].by != null ? ' on ' + d.e[p.id].by : ''}.`).join(' ');
  const k = F7.deck(g, d);
  if (k.odd || !k.left) { restart(d); d.last += (d.last ? ' ' : '') + (k.odd ? 'Reshuffled, so the count restarts.' : 'Last card: reshuffle the discards.') }
  if (!f0 && Object.values(d.e).some(isF7)) SND.f7(); else if (out.length) SND.bust(); else SND.tap();
  sendLive(); render(); scrollTo(0, 0); if ($('turn')) $('turn').focus({preventScroll: true});
  const w = g.players.find(p => p.id === F7.who(d));
  $('say').textContent = `${d.last || ''} ${d.over ? 'The deal is over.' : d.ask ? $('turn').textContent : `${w.name}’s turn, ${scores(g, ents(d))[w.id]} points.`}`;
}
function ed(f, id, t = 'cards') { const d = D(), k = id || d.p; markHand(d, k, t); const e = Object.assign(blank(), copy(d.e[k] || {})); f(e); if (!isF7(e)) e.atk = null; if (!e.nums.includes(13)) e.lucky = false; if (!e.nums.includes(7)) e.unl = false; e.t = Date.now(); fresh = !e.bust && d.e[k] && e.nums.length > d.e[k].nums.length || !d.e[k] && e.nums.length > 0; d.e[k] = e; photo = ''; sendLive(); render(); fresh = false }
/* people from earlier rounds of this game who aren't on the list for the next one */
function pastPlayers() {
  const s = ui.setup, g = s && s.next && games()[s.next]; if (!g) return [];
  const here = new Set(s.players.map(keyOf)), out = new Map(); for (const q of legs(g)) for (const p of q.players) if (!here.has(keyOf(p))) out.set(keyOf(p), p);
  return [...out.values()];
}
/* a changed name could be a corrected typo or somebody new, and that decides whose record it is, so the person says which */
const renamed = p => p.was && p.name.trim() && keyOf(p) !== p.was.toLowerCase();
const renHTML = () => ui.setup.next ? ui.setup.players.map((p, i) => renamed(p) ? `<div class="ren"><span><b>${esc(p.name.trim())}</b>, was ${esc(p.was)}</span><button data-a="who" data-i="${i}" data-s="1" class="${p.same === true ? 'on' : ''}" aria-pressed="${p.same === true}">Same person</button><button data-a="who" data-i="${i}" data-s="" class="${p.same === false ? 'on' : ''}" aria-pressed="${p.same === false}">New player</button></div>` : '').join('') : '';
/* a colour holds for the whole game, so every round of it changes together */
/* one line, no invisible characters, and never half an emoji at the cut */
const clean = t => {
  t = String(t || '').normalize('NFC').replace(/\s+/g, ' ').replace(/[\p{Cc}\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu, '').trim();
  if (t.length > TMAX) { let o = ''; for (const c of window.Intl && Intl.Segmenter ? [...new Intl.Segmenter().segment(t)].map(x => x.segment) : [...t]) { if ((o + c).length > TMAX) break; o += c } t = o.trim() }
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(t) ? t : '';
};
/* one title for the whole game, kept on each of its rounds */
function retitle(g, t) { t = clean(t); const l = legs(g), tt = Math.max(Date.now(), (series(l).tt || 0) + 1); if (series(l).title !== t || l.some(q => (q.title || '') !== t)) for (const q of l) save({...copy(q), title: t, tt}) }
function recolour(g, ps) { for (const q of legs(g)) { const n = copy(q); let ch = false; n.players.forEach((p, i) => { const o = ps.find(o => o.id === p.id); if (o && p.c !== o.c) { p.c = o.c; ch = true } }); if (ch) save(n) } }
function renameAll(g, ps) { for (const q of legs(g)) if (q.players.some(p => ps.some(o => o.id === p.id && o.name !== p.name))) { const n = copy(q); n.players.forEach(p => { const o = ps.find(o => o.id === p.id); if (o) p.name = o.name }); save(n) } }
function startLeg(g, players, o) {
  const l = legs(g), last = l[l.length - 1]; ui.setup = null; ui.fix = null;
  if (last.id !== g.id) { act.leg({dataset: {id: last.id}}); return toast('Another phone already started the next round.') }
  let k = l.length + 1; while (games()[`${sid(g)}-r${k}`]) k++;
  /* the deal carries on round the table, skipping anyone who left */
  let dealer = F7.dealer(g); for (let i = 0; i < g.players.length && !players.some(p => p.id === dealer && !p.out); i++) dealer = F7.after(g, dealer);
  const id = `${sid(g)}-r${k}`, x = {id, sid: sid(g), at: Date.now(), title: series(l).title, ...(series(l).tt ? {tt: series(l).tt} : {}), players, target: o.target, brutal: !!o.brutal, dealerPlays: !!o.dealerPlays, wins: o.wins || 0, dealer: players.some(p => p.id === dealer) ? dealer : null, rounds: [], next: id + '-d1'};
  gone.delete(id); delete remote[id]; save(x); ui.gid = id; ui.part = 'round'; go('board');
  toast(`Round ${l.length + 1} started.`, () => { if ((games()[id] || x).rounds.length) return toast('That round already has a deal saved.'); del(id); delete ui.drafts[id]; if (o.old && o.old.length) renameAll(games()[g.id], o.old); ui.gid = g.id; go('board') });
}
const tell = () => { const g = cur(), d = D(); const s = scores(g, ents(d)); $('say').textContent = `${nameOf(d.p)}. Total ${neg(before(g, d)[d.p] + s[d.p])}, ${leftHTML(g, d, s)}` };
const nameOf = id => cur().players.find(p => p.id === id).name;
const wrong = () => { render(); const e = app.querySelector('.err'); if (e) e.scrollIntoView({block: 'center'}) };
/* back from correcting a deal: the same list, at the same place, on the same deal */
let spot = null;
function home() { const b = spot; spot = null; go('board'); if (!b) return; allDeals = b.all; render(); scrollTo(0, b.y); const e = $(b.id); if (e) e.focus({preventScroll: true}) }
const refocus = () => { const b = $('ttl'); if (b) b.focus({preventScroll: true}) };
const act = {
  pickp(b) {
    const all = bookPeople(), p = all[+b.dataset.i], w = book(all).who, who = !p ? [] : w.includes(p.k) ? w.filter(k => k !== p.k) : [...w, p.k];
    ui.book = {...ui.book, who}; keep(); render(); $('say').textContent = who.length ? `Showing ${all.filter(q => who.includes(q.k)).map(q => q.name).join(', ')}.` : 'Showing everyone.';
  },
  whomore() { ui.book = {...ui.book, more: !(ui.book && ui.book.more)}; keep(); render() },
  view(b) { if (b.dataset.v === 'game' && ui.part !== 'game') landing = true; poked = null; ui.part = b.dataset.v; render() },
  /* the picture is made first and shown, so that Share can hand it over the moment it's tapped */
  async story() {
    const g = cur(), x = series(legs(g)), d = $('poster'), my = shot = {name: `${x.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/ +/g, '-') || 'flip7'}-standings.png`};
    $('storypic').innerHTML = '<p>Posing the geese…</p>'; $('storygo').disabled = true; $('storynote').textContent = ''; if (!d.open) { d.showModal(); $('storypic').focus({preventScroll: true}) }
    try {
      const raw = await snaps.get(sid(g)), photo = raw ? await picOf(raw).catch(() => null) : null; if (shot !== my) return; my.sid = sid(g);
      $('snaptxt').textContent = photo ? 'Retake' : 'Add photo'; $('snapx').hidden = !photo; d.classList.toggle('snapped', !!photo);
      const c = await Story.draw({...storyOf(x), photo}), blob = await new Promise(r => c.toBlob(r, 'image/png')); if (shot !== my) return; if (!blob) throw 0;
      my.file = new File([blob], my.name, {type: 'image/png'}); const i = new Image(); i.alt = `Picture of the standings: ${x.rank.map(p => p.name).join(', ')}`; i.src = c.toDataURL('image/png'); i.onerror = () => i.replaceWith(c); $('storypic').replaceChildren(i);
      const can = !!dl || !!(navigator.canShare && navigator.canShare({files: [my.file]})); $('storygo').disabled = !can; $('storynote').textContent = can ? '' : 'Press and hold the picture to save it.';
    } catch { if (shot === my) $('storypic').innerHTML = '<p>The picture couldn’t be made here. A screenshot works too.</p>' }
  },
  async storygo() {
    const f = shot && shot.file; if (!f) return; const b = $('storygo'), note = $('storynote'); b.disabled = true; note.textContent = '';
    try {
      let sent = false;
      if (navigator.canShare && navigator.canShare({files: [f]})) try { await navigator.share({files: [f]}); sent = true } catch (e) { if (e && e.name === 'AbortError') { b.disabled = false; return } }
      if (!sent) { if (!dl) throw 0; await dl.save({filename: f.name, data: f}) }
    } catch (e) { const c = e && e.code; note.textContent = c === 'declined' ? '' : c === 'rate_limited' ? 'One moment, then try again.' : 'Press and hold the picture to save it.' }
    b.disabled = false;
  },
  storyx() { $('poster').close() },
  async roast() {
    const g = cur(), l = legs(g), x = series(l), t = tower(x), d = $('roast'), stamp = stampOf(l), lead = x.winner || (t[0].king ? t[0].p : null), k = sid(g); if (!ask) return;
    if (!d.open) { d.showModal(); $('rbody').focus({preventScroll: true}); }
    if (chat && chat.sid === k && chat.stamp === stamp && (chat.ctl || chat.turns.length)) return roastDraw();
    if (chat && chat.ctl) chat.ctl.abort();
    const my = chat = {sid: k, l, stamp, turns: [], ctl: null, note: '', name: x.name, brief: Roast.brief({l, title: x.name, done: x.done, winner: lead, losers: t.map(o => o.p).filter(p => !lead || p.id !== lead.id), rank: x.rank})};
    $('rbody').innerHTML = ''; const was = await snaps.get('roast:' + k); if (chat !== my) return;
    if (was && was.stamp === stamp && was.turns.length) { my.turns = was.turns; roastDraw(); $('rbody').scrollTop = 0 } else roastStart();
  },
  roastx() { $('roast').close() },
  ragain() { if (chat && !chat.ctl && ask) roastStart() },
  async rcopy() {
    const t = chat.turns.filter(q => q.role === 'assistant').map(q => Roast.parts(q.content).map(p => (p.who ? `${/^verdict$/i.test(p.who) ? 'The verdict' : p.who}: ${p.title}\n` : '') + p.text).join('\n\n'))[0], b = $('rcopy');
    try { await navigator.clipboard.writeText(`${chat.name}: the roast\n\n${t}`); b.classList.add('ok'); $('say').textContent = 'Roast copied.'; setTimeout(() => b.classList.remove('ok'), 1500) } catch { chat.note = 'Copying isn’t allowed here. Press and hold the words instead.'; roastDraw() }
  },
  async snapx() { const k = shot && shot.sid; if (!k) return; await snaps.drop(k); await act.story(); $('snap').focus() },
  /* a poked goose hops, and everyone standing on it goes up too, a beat later each */
  perch(b) {
    const x = series(legs(cur())), t = tower(x); poked = poked === b.dataset.p ? null : b.dataset.p; const o = t.find(o => o.p.id === poked);
    app.querySelectorAll('.tower button').forEach(e => e.setAttribute('aria-pressed', e.dataset.p === poked)); $('bub').innerHTML = bubbleHTML(o, t); $('say').textContent = o ? `${quip(o)} ${$('bub').querySelector('small').textContent}.` : '';
    if (!o) return; honk(0); if (still()) return;
    app.querySelectorAll('.gs').forEach((e, i) => { const k = o.i - i;
      if (k < 0) e.animate([{transform: 'none'}, {transform: 'scale(1.07,1)'}, {transform: 'none'}], {duration: 260, delay: 300});
      else e.animate([{transform: 'none'}, {transform: `translateY(${-9 - k * 3}px) rotate(${k ? (k % 2 ? 4 : -4) : 0}deg)`}, {transform: 'none'}, {transform: `translateY(${-3 - k}px)`}, {transform: 'none'}], {duration: 460, delay: k * 35, easing: 'ease-out'}) });
  },
  tab(b) { const v = b.dataset.v; if (v !== 'start') return go(v); if (TABS.includes(ui.view)) go(ui.play && !TABS.includes(ui.play) ? ui.play : 'start'); else if (ui.view === 'setup' && cur()) go('board') },
  sound() { sound = !sound; ls.set('sound', sound); SND.tap(); render() },
  night() { ls.set('night', document.documentElement.classList.toggle('night')); render() },
  alldeals() { allDeals = !allDeals; render() },
  keepg() { const k = arm; arm = null; render(); const b = [...app.querySelectorAll('.bin')].find(b => b.dataset.id === k); if (b) b.focus({preventScroll: true}) },
  odds() { odds = !odds; ls.set('odds', odds); render() },
  board() { const f = ui.fix; ui.fix = null; ui.setup = null; f ? home() : go('board') },
  tour() { tour = new Set(); painting = ui.setup.players[0].id; render(); showPaint() },
  paint(b) { aim = null; tour = null; painting = painting === b.dataset.p ? null : b.dataset.p; render(); showPaint() },
  hue(b) {
    const c = +b.dataset.c, id = painting; painting = null;
    if (ui.view === 'setup' && tour) {
      const ps = ui.setup.players, i = ps.findIndex(p => p.id === id); setHue(ps, id, c); remember(ps[i].name, c); tour.add(id);
      if (i + 1 < ps.length) { painting = ps[i + 1].id; render(); return showPaint() }
      tour = null; render(); return toast('Everyone has a colour.');
    }
    if (ui.view === 'setup') { const ps = ui.setup.players; setHue(ps, id, c); remember(ps.find(p => p.id === id).name, c); render(); app.querySelectorAll('.me')[ps.findIndex(p => p.id === id)].focus({preventScroll: true}); return }
    const g = cur(), ps = g.players.map((p, i) => ({...p, c: hueOf(g.players, i)})), me = ps.find(p => p.id === id), old = me.c, o = setHue(ps, id, c); if (old === c) return render();
    remember(me.name, c); if (o) remember(o.name, o.c); recolour(g, ps); render(); $('row-' + id).focus({preventScroll: true});
    const say = o ? `${me.name} and ${o.name} swapped colours.` : `${me.name} is ${HUES[c].toLowerCase()} now.`; toast(say);
  },
  follow(b) { follow = follow === b.dataset.p ? null : b.dataset.p; ls.set('tapped', true); chart() },
  name() { const g = cur(), t = series(legs(g)).title; naming = {gid: g.id, sid: sid(g), v: t, was: t}; render(); const i = $('gtitle'); i.focus(); i.setSelectionRange(t.length, t.length) },
  named() { settle(); render(); refocus() },
  unname() { naming = null; render(); refocus() },
  wipe(b) { const i = b.parentElement.querySelector('input'); i.value = ''; i.dispatchEvent(new Event('input', {bubbles: true})); i.focus() },
  idea(b) { const i = b.parentElement.previousElementSibling.querySelector('input'); i.value = b.textContent; i.dispatchEvent(new Event('input', {bubbles: true})); $('say').textContent = `Title: ${i.value}.` },
  aim(b) { painting = null; aim = aim === b.dataset.p ? null : b.dataset.p; render(); const x = app.querySelector('.aim'), y = x && x.getBoundingClientRect().bottom; if (y > innerHeight - 130) scrollBy(0, y - innerHeight + 140) },
  picker() { picking = !picking; render() },
  honk() { honk(0) },
  wins(b) { ui.setup.wins = +b.dataset.n; render() },
  goal(b) { ui.setup.target = b.dataset.n; render() },
  deals(b) {
    picking = false; const id = b.dataset.p, d = ui.view === 'entry' ? D() : round();
    if (d && d.rid) { d.skip = d.skip.filter(x => x !== d.sit); d.dealer = id; d.sit = cur().dealerPlays ? null : id; return render() }
    const g = copy(cur()), dl = g.dealer || null; if (d) { if (d.turn) { mark(d, 'dealer'); d.hist[d.hist.length - 1].dl = dl } else log(d, {t: 'dealer', dl}) }
    g.dealer = id; save(g);
    if (d && d.turn && !Object.values(d.e).some(touched) && !d.ask && !d.force) d.turn = F7.firstPlayer(g);
    if (d && !g.dealerPlays) { if (d.force && d.force.p === id) d.force = null; if (d.ask && d.ask.by === id) d.ask = null; if (d.later) d.later = d.later.filter(x => x.by !== id) }
    render(); if (d) sendLive(); const pk = app.querySelector('[data-a=picker]'); if (pk) pk.focus({preventScroll: true});
  },
  extra() { extra = !extra; render(); scrollTo(0, 0); const b = app.querySelector('[data-a=extra]'); if (b) b.focus({preventScroll: true}) },
  sit(b) { const p = ui.setup.players[+b.dataset.i]; p.out = !p.out; render() },
  new() { ui.fix = null; ui.setup = newSetup(ui.view === 'board' ? cur() : null); go('setup') },
  addp() { painting = tour = null; ui.setup.players.push({id: uid(), name: ''}); render(); const i = app.querySelectorAll('[data-nm]'); i[i.length - 1].focus() },
  rm(b) { ui.setup.players.splice(+b.dataset.i, 1); render() },
  up(b) { const i = +b.dataset.i, p = ui.setup.players; [p[i - 1], p[i]] = [p[i], p[i - 1]]; render() },
  mix() { const p = ui.setup.players; for (let i = p.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [p[i], p[j]] = [p[j], p[i]] } render() },
  start() {
    const s = ui.setup, t = Number(s.target);
    if (!Number.isInteger(t) || t < 1) { msg = 'Enter a whole number to play to, such as 200.'; return wrong() }
    fillHues(s.players);
    const players = s.players.map((p, i) => ({id: p.id, name: p.name.trim() || 'Player ' + (i + 1), c: p.c, ...(p.out ? {out: true} : {})}));
    if (players.filter(p => !p.out).length < 2) { msg = 'At least two players need to stay in.'; return wrong() }
    if (new Set(players.map(p => p.name.toLowerCase())).size < players.length) { msg = 'Two players have the same name.'; return wrong() }
    if (s.next && games()[s.next]) {
      const q = s.players.find(p => renamed(p) && p.same == null); if (q) { msg = `Is ${q.name.trim()} the same person as ${q.was}, or a new player? Choose above.`; return wrong() }
      /* a changed name is a different person; someone who played earlier gets their record back */
      const g0 = games()[s.next], known = new Map(legs(g0).flatMap(q => q.players).map(p => [keyOf(p), p.id]));
      const ps = players.map(p => { const q = s.players.find(q => q.id === p.id); return renamed(q) && q.same ? {id: p.id, name: p.name, c: p.c, ren: 1} : {id: known.get(keyOf(p)) || (renamed(q) ? uid() : p.id), name: p.name, c: p.c} });
      if (new Set(ps.map(p => p.id)).size < ps.length) { msg = 'That name already belongs to someone in this game.'; return wrong() }
      const ren = ps.filter(p => p.ren), old = ren.map(p => ({id: p.id, name: s.players.find(q => q.id === p.id).was})); if (ren.length) renameAll(g0, ren);
      return startLeg(games()[s.next], ps.map(p => ({id: p.id, name: p.name, c: p.c})), {...s, target: t, old});
    }
    let g;
    if (s.edit && cur()) g = Object.assign(copy(cur()), {players, target: t, brutal: s.brutal, dealerPlays: !!s.dealerPlays, wins: s.wins || 0});
    else { g = {id: uid(), at: Date.now(), title: clean(s.title), players, target: t, brutal: s.brutal, dealerPlays: !!s.dealerPlays, wins: s.wins || 0, rounds: [], next: uid()}; g.sid = g.id; ui.part = 'round' }
    s.players.forEach(p => { if (!p.auto) remember(p.name, p.c) });
    save(g); if (s.edit) { if (clean(s.title) !== clean(s.title0)) retitle(g, s.title); renameAll(g, players); recolour(g, players) } ui.gid = g.id; ui.setup = null; ui.fix = null; go('board');
  },
  who(b) { ui.setup.players[+b.dataset.i].same = !!b.dataset.s; $('ren').innerHTML = renHTML(); keep() },
  join() { const l = running(); ui.setup = null; if (l) { ui.gid = l[l.length - 1].id; ui.part = 'round' } go(l ? 'board' : 'start') },
  rematch() { const o = cur(), n = newSetup(o); ui.setup = {...n, target: o.target, brutal: o.brutal, dealerPlays: !!o.dealerPlays}; act.start() },
  editg() { const g = cur(); ui.setup = {edit: true, title: series(legs(g)).title, title0: series(legs(g)).title, brutal: g.brutal, dealerPlays: !!g.dealerPlays, wins: g.wins || 0, target: g.target, players: g.players.map((p, i) => ({...p, c: hueOf(g.players, i), old: g.rounds.length > 0 || !!round()}))}; go('setup') },
  score(b) {
    const g = cur(); ui.fix = null; picking = false;
    const d = ui.drafts[g.id] = round() || {gid: g.id, rid: null, e: {}, p: F7.firstPlayer(g), live: false};
    d.key = nx(g); d.no = g.rounds.length + 1; if (b.dataset.live) d.live = b.dataset.live === '1';
    sel = []; $('toast').hidden = true; go('entry');
  },
  mode(b) {
    const d = D(), g = cur(); d.live = b.dataset.m === '1'; sel = [];
    if (d.live) { d.dealt = d.dealt || {}; for (const p of g.players) if (touched(d.e[p.id])) d.dealt[p.id] = true } else if (d.turn) d.p = F7.who(d);
    go('entry');
  },
  turnto() { const d = D(); mark(d, 'turn change'); const e = Object.assign(blank(), d.e[d.p]); e.stay = false; e.bust = false; e.by = null; d.e[d.p] = e; Object.assign(d, {turn: d.p, force: null, later: [], ask: null, over: false}); sendLive(); act.mode({dataset: {m: '1'}}) },
  stayed() { ed(e => { e.stay = !e.stay; if (e.stay) e.bust = false }) },
  draw(b) { const c = b.dataset.c; play(`${nameOf(F7.who(D()))}: ${ACTS[c] || label(c)}`, (g, d) => F7.draw(g, d, c)) },
  stay() { play(`${nameOf(D().turn)} stayed`, (g, d) => F7.stay(g, d)) },
  choose(b) { const p = b.dataset.p, c = D().ask.k; play(`${ACTS[c] || label(c)} to ${nameOf(p)}`, (g, d) => F7.choose(g, d, p)) },
  card(b) { const {p, c} = b.dataset, i = sel.findIndex(s => s.p === p && s.c === c), two = D().ask.k === 'swap'; if (i >= 0) sel.splice(i, 1); else sel = two ? [...sel.filter(s => s.p !== p), {p, c}].slice(-2) : [{p, c}]; render() },
  move() { const s = sel; play(ACTS[D().ask.k], (g, d) => F7.move(g, d, s)) },
  skip() { play(`${ACTS[D().ask.k]} skipped`, (g, d) => F7.move(g, d, [])) },
  undo() {
    const d = D(), h = d.hist && d.hist.pop(); if (!h) return;
    if (h.k) d.e[h.k] = {...(h.h ? JSON.parse(h.h) : blank()), t: Date.now()};
    else if (h.s) { const o = JSON.parse(h.s); for (const k of LK) d[k] = o[k] }
    if ('dl' in h) { const g = copy(cur()); g.dealer = h.dl; save(g) }
    if (h.p && !d.live) d.p = h.p;
    sel = []; lastPlay = performance.now(); render(); sendLive(); $('say').textContent = `Undid ${h.t}.`;
  },
  shuffled() { const d = D(); mark(d, 'reshuffle'); restart(d); sendLive(); render() },
  fix(b) { picking = false; const g = cur(), r = g.rounds[+b.dataset.i]; spot = {y: scrollY, id: 'fix-' + b.dataset.i, all: allDeals}; ui.fix = {gid: g.id, rid: r.id, no: +b.dataset.i + 1, e: copy(r.e), dealer: r.dealer || null, sit: r.dealer && !r.e[r.dealer] ? r.dealer : null, p: (g.players.find(p => r.e[p.id]) || g.players[0]).id, skip: g.players.filter(p => !r.e[p.id]).map(p => p.id)}; $('toast').hidden = true; go('entry') },
  pick(b) { D().p = b.dataset.p; photo = ''; render(); tell() },
  /* typing totals: the keyboard stays up from one player to the next */
  next() { const m = nextUp(cur(), D()), typing = document.activeElement.id === 'man'; if (m) { D().p = m.id; photo = ''; render(); scrollTo(0, 0); if (typing) $('man').focus(); tell() } },
  flipsign() { const i = $('man'), v = i.value.trim().replace('−', '-'); i.value = v[0] === '-' ? v.slice(1) : '-' + v; i.dispatchEvent(new Event('input', {bubbles: true})); i.focus() },
  bust() { ed(e => { e.bust = !e.bust; e.man = null; e.by = null; if (e.bust) SND.bust() }, null, 'bust') },
  num(b) { const n = +b.dataset.n; ed(e => { const c = e.nums.filter(x => x === n).length; if (!c) e.nums.push(n); else if (n === 13 && c === 1 && e.lucky && e.nums.length < 7) e.nums.push(n); else e.nums = e.nums.filter(x => x !== n); if (!c && isF7(e)) SND.f7(); else SND.tap() }) },
  spec(b) { const k = b.dataset.s, n = k === 'unl' ? 7 : 13; ed(e => { e[k] = !e[k]; if (e[k] && !e.nums.includes(n)) e.nums.push(n); if (!e.lucky && e.nums.filter(x => x === 13).length > 1) e.nums.splice(e.nums.indexOf(13), 1) }) },
  mod(b) { const n = +b.dataset.n; ed(e => { e.mods = e.mods.includes(n) ? e.mods.filter(x => x !== n) : [...e.mods, n] }) },
  half() { ed(e => { e.half = !e.half }) },
  atk(b) { const d = D(), w = b.dataset.w, e = d.e[w]; markHand(d, w, 'reward'); e.atk = b.dataset.p || null; e.t = Date.now(); sendLive(); render() },
  saver() {
    const old = cur(), g = copy(old), d = D(), e = {}, now = Date.now(), no = d.no;
    for (const p of g.players) if (p.id !== d.sit && (d.live ? !p.out && d.e[p.id] : touched(d.e[p.id]))) e[p.id] = d.e[p.id];
    if (d.rid) {
      const i = g.rounds.findIndex(x => x.id === d.rid); if (i < 0) { ui.fix = null; go('board'); return toast('That deal was deleted on another device.') }
      const was = copy(g.rounds[i]); g.rounds[i] = {...g.rounds[i], e, dealer: d.dealer, up: now}; ui.fix = null; save(g); !status(old).over && status(g).over ? go('board') : home();
      toast(`Deal ${no} updated.`, () => { const n = copy(games()[old.id]), j = n.rounds.findIndex(x => x.id === was.id); if (j >= 0) { n.rounds[j] = {...was, up: Date.now()}; save(n); render() } });
    } else {
      const r = {id: d.key, at: now, up: now, dealer: F7.dealer(g), shuf: !!d.shuf || F7.deck(g, d).odd, e, a: d.acts || 0, x: d.x || []};
      from = {id: g.id, t: status(old).t}; g.rounds.push(r); g.next = uid(); g.dealer = null; delete ui.drafts[g.id]; endLive(g.id); save(g); go('board');
      toast(`Deal ${no} saved.`, () => {
        const n = copy(games()[old.id]); if (!n) return; const l = legs(n);
        if (l[l.length - 1].id !== n.id && l.findIndex(q => q.id === n.id) < l.length - 1) return toast('The next round has already started. Open this one from Whole game to correct a deal.');
        n.rounds = n.rounds.filter(x => x.id !== r.id); n.del = [...(n.del || []), r.id]; n.next = uid(); n.dealer = r.dealer; save(n);
        ui.gid = n.id; ui.fix = null; ui.drafts[n.id] = {...d, key: n.next}; sendLive(); go('entry');
      });
    }
    if (!status(old).over && status(g).over) { SND.win(); confetti(); render() }
  },
  delr() {
    const g = copy(cur()), i = g.rounds.findIndex(r => r.id === ui.fix.rid), no = ui.fix.no, r = g.rounds[i]; ui.fix = null; if (i < 0) return go('board');
    g.rounds.splice(i, 1); g.del = [...(g.del || []), r.id]; save(g); home();
    toast(`Deal ${no} deleted.`, () => { const n = copy(games()[g.id]); if (!n) return; n.rounds.splice(i, 0, {...r, id: uid(), up: Date.now()}); save(n); ui.gid = n.id; go('board') });
  },
  open(b) { poked = null; landing = true; ui.fix = null; ui.gid = b.dataset.id; const l = legs(cur()); ui.part = series(l).done ? 'game' : 'round'; go('board') },
  leg(b) { ui.fix = null; ui.gid = b.dataset.id; ui.part = 'round'; go('board') },
  /* back and forward through this game's rounds */
  step(b) {
    const g = cur(), l = legs(g), to = l[l.findIndex(q => q.id === g.id) + +b.dataset.d]; if (!to) return;
    ui.fix = null; ui.gid = to.id; ui.part = 'round'; slide = +b.dataset.d; go('board'); slide = 0;
    const n = l.indexOf(to), s = status(to), x = root.querySelector(`[data-a=step][data-d="${b.dataset.d}"]`); if (x && x.disabled) { const y = root.querySelector('[data-a=step]:not([disabled])'); if (y) y.focus({preventScroll: true}) }
    $('say').textContent = `Round ${n + 1} of ${l.length}. ${s.over ? `${s.top[0].name} won with ${s.max}.` : `${plural(to.rounds.length, 'deal')} so far.`}`;
  },
  /* the next race to the target, same game and same players; the deal carries on round the table */
  nextleg() { const g = cur(); startLeg(g, copy(g.players), g) },
  /* optional: pick who plays the next round, and in what order */
  swap() { $('toast').hidden = true; const g = cur(); ui.setup = {...newSetup(g), title: series(legs(g)).title, next: g.id, players: g.players.map((p, i) => ({id: p.id, name: p.name, was: p.name, c: hueOf(g.players, i), out: p.out})).filter(p => !p.out)}; go('setup') },
  back(b) { const p = pastPlayers()[+b.dataset.i]; if (p) ui.setup.players.push({id: p.id, name: p.name, was: p.name, c: ui.setup.players.some(q => q.c === p.c) ? null : p.c}); render() },
  finish() { const id = legs(cur()).pop().id, g = copy(games()[id]); g.ended = true; save(g); ui.gid = id; ui.part = 'game'; go('board'); if (series(legs(g)).winner) { SND.win(); confetti() } toast('Game finished.', () => { const n = copy(games()[id]); n.ended = false; save(n); render() }) },
  more() { $('toast').hidden = true; const x = series(legs(cur())), g = copy(x.last); g.ended = false; if (g.wins && x.rank[0].won >= g.wins) g.wins = 0; save(g); ui.gid = g.id; ui.part = 'round'; go('board') },
  dropleg() {
    const g = cur(); if (arm !== 'leg:' + g.id) { arm = 'leg:' + g.id; render(); const k = app.querySelector('[data-a=keepleg]'); k.focus({preventScroll: true}); k.scrollIntoView({block: 'center'}); return } arm = null;
    const id = g.id, k = sid(g), l = legs(g), no = l.findIndex(q => q.id === id) + 1, old = copy(g), draft = ui.drafts[id], rest = l.filter(q => q.id !== id), last = rest[rest.length - 1];
    /* the newest round holds the game's settings, so the one before it takes them over */
    const heir = last && no === l.length && ((last.wins || 0) !== (g.wins || 0) || !!last.ended !== !!g.ended) ? copy(last) : null;
    if (heir) save({...copy(heir), wins: g.wins || 0, ended: !!g.ended});
    del(id, true); delete ui.drafts[id];
    if (last) { ui.gid = last.id; ui.part = 'game'; go('board') } else { ui.gid = null; ui.play = 'start'; go('games'); setTimeout(() => { if (gone.has(id)) { snaps.drop(k); snaps.drop('roast:' + k) } }, 8000) }
    toast(last ? `Round ${no} deleted.` : 'Game deleted.', () => {
      gone.delete(id); save(old); if (draft) ui.drafts[id] = draft;
      const now = heir && games()[heir.id]; if (now) save({...copy(now), wins: heir.wins || 0, ended: !!heir.ended});
      ui.gid = id; ui.part = 'round'; go('board'); if (draft) sendRound();
    });
  },
  keepleg() { arm = null; render(); const b = app.querySelector('[data-a=dropleg]'); if (b) b.focus({preventScroll: true}) },
  delg(b) {
    const k = b.dataset.id; if (arm !== k) { arm = k; render(); return app.querySelector('[data-a=keepg]').focus({preventScroll: true}) } arm = null;
    for (const g of Object.values(games()).filter(g => sid(g) === k)) { del(g.id); delete ui.drafts[g.id]; if (ui.gid === g.id) { ui.gid = null; ui.play = 'start' } }
    render();
  },
  async copy() {
    const l = legs(cur()), x = series(l), t = `${x.name}\nFlip 7: With a Vengeance, ${plural(x.played, 'round')} finished\n` + x.rank.map((p, i) => `${i + 1}. ${p.name}: ${plural(p.won, 'round')} won, ${neg(p.pts)} points`).join('\n') + '\n\n' + l.map((g, i) => { const s = status(g); return `Round ${i + 1}: ${[...g.players].sort((a, b) => s.t[b.id] - s.t[a.id]).map(p => `${p.name} ${neg(s.t[p.id])}`).join(', ')}` }).join('\n');
    try { await navigator.clipboard.writeText(t); toast('Results copied.') } catch { toast('Copying isn’t allowed here.') }
  },
  async csv() {
    const l = legs(cur()), x = series(l), q = v => { v = String(v); if (/^[=+@\t]/.test(v) || /^-\D/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"' };
    const rows = [['Round', 'Deal', ...x.rank.map(p => p.name)]];
    l.forEach((g, n) => { g.rounds.forEach((r, i) => { const s = scores(g, r.e); rows.push([n + 1, i + 1, ...x.rank.map(p => r.e[p.id] || s[p.id] ? s[p.id] : '')]) }); const t = status(g).t; rows.push([n + 1, 'Total', ...x.rank.map(p => t[p.id] ?? '')]) });
    rows.push(['Rounds won', '', ...x.rank.map(p => p.won)]);
    try { await dl.save({filename: `${x.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/ +/g, '-') || 'flip7'}-scores.csv`, data: '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n')}) } catch {}
  }
};
/* a second tap on the same spot, just after the screen changed under the finger, is a double tap */
let hit = {t: 0, x: 0, y: 0, v: ''};
document.addEventListener('click', ev => {
  let b = ev.target.closest('[data-a]'); if (b && b.tagName === 'TR' && String(getSelection())) b = null;
  const now = performance.now(), v = ui.view + ui.gid + ui.part;
  if (ev.isTrusted && ev.clientX && now - hit.t < 450 && hit.v !== v && !(b && b.dataset.a === 'step' && hit.a === 'step') && Math.hypot(ev.clientX - hit.x, ev.clientY - hit.y) < 24) return;
  if (b && !b.disabled && loaded) { hit = {t: now, x: ev.clientX, y: ev.clientY, v, a: b.dataset.a}; if (naming && !['name', 'named', 'unname', 'wipe', 'idea'].includes(hit.a)) settle(); act[b.dataset.a](b) }
});
/* choosing an idea or clearing keeps the keyboard where it is */
document.addEventListener('mousedown', ev => { if (ev.target.closest('[data-a=wipe],[data-a=idea],[data-a=flipsign],[data-a=next]')) ev.preventDefault() });
/* a photo from the camera: turned the right way up, made small enough to keep, then straight into the picture */
$('rform').addEventListener('submit', ev => {
  ev.preventDefault(); if (!chat) return; if (chat.ctl) return chat.ctl.abort();
  const i = $('rin'), v = i.value.trim().slice(0, 600); i.value = ''; if (!v || !ask) return; const t = chat.turns; if (t.length && t[t.length - 1].role === 'user') t.pop(); t.push({role: 'user', content: v}); roastAsk(); $('rbody').scrollTop = $('rbody').scrollHeight;
});
$('roast').addEventListener('close', () => { $('roast').style.height = ''; if (chat && chat.ctl) chat.ctl.abort() });
/* keep the box you type in, and the buttons under a deal, above the phone's keyboard */
if (window.visualViewport) for (const n of ['resize', 'scroll']) visualViewport.addEventListener(n, () => { const d = $('roast'), v = visualViewport, up = Math.round(innerHeight - v.height - v.offsetTop); document.documentElement.style.setProperty('--kb', (up > 120 && document.activeElement.id === 'man' ? up : 0) + 'px'); if (d.open) { d.style.height = v.height + 'px'; d.style.transform = `translateY(${v.offsetTop}px)` } });
$('snap').addEventListener('change', async ev => {
  const f = ev.target.files[0], k = shot && shot.sid; ev.target.value = ''; if (!f || !k) return;
  $('storynote').textContent = 'Developing…'; $('storygo').disabled = true;
  try {
    const im = await createImageBitmap(f, {imageOrientation: 'from-image'}), z = Math.min(1, 1600 / Math.max(im.width, im.height)), c = document.createElement('canvas'), tall = im.height > im.width;
    c.width = Math.round(im.width * z); c.height = Math.round(im.height * z); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); im.close && im.close();
    await snaps.set(k, c.toDataURL('image/jpeg', .86)); await act.story(); $('storynote').textContent = tall ? 'That one was upright, so it’s cropped. Turn the phone sideways and retake to fit everyone.' : $('storynote').textContent;
  } catch { $('storygo').disabled = !(shot && shot.file); $('storynote').textContent = 'That photo couldn’t be opened. Try another.' }
});
root.addEventListener('focusin', ev => { const t = ev.target; if (t.id === 'gtitle0') { hinting = true; patchTitle(t) } else if (t.tagName === 'INPUT' && hinting) { hinting = false; const x = root.querySelector('.ideas'); if (x) x.hidden = true } });
/* swipe sideways for the round before or after; not from the screen edge (that's the phone's own gesture) or over something that scrolls sideways */
let sw = null;
app.addEventListener('touchstart', ev => { const t = ev.touches[0]; sw = ui.view === 'board' && ui.part !== 'game' && ev.touches.length === 1 && t.clientX > 28 && t.clientX < innerWidth - 28 && !ev.target.closest('.scroll,input,#chart,#ends,.more') ? {x: t.clientX, y: t.clientY, t: Date.now()} : null }, {passive: true});
app.addEventListener('touchend', ev => { if (!sw) return; const t = ev.changedTouches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y, quick = Date.now() - sw.t < 700; sw = null; if (quick && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) act.step({dataset: {d: dx < 0 ? 1 : -1}}) }, {passive: true});
app.addEventListener('toggle', ev => { const k = ev.target.dataset.d; if (k) ev.target.open ? open.add(k) : open.delete(k) }, true);
let typed = null;
root.addEventListener('input', ev => {
  const t = ev.target;
  if (t.dataset.nm) { const ps = ui.setup.players, p = ps[+t.dataset.nm]; p.name = t.value; delete p.same; $('ren').innerHTML = renHTML();
    /* their usual colour follows the name, unless someone has it or they've already picked */
    const f = p.auto ? favourite(p.name) : null, o = f != null && ps.find(q => q !== p && q.c === f);
    if (f != null && f !== p.c && (!o || o.auto)) { if (o) o.c = p.c; p.c = f; app.querySelectorAll('.me').forEach((b, i) => { b.innerHTML = Goose.run(COL[ps[i].c]); b.style.setProperty('--me', COL[ps[i].c]); b.setAttribute('aria-label', `Colour for player ${i + 1}: ${HUES[ps[i].c]}`) }) } }
  else if (t.id === 'gtitle0') { ui.setup.title = t.value; patchTitle(t) }
  else if (t.id === 'gtitle') { if (naming) naming.v = t.value; patchTitle(t) }
  else if (t.id === 'target') { ui.setup.target = t.value; app.querySelectorAll('[data-a=goal]').forEach(b => { const on = b.dataset.n === t.value; b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', on) }) }
  else if (t.id === 'dplays') ui.setup.dealerPlays = t.checked;
  else if (t.id === 'brutal') ui.setup.brutal = t.checked;
  else if (t.id === 'man') {
    if (!cur() || !D()) return calm();
    const g = cur(), d = D(); if (typed !== t) { typed = t; markHand(d, d.p, 'total') }
    const e = Object.assign(blank(), d.e[d.p]), v = t.value.trim().replace('−', '-'), ok = (g.brutal ? /^-?\d{1,4}$/ : /^\d{1,4}$/).test(v);
    e.man = ok ? Number(v) : null; if (ok) e.bust = false; e.t = Date.now(); d.e[d.p] = e; sendLive();
    patchEntry(); if (v && !ok && v !== '-') $('sub').textContent = 'Enter a whole number.';
  }
  keep();
});
root.addEventListener('keydown', ev => { if (ev.isComposing) return; if (ev.target.id === 'gtitle') { if (ev.key === 'Enter' || ev.key === 'Escape') ev.preventDefault(); if (ev.key === 'Enter') act.named(); if (ev.key === 'Escape') act.unname() } else if (ev.key === 'Enter' && ev.target.id === 'gtitle0') ev.target.blur(); else if (ev.key === 'Enter' && ev.target.id === 'man') { const d = D(); if (touched(d.e[d.p]) && nextUp(cur(), d)) act.next(); else ev.target.blur() } });
app.addEventListener('change', ev => { if (ev.target.id === 'together') { ui.book = {...ui.book, together: ev.target.checked}; keep(); render() } if (ev.target.id === 'man') setTimeout(() => { if (document.activeElement.id !== 'man' && $('man')) render() }, 250); if (ev.target.id === 'photo' && ev.target.files[0] && photo !== 'busy') readPhoto(ev.target.files[0]) });

/* ---- boot ---- */
function patchEntry() {
  const g = cur(), d = D(), s = scores(g, ents(d)), e = Object.assign(blank(), d.e[d.p]);
  $('sc').textContent = neg(s[d.p]); $('sub').textContent = sub(g, e); $('nest').innerHTML = trayHTML(g, e, false); $('chips').innerHTML = chipsHTML(g, d, s); $('tot').textContent = leftHTML(g, d, s); $('foot').innerHTML = footHTML(g, d); $('warn').innerHTML = warnHTML(g, d);
}
/* redraw after news from another device, without disturbing someone who is typing */
function calm() {
  const f = document.activeElement, typing = f && f.id === 'man'; if (f && f.id === 'gtitle' && cur()) return; adopt();
  if (ui.view === 'setup') { if ($('join') && ui.setup) $('join').innerHTML = joinHTML(); return }
  if (ui.view === 'entry' && !(cur() && D())) { render(); return toast('That deal was saved or closed on another device.') }
  if (typing && !D().live) return patchEntry();
  render();
}
async function boot(data) {
  ui = Object.assign(ui, data && data.ui || ls.get('ui', {})); { const v = location.hash && placed(); if (v && HASH[v] !== HASH[ui.view]) ui.view = v }
  const od = ui.draft; ui.drafts = ui.drafts || {}; if (od && !od.rid && !ui.drafts[od.gid]) ui.drafts[od.gid] = od; delete ui.draft; // drafts saved by the earlier version
  const ready = () => { const f = !loaded; loaded = true; if (f) render(); else calm() };
  const local = () => { note(LOCAL); ready() };
  const use = async n => { try { return window.claude && claude.use ? await claude.use(n) : null } catch { return null } };
  use('downloads').then(x => { dl = x; if (x && loaded) calm() });
  use('sample').then(async x => { if (x) { ask = x; if (loaded) calm() } if (x) try { if ((await x.limits()).images) { sample = x; if (loaded) calm() } } catch {} });
  const timer = setTimeout(local, 10000), d = await use('db');
  if (!d) { clearTimeout(timer); return local() }
  d.collection('games').onSnapshot(q => {
    if (q.metadata.fromCache) return;
    clearTimeout(timer);
    const g0 = loaded && cur(), l0 = g0 && legs(g0), end0 = l0 && l0[l0.length - 1].id === g0.id && status(g0).over;
    remote = Object.fromEntries(q.docs.map(x => [x.id, x.data()]));
    if (end0 && cur() && ui.view === 'board') { const l1 = legs(cur()); if (l1.length > l0.length) { ui.gid = l1[l1.length - 1].id; ui.part = 'round' } }
    if (g0 && !cur() && !gone.has(g0.id)) { if (ui.view === 'entry' || ui.view === 'board') ui.view = 'start'; toast('That game or round was removed on another device.'); const q = running(); if (q) ui.gid = q[q.length - 1].id }
    if (!db) { db = d; note(''); Object.keys(dirty).forEach(push) }
    ready();
  }, () => { clearTimeout(timer); db = null; local() });
  d.collection('live').onSnapshot(q => {
    if (q.metadata.fromCache) return;
    const was = round(); lives = Object.fromEntries(q.docs.map(x => [x.id, x.data()]));
    if (loaded) { adopt(); if (round() !== was) calm() }
  }, () => {});
}
const hot = window.claude && claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => ({ui}));
if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
}
