/* Rules, scoring, deck counting and turn order. No page code in here. */
const F7 = (() => {
  const MODS = [2, 4, 6, 8, 10];
  const ACTS = { j1: 'Just One More', f4: 'Flip Four', steal: 'Steal', swap: 'Swap', disc: 'Discard' };
  const blank = () => ({ nums: [], mods: [], half: false, bust: false, man: null, atk: null, stay: false, lucky: false, unl: false, by: null, lost: [] });
  const seats = g => g.players.filter(p => !p.out);
  /* d.sit is the dealer when they only deal; they take no cards and no score */
  const table = (g, d) => seats(g).filter(p => p.id !== d.sit);
  const ents = d => { if (!d.sit) return d.e; const { [d.sit]: _, ...e } = d.e; return e; };
  const sum = a => a.reduce((x, y) => x + y, 0);
  const cnt = (a, v) => a.filter(x => x === v).length;

  /* ---- scoring ---- */
  const isF7 = e => !!e && !e.bust && e.man == null && e.nums.length >= 7;
  function base(e, brutal) {
    if (!e) return 0;
    if (e.man != null) return e.man;
    const minus = sum(e.mods);
    if (e.bust) return brutal ? 0 - minus : 0;
    const f = isF7(e);
    if (e.nums.includes(0) && !f) return 0;
    let s = sum(e.nums);
    if (e.half) s = Math.floor(s / 2);
    s -= minus;
    if (!brutal) s = Math.max(0, s);
    if (f && !(brutal && e.atk)) s += 15;
    return s;
  }
  function scores(g, ents) {
    const r = {};
    for (const p of g.players) r[p.id] = base(ents[p.id], g.brutal);
    if (g.brutal) for (const p of g.players) { const e = ents[p.id]; if (isF7(e) && e.atk && e.atk in r) r[e.atk] -= 15; }
    return r;
  }
  /* running totals after each round, starting with all zeros */
  function history(g) {
    const t = Object.fromEntries(g.players.map(p => [p.id, 0])), out = [{ ...t }];
    for (const r of g.rounds) { const s = scores(g, r.e); for (const k in s) t[k] += s[k]; out.push({ ...t }); }
    return out;
  }
  function status(g) {
    const t = history(g).pop(), max = Math.max(...Object.values(t)), top = g.players.filter(p => t[p.id] === max);
    return { t, max, top, over: max >= g.target && top.length === 1, tied: max >= g.target && top.length > 1 };
  }

  /* ---- cards. Codes: n0..n13, L = Lucky 13, U = Unlucky 7, m2..m10, h = halve ---- */
  function cards(e) {
    let l = e.lucky, u = e.unl;
    const out = e.nums.map(n => n === 13 && l ? (l = false, 'L') : n === 7 && u ? (u = false, 'U') : 'n' + n);
    return [...out, ...e.mods.map(m => 'm' + m), ...(e.half ? ['h'] : [])];
  }
  const label = c => c === 'L' ? 'Lucky 13' : c === 'U' ? 'Unlucky 7' : c === 'h' ? '÷2' : c[0] === 'm' ? '−' + c.slice(1) : c.slice(1);
  function give(e, c) {
    if (c === 'U') { e.lost.push(...cards(e)); Object.assign(e, { nums: [7], mods: [], half: false, lucky: false, unl: true }); return; }
    if (c === 'h') { e.half = true; return; }
    if (c[0] === 'm') { e.mods.push(+c.slice(1)); return; }
    if (c === 'L') { e.lucky = true; e.nums.push(13); if (cnt(e.nums, 13) > 2) { e.nums.pop(); e.bust = true; e.by = 13; } return; }
    const n = +c.slice(1), h = cnt(e.nums, n);
    if (h && !(n === 13 && h === 1 && e.lucky)) { e.bust = true; e.by = n; return; }
    e.nums.push(n);
  }
  function take(e, c) {
    if (c === 'h') { e.half = false; return; }
    const m = c[0] === 'm', a = m ? e.mods : e.nums, v = c === 'L' ? 13 : c === 'U' ? 7 : +c.slice(1), i = a.lastIndexOf(v);
    if (i >= 0) a.splice(i, 1);
    if (c === 'L') e.lucky = false;
    if (c === 'U') e.unl = false;
  }

  /* ---- deck counting ---- */
  function deck(g, d) {
    const k = Math.max(1, Math.ceil(g.players.length / 18));
    const full = [1, ...Array.from({ length: 13 }, (_, i) => i + 1)].map(x => x * k);
    const o = { full, n: [...full], U: k, L: k, mod: 6 * k, act: 10 * k, typed: false };
    const see = c => {
      if (c === 'h' || c[0] === 'm') { o.mod--; return; }
      if (c === 'U') { o.U--; o.n[7]--; return; }
      if (c === 'L') { o.L--; o.n[13]--; return; }
      o.n[+c.slice(1)]--;
    };
    const hand = e => { if (!e) return; if (e.man != null) o.typed = true; cards(e).forEach(see); (e.lost || []).forEach(see); if (e.by != null) see('n' + e.by); };
    for (const r of [...g.rounds.slice(d && d.shuf ? g.rounds.length : Math.max(0, g.rounds.map(r => !!r.shuf).lastIndexOf(true))), ...(d ? [{ e: ents(d), a: d.acts, x: d.x }] : [])]) {
      Object.values(r.e).forEach(hand); (r.x || []).forEach(see); o.act -= r.a || 0;
    }
    /* more of a card seen than exists: the deck must have been reshuffled */
    o.odd = o.n.some(x => x < 0) || o.U < 0 || o.L < 0 || o.mod < 0 || o.act < 0 || o.n[7] < o.U || o.n[13] < o.L;
    o.n = o.n.map(x => Math.max(0, x));
    for (const f of ['U', 'L', 'mod', 'act']) o[f] = Math.max(0, o[f]);
    o.U = Math.min(o.U, o.n[7]); o.L = Math.min(o.L, o.n[13]);
    o.left = sum(o.n) + o.mod + o.act;
    return o;
  }
  /* what one more card does to this hand; minus and action cards count as no change */
  function flip(e, k, brutal) {
    if (!k.left) return null;
    const now = base(e, brutal);
    let bust = 0, f7 = 0, ev = (k.mod + k.act) * now;
    const go = (c, w) => { if (!w) return; const x = JSON.parse(JSON.stringify(e)); give(x, c); if (x.bust) bust += w; if (isF7(x)) f7 += w; ev += w * base(x, brutal); };
    k.n.forEach((c, n) => go('n' + n, c - (n === 7 ? k.U : n === 13 ? k.L : 0)));
    go('U', k.U); go('L', k.L);
    return { bust: bust / k.left, f7: f7 / k.left, ev: ev / k.left, now, must: e.nums.includes(0) };
  }

  /* ---- chance of winning, by playing the rest of the game many times ---- */
  let pool = null;
  function rounds() {
    if (pool) return pool;
    const full = [0, 0]; full.length = 0; full.push(0);
    for (let n = 1; n < 14; n++) for (let i = 0; i < n; i++) full.push(n);
    pool = [];
    for (let i = 0; i < 3000; i++) {
      const held = new Set(); let s = 0, risk = 0;
      for (;;) {
        const n = full[Math.random() * full.length | 0];
        if (held.has(n)) { s = 0; break; }
        held.add(n); s += n; risk += Math.max(1, n) - 1;
        if (held.size === 7) { s += 15; break; }
        const p = risk / 92;
        if (!held.has(0) && p * s > (1 - p) * 8) break;
      }
      pool.push(held.has(0) && held.size < 7 ? 0 : s);
    }
    return pool;
  }
  const memo = new Map();
  function chances(g) {
    const key = g.id + g.up; if (memo.has(key)) return memo.get(key);
    const all = rounds(), t0 = status(g).t, ids = seats(g).map(p => p.id), win = ids.map(() => 0), N = 1500;
    const own = ids.map(id => g.rounds.filter(r => r.e[id]).map(r => scores(g, r.e)[id]));
    for (let i = 0; i < N; i++) {
      const t = ids.map(id => t0[id]);
      const first = ids.indexOf(dealer(g));
      for (let r = 0; r < 80; r++) {
        for (let j = 0; j < t.length; j++) { if (!g.dealerPlays && j === (first + r) % t.length) continue; const o = own[j], a = Math.random() < o.length / (o.length + 8) ? o : all; t[j] += a[Math.random() * a.length | 0]; }
        const m = Math.max(...t);
        if (m >= g.target && t.filter(x => x === m).length === 1) break;
      }
      win[t.indexOf(Math.max(...t))]++;
    }
    const out = Object.fromEntries(ids.map((id, j) => [id, win[j] / N]));
    memo.set(key, out); return out;
  }

  /* ---- card-by-card play. d is the round being played ---- */
  const inPlay = e => !e.bust && !e.stay;
  const after = (g, id) => { const a = g.players, i = a.findIndex(p => p.id === id); for (let k = 1; k <= a.length; k++) { const p = a[(i + k + a.length) % a.length]; if (!p.out) return p.id } return id };
  function dealer(g) {
    if (g.players.some(p => p.id === g.dealer && !p.out)) return g.dealer;
    const n = g.rounds.length; if (!n) return seats(g)[0].id;
    return after(g, g.rounds[n - 1].dealer || g.players[(n - 1) % g.players.length].id);
  }
  const firstPlayer = g => after(g, dealer(g));
  function fill(g, d) { for (const p of g.players) d.e[p.id] = Object.assign(blank(), d.e[p.id]); }
  function begin(g, d) {
    fill(g, d);
    Object.assign(d, { turn: d.turn || firstPlayer(g), dealt: d.dealt || Object.fromEntries(g.players.filter(p => d.e[p.id].nums.length).map(p => [p.id, true])), force: d.force || null, later: d.later || [], ask: d.ask || null, acts: d.acts || 0, x: d.x || [] });
    settle(g, d);
  }
  const over = (g, d) => table(g, d).some(p => isF7(d.e[p.id])) || !table(g, d).some(p => inPlay(d.e[p.id]));
  /* after hands were corrected by hand: make sure the turn sits with someone who can play */
  function settle(g, d) {
    d.over = !d.ask && !d.force && !d.later.length && over(g, d);
    if (table(g, d).some(p => isF7(d.e[p.id]))) { d.over = true; d.ask = d.force = null; d.later = []; }
    if (!d.over && !d.ask && !d.force && !(d.e[d.turn] && inPlay(d.e[d.turn]) && table(g, d).some(p => p.id === d.turn))) advance(g, d);
  }
  function advance(g, d) {
    if (d.turn !== d.sit) d.dealt[d.turn] = true;
    if (over(g, d)) { d.over = true; return; }
    do d.turn = after(g, d.turn); while (d.turn === d.sit || !inPlay(d.e[d.turn]));
  }
  const who = d => d.force ? d.force.p : d.turn;
  const dealing = (g, d) => !d.dealt[d.turn];
  const targets = (g, d) => table(g, d).filter(p => !d.e[p.id].bust || (g.brutal && d.ask && !(d.ask.k in ACTS)));
  function step(g, d) {
    if (table(g, d).some(p => isF7(d.e[p.id]))) { d.over = true; d.ask = d.force = null; d.later = []; return; }
    d.later = d.later.filter(x => !d.e[x.by].bust);
    if (d.later.length) { ask(g, d, d.later.shift()); return; }
    advance(g, d);
  }
  function ask(g, d, a) {
    d.ask = a;
    const t = targets(g, d);
    if (t.length === 1 && !['steal', 'swap', 'disc'].includes(a.k)) choose(g, d, t[0].id);
  }
  function counted(g, d) {
    const f = d.force;
    if (table(g, d).some(p => isF7(d.e[p.id]))) return step(g, d);
    if (f) {
      f.n--;
      if (!d.e[f.p].bust && f.n > 0) return;
      if (f.stay && !d.e[f.p].bust) d.e[f.p].stay = true;
      d.force = null;
    }
    step(g, d);
  }
  /* a card is turned over for the player whose go it is: a number code, m/h, or an action key */
  function draw(g, d, c) {
    const p = who(d), e = d.e[p];
    if (c in ACTS) d.acts++;
    if (c in ACTS || c === 'h' || c[0] === 'm') {
      if (d.force) { d.later.push({ k: c, by: p }); counted(g, d); } else ask(g, d, { k: c, by: p });
      return;
    }
    if (c === 'U') { for (const x of d.later) if (x.by === p && !(x.k in ACTS)) d.x.push(x.k); d.later = d.later.filter(x => x.by !== p); }
    give(e, c); counted(g, d);
  }
  function stay(g, d) { d.e[d.turn].stay = true; advance(g, d); }
  /* answer the open question: a player for minus cards, Flip Four and Just One More */
  function choose(g, d, id) {
    const a = d.ask; d.ask = null;
    if (a.k === 'f4') d.force = { p: id, n: 4 };
    else if (a.k === 'j1') d.force = { p: id, n: 1, stay: true };
    else { give(d.e[id], a.k); step(g, d); }
  }
  /* ...or cards, as [{p,c}], for Steal, Swap and Discard; none means no effect */
  function move(g, d, sel) {
    const a = d.ask; d.ask = null;
    if (sel.length) {
      if (a.k === 'steal') { take(d.e[sel[0].p], sel[0].c); give(d.e[a.by], sel[0].c); }
      if (a.k === 'disc') { take(d.e[sel[0].p], sel[0].c); d.x.push(sel[0].c); }
      if (a.k === 'swap') { const [x, y] = sel; take(d.e[x.p], x.c); take(d.e[y.p], y.c); give(d.e[x.p], y.c); give(d.e[y.p], x.c); }
    }
    step(g, d);
  }
  /* points still needed to win: up to the target, or past whoever is already on or over it */
  function need(g, t, id) { const top = Math.max(...Object.entries(t).filter(([k]) => k !== id).map(x => x[1])); return Math.max(0, Math.max(g.target, top + 1) - t[id]); }
  /* chance of getting to n in one deal by flipping until you're there: a fresh deck, number cards only */
  const tried = new Map();
  function push(n) {
    if (tried.has(n)) return tried.get(n);
    const full = [0]; for (let v = 1; v < 14; v++) for (let i = 0; i < v; i++) full.push(v);
    const N = 6000; let ok = 0;
    for (let g = 0; g < N; g++) {
      const d = full.slice(), held = new Set(); let t = 0;
      for (let left = d.length; ;) {
        const i = Math.random() * left | 0, v = d[i]; d[i] = d[--left];
        if (held.has(v)) break;
        held.add(v); t += v;
        if (held.size === 7) { if (t + 15 >= n) ok++; break; }
        if (t >= n && !held.has(0)) { ok++; break; }
      }
    }
    tried.set(n, ok / N); return ok / N;
  }
  /* the fewest different number cards worth exactly n, trimmed from the low end; seven of them bring 15 more. null when no hand is big enough */
  function handFor(n) {
    for (let k = 1; k <= 7; k++) {
      const goal = k === 7 ? n - 15 : n, h = Array.from({ length: k }, (_, i) => 13 - i); let over = sum(h) - goal; if (over < 0) continue;
      for (let i = k - 1; i >= 0 && over > 0; i--) { const cut = Math.min(over, h[i] - (k - i)); h[i] -= cut; over -= cut; }
      return h;
    }
    return null;
  }
  return { need, push, handFor, ents, table, seats, after, dealer, MODS, ACTS, blank, isF7, base, scores, history, status, cards, label, give, take, deck, flip, chances, begin, settle, who, dealing, targets, draw, stay, choose, move, firstPlayer, inPlay };
})();
if (typeof module !== 'undefined') module.exports = F7;
