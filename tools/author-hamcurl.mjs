// Generates js/form/poses/hamcurl.gen.js (levels 0-4 of the hamstring curl ladder).
//  levels 0-2: supine towel leg curls (both legs, slow return, single-leg).
//  levels 3-4: Nordic negatives (short range, full range) kneeling on a cushion.
// Run: node tools/author-hamcurl.mjs [--report]
import { writeFileSync } from 'node:fs';
import { solve, newPose, both, one, clonePose, keyframe, phaseFn, round } from './solve.mjs';
import { fk, flexionDeg } from '../js/form/skeleton.js';

const REPORT = process.argv.includes('--report');
const DT = 0.125;
const lerp = (a, b, s) => a + (b - a) * s;
const jp = (p) => ({ root: { pos: p.root.pos.map((v) => round(v)), rot: p.root.rot.map((v) => round(v, 2)) }, joints: keyframe(0, p).joints });

/* ================= Supine towel leg curls (levels 0-2) ================= */
// Lying face-up: root.rot[0] = -90 (head toward -z, feet toward +z).
// Shoulders rest near y = 0.12, palms planted flat on floor (y = 0) beside hips for stability.
// s = 0: legs extended (heels far +z); s = 1: heels pulled close to hips (knees flexed ~98 deg), hips high.
const PALM_X = 0.28, PALM_Z = 0.10;
function towelFrame(warm, { single = false, s, hipDrop = 0, arch = 0 }) {
  const pose = clonePose(warm);
  // Shoulders rest on the floor (y ~ 0.12) while hips bridge up (y ~ 0.26..0.34), so root.rot[0] is past -90 deg
  const pitch = lerp(-101, -108, s) + hipDrop * 10;
  const rootY = lerp(0.26, 0.34, s) - hipDrop * 0.10;
  const rootZ = lerp(-0.08, -0.04, s);
  pose.root.pos = [0, rootY, rootZ];
  pose.root.rot = [pitch, 0, 0];
  pose.joints.spine = [arch, 0, 0];
  pose.joints.chest = [arch * 0.5, 0, 0];
  pose.joints.neck = [20, 0, 0];
  pose.joints.head = [18, 0, 0];

  const heelZ = lerp(0.76, 0.30, s);
  if (single) {
    // right leg lifted straight-ish toward ceiling
    pose.joints.hip_R = [78, 0, 0];
    pose.joints.knee_R = [20, 0, 0];
    pose.joints.ankle_R = [10, 0, 0];
  }

  const free = [
    both('shoulder', 0, { min: -70, max: 90 }),
    both('shoulder', 1, { min: -45, max: 45 }),
    both('shoulder', 2, { min: -10, max: 55 }),
    both('elbow', 0, { min: 0, max: 130 }),
    both('wrist', 0, { min: -60, max: 60 }),
    ...(single
      ? [
          one('hip', 'L', 0, { min: -20, max: 90 }),
          one('knee', 'L', 0, { min: 5, max: 130 }),
          one('ankle', 'L', 0, { min: -30, max: 35 }),
        ]
      : [
          both('hip', 0, { min: -20, max: 90 }),
          both('knee', 0, { min: 5, max: 130 }),
          both('ankle', 0, { min: -30, max: 35 }),
        ]),
  ];

  const T = [
    { p: 'palm_L', x: PALM_X, y: 0.018, z: PALM_Z },
    { p: 'palm_R', x: -PALM_X, y: 0.018, z: PALM_Z },
    { p: 'wrist_L', y: 0.04, w: 0.4 },
    { p: 'wrist_R', y: 0.04, w: 0.4 },
    { p: 'elbow_L', y: 0.07, w: 0.4 },
    { p: 'elbow_R', y: 0.07, w: 0.4 },
  ];
  if (single) {
    T.push({ p: 'heel_L', y: 0.01, z: heelZ });
  } else {
    T.push({ p: 'heel_L', y: 0.01, z: heelZ }, { p: 'heel_R', y: 0.01, z: heelZ });
  }
  const priors = [
    { path: 'joints.ankle_L.0', value: 18, w: 0.08 },
    { path: 'joints.elbow_L.0', value: 10, w: 0.05 },
    { path: 'joints.shoulder_L.2', value: 16, w: 0.04 },
  ];
  return solve(pose, { free, targets: T, priors, iters: 180 });
}

function buildTowel(name, { single = false, segs }) {
  const { total, at } = phaseFn(segs);
  const G = 24, grid = [];
  let warm = newPose();
  warm.root.pos = [0, 0.25, -0.06]; warm.root.rot = [-74, 0, 0];
  warm.joints.hip_L = [10, 0, 0]; warm.joints.hip_R = [10, 0, 0];
  warm.joints.knee_L = [25, 0, 0]; warm.joints.knee_R = [25, 0, 0];
  let worst = 0;
  for (let g = 0; g <= G; g++) {
    const r = towelFrame(warm, { single, s: g / G });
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

  const peakF = frames.reduce((a, f) => (f.s > a.s ? f : a));
  const wr = {};
  { // hips drop to the floor during the slide-out
    const r = towelFrame(grid[6], { single, s: 0.25, hipDrop: 0.45 });
    wr.sag = jp(r.pose);
  }
  { // over-arching lower back instead of keeping ribs tucked
    const r = towelFrame(grid[20], { single, s: 0.85, arch: -14 });
    wr.arch = jp(r.pose);
  }
  if (REPORT) {
    const f0 = fk(grid[0]), f1 = fk(grid[G]);
    console.log(name, 'worst', worst.toFixed(4), 'heelZ ext/curl', f0.heel_L[2].toFixed(2), f1.heel_L[2].toFixed(2), 'knee ext/curl', flexionDeg(grid[0], 'knee_L').toFixed(0), flexionDeg(grid[G], 'knee_L').toFixed(0));
  }
  return {
    duration: total,
    keyT: round(peakF.t, 2),
    contacts: ['palm_L', 'palm_R'],
    support: { palm_L: 0, palm_R: 0 },
    props: [{ type: 'box', pos: [0, 0, 0.52], size: [0.46, 0.012, 0.56] }], // sliding towel strip
    keyframes: kfs,
    wrong: wr,
  };
}

/* ================= Nordic negatives (levels 3-4) ================= */
// Kneeling on a 6 cm cushion (knee_L, knee_R planted at y = 0.06), shins flat back (-z) under couch box.
// s = 0: tall kneeling (root.rot[0] = 0); s = 1: lowered forward (pitch = maxPitch), hands ready to catch.
const CUSH_H = 0.06, KNEE_Z = 0.0;
function nordicFrame(warm, { s, maxPitch, hipPike = 0, roundBack = 0 }) {
  const pose = clonePose(warm);
  const pitch = lerp(2, maxPitch, s);
  const hipRx = hipPike;
  // root is 0.43 m above knee along the thigh direction (tilted forward by pitch)
  const rad = (pitch * Math.PI) / 180;
  pose.root.pos = [0, CUSH_H + 0.03 + 0.43 * Math.cos(rad), KNEE_Z + 0.43 * Math.sin(rad)];
  pose.root.rot = [pitch + hipRx, 0, 0];
  pose.joints.spine = [roundBack, 0, 0];
  pose.joints.chest = [roundBack * 0.5, 0, 0];
  pose.joints.neck = [-0.25 * pitch, 0, 0];
  pose.joints.head = [-0.15 * pitch, 0, 0];
  // arms bent ready in front of chest to catch the floor
  pose.joints.shoulder_L = [lerp(18, 12, s), 0, 16];
  pose.joints.shoulder_R = [lerp(18, 12, s), 0, 16];
  pose.joints.elbow_L = [lerp(75, 102, s), 0, 0];
  pose.joints.elbow_R = [lerp(75, 102, s), 0, 0];
  pose.joints.wrist_L = [-25, 0, 0];
  pose.joints.wrist_R = [-25, 0, 0];

  const free = [
    'root.pos.1', 'root.pos.2',
    both('hip', 0, { min: -10, max: 90 }),
    both('knee', 0, { min: 20, max: 145 }),
    both('ankle', 0, { min: -50, max: 35 }),
  ];
  const T = [
    { p: 'knee_L', x: 0.10, y: CUSH_H, z: KNEE_Z },
    { p: 'knee_R', x: -0.10, y: CUSH_H, z: KNEE_Z },
    { p: 'ankle_L', y: CUSH_H + 0.08, z: KNEE_Z - 0.42 },
    { p: 'ankle_R', y: CUSH_H + 0.08, z: KNEE_Z - 0.42 },
    { p: 'toetip_L', y: 0.03, w: 0.6 },
    { p: 'toetip_R', y: 0.03, w: 0.6 },
  ];
  const priors = [
    { path: 'joints.hip_L.0', value: hipRx, w: 0.25 },
    { path: 'joints.ankle_L.0', value: -42, w: 0.05 },
  ];
  return solve(pose, { free, targets: T, priors, iters: 180 });
}

function buildNordic(name, { maxPitch, segs }) {
  const { total, at } = phaseFn(segs);
  const G = 24, grid = [];
  let warm = newPose();
  warm.root.pos = [0, 0.52, 0.02]; warm.joints.knee_L = [90, 0, 0]; warm.joints.knee_R = [90, 0, 0];
  let worst = 0;
  for (let g = 0; g <= G; g++) {
    const r = nordicFrame(warm, { s: g / G, maxPitch });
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
  const lowF = frames.reduce((a, f) => (f.s > a.s ? f : a));

  const wr = {};
  { // piking at the hips (butt sticks back, taking load off hamstrings)
    const r = nordicFrame(grid[18], { s: 0.75, maxPitch: Math.min(30, maxPitch), hipPike: 42 });
    wr.pike = jp(r.pose);
  }
  { // rounding the upper back instead of keeping torso straight
    const r = nordicFrame(grid[18], { s: 0.75, maxPitch, roundBack: 24 });
    wr.round = jp(r.pose);
  }
  if (REPORT) {
    const f1 = fk(grid[G]);
    console.log(name, 'worst', worst.toFixed(4), 'headY', f1.head_top[1].toFixed(2), 'kneeL', flexionDeg(grid[G], 'knee_L').toFixed(0));
  }
  return {
    duration: total,
    keyT: round(lowF.t, 2),
    contacts: ['knee_L', 'knee_R'],
    support: { knee_L: CUSH_H, knee_R: CUSH_H },
    props: [
      { type: 'cushion', pos: [0, 0, KNEE_Z], size: [0.46, CUSH_H, 0.34] },
      { type: 'box', pos: [0, 0.14, KNEE_Z - 0.56], size: [0.7, 0.36, 0.34] }, // couch edge anchoring feet
    ],
    keyframes: kfs,
    wrong: wr,
  };
}

const out = {
  // Towel curls: start curled (s=1), slide out slowly (s->0), pull in (s->1), brief squeeze
  0: buildTowel('towel-both', { single: false, segs: [[2.5, 1, 0], [0.5, 0, 0], [1, 0, 1], [0.5, 1, 1]] }),
  1: buildTowel('towel-slow', { single: false, segs: [[3.0, 1, 0], [0.5, 0, 0], [1, 0, 1], [0.5, 1, 1]] }),
  2: buildTowel('towel-single', { single: true, segs: [[2.5, 1, 0], [0.5, 0, 0], [1, 0, 1], [0.5, 1, 1]] }),
  // Nordics: start tall (s=0), lower slowly (s->1), push back up
  3: buildNordic('nordic-short', { maxPitch: 36, segs: [[0.5, 0, 0], [3.5, 0, 1], [0.5, 1, 1], [1.5, 1, 0]] }),
  4: buildNordic('nordic-full', { maxPitch: 66, segs: [[0.5, 0, 0], [4.0, 0, 1], [0.5, 1, 1], [1.5, 1, 0]] }),
};

writeFileSync(
  new URL('../js/form/poses/hamcurl.gen.js', import.meta.url),
  `// GENERATED by tools/author-hamcurl.mjs. Do not edit by hand; edit the author script and re-run it.\nexport default ${JSON.stringify(out)};\n`,
);
console.log('wrote hamcurl.gen.js');
