(function () {
  'use strict';
  const E = window.Engine, $ = id => document.getElementById(id);
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const MODES = { klondike: ['klondike-1', 'klondike-3'], spider: ['spider-1', 'spider-2', 'spider-4'], freecell: ['freecell'] };
  const HINT_COOLDOWN = 30; // seconds
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Storage: Android bridge, or localStorage in a desktop browser ---------- */
  const store = {
    get(k, d) {
      try {
        const v = window.Android ? Android.load(k) : localStorage.getItem(k);
        return v ? JSON.parse(v) : d;
      } catch (e) { return d; }
    },
    set(k, v) {
      const s = v === null ? '' : JSON.stringify(v);
      if (window.Android) return Android.save(k, s);
      try { localStorage.setItem(k, s); } catch (e) { /* storage blocked: play without saving */ }
    }
  };
  const prefs = Object.assign({ lang: 'fi', theme: 'green', klondike: 'klondike-1', spider: 'spider-1', freecell: 'freecell', hintAt: 0, checkedAt: 0, latest: '' }, store.get('prefs', {}));
  let stats = store.get('stats', {});
  const savePrefs = () => store.set('prefs', prefs);

  const THEMES = ['green', 'blue', 'wine', 'night', 'light'];
  function setTheme() {
    if (!THEMES.includes(prefs.theme)) prefs.theme = 'green';
    const root = document.documentElement;
    root.dataset.table = prefs.theme;
    const css = getComputedStyle(root), color = n => css.getPropertyValue(n).trim();
    if (window.Android && Android.bars) Android.bars(color('--felt'), color('--felt-deep'), prefs.theme === 'light');
  }

  let T;
  function setLanguage() {
    const l = prefs.lang === 'en' ? 'en' : 'fi'; // Finnish unless English was chosen in settings
    T = STRINGS[l];
    document.documentElement.lang = l;
    document.title = T.title;
    document.querySelectorAll('[data-t]').forEach(e => { e.textContent = T[e.dataset.t]; });
    if (!$('home').hidden) renderHome();
    if (game) showStatus();
    tickHint();
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function button(cls, text, fn) {
    const b = el('button', cls, text);
    b.addEventListener('click', fn);
    return b;
  }
  const svg = (ref, cls) => `<svg class="${cls || ''}"><use href="#${ref}"/></svg>`;
  const clock = ms => {
    const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), pad = n => String(n).padStart(2, '0');
    return (h ? h + ':' + pad(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + pad(s % 60);
  };

  function cardElement(c) {
    const e = el('div', 'card' + (E.red(c) ? ' red' : ''));
    const r = E.rank(c), s = E.suit(c);
    e.innerHTML = `<b>${RANKS[r]}</b>${svg('s' + s, 'pip')}${svg(r > 9 ? 'r' + r : 's' + s, 'big')}`;
    return e;
  }

  /* ---------- Home ---------- */
  function segments(options, current, pick, cls) {
    const box = el('div', 'seg' + (cls || ''));
    for (const [value, label] of options) {
      const b = button('', label, () => pick(value));
      b.setAttribute('aria-pressed', value === current);
      box.append(b);
    }
    return box;
  }

  function renderHome() {
    const box = $('modes');
    box.textContent = '';
    for (const m in MODES) {
      const row = el('section', 'mode'), text = el('div');
      text.append(el('h2', '', T[m]), el('p', '', T[m + 'About']));
      row.append(text, button('primary', store.get('game-' + prefs[m], null) ? T.resume : T.play, () => open(prefs[m])));
      if (MODES[m].length > 1)
        row.append(segments(MODES[m].map(v => [v, T[v]]), prefs[m], v => { prefs[m] = v; savePrefs(); renderHome(); }));
      box.append(row);
    }
  }

  function goHome() {
    pause(); save(); finishing = false;
    $('game').hidden = true; $('home').hidden = false;
    renderHome();
  }

  /* ---------- Game state ---------- */
  let game = null;      // { variant, state, history, first, moves, time, started }
  let since = 0;        // when the running clock was last read, 0 while paused
  let els = {}, slots = {}, geo = null, pos = {};
  let finishing = false, won = false;

  function open(variant) {
    const saved = store.get('game-' + variant, null);
    $('home').hidden = true; $('game').hidden = false;
    if (saved && saved.state) { game = saved; build(); resumeClock(); } else start(variant);
  }

  function start(variant) {
    const state = E.deal(variant);
    game = { variant, state, history: [], first: state, moves: 0, time: 0, started: false };
    build(true);
    save();
  }

  function save() {
    if (!game || won) return;
    flushClock();
    store.set('game-' + game.variant, Object.assign({}, game, { history: game.history.slice(-100) }));
  }

  function flushClock() {
    if (!since) return;
    const now = Date.now();
    game.time += Math.max(0, now - since);
    since = now;
  }
  function pause() { if (game) flushClock(); since = 0; }
  function resumeClock() {
    if (game && game.started && !won && !since && !document.hidden && $('scrim').hidden && !$('game').hidden) since = Date.now();
  }

  const stat = v => Object.assign({ played: 0, won: 0, best: 0, fewest: 0, streak: 0, maxStreak: 0 }, stats[v]);
  function putStat(v, s) { stats[v] = s; store.set('stats', stats); }

  function commit(next) {
    if (!next || typeof next === 'string') return false;
    if (!game.started) {
      game.started = true;
      const s = stat(game.variant); s.played++; putStat(game.variant, s);
    }
    resumeClock();
    game.history.push(game.state);
    if (game.history.length > 1000) game.history.shift();
    game.state = next;
    game.moves++;
    clearHint();
    render();
    if (E.isWon(next)) win(); else save();
    return true;
  }

  function undo() {
    if (finishing || won || !game.history.length) return;
    game.state = game.history.pop();
    game.moves++;
    clearHint(); render(); save();
  }

  function drawCards() {
    const n = E.draw(game.state);
    if (n === 'empty-column') toast(T.fillEmpty);
    else commit(n);
  }

  function win() {
    pause();
    won = true; finishing = false;
    resetView(true);
    const s = stat(game.variant), record = s.won > 0 && game.time < s.best;
    s.won++; s.streak++;
    s.maxStreak = Math.max(s.maxStreak, s.streak);
    s.best = s.best ? Math.min(s.best, game.time) : game.time;
    s.fewest = s.fewest ? Math.min(s.fewest, game.moves) : game.moves;
    putStat(game.variant, s);
    store.set('game-' + game.variant, null);
    const finished = game;
    setTimeout(() => { if (game === finished) celebrate(); }, 300);
    setTimeout(() => { if (game === finished && !$('game').hidden) winSheet(record); }, calm ? 500 : 1900);
  }

  function celebrate() {
    if (calm) return;
    const H = $('board').clientHeight, W = $('board').clientWidth;
    Object.values(els).forEach((e, i) => {
      e.style.transition = `transform ${0.9 + Math.random() * 0.6}s cubic-bezier(.45,-.35,.8,.6) ${(i % 26) * 0.025}s`;
      e.style.transform = `translate(${Math.random() * W - geo.w / 2}px,${H + geo.h}px) rotate(${Math.random() * 540 - 270}deg)`;
    });
  }

  function finishAll() {
    if (finishing || !E.canFinish(game.state)) return;
    finishing = true;
    $('finish').hidden = true;
    const mine = game;
    (function step() {
      if (!finishing || game !== mine || won) return;
      commit(E.apply(game.state, E.finishStep(game.state)));
      setTimeout(step, 80);
    })();
  }

  /* ---------- Layout ---------- */
  function measure() {
    const b = $('board'), W = b.clientWidth, H = b.clientHeight, m = E.mode(game.state);
    const n = m === 'klondike' ? 7 : m === 'spider' ? 10 : 8;
    const w = Math.floor(Math.min((W - 8) / (n * 1.09), H / 6.4, 92) * 2) / 2;
    const gap = Math.min((W - n * w) / (n + 1), w * 0.35);
    const x0 = (W - n * w - (n - 1) * gap) / 2, h = w * 1.42;
    geo = { w, h, H, n, m, x: i => x0 + i * (w + gap), top: 6, tableau: 6 + h + Math.max(8, w * 0.2) };
    b.style.setProperty('--w', w + 'px');
  }

  function origin(k) {
    const i = +k[1], { m, n, w } = geo;
    if (k[0] === 't') return [geo.x(i), geo.tableau];
    if (k[0] === 's') return [geo.x(n - 1), geo.top];
    if (k[0] === 'w') return [geo.x(5), geo.top];
    if (k[0] === 'c') return [geo.x(i), geo.top];
    if (m === 'spider') return [geo.x(0) + i * w * 0.5, geo.top];
    return [geo.x(m === 'freecell' ? i + 4 : i), geo.top];
  }

  function positions() {
    const out = {}, p = game.state.piles, { w, h, H } = geo;
    for (const k in p) {
      const [x, y] = origin(k), pile = p[k];
      if (k[0] === 't') {
        const steps = pile.map(c => E.up(c) ? w * 0.7 : w * 0.26);
        const total = steps.slice(0, -1).reduce((a, b) => a + b, 0), room = H - y - h - 6;
        const f = total > room ? room / total : 1;
        let dy = 0;
        pile.forEach((c, i) => { out[E.id(c)] = [x, y + dy, i, k]; dy += steps[i] * f; });
      } else pile.forEach((c, i) => {
        let dx = 0;
        if (k === 'w') dx = -Math.min(2, pile.length - 1 - i) * w * 0.44;
        if (k === 's' && geo.m === 'spider') dx = -Math.floor(i / 10) * w * 0.18;
        out[E.id(c)] = [x + dx, y, i, k];
      });
    }
    return out;
  }

  function build(fresh) {
    won = false; finishing = false; since = 0; pos = {}; els = {}; slots = {};
    const b = $('table');
    b.textContent = '';
    fingers.clear(); drag = pinch = null;
    resetView();
    measure();
    for (const k in game.state.piles) {
      if (geo.m === 'spider' && k[0] === 'f' && k !== 'f0') continue;
      const s = el('div', 'slot');
      s.dataset.pile = k;
      if (k[0] === 'f' && geo.m !== 'spider') s.innerHTML = svg('s' + k[1]);
      if (k === 's' && geo.m === 'klondike') s.innerHTML = '<svg class="redo" viewBox="0 0 24 24"><path d="M19 12a7 7 0 1 1-2-5l2 2M19 4v5h-5"/></svg>';
      slots[k] = s;
      b.append(s);
    }
    for (const pile of Object.values(game.state.piles)) for (const c of pile) {
      const e = els[E.id(c)] = cardElement(c);
      e.dataset.id = E.id(c);
      b.append(e);
    }
    if (fresh && !calm) {
      // Deal from the stock corner.
      for (const e of Object.values(els)) e.style.transform = `translate(${geo.x(geo.n - 1)}px,${-geo.h * 1.3}px)`;
      void b.offsetWidth;
    }
    render();
    showStatus();
  }

  function render() {
    const next = positions();
    for (const pile of Object.values(game.state.piles)) for (const c of pile) {
      const i = E.id(c), e = els[i], [x, y, z] = next[i], old = pos[i];
      e.classList.toggle('up', E.up(c));
      e.classList.toggle('buried', next[i][3][0] !== 't' && z < pile.length - 3);
      e.style.transform = `translate(${x}px,${y}px)`;
      if (!old || old[0] !== x || old[1] !== y || e.classList.contains('drag')) {
        e.style.zIndex = 500 + z;
        clearTimeout(e.timer);
        e.timer = setTimeout(() => { e.style.zIndex = pos[i][2] + 1; }, 200);
      } else if (old[2] !== z) e.style.zIndex = z + 1;
      e.classList.remove('drag');
    }
    pos = next;
    for (const k in slots) { const [x, y] = origin(k); slots[k].style.transform = `translate(${x}px,${y}px)`; }
    $('finish').hidden = finishing || !E.canFinish(game.state);
    $('b-undo').disabled = !game.history.length;
    showStatus();
  }

  function showStatus() {
    const m = E.mode(game.state);
    $('g-name').textContent = T[m] + (T[game.variant] && m !== 'freecell' ? ', ' + T[game.variant] : '');
    $('g-moves').textContent = game.moves + ' ' + (game.moves === 1 ? T.move1 : T.moves);
    $('g-time').textContent = clock(game.time);
  }

  /* ---------- Zoom: the table can be enlarged with two fingers, or with a mouse wheel ---------- */
  const board = $('board'), table = $('table'), MAX_ZOOM = 3;
  const view = { x: 0, y: 0, z: 1 };

  function setView(x, y, z, smooth) {
    if (z < 1.04) z = 1;
    view.z = Math.min(MAX_ZOOM, z);
    view.x = Math.min(0, Math.max(board.clientWidth * (1 - view.z), x));
    view.y = Math.min(0, Math.max(board.clientHeight * (1 - view.z), y));
    table.classList.toggle('smooth', !!smooth);
    table.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`;
    $('unzoom').hidden = view.z === 1;
  }
  const resetView = smooth => setView(0, 0, 1, smooth);

  // Point on the board in its own pixels. The browser version may draw the whole page scaled down.
  function onBoard(ev) {
    const r = board.getBoundingClientRect(), k = r.width / board.offsetWidth;
    return [(ev.clientX - r.left) / k, (ev.clientY - r.top) / k];
  }
  const onTable = ([x, y]) => [(x - view.x) / view.z, (y - view.y) / view.z];

  // The board handles touch itself. Without this a quick drag can leave Chrome "scrolling",
  // and the next tap on a button only stops that instead of clicking.
  for (const type of ['touchstart', 'touchmove'])
    board.addEventListener(type, ev => { if (ev.cancelable) ev.preventDefault(); }, { passive: false });

  board.addEventListener('wheel', ev => {
    ev.preventDefault();
    if (drag || won) return;
    const [x, y] = onBoard(ev), [tx, ty] = onTable([x, y]);
    const z = Math.min(MAX_ZOOM, Math.max(1, view.z * Math.exp(-Math.max(-60, Math.min(60, ev.deltaY)) * (ev.ctrlKey ? 0.01 : 0.003))));
    setView(x - tx * z, y - ty * z, z);
  }, { passive: false });

  /* ---------- Touch ---------- */
  let drag = null;           // one finger: a card, or the enlarged table itself
  let pinch = null;          // two fingers
  const fingers = new Map(); // pointerId -> position on the board

  function dropDrag() { const d = drag; drag = null; if (d && d.on && !d.pan) render(); }

  function startPinch() {
    dropDrag();
    const [a, b] = [...fingers.values()];
    pinch = { gap: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])), z: view.z, at: onTable([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) };
  }

  board.addEventListener('pointerdown', ev => {
    if (ev.button > 0) return;
    if (ev.isPrimary) { fingers.clear(); pinch = null; dropDrag(); }
    fingers.set(ev.pointerId, onBoard(ev));
    try { board.setPointerCapture(ev.pointerId); } catch (e) { /* pointer already gone */ }
    if (won) return;
    if (fingers.size === 2) return startPinch();
    if (fingers.size > 2 || finishing) return;
    const c = ev.target.closest('.card'), s = ev.target.closest('.slot'), at = onBoard(ev);
    const k = c ? pos[c.dataset.id][3] : s ? s.dataset.pile : null;
    const idx = c ? pos[c.dataset.id][2] : -1;
    drag = { k, idx, at, from: onTable(at), on: false, cards: [], pid: ev.pointerId, vx: view.x, vy: view.y };
    if (c && k !== 's' && E.canPick(game.state, k, idx))
      drag.cards = game.state.piles[k].slice(idx).map(E.id);
    drag.pan = !drag.cards.length;
  });

  board.addEventListener('pointermove', ev => {
    if (!fingers.has(ev.pointerId)) return;
    const at = onBoard(ev);
    fingers.set(ev.pointerId, at);
    if (pinch) {
      if (fingers.size < 2) return;
      const [a, b] = [...fingers.values()];
      const z = Math.min(MAX_ZOOM, Math.max(1, pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.gap));
      setView((a[0] + b[0]) / 2 - pinch.at[0] * z, (a[1] + b[1]) / 2 - pinch.at[1] * z, z);
      return;
    }
    if (!drag || ev.pointerId !== drag.pid) return;
    const dx = at[0] - drag.at[0], dy = at[1] - drag.at[1];
    if (!drag.on) {
      if (Math.hypot(dx, dy) < 8) return;
      drag.on = true;
      if (!drag.pan) {
        clearHint();
        drag.cards.forEach((i, n) => { clearTimeout(els[i].timer); els[i].classList.add('drag'); els[i].style.zIndex = 1000 + n; });
        requestAnimationFrame(edgePan);
      }
    }
    if (drag.pan) { if (view.z > 1) setView(drag.vx + dx, drag.vy + dy, view.z); } else moveCards(at);
  });

  function moveCards(at) {
    const [x, y] = onTable(at);
    drag.now = at; drag.dx = x - drag.from[0]; drag.dy = y - drag.from[1];
    for (const i of drag.cards) els[i].style.transform = `translate(${pos[i][0] + drag.dx}px,${pos[i][1] + drag.dy}px)`;
  }

  // While a card is held near the edge of an enlarged table, bring the hidden part into view.
  function edgePan() {
    if (!drag || !drag.on || drag.pan) return;
    if (view.z > 1 && drag.now) {
      const near = (p, size) => p < 36 ? 7 : p > size - 36 ? -7 : 0;
      const sx = near(drag.now[0], board.clientWidth), sy = near(drag.now[1], board.clientHeight);
      if (sx || sy) { setView(view.x + sx, view.y + sy, view.z); moveCards(drag.now); }
    }
    requestAnimationFrame(edgePan);
  }

  function lift(ev) {
    fingers.delete(ev.pointerId);
    if (!pinch) return false;
    if (!fingers.size) pinch = null; // the finger left behind does nothing until it is lifted
    return true;
  }

  board.addEventListener('pointerup', ev => {
    if (lift(ev) || !drag || ev.pointerId !== drag.pid) return;
    const d = drag; drag = null;
    if (d.on) {
      if (d.pan) return;
      const to = dropTarget(d);
      if (!to || !commit(E.move(game.state, d.k, d.idx, to))) render();
    } else if (d.k === 's') drawCards();
    else if (d.cards.length) {
      const to = E.autoTarget(game.state, d.k, d.idx);
      if (to) commit(E.move(game.state, d.k, d.idx, to)); else shake(d.cards);
    }
  });
  board.addEventListener('pointercancel', ev => { if (!lift(ev)) dropDrag(); });

  function dropTarget(d) {
    const x = pos[d.cards[0]][0] + d.dx, y = pos[d.cards[0]][1] + d.dy;
    let best = null, area = 0;
    for (const k in game.state.piles) {
      const pile = game.state.piles[k];
      if (!E.canMove(game.state, d.k, d.idx, k)) continue;
      const [px, py] = origin(k);
      const end = (pile.length ? pos[E.id(pile[pile.length - 1])][1] : py) + geo.h * (k[0] === 't' ? 1.5 : 1);
      const a = Math.max(0, Math.min(x, px) + geo.w - Math.max(x, px)) * Math.max(0, Math.min(y + geo.h, end) - Math.max(y, py));
      if (a > area) { area = a; best = k; }
    }
    return best;
  }

  function shake(cards) {
    if (calm) return;
    for (const i of cards) els[i].animate(
      [0, -4, 4, -2, 0].map(o => ({ transform: `translate(${pos[i][0] + o}px,${pos[i][1]}px)` })), 200);
  }

  /* ---------- Hints ---------- */
  let hintTimer = 0;
  function clearHint() {
    clearTimeout(hintTimer);
    document.querySelectorAll('.glow').forEach(e => e.classList.remove('glow'));
  }
  function hintWait() {
    const left = Math.ceil((prefs.hintAt - Date.now()) / 1000);
    // The upper limit protects against the phone's clock being moved back.
    return left > HINT_COOLDOWN ? 0 : Math.max(0, left);
  }
  function tickHint() {
    const left = hintWait();
    $('b-hint').disabled = left > 0;
    $('hint-label').textContent = left ? left + ' s' : T.hint;
  }
  function showHint() {
    if (finishing || won || hintWait()) return;
    clearHint();
    const visited = new Set(game.history.map(E.positionKey));
    const h = E.hint(game.state, 1000, visited);
    if (!h) return toast(T.noHint);
    const p = game.state.piles, topOf = k => p[k].length ? els[E.id(p[k][p[k].length - 1])] : slots[k];
    if (h.type === 'draw') topOf('s').classList.add('glow');
    else {
      p[h.from].slice(h.idx).forEach(c => els[E.id(c)].classList.add('glow'));
      topOf(h.to).classList.add('glow');
    }
    if (view.z > 1) {
      // A hint outside the visible part would go unnoticed: show the whole table.
      const B = board.getBoundingClientRect();
      const hidden = [...document.querySelectorAll('.glow')].some(e => {
        const r = e.getBoundingClientRect();
        return r.left < B.left - 2 || r.right > B.right + 2 || r.top < B.top - 2 || r.bottom > B.bottom + 2;
      });
      if (hidden) resetView(true);
    }
    hintTimer = setTimeout(clearHint, 2600);
    prefs.hintAt = Date.now() + HINT_COOLDOWN * 1000;
    savePrefs(); tickHint();
  }

  let toastTimer = 0;
  function toast(text) {
    $('toast').textContent = text;
    $('toast').classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toast').classList.remove('on'), 3200);
  }

  /* ---------- Sheets ---------- */
  let locked = false;
  function sheet(title, parts, lock) {
    pause();
    updateBox = null;
    locked = !!lock;
    const s = $('sheet');
    s.textContent = '';
    s.setAttribute('aria-label', title);
    s.append(el('h2', '', title), ...parts);
    $('scrim').hidden = false;
    s.scrollTop = 0; s.focus();
  }
  function closeSheet() { $('scrim').hidden = true; locked = false; updateBox = null; resumeClock(); }
  const row = (...b) => { const r = el('div', 'row'); r.append(...b); return r; };
  const closeRow = () => row(button('plain', T.close, closeSheet));
  $('scrim').addEventListener('click', ev => { if (ev.target === $('scrim') && !locked) closeSheet(); });

  function ask(title, text, action, fn) {
    sheet(title, [el('p', '', text), row(button('plain', T.cancel, closeSheet), button('primary', action, () => { closeSheet(); fn(); }))]);
  }

  function newGame() {
    if (won) { closeSheet(); return start(game.variant); }
    if (!game.started) return start(game.variant);
    ask(T.newAsk, T.newWarn, T.startNew, () => {
      const s = stat(game.variant); s.streak = 0; putStat(game.variant, s);
      start(game.variant);
    });
  }

  function restart() {
    ask(T.restartAsk, T.restartWarn, T.restartDo, () => {
      finishing = false;
      game.state = game.first; game.history = []; game.moves = 0; game.time = 0; since = 0;
      clearHint(); render(); resumeClock(); save();
    });
  }

  function list(pairs) {
    const d = el('dl');
    for (const [a, b] of pairs) d.append(el('dt', '', a), el('dd', '', b));
    return d;
  }

  function winSheet(record) {
    const parts = [];
    if (record) parts.push(el('p', '', T.record));
    parts.push(list([[T.time, clock(game.time)], [T.movesLabel, game.moves], [T.streak, stat(game.variant).streak]]),
      row(button('plain', T.home, () => { closeSheet(); goHome(); }), button('primary', T.new, newGame)));
    sheet(T.won, parts, true);
  }

  function statsSheet(variant) {
    const m = Object.keys(MODES).find(k => MODES[k].includes(variant)), s = stat(variant);
    const parts = [segments(Object.keys(MODES).map(k => [k, T[k]]), m, k => statsSheet(prefs[k]))];
    if (MODES[m].length > 1) parts.push(segments(MODES[m].map(v => [v, T[v]]), variant, statsSheet, ' sub'));
    parts.push(list([[T.played, s.played], [T.wins, s.won],
      [T.winRate, s.played ? Math.round(100 * s.won / s.played) + ' %' : '–'],
      [T.best, s.won ? clock(s.best) : '–'], [T.fewest, s.fewest || '–'],
      [T.streak, s.streak], [T.maxStreak, s.maxStreak]]), closeRow());
    sheet(T.stats, parts);
  }

  function settingsSheet() {
    const again = () => { const y = $('sheet').scrollTop; settingsSheet(); $('sheet').scrollTop = y; };
    const setting = (label, control) => { const r = el('div', 'setting'); r.append(el('span', '', label), control); return r; };
    const languages = segments([['fi', 'Suomi'], ['en', 'English']], prefs.lang === 'en' ? 'en' : 'fi',
      v => { prefs.lang = v; savePrefs(); setLanguage(); again(); });
    const themes = el('div', 'themes');
    for (const v of THEMES) {
      const b = button('', '', () => {
        prefs.theme = v; savePrefs(); setTheme(); again();
      });
      b.setAttribute('aria-pressed', prefs.theme === v);
      const table = el('i'), face = cardElement(1);
      table.dataset.table = v;
      face.classList.add('up');
      table.append(el('div', 'card'), face);
      b.append(table, T[v]);
      themes.append(b);
    }
    const buttons = row(
      button('plain', T.resetStats, () => ask(T.resetAsk, T.resetWarn, T.reset, () => { stats = {}; store.set('stats', stats); })),
      button('plain', T.close, closeSheet));
    buttons.classList.add('stack');
    sheet(T.settings, [setting(T.language, languages), setting(T.theme, ''), themes,
      setting(updater ? T.version + ' ' + updater.version() : T.version, button('plain', T.checkUpdates, checkUpdate)), buttons]);
  }

  /* ---------- Updates: the Android app looks for a newer release on GitHub ---------- */
  const updater = window.Android && Android.checkUpdate ? Android : null;
  const DAY = 24 * 3600 * 1000;
  let updateBox = null; // the open update window, or null

  function newer(a, b) {
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const d = (x[i] || 0) - (y[i] || 0);
      if (d) return d > 0;
    }
    return false;
  }
  const hasUpdate = () => !!updater && /^\d+(\.\d+)*$/.test(prefs.latest) && newer(prefs.latest, updater.version());
  function showUpdate() { $('h-update').hidden = !hasUpdate(); }

  function updateSheet(text, ...buttons) {
    const box = el('p', '', text);
    box.setAttribute('role', 'status');
    sheet(T.update, [box, row(button('plain', T.close, closeSheet), ...buttons)]);
    updateBox = box;
  }
  function checkUpdate() {
    if (!updater) return updateSheet(T.updateWeb);
    updateSheet(T.checking);
    updateBox.checking = true;
    updater.checkUpdate();
  }
  function installUpdate() {
    updateSheet(T.loading);
    updater.installUpdate();
  }
  const offerUpdate = () => updateSheet(T.newVersion.replace('#', prefs.latest) + ' ' + T.updateHow, button('primary', T.updateDo, installUpdate));

  // Called by Android. States: latest (version), offline, progress (percent), confirm, cancelled, failed.
  // Without an open update window only the button on the home page changes.
  window.onUpdate = function (e) {
    if (e.state === 'latest') { prefs.latest = e.version; prefs.checkedAt = Date.now(); savePrefs(); showUpdate(); }
    if (!updateBox) return;
    // The daily check may answer while another update window is open: leave that window alone.
    if ((e.state === 'latest' || e.state === 'offline') && !updateBox.checking) return;
    if (e.state === 'latest') { if (hasUpdate()) offerUpdate(); else updateSheet(T.upToDate.replace('#', updater.version())); }
    if (e.state === 'offline') updateSheet(T.checkFailed, button('primary', T.retry, checkUpdate));
    if (e.state === 'progress') updateBox.textContent = T.loading + ' ' + e.percent + ' %';
    if (e.state === 'confirm') updateSheet(T.confirmInstall, button('primary', T.retry, installUpdate));
    if (e.state === 'cancelled') offerUpdate();
    if (e.state === 'failed') updateSheet(T.updateFailed, button('primary', T.retry, installUpdate));
  };

  function rulesSheet() {
    const m = E.mode(game.state), ul = el('ul');
    T[m + 'Rules'].forEach(t => ul.append(el('li', '', t)));
    sheet(T[m], [ul, el('p', '', T.tips), closeRow()]);
  }

  function moreSheet() {
    const item = (t, fn) => button('item', t, fn);
    const parts = [item(T.rules, rulesSheet), item(T.stats, () => statsSheet(game.variant)), item(T.settings, settingsSheet)];
    if (game.history.length) parts.unshift(item(T.restart, restart));
    sheet(T.more, [...parts, closeRow()]);
  }

  /* ---------- Wiring ---------- */
  const guarded = fn => () => { if (!won && !finishing) fn(); };
  $('b-home').addEventListener('click', guarded(goHome));
  $('b-new').addEventListener('click', guarded(newGame));
  $('b-undo').addEventListener('click', undo);
  $('b-hint').addEventListener('click', showHint);
  $('b-more').addEventListener('click', guarded(moreSheet));
  $('finish').addEventListener('click', finishAll);
  $('unzoom').addEventListener('click', () => resetView(true));
  $('h-stats').addEventListener('click', () => statsSheet(prefs.klondike));
  $('h-update').addEventListener('click', offerUpdate);
  $('h-settings').addEventListener('click', settingsSheet);

  // Called by the Android back button. Returns false when the app should go to the background.
  window.onBack = function () {
    if (!$('scrim').hidden) {
      if (locked) { closeSheet(); goHome(); } else closeSheet();
      return true;
    }
    if (!$('game').hidden) { if (!won && !finishing) goHome(); return true; }
    return false;
  };

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pause(); save(); } else resumeClock();
  });
  new ResizeObserver(() => {
    if (!game || won || $('game').hidden || !board.clientWidth) return;
    dropDrag(); resetView(); measure(); render();
  }).observe(board);

  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = document.body;
    document.documentElement.classList.toggle('wide', w > h && h <= 500);
  }).observe(document.body);

  let beat = 0;
  setInterval(() => {
    tickHint();
    if (!since) return;
    flushClock(); showStatus();
    if (++beat % 20 === 0) save();
  }, 500);

  [[12, -18], [11 + 13, 0], [0, 18]].forEach(([i, deg]) => {
    const e = cardElement(i * 2 + 1);
    e.classList.add('up');
    e.style.transform = `rotate(${deg}deg)`;
    $('fan').append(e);
  });
  setTheme();
  setLanguage();
  showUpdate();
  // Look once a day. The lower limit protects against the phone's clock being moved back.
  if (updater && !(Date.now() - prefs.checkedAt < DAY && Date.now() >= prefs.checkedAt)) updater.checkUpdate();
  if (/[?&]debug/.test(location.search)) window.debugGame = { get: () => game, set(s) { game.state = s; render(); } };
})();
