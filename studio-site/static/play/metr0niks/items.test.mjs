/* Node smoke test for the garage parts: `node items.test.mjs` from this folder. Not run by CI. */
import './sim.js';
import assert from 'node:assert/strict';
const S = globalThis.MetroSim;
const B = o => Object.assign({}, S.STARTER, o);
const run = (sim, n, inp) => { for (let i = 0; i < n; i++) { if (inp) sim.setInput(0, inp(i)); sim.step(); } };
const clear = sim => { sim.bots.length = 0; sim.run.queue.length = 0; sim.run.breather = 1e9; };
const bot = (sim, x, y) => { const l = sim.spawnLoader(x, y); delete l.loader; delete l.armored; l.hp = l.maxHp = 60; l.r = .45; l.h = 1.05; return l; };

// every part fits its slot and derives finite stats
for (const p of S.PARTS) {
  const d = S.deriveStats(S.cleanBuild(B({ [p.slot]: p.id })));
  assert.ok(Number.isFinite(d.spd) && d.maxHp > 0, p.id);
  assert.equal(S.cleanBuild(B({ [p.slot]: p.id }))[p.slot], p.id, p.id + ' survives cleanBuild');
}
assert.ok(S.PARTS.length >= 21, 'parts: ' + S.PARTS.length);

// plasma: full damage on an armored loader (the minigun does half)
function vsLoader(gun) {
  const sim = S.create({ seed: 3, builds: [B({ armR: gun })] }); clear(sim);
  const p = sim.players[0], l = sim.spawnLoader(p.x + 2, p.y); l.state = 'recover'; l.t = 1e9;
  run(sim, 30, () => ({ k: 0, ax: l.x, ay: l.y, az: .8, l: true }));
  return l.maxHp - l.hp;
}
const mg = vsLoader('minigun'), pl = vsLoader('plasma');
assert.ok(pl > mg * 1.5, 'plasma beats armor: plasma ' + pl + ' vs minigun ' + mg);

// rail: one slug passes through two bots in a line
{
  const sim = S.create({ seed: 3, builds: [B({ armR: 'rail' })] }); clear(sim);
  const p = sim.players[0]; p.x = 15.5; p.y = 11; p.aim = 0;
  const a = bot(sim, 17.5, 11), b = bot(sim, 19, 11);
  a.state = b.state = 'recover';
  run(sim, 20, () => ({ k: 0, ax: 25, ay: 11.05, az: .8, l: true }));
  assert.ok(a.hp < 60 && b.hp < 60, 'rail pierced: ' + a.hp + ', ' + b.hp);
}

// mortar: Q lobs shells that land near the cursor and hurt a bot there; too close does nothing
{
  const sim = S.create({ seed: 3, builds: [B({ shoulder: 'mortar' })] }); clear(sim);
  const p = sim.players[0], t = bot(sim, p.x + 6, p.y);
  sim.step();
  sim.setInput(0, { k: 32, ax: t.x, ay: t.y, az: .6 }); sim.step();
  assert.equal(sim.shots.filter(s => s.kind === 'mortar').length, 2, 'two shells');
  run(sim, 120, () => ({ k: 0, ax: t.x, ay: t.y, az: .6 }));
  assert.ok(t.hp < 60, 'mortar splash hurt the bot: ' + t.hp);
  assert.ok(p.sq > 0, 'mortar recharging');
}

// vent: Q clears an overheat lockout and slows nearby bots
{
  const sim = S.create({ seed: 3, builds: [B({ shoulder: 'vent' })] }); clear(sim);
  const p = sim.players[0], t = bot(sim, p.x + 2, p.y);
  p.heat = 100; p.over = 3; sim.step();
  sim.setInput(0, { k: 32, ax: 20, ay: 11, az: .6 }); sim.step();
  assert.equal(p.over, 0); assert.ok(p.heat < 5, 'heat dumped');
  assert.ok(t.slow > 0 && t.hp < 60, 'bot frozen');
}

// winch: a light bot is reeled in; a wall pulls the mech
{
  const sim = S.create({ seed: 3, builds: [B({ armL: 'winch' })] }); clear(sim);
  const p = sim.players[0]; p.y = 12;   // clear of the blocks either side of y 11
  const t = bot(sim, p.x + 5, p.y); t.state = 'recover';
  const d0 = Math.hypot(t.x - p.x, t.y - p.y);
  sim.step(); p.atb = 99;
  sim.setInput(0, { k: 0, ax: t.x, ay: t.y, az: .8, r: true, rp: true }); sim.step();
  for (let i = 0; i < 80 && p.ring >= 0; i++) {
    const R = S.T.ring, r = R.start + (R.target - R.start) * (p.ring + 1 / 60) / R.duration;
    sim.setInput(0, { k: 0, ax: t.x, ay: t.y, az: .8, r: Math.abs(r - R.target) > 2 }); sim.step();
  }
  const d1 = Math.hypot(t.x - p.x, t.y - p.y);
  assert.ok(d1 < d0 - 2, 'bot reeled in: ' + d0.toFixed(1) + ' -> ' + d1.toFixed(1));
}

// legs, core, shoulder passives
{
  const st = S.deriveStats(B({ legs: 'strider' })), base = S.deriveStats(S.STARTER);
  assert.ok(st.spd > base.spd && st.dashMul < 1, 'strider is faster with a quicker dash');
  const c = S.deriveStats(B({ core: 'composite' }));
  assert.ok(c.spd > base.spd && c.maxHp < base.maxHp, 'composite trades armor for speed');
  const f = S.deriveStats(B({ reactor: 'fusion' })), m3 = S.deriveStats(B({ reactor: 'mk3' }));
  assert.ok(f.heatMul < 1 && m3.heatMul > 1 && f.dmgMul > 1, 'fusion runs cool');
  assert.ok(S.deriveStats(B({ shoulder: 'magnet' })).magnet > S.T.scrapMagnet, 'magnet range');

  const sim = S.create({ seed: 3, builds: [B({ core: 'nanite' })] }); clear(sim);
  const p = sim.players[0]; sim.damage(p, 30, p.x, p.y, 1);
  run(sim, 60 * 5);
  assert.ok(p.hp > p.maxHp - 30 + 2, 'nanites repaired: ' + p.hp.toFixed(1));
}
console.log('ok: ' + S.PARTS.length + ' parts');
