// Constants for streaks. No DOM, no dependencies.

// Level helper. opts may hold: perSide (two slots, left then right), range [min,max] (overrides the move range),
// requiresBar (needs a pull-up bar), rir2 (stop about 2 reps before failure).
const L = (name, cue, opts = {}) => ({ name, cue, ...opts });

export const TOE_RULE = 'Toe check: mild discomfort up to 3/10 is OK if it settles by next morning. Sharper pain: stop and drop a level. Confirm this rule with your physio.';
const TABLE_RULE = 'Test the table first. It must not tip.';

const MOVE_LIST = [
  {
    id: 'hpush', name: 'Push-up', unit: 'reps', range: [6, 15],
    levels: [
      L('Standard push-up', 'Hands under shoulders, straight line. Lower 2s to a full chest stretch, press cleanly.'),
      L('Deficit push-up (hands on books)', 'Hands on books. Lower 2s until your chest drops past them for a deep stretch, then press.'),
      L('Diamond push-up', 'Hands close under your chest, elbows tucked. Control the 2s descent to full depth.'),
      L('Feet-elevated push-up', 'Feet on a chair, hips level. Lower slowly to a full chest stretch, press strong.'),
      L('Archer push-up', 'Lower 2s over one arm to a deep stretch while the other arm stays straight.', { range: [6, 12] }),
      L('Pseudo-planche push-up', 'Hands by your hips, lean forward over them. Control the descent, keep shoulders protracted at top.', { range: [5, 12] }),
      L('Assisted one-arm push-up', 'One hand under your chest, the other lightly on a book. Lower under control.', { perSide: true, range: [3, 8], rir2: true }),
    ],
  },
  {
    id: 'vpush', name: 'Overhead push', unit: 'reps', range: [6, 12],
    levels: [
      L('KB press 10kg', 'Press straight up to full overhead lockout, ribs down. Lower 2s back to the rack.', { perSide: true, range: [6, 12] }),
      L('Tempo KB press (3s down)', 'Press up fast, lower for a slow count of three back to your shoulder.', { perSide: true, range: [4, 8] }),
      L('Pike push-up', 'Hips high, lower the top of your head forward of your hands for a deep shoulder stretch.', { range: [6, 12] }),
      L('Elevated pike push-up', 'Feet on a chair, hips high, lower under control to full overhead depth.', { range: [5, 10] }),
      L('Wall handstand negatives', 'Kick up to the wall, lower slowly for five seconds with elbows tracking in.', { range: [2, 5], rir2: true }),
    ],
  },
  {
    id: 'squat', name: 'Squat', unit: 'reps', range: [8, 15],
    levels: [
      L('Goblet squat', 'Hold the bell at your chest. Sit deep between your knees (full stretch), drive up tall.', { range: [8, 15] }),
      L('Tempo goblet squat (3s down, 1s pause)', 'Lower for three to full depth, pause one in the stretch, then stand.', { range: [4, 8] }),
      L('Split squat holding KB', 'Back knee drops straight down, front knee tracks over toes for a deep quad stretch.', { perSide: true, range: [8, 15] }),
      L('Front-foot-elevated split squat', 'Front foot on a book, sink deep into the bottom stretch with control.', { perSide: true, range: [8, 15] }),
      L('Skater squat', 'Back foot behind you, lower 2s and tap the knee softly without bouncing.', { perSide: true, range: [5, 10] }),
      L('Pistol squat to box', 'Control the 2s descent to a box on one leg, stand without rocking.', { perSide: true, range: [3, 8], rir2: true }),
    ],
  },
  {
    id: 'hinge', name: 'Hinge', unit: 'reps', range: [8, 15],
    levels: [
      L('Single-leg hip thrust (shoulders on couch)', 'Shoulders on the couch edge, one foot flat. Drive through the heel, pause 1s at the top.', { perSide: true, range: [8, 15] }),
      L('Single-leg RDL with KB', 'Soft knee, hips square. Hinge slowly until you feel a deep hamstring stretch, then drive hips through.', { perSide: true, range: [8, 12] }),
      L('Paused single-leg hip thrust (KB on hip, 2s at top)', 'Shoulders on the couch edge, bell on your hip. Hold the top squeeze for two seconds.', { perSide: true, range: [6, 12] }),
      L('Tempo single-leg RDL (3s down)', 'Lower for a slow count of three into a deep hamstring stretch, then stand tall.', { perSide: true, range: [4, 8] }),
    ],
  },
  {
    id: 'hamcurl', name: 'Hamstring curl', unit: 'reps', range: [8, 15],
    levels: [
      L('Towel leg curl (both legs)', 'On your back, heels on a towel. Keep hips high, pull heels in, slide out 2-3s under tension.', { range: [8, 15] }),
      L('Towel leg curl, slow return (3s out)', 'Hips high. Pull heels in fast, slide out for a slow count of three to full extension.', { range: [5, 10] }),
      L('Single-leg towel curl', 'One heel on the towel, other leg up. Keep hips high, pull in, slide out slowly.', { perSide: true, range: [5, 10] }),
      L('Nordic negatives, short range (feet under the couch)', 'Kneel on a cushion, feet hooked under the couch. Lower slowly with hips straight, catch with hands.', { range: [3, 6], rir2: true }),
      L('Nordic negatives, full range', 'Kneel on a cushion, feet hooked under the couch. Lower slowly all the way, catch with hands.', { range: [3, 6], rir2: true }),
    ],
  },
  {
    id: 'calf', name: 'Calf raise', unit: 'reps', range: [10, 20],
    levels: [
      L('Calf raise off a book (both legs, 2s stretch)', `Balls of your feet on a book, heels down for a 2-second bottom stretch, then rise high. ${TOE_RULE}`, { range: [12, 20] }),
      L('Single-leg calf raise off a book', `One foot on the book, pause 2s in the deep bottom stretch, then rise high. ${TOE_RULE}`, { perSide: true, range: [8, 15] }),
      L('Slow single-leg calf raise (3s down, 2s stretch)', `Rise high, lower for three seconds, then hold the deep bottom stretch for two. ${TOE_RULE}`, { perSide: true, range: [5, 8] }),
      L('Single-leg calf raise holding KB', `Hold the bell on the working side, pause 2s in the bottom stretch, then rise high. ${TOE_RULE}`, { perSide: true, range: [8, 15] }),
    ],
  },
  {
    id: 'row', name: 'Row', unit: 'reps', range: [8, 15],
    levels: [
      L('Towel door row', 'Loop a towel around both handles of a solid, open door. Let shoulders protract at bottom, pull chest to door and pause 1s.', { range: [8, 15] }),
      L('Inverted row under a table, knees bent', `Lie under a sturdy table, grip the edge. Full arm stretch at bottom, pull chest up and squeeze shoulder blades. ${TABLE_RULE}`, { range: [8, 15] }),
      L('Inverted row, legs straight', `Straight legs, heels on floor. Full stretch at bottom, pull chest to table and hold 1s. ${TABLE_RULE}`, { range: [6, 12] }),
      L('Paused inverted row (2s at top)', `Pull your chest to the table edge, hold the top squeeze for two seconds, lower 2s. ${TABLE_RULE}`, { range: [5, 10] }),
      L('Feet-elevated inverted row', `Feet on a chair, body straight. Full bottom stretch, pull chest to the table edge. ${TABLE_RULE}`, { range: [6, 12] }),
      L('Negative pull-up (5s down)', 'Jump or step to the top, lower smoothly for five seconds to a full dead hang.', { requiresBar: true, range: [2, 5] }),
      L('Chin-up', 'Palms facing you, start from a full hang, pull chin over bar, lower 2s.', { requiresBar: true, range: [3, 8] }),
      L('Pull-up', 'Palms facing away, start from a full hang, pull chin over bar, lower 2s.', { requiresBar: true, range: [3, 8] }),
    ],
  },
  {
    id: 'core', name: 'Core', unit: 'sec', range: [20, 40],
    levels: [
      L('Dead bug', 'Lower back flat, move opposite arm and leg slowly.'),
      L('Hollow hold', 'Lower back pressed down, arms and legs off the floor.'),
      L('KB suitcase carry (switch hands halfway)', 'Walk tall with the bell at your side.'),
      L('Hollow rocks', 'Hold the hollow shape and rock back and forth.'),
      L('Tuck L-sit (between two chairs)', 'Push down on the chairs, lift your knees off the floor.', { range: [10, 30] }),
    ],
  },
];

// Realistic seconds per rep at the prescribed tempo (rep-based moves only), one per level in ladder order. rangeOf uses it to cap the range to the work window.
// Slow reps add up: "3s down, 1s pause" is about 3 + 1 + 1 to reset = 5. Core is timed, so it has none.
const SEC = {
  hpush: [2, 2.5, 2.5, 2.5, 3.5, 3, 4],
  vpush: [2.5, 5, 2.5, 3, 7],
  squat: [2.5, 5, 3, 3.5, 4, 5],
  hinge: [2.5, 3.5, 4, 5],
  hamcurl: [2.5, 4.5, 3.5, 6, 7],
  calf: [3.5, 3, 6, 3],
  row: [2.5, 2.5, 3, 4, 3, 7, 3.5, 3.5],
};
for (const m of MOVE_LIST) if (SEC[m.id]) m.levels.forEach((l, i) => { l.sec = SEC[m.id][i]; });

// MOVES is an object keyed by move id (use MOVE_LIST for an ordered array).
export const MOVES = Object.fromEntries(MOVE_LIST.map((m) => [m.id, m]));
export { MOVE_LIST };

// Short plural names for rep totals ("46 push-ups"). Core is timed, so it is shown as time.
export const MOVE_NOUNS = {
  hpush: 'Push-ups', vpush: 'Overhead presses', squat: 'Squats', hinge: 'Hinges',
  hamcurl: 'Hamstring curls', calf: 'Calf raises', row: 'Rows', core: 'Core',
};

export const DAYS = [
  // 6 moves a day, emphasis first. sessionPlan trains the ones with the fewest recent sets (pickMoves), so every move gets a fair share at any length
  { id: 'upper', name: 'Upper', moves: ['hpush', 'row', 'vpush', 'core', 'calf', 'hinge'] },
  { id: 'legs', name: 'Legs', moves: ['squat', 'hamcurl', 'calf', 'hinge', 'core', 'vpush'] },
  { id: 'full', name: 'Full body', moves: ['hinge', 'hpush', 'row', 'squat', 'hamcurl', 'core'] },
];

// Names for every day id ever stored, so old sessions (push, legs, pull) still display.
export const DAY_NAMES = { upper: 'Upper', legs: 'Legs', full: 'Full body', push: 'Push', pull: 'Pull + core' };
export const dayName = (id) => DAY_NAMES[id] || 'Session';

// Optional 60-second movement prep before starting an EMOM (reduces cold-start strain and boosts first-set force).
export const DAY_WARMUPS = {
  upper: '60s prep: 10 arm circles, 6 slow scap push-ups, 6 light shoulder presses or rows.',
  legs: '60s prep: 8 bodyweight squats, 6 hip hinges, 6 gentle ankle rocks each side.',
  full: '60s prep: 8 bodyweight squats, 6 arm circles, 5 slow push-ups, 5 hip hinges.',
};

export const WORK_SEC_CHOICES = [30, 40, 45];
export const DEFAULT_WORK_SEC = 40;

export const FAST_STAGES = [
  { fromH: 0, label: 'Fed state', detail: 'Your body is still digesting and using the energy from your last meal.' },
  { fromH: 4, label: 'Blood sugar settling', detail: 'Insulin falls and your body starts using stored sugar.' },
  { fromH: 12, label: 'Switching to fat', detail: 'Stored sugar runs low and fat use starts to rise.' },
  { fromH: 16, label: 'Fat burning ramps up', detail: 'Fat is now a main fuel source for your body.' },
  { fromH: 24, label: 'Deep fast', detail: 'A long fast. Drink water and listen to your body.' },
];

export const FAST_PRESETS = [
  { id: 'circadian', label: 'Circadian', hours: 13 },
  { id: '16-8', label: '16:8', hours: 16 },
  { id: '18-6', label: '18:6', hours: 18 },
  { id: '20-4', label: '20:4', hours: 20 },
  { id: 'custom', label: 'Custom', hours: null },
];

export const SESSION_MINUTES_STEPS = [10, 15, 20];
export const MINIMUM_MINUTES = 3;
