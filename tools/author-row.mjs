// Generates js/form/poses/row.gen.js (7 levels of the row ladder). Run: node tools/author-row.mjs [--report]
//  levels 0-3: one-arm kettlebell row, split stance, free (left) hand on a chair seat, right arm rows.
//  levels 4-6: doorway pull-up bar: negative pull-up, chin-up, pull-up.
import { writeFileSync } from 'node:fs';
import { solve, newPose, both, one, clonePose, keyframe, phaseFn, round } from './solve.mjs';
import { fk, flexionDeg, vsub, vangle, vmid } from '../js/form/skeleton.js';

const REPORT = process.argv.includes('--report');
const DT = 0.125;
const lerp = (a, b, s) => a + (b - a) * s;
const jp = (p) => ({ root: { pos: p.root.pos.map((v) => round(v)), rot: p.root.rot.map((v) => round(v, 2)) }, joints: keyframe(0, p).joints });
const setJ = (pose, extra = {}) => { for (const [k, v] of Object.entries(extra)) pose.joints[k] = [...v]; return pose; };

/* ================= KB row (levels 0-3) ================= */
const SEAT = 0.45, PALM = { x: 0.20, z: 0.45 }, CHAIR_Z = 0.57;
const FOOT = { L: { x: 0.11, hz: 0.02 }, R: { x: -0.11, hz: -0.40 } };   // front foot = left, back foot = right (heel z)
const PITCH = 56;                                                         // torso 34 deg above the floor
// torso + legs + supporting arm. o: pitch, spine, chest, spineYaw, chestYaw, neck, head, rootYUp
function body(o = {}, warm) {
  const pose = warm ? clonePose(warm) : newPose();
  if (!warm) { pose.root.pos = [0, 0.78, 0]; pose.joints.hip_L = [75, 0, 0]; pose.joints.hip_R = [25, 0, 0]; pose.joints.knee_L = [45, 0, 0]; pose.joints.knee_R = [20, 0, 0]; pose.joints.shoulder_L = [50, 0, 0]; pose.joints.elbow_L = [10, 0, 0]; }
  pose.root.rot = [o.pitch ?? PITCH, 0, 0];
  setJ(pose, { spine: [o.spine ?? 0, o.spineYaw ?? 0, 0], chest: [o.chest ?? 0, o.chestYaw ?? 0, 0], neck: [o.neck ?? -25, 0, 0], head: [o.head ?? -15, 0, 0] });
  const free = ['root.pos.0', 'root.pos.1', 'root.pos.2', one('hip', 'L', 0, { min: -10, max: 140 }), one('hip', 'L', 1, { min: -20, max: 25 }), one('hip', 'L', 2, { min: -5, max: 25 }),
    one('hip', 'R', 0, { min: -25, max: 140 }), one('hip', 'R', 1, { min: -25, max: 20 }), one('hip', 'R', 2, { min: -5, max: 25 }),
    one('knee', 'L', 0, { min: 0, max: 100 }), one('knee', 'R', 0, { min: 0, max: 100 }), one('ankle', 'L', 0, { min: -30, max: 40 }), one('ankle', 'R', 0, { min: -30, max: 40 }),
    one('ankle', 'L', 1, { min: -10, max: 10 }), one('ankle', 'R', 1, { min: -10, max: 10 }),
    one('shoulder', 'L', 0), one('shoulder', 'L', 1), one('shoulder', 'L', 2), one('elbow', 'L', 0, { min: 3, max: 45 }), one('wrist', 'L', 0, { min: -70, max: 20 })];
  const T = [];
  for (const [S, f] of Object.entries(FOOT)) T.push({ p: `heel_${S}`, x: f.x, y: 0, z: f.hz }, { p: `toe_${S}`, x: f.x, y: 0, z: f.hz + 0.2 }, { p: `toetip_${S}`, y: 0 });
  T.push({ p: 'palm_L', x: PALM.x, y: SEAT, z: PALM.z });
  const priors = [{ path: 'root.pos.0', value: 0, w: 0.5 }, { path: 'joints.knee_L.0', value: 42, w: 0.04 }, { path: 'joints.knee_R.0', value: 18, w: 0.04 }, { path: 'joints.hip_L.1', value: 0, w: 0.03 }, { path: 'joints.hip_R.1', value: 0, w: 0.03 },
    { path: 'joints.hip_L.2', value: 0, w: 0.03 }, { path: 'joints.hip_R.2', value: 0, w: 0.03 }, { path: 'joints.shoulder_L.1', value: 0, w: 0.03 }, { path: 'joints.shoulder_L.2', value: 0, w: 0.03 },
    { path: 'joints.elbow_L.0', value: 8, w: 0.03 }, { path: 'joints.ankle_L.1', value: 0, w: 0.1 }, { path: 'joints.ankle_R.1', value: 0, w: 0.1 }];
  const r = solve(pose, { free, targets: T, priors, iters: 200 });
  return r;
}
// working (right) arm: s = 0 full extension (hangs straight under the shoulder), s = 1 elbow pulled back to the hip
function hangArm(pose) {
  const p = clonePose(pose); p.joints.elbow_R = [3, 0, 0]; p.joints.wrist_R = [0, 0, 0]; p.joints.shoulder_R = [PITCH, 0, 0];
  const r = solve(p, { free: [one('shoulder', 'R', 0), one('shoulder', 'R', 1), one('shoulder', 'R', 2)], targets: [{ p: 'wrist_R', rel: 'shoulder_R', x: 0, z: 0 }], priors: [{ path: 'joints.shoulder_R.2', value: 0, w: 0.05 }] });
  return { sh: r.pose.joints.shoulder_R, el: 3, err: r.err };
}
const TOP = { sh: [-8, 0, 8], el: 75 };
function withArm(pose, A, s) {
  const p = clonePose(pose);
  p.joints.shoulder_R = A.hang.sh.map((v, i) => lerp(v, TOP.sh[i], s)); p.joints.elbow_R = [lerp(A.hang.el, TOP.el, s), 0, 0]; p.joints.wrist_R = [0, 0, 0];
  return p;
}
const base = body();
if (base.err > 0.005) console.warn('row base err', base.err);
const A = { hang: hangArm(base.pose) };
if (A.hang.err > 0.005) console.warn('hang err', A.hang.err);
const rowFrame = (s) => withArm(base.pose, A, s);

function rowLevel(segs, name) {
  const { total, at } = phaseFn(segs), kfs = [];
  const n = Math.round(total / DT);
  for (let i = 0; i < n; i++) kfs.push(keyframe(i * DT, rowFrame(at(i * DT))));
  kfs.push({ ...kfs[0], t: total });
  return { duration: total, keyT: round(segs.slice(0, 1).reduce((a, g) => a + g[0], 0), 2), kfs, name };
}
// keyT: show the top (pulled) position, t = 0 in every row level
const ROW = {
  0: rowLevel([[2, 1, 0], [0.5, 0, 0], [1, 0, 1], [0.5, 1, 1]], 'one-arm'),
  1: rowLevel([[3, 1, 0], [0.5, 0, 0], [1, 0, 1], [0.5, 1, 1]], 'tempo'),
  2: rowLevel([[2, 1, 0], [0.5, 0, 0], [1, 0, 1], [2, 1, 1]], 'paused'),
  3: rowLevel([[1, 1, 0.5], [1, 0.5, 1], [2, 1, 0], [0.5, 0, 0], [1, 0, 1]], '1.5-rep'),
};
for (const l of Object.values(ROW)) l.keyT = 0;

// wrong poses (all at the top of the rep, same contacts)
const wr = (o, s = 1, armFn) => {
  const r = body(o, base.pose); if (r.err > 0.012) console.warn('row wrong err', JSON.stringify(o), r.err);
  let p = withArm(r.pose, A, s); if (armFn) p = armFn(p); return jp(p);
};
const wrongRow = {
  round: wr({ spine: 16, chest: 12, neck: 0, head: -5 }),
  twist: wr({ spineYaw: 12, chestYaw: 28 }, 1, (p) => { p.joints.shoulder_R = [...p.joints.shoulder_R]; return p; }),
  flare: wr({}, 1, (p) => { p.joints.shoulder_R = [-5, 0, 70]; p.joints.elbow_R = [85, 0, 0]; return p; }),
  heave: wr({ pitch: 34 }),
};
const rowProps = (bell) => [{ type: 'chair', pos: [PALM.x, 0, CHAIR_Z], rotY: 180, seat: SEAT }, { type: 'kettlebell', attach: 'palm_R', offset: [0, -0.14, 0], heldBy: ['palm_R'] }];
const ROWC = ['heel_L', 'heel_R', 'toe_L', 'toe_R', 'palm_L'];

/* ================= bar levels (4-6) ================= */
const BAR_Y = 2.15, BAR_Z = 0.12;
function legs(p, kfx = {}) { // hang with knees bent behind, ankles relaxed
  for (const S of ['L', 'R']) { p.joints['hip_' + S] = [-5, 0, 0]; p.joints['knee_' + S] = [75, 0, 0]; p.joints['ankle_' + S] = [-25, 0, 0]; }
  return setJ(p, kfx);
}
function barFrame(warm, o) {
  const pose = clonePose(warm);
  legs(pose, o.extra || {});
  pose.root.rot[0] = o.pitch ?? 0;
  pose.joints.neck = pose.joints.neck || [0, 0, 0];
  const free = ['root.pos.0', 'root.pos.1', 'root.pos.2', both('shoulder', 0, { min: 20, max: 200 }), both('shoulder', 1), both('shoulder', 2), both('wrist', 0, { min: -60, max: 60 })];
  free.push(o.elbowFix !== undefined ? both('elbow', 0, { min: o.elbowFix, max: o.elbowFix }) : both('elbow', 0, { min: 3, max: 158 }));
  const T = [{ p: 'palm_L', x: o.grip, y: BAR_Y, z: BAR_Z }, { p: 'palm_R', x: -o.grip, y: BAR_Y, z: BAR_Z }, { p: 'wrist_L', y: BAR_Y - 0.06, w: 0.3 }, { p: 'wrist_R', y: BAR_Y - 0.06, w: 0.3 }];
  if (o.neckY !== undefined) T.push({ p: 'neck', y: o.neckY });
  if (o.neckZ !== undefined) T.push({ p: 'neck', z: o.neckZ, w: o.neckZw ?? 1 });
  T.push({ p: 'root', x: 0, w: 0.5 });
  const priors = [{ path: 'root.pos.0', value: 0, w: 0.3 }, { path: 'joints.shoulder_L.1', value: 0, w: 0.03 }, { path: 'joints.shoulder_L.2', value: o.abd ?? 8, w: 0.04 }, { path: 'joints.wrist_L.0', value: 0, w: 0.05 }];
  return solve(pose, { free, targets: T, priors, iters: 200 });
}
const barSeed = () => { const p = newPose(); p.root.pos = [0, 1.15, 0]; for (const S of ['L', 'R']) p.joints['shoulder_' + S] = [170, 0, 5]; return p; };

function barLevel(name, cfg) {
  const { grip, topLean, neckZTop, hangZ = BAR_Z - 0.04 } = cfg;
  // hang (s = 0): arms straight; top (s = 1): chin over the bar
  const hang = barFrame(barSeed(), { grip, elbowFix: 3, neckZ: hangZ, neckZw: 0.3, pitch: 0, abd: 6 });
  const neckHang = fk(hang.pose).neck[1], neckTop = BAR_Y - 0.015;
  if (hang.err > 0.004) console.warn(name, 'hang err', hang.err);
  const frame = (s, warm, extra = {}) => barFrame(warm, { grip, neckY: lerp(neckHang, neckTop, s), neckZ: lerp(hangZ, neckZTop, s), pitch: lerp(0, topLean, s), abd: 10, ...extra });
  const { total, at } = phaseFn(cfg.segs);
  // solve a grid of s values from the hang upward (each warm-started from the last), then interpolate joint angles in s
  const G = 40, grid = []; let warm = hang.pose, worst = 0;
  for (let g = 0; g <= G; g++) { const r = frame(g / G, warm); warm = r.pose; worst = Math.max(worst, r.err); grid.push(r.pose); }
  const poseAt = (s) => { const x = Math.min(G - 1e-9, s * G), i = Math.floor(x), f = x - i, a = grid[i], b = grid[i + 1], p = clonePose(a);
    for (let k = 0; k < 3; k++) p.root.pos[k] = lerp(a.root.pos[k], b.root.pos[k], f); p.root.rot[0] = lerp(a.root.rot[0], b.root.rot[0], f);
    for (const j of Object.keys(a.joints)) p.joints[j] = a.joints[j].map((v, k) => lerp(v, b.joints[j][k], f)); return p; };
  const frames = [], n = Math.round(total / DT);
  for (let i = 0; i < n; i++) { const t = i * DT, s = at(t); frames.push({ t, s, pose: poseAt(s) }); }
  const top = { pose: grid[G], err: 0 };
  const kfs = frames.map((f) => keyframe(f.t, f.pose)); kfs.push({ ...kfs[0], t: total });
  return { name, total, kfs, frames, worst, hangPose: hang.pose, topPose: top.pose, frame, grip, neckHang, neckTop };
}
const TOPS = (lean, nz) => ({ topLean: lean, neckZTop: nz });
// loops start at the top: lower, hold at the bottom, pull, hold at the top
const BARS = {
  4: barLevel('negative', { grip: 0.21, ...TOPS(-8, BAR_Z - 0.13), segs: [[5, 1, 0], [1, 0, 0], [2, 0, 1], [0.5, 1, 1]] }),
  5: barLevel('chin-up', { grip: 0.19, ...TOPS(-12, BAR_Z - 0.12), segs: [[3, 1, 0], [0.5, 0, 0], [1.5, 0, 1], [0.5, 1, 1]] }),
  6: barLevel('pull-up', { grip: 0.29, ...TOPS(-10, BAR_Z - 0.12), segs: [[3, 1, 0], [0.5, 0, 0], [1.5, 0, 1], [0.5, 1, 1]] }),
};
const barWrong = (L) => {
  const w = {};
  // shrug / passive hang: shoulders roll up and forward, head pokes out (hang position, arms straight)
  { const r = barFrame(L.hangPose, { grip: L.grip, elbowFix: 3, neckZ: BAR_Z - 0.06, neckZw: 0.3, pitch: 4, abd: 6, extra: { chest: [16, 0, 0], neck: [28, 0, 0], head: [-12, 0, 0] } }); w.shrug = jp(r.pose); if (r.err > 0.012) console.warn(L.name, 'shrug err', r.err); }
  // kip / swing: body swings back, hips and knees thrown forward, pulled halfway with momentum
  { const mid = L.frame(0.5, L.hangPose);
    const r = barFrame(mid.pose, { grip: L.grip, pitch: -24, neckY: undefined, neckZ: undefined, abd: 8, extra: { hip_L: [38, 0, 0], hip_R: [38, 0, 0], knee_L: [20, 0, 0], knee_R: [20, 0, 0], spine: [-8, 0, 0] } });
    w.kip = jp(r.pose); if (r.err > 0.012) console.warn(L.name, 'kip err', r.err); }
  // craning: chin reaches over the bar by poking the neck; chest stays low
  { const r = barFrame(L.hangPose, { grip: L.grip, neckY: lerp(L.neckHang, L.neckTop, 0.72), neckZ: BAR_Z - 0.10, pitch: -4, abd: 8, extra: { neck: [-38, 0, 0], head: [-14, 0, 0] } }); w.crane = jp(r.pose); if (r.err > 0.02) console.warn(L.name, 'crane err', r.err); }
  return w;
};
for (const L of Object.values(BARS)) L.wrong = barWrong(L);
const barProp = { type: 'bar', pos: [0, 0, BAR_Z], h: BAR_Y - 0.016, width: 0.8 };
const BARC = ['palm_L', 'palm_R'];

/* ================= v2 bodyweight rows (gen keys 7-11) ================= */
// 7: Towel door row. Feet planted facing door/wall at z = 0.70, hands grip towel at y = 1.06, z = 0.36.
// s = 0: leaned back, arms straight; s = 1: chest pulled forward toward hands.
function doorRowFrame(warm, { s, hipSag = 0, shrug = 0 }) {
  const pose = clonePose(warm);
  const lean = lerp(-26, -6, s);
  const rad = (lean * Math.PI) / 180;
  // pivot roughly around ankle_L/R at z = 0.26, y = 0.07
  pose.root.pos = [0, 0.07 + 0.89 * Math.cos(rad), 0.26 + 0.89 * Math.sin(rad)];
  pose.root.rot = [lean, 0, 0];
  pose.joints.spine = [hipSag, 0, 0];
  pose.joints.neck = [-0.4 * lean + shrug, 0, 0];
  pose.joints.head = [-0.2 * lean, 0, 0];
  const free = [
    'root.pos.1', 'root.pos.2',
    both('hip', 0, { min: -25, max: 50 }),
    both('knee', 0, { min: 0, max: 50 }),
    both('ankle', 0, { min: -35, max: 40 }),
    both('shoulder', 0, { min: -20, max: 120 }),
    both('shoulder', 2, { min: -10, max: 55 }),
    both('elbow', 0, { min: 2, max: 130 }),
  ];
  const T = [
    { p: 'heel_L', x: 0.09, y: 0, z: 0.21 }, { p: 'heel_R', x: -0.09, y: 0, z: 0.21 },
    { p: 'toe_L', x: 0.09, y: 0, z: 0.41 }, { p: 'toe_R', x: -0.09, y: 0, z: 0.41 },
    { p: 'toetip_L', y: 0 }, { p: 'toetip_R', y: 0 },
    { p: 'palm_L', x: 0.14, y: 1.06, z: 0.38 },
    { p: 'palm_R', x: -0.14, y: 1.06, z: 0.38 },
  ];
  const priors = [
    { path: 'joints.knee_L.0', value: 8, w: 0.08 },
    { path: 'joints.hip_L.0', value: hipSag ? -22 : 0, w: 0.12 },
    { path: 'joints.shoulder_L.2', value: shrug ? 45 : 14, w: 0.05 },
  ];
  return solve(pose, { free, targets: T, priors, iters: 180 });
}

function buildDoorRow() {
  const segs = [[2.5, 1, 0], [0.5, 0, 0], [1.25, 0, 1], [0.75, 1, 1]];
  const { total, at } = phaseFn(segs);
  const G = 20, grid = [];
  let warm = newPose(), worst = 0;
  warm.root.pos = [0, 0.90, 0.0]; warm.root.rot = [-22, 0, 0];
  warm.joints.shoulder_L = [75, 0, 12]; warm.joints.shoulder_R = [75, 0, 12];
  for (let g = 0; g <= G; g++) {
    const r = doorRowFrame(warm, { s: g / G });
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
  for (let i = 0; i < n; i++) { const t = i * DT; frames.push({ t, pose: poseAt(at(t)) }); }
  const kfs = frames.map((f) => keyframe(f.t, f.pose)); kfs.push({ ...kfs[0], t: total });
  const wr = {
    sag: jp(doorRowFrame(grid[10], { s: 0.5, hipSag: 16 }).pose),
    shrug: jp(doorRowFrame(grid[G], { s: 1, shrug: 20 }).pose),
  };
  if (REPORT) console.log('door-row worst', worst.toFixed(4));
  return {
    duration: total,
    keyT: 0,
    contacts: ['heel_L', 'heel_R', 'toe_L', 'toe_R', 'palm_L', 'palm_R'],
    support: { palm_L: 1.06, palm_R: 1.06 },
    props: [
      { type: 'wall', pos: [0, 0, 0.72], size: [1.4, 2.1] },
      { type: 'bar', pos: [0, 0, 0.38], h: 1.06, width: 0.42 },
    ],
    keyframes: kfs,
    wrong: wr,
  };
}

// 8-11: Inverted rows under a table edge (bar prop).
// Lying supine (head toward -z, feet toward +z), gripping bar at y = barY, z = barZ.
function invRowFrame(warm, { s, mode, barY, barZ, heelY = 0, hipSag = 0, flare = 0 }) {
  const pose = clonePose(warm);
  const isBent = mode === 'bent';
  const chestY = lerp(barY - 0.54, barY - 0.14, s);
  const rootY = isBent
    ? lerp(0.32, 0.52, s) - hipSag * 0.14
    : lerp(heelY + 0.14 + (barY - 0.54 - heelY) * 0.45, heelY + (barY - 0.14 - heelY) * 0.52, s) - hipSag * 0.14;
  const pitch = isBent
    ? lerp(-94, -74, s) + hipSag * 12
    : lerp(mode === 'elev' ? -102 : -84, mode === 'elev' ? -80 : -62, s) + hipSag * 12;
  const rootZ = isBent ? 0.10 : 0.08;
  pose.root.pos = [0, rootY, rootZ];
  pose.root.rot = [pitch, 0, 0];
  pose.joints.spine = [hipSag * 12, 0, 0];
  pose.joints.neck = [14, 0, 0];
  pose.joints.head = [8, 0, 0];

  const free = [
    'root.pos.1', 'root.pos.2', 'root.rot.0',
    both('shoulder', 0, { min: -20, max: 140 }),
    both('shoulder', 1, { min: -40, max: 40 }),
    both('shoulder', 2, { min: -10, max: 75 }),
    both('elbow', 0, { min: 2, max: 135 }),
    both('wrist', 0, { min: -50, max: 50 }),
    both('hip', 0, { min: -20, max: 110 }),
    both('knee', 0, { min: 0, max: 120 }),
    both('ankle', 0, { min: -35, max: 40 }),
  ];

  const gripX = 0.25;
  const T = [
    { p: 'palm_L', x: gripX, y: barY, z: barZ },
    { p: 'palm_R', x: -gripX, y: barY, z: barZ },
    { p: 'chest', y: chestY, w: 0.7 },
  ];
  if (isBent) {
    T.push(
      { p: 'heel_L', x: 0.09, y: 0, z: 0.54 }, { p: 'heel_R', x: -0.09, y: 0, z: 0.54 },
      { p: 'toe_L', x: 0.09, y: 0, z: 0.74 }, { p: 'toe_R', x: -0.09, y: 0, z: 0.74 },
      { p: 'toetip_L', y: 0 }, { p: 'toetip_R', y: 0 },
    );
  } else {
    const hz = 0.94;
    T.push(
      { p: 'heel_L', x: 0.09, y: heelY, z: hz },
      { p: 'heel_R', x: -0.09, y: heelY, z: hz },
    );
  }
  const priors = [
    { path: 'joints.knee_L.0', value: isBent ? 88 : 4, w: 0.2 },
    { path: 'joints.hip_L.0', value: isBent ? 20 : (hipSag ? 32 : 0), w: 0.15 },
    { path: 'joints.ankle_L.0', value: isBent ? 0 : 12, w: 0.05 },
    { path: 'joints.shoulder_L.2', value: flare ? 68 : 16, w: 0.05 },
  ];
  return solve(pose, { free, targets: T, priors, iters: 200 });
}

function buildInvRow(name, { mode, barY, barZ, heelY = 0, segs }) {
  const { total, at } = phaseFn(segs);
  const G = 24, grid = [];
  let warm = newPose(), worst = 0;
  warm.root.pos = [0, mode === 'elev' ? 0.40 : 0.28, 0.08];
  warm.root.rot = [mode === 'elev' ? -92 : -80, 0, 0];
  warm.joints.shoulder_L = [85, 0, 12]; warm.joints.shoulder_R = [85, 0, 12];
  warm.joints.elbow_L = [15, 0, 0]; warm.joints.elbow_R = [15, 0, 0];
  if (mode === 'bent') { warm.joints.knee_L = [85, 0, 0]; warm.joints.knee_R = [85, 0, 0]; }
  for (let g = 0; g <= G; g++) {
    const r = invRowFrame(warm, { s: g / G, mode, barY, barZ, heelY });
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
  for (let i = 0; i < n; i++) { const t = i * DT; frames.push({ t, pose: poseAt(at(t)) }); }
  const kfs = frames.map((f) => keyframe(f.t, f.pose)); kfs.push({ ...kfs[0], t: total });
  const wr = {
    sag: jp(invRowFrame(grid[16], { s: 0.7, mode, barY, barZ, heelY, hipSag: 1 }).pose),
    flare: jp(invRowFrame(grid[G], { s: 1, mode, barY, barZ, heelY, flare: 1 }).pose),
  };
  const contacts = mode === 'bent'
    ? ['heel_L', 'heel_R', 'toe_L', 'toe_R', 'palm_L', 'palm_R']
    : ['heel_L', 'heel_R', 'palm_L', 'palm_R'];
  const support = mode === 'elev'
    ? { heel_L: heelY, heel_R: heelY, palm_L: barY, palm_R: barY }
    : { palm_L: barY, palm_R: barY };
  const props = [{ type: 'bar', pos: [0, 0, barZ], h: barY - 0.016, width: 0.9 }];
  if (mode === 'elev') props.push({ type: 'chair', pos: [0, 0, 1.02], rotY: 180, seat: heelY });
  if (REPORT) console.log(name, 'worst', worst.toFixed(4));
  return { duration: total, keyT: 0, contacts, support, props, keyframes: kfs, wrong: wr };
}

const V2ROWS = {
  7: buildDoorRow(),
  8: buildInvRow('inv-bent', { mode: 'bent', barY: 0.80, barZ: -0.26, segs: [[2, 1, 0], [0.5, 0, 0], [1, 0, 1], [0.5, 1, 1]] }),
  9: buildInvRow('inv-straight', { mode: 'straight', barY: 0.80, barZ: -0.26, segs: [[2, 1, 0], [0.5, 0, 0], [1, 0, 1], [1, 1, 1]] }),
  10: buildInvRow('inv-paused', { mode: 'straight', barY: 0.80, barZ: -0.26, segs: [[2, 1, 0], [0.5, 0, 0], [1, 0, 1], [2, 1, 1]] }),
  11: buildInvRow('inv-elev', { mode: 'elev', barY: 0.92, barZ: -0.26, heelY: 0.42, segs: [[2, 1, 0], [0.5, 0, 0], [1, 0, 1], [1, 1, 1]] }),
};

/* ================= assemble ================= */
const out = {};
for (const i of [0, 1, 2, 3]) out[i] = { duration: ROW[i].duration, keyT: 0, contacts: ROWC, support: { palm_L: SEAT }, props: rowProps(), keyframes: ROW[i].kfs, wrong: wrongRow };
for (const i of [4, 5, 6]) { const L = BARS[i]; out[i] = { duration: L.total, keyT: 0, contacts: BARC, support: { palm_L: BAR_Y, palm_R: BAR_Y }, props: [barProp], keyframes: L.kfs, wrong: L.wrong }; }
for (const i of [7, 8, 9, 10, 11]) out[i] = V2ROWS[i];
writeFileSync(new URL('../js/form/poses/row.gen.js', import.meta.url), `// GENERATED by tools/author-row.mjs. Do not edit by hand; edit the author script and re-run it.\nexport default ${JSON.stringify(out)};\n`);

if (REPORT) {
  const show = (nm, p) => { const q = fk(p); console.log(nm, 'root', p.root.pos.map((v) => v.toFixed(2)).join(','), 'rot', p.root.rot.map((v) => v.toFixed(0)).join(','), 'kneeL', flexionDeg(p, 'knee_L').toFixed(0), 'kneeR', flexionDeg(p, 'knee_R').toFixed(0), 'hipL', flexionDeg(p, 'hip_L').toFixed(0), 'hipR', flexionDeg(p, 'hip_R').toFixed(0), 'elbL', flexionDeg(p, 'elbow_L').toFixed(0), 'elbR', flexionDeg(p, 'elbow_R').toFixed(0), 'shR', (p.joints.shoulder_R || []).map((v) => v.toFixed(0)).join('/'), 'palmR', q.palm_R.map((v) => v.toFixed(2)).join(','), 'shoulderL', q.shoulder_L.map((v) => v.toFixed(2)).join(','), 'knee_L', q.knee_L.map((v) => v.toFixed(2)).join(','), 'toetip_L', q.toetip_L.map((v) => v.toFixed(2)).join(',')); };
  show('row top', rowFrame(1)); show('row bottom', rowFrame(0));
  for (const [k, w] of Object.entries(wrongRow)) show('wrong ' + k, w);
  for (const [i, L] of Object.entries(BARS)) { show(i + ' hang', L.hangPose); show(i + ' top', L.topPose); const q = fk(L.topPose); console.log('   neck top y', q.neck[1].toFixed(2), 'z', q.neck[2].toFixed(2), 'head_top', q.head_top.map((v) => v.toFixed(2)).join(','), 'worst', L.worst.toFixed(4)); for (const [k, w] of Object.entries(L.wrong)) show('   wrong ' + k, w); }
}
console.log('wrote row.gen.js');
