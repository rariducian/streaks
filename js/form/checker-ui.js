// On-device MediaPipe Pose Landmarker + QED Biomechanics HUD overlay.
// Lazy-loaded only when the user clicks "CHECK" inside the Form Guide.
// 100% client-side (WASM/WebGL): zero video frames ever leave the browser.
import { createSmoother, getRule, RepTracker } from './checker-engine.js';

const MP_VER = '0.10.18';
const MP_ESM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}/+esm`;
const MP_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}/wasm`;
const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

let landmarkerPromise = null;
async function getLandmarker() {
  if (landmarkerPromise) return landmarkerPromise;
  landmarkerPromise = (async () => {
    const { FilesetResolver, PoseLandmarker } = await import(MP_ESM);
    const vision = await FilesetResolver.forVisionTasks(MP_WASM);
    try {
      return await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MP_MODEL, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    } catch {
      return await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MP_MODEL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numPoses: 1,
      });
    }
  })();
  return landmarkerPromise;
}

function speakCue(text) {
  if (!text || typeof speechSynthesis === 'undefined') return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05;
    speechSynthesis.speak(u);
  } catch { /* ignore */ }
}

/** Draw Concept 3 QED architectural biomechanics overlay (plumb line, active DoF bones, curved angle arc). */
function drawOverlay(ctx, w, h, res, mirror) {
  ctx.clearRect(0, 0, w, h);
  if (!res || !res.pt) return;
  const P = (k) => {
    const p = res.pt(k);
    if (!p) return null;
    return { x: (mirror ? 1 - p.x : p.x) * w, y: p.y * h };
  };
  const faultJoints = new Set((res.faults || []).map((f) => f.joint));
  const accent = faultJoints.size ? '#D93829' : '#C95F3E';

  // 1. Dashed vertical architectural plumb line through shoulder/hip
  const sho = P('sho'), hip = P('hip');
  if (sho) {
    ctx.save();
    ctx.strokeStyle = 'rgba(249,249,246,0.65)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(sho.x, Math.max(14, sho.y - h * 0.16));
    ctx.lineTo(sho.x, h - 18);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Active-DoF skeletal lines (crisp editorial weight, no messy full-body spiderweb)
  ctx.save();
  ctx.lineCap = 'round';
  for (const [a, b] of res.rule.bones) {
    const pa = P(a), pb = P(b);
    if (!pa || !pb) continue;
    const isFault = faultJoints.has(a) || faultJoints.has(b);
    ctx.strokeStyle = 'rgba(20,20,19,0.55)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    ctx.strokeStyle = isFault ? '#D93829' : '#F9F9F6';
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
  }

  // 3. Geometric protractor arc at primary joint (e.g. KNEE 64°)
  const [pLabel, aK, bK, cK] = res.rule.primary;
  const pa = P(aK), pb = P(bK), pc = P(cK);
  if (pa && pb && pc && res.primary != null) {
    const ang1 = Math.atan2(pa.y - pb.y, pa.x - pb.x);
    const ang2 = Math.atan2(pc.y - pb.y, pc.x - pb.x);
    let diff = ang2 - ang1;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const r = Math.min(w, h) * 0.085;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(pb.x, pb.y, r, ang1, ang1 + diff, diff < 0);
    ctx.stroke();
    // Monospace degree badge
    const mid = ang1 + diff / 2;
    const tx = pb.x + Math.cos(mid) * (r + 22);
    const ty = pb.y + Math.sin(mid) * (r + 22);
    const txt = `${Math.round(res.primary)}°`;
    ctx.font = '600 12px "JetBrains Mono", ui-monospace, monospace';
    const tw = ctx.measureText(txt).width + 10;
    ctx.fillStyle = 'rgba(20,20,19,0.85)';
    ctx.fillRect(tx - tw / 2, ty - 10, tw, 20);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;
    ctx.strokeRect(tx - tw / 2, ty - 10, tw, 20);
    ctx.fillStyle = '#F9F9F6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, tx, ty);
  }

  // 4. Joint nodes
  const drawn = new Set();
  for (const [a, b] of res.rule.bones) {
    for (const k of [a, b]) {
      if (drawn.has(k)) continue;
      drawn.add(k);
      const p = P(k);
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, faultJoints.has(k) ? 6 : 4, 0, Math.PI * 2);
      ctx.fillStyle = faultJoints.has(k) ? '#D93829' : (k === bK ? accent : '#F9F9F6');
      ctx.fill();
      ctx.strokeStyle = '#141413';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function mountChecker(rootEl, { moveId, moveName, onClose }) {
  const rule = getRule(moveId);
  let tracker = new RepTracker(moveId);
  let smoother = createSmoother(0.38);
  let stream = null, fileUrl = null, raf = 0, cdTimer = 0, destroyed = false;
  let facing = 'user', voiceOn = false, mirror = true, armed = true, isClip = false, clipSpeed = 1;
  let lastSpokenAt = 0, lastVideoTime = -1;
  let landmarker = null;

  rootEl.innerHTML = `
    <div class="fc-wrap">
      <div class="fc-bar">
        <span class="fc-tag">AI FORM CHECK · ${moveName.toUpperCase()}</span>
        <div class="fc-acts">
          <button class="fv-tg" data-fc="voice" aria-pressed="false">voice</button>
          <button class="fv-tg" data-fc="flip" hidden>flip</button>
          <button class="fv-tg" data-fc="reset" hidden>reset</button>
        </div>
      </div>
      <div class="fc-stage">
        <video class="fc-vid" playsinline muted></video>
        <canvas class="fc-ov"></canvas>
        <div class="fc-cd" id="fc-cd" hidden></div>
        <div class="fc-start" id="fc-start">
          <div class="fc-hint">${rule.cameraHint}</div>
          <div class="fc-btns">
            <button class="btn primary fc-btn" data-fc="camera">Live camera</button>
            <label class="btn soft fc-btn">Upload clip<input type="file" accept="video/*" id="fc-file" hidden></label>
          </div>
          <div class="fc-priv">100% on-device MediaPipe · zero video leaves your browser</div>
        </div>
        <div class="fc-status" id="fc-status" hidden></div>
      </div>
      <div class="fc-clipctrl" id="fc-clipctrl" hidden>
        <button class="fv-tg" data-fc="clip-play">pause</button>
        <input class="fc-scrub" id="fc-scrub" type="range" min="0" max="1000" value="0" aria-label="Clip position">
        <button class="fv-tg" data-fc="clip-speed" data-s="0.5" aria-pressed="false">0.5&times;</button>
        <button class="fv-tg" data-fc="clip-speed" data-s="1" aria-pressed="true">1&times;</button>
      </div>
      <div class="fc-hud" id="fc-hud" hidden>
        <div class="fc-stat"><span>REPS</span><b id="fc-reps">0</b></div>
        <div class="fc-stat"><span>PHASE</span><b id="fc-phase">READY</b></div>
        <div class="fc-stat"><span>${rule.primary[0]}</span><b id="fc-deg">--°</b></div>
        <div class="fc-stat"><span>SCORE</span><b id="fc-score">--</b></div>
      </div>
      <div class="fc-report" id="fc-report" hidden></div>
      <div class="fc-cue" id="fc-cue" hidden>Position yourself in frame to begin</div>
    </div>`;

  const vid = rootEl.querySelector('.fc-vid');
  const cv = rootEl.querySelector('.fc-ov');
  const ctx = cv.getContext('2d');
  const startBox = rootEl.querySelector('#fc-start');
  const statusEl = rootEl.querySelector('#fc-status');
  const cdEl = rootEl.querySelector('#fc-cd');
  const clipCtrl = rootEl.querySelector('#fc-clipctrl');
  const clipPlayBtn = rootEl.querySelector('[data-fc="clip-play"]');
  const clipScrub = rootEl.querySelector('#fc-scrub');
  const hudEl = rootEl.querySelector('#fc-hud');
  const reportEl = rootEl.querySelector('#fc-report');
  const cueEl = rootEl.querySelector('#fc-cue');
  const flipBtn = rootEl.querySelector('[data-fc="flip"]');
  const resetBtn = rootEl.querySelector('[data-fc="reset"]');
  const elReps = rootEl.querySelector('#fc-reps');
  const elPhase = rootEl.querySelector('#fc-phase');
  const elDeg = rootEl.querySelector('#fc-deg');
  const elScore = rootEl.querySelector('#fc-score');

  const setStatus = (msg) => { statusEl.textContent = msg || ''; statusEl.hidden = !msg; };

  function renderReport() {
    const sum = tracker.summary();
    if (!sum.reps) { reportEl.hidden = true; reportEl.innerHTML = ''; return; }
    const pills = tracker.history.slice(-6).map((r) => {
      const cls = r.score >= 85 ? 'good' : r.score >= 70 ? 'mid' : 'bad';
      return `<span class="fc-pill ${cls}">R${r.rep} ${r.score}</span>`;
    }).join('');
    const fix = sum.topFix ? `<span class="fc-topfix">Fix: ${sum.topFix}</span>` : `<span class="fc-topfix">Avg ${sum.avgScore}/100 · solid set</span>`;
    reportEl.innerHTML = `<div class="fc-pills">${pills}</div>${fix}`;
    reportEl.hidden = false;
  }

  function stopSource() {
    cancelAnimationFrame(raf);
    clearInterval(cdTimer);
    raf = 0; cdTimer = 0;
    cdEl.hidden = true;
    clipCtrl.hidden = true;
    isClip = false;
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
    if (fileUrl) { URL.revokeObjectURL(fileUrl); fileUrl = null; }
    vid.pause();
    vid.srcObject = null;
    vid.removeAttribute('src');
    ctx.clearRect(0, 0, cv.width, cv.height);
    lastVideoTime = -1;
  }

  async function ensureModel() {
    if (landmarker) return landmarker;
    setStatus('Loading on-device pose model…');
    try {
      landmarker = await getLandmarker();
      setStatus('');
      return landmarker;
    } catch (e) {
      setStatus('Could not load MediaPipe model. Check internet connection once to cache it.');
      throw e;
    }
  }

  function runCountdown() {
    armed = false;
    let n = 3;
    cdEl.textContent = String(n);
    cdEl.hidden = false;
    cueEl.textContent = 'Step into position…';
    if (voiceOn) speakCue('Get into position. 3');
    clearInterval(cdTimer);
    cdTimer = setInterval(() => {
      if (destroyed) { clearInterval(cdTimer); return; }
      n -= 1;
      if (n > 0) {
        cdEl.textContent = String(n);
        if (voiceOn) speakCue(String(n));
      } else {
        clearInterval(cdTimer);
        cdTimer = 0;
        cdEl.textContent = 'GO';
        if (voiceOn) speakCue('Go');
        armed = true;
        tracker.reset();
        setTimeout(() => { if (!destroyed) cdEl.hidden = true; }, 450);
      }
    }, 1000);
  }

  function startLoop() {
    const step = () => {
      if (destroyed) return;
      raf = requestAnimationFrame(step);
      if (!vid.videoWidth || vid.readyState < 2 || !landmarker) return;
      if (cv.width !== vid.videoWidth || cv.height !== vid.videoHeight) {
        cv.width = vid.videoWidth;
        cv.height = vid.videoHeight;
      }
      if (isClip && vid.duration && !clipScrub.matches(':active')) {
        clipScrub.value = String(Math.round((vid.currentTime / vid.duration) * 1000));
      }
      if (vid.currentTime === lastVideoTime) return;
      lastVideoTime = vid.currentTime;
      try {
        const res = landmarker.detectForVideo(vid, performance.now());
        const lm = res && res.landmarks && res.landmarks[0];
        if (lm) {
          const sm = smoother(lm);
          if (!armed) {
            // Preview skeleton during 3s countdown without counting reps
            const preview = new RepTracker(moveId).update(sm, performance.now());
            drawOverlay(ctx, cv.width, cv.height, preview, mirror);
            return;
          }
          const out = tracker.update(sm, performance.now());
          drawOverlay(ctx, cv.width, cv.height, out, mirror);
          elReps.textContent = String(out.reps);
          elPhase.textContent = out.phase;
          elDeg.textContent = out.primary != null ? `${Math.round(out.primary)}°` : '--°';
          elScore.textContent = out.score != null ? `${out.score}` : '--';
          cueEl.textContent = out.cue;
          cueEl.classList.toggle('fault', out.faults.length > 0);
          if (out.repCompleted) renderReport();
          if (voiceOn && (out.repCompleted || out.faults.length) && performance.now() - lastSpokenAt > 2600) {
            lastSpokenAt = performance.now();
            speakCue(out.cue);
          }
        } else {
          ctx.clearRect(0, 0, cv.width, cv.height);
          elPhase.textContent = 'NO POSE';
          cueEl.textContent = 'Step back so your full body is in frame';
          cueEl.classList.remove('fault');
        }
      } catch { /* skip single frame error */ }
    };
    raf = requestAnimationFrame(step);
  }

  async function startCamera() {
    stopSource();
    tracker.reset();
    renderReport();
    smoother = createSmoother(0.38);
    mirror = facing === 'user';
    vid.classList.toggle('mirror', mirror);
    startBox.hidden = true;
    hudEl.hidden = false;
    cueEl.hidden = false;
    flipBtn.hidden = false;
    resetBtn.hidden = false;
    try {
      await ensureModel();
      if (destroyed) return;
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      if (destroyed) { stopSource(); return; }
      vid.srcObject = stream;
      vid.loop = false;
      await vid.play();
      runCountdown();
      startLoop();
    } catch (e) {
      setStatus(e && e.name === 'NotAllowedError' ? 'Camera permission denied. You can still upload a recorded clip.' : 'Camera unavailable — try uploading a recorded clip.');
      startBox.hidden = false;
    }
  }

  async function startFile(file) {
    if (!file) return;
    stopSource();
    tracker.reset();
    renderReport();
    smoother = createSmoother(0.38);
    mirror = false;
    armed = true;
    isClip = true;
    clipSpeed = 1;
    vid.classList.remove('mirror');
    startBox.hidden = true;
    clipCtrl.hidden = false;
    clipPlayBtn.textContent = 'pause';
    hudEl.hidden = false;
    cueEl.hidden = false;
    flipBtn.hidden = true;
    resetBtn.hidden = false;
    try {
      await ensureModel();
      if (destroyed) return;
      fileUrl = URL.createObjectURL(file);
      vid.src = fileUrl;
      vid.loop = true;
      vid.playbackRate = clipSpeed;
      await vid.play();
      startLoop();
    } catch {
      setStatus('Could not play that video clip.');
      startBox.hidden = false;
    }
  }

  const onClick = (e) => {
    const b = e.target.closest('[data-fc]');
    if (!b) return;
    const a = b.dataset.fc;
    if (a === 'back') onClose();
    else if (a === 'camera') startCamera();
    else if (a === 'flip') { facing = facing === 'user' ? 'environment' : 'user'; startCamera(); }
    else if (a === 'reset') { tracker.reset(); renderReport(); elReps.textContent = '0'; elScore.textContent = '--'; cueEl.textContent = 'Reset — ready for next set'; }
    else if (a === 'voice') { voiceOn = !voiceOn; b.setAttribute('aria-pressed', String(voiceOn)); }
    else if (a === 'clip-play') {
      if (vid.paused) { vid.play().catch(() => {}); clipPlayBtn.textContent = 'pause'; }
      else { vid.pause(); clipPlayBtn.textContent = 'play'; }
    } else if (a === 'clip-speed') {
      clipSpeed = Number(b.dataset.s) || 1;
      vid.playbackRate = clipSpeed;
      rootEl.querySelectorAll('[data-fc="clip-speed"]').forEach((x) => x.setAttribute('aria-pressed', String(Number(x.dataset.s) === clipSpeed)));
    }
  };
  const onScrub = () => { if (vid.duration) vid.currentTime = (Number(clipScrub.value) / 1000) * vid.duration; };
  const fileIn = rootEl.querySelector('#fc-file');
  const onFile = () => startFile(fileIn.files && fileIn.files[0]);

  rootEl.addEventListener('click', onClick);
  clipScrub.addEventListener('input', onScrub);
  fileIn.addEventListener('change', onFile);

  return {
    destroy() {
      destroyed = true;
      stopSource();
      rootEl.removeEventListener('click', onClick);
      clipScrub.removeEventListener('input', onScrub);
      fileIn.removeEventListener('change', onFile);
      rootEl.innerHTML = '';
    },
  };
}
