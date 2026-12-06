// Pure logic for streaks. No DOM. Never mutates input.
import { DAYS, MOVES, MOVE_LIST, FAST_STAGES, SESSION_MINUTES_STEPS, MINIMUM_MINUTES, DEFAULT_WORK_SEC } from './data.js';

const clone = (x) => structuredClone(x);
const HOUR = 3600000;
const DAY_MS = 86400000;

// ---------- date helpers (local, DST safe: work on Y/M/D numbers) ----------
const pad = (n) => String(n).padStart(2, '0');

export function todayStr(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
export const monthOf = (d = new Date()) => todayStr(d instanceof Date ? d : new Date(d)).slice(0, 7);   // 'YYYY-MM' in local time
const toDate = (v) => (v instanceof Date ? v : new Date(v));
const dayNum = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
};
const fromDayNum = (n) => {
  const d = new Date(n * DAY_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
export const addDays = (s, n) => fromDayNum(dayNum(s) + n);
// Monday-based day of week: Mon=0 ... Sun=6
const dowMon = (s) => (((dayNum(s) + 3) % 7) + 7) % 7; // 1970-01-01 was Thursday (3)
export const weekStartOf = (s) => addDays(s, -dowMon(s));

// ---------- ladder helpers ----------
const usableLevelIdx = (moveId, bar) =>
  MOVES[moveId].levels.map((l, i) => i).filter((i) => bar || !MOVES[moveId].levels[i].requiresBar);
const nextUsable = (moveId, level, bar) => usableLevelIdx(moveId, bar).find((i) => i > level);
const prevUsable = (moveId, level, bar) => usableLevelIdx(moveId, bar).filter((i) => i < level).pop();
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// Setup time at the start of each work window, before the first rep.
export const SETUP_SEC = 3;
// Range [min,max] for a level: the level's own range, else the move's. With workSec the range is fitted to the work window.
// Sec moves: max capped at the work time. Rep moves: max capped at floor((workSec - setup) / sec per rep), min pulled down to stay within 2 of it.
// Without workSec the plain range is returned.
export function rangeOf(moveId, level, workSec = null) {
  const m = MOVES[moveId];
  const lv = m.levels[level];
  let [lo, hi] = (lv && lv.range) || m.range;
  if (workSec && m.unit === 'sec') { hi = Math.min(hi, workSec); lo = Math.min(lo, hi); }
  else if (workSec && lv && lv.sec) { hi = Math.min(hi, Math.max(1, Math.floor((workSec - SETUP_SEC) / lv.sec))); lo = Math.min(lo, Math.max(1, hi - 2)); }
  return [lo, hi];
}
// True when the work window cut this level's max (so the UI can say so).
export const isCapped = (moveId, level, workSec) => !!workSec && rangeOf(moveId, level, workSec)[1] <= rangeOf(moveId, level)[1] - 2;   // a cut of 2+ reps is worth a note; 1 rep is noise
const workOf = (state) => (state.settings && state.settings.workSec) || DEFAULT_WORK_SEC;
const defaultMove = (id) => ({ level: 0, target: rangeOf(id, 0, DEFAULT_WORK_SEC)[0], calibrated: false, missStreak: 0 });
const makeId = (now = new Date()) => now.getTime().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- state ----------
export function defaultState(now = new Date()) {
  return {
    version: 2,
    settings: {
      fastMinHours: 12, fastGoalHours: 16, sessionMinutes: 10, workSec: DEFAULT_WORK_SEC, soundOn: true, voiceOn: true,
      pullupBar: false, growthDismissedAt: null, lastBackupAt: null, createdAt: now.toISOString(),
      restDays: [], restHistory: [],
    },
    rotationIndex: 0,
    moves: Object.fromEntries(Object.keys(MOVES).map((id) => [id, defaultMove(id)])),
    sessions: [],
    fasts: [],
    events: [],
  };
}

export function currentDay(state) {
  return DAYS[((state.rotationIndex % DAYS.length) + DAYS.length) % DAYS.length];
}

// Effective level: if a bar level is stored but no bar, step down to the nearest usable level.
function effectiveLevel(state, moveId) {
  const ms = state.moves[moveId] || defaultMove(moveId);
  const usable = usableLevelIdx(moveId, state.settings.pullupBar);
  if (usable.includes(ms.level)) return ms.level;
  return usable.filter((i) => i < ms.level).pop() ?? 0;
}

export const BALANCE_SESSIONS = 9;   // three rotations
export const DAY_BIAS = 0.5;   // sets a move is worth per place down the day list, so the day keeps its main moves
// The day's moves to train today: the `count` with the fewest sets in the last BALANCE_SESSIONS sessions (a left and right pair is one set), ties in day order.
// So a move that a short session keeps leaving out (core at 10 min, a per-side move eating two minutes a set) comes back next time. Kept in day order.
export function pickMoves(state, day, count) {
  const n = {}; for (const ss of (state.sessions || []).slice(-BALANCE_SESSIONS)) for (const x of ss.sets || []) if (x.side !== 'R') n[x.moveId] = (n[x.moveId] || 0) + 1;
  const keep = new Set(day.moves.map((id, i) => ({ id, i, c: n[id] || 0 })).sort((a, b) => a.c + DAY_BIAS * a.i - (b.c + DAY_BIAS * b.i) || a.i - b.i).slice(0, count).map((x) => x.id));
  return day.moves.filter((id) => keep.has(id));
}

export function sessionPlan(state, { minimum = false } = {}) {
  const day = currentDay(state);
  const wanted = minimum ? MINIMUM_MINUTES : state.settings.sessionMinutes;
  const count = minimum ? 2 : wanted >= 20 ? 5 : wanted >= 15 ? 4 : 3;
  const ids = pickMoves(state, day, count);
  const work = workOf(state);
  const moves = ids.map((moveId) => {
    const m = MOVES[moveId];
    const ms = state.moves[moveId] || defaultMove(moveId);
    const level = effectiveLevel(state, moveId);
    const lv = m.levels[level];
    const range = rangeOf(moveId, level, work);
    return {
      moveId, name: m.name, unit: m.unit, perSide: !!lv.perSide, rir2: !!lv.rir2, level,
      levelName: lv.name, cue: lv.cue,
      target: clamp(ms.target, range[0], range[1]), range,
      needsCalibration: !minimum && !ms.calibrated,
    };
  });
  // Round-robin blocks: 1 slot (both sides together) or 2 slots (left, then right).
  // A block that does not fit uses the next move whose block fits. If none fits, the plan stops early.
  const slots = [];
  let next = 0;
  while (slots.length < wanted) {
    const room = wanted - slots.length;
    let pick = -1;
    for (let k = 0; k < moves.length; k++) {
      const j = (next + k) % moves.length;
      if ((moves[j].perSide ? 2 : 1) <= room) { pick = j; break; }
    }
    if (pick < 0) break;
    const mv = moves[pick];
    if (mv.perSide) {
      slots.push({ minute: slots.length + 1, moveId: mv.moveId, side: 'L' });
      slots.push({ minute: slots.length + 1, moveId: mv.moveId, side: 'R' });
    } else {
      slots.push({ minute: slots.length + 1, moveId: mv.moveId, side: null });
    }
    next = (pick + 1) % moves.length;
  }
  return { dayId: day.id, dayName: day.name, minutes: slots.length, workSec: work, moves, slots };
}

export function placeFromCalibration(state, moveId, level, maxReps) {
  const [min, max] = rangeOf(moveId, level, workOf(state));
  const bar = state.settings.pullupBar;
  const raw = Math.round(maxReps * 0.65);
  let tooEasy = false, tooHard = false;
  if (raw > max && nextUsable(moveId, level, bar) !== undefined) tooEasy = true;
  if (raw < min && prevUsable(moveId, level, bar) !== undefined) tooHard = true;
  return { level, target: clamp(raw, min, max), tooEasy, tooHard };
}

export function applyCalibration(state, moveId, level, target) {
  const s = clone(state);
  s.moves[moveId] = { level, target, calibrated: true, missStreak: 0 };
  return s;
}

// ---------- sessions ----------
export function finishSession(state, { startedAt, endedAt, minimum = false, sets = [], minutes = null }) {
  const s = clone(state);
  const events = [];
  const day = currentDay(s);
  const at = toDate(endedAt || startedAt).toISOString();
  const session = {
    id: makeId(toDate(startedAt)),
    date: todayStr(toDate(startedAt)),
    startedAt: toDate(startedAt).toISOString(),
    endedAt: toDate(endedAt || startedAt).toISOString(),
    dayId: day.id,
    minutes: minimum ? MINIMUM_MINUTES : (minutes ?? s.settings.sessionMinutes),
    workSec: workOf(s),
    minimum: !!minimum,
    sets: clone(sets),
  };
  const prior = s.sessions.slice(); // before appending
  s.sessions.push(session);
  s.rotationIndex = (s.rotationIndex + 1) % DAYS.length;

  if (!minimum) {
    const bar = s.settings.pullupBar;
    const work = workOf(s);
    const ids = [...new Set(sets.map((x) => x.moveId))].filter((id) => MOVES[id]);
    for (const moveId of ids) {
      const mv = s.moves[moveId] || (s.moves[moveId] = defaultMove(moveId));
      const cur = effectiveLevel(s, moveId);
      // Only sets at the move's current level count (a set with level null is retired history and never counts).
      // Sets marked est were never logged (the app pre-filled them), so they are history only and never drive progression.
      const mine = sets.filter((x) => x.moveId === moveId && x.level === cur && !x.est);
      if (!mine.length) continue;
      // Level-up needs enough proof: at least 2 logged sets, or every set if the move had fewer than 2 this session.
      const all = sets.filter((x) => x.moveId === moveId && x.level === cur).length;
      const enough = mine.length >= Math.min(2, all);
      const [min, max] = rangeOf(moveId, cur, work);
      const step = MOVES[moveId].unit === 'sec' ? 5 : 1;
      const reps = mine.map((x) => x.reps);
      const mean = reps.reduce((a, b) => a + b, 0) / reps.length;
      const lowest = Math.min(...reps);

      // PB: best single set at this move+level vs earlier sessions (needs a prior best).
      let prevBest = 0;
      for (const ps of prior) for (const x of ps.sets) if (x.moveId === moveId && x.level === cur && !x.est) prevBest = Math.max(prevBest, x.reps);
      const best = Math.max(...reps);
      const pushEv = (type, level, value) => {
        const ev = { id: makeId(new Date(at)) + events.length, at, type, moveId, level, value };
        events.push(ev); s.events.push(ev);
      };

      mv.level = cur;
      if (reps.every((r) => r >= max)) {
        const nl = enough ? nextUsable(moveId, cur, bar) : undefined;
        if (nl !== undefined) {
          mv.level = nl; mv.target = rangeOf(moveId, nl, work)[0]; mv.missStreak = 0;
          pushEv('levelUp', nl, nl);
        } else {
          mv.target = max; mv.missStreak = 0;
        }
      } else {
        const nt = clamp(lowest + step, min, max);
        if (nt > mv.target) {
          mv.target = nt;
          pushEv('targetUp', cur, nt);
        }
        if (mean < min) {
          mv.missStreak += 1;
          if (mv.missStreak >= 2) {
            const pl = prevUsable(moveId, cur, bar);
            mv.missStreak = 0;
            if (pl !== undefined) {
              mv.level = pl;
              const [lo, hi] = rangeOf(moveId, pl, work);
              mv.target = Math.round((lo + hi) / 2);
              pushEv('levelDown', pl, pl);
            } else {
              mv.target = min;   // already the easiest level: ease the target to the range min (never raise it), no event
            }
          }
        } else {
          mv.missStreak = 0;
        }
      }
      if (prevBest > 0 && best > prevBest) pushEv('pb', cur, best);
    }
  }
  return { state: s, events };
}

export const trainingDates = (state) => [...new Set(state.sessions.map((x) => x.date))].sort();

const FAST_SPAN_MAX_DAYS = 31;   // cap per fast, so a bad import cannot mark months
export function fastingDates(state, now = new Date()) {
  const minMs = state.settings.fastMinHours * HOUR;
  const set = new Set();
  // A qualifying fast counts for every day after its start day, up to the day it ends (or today, if running).
  // So a 48 h fast never leaves a gap day mid-fast; an overnight fast still counts only on the morning it ends.
  const addSpan = (start, end) => {
    const last = todayStr(end), d = new Date(start); d.setHours(12, 0, 0, 0);
    for (let i = 0; i < FAST_SPAN_MAX_DAYS; i++) {
      d.setDate(d.getDate() + 1);
      const ds = todayStr(d); if (ds > last) break;
      set.add(ds);
    }
    set.add(last);
  };
  for (const f of state.fasts) {
    const start = new Date(f.start);
    const end = f.end ? new Date(f.end) : now;
    if (end.getTime() - start.getTime() >= minMs) addSpan(start, end);
  }
  return [...set].sort();
}

// ---------- planned rest days ----------
// settings.restDays: up to 2 weekdays (Mon = 0 ... Sun = 6). settings.restHistory: [{ from: date, days }] sorted by date, one entry per change, so a change
// only counts from the day it was made and never rewrites past streaks. Empty history with restDays set (an odd import) applies them throughout.
export const MAX_REST_DAYS = 2;
const cleanRest = (a) => [...new Set((Array.isArray(a) ? a : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].slice(0, MAX_REST_DAYS).sort((x, y) => x - y);   // the first two picked
export function restDaysAt(settings, date) {
  const h = settings && Array.isArray(settings.restHistory) ? settings.restHistory.filter((e) => e && typeof e.from === 'string') : [];
  if (!h.length) return cleanRest(settings && settings.restDays);
  let days = [];
  for (const e of h) if (e.from <= date) days = e.days;
  return cleanRest(days);
}
// (date) => is it a planned rest day on that date. null settings means none.
export const restFn = (settings) => (date) => restDaysAt(settings, date).includes(dowMon(date));
export function setRestDays(state, days, today = todayStr()) {
  const s = clone(state), next = cleanRest(days), cur = restDaysAt(s.settings, today);
  let h = (Array.isArray(s.settings.restHistory) ? s.settings.restHistory : []).filter((e) => e && typeof e.from === 'string');
  if (!h.length && cleanRest(s.settings.restDays).length) h = [{ from: '0000-01-01', days: cleanRest(s.settings.restDays) }];   // keep what was in force until today
  if (cur.join() !== next.join() || (!h.length && next.length)) {
    h = h.filter((e) => e.from !== today); h.push({ from: today, days: next }); h.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  }
  s.settings.restDays = next; s.settings.restHistory = h;
  return s;
}
// Rest days strictly between two dates (a < d < b): a planned rest day passed with no training since the last session.
export function restBetween(isRest, a, b) {
  const end = Math.min(dayNum(b), dayNum(a) + 366);
  for (let n = dayNum(a) + 1; n < end; n++) if (isRest(fromDayNum(n))) return true;
  return false;
}
// "Rested": the next session after a passed rest day (no training since the last session) gets the Tower bonus. One-off, so it never stacks.
export function restedPending(state, today) {
  const ds = trainingDates(state).filter((d) => d <= today);
  return !!ds.length && restBetween(restFn(state.settings), ds[ds.length - 1], today);
}

// ---------- streaks ----------
// isRest(date): optional; with it the result also has restDates. A planned rest day with no training is a free freeze: it keeps the streak, does not grow it and costs no freeze.
export function computeStreak(dates, today, isRest = null) {
  const set = new Set(dates);
  const past = [...set].filter((d) => d <= today).sort();
  const out = { current: 0, longest: 0, freezes: 0, frozenDates: [], doneToday: set.has(today) };
  if (isRest) out.restDates = [];   // the result keeps its old shape when no rest days are given
  if (!past.length) return out;
  let streak = 0, longest = 0, freezes = 0;
  const frozen = [], rested = [];
  const end = dayNum(today);
  for (let n = dayNum(past[0]); n <= end; n++) {
    const d = fromDayNum(n);
    if (set.has(d)) {
      streak += 1;
      if (streak % 7 === 0) freezes = Math.min(2, freezes + 1);
      longest = Math.max(longest, streak);
    } else if (isRest && isRest(d)) {
      rested.push(d);   // planned rest (today included): nothing to break, nothing to spend
    } else if (d === today) {
      // today not done yet: never breaks the streak
    } else if (freezes > 0) {
      freezes -= 1; frozen.push(d);
    } else {
      streak = 0;
    }
  }
  return { current: streak, longest, freezes, frozenDates: frozen, ...(isRest ? { restDates: rested } : {}), doneToday: out.doneToday };
}

export function heatmap(dates, frozenDates, today, weeks = 17, restDates = []) {
  const on = new Set(dates), fr = new Set(frozenDates || []), rs = new Set(restDates || []);
  const first = addDays(weekStartOf(today), -7 * (weeks - 1));
  const cols = [];
  for (let w = 0; w < weeks; w++) {
    const col = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(first, w * 7 + d);
      col.push({ date, on: on.has(date), frozen: fr.has(date), rest: rs.has(date) && !on.has(date), future: date > today });
    }
    cols.push(col);
  }
  return cols;
}

// ---------- fasting ----------
export const runningFast = (state) => state.fasts.find((f) => !f.end) || null;

export function startFast(state, now, goalHours) {
  if (runningFast(state)) return clone(state);
  const s = clone(state);
  s.fasts.push({
    id: makeId(now), start: toDate(now).toISOString(), end: null,
    goalHours: goalHours ?? s.settings.fastGoalHours, note: '', mood: null,
  });
  return s;
}

export function endFast(state, now) {
  const s = clone(state);
  const f = runningFast(s);
  if (!f) return s;
  const start = new Date(f.start).getTime();
  f.end = new Date(Math.max(toDate(now).getTime(), start + 60000)).toISOString();
  return s;
}

const isoOrThrow = (v, label) => {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new Error(`${label} is not a valid date and time.`);
  return d.toISOString();
};

export function editFast(state, id, patch = {}) {
  const s = clone(state);
  const f = s.fasts.find((x) => x.id === id);
  if (!f) throw new Error('Fast not found.');
  const next = { ...f };
  if ('start' in patch) next.start = isoOrThrow(patch.start, 'Start');
  if ('end' in patch) next.end = patch.end == null ? null : isoOrThrow(patch.end, 'End');
  if ('note' in patch) next.note = String(patch.note ?? '');
  if ('mood' in patch) {
    if (patch.mood != null && !(Number.isInteger(patch.mood) && patch.mood >= 1 && patch.mood <= 5)) throw new Error('Mood must be 1 to 5.');
    next.mood = patch.mood ?? null;
  }
  if ('goalHours' in patch) {
    if (!(Number(patch.goalHours) > 0)) throw new Error('Goal must be more than 0 hours.');
    next.goalHours = Number(patch.goalHours);
  }
  if (next.end && new Date(next.end) <= new Date(next.start)) throw new Error('The end must be after the start.');
  if (!next.end && s.fasts.some((x) => x.id !== id && !x.end)) throw new Error('Only one fast can be running.');
  Object.assign(f, next);
  return s;
}

export function deleteFast(state, id) {
  const s = clone(state);
  s.fasts = s.fasts.filter((f) => f.id !== id);
  return s;
}

export function deleteSession(state, id) {
  const s = clone(state);
  s.sessions = (s.sessions || []).filter((x) => x.id !== id);
  return s;
}

export function fastStage(hours) {
  let st = FAST_STAGES[0], i = 0;
  FAST_STAGES.forEach((x, k) => { if (hours >= x.fromH) { st = x; i = k; } });
  const nx = FAST_STAGES[i + 1];
  return { label: st.label, detail: st.detail, fromH: st.fromH, nextH: nx ? nx.fromH : null };
}

export function fastStats(state, now = new Date()) {
  const done = state.fasts
    .filter((f) => f.end)
    .map((f) => ({ id: f.id, start: f.start, end: f.end, hours: (new Date(f.end) - new Date(f.start)) / HOUR, goalHours: f.goalHours }))
    .sort((a, b) => new Date(a.end) - new Date(b.end));
  const last7 = done.slice(-7);
  return {
    avg7Hours: last7.length ? last7.reduce((a, b) => a + b.hours, 0) / last7.length : 0,
    longestHours: done.length ? Math.max(...done.map((x) => x.hours)) : 0,
    total: done.length,
    history: done.slice(-14),
  };
}

// ---------- progress ----------
export function weeklyVolume(state, today, weeks = 8) {
  const thisWeek = weekStartOf(today);
  const out = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const weekStart = addDays(thisWeek, -7 * i);
    const weekEnd = addDays(weekStart, 6);
    let sets = 0, reps = 0;
    for (const se of state.sessions) {
      if (se.date >= weekStart && se.date <= weekEnd) {
        sets += se.sets.length;
        // Reps only: core is logged in seconds, so it is left out.
        reps += se.sets.reduce((a, b) => a + (MOVES[b.moveId] && MOVES[b.moveId].unit === 'sec' ? 0 : (b.reps || 0)), 0);
      }
    }
    out.push({ weekStart, sets, reps });
  }
  return out;
}

// Ladder position per move per week: level index + progress through that level's rep range, plus 1 (level 1 at the bottom = 1.0).
export function moveTrend(state, today, weeks = 8) {
  const thisWeek = weekStartOf(today), work = workOf(state);
  const starts = Array.from({ length: weeks }, (_, i) => addDays(thisWeek, -7 * (weeks - 1 - i)));
  return Object.values(MOVES).map((m) => {
    const usable = usableLevelIdx(m.id, state.settings.pullupBar);
    const points = starts.map((weekStart) => {
      const weekEnd = addDays(weekStart, 6);
      let top = -1, best = 0;
      for (const se of state.sessions) if (se.date >= weekStart && se.date <= weekEnd) for (const x of se.sets) {
        if (x.moveId !== m.id || x.level == null || x.est) continue;   // est = pre-filled, never logged
        if (x.level > top) { top = x.level; best = 0; }
        if (x.level === top) best = Math.max(best, x.reps || 0);
      }
      if (top < 0) return { weekStart, score: null };
      let idx = usable.indexOf(top);
      if (idx < 0) idx = Math.max(0, usable.filter((i) => i < top).length - 1);
      const range = rangeOf(m.id, top, work);
      const frac = range[1] > range[0] ? clamp((best - range[0]) / (range[1] - range[0]), 0, 1) : 1;
      return { weekStart, score: idx + frac + 1, idx, frac };
    });
    return { moveId: m.id, name: m.name, unit: m.unit, levelsTotal: usable.length, points };
  });
}

export function moveProgress(state) {
  return Object.values(MOVES).map((m) => {
    const ms = state.moves[m.id] || defaultMove(m.id);
    const usable = usableLevelIdx(m.id, state.settings.pullupBar);
    const level = effectiveLevel(state, m.id);
    const idx = Math.max(0, usable.indexOf(level));
    const range = rangeOf(m.id, level, workOf(state));
    const frac = range[1] > range[0] ? clamp((ms.target - range[0]) / (range[1] - range[0]), 0, 1) : 1;
    let best = 0;
    for (const se of state.sessions) for (const x of se.sets) if (x.moveId === m.id && x.level === level && !x.est) best = Math.max(best, x.reps);
    return {
      moveId: m.id, name: m.name, unit: m.unit, level, levelName: m.levels[level].name, idx, frac,
      levelsTotal: usable.length, target: clamp(ms.target, range[0], range[1]), range, capped: isCapped(m.id, level, workOf(state)),
      pct: Math.round(clamp(((idx + frac) / usable.length) * 100, 0, 100)), best,
    };
  });
}

// ---------- per-move trend ----------
export const TREND_MIN = 4;        // sessions at the current level before a trend is shown
export const TREND_CAP = 20;       // "20+ sessions" is the furthest we look ahead
// Least-squares line through [{x, y}]. Returns { slope, intercept } or null with fewer than 2 points or all the same x.
export function leastSquares(pts) {
  const n = pts.length;
  if (n < 2) return null;
  const mx = pts.reduce((a, p) => a + p.x, 0) / n, my = pts.reduce((a, p) => a + p.y, 0) / n;
  let sxx = 0, sxy = 0;
  for (const p of pts) { sxx += (p.x - mx) ** 2; sxy += (p.x - mx) * (p.y - my); }
  if (!sxx) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx };
}
// Sessions until the lowest set reaches the max at the given gain per session. null when there is no gain to work with.
// Rounded up (never promise early), at least 1, and capped: { sessions, over } where over means "more than the cap".
export function sessionsToLevelUp(lowest, max, slope) {
  if (!(slope >= 0.05)) return null;
  const n = Math.max(1, Math.ceil((max - lowest) / slope - 1e-9));
  return { sessions: Math.min(n, TREND_CAP), over: n > TREND_CAP };
}
// Everything the detail sheet needs for one move. Minimum days are left out, like in progression.
// points: every session with sets for this move, oldest first, { date, level, mean, lowest }. cur: the ones at the current level.
// fit: trend line values for cur (index based, so "per session"). markers: indexes into points where the level went up.
export function moveSeries(state, moveId) {
  const m = MOVES[moveId], level = effectiveLevel(state, moveId), work = workOf(state);
  const sess = state.sessions.filter((se) => !se.minimum && se.sets && se.sets.some((x) => x.moveId === moveId && x.level != null)).sort((a, b) => (a.startedAt || a.date) < (b.startedAt || b.date) ? -1 : 1);
  const points = [];
  for (const se of sess) {
    const byLv = new Map();
    for (const x of se.sets) if (x.moveId === moveId && x.level != null) byLv.set(x.level, [...(byLv.get(x.level) || []), setReps(x)]);
    for (const [lv, r] of [...byLv].sort((a, b) => a[0] - b[0])) points.push({ date: se.date, level: lv, mean: r.reduce((a, b) => a + b, 0) / r.length, lowest: Math.min(...r) });
  }
  const markers = [];
  points.forEach((p, i) => { if (i && p.level > points[i - 1].level) markers.push(i); });
  const cur = points.filter((p) => p.level === level);
  const max = rangeOf(moveId, level, work)[1];
  const ls = cur.length >= TREND_MIN ? leastSquares(cur.map((p, i) => ({ x: i, y: p.mean }))) : null;
  const slope = ls ? ls.slope : null;
  const flat = !!ls && !(slope >= 0.05);
  const est = ls && !flat ? sessionsToLevelUp(cur[cur.length - 1].lowest, max, slope) : null;
  return {
    moveId, unit: m.unit, level, levelName: m.levels[level].name, max, capped: isCapped(moveId, level, work), top: nextUsable(moveId, level, state.settings.pullupBar) === undefined, points, markers, cur, need: TREND_MIN,
    enough: cur.length >= TREND_MIN, slope, flat, est, fit: ls ? cur.map((p, i) => ls.intercept + ls.slope * i) : null,
  };
}

// ---------- rep totals ----------
// Reps (or seconds for 'sec' moves) per move. Every set counts: minimum days, legacy sets, and both sides of per-side sets.
const setReps = (x) => (Number.isFinite(x && x.reps) ? x.reps : 0);
export function repTotals(state, today) {
  const wk = weekStartOf(today), mo = addDays(today, -29);
  const acc = Object.fromEntries(MOVE_LIST.map((m) => [m.id, { today: 0, week: 0, month: 0, allTime: 0, lv: new Map() }]));
  for (const se of state.sessions) {
    for (const x of se.sets || []) {
      const a = acc[x.moveId];
      if (!a) continue;
      const r = setReps(x);
      a.allTime += r;
      if (se.date <= today) {
        if (se.date === today) a.today += r;
        if (se.date >= wk) a.week += r;
        if (se.date >= mo) a.month += r;
      }
      const key = x.level == null ? `legacy:${x.legacy || ''}` : `lv:${x.level}`;
      const e = a.lv.get(key) || { level: x.level ?? null, name: x.level == null ? (x.legacy || 'Retired exercise') : (MOVES[x.moveId].levels[x.level] || {}).name || `Level ${x.level + 1}`, allTime: 0 };
      e.allTime += r;
      a.lv.set(key, e);
    }
  }
  return MOVE_LIST.map((m) => {
    const a = acc[m.id];
    const levels = [...a.lv.values()].sort((p, q) => q.allTime - p.allTime || (p.level ?? 99) - (q.level ?? 99));
    return { moveId: m.id, name: m.name, unit: m.unit, today: a.today, week: a.week, month: a.month, allTime: a.allTime, levels };
  });
}

// Totals for one session's sets: [{ moveId, name, unit, total, bothSides }] in first-seen order.
export function sessionTotals(sets) {
  const out = new Map();
  for (const x of sets || []) {
    if (!MOVES[x.moveId]) continue;
    const e = out.get(x.moveId) || { moveId: x.moveId, name: MOVES[x.moveId].name, unit: MOVES[x.moveId].unit, total: 0, bothSides: false };
    e.total += setReps(x);
    if (x.side) e.bothSides = true;
    out.set(x.moveId, e);
  }
  return [...out.values()];
}

export const recentEvents = (state, n = 10) => state.events.slice().reverse().slice(0, n);

// ---------- growth ----------
export function growthOffer(state, today) {
  const cur = state.settings.sessionMinutes;
  const i = SESSION_MINUTES_STEPS.indexOf(cur);
  if (i === -1 || i >= SESSION_MINUTES_STEPS.length - 1) return null;
  const dis = state.settings.growthDismissedAt;
  if (dis && dayNum(today) - dayNum(todayStr(new Date(dis))) <= 14) return null;
  const days = new Set(trainingDates(state));
  const thisWeek = weekStartOf(today);
  for (let w = 1; w <= 4; w++) {
    const ws = addDays(thisWeek, -7 * w);
    let n = 0;
    for (let d = 0; d < 7; d++) if (days.has(addDays(ws, d))) n++;
    if (n < 5) return null;
  }
  return { minutes: SESSION_MINUTES_STEPS[i + 1] };
}

export function acceptGrowth(state) {
  const s = clone(state);
  const i = SESSION_MINUTES_STEPS.indexOf(s.settings.sessionMinutes);
  if (i !== -1 && i < SESSION_MINUTES_STEPS.length - 1) s.settings.sessionMinutes = SESSION_MINUTES_STEPS[i + 1];
  s.settings.growthDismissedAt = null;
  return s;
}

export function dismissGrowth(state, now) {
  const s = clone(state);
  s.settings.growthDismissedAt = toDate(now).toISOString();
  return s;
}

// ---------- pull-up bar ----------
export function barUnlockDue(state) {
  if (state.settings.pullupBar) return false;
  const ms = state.moves.row || defaultMove('row');
  const usable = usableLevelIdx('row', false);
  return ms.level === usable[usable.length - 1] && ms.target >= rangeOf('row', ms.level, workOf(state))[1];
}

export function setPullupBar(state, on) {
  const s = clone(state);
  const due = barUnlockDue(state);
  s.settings.pullupBar = !!on;
  for (const m of Object.values(MOVES)) {
    if (!m.levels.some((l) => l.requiresBar)) continue;
    const ms = s.moves[m.id];
    if (on && due && m.id === 'row') {
      ms.level = nextUsable('row', ms.level, true);
      ms.target = rangeOf('row', ms.level, workOf(s))[0]; ms.missStreak = 0;
    } else if (!on && m.levels[ms.level].requiresBar) {
      ms.level = prevUsable(m.id, ms.level, false) ?? 0;
      ms.target = rangeOf(m.id, ms.level, workOf(s))[1]; ms.missStreak = 0;
    }
  }
  return s;
}

// ---------- backup ----------
export function backupDue(state, now) {
  const { lastBackupAt, createdAt } = state.settings;
  const t = toDate(now).getTime();
  if (!lastBackupAt) return !!createdAt && t - new Date(createdAt).getTime() > 7 * DAY_MS;
  return t - new Date(lastBackupAt).getTime() > 7 * DAY_MS;
}

export function markBackedUp(state, now) {
  const s = clone(state);
  s.settings.lastBackupAt = toDate(now).toISOString();
  return s;
}

// Pull stored targets above the fitted max (for the current work time) down to it. Levels are never touched. Pure; works on any saved shape.
export function clampTargets(state) {
  const s = clone(state), work = workOf(s);
  for (const id of Object.keys(MOVES)) {
    const mv = s.moves && s.moves[id];
    if (!isObj(mv) || !Number.isFinite(mv.target)) continue;
    const lv = clamp(Number.isInteger(mv.level) ? mv.level : 0, 0, MOVES[id].levels.length - 1);
    const hi = rangeOf(id, lv, work)[1];
    if (mv.target > hi) mv.target = hi;
  }
  return s;
}

// ---------- migration (state.version 1 -> 2) ----------
// v2 replaces the hinge and row ladders. Old level -> new level. Levels marked removed have no new equivalent.
const LEGACY = {
  hinge: {
    map: { 0: 0, 1: 0, 2: 1, 3: 3 },
    names: ['Two-hand KB swing', 'One-arm KB swing (alternate sets)', 'Single-leg RDL with KB', 'Tempo single-leg RDL (3s down)'],
    removed: (old) => old <= 1,
  },
  row: {
    map: { 0: 1, 1: 1, 2: 1, 3: 1, 4: 5, 5: 6, 6: 7 },
    names: ['One-arm KB row', 'Tempo KB row (3s down)', 'Paused KB row (2s at top)', '1.5-rep KB row', 'Negative pull-up (5s down)', 'Chin-up', 'Pull-up'],
    removed: (old) => old <= 3,
  },
};
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);

// New level for an old level index, or null if the exercise was removed.
function newLevel(moveId, old) {
  const lg = LEGACY[moveId];
  if (!lg || !Number.isInteger(old)) return old;
  return lg.removed(old) ? null : (lg.map[old] ?? old);
}
function remapRecord(rec, moveId, withValue) {
  const lg = LEGACY[moveId];
  if (!isObj(rec) || !lg || !Number.isInteger(rec.level)) return;
  const old = rec.level;
  const nl = newLevel(moveId, old);
  if (nl === null) rec.legacy = lg.names[old] ?? `Level ${old + 1}`;
  rec.level = nl;
  if (withValue && Number.isInteger(rec.value)) rec.value = newLevel(moveId, rec.value);
}

// Pure and idempotent: a state at version 2 or higher is returned unchanged (as a copy).
export function migrate(state) {
  if (!isObj(state)) return state;
  if ((state.version ?? 1) >= 2) return clone(state);
  const s = clone(state);
  s.version = 2;
  s.settings = isObj(s.settings) ? s.settings : {};
  if (s.settings.workSec == null) s.settings.workSec = DEFAULT_WORK_SEC;
  s.moves = isObj(s.moves) ? s.moves : {};
  for (const [id, lg] of Object.entries(LEGACY)) {
    const mv = s.moves[id];
    if (!isObj(mv)) continue;
    const old = Number.isInteger(mv.level) ? mv.level : 0;
    mv.level = newLevel(id, old) ?? (lg.map[old] ?? 0);
    if (lg.removed(old)) { mv.calibrated = false; mv.missStreak = 0; }
  }
  for (const id of ['hamcurl', 'calf']) if (!isObj(s.moves[id])) s.moves[id] = defaultMove(id);
  for (const id of Object.keys(MOVES)) {
    const mv = s.moves[id];
    if (!isObj(mv)) continue;
    mv.level = clamp(Number.isInteger(mv.level) ? mv.level : 0, 0, MOVES[id].levels.length - 1);
    const [lo, hi] = rangeOf(id, mv.level, s.settings.workSec);
    mv.target = clamp(Number.isFinite(mv.target) ? mv.target : lo, lo, hi);
  }
  for (const se of Array.isArray(s.sessions) ? s.sessions : []) {
    for (const x of Array.isArray(se && se.sets) ? se.sets : []) if (isObj(x)) remapRecord(x, x.moveId, false);
  }
  for (const e of Array.isArray(s.events) ? s.events : []) {
    if (isObj(e)) remapRecord(e, e.moveId, e.type === 'levelUp' || e.type === 'levelDown');
  }
  return s;
}

// Adjust water/electrolyte check-in count on the currently running fast. Pure.
export function addFastWater(state, delta = 1) {
  const s = clone(state);
  const run = (s.fasts || []).find((f) => !f.end);
  if (!run) return s;
  const cur = Number.isFinite(run.water) ? run.water : 0;
  run.water = Math.max(0, Math.min(30, cur + delta));
  return s;
}

// Next fasting stage after `hours` (null once at the final stage).
export function nextFastStage(hours) {
  const h = Math.max(0, hours || 0);
  for (let i = 0; i < FAST_STAGES.length; i++) {
    if (FAST_STAGES[i].fromH > h) {
      const prev = FAST_STAGES[Math.max(0, i - 1)];
      const span = Math.max(1e-6, FAST_STAGES[i].fromH - prev.fromH);
      return { stage: FAST_STAGES[i], remainH: FAST_STAGES[i].fromH - h, pct: clamp((h - prev.fromH) / span, 0, 1) };
    }
  }
  return null;
}

// Rolling 7-day working sets per movement pattern (L+R pair = 1 set), benchmarked against Iversen et al. (2021) >= 4 sets/week effective threshold.
export const WEEKLY_SET_TARGET = 4;
export function weeklySetCounts(state, today = todayStr()) {
  const from = addDays(today, -6);
  const counts = {};
  for (const ss of state.sessions || []) {
    if (!ss || !ss.date || ss.date < from || ss.date > today) continue;
    for (const x of ss.sets || []) {
      if (x && x.side !== 'R' && x.moveId) counts[x.moveId] = (counts[x.moveId] || 0) + 1;
    }
  }
  return Object.fromEntries(MOVE_LIST.map((m) => [m.id, { sets: counts[m.id] || 0, target: WEEKLY_SET_TARGET, met: (counts[m.id] || 0) >= WEEKLY_SET_TARGET }]));
}
