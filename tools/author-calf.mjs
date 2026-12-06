// Generates js/form/poses/calf.gen.js (levels 0-3 of the calf raise ladder).
// Run: node tools/author-calf.mjs [--report]
import { writeFileSync } from 'node:fs';
import { solve, newPose, both, one, clonePose, keyframe, phaseFn, round } from './solve.mjs';
import { fk, flexionDeg } from '../js/form/skeleton.js';

const REPORT = process.argv.includes('--report');
const DT = 0.125;
const lerp = (a, b, s) => a + (b - a) * s;
const jp = (p) => ({ root: { pos: p.root.pos.map((v) => round(v)), rot: p.root.rot.map((v) => round(v, 2)) }, joints: keyframe(0, p).joints });

const BOOK_H = 0.09; // book stack height (m)
const TOE_Z = 0.14;  // ball of foot on the back half of the book, heel hangs free behind

// s = 0: deep bottom stretch (heel below book top, dorsiflexed); s = 1: high top rise (plantarflexed)
function calfFrame(warm, { single, s, kb = false, lean = 0, kneeBend = 4, extra = {} }) {
  const pose = clonePose(warm);
  const heelY = lerp(0.025, BOOK_H + 0.085, s);
  const rootY = lerp(0.95 + BOOK_H - 0.055, 0.95 + BOOK_H + 0.085, s);
  pose.root.pos = [single ? -0.09 : 0, rootY, 0];
  pose.root.rot = [lean, 0, 0];
  pose.joints.neck = [-0.4 * lean, 0, 0];
  pose.joints.head = [-0.2 * lean, 0, 0];
  if (kb) {
    pose.joints.shoulder_L = [4, 0, 8];
    pose.joints.elbow_L = [6, 0, 0];
    pose.joints.shoulder_R = [0, 0, 14];
    pose.joints.elbow_R = [10, 0, 0];
  } else {
    pose.joints.shoulder_L = [0, 0, 10]; pose.joints.elbow_L = [12, 0, 0];
    pose.joints.shoulder_R = [0, 0, 10]; pose.joints.elbow_R = [12, 0, 0];
  }
  if (single) {
    // non-working right leg bent behind, clear of the book
    pose.joints.hip_R = [-6, 0, 4];
    pose.joints.knee_R = [82, 0, 0];
    pose.joints.ankle_R = [-25, 0, 0];
  }
  for (const [k, v] of Object.entries(extra)) pose.joints[k] = [...v];

  const free = single
    ? [
        'root.pos.1', 'root.pos.2',
        one('hip', 'L', 0, { min: -15, max: 40 }),
        one('knee', 'L', 0, { min: 0, max: 50 }),
        one('ankle', 'L', 0, { min: -48, max: 38 }),
        one('toe', 'L', 0, { min: -60, max: 50 }),
      ]
    : [
        'root.pos.1', 'root.pos.2',
        both('hip', 0, { min: -15, max: 40 }),
        both('knee', 0, { min: 0, max: 50 }),
        both('ankle', 0, { min: -48, max: 38 }),
        both('toe', 0, { min: -60, max: 50 }),
      ];

  const T = [];
  if (single) {
    T.push(
      { p: 'toe_L', x: 0, y: BOOK_H, z: TOE_Z },
      { p: 'toetip_L', y: BOOK_H, w: 0.8 },
      { p: 'heel_L', y: heelY, w: 0.9 },
      { p: 'hip_L', z: 0.02, w: 0.2 },
    );
  } else {
    for (const [S, sx] of [['L', 1], ['R', -1]]) {
      T.push(
        { p: `toe_${S}`, x: sx * 0.09, y: BOOK_H, z: TOE_Z },
        { p: `toetip_${S}`, y: BOOK_H, w: 0.8 },
        { p: `heel_${S}`, y: heelY, w: 0.9 },
      );
    }
    T.push({ p: 'root', z: 0.02, w: 0.2 });
  }
  const priors = single
    ? [{ path: 'joints.knee_L.0', value: kneeBend, w: 0.15 }, { path: 'joints.hip_L.0', value: lean, w: 0.08 }]
    : [{ path: 'joints.knee_L.0', value: kneeBend, w: 0.15 }, { path: 'joints.hip_L.0', value: lean, w: 0.08 }];

  return solve(pose, { free, targets: T, priors, iters: 160 });
}

function buildCalf(name, { single, kb = false, segs }) {
  const { total, at } = phaseFn(segs);
  const G = 24, grid = [];
  let warm = newPose(), worst = 0;
  for (let g = 0; g <= G; g++) {
    const r = calfFrame(warm, { single, kb, s: g / G });
    warm = r.pose; worst = Math.max(worst, r.err); grid.push(r.pose);
  }
  const poseAt = (s) => {
    const x = Math.min(G - 1e-9, Math.max(0, s) * G), i = Math.floor(x), f = x - i;
    const a = grid[i], b = grid[i + 1], p = clonePose(a);
    for (let k = 0; k < 3; k++) p.root.pos[k] = lerp(a.root.pos[k], b.root.pos[k], f);
    for (let k = 0; k < 3; k++) p.root.rot[k] = lerp(a.root.rot[k], b.root.rot[k], f);
    for (const j of Object.keys(a.joints)) p.joints[j] = a.joints[j].map((v, k) => lerp(v, b.joints[j][k], f));
    return p;
  };
  const frames = [], n = Math.round(total / DT);
  for (let i = 0; i < n; i++) { const t = i * DT; frames.push({ t, s: at(t), pose: poseAt(at(t)) }); }
  const kfs = frames.map((f) => keyframe(f.t, f.pose));
  kfs.push({ ...kfs[0], t: total });

  // keyT: bottom stretch (minimum s)
  const botF = frames.reduce((a, f) => (f.s < a.s ? f : a));

  // wrong poses
  const wr = {};
  { // bouncing / cutting the bottom stretch short (heel barely drops to level)
    const r = calfFrame(grid[12], { single, kb, s: 0.42 });
    wr.shallow = jp(r.pose);
  }
  { // bending the knee instead of driving through the ankle
    const r = calfFrame(grid[18], { single, kb, s: 0.72, kneeBend: 34, lean: 10 });
    wr.knee = jp(r.pose);
  }
  { // leaning forward at the hips instead of rising straight up
    const r = calfFrame(grid[22], { single, kb, s: 0.9, lean: 22, extra: { spine: [10, 0, 0] } });
    wr.lean = jp(r.pose);
  }

  const contacts = single ? ['toe_L'] : ['toe_L', 'toe_R'];
  const support = single ? { toe_L: BOOK_H } : { toe_L: BOOK_H, toe_R: BOOK_H };
  const props = [{ type: 'books', pos: [0, 0, TOE_Z + 0.04], size: [0.36, BOOK_H, 0.24] }];
  if (kb) props.push({ type: 'kettlebell', attach: 'wrist_L', offset: [0, -0.115, 0], heldBy: ['wrist_L'] });

  if (REPORT) {
    const f0 = fk(grid[0]), f1 = fk(grid[G]);
    console.log(name, 'worst', worst.toFixed(4), 'heelY bot/top', f0.heel_L[1].toFixed(3), f1.heel_L[1].toFixed(3), 'ank bot/top', flexionDeg(grid[0], 'ankle_L').toFixed(0), flexionDeg(grid[G], 'ankle_L').toFixed(0));
  }
  return { duration: total, keyT: round(botF.t, 2), contacts, support, props, keyframes: kfs, wrong: wr };
}

// loops start at top (s=1): lower -> bottom 2s stretch -> rise -> brief top hold
const out = {
  0: buildCalf('both-legs', { single: false, segs: [[2, 1, 0], [2, 0, 0], [1, 0, 1], [0.5, 1, 1]] }),
  1: buildCalf('single-leg', { single: true, segs: [[2, 1, 0], [2, 0, 0], [1, 0, 1], [0.5, 1, 1]] }),
  2: buildCalf('slow-single', { single: true, segs: [[3, 1, 0], [2, 0, 0], [1, 0, 1], [0.5, 1, 1]] }),
  3: buildCalf('kb-single', { single: true, kb: true, segs: [[2, 1, 0], [2, 0, 0], [1, 0, 1], [0.5, 1, 1]] }),
};

writeFileSync(
  new URL('../js/form/poses/calf.gen.js', import.meta.url),
  `// GENERATED by tools/author-calf.mjs. Do not edit by hand; edit the author script and re-run it.\nexport default ${JSON.stringify(out)};\n`,
);
console.log('wrote calf.gen.js');
