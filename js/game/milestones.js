// Cross-habit milestones derived purely from existing state (zero save-schema overhead).
import { trainingDates, fastingDates, computeStreak, restFn, repTotals, todayStr } from '../logic.js';

export function computeMilestones(state, now = new Date()) {
  const today = todayStr(now);
  const sessions = Array.isArray(state.sessions) ? state.sessions : [];
  const fasts = (Array.isArray(state.fasts) ? state.fasts : []).filter((f) => f && f.end && f.start);
  const tr = computeStreak(trainingDates(state), today, restFn(state.settings));
  const fs = computeStreak(fastingDates(state, now), today);
  const totalReps = repTotals(state, today).filter((m) => m.unit !== 'sec').reduce((a, m) => a + m.allTime, 0);
  const fastHoursList = fasts.map((f) => Math.max(0, (new Date(f.end) - new Date(f.start)) / 3.6e6));
  const totalFastH = Math.floor(fastHoursList.reduce((a, h) => a + h, 0));
  const maxFastH = fastHoursList.length ? Math.floor(Math.max(...fastHoursList)) : 0;
  const g = state.game || {};
  const bestFloor = Math.max(1, g.bestFloor || g.floor || 1);
  const bossBest = g.bossBest || 0;
  const petsOwned = g.pets && g.pets.owned ? Object.keys(g.pets.owned).length : 0;
  const souls = g.souls || 0;

  const mk = (id, name, desc, category, current, target, unit = '') => {
    const cur = Math.max(0, Math.min(target, Math.floor(current)));
    return { id, name, desc, category, current: cur, target, unit, done: cur >= target, pct: Math.min(1, cur / target) };
  };

  return [
    mk('first_session', 'First Sweat', 'Complete your first training session', 'training', sessions.length, 1),
    mk('streak_7', 'Habit Forge', 'Reach a 7-day training streak', 'training', tr.longest, 7, 'd'),
    mk('streak_30', 'Iron Will', 'Reach a 30-day training streak', 'training', tr.longest, 30, 'd'),
    mk('reps_1k', 'Volume Builder', 'Log 1,000 total reps across all moves', 'training', totalReps, 1000),
    mk('fast_16', 'Fat Switch', 'Complete a 16-hour fast', 'fasting', maxFastH, 16, 'h'),
    mk('fast_streak_7', 'Rhythm Keeper', 'Reach a 7-day fasting streak', 'fasting', fs.longest, 7, 'd'),
    mk('fast_100h', 'Metabolic Master', 'Accumulate 100 hours fasted', 'fasting', totalFastH, 100, 'h'),
    mk('boss_10', 'First Blood', 'Defeat the Floor 10 boss in the Tower', 'tower', bossBest >= 10 ? 1 : 0, 1),
    mk('floor_50', 'Deep Climber', 'Reach Floor 50 in the Tower', 'tower', bestFloor, 50),
    mk('pet_hatch', 'Companion', 'Hatch your first Tower pet', 'tower', petsOwned, 1),
    mk('ascend_1', 'Reborn', 'Ascend in the Tower and earn Souls', 'tower', souls > 0 ? 1 : 0, 1),
  ];
}
