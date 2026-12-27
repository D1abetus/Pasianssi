// Run: node test/engine.test.js
const { Engine: E } = require('../app/src/main/assets/engine.js');
const assert = require('assert');
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const c = (suit, rank, up = 1) => (suit * 13 + rank) * 2 + up;
function check(s, ids) {
  const all = Object.values(s.piles).flat().map(E.id).sort((a, b) => a - b);
  assert.deepStrictEqual(all, ids);
}
const allIds = s => Object.values(s.piles).flat().map(E.id).sort((a, b) => a - b);

// Deal shapes
for (const v in E.VARIANTS) {
  const s = E.deal(v, rng(1));
  const ids = allIds(s), n = v.startsWith('spider') ? 104 : 52;
  assert.equal(ids.length, n); assert.equal(new Set(ids).size, n);
}
let s = E.deal('klondike-3', rng(2));
assert.equal(s.piles.s.length, 24); assert.equal(s.piles.t6.length, 7);
s = E.draw(s); assert.equal(s.piles.w.length, 3);
for (let i = 0; i < 7; i++) s = E.draw(s);
assert.equal(s.piles.w.length, 24); s = E.draw(s);
assert.equal(s.piles.s.length, 24); assert.equal(s.piles.w.length, 0);
s = E.deal('spider-2', rng(3));
assert.equal(s.piles.s.length, 50); assert.equal(s.piles.t0.length, 6); assert.equal(s.piles.t9.length, 5);

// Klondike rules
const K = (o) => { const p = { s: [], w: [] }; for (let i = 0; i < 7; i++) p['t' + i] = []; for (let i = 0; i < 4; i++) p['f' + i] = []; return { variant: 'klondike-1', piles: Object.assign(p, o) }; };
s = K({ t0: [c(0, 5, 0), c(1, 11)], t1: [c(0, 12)], t2: [c(2, 11)], t3: [c(0, 0)] });
assert(E.canMove(s, 't0', 1, 't1')); assert(!E.canMove(s, 't2', 0, 't1'));
assert(!E.canMove(s, 't0', 1, 't4')); assert(E.canMove(s, 't1', 0, 't4'));
assert(!E.canPick(s, 't0', 0)); assert(E.canMove(s, 't3', 0, 'f0')); assert(!E.canMove(s, 't3', 0, 'f1'));
let n = E.move(s, 't0', 1, 't1'); assert(E.up(n.piles.t0[0])); assert(!E.up(s.piles.t0[0]));

// Spider rules
const S = (o) => { const p = { s: [] }; for (let i = 0; i < 10; i++) p['t' + i] = [c(3, 12)]; for (let i = 0; i < 8; i++) p['f' + i] = []; return { variant: 'spider-4', piles: Object.assign(p, o) }; };
const run = []; for (let r = 12; r > 0; r--) run.push(c(0, r));
s = S({ t0: [c(1, 3, 0), ...run], t1: [c(1, 1), c(0, 0)], t2: [c(1, 5), c(0, 4)], t3: [], s: Array.from({ length: 10 }, (_, i) => c(2, i, 0)) });
assert(!E.canPick(s, 't2', 0)); assert(E.canMove(s, 't2', 1, 't3')); assert.equal(E.draw(s), 'empty-column');
n = E.move(s, 't1', 1, 't0'); assert.equal(n.piles.f0.length, 13); assert.deepStrictEqual(n.piles.t0, [c(1, 3)]);

// FreeCell supermove capacity: 1 free cell, no empty columns -> 2 cards
const F = (o) => { const p = {}; for (let i = 0; i < 8; i++) p['t' + i] = [c(3, 12)]; for (let i = 0; i < 4; i++) { p['f' + i] = []; p['c' + i] = [c(2, 9 + i % 4)]; } return { variant: 'freecell', piles: Object.assign(p, o) }; };
const three = [c(0, 5), c(1, 4), c(0, 3)];
s = F({ t0: three, t1: [c(1, 6)], t2: [c(0, 5)], c0: [] });
assert(!E.canMove(s, 't0', 0, 't1')); assert(E.canMove(s, 't0', 1, 't2'));
s.piles.t3 = []; assert(E.canMove(s, 't0', 0, 't1')); assert(!E.canMove(s, 't0', 0, 't3')); assert(E.canMove(s, 't0', 1, 't3'));

// Play whole games by following hints; check invariants after each move
const N = +process.argv[2] || 200;
for (const v in E.VARIANTS) {
  const games = v === 'freecell' ? Math.min(N, 40) : N;
  let won = 0, long = 0, slow = 0;
  for (let g = 0; g < games; g++) {
    s = E.deal(v, rng(1000 + g)); const ids = allIds(s), seen = new Set(); let k = 0;
    for (; k < 1500 && !E.isWon(s); k++) {
      const t0 = Date.now(), m = E.hint(s, 1500, seen.add(E.positionKey(s))); slow = Math.max(slow, Date.now() - t0);
      if (!m) break;
      s = E.apply(s, m); assert(s, 'illegal hint ' + v + JSON.stringify(m)); check(s, ids);
      if (E.canFinish(s)) { let q = 0; while (!E.isWon(s)) { s = E.apply(s, E.finishStep(s)); assert(q++ < 500); } }
    }
    if (E.isWon(s)) won++; if (k >= 1500) long++;
  }
  assert.equal(long, 0, v + ': hints went round in circles');
  console.log(v.padEnd(11), `won ${won}/${games}, endless ${long}, slowest hint ${slow} ms`);
}
console.log('ok');
