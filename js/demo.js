// Realistic 28-day demo state for instant visual preview on localhost / Settings.
import { defaultState, addDays, todayStr } from './logic.js';
import { ensureGame, syncRewards, rollDrop, giveDrop, giveSetPiece } from './game/engine.js';
import { ensureBounty } from './game/bounty.js';

export function buildDemoState(now = new Date()) {
  const s = defaultState(now);
  const today = todayStr(now);
  s.settings.restDays = [6]; // Sunday rest day
  s.settings.restHistory = [{ from: addDays(today, -28), days: [6] }];
  s.settings.fastGoalHours = 16;
  s.settings.fastMinHours = 12;

  // Calibrated moves with realistic progression
  s.moves.hpush = { level: 2, target: 11, calibrated: true, missStreak: 0 };
  s.moves.vpush = { level: 1, target: 7, calibrated: true, missStreak: 0 };
  s.moves.squat = { level: 2, target: 12, calibrated: true, missStreak: 0 };
  s.moves.hinge = { level: 1, target: 10, calibrated: true, missStreak: 0 };
  s.moves.hamcurl = { level: 1, target: 8, calibrated: true, missStreak: 0 };
  s.moves.calf = { level: 1, target: 12, calibrated: true, missStreak: 0 };
  s.moves.row = { level: 2, target: 10, calibrated: true, missStreak: 0 };
  s.moves.core = { level: 1, target: 35, calibrated: true, missStreak: 0 };
  s.rotationIndex = 1;

  // 22 training sessions over the last 28 days (including an 11-day active streak up to yesterday)
  const dayIds = ['upper', 'legs', 'full'];
  let sid = 1;
  for (let off = 27; off >= 1; off--) {
    const d = addDays(today, -off);
    const dow = (new Date(d + 'T12:00:00').getDay() + 6) % 7;
    if (dow === 6 || off === 19 || off === 13) continue; // planned rest + 2 older skips
    const dayId = dayIds[sid % 3];
    const baseAt = new Date(d + 'T07:30:00');
    const sets = dayId === 'upper'
      ? [
          { moveId: 'hpush', level: 2, reps: 9 + (sid % 4) },
          { moveId: 'row', level: 2, reps: 8 + (sid % 3) },
          { moveId: 'vpush', level: 1, reps: 6 + (sid % 3), side: 'L' },
          { moveId: 'vpush', level: 1, reps: 6 + (sid % 3), side: 'R' },
          { moveId: 'hpush', level: 2, reps: 10 + (sid % 3) },
          { moveId: 'row', level: 2, reps: 9 + (sid % 3) },
        ]
      : dayId === 'legs'
        ? [
            { moveId: 'squat', level: 2, reps: 10 + (sid % 4), side: 'L' },
            { moveId: 'squat', level: 2, reps: 10 + (sid % 4), side: 'R' },
            { moveId: 'hamcurl', level: 1, reps: 7 + (sid % 3) },
            { moveId: 'calf', level: 1, reps: 11 + (sid % 4), side: 'L' },
            { moveId: 'calf', level: 1, reps: 11 + (sid % 4), side: 'R' },
          ]
        : [
            { moveId: 'hinge', level: 1, reps: 9 + (sid % 3), side: 'L' },
            { moveId: 'hinge', level: 1, reps: 9 + (sid % 3), side: 'R' },
            { moveId: 'hpush', level: 2, reps: 11 + (sid % 3) },
            { moveId: 'core', level: 1, reps: 30 + (sid % 2) * 5 },
            { moveId: 'squat', level: 2, reps: 11 + (sid % 3), side: 'L' },
            { moveId: 'squat', level: 2, reps: 11 + (sid % 3), side: 'R' },
          ];
    s.sessions.push({
      id: `demo-s${sid}`,
      date: d,
      dayId,
      minutes: 10,
      minimum: false,
      startedAt: baseAt.toISOString(),
      endedAt: new Date(baseAt.getTime() + 600000).toISOString(),
      sets,
    });
    sid++;
  }

  // Events (level-ups + PBs)
  s.events = [
    { id: 'demo-e1', type: 'levelUp', moveId: 'hpush', level: 2, value: 2, at: new Date(addDays(today, -14) + 'T07:45:00').toISOString() },
    { id: 'demo-e2', type: 'pb', moveId: 'squat', level: 2, value: 14, at: new Date(addDays(today, -8) + 'T07:45:00').toISOString() },
    { id: 'demo-e3', type: 'levelUp', moveId: 'hpush', level: 2, value: 2, at: new Date(addDays(today, -5) + 'T07:45:00').toISOString() },
    { id: 'demo-e4', type: 'pb', moveId: 'row', level: 2, value: 12, at: new Date(addDays(today, -2) + 'T07:45:00').toISOString() },
  ];

  // 16 completed fasts + 1 live fast running for 13h 40m with 4 glasses of water
  for (let off = 18; off >= 2; off--) {
    if (off === 11) continue;
    const d = addDays(today, -off);
    const start = new Date(d + 'T20:00:00');
    const hrs = 15 + (off % 4);
    s.fasts.push({
      id: `demo-f${off}`,
      start: start.toISOString(),
      end: new Date(start.getTime() + hrs * 3.6e6).toISOString(),
      goalHours: 16,
      mood: 3 + (off % 3),
      note: off === 2 ? 'Felt sharp through morning training.' : '',
    });
  }
  const activeStart = new Date(now.getTime() - (13 * 60 + 40) * 60000);
  s.fasts.push({
    id: 'demo-f-live',
    start: activeStart.toISOString(),
    end: null,
    goalHours: 16,
    mood: null,
    note: '',
    water: 4,
  });

  // Populate Tower game state cleanly via engine helpers
  const g = ensureGame(s);
  syncRewards(s, +now);
  g.floor = 34;
  g.runMax = 34;
  g.bestFloor = 34;
  g.bossBest = 30;
  g.stats = { atk: 17, hp: 16, spd: 9 };
  g.focusUp.endurance = 2;
  g.focusUp.precision = 4;
  g.focusUp.iron = 2;
  g.focusUp.warlord = 2;
  g.sweat = 480;
  g.focus = 220;
  g.keys = 3;
  g.tokens = 1;
  g.pets.owned = { fox: { lv: 3, xp: 18 }, owl: { lv: 1, xp: 4 } };
  g.pets.active = 'fox';
  g.pets.eggs = [{ id: ++g.seq, warm: 16 }, { id: ++g.seq, warm: 9 }];
  // Equip 2/3 Vanguard set + a rare boots drop + stash items
  giveSetPiece(g, 'hpush', () => 0.1);
  giveSetPiece(g, 'hpush', () => 0.4);
  giveDrop(g, rollDrop(g, 30, () => 0.03, { slot: 'boots', min: 'rare' }));
  giveDrop(g, rollDrop(g, 20, () => 0.2, { slot: 'weapon', min: 'rare' }));
  ensureBounty(s, today);
  return s;
}
