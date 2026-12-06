import { DAYS, MOVES, MOVE_NOUNS, FAST_PRESETS, FAST_STAGES, WORK_SEC_CHOICES, DEFAULT_WORK_SEC, DAY_WARMUPS } from './data.js';
import { isGuidePending } from './form/pending.js';
import {
  todayStr, addDays, defaultState, sessionPlan, placeFromCalibration, applyCalibration, finishSession,
  trainingDates, fastingDates, computeStreak, heatmap, runningFast, startFast, endFast, editFast,
  deleteFast, deleteSession, fastStage, nextFastStage, addFastWater, fastStats, moveTrend, moveProgress, recentEvents, growthOffer,
  acceptGrowth, dismissGrowth, barUnlockDue, setPullupBar, backupDue, markBackedUp, rangeOf, moveSeries, repTotals, sessionTotals, restFn, setRestDays, MAX_REST_DAYS, monthOf, weeklySetCounts
} from './logic.js';
import { load, save, exportJSON, importJSON, normalise, STORAGE_KEY, saveLive, loadLive, clearLive, liveInfo } from './store.js';
import { migrate } from './logic.js';
import { ensurePersist, idbStore, listSnaps, snapshot, restoreOffer, importConfirm, restoreConfirm, backupCardText, fmtSize } from './backup.js';
import { CONFIG, ensureGame, syncRewards, offlineCatchUp, buyStatBulk, buyFocusBulk, canAscend, ascend, buyTalent, respec, hatchEgg, setPet, petName, forge, forgeCost, toggleLock, equip, findItem, atDoor, fightFloor, readyBoss, sessionRewardPreview, focusForFast, petFx, eggReady, combatForecast } from './game/engine.js';
import { viewTower, mountTower, unmountTower, towerMounted, refreshTowerUi, gearSheet, petSheet, invSheet, invPatch, mountInv, unmountInv, newInv, equipMsg, heroHit, statVal, closeLoot, keysLabel, AFF_NAME, showChest, getBuyMode, setBuyMode, setTowerSub } from './game/view.js';
import { ensureBounty, bountyStatus, bountyShort, bountyText, claimBounty } from './game/bounty.js';
import { computeMilestones } from './game/milestones.js';
import { monthRecap, recapMonths, drawRecap, summaryText, monthName, monthLabel } from './recap.js';
import { buildDemoState } from './demo.js';

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtClock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}`; };
const fmtH = (h) => { const m = Math.round((h || 0) * 60); return `${Math.floor(m / 60)}h ${pad(m % 60)}m`; };
const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const dmy = (d) => `${d.getDate()} ${MON[d.getMonth()]}`;
const fmtWhen = (iso) => { const d = new Date(iso); return `${dmy(d)}, ${d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}`; };
const toLocalInput = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromLocalInput = (v) => new Date(v).toISOString();
const weekDates = () => {
  const t = parseDate(todayStr()); const off = (t.getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => todayStr(new Date(t.getFullYear(), t.getMonth(), t.getDate() - off + i)));
};
const asList = (x) => Array.isArray(x) ? x : Object.values(x || {});
const getMove = (id) => Array.isArray(MOVES) ? MOVES.find((m) => m.id === id) : (MOVES && MOVES[id]);
const moveName = (id) => (getMove(id) || {}).name || id;
const levelOf = (id, lv) => ((getMove(id) || {}).levels || [])[lv] || { name: Number.isInteger(lv) ? `Level ${lv + 1}` : 'Retired exercise', cue: '' };
// A stored set or event can have level null (an exercise that left the ladder). It carries the old name in `legacy`.
const levelName = (rec) => (rec.level == null ? (rec.legacy || 'Retired exercise') : levelOf(rec.moveId, rec.level).name);
const dayShort = { upper: 'Upper', legs: 'Legs', full: 'Full', push: 'Push', pull: 'Pull' };
const workSecOf = () => state.settings.workSec || DEFAULT_WORK_SEC;
const rng = (id, lv) => rangeOf(id, lv, workSecOf());
const sideWord = (side) => (side === 'L' ? 'Left side' : side === 'R' ? 'Right side' : '');
const presets = () => asList(FAST_PRESETS).map((p) => ({ label: p.label ?? p.name ?? p.id, hours: p.hours ?? p.goalHours ?? null }));
const withSettings = (st, patch) => { const n = structuredClone(st); Object.assign(n.settings, patch); return n; };

const I = {
  today: '<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="4"/><path d="M8 3v4M16 3v4M8 13l2.8 2.8L16 10.5"/></svg>',
  fast: '<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 8.5V13l3 2M9.5 2.8h5"/></svg>',
  fitness: '<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><path d="M6.5 7.5v9M17.5 7.5v9M3.5 10v4M20.5 10v4M6.5 12h11"/></svg>',
  tower: '<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><path d="M6 21V9h12v12M4 9V4.5h3V6h2.5V4.5h5V6H17V4.5h3V9M10 21v-4.5a2 2 0 0 1 4 0V21M3 21h18"/></svg>',
  progress: '<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><path d="M5 20V12M12 20V5M19 20v-5"/></svg>',
  plus: '<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  gear: '<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  clock: '<svg aria-hidden="true" class="ic sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  bolt: '<svg aria-hidden="true" class="ic sm" viewBox="0 0 24 24"><path d="M13 3L5 14h6l-1 7 8-11h-6z"/></svg>',
  check: '<svg aria-hidden="true" class="ic sm" viewBox="0 0 24 24" style="stroke-width:3"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  moon: '<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  x: '<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  info: '<svg aria-hidden="true" class="ic sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/></svg>'
};
// "Form" capsule: opens the 3D form guide for a move level. It never touches the session timer.
const formChip = (moveId, level, levelName) => isGuidePending(moveId, level) ? '' : `<button class="formchip" data-act="form" data-move="${esc(moveId)}" data-level="${level}" aria-label="Form guide: ${esc(levelName)}">${I.info}<span>Form</span></button>`;

/* ---------- app state ---------- */
let state = load();
let tab = 'today';
let sheet = null;       // { type, id?, slot?, msg? }
let sess = null;        // session UI state
let ticker = null;

// Data protection: persistent storage (asked at most twice, at boot then after the first save) and the daily IndexedDB snapshot.
let persistState = 'Not supported', persistTries = 0, snaps = [];
const bak = (() => { try { return idbStore(); } catch (e) { return null; } })();
async function askPersist() {
  if (persistTries >= 2 || persistState === 'Protected') return;
  persistTries++; persistState = await ensurePersist();
  try { localStorage.setItem('streaks.persist', persistState); } catch (e) { /* private mode */ }
  if (sheet && sheet.type === 'settings') renderSheet();
}
async function refreshSnaps() { snaps = await listSnaps(bak); if (sheet && sheet.type === 'settings') renderSheet(); }
let liveUnsaved = false;   // true after a finished session failed to save while its Resume copy is kept
function afterSave() { if (liveUnsaved && (!sess || sess.phase === 'summary')) { liveUnsaved = false; clearLive(); } }
function commit(next) {
  state = next; let ok = false;
  try { ok = save(state); } catch (e) { /* handled below */ }
  if (!ok) toast('Could not save. Storage may be full.');
  else { afterSave(); askPersist(); snapshot(bak, state, new Date()).then((w) => { if (w && sheet && sheet.type === 'settings') refreshSnaps(); }); }
  render();
}
const petNews = (r) => r && (r.eggs || r.ready) ? [r.eggs ? 'An egg was laid.' : '', r.ready ? 'An egg is ready to hatch.' : ''].filter(Boolean).join(' ') : '';   // what a sync did for pets
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2400); }

/* iOS-style action sheet. ask({ title, message, confirmLabel, destructive }) -> Promise<boolean>. Escape or scrim tap = cancel. */
let askOpen = null;
function ask({ title, message = '', confirmLabel = 'OK', destructive = false }) {
  if (askOpen) askOpen(false);
  return new Promise((resolve) => {
    const root = $('#ask-root'), prev = document.activeElement;
    root.innerHTML = `<div class="scrim" data-ask="cancel"></div><div class="asksheet" role="alertdialog" aria-modal="true" aria-labelledby="ask-t" ${message ? 'aria-describedby="ask-m"' : ''} tabindex="-1">
      <div class="ask-group"><div class="ask-head"><h3 id="ask-t">${esc(title)}</h3>${message ? `<p id="ask-m">${esc(message)}</p>` : ''}</div>
      <button class="ask-btn ${destructive ? 'destr' : ''}" data-ask="ok">${esc(confirmLabel)}</button></div>
      <button class="ask-cancel" data-ask="cancel">Cancel</button></div>`;
    const box = $('.asksheet', root);
    const finish = (v) => {
      askOpen = null; root.innerHTML = ''; document.removeEventListener('keydown', onKey, true); root.onclick = null;
      if (prev && prev.focus && document.contains(prev)) prev.focus({ preventScroll: true });
      resolve(v);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      else if (e.key === 'Tab') { const b = [...box.querySelectorAll('button')], i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus(); }
    };
    askOpen = finish;
    root.onclick = (e) => { const t = e.target.closest('[data-ask]'); if (t) finish(t.dataset.ask === 'ok'); };
    document.addEventListener('keydown', onKey, true);
    box.focus({ preventScroll: true });
  });
}

/* ---------- SVG bits ---------- */
function ring({ r, stroke, pct, color, size, track, label, attr = 'data-ring', extra = '' }) {
  const c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(1, pct)));
  const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
  return `<svg viewBox="0 0 ${size} ${size}" ${a11y}><circle class="track" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}"${track === 'amber' ? ' style="stroke:var(--amber);opacity:.45"' : ''}/><circle ${attr} cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" style="transition:stroke-dashoffset .6s"/>${extra}</svg>`;
}
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// Activity-ring style card: the arc is TODAY's completion; the dots are this week (Mon to Sun).
function streakCard({ label, st, dates, pct, color, meta, now, attr }) {
  const today = todayStr(now), set = new Set(dates), fz = new Set(st.frozenDates), rs = new Set(st.restDates || []);
  const keep = now.getHours() >= 18 && !st.doneToday && st.current > 0;
  const days = weekDates().map((d, i) => {
    const on = set.has(d), f = !on && fz.has(d), r = !on && !f && rs.has(d), td = d === today;
    return { l: DOW[i][0], cls: `${on ? 'on' : ''} ${f ? 'fz' : ''} ${r ? 'rs' : ''} ${td ? 'td' : ''}`, say: `${DOW[i]} ${on ? 'done' : f ? 'streak freeze' : r ? (td ? 'planned rest day, today' : 'planned rest day') : td ? 'today, not yet' : d > today ? 'upcoming' : 'missed'}` };
  });
  const state_ = st.doneToday ? 'done' : pct > 0 ? `${Math.round(pct * 100)} per cent` : 'not yet';
  return `<div class="ringcard" style="--dc:${color}">${st.freezes > 0 ? `<span class="ring-frz" aria-label="${st.freezes} streak freeze${st.freezes === 1 ? '' : 's'}">&#10052;&#xFE0E; ${st.freezes}</span>` : ''}
    <div class="ringwrap">${ring({ r: 52, stroke: 9, pct, color, size: 120, track: keep ? 'amber' : '', attr, label: `${label} today: ${state_}. Streak ${st.current} day${st.current === 1 ? '' : 's'}.` })}
    <div class="big"><div class="num">${st.current}</div><div class="unit">day${st.current === 1 ? '' : 's'}</div></div></div>
    <div class="ringlabel">${label}${st.doneToday ? `<span class="tick">${I.check}</span>` : ''}</div>
    <div class="ringmeta ${keep ? 'keep' : ''}">${keep ? 'Keep your streak' : meta}</div>
    <div class="week" role="img" aria-label="${label} this week: ${days.map((d) => d.say).join(', ')}">${days.map((d) => `<div class="${d.cls}" aria-hidden="true"><i></i>${d.l}</div>`).join('')}</div></div>`;
}

/* ---------- header / tabs ---------- */
function hasTowerAlert() {
  try {
    const st = bountyStatus(state, todayStr());
    if (st && st.claimable) return true;
    if (!state.game) return false;
    const g = ensureGame(state);
    if (g.pets && g.pets.eggs && g.pets.eggs.some(eggReady)) return true;
    const bf = fightFloor(g);
    if (bf && g.keys > 0 && combatForecast(g, bf).status === 'win') return true;
  } catch (e) { /* ignore */ }
  return false;
}
function renderChrome() {
  $('#header').innerHTML = `<div class="brand"><span class="qed-mark" aria-hidden="true"></span><div class="wordmark">streaks</div></div>
    <div class="pillbar"><button data-act="quick" aria-label="Quick log">${I.plus}</button><button data-act="settings" aria-label="Settings">${I.gear}</button></div>`;
  const alert = hasTowerAlert();
  const tabs = [['today', 'Today', I.today], ['fitness', 'Fitness', I.fitness], ['tower', 'Tower', I.tower], ['fast', 'Fast', I.fast], ['progress', 'Progress', I.progress]];
  $('#tabbar').innerHTML = tabs.map(([id, l, ic]) => `<button class="${tab === id ? 'on' : ''}" data-act="tab" data-tab="${id}"${tab === id ? ' aria-current="page"' : ''}${id === 'tower' && alert ? ' aria-label="Tower, action ready"' : ''}>${ic}<span>${l}</span>${id === 'tower' && alert ? '<i class="tab-dot" aria-hidden="true"></i>' : ''}</button>`).join('');
  document.documentElement.style.setProperty('--tabh', ($('#tabbar').offsetHeight || 64) + 'px');
  renderPill();
}
// Running-fast accessory: glass pill above the tab bar on Today and Progress (hidden on Fast and under the session overlay).
const pillText = (ms) => { const m = Math.floor(Math.max(0, ms) / 60000); return `${Math.floor(m / 60)}:${pad(m % 60)}`; };
function renderPill() {
  const p = $('#fastpill'), run = runningFast(state), show = !!run && !sess && tab !== 'fast' && tab !== 'today';
  p.hidden = !show; document.body.classList.toggle('has-pill', show);
  if (!show) return;
  p.innerHTML = `${I.moon}<span class="tnum" data-pill-elapsed>${pillText(Date.now() - new Date(run.start))}</span><span class="goal">of ${+run.goalHours}h</span>`;
  p.setAttribute('aria-label', `Fasting ${pillText(Date.now() - new Date(run.start))} of ${+run.goalHours} hours. Open Fast tab.`);
}

/* ---------- Today ---------- */
// Today's session card. Clean Apple-minimalist focus: day title, duration/rest pill, scannable moves, 1 primary CTA.
function sessionHero(done) {
  const plan = sessionPlan(state);
  const nCal = plan.moves.filter((m) => m.needsCalibration).length;
  const rows = plan.moves.map((m) => {
    const amt = m.needsCalibration ? 'Test set' : `${m.target}${m.unit === 'sec' ? 's' : ' reps'}${m.perSide ? ' / side' : ''}`;
    return `<div class="ex-row"><span class="ex-nm">${esc(m.levelName)}</span><span class="ex-tg tnum">${esc(amt)}</span></div>`;
  }).join('')
    + (nCal ? `<div class="ex-cal">${nCal === plan.moves.length ? 'First session: you do a test set of each move.' : `First you do a test set of ${nCal === 1 ? 'the new move' : `${nCal} new moves`}.`}</div>` : '');
  const rest = !done && restFn(state.settings)(todayStr());
  const buttons = done
    ? `<div class="donebar">Done today &#10003;</div><div class="hero-acts"><button class="btn sec" data-act="startSession">Train again</button><button class="btn soft" data-act="startMin">Minimum 3 min &rarr;</button></div>`
    : `<div class="hero-acts"><button class="btn primary" data-act="startSession">Start session</button><button class="btn soft" data-act="startMin">Minimum 3 min &rarr;</button></div>`;
  return `<div class="section"><div class="hero"><div class="hero-head"><h2 class="hero-title">${esc(plan.dayName)}</h2>${rest ? `<span class="rest-pill">${I.moon} Rest day</span>` : `<span class="hero-rew tnum">${plan.minutes} min</span>`}</div>
    <div class="ex-list">${rows}</div>${buttons}</div></div>`;
}
// 'Vanguard weapon (equipped)' for a set piece record
const CONFIG_SETS = CONFIG.sets;
const setLabel = (p) => `${(CONFIG_SETS[p.set] || {}).name || ''} ${p.slot}${p.kind === 'upgrade' ? '' : p.equipped ? ' (equipped)' : ' (in the stash)'}`;
// Under Today's session: a hero at a boss door (or about to be, with keys held) points you at the Tower.
function keyChip() {
  if (!state.game) return '';
  const g = ensureGame(state), b = fightFloor(g), nm = keysLabel(g.keys);
  if (!atDoor(g) && !b) return '';
  const txt = g.keys > 0 ? `${g.keys} key${g.keys === 1 ? '' : 's'}: fight the floor ${b || g.floor} boss` : 'A boss is waiting: train to fight it';
  return `<div class="section keysec"><button class="keychip" data-act="toTower" aria-label="${esc(`${g.keys > 0 ? nm + ': fight the floor ' + (b || g.floor) + ' boss' : 'A boss is waiting: train to fight it'}. Opens the Tower`)}"><span><span aria-hidden="true">&#128273;</span> ${txt}</span><span class="chev" aria-hidden="true">&rsaquo;</span></button></div>`;
}
// One small line on Today: how the weekly bounty is going. It opens the Tower.
function bountyLine() {
  const st = bountyStatus(state, todayStr()); if (!st || st.claimed) return '';
  return `<div class="section keysec"><button class="bountyline" data-act="toTower" aria-label="${esc(`Weekly bounty: ${bountyText(st.b)}, ${st.now} of ${st.target}${st.claimable ? ', ready to claim' : ''}. Opens the Tower`)}"><span>${st.claimable ? 'Bounty ready: claim your chest' : `Bounty: ${esc(bountyShort(st))}`}</span><span class="chev" aria-hidden="true">&rsaquo;</span></button></div>`;
}
// First 3 days of a month: a line pointing at last month's recap (only if last month has something in it).
function recapLine(now) {
  if (now.getDate() > 3) return '';
  const ym = monthOf(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  if (!recapMonths(state, now).includes(ym)) return '';
  return `<div class="section keysec"><button class="bountyline" data-act="recapOpen" data-ym="${ym}" aria-label="${esc(`Your ${monthName(ym)} recap is ready. Opens Progress`)}"><span>Your ${esc(monthName(ym))} recap is ready</span><span class="chev" aria-hidden="true">&rsaquo;</span></button></div>`;
}
function viewToday() {
  const today = todayStr(), now = new Date();
  const trDates = trainingDates(state), fsDates = fastingDates(state, now);
  const tr = computeStreak(trDates, today, restFn(state.settings));
  const fs = computeStreak(fsDates, today);
  const run = runningFast(state);
  const minH = state.settings.fastMinHours;
  const fHrs = run ? (now - new Date(run.start)) / 3.6e6 : 0;
  const fsPct = fs.doneToday ? 1 : run ? Math.min(1, fHrs / minH) : 0;
  const fsMeta = fs.doneToday ? 'Counted today' : run ? `${fmtH(fHrs)} of ${minH}h` : 'No fast yet today';
  const done = tr.doneToday;
  let right = `<div class="section"><div class="rings">${streakCard({ label: 'Training', st: tr, dates: trDates, pct: done ? 1 : 0, color: 'var(--green)', meta: done ? 'Done today' : 'Not trained yet', now })}${streakCard({ label: 'Fasting', st: fs, dates: fsDates, pct: fsPct, color: 'var(--purple)', meta: fsMeta, now, attr: 'data-fring' })}</div></div>`;
  if (!run) right += `<div class="section"><button class="fastchip" data-act="tab" data-tab="fast"><div class="poster fast">${I.moon}</div><div><div class="t">Start a fast</div><div class="small muted">Goal ${state.settings.fastGoalHours}h</div></div></button></div>`;
  const cards = [];
  if ((state.sessions || []).length === 0 && (state.fasts || []).length === 0) {
    cards.push(`<div class="note demo-note"><h3>Try with sample data</h3><p>Load 28 days of streaks, an active fast, and Tower Floor 34 to explore every screen.</p><div class="row"><button class="btn sm" data-act="loadDemo">Load demo data</button></div></div>`);
  }
  const g = growthOffer(state, today);
  if (g) cards.push(`<div class="note"><h3>Ready for ${g.minutes}-minute sessions?</h3><p>You trained 5 or more days a week for 4 weeks in a row. You can add another move to each session.</p><div class="row"><button class="btn sm" data-act="growYes">Yes, grow</button><button class="link" data-act="growNo">Not now</button></div></div>`);
  if (barUnlockDue(state)) cards.push(`<div class="note"><h3>Get a pull-up bar</h3><p>You have maxed out the rows you can do with a kettlebell. A pull-up bar unlocks the next levels.</p><div class="row"><button class="btn sm" data-act="gotBar">I have a bar</button></div></div>`);
  if (backupDue(state, now)) cards.push(`<div class="note"><h3>Back up your data</h3><p>${esc(backupCardText(state))}</p><div class="row"><button class="btn sm" data-act="export">Back up now</button></div></div>`);
  if (cards.length) right += `<div class="section">${cards.join('')}</div>`;
  return `<div class="bento-2"><div class="bento-main">${sessionHero(done)}${recapLine(now)}${keyChip()}${bountyLine()}</div><div class="bento-side">${right}</div></div>`;
}

/* ---------- Fast ---------- */
let fastBackdate = 'now'; // 'now' | '30m' | '1h' | '8pm'
function fastStartDate(mode, now = new Date()) {
  const d = new Date(now);
  if (mode === '30m') return new Date(d.getTime() - 30 * 60000);
  if (mode === '1h') return new Date(d.getTime() - 60 * 60000);
  if (mode === '8pm') {
    const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 20, 0, 0, 0);
    if (t > d) t.setDate(t.getDate() - 1);
    return t;
  }
  return d;
}
function curGoal() { const r = runningFast(state); return r ? r.goalHours : state.settings.fastGoalHours; }
// Zero-style: the ring scale is the goal, so the arc hits 100% exactly at the goal.
const fastScale = (goal) => goal;
// Stage markers (4h, 12h, ...) sit on the ring, only when 0 < fromH < goal.
function stageMarks(hrs, scale, goal) {
  const c = 136, pt = (h, rad) => { const a = 2 * Math.PI * h / scale; return [(c + rad * Math.cos(a)).toFixed(1), (c + rad * Math.sin(a)).toFixed(1)]; };
  const hs = FAST_STAGES.map((s) => s.fromH).filter((h) => h > 0 && h < scale);
  let out = hs.map((h) => { const [x, y] = pt(h, 120), [lx, ly] = pt(h, 99);
    return `<circle class="mk ${hrs >= h ? 'on' : ''}" data-stage-h="${h}" cx="${x}" cy="${y}" r="4.5"/><text x="${lx}" y="${ly}" transform="rotate(90 ${lx} ${ly})" text-anchor="middle" dominant-baseline="central">${h}h</text>`; }).join('');
  return out;
}
const MOOD_TAG = ['', 'Low', 'Flat', 'Okay', 'Good', 'Great'];
function fastTimelineHtml(hrs, run) {
  return `<div class="ftimeline" aria-label="Fasting stages">${FAST_STAGES.map((s, i) => {
    const next = FAST_STAGES[i + 1], active = run && hrs >= s.fromH && (!next || hrs < next.fromH), reached = run && hrs >= s.fromH;
    return `<div class="ft-step${reached ? ' on' : ''}${active ? ' cur' : ''}" data-tl-h="${s.fromH}"><div class="ft-dot" aria-hidden="true">${reached ? '&#10003;' : s.fromH + 'h'}</div><div class="ft-body"><div class="ft-nm">${esc(s.label)} <span class="ft-h">${s.fromH}h+</span></div><div class="ft-d">${esc(s.detail)}</div></div></div>`;
  }).join('')}</div>`;
}
function viewFast() {
  const run = runningFast(state), now = new Date();
  const goal = curGoal(), scale = fastScale(goal);
  const el = run ? now - new Date(run.start) : 0;
  const hrs = el / 3.6e6, st = fastStage(hrs), nxt = nextFastStage(hrs);
  const fs = computeStreak(fastingDates(state), todayStr());
  const stats = fastStats(state, now);
  const pre = presets();
  const minH = state.settings.fastMinHours || 12;
  const gNow = state.game ? ensureGame(state) : null;
  const owl = gNow ? 1 + (petFx(gNow).focus || 0) : 1;
  const goalFocus = Math.round(focusForFast(goal, minH) * owl);
  const nowFocus = run ? Math.round(focusForFast(hrs, minH) * owl) : 0;
  const chips = pre.map((p) => `<button class="chip ${p.hours != null && p.hours === goal ? 'on' : ''}" data-act="preset" data-h="${p.hours ?? ''}">${esc(p.label)}</button>`).join('');
  const backChips = [['now', 'Now'], ['30m', '30m ago'], ['1h', '1h ago'], ['8pm', 'Last night 8pm']].map(([k, l]) => `<button class="chip sm ${fastBackdate === k ? 'on' : ''}" data-act="fastBackdate" data-bd="${k}">${l}</button>`).join('');
  let left = `<div class="section"><div class="fast-hero">
    <div class="fastring">${ring({ r: 120, stroke: 12, pct: run ? hrs / scale : 0, color: hrs >= goal && run ? 'var(--green)' : 'var(--purple)', size: 272, label: run ? `Fast progress: ${fmtH(hrs)} of a ${goal} hour goal` : `No fast running. Goal ${goal} hours.`, extra: stageMarks(hrs, scale, goal) })}
    <div class="mid"><div class="elapsed tnum" data-fast-elapsed>${fmtClock(el)}</div><div class="sub" data-fast-sub>${run ? subText(hrs, goal) : `Goal ${goal} hours`}</div></div></div>`;
  if (run) {
    const water = Number.isFinite(run.water) ? run.water : 0;
    left += `<div class="cells"><label class="cell"><span class="cl">Started</span><span class="cv tnum">${esc(fmtWhen(run.start))}</span><span class="cs">Tap to edit</span><input id="fstart" type="datetime-local" aria-label="Started: ${esc(fmtWhen(run.start))}" value="${toLocalInput(run.start)}" max="${toLocalInput(new Date().toISOString())}" data-change="fastStart"></label>
      <button class="cell" data-act="goalSheet"><span class="cl">Goal ends</span><span class="cv tnum">${esc(fmtWhen(new Date(new Date(run.start).getTime() + run.goalHours * 3.6e6).toISOString()))}</span><span class="cs">Goal ${+run.goalHours}h &middot; tap to change</span></button></div>
      <div class="fast-meta-bar" style="justify-content:center">
        <div class="water-pill" role="group" aria-label="Hydration check-in">
          <span class="small muted">Water</span>
          <button class="wbtn" data-act="fastWater" data-d="-1" aria-label="Remove water glass"${water <= 0 ? ' disabled' : ''}>&minus;</button>
          <b class="tnum" data-water-count>${water}</b>
          <button class="wbtn" data-act="fastWater" data-d="1" aria-label="Add water glass">+</button>
        </div>
      </div>`;
  }
  left += `<div class="stagebox"><div class="sl" data-stage-label>${run ? esc(st.label) : 'Not fasting'}</div><div class="sd" data-stage-detail>${run ? esc(st.detail) : 'Start a fast when you finish eating.'}</div>
    ${run && nxt ? `<div class="stage-next tnum" data-stage-next>Next: <b>${esc(nxt.stage.label)}</b> in ${fmtH(nxt.remainH)}</div>` : ''}</div>
    ${run ? '' : `<div class="chips">${chips}</div><div class="backdate"><span class="small muted">Start</span><div class="bd-chips">${backChips}</div></div>`}
    <div class="actions" style="justify-content:center"><button class="btn" data-act="${run ? 'endFast' : 'startFast'}">${run ? 'End fast' : `Start fast${fastBackdate !== 'now' ? ` (${fastBackdate === '8pm' ? '8pm' : fastBackdate + ' ago'})` : ''}`}</button></div></div></div>`;
  const last = stats.history[stats.history.length - 1];
  const fsum = last ? `Last fast ${fmtH(last.hours)}. ${Math.min(7, stats.total)}-fast average ${fmtH(stats.avg7Hours)}.` : 'No completed fasts yet.';
  const right = `<div class="section"><details class="clean-det"><summary><span>Metabolic stages</span><span class="small muted">${run ? esc(st.label) : '5 stages'}</span></summary><div class="det-body">${fastTimelineHtml(hrs, !!run)}<p class="small muted" style="margin:8px 2px 0">Estimates based on time only &mdash; bodies vary.</p></div></details></div>
    <div class="section"><h2 class="title">History</h2>
    <div class="stats"><div class="stat"><b class="tnum">${stats.history.length ? fmtH(stats.avg7Hours) : '-'}</b><span>7-fast avg</span></div><div class="stat"><b class="tnum">${stats.total ? fmtH(stats.longestHours) : '-'}</b><span>Longest</span></div><div class="stat"><b class="tnum">${fs.current}</b><span>Day streak</span></div></div>
    <p class="chartsum" style="margin-top:12px">${fsum}</p>
    <div class="chart">${fastChart(stats.history)}</div>
    <div class="hist card-list" style="margin-top:12px">${stats.history.slice().reverse().map((h) => `<button data-act="editFast" data-id="${esc(h.id)}"><span>${esc(dmy(new Date(h.start)))}${h.mood ? ` <span class="mood-tag">${MOOD_TAG[h.mood] || ''}</span>` : ''}</span><span class="h tnum">${fmtH(h.hours)}</span></button>`).join('') || '<div class="empty">No completed fasts yet.</div>'}</div></div>`;
  return `<div class="bento-2"><div class="bento-main">${left}</div><div class="bento-side">${right}</div></div>`;
}
function subText(hrs, goal) { return hrs >= goal ? `Goal reached &middot; +${fmtH(hrs - goal)}` : `${fmtH(goal - hrs)} to go &middot; goal ${goal}h`; }
function fastChart(h) {
  if (!h.length) return '<div class="empty" style="padding:20px;text-align:center">Your fasts will chart here.</div>';
  const W = 340, H = 150, pl = 26, pb = 18, pt = 8, n = 14;
  const max = Math.max(...h.map((x) => Math.max(x.hours, x.goalHours || 0)), 12) * 1.1;
  const bw = (W - pl) / n, y = (v) => pt + (H - pt - pb) * (1 - v / max);
  let g = [0, Math.round(max / 2 / 4) * 4, Math.floor(max / 4) * 4].filter((v, i, a) => a.indexOf(v) === i).map((v) => `<line x1="${pl}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${pl - 4}" y="${y(v) + 3}" text-anchor="end">${v}</text>`).join('');
  const off = n - h.length;
  const bars = h.map((x, i) => {
    const bx = pl + (i + off) * bw + 3, w = bw - 6, bh = Math.max(2, (H - pt - pb) * x.hours / max), by = H - pb - bh, r = Math.min(4, bh / 2, w / 2);
    const barPath = `M${bx},${H - pb} V${by + r} Q${bx},${by} ${bx + r},${by} H${bx + w - r} Q${bx + w},${by} ${bx + w},${by + r} V${H - pb} Z`;
    return `<path d="${barPath}" fill="var(--purple)" opacity=".92"/><line x1="${bx}" x2="${bx + w}" y1="${y(x.goalHours)}" y2="${y(x.goalHours)}" stroke="var(--text)" stroke-width="1.5" stroke-dasharray="2 2" opacity=".55"/><text x="${bx + w / 2}" y="${H - 5}" text-anchor="middle">${new Date(x.start).getDate()}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Hours fasted for your last ${h.length} fast${h.length === 1 ? '' : 's'}, oldest first: ${h.map((x) => fmtH(x.hours)).join(', ')}. Dashed line is each goal.">${g}${bars}</svg><div class="legend"><span><i style="background:var(--purple)"></i>Hours fasted</span><span><i class="lg dash" style="border-top-color:var(--text);opacity:.55"></i>Goal</span></div>`;
}
function updateFastLive() {
  if (document.visibilityState === 'hidden') return;
  const run = runningFast(state); if (!run) return;
  const now = new Date(), el = now - new Date(run.start), hrs = el / 3.6e6, goal = run.goalHours;
  document.querySelectorAll('[data-fast-elapsed]').forEach((n) => { n.textContent = fmtClock(el); });
  document.querySelectorAll('[data-pill-elapsed]').forEach((n) => { n.textContent = pillText(el); });
  const pill = $('#fastpill'); if (pill && !pill.hidden) pill.setAttribute('aria-label', `Fasting ${pillText(el)} of ${+goal} hours. Open Fast tab.`);
  if (tab === 'today') {
    const fr = $('[data-fring]');
    if (fr) { const c = parseFloat(fr.getAttribute('stroke-dasharray')); fr.setAttribute('stroke-dashoffset', (c * (1 - Math.min(1, hrs / state.settings.fastMinHours))).toFixed(2)); }
  }
  const ringEl = $('[data-ring]'), sub = $('[data-fast-sub]');
  if (tab === 'fast' && ringEl) {
    const c = parseFloat(ringEl.getAttribute('stroke-dasharray'));
    ringEl.setAttribute('stroke-dashoffset', (c * (1 - Math.min(1, hrs / fastScale(goal)))).toFixed(2));
    ringEl.setAttribute('stroke', hrs >= goal ? 'var(--green)' : 'var(--purple)');
    if (sub) sub.innerHTML = subText(hrs, goal);
    const st = fastStage(hrs), nxt = nextFastStage(hrs);
    const sl = $('[data-stage-label]'), sd = $('[data-stage-detail]'), sn = $('[data-stage-next]');
    if (sl) sl.textContent = st.label;
    if (sd) sd.textContent = st.detail;
    if (sn) sn.innerHTML = nxt ? `Next: <b>${esc(nxt.stage.label)}</b> in ${fmtH(nxt.remainH)}` : 'Deep fast active';
    document.querySelectorAll('[data-stage-h]').forEach((n) => n.classList.toggle('on', hrs >= +n.dataset.stageH));
    document.querySelectorAll('.ft-step[data-tl-h]').forEach((el, idx) => {
      const h0 = Number(el.dataset.tlH), nextH = FAST_STAGES[idx + 1] ? FAST_STAGES[idx + 1].fromH : Infinity;
      const reached = hrs >= h0, cur = reached && hrs < nextH;
      el.classList.toggle('on', reached); el.classList.toggle('cur', cur);
      const dot = el.querySelector('.ft-dot'); if (dot) dot.textContent = reached ? '\u2713' : `${h0}h`;
    });
    const frw = $('[data-fast-reward]');
    if (frw) {
      const minH = state.settings.fastMinHours || 12, gNow = state.game ? ensureGame(state) : null, owl = gNow ? 1 + (petFx(gNow).focus || 0) : 1;
      const nowF = Math.round(focusForFast(hrs, minH) * owl), goalF = Math.round(focusForFast(goal, minH) * owl);
      frw.textContent = `${nowF > 0 ? `+${nowF} Focus earned` : `+${goalF} Focus at ${goal}h`} · +${Math.floor(hrs)}h egg warmth`;
    }
  }
}

/* ---------- Progress ---------- */
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const daysIn = (dates, n, today) => { const set = new Set(dates); let c = 0; for (let i = 0; i < n; i++) if (set.has(addDays(today, -i))) c++; return c; };
function heatSvg(dates, color, name) {
  const today = todayStr();
  const st = computeStreak(dates, today, name === 'Training' ? restFn(state.settings) : null);   // planned rest days are for training only
  const weeks = heatmap(dates, st.frozenDates, today, 17, st.restDates);
  const c = 15, gp = 3, left = 14, top = 14;
  const W = left + weeks.length * (c + gp), H = top + 7 * (c + gp);
  let count = 0;
  let out = ['M', '', 'W', '', 'F', '', ''].map((t, i) => t ? `<text x="0" y="${top + i * (c + gp) + 11}">${t}</text>` : '').join('');
  let lastM = -1;
  weeks.forEach((w, x) => {
    const d0 = parseDate(w[0].date);
    if (d0.getMonth() !== lastM) { lastM = d0.getMonth(); out += `<text x="${left + x * (c + gp)}" y="9">${MON[lastM]}</text>`; }
    w.forEach((cell, y) => { if (cell.future) return;
      if (cell.on) count++;
      const fill = cell.on ? color : cell.frozen ? 'var(--frozen)' : cell.rest ? 'var(--restday)' : 'var(--cell)';
      out += `<rect x="${left + x * (c + gp)}" y="${top + y * (c + gp)}" width="${c}" height="${c}" rx="4" fill="${fill}"><title>${cell.date}</title></rect>`; });
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${name} calendar for the last ${weeks.length} weeks: ${plural(count, 'day')} ${name === 'Training' ? 'trained' : 'fasted'}. Streak freeze days are light blue.${name === 'Training' ? ' Planned rest days are sand.' : ''}">${out}</svg>`;
}
// Small line chart per move: ladder position by week. Line breaks at weeks with no sets.
function trendCard(t) {
  const last = [...t.points].reverse().find((p) => p.score != null);
  const head = last ? `Level ${last.idx + 1} of ${t.levelsTotal} &middot; ${Math.round(last.frac * 100)}%` : 'No sets in 8 weeks';
  const lab = `${t.name} ladder position by week over the last ${t.points.length} weeks, oldest first: ${t.points.map((p) => p.score == null ? 'no sets' : `level ${p.idx + 1} at ${Math.round(p.frac * 100)}%`).join(', ')}.`;
  // Y axis fits the data (at least 2 levels tall) so small gains still show.
  const sc = t.points.filter((p) => p.score != null).map((p) => p.score), lo = sc.length ? Math.floor(Math.min(...sc)) : 1, hi = Math.max(lo + 2, Math.ceil(Math.max(...sc, lo)));
  const W = 160, H = 56, px = 6, py = 6, n = t.points.length;
  const x = (i) => px + (n > 1 ? i * (W - 2 * px) / (n - 1) : (W - 2 * px) / 2), y = (v) => H - py - (H - 2 * py) * (v - lo) / (hi - lo);
  let d = '', pen = false, dots = '', firstX = null, lastX = null;
  t.points.forEach((p, i) => {
    if (p.score == null) { pen = false; return; }
    const px_ = x(i).toFixed(1), py_ = y(p.score).toFixed(1);
    if (firstX == null) firstX = px_;
    lastX = px_;
    d += `${pen ? 'L' : 'M'}${px_} ${py_}`; pen = true;
    dots += `<circle cx="${px_}" cy="${py_}" r="${p === last ? 4 : 2}" fill="var(--orange)"${p === last ? ' stroke="var(--card)" stroke-width="1.5"' : ''}/>`;
  });
  const area = d && firstX != null ? `<path d="${d} L${lastX} ${H - py} L${firstX} ${H - py} Z" fill="var(--orange)" opacity=".11"/>` : '';
  const svg = last ? `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(lab)}"><line x1="${px}" x2="${W - px}" y1="${H - py}" y2="${H - py}" stroke="var(--line)" stroke-width="1"/>${area}<path d="${d}" fill="none" stroke="var(--orange)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>${dots}</svg>` : '<div class="muted">No sets in 8 weeks</div>';
  return `<div class="tcard tappable" role="button" tabindex="0" data-act="trend" data-move="${esc(t.moveId)}" aria-label="${esc(`${t.name} trend: ${last ? head.replace(/&middot;/g, ',') : 'no sets in 8 weeks'}. Opens the detail chart`)}"><div class="tcard-hd"><div class="nm">${esc(t.name)}</div><span class="chev" aria-hidden="true">&rsaquo;</span></div><div class="tv tnum">${last ? head : '&nbsp;'}</div>${svg}</div>`;
}
// Detail chart for one move: mean per session at the current level (dots), least-squares trend, dashed level-up mark. Earlier levels are faded, with a marker at each level-up.
const dayMs = (d) => parseDate(d).getTime();
function trendChart(t, name) {
  const pts = t.points; if (!pts.length) return '';
  const W = 340, H = 190, l = 30, r = 12, tp = 14, b = 28, u = t.unit === 'sec' ? 's' : '';
  const vals = [...pts.map((p) => p.mean), ...(t.fit || []), t.max];
  const lo = Math.max(0, Math.floor(Math.min(...vals) - 1)), hi = Math.ceil(Math.max(...vals) + 1);
  const t0 = dayMs(pts[0].date), t1 = dayMs(pts[pts.length - 1].date);
  const x = (d) => l + (t1 > t0 ? (dayMs(d) - t0) / (t1 - t0) : 0.5) * (W - l - r), y = (v) => H - b - (H - b - tp) * (v - lo) / (hi - lo);
  const ticks = [lo, Math.round((lo + hi) / 2), hi].filter((v, i, a) => a.indexOf(v) === i);
  let o = ticks.map((v) => `<line x1="${l}" x2="${W - r}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="var(--line)"/><text x="${l - 5}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end">${v}</text>`).join('');
  o += t.markers.map((i) => `<line x1="${(x(pts[i].date) - 0.5).toFixed(1)}" x2="${(x(pts[i].date) - 0.5).toFixed(1)}" y1="${tp}" y2="${H - b}" stroke="var(--muted)" stroke-width="1" opacity=".6"/><text x="${(x(pts[i].date) + 3).toFixed(1)}" y="${H - b - 4}">Level ${pts[i].level + 1}</text>`).join('');
  o += `<line x1="${l}" x2="${W - r}" y1="${y(t.max).toFixed(1)}" y2="${y(t.max).toFixed(1)}" stroke="var(--green)" stroke-width="1.5" stroke-dasharray="5 4"/><text x="${W - r}" y="${Math.max(tp + 8, y(t.max) - 4).toFixed(1)}" text-anchor="end" style="fill:var(--green-text)">Level up at ${t.max}${u}</text>`;
  if (t.fit) o += `<path d="${t.cur.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(t.fit[i]).toFixed(1)}`).join('')}" fill="none" stroke="var(--orange)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  o += pts.map((p, i) => `<circle cx="${x(p.date).toFixed(1)}" cy="${y(p.mean).toFixed(1)}" r="${i === pts.length - 1 ? 4 : 3}" fill="var(--orange)"${p.level === t.level ? '' : ' opacity=".3"'}/>`).join('');
  const dl = (d) => dmy(parseDate(d));
  o += `<text x="${l}" y="${H - 8}">${dl(pts[0].date)}</text>${t1 > t0 ? `<text x="${W - r}" y="${H - 8}" text-anchor="end">${dl(pts[pts.length - 1].date)}</text>` : ''}`;
  const cur = t.cur.map((p) => `${+p.mean.toFixed(1)}`).join(', ');
  const lab = `${name} average ${t.unit === 'sec' ? 'seconds' : 'reps'} per session at this level, oldest first: ${cur || 'none yet'}. Level-up mark ${t.max}.${t.fit ? ` Trend ${t.slope >= 0.05 ? 'up' : 'flat'}.` : ''}${t.markers.length ? ` Earlier levels are shown faded, with ${t.markers.length} level-up${t.markers.length > 1 ? 's' : ''}.` : ''}`;
  return `<div class="chart tchart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(lab)}">${o}</svg>
    <div class="legend"><span><i class="lg" style="background:var(--orange)"></i>Session average</span><span><i class="lg ln" style="background:var(--orange)"></i>Trend</span><span><i class="lg dash"></i>Level-up mark</span></div></div>`;
}
function trendSheet(id) {
  const t = moveSeries(state, id), name = moveName(id), word = t.unit === 'sec' ? 'sec' : 'reps';
  let msg;
  if (!t.enough) msg = `<p class="tmsg">Not enough data yet: ${t.cur.length} of ${t.need} sessions.</p>`;
  else if (t.flat) msg = `<p class="tmsg">Flat lately. Rest, sleep and full sessions help.</p>`;
  else msg = `<p class="tmsg"><b class="tnum">+${t.slope.toFixed(1)} ${word} a session</b></p>${t.top ? '<p class="tsub">You are on the top level. Aim for the max.</p>' : `<p class="tmsg">${t.est.over ? `${t.est.sessions}+ sessions to level up` : `About ${t.est.sessions} session${t.est.sessions === 1 ? '' : 's'} to level up`}</p><p class="tsub">A rough guide from your recent sessions, not a promise.</p>`}`;
  return { title: name, body: `<div class="ln muted" style="margin-bottom:10px">${esc(t.levelName)}${t.capped ? ` &middot; <span class="fit">Max ${t.max} (fits ${workSecOf()} s work)</span>` : ''}</div>${trendChart(t, name) || '<p class="muted">No sessions logged for this move yet.</p>'}${msg}` };
}
function evLabel(e) {
  const n = moveName(e.moveId), lv = levelName(e);
  switch (e.type) {
    case 'levelUp': return ['up', '&#9650;', `Level up: ${esc(lv)}`];
    case 'levelDown': return ['dn', '&#9660;', `Eased back to ${esc(lv)}`];
    case 'targetUp': return ['tg', '+', `${esc(n)} target now ${esc(e.value)}`];
    case 'pb': return ['pb', '&#9733;', `New best: ${esc(e.value)} ${esc(n.toLowerCase())}`];
    default: return ['tg', '&bull;', esc(e.type)];
  }
}
// Level card attributes. Cards for levels with no 3D guide yet are plain (not tappable).
const lvlAttrs = (m) => isGuidePending(m.moveId, m.level) ? '"' : ` tappable" role="button" tabindex="0" data-act="form" data-move="${esc(m.moveId)}" data-level="${m.level}" aria-label="Form guide: ${esc(m.name)}, ${esc(m.levelName)}"`;
// Rep totals card. Choice and open rows live in module variables so a re-render keeps them.
let repRange = 'week';            // 'week' | 'month' | 'all'
const repOpen = new Set();
const REP_RANGES = [['week', 'Week'], ['month', '30 days'], ['all', 'All time']];
const fmtN = (n) => n.toLocaleString('en-AU');
// Reps as a plain number. Seconds as "45 s", "2:05" or "12 min".
const fmtAmt = (n, unit) => unit !== 'sec' ? fmtN(n) : n < 60 ? `${n} s` : n < 600 ? `${Math.floor(n / 60)}:${pad(n % 60)}` : `${fmtN(Math.round(n / 60))} min`;
const noun = (id) => MOVE_NOUNS[id] || moveName(id);
function repCard(today) {
  const rt = repTotals(state, today), key = repRange === 'all' ? 'allTime' : repRange;
  const periodWord = repRange === 'week' ? 'this week' : repRange === 'month' ? 'in 30 days' : 'all time';
  const reps = rt.filter((m) => m.unit !== 'sec').reduce((a, m) => a + m[key], 0);
  const sec = rt.filter((m) => m.unit === 'sec').reduce((a, m) => a + m[key], 0);
  const head = !reps && !sec ? `No reps ${periodWord}` : `${fmtN(reps)} reps ${periodWord}${sec ? ` + ${fmtAmt(sec, 'sec')} core` : ''}`;
  const seg = REP_RANGES.map(([id, l]) => `<button role="radio" aria-checked="${repRange === id}" class="${repRange === id ? 'on' : ''}" data-act="repRange" data-range="${id}">${l}</button>`).join('');
  const rows = rt.map((m) => {
    const open = repOpen.has(m.moveId), pid = `rt-${m.moveId}`;
    const lv = m.levels.length ? m.levels.map((l) => `<div class="rt-lv"><span>${esc(l.name)}</span><span class="tnum">${fmtAmt(l.allTime, m.unit)}</span></div>`).join('') : '<div class="rt-lv muted">Nothing logged yet.</div>';
    return `<div class="rt-item"><button class="rt-row" aria-expanded="${open}" aria-controls="${pid}" data-act="repRow" data-move="${esc(m.moveId)}"><span class="rt-nm">${esc(noun(m.moveId))}</span><span class="rt-num tnum">${fmtAmt(m[key], m.unit)}</span><span class="rt-chev" aria-hidden="true">&rsaquo;</span></button>
      <div class="rt-lvs" id="${pid}" role="group" aria-label="${esc(noun(m.moveId))} by level, all time"${open ? '' : ' hidden'}><div class="rt-lv muted" style="font-size:0.7rem">All-time by level</div>${lv}</div></div>`;
  }).join('');
  return `<div class="section"><h2 class="title">Rep totals</h2><div class="reps"><p class="rt-head tnum">${head}</p>
    <div class="seg" role="radiogroup" aria-label="Rep totals period">${seg}</div>${rows}<p class="rt-note">Both sides counted. Core shows time held.</p></div></div>`;
}
// Segmented ladder: done steps full, current step part filled, the rest empty.
const ladder = (m) => Array.from({ length: m.levelsTotal }, (_, i) => `<span><i style="width:${i < m.idx ? 100 : i === m.idx ? Math.round(m.frac * 100) : 0}%"></i></span>`).join('');
function recentSessionsCard() {
  const list = (state.sessions || []).slice(-10).reverse();
  const rows = list.length ? list.map((s) => {
    const sets = (s.sets || []).length;
    const reps = (s.sets || []).filter((x) => (getMove(x.moveId) || {}).unit !== 'sec').reduce((a, x) => a + (Number(x.reps) || 0), 0);
    return `<button class="sess-row" data-act="viewSess" data-id="${esc(s.id)}"><div class="sess-main"><div class="sess-t">${esc(dayShort[s.dayId] || s.dayId || 'Session')}${s.minimum ? ' &middot; Minimum' : ''}</div><div class="sess-s">${esc(dmy(parseDate(s.date)))} &middot; ${sets} sets</div></div><span class="sess-r">${reps ? `${reps} reps` : `${s.minutes || sets} min`} &rsaquo;</span></button>`;
  }).join('') : '<div class="empty">Completed sessions will appear here.</div>';
  return `<div class="section"><h2 class="title">Recent sessions</h2><div class="card-list">${rows}</div></div>`;
}
let fitSub = 'ladders'; // 'ladders' | 'volume' | 'history'
function viewFitness() {
  const mp = moveProgress(state), today = todayStr(), wk = weeklySetCounts(state, today);
  const metCount = Object.values(wk).filter((w) => w.met).length;
  const subBar = `<div class="section"><div class="fit-subtabs" role="tablist" aria-label="Fitness views">${[['ladders', 'Ladders'], ['volume', 'Volume'], ['history', 'History']].map(([k, l]) => `<button role="tab" aria-selected="${fitSub === k}" class="${fitSub === k ? 'on' : ''}" data-act="fitSub" data-sub="${k}">${l}</button>`).join('')}</div></div>`;
  if (fitSub === 'volume') {
    const volSummary = `<div class="section"><div class="note" style="margin-top:0"><p class="tnum" style="margin:0"><b>${metCount} of ${mp.length}</b> moves hit 4+ working sets in the last 7 days.</p></div></div>`;
    return `${subBar}<div class="bento-2"><div class="bento-main">${volSummary}${repCard(today)}</div><div class="bento-side"><div class="section"><h2 class="title">Trends</h2><div class="trends">${moveTrend(state, today, 8).map(trendCard).join('')}</div></div></div></div>`;
  }
  if (fitSub === 'history') {
    return `${subBar}${recentSessionsCard()}`;
  }
  const ladders = `<div class="section"><div class="card-list">
    ${mp.map((m) => { const hasGuide = !isGuidePending(m.moveId, m.level), mastered = m.idx === m.levelsTotal - 1 && m.frac === 1; return `<div class="lvl${lvlAttrs(m)}><div class="top"><span class="nm">${esc(m.name)}</span><span class="tg tnum">${mastered ? '<span class="mastered">Mastered</span> ' : ''}${m.target}/${m.range[1]}${m.unit === 'sec' ? 's' : ''}${hasGuide ? ' <span class="chev" aria-hidden="true">&rsaquo;</span>' : ''}</span></div>
    <div class="ln">Lv ${m.level + 1} &middot; ${esc(m.levelName)}</div>${m.capped ? `<div class="fit">Max ${m.range[1]} (fits ${workSecOf()} s work)</div>` : ''}<div class="ladder${mastered ? ' done' : ''}" aria-hidden="true">${ladder(m)}</div></div>`; }).join('')}</div></div>`;
  return `${subBar}${ladders}`;
}
/* ---------- monthly recap ---------- */
// The card is drawn on demand (Progress tab only) and cached by month and a signature of its data, so a re-render never redraws it.
let recapYm = null;
const recapCache = new Map();
function recapFor(ym) {
  const r = monthRecap(state, ym, new Date()), g = state.game, sig = JSON.stringify([r, g && g.floor, g && g.gear]);
  let e = recapCache.get(ym);
  if (!e || e.sig !== sig) {
    const cv = document.createElement('canvas'); drawRecap(cv, r, state);
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', summaryText(r)); cv.style.cssText = 'width:100%;height:auto;display:block';
    e = { sig, cv, r }; recapCache.set(ym, e);
  }
  return e;
}
const recapSel = (months) => (months.includes(recapYm) ? recapYm : months[0]);
function recapSection() {
  const months = recapMonths(state, new Date()), ym = recapSel(months);
  return `<div class="section" id="recap"><details class="clean-det"><summary><span>Monthly recap</span><span class="small muted">${esc(monthLabel(ym))}</span></summary><div class="det-body"><div class="recap" style="box-shadow:none;padding:8px 0 0"><div class="rc-top"><label for="rcm" class="muted">Month</label>
    <select id="rcm" data-change="recapMonth">${months.map((m) => `<option value="${m}" ${m === ym ? 'selected' : ''}>${esc(monthLabel(m))}</option>`).join('')}</select></div>
    <div class="rc-prev" id="recap-prev"></div>
    <div class="rc-btns"><button class="btn" data-act="recapShare" data-ym="${ym}" aria-label="${esc(`Share ${monthLabel(ym)} recap as an image`)}">Share</button><button class="btn sec" data-act="recapSave" data-ym="${ym}" aria-label="${esc(`Save ${monthLabel(ym)} recap as an image`)}">Save image</button></div></div></div></details></div>`;
}
function mountRecap() {
  const host = $('#recap-prev'); if (!host) return;
  try { host.replaceChildren(recapFor(recapSel(recapMonths(state, new Date()))).cv); } catch (e) { host.innerHTML = '<div class="empty">Could not draw the recap.</div>'; }
}
function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const recapBlob = (ym) => new Promise((res) => recapFor(ym).cv.toBlob(res, 'image/png'));
async function recapOut(ym, share) {
  let blob; try { blob = await recapBlob(ym); } catch (e) { blob = null; }
  if (!blob) { toast('Could not make the image.'); return; }
  const name = `streaks-recap-${ym}.png`;
  try {
    const file = new File([blob], name, { type: 'image/png' });
    if (share && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: `streaks ${monthLabel(ym)} recap` }); return; }
    saveBlob(blob, name); if (!share) toast('Image saved.');
  } catch (e) { if (!(e && e.name === 'AbortError')) toast('Could not share. Try Save image.'); }
}
function milestonesSection() {
  const list = computeMilestones(state, new Date());
  const doneN = list.filter((m) => m.done).length;
  return `<div class="section"><details class="clean-det"><summary><span>Milestones</span><span class="small muted tnum">${doneN}/${list.length} unlocked</span></summary><div class="det-body">
    <div class="ms-grid">${list.map((m) => `<div class="ms-card${m.done ? ' done' : ''}">
      <div class="ms-top"><span class="ms-nm">${esc(m.name)}</span><span class="ms-val tnum">${m.done ? 'Done' : `${fmtN(m.current)}/${fmtN(m.target)}${m.unit}`}</span></div>
      <div class="ms-desc">${esc(m.desc)}</div>
      <div class="tw-prog" role="progressbar" aria-label="${esc(m.name)}" aria-valuemin="0" aria-valuemax="${m.target}" aria-valuenow="${m.current}"><i style="width:${Math.round(m.pct * 100)}%"></i></div>
    </div>`).join('')}</div></div></details></div>`;
}
function viewProgress() {
  const today = todayStr();
  const tdates = trainingDates(state), fdates = fastingDates(state);
  const ev = recentEvents(state, 10);
  const trSt = computeStreak(tdates, today, restFn(state.settings)), fsSt = computeStreak(fdates, today);
  const trN = daysIn(tdates, 7, today), fsN = daysIn(fdates, 7, today);
  const consistency = `<div class="section"><h2 class="title">Consistency</h2>
    <div class="heat"><div class="hh"><span>Training</span><span class="muted tnum">Best ${trSt.longest}</span></div><p class="chartsum">${trN} of the last 7 days.</p>${heatSvg(tdates, 'var(--green)', 'Training')}
    <div class="legend"><span><i style="background:var(--green)"></i>Trained</span><span><i style="background:var(--restday)"></i>Planned rest day</span><span><i style="background:var(--frozen)"></i>Streak freeze used</span></div></div>
    <div class="heat"><div class="hh"><span>Fasting</span><span class="muted tnum">Best ${fsSt.longest}</span></div><p class="chartsum">${fsN} of the last 7 days.</p>${heatSvg(fdates, 'var(--purple)', 'Fasting')}
    <div class="legend"><span><i style="background:var(--purple)"></i>Fasted</span><span><i style="background:var(--frozen)"></i>Streak freeze used</span></div></div></div>`;
  const highlights = `<div class="section"><h2 class="title">Highlights</h2><div class="feed card-list">${ev.map((e) => { const [c, ic, t] = evLabel(e); return `<div class="ev"><div class="bd ${c}">${ic}</div><div><div>${t}</div><div class="when">${esc(dmy(new Date(e.at)))}</div></div></div>`; }).join('') || '<div class="empty">Your level-ups and personal bests will show here.</div>'}</div></div>`;
  return `<div class="bento-2"><div class="bento-main">${consistency}${highlights}</div><div class="bento-side">${milestonesSection()}${recapSection()}</div></div>`;
}

/* ---------- sheets ---------- */
function toggle(on, id, label) { return `<input type="checkbox" switch class="ios-switch" data-change="${id}" aria-label="${esc(label)}"${on ? ' checked' : ''}>`; }
function sheetHtml() {
  if (!sheet) return '';
  const s = state.settings;
  let title = '', body = '';
  if (sheet.type === 'settings') {
    title = 'Settings';
    const hoursOpts = (cur, list) => list.map((h) => `<option value="${h}" ${h === cur ? 'selected' : ''}>${h} hours</option>`).join('');
    body = `<div class="set-grp">Training</div>
      <div class="field"><label>Session length</label><span class="muted">${s.sessionMinutes} min</span></div>
      <div class="field"><label for="swork">Work time each minute</label><select id="swork" data-change="workSec">${WORK_SEC_CHOICES.map((w) => `<option value="${w}" ${w === workSecOf() ? 'selected' : ''}>${w} s work &middot; ${60 - w} s rest</option>`).join('')}</select></div>
      <div class="field restf"><label id="rdl">Rest days</label><p class="small muted">Pick up to ${MAX_REST_DAYS}. On a rest day your training streak is safe. Training on one still counts.</p>
        <div class="restchips" role="group" aria-labelledby="rdl">${DOW.map((d, i) => { const on = (s.restDays || []).includes(i), full = !on && (s.restDays || []).length >= MAX_REST_DAYS; return `<button class="chip ${on ? 'on' : ''}" aria-pressed="${on}" data-act="restDay" data-d="${i}" ${full ? 'disabled' : ''}>${d}</button>`; }).join('')}</div></div>
      <div class="field"><label>Sound</label>${toggle(s.soundOn, 'toggleSound', 'Sound')}</div>
      <div class="field"><label>Voice cues</label>${toggle(s.voiceOn !== false, 'toggleVoice', 'Voice cues')}</div>
      <div class="field"><label>I have a pull-up bar</label>${toggle(s.pullupBar, 'toggleBar', 'I have a pull-up bar')}</div>
      <div class="set-grp">Fasting</div>
      <div class="field"><label for="sfmin">Fast counts after</label><select id="sfmin" data-change="fastMin">${hoursOpts(s.fastMinHours, [8, 10, 12, 13, 14, 16])}</select></div>
      <div class="field"><label for="sfgoal">Default fast goal</label><select id="sfgoal" data-change="fastGoal">${hoursOpts(s.fastGoalHours, [...new Set([12, 13, 14, 16, 18, 20, 24, s.fastGoalHours])].sort((a, b) => a - b))}</select></div>
      <div class="set-grp">Data &amp; Backup</div>
      <div class="field"><label>Last backup</label><span class="muted">${s.lastBackupAt ? esc(dmy(new Date(s.lastBackupAt))) : 'Never'}</span></div>
      <div class="field"><label>Storage</label><span class="muted">${esc(persistState)}</span></div>
      <div style="display:flex;flex-direction:column;gap:10px;margin-top:12px">
        <button class="btn sec block" data-act="export">Export backup</button>
        <button class="btn sec block" data-act="import">Import backup</button>
        <input type="file" id="importFile" accept="application/json,.json" hidden></div>
      ${snaps.length ? `<div class="set-grp">Restore from snapshot</div>${snaps.map((x) => `<button class="field" style="width:100%;text-align:left" data-act="restoreSnap" data-key="${esc(x.key)}"><label>${esc(x.date)}${x.label === 'daily' ? '' : ` &middot; ${esc(x.label)}`}</label><span class="muted">${esc(fmtSize(x.size || 0))}</span></button>`).join('')}` : ''}
      <div class="set-grp">Preview &amp; Reset</div>
      <div style="display:flex;flex-direction:column;gap:10px;margin-top:8px">
        <button class="btn sec block" data-act="loadDemo">Load 28-day demo data</button>
        <button class="btn sec block red-text" data-act="reset">Reset all data</button></div>
      <p class="small muted" style="text-align:center;margin-top:14px">All data stays on this phone.</p>`;
  } else if (sheet.type === 'gear') {
    const r = gearSheet(ensureGame(state), sheet.slot, sheet.msg, sheet.id ?? null, sheet.hl || ''); sheet.hl = ''; title = r.title; body = r.body;
  } else if (sheet.type === 'pet') {
    const r = petSheet(ensureGame(state), sheet); title = r.title; body = r.body;
  } else if (sheet.type === 'inv') {
    const r = invSheet(ensureGame(state), sheet); title = r.title; body = r.body;
  } else if (sheet.type === 'trend') {
    const r = trendSheet(sheet.id); title = r.title; body = r.body;
  } else if (sheet.type === 'quick') {
    title = 'Quick log';
    const run = runningFast(state);
    body = `<div class="menu"><button data-act="startSession">${I.today} Start today's session</button><button data-act="startMin">${I.bolt} Minimum day (3 min)</button>
      <button data-act="${run ? 'endFast' : 'startFastNow'}">${I.fast} ${run ? 'End fast' : 'Start fast'}</button></div>`;
  } else if (sheet.type === 'goal') {
    title = 'Fast goal';
    body = `<div class="field"><label for="gh">Goal (hours)</label><input id="gh" type="number" inputmode="decimal" min="1" max="72" step="0.5" value="${+curGoal()}"></div>
      <button class="btn block" data-act="saveGoal" style="margin-top:14px">Save</button>`;
  } else if (sheet.type === 'endFast') {
    const run = runningFast(state); if (!run) return '';
    const hrs = Math.max(0, (Date.now() - new Date(run.start)) / 3.6e6);
    title = 'End fast';
    body = `<p class="small muted" style="margin:0 0 10px">Elapsed: <b class="tnum">${fmtH(hrs)}</b>${hrs < 1 ? ' &middot; Short fasts can be discarded so they do not affect your average.' : ''}</p>
      <div class="field"><label for="endfe">Ended</label><input id="endfe" type="datetime-local" value="${toLocalInput(new Date().toISOString())}" max="${toLocalInput(new Date().toISOString())}"></div>
      <div class="field" style="display:block"><label>How did it feel?</label><div class="moods" style="margin-top:8px">${['&#128542;', '&#128528;', '&#128578;', '&#128513;', '&#129321;'].map((e, i) => `<button data-act="mood" data-m="${i + 1}" class="${sheet.mood === i + 1 ? 'on' : ''}">${e}</button>`).join('')}</div></div>
      <div class="field" style="display:block"><label for="endfn">Note</label><textarea id="endfn" class="note-in" placeholder="Optional note..."></textarea></div>
      <div style="display:flex;flex-direction:column;gap:10px;margin-top:14px">
        <button class="btn block" data-act="saveEndFast">Save fast</button>
        <button class="btn sec block red-text" data-act="discardFast">Discard fast</button></div>`;
  } else if (sheet.type === 'sessDetail') {
    const ss = (state.sessions || []).find((x) => x.id === sheet.id); if (!ss) return '';
    title = `${dayShort[ss.dayId] || ss.dayId || 'Session'} · ${dmy(parseDate(ss.date))}`;
    const rows = (ss.sets || []).map((x) => ({ name: moveName(x.moveId), lvl: levelName(x), side: x.side || null, reps: x.reps, est: !!x.est, unit: (getMove(x.moveId) || {}).unit }));
    body = `<p class="small muted" style="margin:0 0 10px">${ss.minimum ? 'Minimum day' : `EMOM ${ss.minutes || rows.length}`} &middot; ${rows.length} sets</p>
      <div class="sumsets">${sumGroups(rows).map((g) => `<div class="sgrow"><div class="sgname">${esc(g.name)}<div class="small muted">${esc(g.lvl)}${g.side ? ' &middot; ' + sideWord(g.side) : ''}</div></div><div class="sgreps tnum">${g.sets.map((r) => `<span class="${r.est ? 'est' : ''}">${r.reps}${r.unit === 'sec' ? 's' : ''}</span>`).join('<span class="sep" aria-hidden="true"> &middot; </span>')}</div></div>`).join('')}</div>
      <div style="margin-top:18px"><button class="btn sec block red-text" data-act="delSess" data-id="${esc(ss.id)}">Delete session</button></div>`;
  } else if (sheet.type === 'editFast') {
    const f = state.fasts.find((x) => x.id === sheet.id); if (!f) return '';
    title = 'Edit fast';
    body = `<div class="field"><label for="efs">Start</label><input id="efs" type="datetime-local" value="${toLocalInput(f.start)}"></div>
      <div class="field"><label for="efe">End</label><input id="efe" type="datetime-local" value="${f.end ? toLocalInput(f.end) : ''}"></div>
      <div class="field"><label for="efg">Goal (hours)</label><input id="efg" type="number" min="1" max="72" step="0.5" value="${f.goalHours}"></div>
      <div class="field" style="display:block"><label>Mood</label><div class="moods" style="margin-top:8px">${['&#128542;', '&#128528;', '&#128578;', '&#128513;', '&#129321;'].map((e, i) => `<button data-act="mood" data-m="${i + 1}" class="${f.mood === i + 1 ? 'on' : ''}">${e}</button>`).join('')}</div></div>
      <div class="field" style="display:block"><label for="efn">Note</label><textarea id="efn" class="note-in">${esc(f.note)}</textarea></div>
      <div class="actions" style="justify-content:space-between"><button class="btn" data-act="saveFast">Save</button><button class="link red" data-act="delFast">Delete</button></div>`;
  }
  return { title, body, isInv: sheet.type === 'inv' };
}
let sheetPrevFocus = null;
function bindSheetDrag(box) {
  const head = $('.sh-head', box), grab = $('.grab', box);
  let y0 = 0, dy = 0, active = false;
  const start = (e) => { if (e.target.closest('button')) return; active = true; y0 = e.clientY; dy = 0; box.style.transition = 'none'; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } };
  const move = (e) => { if (!active) return; dy = Math.max(0, e.clientY - y0); box.style.transform = `translate(-50%, ${dy}px)`; };
  const end = () => {
    if (!active) return; active = false;
    if (dy > 90) { act.closeSheet(); return; }
    box.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)'; box.style.transform = 'translate(-50%, 0)';
    setTimeout(() => { if (box) { box.style.transition = ''; box.style.transform = ''; } }, 230);
  };
  for (const h of [head, grab]) if (h) { h.onpointerdown = start; h.onpointermove = move; h.onpointerup = end; h.onpointercancel = end; }
}
function renderSheet() {
  const root = $('#sheet-root');
  if (!sheet) {
    unmountInv(); root.innerHTML = '';
    document.body.classList.toggle('lock', !!sess);
    if (sheetPrevFocus && sheetPrevFocus.focus && document.contains(sheetPrevFocus)) { sheetPrevFocus.focus({ preventScroll: true }); }
    sheetPrevFocus = null;
    return;
  }
  const data = sheetHtml(); if (!data || !data.title) { sheet = null; renderSheet(); return; }
  const existing = $('.sheet', root);
  if (existing) {
    // Patch in place so toggles/forge never replay the slide-up entrance animation
    const old = $('.sh-body', existing), sc = old ? old.scrollTop : 0;
    unmountInv();
    existing.classList.toggle('inv', !!data.isInv);
    existing.setAttribute('aria-label', data.title);
    const h3 = $('.sh-head h3', existing); if (h3) h3.textContent = data.title;
    if (old) { old.innerHTML = data.body; old.scrollTop = sc; }
  } else {
    sheetPrevFocus = document.activeElement;
    unmountInv();
    root.innerHTML = `<div class="scrim" data-act="closeSheet"></div><div class="sheet${data.isInv ? ' inv' : ''}" role="dialog" aria-modal="true" aria-label="${esc(data.title)}" tabindex="-1"><div class="grab"></div><div class="sh-head"><h3>${esc(data.title)}</h3><button class="sh-close" data-act="closeSheet" aria-label="Close">${I.x.replace('class="ic"', 'class="ic sm"')}</button></div><div class="sh-body">${data.body}</div></div>`;
    const box = $('.sheet', root);
    if (box) { bindSheetDrag(box); box.focus({ preventScroll: true }); }
  }
  document.body.classList.toggle('lock', true);
  if (sheet && sheet.type === 'inv') mountInv(state, sheet);
}

/* ---------- render ---------- */
let liveBoss = 0;   // set by the summary's Fight button: the boss floor render() plays live
function render() {
  renderChrome();
  if (tab === 'today' || tab === 'tower') { try { if (ensureBounty(state, todayStr())) save(state); } catch (e) { /* ignore */ } }   // this week's bounty is picked on first look
  const v = $('#view');
  const live = tab === 'tower' && liveBoss; liveBoss = 0;
  if (tab === 'tower') { const pn = petNews(syncRewards(state)); if (pn) { save(state); toast(pn); } if (!live || !readyBoss(state, live)) { offlineCatchUp(state); } }
  v.innerHTML = tab === 'fast' ? viewFast() : tab === 'progress' ? viewProgress() : tab === 'fitness' ? viewFitness() : tab === 'tower' ? viewTower(state) : viewToday();
  renderSheet();
  if (tab === 'progress') mountRecap();
  if (tab === 'tower' && !sess && !sheet) mountTower(state, save, live && ensureGame(state).floor === live ? { live, tone: liveTone } : {}); else unmountTower();
}

/* ---------- audio / wake lock ---------- */
let ac = null, wl = null;
function unlockAudio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) { ac = null; } }
function beep(freq = 660, dur = 0.12, vol = 0.5) {
  if (!ac || !state.settings.soundOn) return;
  try {
    if (ac.state === 'suspended') ac.resume();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = 'sine'; o.frequency.value = freq; o.connect(g); g.connect(ac.destination);
    // Quick attack and release from and to zero so there is no click.
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.setValueAtTime(vol, t + Math.max(0.01, dur - 0.04)); g.gain.linearRampToValueAtTime(0, t + dur);
    o.start(t); o.stop(t + dur + 0.02);
  } catch (e) { /* ignore */ }
}
// start/minute: a slot begins. tick: 3-2-1. rest: work ends. end: session over.
const liveTone = (ok) => { if (ok) { beep(784, 0.15); setTimeout(() => beep(1047, 0.3), 160); haptic([20, 40, 35]); } else { beep(247, 0.5, 0.4); haptic(50); } };   // boss fight: win, lose
const BEEP = { start: [988, 0.25], minute: [988, 0.3], tick: [440, 0.08], rest: [523, 0.4], end: [784, 0.6] };
const haptic = (p = 12) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* ignore */ } };
function speak(text) {
  if (!state.settings.soundOn || state.settings.voiceOn === false) return;
  try {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-AU'; u.rate = 1.05; u.volume = 0.9;
    window.speechSynthesis.speak(u);
  } catch (e) { /* ignore */ }
}
function announceSlot(s, idx, ph) {
  const p = s.plan, sl = p.slots[idx]; if (!sl) return;
  const pm = p.moves.find((m) => m.moveId === sl.moveId);
  if (ph === 'work') {
    const side = sl.side === 'L' ? ', left side' : sl.side === 'R' ? ', right side' : '';
    speak(`${pm ? pm.name : 'Work'}${side}`);
  } else {
    const nxt = p.slots[idx + 1];
    if (!nxt) { speak('Rest. Last set done.'); return; }
    const nm = p.moves.find((m) => m.moveId === nxt.moveId);
    const side = nxt.side === 'L' ? ', left side' : nxt.side === 'R' ? ', right side' : '';
    speak(`Rest. Next, ${nm ? nm.name : ''}${side}`);
  }
}
function sfx(kind) {
  unlockAudio();
  if (kind === 'buy') { beep(660, 0.06, 0.22); haptic(8); }
  else if (kind === 'forge') { beep(520, 0.07, 0.25); setTimeout(() => beep(880, 0.1, 0.22), 75); haptic([10, 20, 12]); }
  else if (kind === 'hatch') { beep(587, 0.09, 0.28); setTimeout(() => beep(784, 0.11, 0.28), 90); setTimeout(() => beep(1047, 0.2, 0.3), 190); haptic([15, 30, 25]); }
}
async function lockScreen() {
  try {
    if (!('wakeLock' in navigator)) throw new Error('none');
    wl = await navigator.wakeLock.request('screen'); wl.addEventListener('release', () => { wl = null; });
    if (sess) sess.wlOk = true;
  } catch (e) { if (sess) { sess.wlOk = false; if (sess.phase === 'run') renderSession(); } }
}
function unlockScreen() { try { if (wl) wl.release(); } catch (e) { /* ignore */ } wl = null; }

/* ---------- session flow ---------- */
function openSession(minimum) {
  unmountTower();
  const plan = sessionPlan(state, { minimum });
  const queue = minimum ? [] : plan.moves.filter((m) => m.needsCalibration).map((m) => m.moveId);
  sess = { phase: queue.length ? 'calib' : 'ready', minimum, plan, queue, ci: 0, calib: null, wlOk: null };
  if (queue.length) initCalib();
  sheet = null; renderSheet(); renderPill(); $('#overlay').hidden = false; document.body.classList.add('lock');
  renderSession();
}
function initCalib(level) {
  const id = sess.queue[sess.ci], pm = sess.plan.moves.find((m) => m.moveId === id);
  const lv = level ?? pm.level, r = rng(id, lv);
  sess.calib = { id, pm, level: lv, range: r, max: Math.round((r[0] + r[1]) / 2), result: null };
}
// Save the running session so iOS closing the app does not lose it (see boot: resumeLive).
function persistLive() {
  const s = sess; if (!s || s.phase !== 'run') return;
  saveLive({ minimum: s.minimum, plan: s.plan, startMs: s.startMs, pausedAt: s.pausedAt, pausedTotal: s.pausedTotal, workSec: s.workSec, logs: s.logs, touched: s.touched, savedAt: Date.now() });
}
function markTouched(i) {
  if (!sess || !sess.touched || i < 0) return;
  sess.touched[i] = true; persistLive();
  document.querySelectorAll('.samebtn').forEach((b) => { if (slotOf(b.dataset.w) === i) { b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); b.textContent = '\u2713 Logged'; } });
}
const slotOf = (w) => (w === 'log' ? sess.idx : sess.idx - 1);
function syncThemeColor(mode = null) {
  const dark = !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  const col = mode === 'work' ? (dark ? '#A33118' : '#B54322') : mode === 'rest' ? (dark ? '#0D1A2B' : '#E6EFF9') : (dark ? '#111110' : '#F9F9F6');
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.setAttribute('content', col); });
}
// One tap to log a set that matched the pre-filled value (else only -/+ or typing would count it).
function sameBtn(w) {
  const i = slotOf(w), on = !!(sess.touched && sess.touched[i]);
  const sl = sess.plan.slots[i], pm = sl && sess.plan.moves.find((m) => m.moveId === sl.moveId);
  const val = sess.logs && sess.logs[i] != null ? sess.logs[i] : (pm ? pm.target : '');
  const u = pm && pm.unit === 'sec' ? 's' : ' reps';
  return `<button class="samebtn${on ? ' on' : ''}" data-act="same" data-w="${w}" aria-pressed="${on}">${on ? '&#10003; Logged' : `&#10003; Log ${val}${u}`}</button>`;
}
function closeSession() {
  clearInterval(ticker); ticker = null; unlockScreen(); sess = null; clearLive();
  syncThemeColor(null);
  $('#overlay').hidden = true; $('#overlay').innerHTML = ''; $('#overlay').classList.remove('rest', 'work'); document.body.classList.remove('lock'); render();
}
const unitWord = (m) => m.unit === 'sec' ? 'seconds' : 'reps';
function stepperHtml(id, val, small) { return `<div class="stepper ${small ? 'sm' : ''}"><button data-act="step" data-w="${id}" data-d="-1" aria-label="Less">&minus;</button><input type="text" inputmode="numeric" pattern="[0-9]*" id="out-${id}" value="${val}" data-change="stepSet" data-w="${id}" aria-label="Value"><button data-act="step" data-w="${id}" data-d="1" aria-label="More">+</button></div>`; }
function nextUp(idx) {
  const p = sess.plan, n = p.slots[idx + 1];
  if (!n) return 'Last set. Finish strong.';
  const m = p.moves.find((x) => x.moveId === n.moveId);
  return `Next: ${esc(m.name)} &middot; ${esc(m.levelName)}${n.side ? ' &middot; ' + sideWord(n.side) : ''} &middot; target ${m.target}${m.unit === 'sec' ? ' sec' : ''}`;
}
// Value for a slot's log: the last value logged for the same move and side this session, else the target.
function fillLog(i) {
  const s = sess, sl = s.plan.slots[i];
  if (!sl || s.logs[i] !== null) return;
  for (let j = i - 1; j >= 0; j--) {
    const o = s.plan.slots[j];
    if (o.moveId === sl.moveId && o.side === sl.side && s.logs[j] !== null) { s.logs[i] = s.logs[j]; return; }
  }
  s.logs[i] = s.plan.moves.find((m) => m.moveId === sl.moveId).target;
}
// Summary sets, grouped by move, level and side, in the order they first appear.
function sumGroups(rows) {
  const out = [], by = new Map();
  for (const r of rows) { const k = `${r.name}|${r.lvl}|${r.side || ''}`; if (!by.has(k)) { const g = { name: r.name, lvl: r.lvl, side: r.side, sets: [] }; by.set(k, g); out.push(g); } by.get(k).sets.push(r); }
  return out;
}
function renderSession() {
  const o = $('#overlay'); if (!sess) return;
  const s = sess, p = s.plan;
  if (s.phase !== 'run') { o.classList.remove('rest', 'work'); syncThemeColor(null); }
  const topBtn = s.phase === 'run'
    ? `<button class="x" data-act="sessSound" aria-label="${state.settings.soundOn ? 'Mute sound' : 'Unmute sound'}" aria-pressed="${state.settings.soundOn}">${state.settings.soundOn ? '&#128266;' : '&#128263;'}</button>`
    : `<button class="x" data-act="closeSess" aria-label="Close">${I.x}</button>`;
  let top = `<div class="ov-top"><span class="kicker">${esc(p.dayName)} &middot; ${s.minimum ? 'Minimum day' : 'EMOM ' + p.minutes}</span>${topBtn}</div>`;
  let mid = '', bot = '';
  if (s.phase === 'calib') {
    const c = s.calib, lvl = levelOf(c.id, c.level), r = c.result;
    mid = `<div class="kicker">Test set ${s.ci + 1} of ${s.queue.length}</div><div class="mname">${esc(c.pm.name)}</div><div class="lname">${esc(lvl.name)} ${formChip(c.id, c.level, lvl.name)}</div><div class="cue">${esc(lvl.cue || '')}</div>`;
    if (!r) {
      mid += `<p class="muted" style="margin:14px 0 0">Do one max set with good form${lvl.perSide ? ' on one side' : ''}. How many ${unitWord(c.pm)} did you get?</p>${stepperHtml('calib', c.max)}`;
      bot = `<button class="btn block" data-act="calibGo">Log max set</button>`;
    } else if (r.tooEasy) {
      mid += `<div class="note" style="text-align:center"><h3>That looks easy</h3><p style="margin:0">Your target would be above the top of the range for this level.</p></div>`;
      bot = `<button class="btn block" data-act="calibNext">Test next level</button><button class="btn soft block" data-act="calibHere">Start here (${c.range[1]})</button>`;
    } else if (r.tooHard) {
      mid += `<div class="note" style="text-align:center"><h3>That looks hard</h3><p style="margin:0">Your target would be below the bottom of the range for this level.</p></div>`;
      bot = `<button class="btn block" data-act="calibPrev">Test easier level</button><button class="btn soft block" data-act="calibHere">Start here (${c.range[0]})</button>`;
    } else {
      mid += `<div class="target" style="margin-top:14px">Your target: ${r.target} ${c.pm.unit === 'sec' ? 'sec' : 'reps'}</div>`;
      bot = `<button class="btn block" data-act="calibOk">Continue</button>`;
    }
  } else if (s.phase === 'ready') {
    const prep = DAY_WARMUPS[p.dayId] || DAY_WARMUPS.full;
    const readyRows = p.moves.map((m) => `<div class="ready-row"><span>${esc(m.levelName)} ${formChip(m.moveId, m.level, m.levelName)}</span><span class="tnum muted">${m.target}${m.unit === 'sec' ? 's' : ' reps'}${m.perSide ? '/side' : ''}</span></div>`).join('');
    mid = `<div class="kicker">${s.minimum ? 'Minimum day' : 'Pre-flight'}</div><div class="mname">${esc(p.dayName)} &middot; ${p.minutes} min</div>
      <div class="prep-box">${esc(prep)}</div>
      <div class="ready-list">${readyRows}</div>
      <button class="tapstart" data-act="beginRun">Tap to start</button>
      <div class="cue">Each minute: ${p.workSec} s controlled effort, ${60 - p.workSec} s rest.</div>
      ${s.wlOk === false ? '<div class="warn" style="align-self:center">Keep your screen on manually.</div>' : ''}`;
  } else if (s.phase === 'run') {
    const slot = p.slots[s.idx], pm = p.moves.find((m) => m.moveId === slot.moveId);
    const dots = p.slots.map((_, i) => `<i class="${i < s.idx ? 'done' : i === s.idx ? 'cur' : ''}"></i>`).join('');
    const prev = s.idx > 0 ? p.slots[s.idx - 1] : null;
    const nx = nextUp(s.idx);
    const side = slot.side ? ` &middot; ${sideWord(slot.side)}` : '';
    const label = `<div class="kicker" id="minLabel">Minute ${s.idx + 1} of ${p.minutes}${side}${s.pausedAt ? ' &middot; Paused' : ''}</div>`;
    const warn = s.wlOk === false ? '<div class="warn" style="align-self:center">Keep your screen on manually.</div>' : '';
    const emomRing = `<div class="emom-ring-wrap">${ring({ r: 84, stroke: 8, pct: 1, color: s.ph === 'work' ? '#fff' : 'var(--blue-text)', size: 184, attr: 'id="emom-ring"' })}<div class="emom-ring-in"><div class="phaselabel">${s.ph === 'work' ? 'Work' : 'Rest'}</div><div class="timer" id="timer">--:--</div></div></div>`;
    if (s.ph === 'work') {
      const effort = pm.rir2 ? 'Stop about 2 reps before failure.' : 'Max out with good form. Stop when the next rep would break form.';
      const beat = pm.unit === 'sec' ? `Hold up to ${s.workSec} s` : `Beat ${pm.target}`;
      mid = `${label}${emomRing}<div class="dots">${dots}</div>
      <div class="mname">${esc(pm.name)}</div><div class="lname">${esc(pm.levelName)} ${formChip(pm.moveId, pm.level, pm.levelName)}</div><div class="cue">${esc(pm.cue)}</div>
      <div class="cue">${effort}</div>
      <div class="target" style="margin-top:8px">${beat}</div>
      ${prev ? `<div class="prevrow"><span>Last set</span>${stepperHtml('prev', s.logs[s.idx - 1], true)}${sameBtn('prev')}</div>` : ''}${warn}`;
    } else {
      const unitStep = pm.unit === 'sec' ? 5 : 1;
      const qchips = `<div class="qreps" role="group" aria-label="Quick rep adjustments">${[-2, 0, 2].map((k) => `<button class="qrep" data-act="qrep" data-d="${k * unitStep}" data-target="${k === 0 ? pm.target : ''}">${k === 0 ? `Target (${pm.target})` : (k > 0 ? `+${k * unitStep}` : `${k * unitStep}`)}</button>`).join('')}</div>`;
      mid = `${label}${emomRing}<div class="dots">${dots}</div>
      <div class="kicker" style="margin-top:4px">${pm.unit === 'sec' ? 'Seconds held' : 'Reps this set'}</div>${stepperHtml('log', s.logs[s.idx])}${qchips}${sameBtn('log')}
      <div class="nextup" id="nextup">${nx}</div>${warn}`;
    }
    bot = `<div class="two"><button class="btn soft" data-act="pause">${s.pausedAt ? 'Resume' : 'Pause'}</button><button class="btn soft" data-act="endEarly">End early</button></div>`;
    o.classList.toggle('rest', s.ph === 'rest'); o.classList.toggle('work', s.ph === 'work');
    syncThemeColor(s.ph);
  } else if (s.phase === 'summary') {
    const sm = s.summary;
    mid = `<div class="celebrate">${sm.events.length ? '&#127881;' : '&#9989;'}</div><div class="mname">${sm.minimum ? 'Minimum day done' : 'Session done'}</div>
      <div class="lname">${sm.streak} day training streak</div>
      <div class="sumres">${sm.events.length ? sm.events.map((e) => { const [c, ic, t] = evLabel(e); return `<div class="evcard ${c}"><span class="evic" aria-hidden="true">${ic}</span> ${t}</div>`; }).join('') : `<div class="evcard quiet">${sm.minimum ? 'Minimum day: your streak is kept. Targets stay the same.' : sm.rows.some((r) => !r.est) ? 'Targets stay the same. Beat them next time to move up.' : 'Targets stay the same: no sets were logged.'}</div>`}</div>
      ${sm.totals && sm.totals.length ? `<div class="sumtot"><div class="small muted">This session</div>${sm.totals.map((t) => `${esc(noun(t.moveId))} <b class="tnum">${fmtAmt(t.total, t.unit)}</b>${t.bothSides ? ' <span class="muted">(both sides)</span>' : ''}`).join(' &middot; ')}</div>` : ''}
      <div class="sumsets"><div class="small muted">Sets</div>${sumGroups(sm.rows).map((g) => `<div class="sgrow"><div class="sgname">${esc(g.name)}<div class="small muted">${esc(g.lvl)}${g.side ? ' &middot; ' + sideWord(g.side) : ''}</div></div><div class="sgreps tnum">${g.sets.map((r) => `<span class="${r.est ? 'est' : ''}">${r.reps}${r.unit === 'sec' ? 's' : ''}${r.est ? '<span class="sr-only"> not logged</span>' : ''}</span>`).join('<span class="sep" aria-hidden="true"> &middot; </span>')}</div></div>`).join('')}</div>
      ${!sm.minimum && sm.rows.some((r) => r.est) ? '<p class="small muted"><span class="estkey">Grey</span> sets were not logged. Only the sets you log move your targets.</p>' : ''}
      ${sm.sweat > 0 ? `<div class="evcard"><span aria-hidden="true">&#9889;</span> +${sm.sweat} Sweat earned &middot; spend it in Tower</div>` : ''}
      ${(sm.pieces || []).map((p) => `<div class="evcard"><span aria-hidden="true">&#9876;</span> ${p.kind === 'upgrade' ? 'Duplicate upgraded your' : 'New set piece:'} ${esc(setLabel(p))}</div>`).join('')}
      ${sm.keys > 0 ? `<div class="evcard"><span aria-hidden="true">&#128273;</span> +${sm.keys} boss key${sm.keys === 1 ? '' : 's'} earned</div>` : ''}
`;
    bot = sm.fight
      ? `<div class="two"><button class="btn soft" data-act="closeSess">Done</button><button class="btn" data-act="fightBoss"><span aria-hidden="true">&#9876;</span> Fight boss</button></div>`
      : sm.sweat > 0
        ? `<div class="two"><button class="btn soft" data-act="closeSess">Done</button><button class="btn" data-act="toTower">Open Tower</button></div>`
        : `<button class="btn block" data-act="closeSess">Done</button>`;
  }
  const scroll = o.firstElementChild ? o.firstElementChild.scrollTop : 0;
  o.innerHTML = `<div class="ov">${top}<div class="ov-mid">${mid}</div><div class="ov-bot">${bot}</div></div>`;
  if (s.phase === 'run') tickSession();
  void scroll;
}
function startRun() {
  const s = sess; unlockAudio(); beep(...BEEP.start); lockScreen();
  s.phase = 'run'; s.startMs = Date.now(); s.pausedAt = null; s.pausedTotal = 0; s.idx = 0; s.ph = 'work'; s.lastTick = null; s.halfSaid = -1;
  s.workSec = s.plan.workSec;
  s.logs = s.plan.slots.map(() => null);   // filled when a slot reaches its rest (see fillLog)
  s.touched = s.plan.slots.map(() => false);   // true once you change a slot's value; untouched sets are saved as est
  clearInterval(ticker); ticker = setInterval(tickSession, 150);
  announceSlot(s, 0, 'work');
  persistLive(); renderSession();
}
// One slot = one minute: work for workSec, then rest for the remainder.
function tickSession() {
  const s = sess; if (!s || s.phase !== 'run') return;
  const now = s.pausedAt ?? Date.now(), el = now - s.startMs - s.pausedTotal, total = s.plan.minutes * 60000;
  const workMs = s.workSec * 1000;
  if (el >= total) { beep(...BEEP.end); speak('Session complete.'); finishRun(s.plan.minutes); return; }
  const idx = Math.floor(el / 60000), within = el % 60000, ph = within < workMs ? 'work' : 'rest';
  if (idx !== s.idx || ph !== s.ph) {
    const newSlot = idx !== s.idx;
    for (let i = 0; i < idx; i++) fillLog(i);       // slots that ended (also if the tab slept)
    if (ph === 'rest') fillLog(idx);
    s.idx = idx; s.ph = ph; s.lastTick = null;
    if (!s.pausedAt) { beep(...(newSlot ? BEEP.minute : BEEP.rest)); announceSlot(s, idx, ph); }
    persistLive(); renderSession(); return;
  }
  const phaseDurMs = ph === 'work' ? workMs : (60000 - workMs);
  const remMs = Math.max(0, (ph === 'work' ? workMs : 60000) - within);
  const rem = Math.ceil(remMs / 1000);
  const halfSec = Math.floor(s.workSec / 2);
  if (!s.pausedAt && ph === 'work' && rem === halfSec && s.halfSaid !== idx) { s.halfSaid = idx; speak('Halfway'); }
  const t = $('#timer');
  if (t) { t.textContent = `${pad(Math.floor(rem / 60))}:${pad(rem % 60)}`; t.classList.toggle('low', rem <= 3); }
  const er = $('#emom-ring');
  if (er) {
    const c = parseFloat(er.getAttribute('stroke-dasharray')) || 527.79;
    const pct = Math.max(0, Math.min(1, remMs / Math.max(1, phaseDurMs)));
    er.setAttribute('stroke-dashoffset', (c * (1 - pct)).toFixed(2));
  }
  if (!s.pausedAt && rem <= 3 && s.lastTick !== rem) { s.lastTick = rem; beep(...BEEP.tick); }
}
function finishRun(completed) {
  const s = sess; if (!s) return;
  clearInterval(ticker); ticker = null; unlockScreen();
  const p = s.plan;
  for (let i = 0; i < completed; i++) fillLog(i);
  const sets = p.slots.slice(0, completed).map((sl, i) => { const m = p.moves.find((x) => x.moveId === sl.moveId); return { moveId: sl.moveId, level: m.level, reps: s.logs[i], ...(sl.side ? { side: sl.side } : {}), ...(s.touched && !s.touched[i] ? { est: true } : {}) }; });
  const minimum = s.minimum || completed < p.minutes;
  const res = finishSession(state, { startedAt: new Date(s.startMs).toISOString(), endedAt: new Date().toISOString(), minimum, sets, minutes: p.minutes });
  // Clear the Resume copy only once the session is safely saved; save() returns false (it does not throw) when storage is full.
  state = res.state;
  let saved = false; try { saved = save(state); } catch (e) { saved = false; }
  liveUnsaved = !saved;   // a later successful save clears the Resume copy (see afterSave), so the session is never saved twice
  if (saved) clearLive();
  else { saveLive({ minimum, plan: p, startMs: s.startMs, pausedAt: s.pausedAt, pausedTotal: s.pausedTotal, workSec: s.workSec, logs: s.logs, touched: s.touched, savedAt: Date.now(), done: completed }); toast('Could not save. Your session is kept and you can try again when you reopen the app.'); }
  const streak = computeStreak(trainingDates(state), todayStr(), restFn(state.settings)).current;
  let sweat = 0, keys = 0, fight = 0, pieces = [];   // what this session (and its level-up and PB events) paid into the Tower, and the boss floor the Fight button plays (0: no button)
  try {
    const r = syncRewards(state), g = ensureGame(state), last = state.sessions[state.sessions.length - 1];
    sweat = (g.paid['s:' + (last && last.id)] || 0) + (res.events || []).reduce((n, e) => n + (g.paid['e:' + e.id] || 0), 0);
    keys = r.keys; fight = fightFloor(g); pieces = r.pieces || [];
    if (save(state) && liveUnsaved) { liveUnsaved = false; clearLive(); } const pn = petNews(r); if (pn) toast(pn);
  } catch (e) { sweat = 0; keys = 0; fight = 0; pieces = []; }
  s.summary = { sweat, keys, fight, pieces, minimum, events: res.events || [], streak, rows: sets.map((x, i) => ({ i: i + 1, name: moveName(x.moveId), lvl: levelName(x), side: x.side || null, reps: x.reps, est: !!x.est, unit: (getMove(x.moveId) || {}).unit })), totals: sessionTotals(sets) };
  s.phase = 'summary'; renderSession();
}
async function endEarly() {
  const s = sess; if (!s) return;
  const now = s.pausedAt ?? Date.now(), done = Math.min(s.plan.minutes, Math.floor((now - s.startMs - s.pausedTotal) / 60000));
  // Hold the clock while the sheet is open.
  const wasPaused = !!s.pausedAt; if (!wasPaused) s.pausedAt = Date.now();
  const resume = () => { if (!wasPaused && sess === s && s.pausedAt) { s.pausedTotal += Date.now() - s.pausedAt; s.pausedAt = null; } };
  if (done < 3) {
    if (await ask({ title: 'Discard this session?', message: 'Under 3 minutes does not count towards your streak.', confirmLabel: 'Discard session', destructive: true })) closeSession(); else resume();
    return;
  }
  if (await ask({ title: 'End the session now?', message: `${done} sets will be saved as a minimum day. Targets will not change.`, confirmLabel: 'End and save' })) finishRun(done); else resume();
}
function calibApply(level, target) {
  const s = sess, c = s.calib;
  state = applyCalibration(state, c.id, level, target); try { save(state); } catch (e) { /* ignore */ }
  s.ci++;
  if (s.ci < s.queue.length) { initCalib(); } else { s.plan = sessionPlan(state, { minimum: false }); s.phase = 'ready'; }
  renderSession();
}

/* ---------- export / import ---------- */
async function doExport() {
  const name = `streaks-backup-${todayStr()}.json`;
  let json; try { json = exportJSON(state); } catch (e) { toast('Export failed.'); return; }
  if (typeof json !== 'string') json = JSON.stringify(json, null, 2);
  try {
    const file = new File([json], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'streaks backup' }); }
    else {
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
  } catch (e) { if (e && e.name === 'AbortError') return; toast('Export failed.'); return; }
  commit(markBackedUp(state, new Date())); toast('Backup saved.');
}
async function doImport(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const r = importJSON(text); const next = r && r.state ? r.state : r;
    if (!next || !next.settings) throw new Error('bad');
    if (!(await ask({ ...importConfirm(next), destructive: true }))) return;
    await snapshot(bak, state, new Date(), { label: 'before import', force: true });
    sheet = null; commit(next); toast('Backup imported.');
  } catch (e) { toast('That file is not a valid backup.'); }
}

const tabScroll = new Map();
/* ---------- actions ---------- */
const act = {
  tab: (el) => {
    const next = el.dataset.tab;
    if (next === tab) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    tabScroll.set(tab, window.scrollY || 0);
    if (tab === 'fast') fastBackdate = 'now';
    tab = next; sheet = null; render();
    window.scrollTo(0, tabScroll.get(tab) || 0);
  },
  towerSub: (el) => { setTowerSub(el.dataset.sub); refreshTowerUi(state); },
  fitSub: (el) => { fitSub = el.dataset.sub || 'ladders'; render(); },
  viewSess: (el) => { sheet = { type: 'sessDetail', id: el.dataset.id }; renderSheet(); },
  delSess: async (el) => {
    const id = el.dataset.id; if (!id) return;
    if (await ask({ title: 'Delete this session?', message: 'It will be removed from your history.', confirmLabel: 'Delete session', destructive: true })) {
      sheet = null; commit(deleteSession(state, id)); toast('Session deleted.');
    }
  },
  sessSound: () => {
    state = withSettings(state, { soundOn: !state.settings.soundOn });
    try { save(state); } catch (e) { /* ignore */ }
    if (state.settings.soundOn) unlockAudio();
    renderSession();
  },
  settings: () => { unmountTower(); sheet = { type: 'settings' }; renderSheet(); refreshSnaps(); },
  restoreSnap: async (el) => {
    const x = snaps.find((q) => q.key === el.dataset.key); if (!x) return;
    if (!(await ask(restoreConfirm(x)))) return;
    await snapshot(bak, state, new Date(), { label: 'before restore', force: true });
    sheet = null; commit(normalise(migrate(structuredClone(x.state)))); toast('Restored.'); },
  trend: (el) => { sheet = { type: 'trend', id: el.dataset.move }; renderSheet(); },
  quick: () => { unmountTower(); sheet = { type: 'quick' }; renderSheet(); },
  closeSheet: () => {
    if (sheet && sheet.back) { sheet = sheet.back; renderSheet(); return; }   // the forge opened from the inventory goes back to it
    sheet = null; renderSheet(); if (tab === 'tower' && !sess && !towerMounted()) mountTower(state, save);   // the inventory leaves the battle running, so there is nothing to remount
  },
  startSession: () => openSession(false),
  startMin: () => openSession(true),
  closeSess: () => closeSession(),
  toTower: () => { tab = 'tower'; sheet = null; closeSession(); window.scrollTo(0, 0); },
  fightBoss: () => { unlockAudio(); const g = ensureGame(state), b = fightFloor(g); liveBoss = b; tab = 'tower'; sheet = null; closeSession(); window.scrollTo(0, 0); },
  lootEquip: (el) => { const g = ensureGame(state), it = findItem(g, Number(el.dataset.id)); if (!it) return; const m = equipMsg(g, it); if (equip(g, it.id)) { save(state); refreshTowerUi(state); closeLoot(); toast(m); } },
  lootKeep: () => closeLoot(),
  hatchEgg: () => { const r = hatchEgg(ensureGame(state)); if (!r) return; sfx('hatch'); save(state); refreshTowerUi(state); renderChrome(); sheet = { type: 'pet', ...r }; renderSheet(); },
  setPet: (el) => { if (setPet(ensureGame(state), el.dataset.id)) { save(state); refreshTowerUi(state); toast(`${petName(el.dataset.id)} is now your active pet.`); } },
  makeActive: (el) => { if (setPet(ensureGame(state), el.dataset.id)) { save(state); refreshTowerUi(state); renderSheet(); toast(`${petName(el.dataset.id)} is now your active pet.`); } },
  growYes: () => commit(acceptGrowth(state)),
  growNo: () => commit(dismissGrowth(state, new Date())),
  gotBar: () => commit(setPullupBar(state, true)),
  export: () => doExport(),
  import: () => $('#importFile').click(),
  loadDemo: async () => {
    const hasData = (state.sessions || []).length > 0 || (state.fasts || []).length > 0;
    if (hasData && !(await ask({ title: 'Load 28-day demo data?', message: 'Your current data will be saved to a snapshot first, then replaced with sample streaks, an active fast, and Tower Floor 34.', confirmLabel: 'Load demo', destructive: true }))) return;
    if (hasData) await snapshot(bak, state, new Date(), { label: 'before demo', force: true });
    sheet = null; commit(buildDemoState(new Date())); toast('28-day demo loaded.');
  },
  reset: async () => {
    if (!(await ask({ title: 'Reset all data?', message: 'This deletes all sessions, fasts and progress.', confirmLabel: 'Continue', destructive: true }))) return;
    if (await ask({ title: 'Really reset everything?', message: 'A safety snapshot will be saved first.', confirmLabel: 'Reset everything', destructive: true })) {
      await snapshot(bak, state, new Date(), { label: 'before reset', force: true });
      sheet = null; commit(defaultState(new Date())); toast('All data reset.');
    }
  },
  restDay: (el) => { const d = Number(el.dataset.d), cur = state.settings.restDays || []; commit(setRestDays(state, cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d], todayStr())); },
  claimBounty: () => {
    const r = claimBounty(state, todayStr()); if (!r) return;
    try { save(state); } catch (e) { toast('Could not save.'); }
    refreshTowerUi(state); renderChrome(); window.scrollTo(0, 0); showChest(ensureGame(state), r.item, r.keys);
  },
  toggleSound: () => { commit(withSettings(state, { soundOn: !state.settings.soundOn })); },
  toggleBar: () => { commit(setPullupBar(state, !state.settings.pullupBar)); },
  fastBackdate: (el) => { fastBackdate = el.dataset.bd || 'now'; render(); },
  fastWater: (el) => {
    const d = Number(el.dataset.d) || 1; haptic(8);
    state = addFastWater(state, d);
    try { save(state); } catch (e) { /* ignore */ }
    const run = runningFast(state), w = run && Number.isFinite(run.water) ? run.water : 0;
    const cnt = $('[data-water-count]'); if (cnt) cnt.textContent = String(w);
    const minus = $('.water-pill [data-d="-1"]'); if (minus) minus.disabled = w <= 0;
  },
  startFast: () => { const at = fastStartDate(fastBackdate, new Date()); fastBackdate = 'now'; sheet = null; haptic(12); commit(startFast(state, at, state.settings.fastGoalHours)); },
  startFastNow: () => { fastBackdate = 'now'; sheet = null; haptic(12); commit(startFast(state, new Date(), state.settings.fastGoalHours)); },
  endFast: () => {
    const run = runningFast(state); if (!run) return;
    sheet = { type: 'endFast', mood: run.mood ?? null }; renderSheet();
  },
  saveEndFast: () => {
    const run = runningFast(state); if (!run) return;
    const endVal = $('#endfe') && $('#endfe').value ? fromLocalInput($('#endfe').value) : new Date().toISOString();
    const note = $('#endfn') ? $('#endfn').value : '';
    try {
      const next = editFast(state, run.id, { end: endVal, note, mood: sheet && sheet.mood != null ? sheet.mood : null });
      sheet = null; commit(next); toast('Fast saved.');
    } catch (err) { toast('End must be after start.'); }
  },
  discardFast: async () => {
    const run = runningFast(state); if (!run) return;
    if (await ask({ title: 'Discard this fast?', message: 'It will not be saved to your history.', confirmLabel: 'Discard fast', destructive: true })) {
      sheet = null; commit(deleteFast(state, run.id)); toast('Fast discarded.');
    }
  },
  goalSheet: () => { sheet = { type: 'goal' }; renderSheet(); },
  saveGoal: () => {
    const h = Number($('#gh').value);
    if (!(h >= 1 && h <= 72)) { toast('Enter a goal from 1 to 72 hours.'); return; }
    const run = runningFast(state); sheet = null;
    commit(run ? editFast(state, run.id, { goalHours: h }) : withSettings(state, { fastGoalHours: h }));
  },
  preset: (el) => {
    if (el.dataset.h === '') { act.goalSheet(); return; }   // Custom
    const h = Number(el.dataset.h), run = runningFast(state);
    commit(run ? editFast(state, run.id, { goalHours: h }) : withSettings(state, { fastGoalHours: h }));
  },
  editFast: (el) => { sheet = { type: 'editFast', id: el.dataset.id, mood: (state.fasts.find((f) => f.id === el.dataset.id) || {}).mood ?? null }; renderSheet(); },
  mood: (el) => { const m = Number(el.dataset.m); sheet.mood = sheet.mood === m ? null : m; document.querySelectorAll('.moods button').forEach((b) => b.classList.toggle('on', Number(b.dataset.m) === sheet.mood)); },
  saveFast: () => {
    const g = (id) => $('#' + id).value, s = g('efs'), e = g('efe');
    try {
      commit(editFast(state, sheet.id, { start: fromLocalInput(s), end: e ? fromLocalInput(e) : null, goalHours: Number(g('efg')) || 16, note: g('efn'), mood: sheet.mood }));
      sheet = null; renderSheet();
    } catch (err) { toast(err.message && /end/i.test(err.message) ? 'End must be after start.' : 'Could not save that change.'); }
  },
  delFast: async () => {
    const id = sheet && sheet.id; if (!id) return;
    if (await ask({ title: 'Delete this fast?', message: 'It will be removed from your history.', confirmLabel: 'Delete fast', destructive: true })) { sheet = null; commit(deleteFast(state, id)); }
  },
  step: (el) => {
    const w = el.dataset.w, d = Number(el.dataset.d), s = sess; if (!s) return;
    if (w === 'calib') { const u = s.calib.pm.unit === 'sec' ? 5 : 1; s.calib.max = Math.max(0, s.calib.max + d * u); $('#out-calib').value = s.calib.max; }
    else {
      const i = w === 'log' ? s.idx : s.idx - 1, pm = s.plan.moves.find((m) => m.moveId === s.plan.slots[i].moveId), u = pm.unit === 'sec' ? 5 : 1;
      fillLog(i); s.logs[i] = Math.max(0, s.logs[i] + d * u); $('#out-' + w).value = s.logs[i]; markTouched(i);
    }
  },
  same: (el) => { const s = sess; if (!s) return; const i = slotOf(el.dataset.w); fillLog(i); markTouched(i); haptic(10); },
  qrep: (el) => {
    const s = sess; if (!s || s.phase !== 'run') return;
    const i = s.idx; fillLog(i);
    if (el.dataset.target) s.logs[i] = Number(el.dataset.target);
    else s.logs[i] = Math.max(0, s.logs[i] + Number(el.dataset.d));
    const inp = $('#out-log'); if (inp) inp.value = s.logs[i];
    markTouched(i); haptic(8);
  },
  calibGo: () => { const c = sess.calib; c.result = placeFromCalibration(state, c.id, c.level, c.max); renderSession(); },
  calibNext: () => { initCalib(sess.calib.level + 1); renderSession(); },
  calibPrev: () => { initCalib(sess.calib.level - 1); renderSession(); },
  calibHere: () => { const c = sess.calib, r = c.result; calibApply(r.level ?? c.level, r.tooEasy ? c.range[1] : c.range[0]); },
  calibOk: () => { const c = sess.calib; calibApply(c.result.level ?? c.level, c.result.target); },
  beginRun: () => startRun(),
  pause: () => { const s = sess; if (s.pausedAt) { s.pausedTotal += Date.now() - s.pausedAt; s.pausedAt = null; unlockAudio(); lockScreen(); } else { s.pausedAt = Date.now(); } persistLive(); renderSession(); },
  endEarly: () => endEarly(),
  repRange: (el) => { repRange = el.dataset.range; render(); },
  repRow: (el) => { const id = el.dataset.move; if (repOpen.has(id)) repOpen.delete(id); else repOpen.add(id); render(); },
  buyMode: (el) => { setBuyMode(el.dataset.mode); refreshTowerUi(state); },
  buyStat: (el) => { if (buyStatBulk(ensureGame(state), el.dataset.stat, getBuyMode()) > 0) { sfx('buy'); save(state); refreshTowerUi(state); } },
  buyFocus: (el) => { if (buyFocusBulk(ensureGame(state), el.dataset.up, getBuyMode()) > 0) { sfx('buy'); save(state); refreshTowerUi(state); } },
  buyTalent: (el) => { if (buyTalent(ensureGame(state), el.dataset.talent)) { sfx('buy'); save(state); refreshTowerUi(state); } },
  respec: () => { if (respec(ensureGame(state))) { save(state); refreshTowerUi(state); toast('Talents refunded.'); } },
  gearSheet: (el) => { unmountTower(); sheet = { type: 'gear', slot: el.dataset.slot, msg: '' }; renderSheet(); },
  // forge, lock and equip only re-render the sheet and patch the tab behind it, never the canvas
  forge: (el) => {
    const g = ensureGame(state), slot = el.dataset.slot, a = el.dataset.fa, i = Number(el.dataset.i) || 0, pick = el.dataset.id ? findItem(g, Number(el.dataset.id)) : null, it = pick || g.gear[slot], c = forgeCost(g, a, it), was = it && it.aff[i] && it.aff[i].id;
    const ws = pick ? it && it.slot : slot, SN = { weapon: ['atk', 'Attack'], armour: ['hp', 'Health'], boots: ['spd', 'Speed'] }[ws] || [], worn = it && g.gear[ws] === it, v0 = worn && SN[0] ? statVal(g, SN[0], g.stats[SN[0]]) : '';   // shows what the forge did to the hero
    if (forge(g, slot, a, i, Math.random, pick)) {
      const n = it, msg = a === 'reroll' ? `Rerolled ${AFF_NAME[was]} into ${AFF_NAME[n.aff[i].id]}.` : a === 'add' ? `Added ${AFF_NAME[n.aff[n.aff.length - 1].id]}.` : a === 'upgrade' ? `Upgraded to ${n.rarity}, added ${AFF_NAME[n.aff[n.aff.length - 1].id]}.` : `Tempered to level ${n.lvl}.`;
      const v1 = v0 ? statVal(g, SN[0], g.stats[SN[0]]) : ''; sheet.msg = `${msg}${v0 && v1 !== v0 ? ` ${SN[1]} ${v0} → ${v1}.` : ''} Spent ${c} Focus.`; sheet.hl = a === 'reroll' ? `aff${i}` : a;
      if (sheet.back) sheet.back.msg = sheet.msg;   // the inventory shows it too on the way back
      save(state); refreshTowerUi(state); renderSheet(); sfx('forge'); toast(msg);
    }
  },
  // inventory: taps patch the open sheet in place (invPatch), so the preview, the battle canvas and the stats behind it are never rebuilt
  invSheet: () => { sheet = newInv(); renderSheet(); },
  heroTap: (el, e) => { if (tab === 'tower' && !sheet && !sess && heroHit(el, e)) act.invSheet(); },
  invSel: (el) => { const id = Number(el.dataset.id); sheet.sel = sheet.sel === id ? null : id; sheet.msg = ''; invPatch(state, sheet); },
  invTab: (el) => { sheet.slot = el.dataset.slot; const it = sheet.sel != null && findItem(ensureGame(state), sheet.sel); if (it && sheet.slot !== 'all' && it.slot !== sheet.slot) sheet.sel = null; sheet.msg = ''; invPatch(state, sheet); },
  invEquip: () => { const g = ensureGame(state), it = sheet.sel != null && findItem(g, sheet.sel); if (!it) return; const m = equipMsg(g, it); if (equip(g, it.id)) { sheet.msg = m; save(state); refreshTowerUi(state); invPatch(state, sheet); } },
  invLock: () => { if (sheet.sel != null && toggleLock(ensureGame(state), sheet.sel)) { const it = findItem(ensureGame(state), sheet.sel); sheet.msg = it.lock ? 'Locked.' : 'Unlocked.'; save(state); refreshTowerUi(state); invPatch(state, sheet); } },
  invForge: () => { const it = sheet.sel != null && findItem(ensureGame(state), sheet.sel); if (it) { sheet = { type: 'gear', slot: it.slot, id: it.id, msg: '', back: sheet }; renderSheet(); } },
  lockItem: (el) => { if (toggleLock(ensureGame(state), Number(el.dataset.id))) { sheet.msg = ''; save(state); renderSheet(); } },
  equipItem: (el) => { if (equip(ensureGame(state), Number(el.dataset.id))) { sheet.msg = 'Equipped.'; save(state); renderSheet(); } },
  ascend: async () => {
    const g = ensureGame(state); if (!canAscend(g)) return;
    if (!(await ask({ title: 'Ascend now?', message: 'Your floor resets (talents like Head start can raise it). You keep your best gear item, locked items, stats, Focus upgrades and currencies, and gain souls to spend in the Soul tree.', confirmLabel: 'Ascend' }))) return;
    const n = ascend(g); save(state); render(); toast(`Ascended. +${n} souls.`);
  },
  recapOpen: (el) => { recapYm = el.dataset.ym; tab = 'progress'; sheet = null; render(); const r = $('#recap'); if (r) r.scrollIntoView(); },
  recapShare: (el) => recapOut(el.dataset.ym, true),
  recapSave: (el) => recapOut(el.dataset.ym, false),
  form: (el) => openForm(el.dataset.move, Number(el.dataset.level), el)
};
// 3D form guide: three.js and the viewer load only when it is first opened. The EMOM timer is independent of it.
let formMod = null;
async function openForm(moveId, level, opener) {
  try { formMod = formMod || await import('./form/viewer.js'); } catch (e) { toast('Could not load the form guide. Try again.'); return; }
  formMod.openForm({ moveId, level, opener });
}
const changes = {
  recapMonth: (el) => { recapYm = el.value; render(); },
  stepSet: (el) => {
    const s = sess; if (!s) return;
    const n = Math.max(0, Math.floor(Number(String(el.value).replace(/\D/g, ''))) || 0), w = el.dataset.w;
    if (w === 'calib') s.calib.max = n; else { const i = w === 'log' ? s.idx : s.idx - 1; s.logs[i] = n; markTouched(i); }
    el.value = n;
  },
  invSort: (el) => { if (sheet && sheet.type === 'inv') { sheet.sort = el.value; sheet.order = null; invPatch(state, sheet); } },
  fastMin: (el) => commit(withSettings(state, { fastMinHours: Number(el.value) })),
  fastGoal: (el) => commit(withSettings(state, { fastGoalHours: Number(el.value) })),
  workSec: (el) => commit(withSettings(state, { workSec: Number(el.value) })),
  toggleSound: (el) => commit(withSettings(state, { soundOn: !!el.checked })),
  toggleVoice: (el) => commit(withSettings(state, { voiceOn: !!el.checked })),
  toggleBar: (el) => commit(setPullupBar(state, !!el.checked)),
  fastStart: (el) => {
    const run = runningFast(state); if (!run || !el.value) return;
    const iso = fromLocalInput(el.value);
    if (new Date(iso).getTime() > Date.now() + 60000) { toast('Start must be before now.'); render(); return; }
    try { commit(editFast(state, run.id, { start: iso })); } catch (e) { toast('Start must be before now.'); render(); }
  }
};
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]'); if (!el || !act[el.dataset.act]) return;
  act[el.dataset.act](el, e);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && sheet && !askOpen) { e.preventDefault(); act.closeSheet(); return; }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role="button"][data-act]')) { e.preventDefault(); e.target.click(); return; }
  if (sess && sess.phase === 'run' && !askOpen && !(e.target && e.target.matches && e.target.matches('input,textarea,select'))) {
    if (e.key === ' ') { e.preventDefault(); act.pause(); }
    else if (e.key === 'Enter' && sess.ph === 'rest') { e.preventDefault(); fillLog(sess.idx); markTouched(sess.idx); haptic(10); }
    else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && sess.ph === 'rest') {
      e.preventDefault();
      const d = e.key === 'ArrowUp' ? 1 : -1;
      const pm = sess.plan.moves.find((m) => m.moveId === sess.plan.slots[sess.idx].moveId), u = pm.unit === 'sec' ? 5 : 1;
      fillLog(sess.idx); sess.logs[sess.idx] = Math.max(0, sess.logs[sess.idx] + d * u);
      const inp = $('#out-log'); if (inp) inp.value = sess.logs[sess.idx];
      markTouched(sess.idx);
    }
  }
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'importFile') { doImport(el.files[0]); el.value = ''; return; }
  const f = el.dataset && el.dataset.change; if (f && changes[f]) changes[f](el);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') { persistLive(); return; }
  if (sess && sess.phase === 'run') { if (ac && ac.state === 'suspended') ac.resume(); if (!wl && !sess.pausedAt) lockScreen(); tickSession(); }
  updateFastLive();
});

/* ---------- boot ---------- */
render();
askPersist();
(async () => {   // if localStorage is empty or damaged but a snapshot exists, offer it
  let text = null; try { text = localStorage.getItem(STORAGE_KEY); } catch (e) { /* ignore */ }
  const x = await restoreOffer(text, bak); if (!x) return;
  if (await ask(restoreConfirm(x))) { commit(normalise(migrate(structuredClone(x.state)))); toast('Restored.'); }
})().finally(resumeLive);

// A session that was running when the app closed: offer to resume it, else to save what was done.
async function resumeLive() {
  const lv = loadLive(); if (!lv || sess) return;
  const info = liveInfo(lv), p = lv.plan, name = `${p.dayName} \u00b7 ${lv.minimum ? 'Minimum day' : 'EMOM ' + p.minutes}`;
  const build = () => {
    unmountTower();
    sess = { phase: 'run', minimum: lv.minimum, plan: p, queue: [], ci: 0, calib: null, wlOk: null, startMs: lv.startMs, pausedAt: lv.pausedAt ?? null, pausedTotal: lv.pausedTotal || 0,
      workSec: lv.workSec || p.workSec, logs: lv.logs, touched: lv.touched || p.slots.map(() => false), lastTick: null };
    const el = (sess.pausedAt ?? Date.now()) - sess.startMs - sess.pausedTotal;
    sess.idx = Math.max(0, Math.min(p.minutes - 1, Math.floor(el / 60000)));
    sess.ph = el % 60000 < sess.workSec * 1000 ? 'work' : 'rest';
    for (let i = 0; i < sess.idx; i++) fillLog(i);
    if (sess.ph === 'rest') fillLog(sess.idx);
    sheet = null; renderSheet(); renderPill(); $('#overlay').hidden = false; document.body.classList.add('lock');
  };
  if (info.canResume && await ask({ title: 'Resume your session?', message: `${name}, minute ${info.minute}. ${lv.pausedAt != null ? 'It is paused.' : 'The clock kept running while the app was closed.'}`, confirmLabel: 'Resume session' })) {
    build(); unlockAudio(); if (!sess.pausedAt) lockScreen();
    clearInterval(ticker); ticker = setInterval(tickSession, 150); persistLive(); renderSession(); return;
  }
  if (info.completed >= 3 && await ask({ title: 'Save your unfinished session?', message: `${info.completed} sets were done before the app closed. ${info.completed < p.minutes || lv.minimum ? 'They will be saved as a minimum day.' : ''}`, confirmLabel: 'Save sets' })) {
    build(); finishRun(info.completed); return;
  }
  // Never drop logged work on one tap: Cancel here saves the sets.
  if (info.completed >= 3 && !(await ask({ title: `Discard ${info.completed} sets?`, message: 'They will not be saved. This cannot be undone.', confirmLabel: 'Discard sets', destructive: true }))) {
    build(); finishRun(info.completed); return;
  }
  clearLive();
  if (info.completed < 3) toast('An unfinished session under 3 minutes was discarded.');
}
setInterval(updateFastLive, 1000);
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}
document.addEventListener('focusin', (e) => { const el = e.target; if (el.matches && el.matches('.stepper input')) setTimeout(() => el.select(), 0); });
