import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState, startFast, addFastWater, nextFastStage, todayStr, weeklySetCounts, WEEKLY_SET_TARGET } from '../js/logic.js';
import { DAY_WARMUPS } from '../js/data.js';
import { importJSON, MAX_IMPORT_BYTES } from '../js/store.js';
import * as G from '../js/game/engine.js';
import * as V from '../js/game/view.js';
import { computeMilestones } from '../js/game/milestones.js';
import { buildDemoState } from '../js/demo.js';
import { drawAtmosphere } from '../js/game/scene.js';

test('store: importJSON strips prototype pollution keys and rejects oversized input', () => {
  const raw = JSON.stringify({
    version: 2,
    settings: { fastGoalHours: 16, __proto__: { polluted: true } },
    moves: {},
    sessions: [],
    fasts: [],
    events: [],
    constructor: { prototype: { polluted: true } },
  });
  const parsed = importJSON(raw);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, 'constructor'), false);
  assert.throws(() => importJSON('x'.repeat(MAX_IMPORT_BYTES + 1)), /too large/i);
});

test('logic: addFastWater increments and clamps cleanly on running fast', () => {
  let s = startFast(defaultState(new Date('2026-12-06T08:00:00Z')), new Date('2026-12-06T08:00:00Z'), 16);
  s = addFastWater(s, 1);
  s = addFastWater(s, 2);
  assert.equal(s.fasts[0].water, 3);
  s = addFastWater(s, -10);
  assert.equal(s.fasts[0].water, 0);
});

test('logic: nextFastStage returns remaining hours and null at final stage', () => {
  const n0 = nextFastStage(2);
  assert.equal(n0.stage.fromH, 4);
  assert.equal(n0.remainH, 2);
  assert.equal(nextFastStage(25), null);
});

test('engine: statBulkPlan and buyStatBulk support x1, x10, and max', () => {
  const s = defaultState(), g = G.ensureGame(s);
  g.sweat = 500;
  const p10 = G.statBulkPlan(g, 'atk', 10);
  assert.equal(p10.count, 10);
  assert.ok(p10.cost > 200);
  const bought = G.buyStatBulk(g, 'atk', 10);
  assert.equal(bought, 10);
  assert.equal(g.stats.atk, 10);
  assert.equal(g.sweat, 500 - p10.cost);

  const pMax = G.statBulkPlan(g, 'hp', 'max');
  assert.ok(pMax.count >= 1 && pMax.cost <= g.sweat);
  const boughtMax = G.buyStatBulk(g, 'hp', 'max');
  assert.equal(boughtMax, pMax.count);
  assert.ok(g.sweat < G.statCost('hp', g.stats.hp));
});

test('engine: focusBulkPlan and buyFocusBulk respect boss unlocks and caps', () => {
  const s = defaultState(), g = G.ensureGame(s);
  g.focus = 1000;
  assert.equal(G.buyFocusBulk(g, 'warlord', 'max'), 0); // locked until floor 10 boss
  const bought = G.buyFocusBulk(g, 'endurance', 'max');
  assert.equal(bought, G.focusMax(g, 'endurance'));
  assert.equal(g.focusUp.endurance, G.focusMax(g, 'endurance'));
});

test('engine: nextMilestone, combatForecast, and sessionRewardPreview', () => {
  assert.deepEqual(G.nextMilestone(0), { next: 10, away: 10, mult: 1.5 });
  assert.deepEqual(G.nextMilestone(17), { next: 20, away: 3, mult: 1.5 });

  const s = defaultState(), g = G.ensureGame(s);
  const f1 = G.combatForecast(g, 1);
  assert.equal(f1.status, 'win');
  g.floor = 10; g.keys = 0; g.keyFor = 0;
  assert.equal(G.combatForecast(g, 10).status, 'door');

  const prev = G.sessionRewardPreview(s, false, todayStr());
  assert.ok(prev.sweat >= 100);
  assert.equal(prev.keys, 1);
  assert.equal(prev.capped, false);
});

test('view: viewTower renders telemetry, bulk-buy, and accurate CONFIG Focus text', () => {
  const s = defaultState();
  const html = V.viewTower(s);
  assert.match(html, /id="tw-tele"/);
  assert.match(html, /data-act="buyMode"/);
  assert.match(html, /60, plus 10 for each extra hour, up to 160/);
  assert.match(html, /Boss kills also pay Focus/);
});

test('milestones: computeMilestones derives progress purely from state', () => {
  const s = defaultState(new Date('2026-12-06T08:00:00Z'));
  const m0 = computeMilestones(s, new Date('2026-12-06T08:00:00Z'));
  assert.equal(m0.length, 11);
  assert.equal(m0.filter((m) => m.done).length, 0);

  s.sessions.push({ id: 's1', date: '2026-12-06', sets: [{ moveId: 'hpush', level: 0, reps: 1000 }] });
  const g = G.ensureGame(s); g.bossBest = 10; g.bestFloor = 55;
  const m1 = computeMilestones(s, new Date('2026-12-06T08:00:00Z'));
  assert.ok(m1.find((m) => m.id === 'first_session').done);
  assert.ok(m1.find((m) => m.id === 'reps_1k').done);
  assert.ok(m1.find((m) => m.id === 'boss_10').done);
  assert.ok(m1.find((m) => m.id === 'floor_50').done);
});

test('demo: buildDemoState produces valid populated state with active fast and Tower progress', () => {
  const s = buildDemoState(new Date('2026-12-06T12:00:00Z'));
  assert.ok(s.sessions.length >= 18);
  assert.ok(s.fasts.some((f) => f.end === null && f.water === 4));
  assert.equal(s.game.floor, 34);
  assert.equal(s.game.pets.active, 'fox');
  assert.ok(s.game.keys >= 1);
  // drawAtmosphere is safe with a minimal fake 2d context across all zones
  const calls = [];
  const fakeCtx = { fillStyle: '', fillRect: (...a) => calls.push(a) };
  for (const fl of [1, 15, 25, 34, 45, 55, 65]) drawAtmosphere(fakeCtx, fl, 12345, false);
  assert.ok(calls.length > 50);
});

test('routines: weeklySetCounts tracks 7-day working sets (L+R pair = 1) and DAY_WARMUPS covers all 3 days', () => {
  const s = buildDemoState(new Date('2026-12-06T12:00:00Z'));
  const wk = weeklySetCounts(s, '2026-12-06');
  assert.equal(WEEKLY_SET_TARGET, 4);
  assert.equal(Object.keys(wk).length, 8);
  assert.ok(Object.values(wk).some((x) => x.sets > 0));
  for (const d of ['upper', 'legs', 'full']) assert.ok(typeof DAY_WARMUPS[d] === 'string' && DAY_WARMUPS[d].length > 20);
});
