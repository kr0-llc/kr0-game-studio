/* Node smoke test for the headless simulation: `node sim.test.mjs` from this folder. Not run by CI. */
import './sim.js';
import assert from 'node:assert/strict';
const S = globalThis.MetroSim;
assert.ok(S && typeof S.create === 'function', 'MetroSim is defined');
const W = S.W, D = S.D, H = S.H, ZS = S.MAP.zones;

const sim = S.create({ seed: 7, mode: 'excursion', builds: [S.STARTER] });
const events = [];
const t0 = process.hrtime.bigint();
for (let i = 0; i < 600; i++) {
  sim.setInput(0, { k: i % 120 < 60 ? 8 : 2, ax: 20, ay: 11, az: .6, l: i % 7 < 3, r: false });
  if (sim.bots.length) sim.killAll();   // stand-in for a bot-killing input sequence
  sim.step();
  for (const e of sim.drainEvents()) events.push(e);
}
const ms = Number(process.hrtime.bigint() - t0) / 1e6;
assert.equal(sim.tick, 600);
assert.ok(sim.wave >= 2, 'wave advanced (wave ' + sim.wave + ')');
assert.ok(sim.kills >= 3, 'bots were killed (' + sim.kills + ')');
assert.ok(events.some(e => e[0] === 't' && /Wave 2/.test(e[1])), 'wave toast event');
assert.ok(sim.players[0].hp > 0 && sim.state === 'play');
assert.equal(sim.drainEvents().length, 0, 'drain clears the queue');

// both pillars of the middle span, broken through the API
const deck = () => sim.world.vox.reduce((n, m) => n + (m === 3), 0);
const deck0 = deck();
const st = sim.world.structures, vox = sim.world.vox, owner = sim.world.owner;
const pillars = st.filter(s => s && s.kind === 'pillar' && (s.x === 11 || s.x === 19)).map(s => s.id);
assert.equal(pillars.length, 2);
for (let i = 0; i < vox.length; i++) {
  if (vox[i] === 1 && pillars.indexOf(owner[i]) >= 0 && ((i / (W * D)) | 0) < 2)
    sim.hitVoxel(i % W, ((i / W) | 0) % D, (i / (W * D)) | 0, 1000);
}
sim.step();
const ev = sim.drainEvents();
assert.ok(ev.some(e => e[0] === 'c'), 'cluster event fired');
assert.ok(sim.clusters.length > 0, 'cluster is falling');
assert.ok(deck() < deck0, 'deck voxels dropped: ' + deck0 + ' -> ' + deck());
for (let i = 0; i < 120; i++) sim.step();
const snap = sim.snapshot(true);
assert.ok(snap.vox.length === W * D * H && snap.p.length === 1);
assert.equal(sim.voxelDiffSince(sim.tick).length, 0);

// zones: level 1 plays in the first zone behind a gate; level 2 opens the second during its intro; level 4 has everything open
const gateCount = (s, x) => { let n = 0; for (let y = 0; y < D; y++) for (let z = 0; z < H; z++) { const i = s.world.vi(x, y, z), st = s.world.structures[s.world.owner[i]]; if (s.world.vox[i] && st && st.kind === 'gate') n++; } return n; };
const openEnd = (s) => ZS[s.zone.open - 1].x1;
assert.equal(sim.level, 1); assert.equal(sim.introTicks, 0); assert.equal(sim.zone.open, 1);
assert.ok(gateCount(sim, ZS[1].x0) > 0 && gateCount(sim, ZS[2].x0) > 0, 'level 1: both gates stand');
assert.ok(sim.bots.concat(sim.scraps).every(b => b.x < ZS[1].x0), 'level 1: nothing spawned past the first gate');
{
  const s2 = S.create({ seed: 7, builds: [S.STARTER], level: 2 });
  assert.equal(s2.zone.open, 1); assert.equal(s2.zone.opening, 1); assert.equal(s2.introTicks, Math.round(S.T.zone.intro * 60));
  assert.ok(gateCount(s2, ZS[1].x0) > 0, 'level 2: the second zone starts sealed');
  while (s2.tick < s2.zone.openAt) s2.step();
  assert.ok(gateCount(s2, ZS[1].x0) > 0, 'gate stands until openAt');
  s2.step();
  assert.equal(gateCount(s2, ZS[1].x0), 0, 'gate fell at openAt');
  assert.equal(s2.zone.open, 2); assert.equal(s2.zone.opening, -1);
  const zev = s2.drainEvents().filter(e => e[0] === 'z');
  assert.deepEqual(zev, [['z', 1, ZS[1].name]], 'zone event, once');
  assert.ok(s2.world.walk[ZS[1].x0 + 10 * W] === 1, 'the gate cell is walkable again');
  assert.ok(gateCount(s2, ZS[2].x0) > 0, 'third zone still sealed');
  for (let i = 0; i < 2400; i++) { if (s2.bots.length) s2.killAll(); s2.step(); }
  assert.ok(s2.kills > 10 && s2.bots.concat(s2.pods).every(b => b.x < ZS[2].x0), 'level 2: spawns stay inside the two open zones');
  assert.equal(s2.snapshot(true).vox.length, W * D * H);
}
{
  const s4 = S.create({ seed: 7, builds: [S.STARTER], level: 4 });
  assert.equal(s4.zone.open, ZS.length); assert.equal(s4.introTicks, 0);
  assert.equal(gateCount(s4, ZS[1].x0) + gateCount(s4, ZS[2].x0), 0, 'level 4: no gates');
  assert.equal(openEnd(s4), W - 1);
}
console.log('ok: wave ' + sim.wave + ', kills ' + sim.kills + ', deck ' + deck0 + ' -> ' + deck() + ', events ' + events.length);
console.log(ms.toFixed(1) + ' ms per 600 ticks');
