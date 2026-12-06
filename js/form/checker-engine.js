// Pure on-device biomechanics rule engine, temporal smoother, and rep-phase tracker.
// Zero DOM, zero MediaPipe import — 100% unit-testable in Node.
// Landmark indices follow MediaPipe Pose Landmarker (33 landmarks).

export const LM = {
  NOSE: 0,
  L_SHO: 11, R_SHO: 12,
  L_ELB: 13, R_ELB: 14,
  L_WRI: 15, R_WRI: 16,
  L_HIP: 23, R_HIP: 24,
  L_KNE: 25, R_KNE: 26,
  L_ANK: 27, R_ANK: 28,
  L_HEEL: 29, R_HEEL: 30,
  L_TOE: 31, R_TOE: 32,
};

const SIDE_IDX = {
  L: { sho: LM.L_SHO, elb: LM.L_ELB, wri: LM.L_WRI, hip: LM.L_HIP, kne: LM.L_KNE, ank: LM.L_ANK, heel: LM.L_HEEL, toe: LM.L_TOE },
  R: { sho: LM.R_SHO, elb: LM.R_ELB, wri: LM.R_WRI, hip: LM.R_HIP, kne: LM.R_KNE, ank: LM.R_ANK, heel: LM.R_HEEL, toe: LM.R_TOE },
};

/** 2D angle (degrees, 0..180) at vertex b formed by points a-b-c in normalized image coordinates. */
export function angle2D(a, b, c) {
  if (!a || !b || !c) return null;
  const v1x = a.x - b.x, v1y = a.y - b.y;
  const v2x = c.x - b.x, v2y = c.y - b.y;
  const d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (d < 1e-6) return null;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / d));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Angle of segment a->b from vertical up (0 = upright vertical, 90 = horizontal). */
export function leanFromVertical(hip, sho) {
  if (!hip || !sho) return null;
  // In image coords, y increases downward, so "up" is (0, -1).
  const dx = sho.x - hip.x, dy = sho.y - hip.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  const cos = Math.max(-1, Math.min(1, -dy / len));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Pick left or right side based on summed visibility of core joints. */
export function pickBestSide(lm) {
  if (!lm || lm.length < 33) return 'L';
  const sum = (s) => {
    const idx = SIDE_IDX[s];
    return ['sho', 'elb', 'hip', 'kne', 'ank'].reduce((acc, k) => acc + ((lm[idx[k]] && lm[idx[k]].visibility) ?? 1), 0);
  };
  return sum('R') > sum('L') ? 'R' : 'L';
}

/** Exponential Moving Average landmark smoother (kills webcam jitter without lag). */
export function createSmoother(alpha = 0.38) {
  let prev = null;
  return (lm) => {
    if (!lm || !lm.length) return lm;
    if (!prev || prev.length !== lm.length) {
      prev = lm.map((p) => ({ x: p.x, y: p.y, z: p.z || 0, visibility: p.visibility ?? 1 }));
      return prev;
    }
    prev = lm.map((p, i) => ({
      x: prev[i].x + alpha * (p.x - prev[i].x),
      y: prev[i].y + alpha * (p.y - prev[i].y),
      z: (prev[i].z || 0) + alpha * ((p.z || 0) - (prev[i].z || 0)),
      visibility: p.visibility ?? 1,
    }));
    return prev;
  };
}

/** Exercise-specific Degree-of-Freedom (DoF) rules (BioCoach-inspired: track only joints that matter). */
export const MOVE_RULES = {
  squat: {
    cameraHint: 'Place phone at 45° or side profile, full body in frame.',
    primary: ['KNEE', 'hip', 'kne', 'ank'],
    secondary: ['HIP', 'sho', 'hip', 'kne'],
    bones: [['sho', 'hip'], ['hip', 'kne'], ['kne', 'ank'], ['ank', 'toe']],
    topDeg: 155, botDeg: 100, dir: 'down', idealBot: 85,
    faults(m) {
      const f = [];
      if (m.phase === 'BOTTOM' && m.primary > 105) f.push({ joint: 'kne', msg: 'Go deeper: sit hips below parallel' });
      if (m.lean != null && m.lean > 48) f.push({ joint: 'sho', msg: 'Keep chest tall — torso leaning forward' });
      return f;
    },
  },
  hpush: {
    cameraHint: 'Place phone at side profile at floor height.',
    primary: ['ELBOW', 'sho', 'elb', 'wri'],
    secondary: ['PLANK', 'sho', 'hip', 'ank'],
    bones: [['sho', 'elb'], ['elb', 'wri'], ['sho', 'hip'], ['hip', 'kne'], ['kne', 'ank']],
    topDeg: 155, botDeg: 95, dir: 'down', idealBot: 80,
    faults(m) {
      const f = [];
      if (m.secondary != null && m.secondary < 158) f.push({ joint: 'hip', msg: 'Brace core — hips sagging or piking' });
      if (m.phase === 'BOTTOM' && m.primary > 105) f.push({ joint: 'elb', msg: 'Lower deeper for a full chest stretch' });
      return f;
    },
  },
  vpush: {
    cameraHint: 'Place phone at 45° front-side angle, full arms overhead in frame.',
    primary: ['ELBOW', 'sho', 'elb', 'wri'],
    secondary: ['SHOULDER', 'hip', 'sho', 'elb'],
    bones: [['hip', 'sho'], ['sho', 'elb'], ['elb', 'wri']],
    topDeg: 160, botDeg: 95, dir: 'up', idealTop: 170,
    faults(m) {
      const f = [];
      if (m.lean != null && m.lean > 22) f.push({ joint: 'hip', msg: 'Keep ribs down — avoid leaning back' });
      return f;
    },
  },
  hinge: {
    cameraHint: 'Place phone at side profile, full body in frame.',
    primary: ['HIP', 'sho', 'hip', 'kne'],
    secondary: ['KNEE', 'hip', 'kne', 'ank'],
    bones: [['sho', 'hip'], ['hip', 'kne'], ['kne', 'ank']],
    topDeg: 162, botDeg: 112, dir: 'down', idealBot: 95,
    faults(m) {
      const f = [];
      if (m.phase === 'BOTTOM' && m.secondary != null && m.secondary < 125) f.push({ joint: 'kne', msg: 'Hinge at hips — knees bending like a squat' });
      return f;
    },
  },
  hamcurl: {
    cameraHint: 'Place phone at side profile at floor height.',
    primary: ['KNEE', 'hip', 'kne', 'ank'],
    secondary: ['HIP', 'sho', 'hip', 'kne'],
    bones: [['sho', 'hip'], ['hip', 'kne'], ['kne', 'ank']],
    topDeg: 150, botDeg: 95, dir: 'down', idealBot: 80,
    faults(m) {
      const f = [];
      if (m.secondary != null && m.secondary < 140) f.push({ joint: 'hip', msg: 'Keep hips bridged high throughout the curl' });
      return f;
    },
  },
  calf: {
    cameraHint: 'Place phone at side profile focused on lower legs and feet.',
    primary: ['ANKLE', 'kne', 'ank', 'toe'],
    secondary: ['KNEE', 'hip', 'kne', 'ank'],
    bones: [['hip', 'kne'], ['kne', 'ank'], ['ank', 'toe']],
    topDeg: 122, botDeg: 92, dir: 'up', idealTop: 130,
    faults(m) {
      const f = [];
      if (m.secondary != null && m.secondary < 160) f.push({ joint: 'kne', msg: 'Keep standing knee straight' });
      return f;
    },
  },
  row: {
    cameraHint: 'Place phone at side profile, full body in frame.',
    primary: ['ELBOW', 'sho', 'elb', 'wri'],
    secondary: ['BODY', 'sho', 'hip', 'ank'],
    bones: [['sho', 'elb'], ['elb', 'wri'], ['sho', 'hip'], ['hip', 'kne'], ['kne', 'ank']],
    topDeg: 155, botDeg: 95, dir: 'down', idealBot: 82,
    faults(m) {
      const f = [];
      if (m.secondary != null && m.secondary < 155) f.push({ joint: 'hip', msg: 'Squeeze glutes — keep body in a straight line' });
      return f;
    },
  },
  core: {
    cameraHint: 'Place phone at side profile at floor height.',
    primary: ['HIP', 'sho', 'hip', 'kne'],
    secondary: ['KNEE', 'hip', 'kne', 'ank'],
    bones: [['sho', 'hip'], ['hip', 'kne'], ['kne', 'ank']],
    topDeg: 170, botDeg: 120, dir: 'hold',
    faults(m) {
      const f = [];
      if (m.primary != null && m.primary < 110) f.push({ joint: 'hip', msg: 'Keep ribs pressed down and lower back flat' });
      return f;
    },
  },
};

export function getRule(moveId) {
  return MOVE_RULES[moveId] || MOVE_RULES.squat;
}

export const MIN_VISIBILITY = 0.55;
export const MIN_REP_MS = 350;

/** Extract normalized metrics from 33 MediaPipe landmarks for a move, with a visibility framing gate. */
export function extractMetrics(moveId, lm) {
  const rule = getRule(moveId);
  const side = pickBestSide(lm);
  const idx = SIDE_IDX[side];
  const pt = (k) => lm[idx[k]];
  const req = [rule.primary[1], rule.primary[2], rule.primary[3]];
  const inFrame = req.every((k) => {
    const p = pt(k);
    return p && ((p.visibility ?? 1) >= MIN_VISIBILITY) && p.x >= -0.05 && p.x <= 1.05 && p.y >= -0.05 && p.y <= 1.05;
  });
  if (!inFrame) return { side, idx, pt, rule, inFrame: false, primary: null, secondary: null, lean: null, heelRise: null };
  const primary = angle2D(pt(rule.primary[1]), pt(rule.primary[2]), pt(rule.primary[3]));
  const secondary = rule.secondary ? angle2D(pt(rule.secondary[1]), pt(rule.secondary[2]), pt(rule.secondary[3])) : null;
  const lean = leanFromVertical(pt('hip'), pt('sho'));
  // Normalized heel rise for calf raises: positive when heel rises above toe level (image y increases downward)
  let heelRise = null;
  if (moveId === 'calf' && pt('kne') && pt('ank') && pt('heel') && pt('toe')) {
    const shank = Math.hypot(pt('kne').x - pt('ank').x, pt('kne').y - pt('ank').y);
    if (shank > 1e-4) heelRise = (pt('toe').y - pt('heel').y) / shank;
  }
  return { side, idx, pt, rule, inFrame: true, primary, secondary, lean, heelRise };
}

/** Stateful rep counter, phase detector, and per-rep form scorer. */
export class RepTracker {
  constructor(moveId) {
    this.moveId = moveId;
    this.rule = getRule(moveId);
    this.reset();
  }
  reset() {
    this.reps = 0;
    this.phase = 'READY';
    this.inRep = false;
    this.repStartMs = 0;
    this.bottomMs = 0;
    this.extremeDeg = null;
    this.repFaults = new Set();
    this.history = []; // [{ rep, score, depthDeg, eccentricSec, faults }]
    this.lastCue = 'Position yourself in frame to begin';
    this.lastScore = null;
  }
  update(lm, nowMs = Date.now()) {
    const m = extractMetrics(this.moveId, lm);
    if (!m.inFrame || m.primary == null) {
      return { ...m, reps: this.reps, phase: 'FRAME', faults: [], cue: 'Step back — full body not in frame', score: this.lastScore, history: this.history };
    }
    const { topDeg, botDeg, dir } = this.rule;
    const deg = m.primary;
    let repCompleted = null;

    if (dir === 'hold') {
      this.phase = 'HOLD';
    } else if (dir === 'down') {
      // Standard flexion-based rep (squat, push-up, hinge, row, hamcurl): starts high (~165°), goes low (~85°), returns high.
      if (!this.inRep) {
        if (deg < topDeg - 12) {
          this.inRep = true;
          this.phase = 'LOWER';
          this.repStartMs = nowMs;
          this.extremeDeg = deg;
          this.repFaults.clear();
        } else {
          this.phase = 'TOP';
        }
      } else {
        if (deg < this.extremeDeg) {
          this.extremeDeg = deg;
          this.bottomMs = nowMs;
          this.phase = deg <= botDeg + 8 ? 'BOTTOM' : 'LOWER';
        } else if (deg > this.extremeDeg + 10) {
          this.phase = 'RISE';
        }
        if (deg >= topDeg - 5 && this.extremeDeg <= botDeg + 18 && nowMs - this.repStartMs >= MIN_REP_MS) {
          repCompleted = this._finishRep(nowMs, dir);
        } else if (deg >= topDeg - 2 && nowMs - this.repStartMs > 600) {
          // aborted half-rep
          this.inRep = false;
          this.phase = 'TOP';
        }
      }
    } else if (dir === 'up') {
      // Extension-based rep (overhead press, calf raise): starts low, rises high, returns low.
      if (!this.inRep) {
        if (deg > botDeg + 10) {
          this.inRep = true;
          this.phase = 'RISE';
          this.repStartMs = nowMs;
          this.extremeDeg = deg;
          this.repFaults.clear();
        } else {
          this.phase = 'BOTTOM';
        }
      } else {
        if (deg > this.extremeDeg) {
          this.extremeDeg = deg;
          this.bottomMs = nowMs;
          this.phase = deg >= topDeg - 8 ? 'TOP' : 'RISE';
        } else if (deg < this.extremeDeg - 10) {
          this.phase = 'LOWER';
        }
        if (deg <= botDeg + 6 && this.extremeDeg >= topDeg - 18 && nowMs - this.repStartMs >= MIN_REP_MS) {
          repCompleted = this._finishRep(nowMs, dir);
        }
      }
    }

    const faults = this.rule.faults({ ...m, phase: this.phase });
    if (this.inRep) for (const f of faults) this.repFaults.add(f.msg);
    const cue = faults.length
      ? faults[0].msg
      : repCompleted
        ? (repCompleted.score >= 88 ? `Rep ${repCompleted.rep}: clean form (${repCompleted.score}/100)` : `Rep ${repCompleted.rep}: ${repCompleted.faults[0] || 'control the tempo'}`)
        : (this.phase === 'BOTTOM' ? 'Good depth — drive smoothly' : this.phase === 'LOWER' ? 'Control the descent' : 'Ready');
    this.lastCue = cue;

    return {
      ...m,
      reps: this.reps,
      phase: this.phase,
      faults,
      cue,
      score: this.lastScore,
      repCompleted,
      history: this.history,
    };
  }
  _finishRep(nowMs, dir) {
    this.reps += 1;
    const eccentricSec = Math.max(0.2, ((this.bottomMs || nowMs) - this.repStartMs) / 1000);
    let score = 100;
    const faults = [...this.repFaults];
    if (dir === 'down' && this.rule.idealBot != null && this.extremeDeg > this.rule.idealBot + 15) {
      score -= Math.min(25, Math.round((this.extremeDeg - this.rule.idealBot - 15) * 0.9));
      if (!faults.some((x) => /deep/i.test(x))) faults.push('Slightly shallow range of motion');
    }
    if (dir === 'up' && this.rule.idealTop != null && this.extremeDeg < this.rule.idealTop - 12) {
      score -= Math.min(20, Math.round((this.rule.idealTop - 12 - this.extremeDeg) * 0.9));
      faults.push('Finish full extension at the top');
    }
    if (eccentricSec < 0.8) {
      score -= 12;
      faults.push('Too fast on the lowering — aim for 2s control');
    }
    score -= Math.min(30, this.repFaults.size * 15);
    score = Math.max(40, Math.min(100, score));
    const rec = { rep: this.reps, score, depthDeg: Math.round(this.extremeDeg), eccentricSec: Math.round(eccentricSec * 10) / 10, faults };
    this.history.push(rec);
    this.lastScore = score;
    this.inRep = false;
    this.phase = dir === 'down' ? 'TOP' : 'BOTTOM';
    return rec;
  }
  summary() {
    if (!this.history.length) return { reps: 0, avgScore: null, topFix: null };
    const avgScore = Math.round(this.history.reduce((s, r) => s + r.score, 0) / this.history.length);
    const counts = {};
    for (const r of this.history) for (const f of r.faults) counts[f] = (counts[f] || 0) + 1;
    const topFix = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    return { reps: this.reps, avgScore, topFix };
  }
}
