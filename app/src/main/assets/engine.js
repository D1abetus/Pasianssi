/* Pure game rules for Klondike, Spider and FreeCell. No DOM access. */
(function (root) {
  'use strict';

  // A card is the integer id * 2 + faceUp, where id = deck * 52 + suit * 13 + rank.
  // Suits: 0 spades, 1 hearts, 2 clubs, 3 diamonds. Ranks: 0 (ace) to 12 (king).
  const up = c => (c & 1) === 1;
  const id = c => c >> 1;
  const suit = c => Math.floor(((c >> 1) % 52) / 13);
  const rank = c => (c >> 1) % 13;
  const red = c => suit(c) % 2 === 1;
  const top = p => p[p.length - 1];

  const VARIANTS = {
    'klondike-1': { mode: 'klondike', draw: 1 },
    'klondike-3': { mode: 'klondike', draw: 3 },
    'spider-1': { mode: 'spider', suits: 1 },
    'spider-2': { mode: 'spider', suits: 2 },
    'spider-4': { mode: 'spider', suits: 4 },
    'freecell': { mode: 'freecell' }
  };

  // Pile names: t0.. tableau, f0.. foundations, c0..c3 free cells, s stock, w waste.
  function shuffled(ids, rng) {
    const a = ids.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function deal(variant, rng) {
    const v = VARIANTS[variant];
    const s = { variant, piles: {} };
    const p = s.piles;
    const ids = [];
    if (v.mode === 'spider') {
      const suits = v.suits === 1 ? [0] : v.suits === 2 ? [0, 1] : [0, 1, 2, 3];
      const copies = 8 / suits.length;
      for (const su of suits)
        for (let n = 0; n < copies; n++)
          for (let r = 0; r < 13; r++) ids.push(n * 52 + su * 13 + r);
    } else {
      for (let i = 0; i < 52; i++) ids.push(i);
    }
    const deck = shuffled(ids, rng || Math.random).map(i => i * 2);

    if (v.mode === 'klondike') {
      for (let i = 0; i < 7; i++) {
        p['t' + i] = deck.splice(0, i + 1);
        p['t' + i][i] |= 1;
      }
      for (let i = 0; i < 4; i++) p['f' + i] = [];
      p.s = deck;
      p.w = [];
    } else if (v.mode === 'spider') {
      for (let i = 0; i < 10; i++) {
        const n = i < 4 ? 6 : 5;
        p['t' + i] = deck.splice(0, n);
        p['t' + i][n - 1] |= 1;
      }
      for (let i = 0; i < 8; i++) p['f' + i] = [];
      p.s = deck;
    } else {
      for (let i = 0; i < 8; i++) p['t' + i] = deck.splice(0, i < 4 ? 7 : 6).map(c => c | 1);
      for (let i = 0; i < 4; i++) { p['f' + i] = []; p['c' + i] = []; }
    }
    return s;
  }

  const mode = s => VARIANTS[s.variant].mode;
  const clone = s => {
    const piles = {};
    for (const k in s.piles) piles[k] = s.piles[k].slice();
    return { variant: s.variant, piles };
  };
  const names = (s, kind) => Object.keys(s.piles).filter(k => k[0] === kind);

  // Does the pair (lower card a, card b resting on it) form a movable sequence?
  function linked(m, a, b) {
    if (!up(a) || !up(b) || rank(a) !== rank(b) + 1) return false;
    return m === 'spider' ? suit(a) === suit(b) : red(a) !== red(b);
  }

  // First index of the longest movable run at the end of a tableau pile.
  function runStart(s, name) {
    const p = s.piles[name], m = mode(s);
    let i = p.length - 1;
    while (i > 0 && linked(m, p[i - 1], p[i])) i--;
    return i;
  }

  function canPick(s, from, idx) {
    const p = s.piles[from];
    if (idx < 0 || idx >= p.length || !up(p[idx])) return false;
    if (from[0] === 't') return idx >= runStart(s, from);
    if (from[0] === 'f') return mode(s) === 'klondike' && idx === p.length - 1;
    if (from[0] === 's') return false;
    return idx === p.length - 1;
  }

  // FreeCell: how many cards can travel together to the target pile.
  function capacity(s, to) {
    const cells = names(s, 'c').filter(k => !s.piles[k].length).length;
    const cols = names(s, 't').filter(k => k !== to && !s.piles[k].length).length;
    return (cells + 1) * Math.pow(2, cols);
  }

  function canMove(s, from, idx, to) {
    if (from === to || !canPick(s, from, idx)) return false;
    const m = mode(s), src = s.piles[from], dst = s.piles[to];
    const card = src[idx], n = src.length - idx;
    if (to[0] === 'f') {
      if (m === 'spider' || n !== 1 || from[0] === 'f') return false;
      return +to[1] === suit(card) && dst.length === rank(card);
    }
    if (to[0] === 'c') return n === 1 && !dst.length;
    if (to[0] !== 't') return false;
    if (m === 'freecell' && n > capacity(s, to)) return false;
    if (!dst.length) return m !== 'klondike' || rank(card) === 12;
    const t = top(dst);
    return up(t) && rank(t) === rank(card) + 1 && (m === 'spider' || red(t) !== red(card));
  }

  function settle(s) {
    // Collect finished Spider runs and turn over newly exposed cards.
    const m = mode(s);
    if (m === 'freecell') return;
    for (const k of names(s, 't')) {
      const p = s.piles[k];
      if (m === 'spider' && p.length >= 13 && rank(top(p)) === 0 && p.length - runStart(s, k) === 13) {
        const slot = names(s, 'f').find(f => !s.piles[f].length);
        s.piles[slot] = p.splice(p.length - 13, 13);
      }
      if (p.length && !up(top(p))) p[p.length - 1] |= 1;
    }
  }

  // All actions return a new state, or null when the action is not allowed.
  function move(s, from, idx, to) {
    if (!canMove(s, from, idx, to)) return null;
    const n = clone(s);
    n.piles[to].push(...n.piles[from].splice(idx));
    settle(n);
    return n;
  }

  // Returns a state, null, or the string 'empty-column' for Spider's dealing rule.
  function draw(s) {
    const m = mode(s);
    if (m === 'freecell') return null;
    if (m === 'spider') {
      if (!s.piles.s.length) return null;
      const cols = names(s, 't');
      const total = cols.reduce((a, k) => a + s.piles[k].length, 0);
      if (total >= cols.length && cols.some(k => !s.piles[k].length)) return 'empty-column';
      const n = clone(s);
      for (const k of cols) n.piles[k].push(n.piles.s.pop() | 1);
      settle(n);
      return n;
    }
    const n = clone(s), p = n.piles;
    if (p.s.length) {
      for (let i = 0; i < VARIANTS[s.variant].draw && p.s.length; i++) p.w.push(p.s.pop() | 1);
    } else if (p.w.length) {
      p.s = p.w.reverse().map(c => c & ~1);
      p.w = [];
    } else return null;
    return n;
  }

  function isWon(s) {
    const n = names(s, 'f').reduce((a, k) => a + s.piles[k].length, 0);
    return n === (mode(s) === 'spider' ? 104 : 52);
  }

  // Best destination when the player taps a card.
  function autoTarget(s, from, idx) {
    if (!canPick(s, from, idx)) return null;
    const src = s.piles[from], card = src[idx], m = mode(s);
    if (from[0] !== 'f') {
      const f = names(s, 'f').find(k => canMove(s, from, idx, k));
      if (f) return f;
    }
    const cols = names(s, 't').filter(k => canMove(s, from, idx, k));
    const full = cols.filter(k => s.piles[k].length);
    if (m === 'spider') full.sort((a, b) =>
      (suit(top(s.piles[b])) === suit(card)) - (suit(top(s.piles[a])) === suit(card)));
    if (full.length) return full[0];
    // Moving a whole column to another empty column achieves nothing.
    if (cols.length && !(from[0] === 't' && idx === 0)) return cols[0];
    if (from[0] === 'c') return null;
    return names(s, 'c').find(k => canMove(s, from, idx, k)) || null;
  }

  // Next foundation move for the finishing run, or null.
  function foundationMove(s) {
    for (const k of Object.keys(s.piles)) {
      if (k[0] === 'f' || k[0] === 's' || !s.piles[k].length) continue;
      const idx = s.piles[k].length - 1;
      const to = 'f' + suit(s.piles[k][idx]);
      if (canMove(s, k, idx, to)) return { type: 'move', from: k, idx, to };
    }
    return null;
  }

  function finishStep(s) {
    return foundationMove(s) || (mode(s) === 'klondike' && draw(s) ? { type: 'draw' } : null);
  }

  // True when the rest of the game plays itself.
  function canFinish(s) {
    if (mode(s) === 'spider' || isWon(s)) return false;
    if (names(s, 't').some(k => s.piles[k].some(c => !up(c)))) return false;
    let idle = 0;
    while (!isWon(s)) {
      const m = finishStep(s);
      if (!m) return false;
      idle = m.type === 'draw' ? idle + 1 : 0;
      if (idle > 60) return false;
      s = apply(s, m);
    }
    return true;
  }

  function apply(s, m) {
    if (m.type === 'draw') { const n = draw(s); return typeof n === 'string' ? null : n; }
    return move(s, m.from, m.idx, m.to);
  }

  /* ---------- Hints ---------- */

  function safeFoundation(s, card) {
    const r = rank(card);
    if (r <= 1) return true;
    const others = red(card) ? [0, 2] : [1, 3];
    return others.every(o => s.piles['f' + o].length >= r);
  }

  const positionKey = s => JSON.stringify(s.piles);

  function klondikeHint(s) {
    const mv = (from, idx, to) => ({ type: 'move', from, idx, to });
    const cols = names(s, 't'), sources = cols.concat('w').filter(k => s.piles[k].length);
    const toF = sources.map(k => mv(k, s.piles[k].length - 1, 'f' + suit(top(s.piles[k]))))
      .filter(m => canMove(s, m.from, m.idx, m.to));
    const safe = toF.find(m => safeFoundation(s, top(s.piles[m.from])));
    if (safe) return safe;

    const kingWaiting = sources.some(k => {
      const p = s.piles[k];
      if (k === 'w') return rank(top(p)) === 12;
      const i = p.findIndex(up);
      return i > 0 && rank(p[i]) === 12;
    });
    let best = null, depth = -1;
    for (const k of cols) {
      const p = s.piles[k], i = p.findIndex(up);
      if (i < 0 || (i === 0 && (!kingWaiting || rank(p[0]) === 12))) continue;
      const to = cols.find(t => canMove(s, k, i, t));
      if (to && i > depth) { best = mv(k, i, to); depth = i; }
    }
    if (best) return best;
    if (s.piles.w.length) {
      const i = s.piles.w.length - 1;
      const to = cols.find(t => canMove(s, 'w', i, t));
      if (to) return mv('w', i, to);
    }
    if (toF.length) return toF[0];
    // Move part of a run when that frees a card for the foundation.
    for (const k of cols) {
      const p = s.piles[k];
      for (let i = p.findIndex(up) + 1; i > 0 && i < p.length; i++) {
        const c = p[i - 1];
        if (s.piles['f' + suit(c)].length !== rank(c)) continue;
        const to = cols.find(t => s.piles[t].length && canMove(s, k, i, t));
        if (to) return mv(k, i, to);
      }
    }
    // Draw only if some card in the stock cycle can actually be played.
    let n = s;
    for (let i = 0; i < 60; i++) {
      n = draw(n);
      if (!n) return null;
      if (!n.piles.w.length) continue;
      const i2 = n.piles.w.length - 1;
      if (cols.some(t => canMove(n, 'w', i2, t)) || canMove(n, 'w', i2, 'f' + suit(top(n.piles.w))))
        return { type: 'draw' };
    }
    return null;
  }

  function spiderHint(s, visited) {
    // Never lead the player back to a position already seen in this game.
    const fresh = m => !visited || !visited.has(positionKey(apply(s, m)));
    const cols = names(s, 't');
    // A run resting on a card one higher is already well placed; others are worth moving away.
    const settled = (k, st) => {
      const from = st && st.piles ? st : s;
      const p = from.piles[k], i = runStart(from, k);
      return i <= 0 || (up(p[i - 1]) && rank(p[i - 1]) === rank(p[i]) + 1);
    };
    const allSettled = cols.every(settled);
    const hasEmpty = cols.some(k => !s.piles[k].length);
    const mustSplit = s.piles.s.length > 0 && cols.every(k => runStart(s, k) <= 0);
    let best = null, score = 0;
    for (const k of cols) {
      const p = s.piles[k];
      if (!p.length) continue;
      const start = runStart(s, k);
      const below = start > 0 ? p[start - 1] : null;
      const stacked = below !== null && up(below) && rank(below) === rank(p[start]) + 1;
      for (const t of cols) {
        if (!s.piles[t].length || !canMove(s, k, start, t)) continue;
        const d = s.piles[t], same = suit(top(d)) === suit(p[start]);
        if (!same && stacked) continue;
        // Emptying a column only helps when there is something to dig out with it.
        if (start === 0 && allSettled && (!same || mustSplit)) continue;
        if (start === 0 && !same && hasEmpty) continue;
        let v = 10 + rank(p[start]);
        if (same) v += 100 + (d.length - runStart(s, t));
        if (start === 0) v += 60;
        else if (!up(below)) v += 40;
        const m = { type: 'move', from: k, idx: start, to: t };
        if (v > score && fresh(m)) { score = v; best = m; }
      }
    }
    if (best) return best;
    const empty = cols.find(k => !s.piles[k].length);
    if (empty) {
      // Use an empty column to dig: prefer uncovering a face-down card with a short pile above.
      let pick = null, cost = Infinity;
      for (const k of cols) {
        if (settled(k)) continue;
        const p = s.piles[k], start = runStart(s, k), below = p[start - 1];
        const c = p.findIndex(up) + (up(below) ? 20 : 0);
        const m = { type: 'move', from: k, idx: start, to: empty };
        if (c < cost && fresh(m)) { cost = c; pick = m; }
      }
      if (pick) return pick;
      // Dealing needs every column filled, so split a pile if cards remain in the stock.
      if (s.piles.s.length) {
        const splits = cols.filter(k => s.piles[k].length > 1)
          .map(k => ({ type: 'move', from: k, idx: Math.max(1, runStart(s, k)), to: empty }))
          .filter(fresh);
        // Prefer a split that leaves the column behind it in order.
        const tidy = splits.filter(m => settled(m.from, apply(s, m)));
        const pickFrom = tidy.length ? tidy : splits;
        const split = pickFrom.find(m => runStart(s, m.from) > 0) || pickFrom[0];
        if (split) return split;
      }
    }
    const d = draw(s);
    return d && typeof d !== 'string' ? { type: 'draw' } : null;
  }

  // FreeCell: weighted best-first search, so that a hint is a step of a real solution.
  function freecellKey(s) {
    const t = names(s, 't').map(k => s.piles[k].join(',')).sort().join('|');
    const c = names(s, 'c').map(k => s.piles[k][0] || 0).sort().join(',');
    return t + '#' + c;
  }

  function freecellCost(s) {
    let v = 0;
    const next = [0, 1, 2, 3].map(i => s.piles['f' + i].length);
    for (const k in s.piles) {
      const p = s.piles[k];
      if (k[0] === 'c') { if (p.length) v += 1; continue; }
      if (k[0] !== 't') continue;
      if (!p.length) { v -= 1; continue; }
      let min = 99;
      for (let i = 0; i < p.length; i++) {
        const r = rank(p[i]);
        if (r > min) v += 1;                       // sits on top of a lower card
        if (r < min) min = r;
        if (i && !linked('freecell', p[i - 1], p[i])) v += 1;
        if (next[suit(p[i])] === r) v += (p.length - 1 - i) * 0.7; // needed next, but buried
      }
    }
    return v + 2 * (52 - next.reduce((a, b) => a + b, 0));
  }

  function freecellMoves(s) {
    const cols = names(s, 't'), cells = names(s, 'c'), out = [];
    for (const k of cols.concat(cells)) {
      const p = s.piles[k];
      if (!p.length) continue;
      const last = p.length - 1, f = 'f' + suit(p[last]);
      if (canMove(s, k, last, f)) {
        const m = { type: 'move', from: k, idx: last, to: f };
        if (safeFoundation(s, p[last])) return [m];
        out.push(m);
      }
      let emptyDone = false;
      const lo = k[0] === 't' ? runStart(s, k) : last;
      for (const t of cols) {
        const e = !s.piles[t].length;
        if (t === k || (e && (emptyDone || (k[0] === 't' && lo === 0 && p.length === last - lo + 1 && lo === last)))) continue;
        for (let i = lo; i <= last; i++) {
          if (e && k[0] === 't' && i === 0) continue;
          if (canMove(s, k, i, t)) { out.push({ type: 'move', from: k, idx: i, to: t }); break; }
        }
        if (e) emptyDone = true;
      }
      if (k[0] === 't') {
        const c = cells.find(x => !s.piles[x].length);
        if (c) out.push({ type: 'move', from: k, idx: last, to: c });
      }
    }
    return out;
  }

  function solveFreecell(s, ms) {
    const end = Date.now() + (ms || 1500);
    const heap = [], seen = new Set([freecellKey(s)]);
    const push = n => {
      let i = heap.push(n) - 1;
      while (i) {
        const q = (i - 1) >> 1;
        if (heap[q].v <= heap[i].v) break;
        [heap[q], heap[i]] = [heap[i], heap[q]]; i = q;
      }
    };
    const pop = () => {
      const r = heap[0], l = heap.pop();
      if (heap.length) {
        heap[0] = l;
        for (let i = 0; ;) {
          let c = 2 * i + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1].v < heap[c].v) c++;
          if (heap[i].v <= heap[c].v) break;
          [heap[c], heap[i]] = [heap[i], heap[c]]; i = c;
        }
      }
      return r;
    };
    push({ s, g: 0, v: freecellCost(s), prev: null, m: null });
    while (heap.length && Date.now() < end) {
      const n = pop();
      if (isWon(n.s)) {
        const path = [];
        for (let x = n; x.prev; x = x.prev) path.push(x.m);
        return path.reverse();
      }
      for (const m of freecellMoves(n.s)) {
        const t = move(n.s, m.from, m.idx, m.to);
        const key = freecellKey(t);
        if (seen.has(key)) continue;
        seen.add(key);
        push({ s: t, g: n.g + 1, v: freecellCost(t) + 0.15 * (n.g + 1), prev: n, m });
      }
    }
    return null;
  }

  const plan = new Map(); // exact position -> next move of a found solution
  function freecellHint(s, ms) {
    const known = plan.get(positionKey(s));
    if (known) return known;
    const path = solveFreecell(s, ms);
    if (path) {
      plan.clear();
      let x = s;
      for (const m of path) { plan.set(positionKey(x), m); x = move(x, m.from, m.idx, m.to); }
      return path[0] || null;
    }
    let best = null, v = Infinity;
    for (const m of freecellMoves(s)) {
      const c = freecellCost(move(s, m.from, m.idx, m.to));
      if (c < v) { v = c; best = m; }
    }
    return best;
  }

  // visited: optional Set of positionKey values for positions already played through.
  function hint(s, ms, visited) {
    const m = mode(s);
    return m === 'klondike' ? klondikeHint(s) : m === 'spider' ? spiderHint(s, visited) : freecellHint(s, ms);
  }

  root.Engine = {
    VARIANTS, deal, mode, canPick, canMove, move, draw, isWon, autoTarget, finishStep, canFinish,
    apply, hint, positionKey, solveFreecell, up, id, suit, rank, red
  };
})(typeof module !== 'undefined' ? module.exports : window);
