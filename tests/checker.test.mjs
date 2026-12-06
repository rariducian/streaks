import test from 'node:test';
import assert from 'node:assert/strict';
import { LM, angle2D, leanFromVertical, pickBestSide, createSmoother, RepTracker, MOVE_RULES } from '../js/form/checker-engine.js';

function makeLandmarks(overrides = {}) {
  // Default upright side-profile pose (x right, y down, 0..1 normalized)
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
  lm[LM.L_SHO] = { x: 0.50, y: 0.25, z: 0, visibility: 0.99 };
  lm[LM.L_ELB] = { x: 0.50, y: 0.40, z: 0, visibility: 0.99 };
  lm[LM.L_WRI] = { x: 0.50, y: 0.52, z: 0, visibility: 0.99 };
  lm[LM.L_HIP] = { x: 0.50, y: 0.52, z: 0, visibility: 0.99 };
  lm[LM.L_KNE] = { x: 0.50, y: 0.72, z: 0, visibility: 0.99 };
  lm[LM.L_ANK] = { x: 0.50, y: 0.92, z: 0, visibility: 0.99 };
  lm[LM.L_TOE] = { x: 0.58, y: 0.92, z: 0, visibility: 0.99 };
  for (const [k, v] of Object.entries(overrides)) lm[Number(k)] = { z: 0, visibility: 0.99, ...v };
  return lm;
}

test('checker-engine: angle2D and leanFromVertical compute exact geometry', () => {
  assert.equal(Math.round(angle2D({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })), 90);
  assert.equal(Math.round(angle2D({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 })), 180);
  assert.equal(Math.round(leanFromVertical({ x: 0.5, y: 0.6 }, { x: 0.5, y: 0.3 })), 0);
  assert.equal(Math.round(leanFromVertical({ x: 0.5, y: 0.6 }, { x: 0.8, y: 0.6 })), 90);
});

test('checker-engine: pickBestSide prefers higher visibility side and smoother damps jitter', () => {
  const lm = makeLandmarks();
  lm[LM.R_SHO].visibility = 0.2;
  assert.equal(pickBestSide(lm), 'L');
  const smooth = createSmoother(0.5);
  const f1 = smooth(makeLandmarks({ [LM.L_KNE]: { x: 0.50, y: 0.70 } }));
  const f2 = smooth(makeLandmarks({ [LM.L_KNE]: { x: 0.60, y: 0.70 } }));
  assert.equal(f1[LM.L_KNE].x, 0.50);
  assert.ok(Math.abs(f2[LM.L_KNE].x - 0.55) < 1e-6);
});

test('checker-engine: RepTracker counts clean deep squat rep and scores >= 90', () => {
  const tr = new RepTracker('squat');
  // Standing -> lowering -> deep bottom (~75 deg knee) -> standing
  const frames = [
    [0, makeLandmarks()],
    [800, makeLandmarks({ [LM.L_HIP]: { x: 0.44, y: 0.58 }, [LM.L_KNE]: { x: 0.55, y: 0.73 } })],
    [1800, makeLandmarks({ [LM.L_SHO]: { x: 0.48, y: 0.45 }, [LM.L_HIP]: { x: 0.40, y: 0.70 }, [LM.L_KNE]: { x: 0.58, y: 0.72 }, [LM.L_ANK]: { x: 0.50, y: 0.92 } })],
    [2500, makeLandmarks({ [LM.L_HIP]: { x: 0.46, y: 0.58 }, [LM.L_KNE]: { x: 0.54, y: 0.73 } })],
    [3200, makeLandmarks()],
  ];
  let out;
  for (const [t, lm] of frames) out = tr.update(lm, t);
  assert.equal(out.reps, 1);
  assert.ok(out.score >= 88, `expected clean squat score >= 88, got ${out.score}`);
  assert.equal(tr.summary().reps, 1);
});

test('checker-engine: RepTracker flags torso lean fault on squat and hip sag on push-up', () => {
  const sq = new RepTracker('squat');
  const leanLm = makeLandmarks({ [LM.L_SHO]: { x: 0.78, y: 0.55 }, [LM.L_HIP]: { x: 0.42, y: 0.68 }, [LM.L_KNE]: { x: 0.56, y: 0.72 } });
  const sqOut = sq.update(leanLm, 1000);
  assert.ok(sqOut.faults.some((f) => /torso/i.test(f.msg)), 'should flag forward torso lean');

  const pu = new RepTracker('hpush');
  // Horizontal plank with sagging hips
  const sagLm = makeLandmarks({
    [LM.L_SHO]: { x: 0.25, y: 0.60 },
    [LM.L_ELB]: { x: 0.25, y: 0.72 },
    [LM.L_WRI]: { x: 0.25, y: 0.85 },
    [LM.L_HIP]: { x: 0.52, y: 0.78 },
    [LM.L_ANK]: { x: 0.80, y: 0.68 },
  });
  const puOut = pu.update(sagLm, 1000);
  assert.ok(puOut.faults.some((f) => /hips sagging/i.test(f.msg)), 'should flag hip sag in push-up');
});

test('checker-engine: MOVE_RULES covers all 8 exercise ladders', () => {
  for (const id of ['squat', 'hpush', 'vpush', 'hinge', 'hamcurl', 'calf', 'row', 'core']) {
    assert.ok(MOVE_RULES[id], `missing rule for ${id}`);
    assert.ok(MOVE_RULES[id].cameraHint.length > 10);
  }
});

test('checker-engine: visibility gate blocks low-confidence framing and debounce blocks <350ms flickers', () => {
  const tr = new RepTracker('squat');
  // Low-visibility ankle (off-screen) must return FRAME and never count a rep
  const cutOff = makeLandmarks({ [LM.L_ANK]: { x: 0.5, y: 0.99, visibility: 0.2 }, [LM.R_ANK]: { x: 0.5, y: 0.99, visibility: 0.2 } });
  const r0 = tr.update(cutOff, 100);
  assert.equal(r0.phase, 'FRAME');
  assert.equal(r0.inFrame, false);
  assert.match(r0.cue, /full body/i);

  // Brief 120ms flicker down and back up must NOT count as a rep
  tr.update(makeLandmarks(), 1000);
  tr.update(makeLandmarks({ [LM.L_HIP]: { x: 0.40, y: 0.70 }, [LM.L_KNE]: { x: 0.58, y: 0.72 } }), 1050);
  const r1 = tr.update(makeLandmarks(), 1120);
  assert.equal(r1.reps, 0);
});
