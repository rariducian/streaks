// Tower tab: HTML view plus the battle canvas. Isometric stone floor, chibi units, drawn at art resolution then scaled up crisp.
import { CONFIG, SLOTS, SLOT_STAT, TALENTS, SET_IDS, ensureGame, heroStats, fight, advance, offlineCatchUp, statCost, focusCost, focusMax, focusNextCap, nextCapFloor, capLevel, focusOpen, keyCap, bossTimer, canAscend, soulsFor, isBoss, atDoor, power, forgeCost, forgeBlock, stashMax, soulsLeft, talentCost, canRespec, lookOf, inventory, compareItem, findItem, setCounts, activeSets, tierNow, PET_IDS, petName, petText, petNeed, activePet, eggReady, sessionsToEgg, statBulkPlan, focusBulkPlan, nextMilestone, combatForecast, focusForFast, petFx } from './engine.js';
import { getSprite, getHero, getPet, petIcon, iconInfo, PAL, hexA, SET_COLOR } from './sprites.js';
import { ensureBounty, bountyStatus, bountyText } from './bounty.js';
import { todayStr, restedPending, runningFast } from '../logic.js';
import { AW, PAD, AH, HERO, FOE, mk, sceneFor, zoneOf, enemyKind, enemyName, isElite, traitLine, glow, hash, drawAtmosphere } from './scene.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (n) => { n = Math.round(n); if (n < 10000) return String(n); const u = ['k', 'M', 'B', 'T', 'Q']; let i = -1; let v = n; while (v >= 1000 && i < 4) { v /= 1000; i++; } return (v < 100 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v)) + u[i]; };
const pct = (x) => `${Math.round(x * 1000) / 10}%`;
const SLOT_NAME = { weapon: 'Weapon', armour: 'Armour', boots: 'Boots' }, STAT_NAME = { atk: 'Attack', hp: 'Health', spd: 'Speed' };

/* ---------- HTML ---------- */
const statVal = (g, stat, lv) => { const h = heroStats({ ...g, stats: { ...g.stats, [stat]: lv } }); return stat === 'spd' ? `${h.spd.toFixed(2)}/s` : h[stat] < 100 ? h[stat].toFixed(1) : fmt(h[stat]); };   // a decimal under 100, so small gear gains show
const spdMaxed = (g) => CONFIG.spd.base + CONFIG.spd.per * g.stats.spd >= CONFIG.spd.max;
let buyMode = 1; // 1 | 10 | 'max'
export const getBuyMode = () => buyMode;
export function setBuyMode(mode) { buyMode = mode === 'max' ? 'max' : (Number(mode) === 10 ? 10 : 1); }
let towerSub = 'hero'; // 'hero' | 'gear' | 'focus' | 'pets'
export const getTowerSub = () => towerSub;
export function setTowerSub(id) { if (['hero', 'gear', 'focus', 'pets'].includes(id)) towerSub = id; }
const buyModeBar = () => `<div class="tw-bulk" role="radiogroup" aria-label="Upgrade buy amount">${[[1, '×1'], [10, '×10'], ['max', 'Max']].map(([m, l]) => `<button class="${buyMode === m ? 'on' : ''}" role="radio" aria-checked="${buyMode === m}" data-act="buyMode" data-mode="${m}">${l}</button>`).join('')}</div>`;
const GL = { sweat: '&#9889;', focus: '&#9670;', souls: '&#10022;' };
const btnTxt = (max, gl, cost, count = 1) => max ? 'Max' : `${count > 1 ? `<span class="tw-bc">+${count}</span> ` : ''}<span aria-hidden="true">${GL[gl]}</span> ${fmt(cost)}`;
function statParts(g, stat) {
  const lv = g.stats[stat], max = stat === 'spd' && spdMaxed(g);
  const plan = statBulkPlan(g, stat, buyMode), n = plan.count || 1, cost = plan.cost;
  const off = max || plan.count <= 0 || g.sweat < cost;
  const ms = stat !== 'spd' ? nextMilestone(lv) : null;
  const msHtml = ms ? `<span class="tw-ms" title="Every ${CONFIG.milestoneEvery} levels multiplies ${STAT_NAME[stat]} by ${ms.mult}×">${ms.away} to ×${ms.mult}</span>` : '';
  return { cost, off, main: `<div class="tw-nm">${STAT_NAME[stat]} <span class="tw-lv">Lv ${lv}</span>${msHtml}</div><div class="tw-sub tnum">${statVal(g, stat, lv)}${max ? ' (max base)' : ` &rarr; ${statVal(g, stat, lv + n)}`}</div>`,
    label: max ? `${STAT_NAME[stat]} is at max level` : `Upgrade ${STAT_NAME[stat]}${n > 1 ? ` by ${n}` : ''} to level ${lv + n} for ${cost} Sweat`, txt: btnTxt(max, 'sweat', cost, buyMode === 1 ? 1 : plan.count) };
}
function statRow(g, stat) {
  const p = statParts(g, stat);
  return `<div class="tw-row" data-row="stat:${stat}"><div class="tw-main">${p.main}</div>
    <button class="btn sm tw-buy tnum" data-act="buyStat" data-stat="${stat}" data-cost="${p.cost}" aria-label="${esc(p.label)}" ${p.off ? 'disabled' : ''}>${p.txt}</button></div>`;
}
const RCOL = { common: 'var(--muted)', rare: 'var(--blue-text)', epic: 'var(--purple-text)' };
export { statVal };
export const AFF_NAME = { lifesteal: 'Lifesteal', thorns: 'Thorns', critdmg: 'Crit damage', boss: 'Boss slayer', swift: 'Swift', guard: 'Guard', ward: 'Zone ward', train: 'Training' };
const AFF_DESC = { lifesteal: 'Heal {v} of damage dealt', thorns: 'Reflect {v} of damage taken', critdmg: '+{v} crit damage', boss: '+{v} damage to bosses', swift: '+{v} speed', guard: '{v} less damage taken', ward: '+{v} damage on floors with an enemy trait', train: '+{v} Sweat from sessions (30% max)' };
const affDesc = (a) => AFF_DESC[a.id].replace('{v}', pct(a.v));
const chips = (it) => (it.aff || []).map((a) => `<span class="tw-chip">${AFF_NAME[a.id]} ${pct(a.v)}</span>`).join('');
const pw = (it) => Math.round(power(it) * 10) / 10;
// ---- gear sets: name, colour dot, bonus text ----
const setName = (it) => (it && it.set && CONFIG.sets[it.set] ? CONFIG.sets[it.set].name : '');
const FX_TXT = { atk: (v) => `+${pct(v)} Attack`, hp: (v) => `+${pct(v)} Health`, spd: (v) => `+${pct(v)} Speed`, crit: (v) => `+${pct(v)} crit chance`, timer: (v) => `+${pct(v)} boss timer`, lifesteal: (v) => `${pct(v)} lifesteal`, thorns: (v) => `${pct(v)} thorns`, critdmg: (v) => `+${pct(v)} crit damage`, boss: (v) => `+${pct(v)} boss damage`, guard: (v) => `${pct(v)} less damage taken`, ward: (v) => `+${pct(v)} damage on trait floors`, train: (v) => `+${pct(v)} Sweat from sessions`, swift: (v) => `+${pct(v)} Speed` };
export const fxText = (fx) => Object.entries(fx).map(([k, v]) => FX_TXT[k](v)).join(', ');
const setDot = (id) => `<i class="tw-sd" style="background:${PAL[SET_COLOR[id]]}" aria-hidden="true"></i>`;
const setTag = (id) => `<span class="tw-set">${setDot(id)}${esc(CONFIG.sets[id].name)}</span>`;
// 'Set 1/3 to 2/3: gains +10% Attack' lines for a swap that changes a set's count
const setGain = (id, from, to) => { const d = CONFIG.sets[id], out = []; for (const [n, fx, nm] of [[2, d.two, '2 piece'], [3, d.three, '3 piece']]) { if (from < n && to >= n) out.push([1, `${nm}: ${fxText(fx)}`]); if (from >= n && to < n) out.push([-1, `${nm}: ${fxText(fx)}`]); } return out; };
const itemName = (it) => `Tier ${it.tier} ${it.rarity}${it.lvl ? ` +${it.lvl}` : ''}`;
const itemLabel = (it) => `${itemName(it)}${setName(it) ? `, ${setName(it)} set piece` : ''}, power ${pw(it)}, +${pct(it.bonus)} ${STAT_NAME[SLOT_STAT[it.slot]]}${it.aff && it.aff.length ? ', ' + it.aff.map((a) => `${AFF_NAME[a.id]} ${pct(a.v)}`).join(', ') : ''}${it.lock ? ', locked' : ''}`;
export function gearHtml(g) {
  const rows = SLOTS.map((s) => { const it = g.gear[s];
    return `<button class="tw-row tw-gear" data-slot="${s}" data-act="gearSheet" aria-label="${esc(`${SLOT_NAME[s]}: ${it ? itemLabel(it) : 'empty'}. Opens the forge and stash`)}"><div class="tw-main"><div class="tw-nm">${SLOT_NAME[s]}${it ? ` <span class="tw-lv" style="color:${RCOL[it.rarity]}">${esc(itemName(it))}${it.lock ? ' &middot; locked' : ''}</span>` : ''}</div>
      <div class="tw-sub" style="color:${it ? RCOL[it.rarity] : 'var(--muted)'}">${it ? `+${pct(it.bonus)} ${STAT_NAME[SLOT_STAT[s]]} &middot; Power ${pw(it)}` : 'Empty. Bosses drop gear.'}</div>${it && it.aff.length ? `<div class="tw-chips">${chips(it)}</div>` : ''}</div><span class="tw-go" aria-hidden="true">&rsaquo;</span></button>`; }).join('');
  const as = activeSets(g), srows = as.length ? as.map((x) => { const d = CONFIG.sets[x.id];
    return `<div class="tw-row tw-setrow"><div class="tw-main"><div class="tw-nm">${setTag(x.id)} <span class="tw-lv">${x.n}/3 worn</span></div><div class="tw-sub ${x.two ? 'on' : ''}">2 pieces: ${fxText(d.two)}${x.two ? ' (on)' : ''}</div><div class="tw-sub ${x.three ? 'on' : ''}">3 pieces: ${fxText(d.three)}${x.three ? ' (on) and a coloured trim on your hero' : ''}</div></div></div>`; }).join('')
    : `<div class="tw-row tw-setrow"><div class="tw-sub">No set pieces worn. Level up a move in real life to earn its gear set.</div></div>`;
  return rows + srows + `<div class="tw-row tw-stashline"><div class="tw-sub">Stash ${g.stash.length}/${stashMax(g)}. Tap a slot to forge, lock or swap from the stash.</div>
    <button class="btn sm soft tw-buy" data-act="invSheet" aria-label="Open inventory: ${g.stash.length + SLOTS.filter((s) => g.gear[s]).length} items, try them on the hero">Inventory</button></div>`;
}
// The gear bottom sheet (app.js shows it): equipped item, forge, lock and the stash for one slot. msg is a short result line read out by VoiceOver.
// hl names the row the last forge changed ('aff0'..., 'add', 'upgrade', 'temper'); it flashes once.
export function gearSheet(g, slot, msg = '', id = null, hl = '') {
  const it = id != null ? findItem(g, id) : g.gear[slot], cur = g.gear[slot], st = g.stash.filter((x) => x.slot === slot && x !== it), fb = (c, off, label, txt) => `<button class="btn sm tw-buy tnum" ${c} aria-label="${esc(label)}" ${off ? 'disabled' : ''}>${txt}</button>`;
  const act = (a, extra = '') => `data-act="forge" data-slot="${slot}" data-fa="${a}" ${id != null ? `data-id="${id}" ` : ''}${extra}`;
  const cost = (a) => forgeCost(g, a, it), row = (k) => `tw-row${hl === k ? ' tw-flash' : ''}`;
  const fbtn = (a, i, label, blockTxt) => { const bl = forgeBlock(it, a, i); return fb(act(a, `data-i="${i}"`), !!bl || g.focus < cost(a), bl ? `${label}: ${bl}` : g.focus < cost(a) ? `${label} costs ${cost(a)} Focus, you have ${Math.floor(g.focus)}` : `${label} for ${cost(a)} Focus`, bl ? esc(blockTxt || bl) : btnTxt(false, 'focus', cost(a))); };
  let body = `<p class="tw-fh tnum" aria-label="Focus ${Math.floor(g.focus)}">Focus <b><span aria-hidden="true">&#9670;</span> ${fmt(g.focus)}</b></p><p class="small muted tw-msg" role="status" aria-live="polite">${esc(msg)}</p>`;
  if (!it) body += `<div class="tw-card"><div class="tw-row"><div class="tw-sub">Empty slot. Bosses drop gear.${st.length ? ' Equip one from the stash below.' : ''}</div></div></div>`;
  else {
    if (it !== cur) body += `<p class="small muted">This item is in the stash. Your stats change only once you equip it.</p>`;
    const g2 = it.aff.map((a, i) => `<div class="${row(`aff${i}`)}"><div class="tw-main"><div class="tw-nm">${AFF_NAME[a.id]} <span class="tw-lv">${pct(a.v)}</span></div><div class="tw-sub">${esc(affDesc(a))}</div></div>${fbtn('reroll', i, `Reroll ${AFF_NAME[a.id]}`)}</div>`).join('');
    body += `<div class="tw-card"><div class="${row(hl === 'upgrade' || hl === 'temper' ? hl : 'item')}"><div class="tw-main"><div class="tw-nm" style="color:${RCOL[it.rarity]}">${esc(itemName(it))} ${SLOT_NAME[slot].toLowerCase()}</div><div class="tw-sub">+${pct(it.bonus)} ${STAT_NAME[SLOT_STAT[slot]]} &middot; Power ${pw(it)}</div></div>
      <button class="btn sm soft tw-buy" data-act="lockItem" data-id="${it.id}" aria-pressed="${it.lock}" aria-label="${it.lock ? 'Unlock' : 'Lock'} this ${SLOT_NAME[slot].toLowerCase()}. Locked items are never replaced by drops">${it.lock ? 'Locked' : 'Lock'}</button></div>${g2 || '<div class="tw-row"><div class="tw-sub">No affixes yet.</div></div>'}</div>
      <h4 class="tw-h4">Forge</h4><div class="tw-card">
      <div class="${row('add')}"><div class="tw-main"><div class="tw-nm">Add an affix</div><div class="tw-sub">One extra, once per item (up to ${CONFIG.maxAffix[it.rarity] + 1})</div></div>${fbtn('add', 0, 'Add an affix', it.added ? 'Done' : 'Full')}</div>
      <div class="${row('upgrade')}"><div class="tw-main"><div class="tw-nm">Upgrade rarity</div><div class="tw-sub">${it.rarity === 'epic' ? 'Already epic' : `To ${it.rarity === 'common' ? 'rare' : 'epic'}: bigger bonus and a new affix`}</div></div>${fbtn('upgrade', 0, 'Upgrade rarity', 'Max')}</div>
      <div class="${row('temper')}"><div class="tw-main"><div class="tw-nm">Temper <span class="tw-lv">Lv ${it.lvl || 0}</span></div><div class="tw-sub">+${Math.round(CONFIG.forge.temperPct * 100)}% base bonus each time, no limit</div></div>${fbtn('temper', 0, 'Temper')}</div></div>`;
  }
  body += `<h4 class="tw-h4">Stash <span class="tw-lv">${g.stash.length}/${stashMax(g)} in all</span></h4><div class="tw-card">` + (st.length ? st.map((x) => { const d = Math.round((power(x) - power(cur)) * 10) / 10;
    return `<div class="tw-row"><div class="tw-main"><div class="tw-nm" style="color:${RCOL[x.rarity]}">${esc(itemName(x))} <span class="tw-lv">Power ${pw(x)}${cur ? ` (${d >= 0 ? '+' : ''}${d})` : ''}</span></div><div class="tw-chips">${chips(x) || '<span class="tw-sub">No affixes</span>'}</div></div>
      <div class="tw-btns"><button class="btn sm soft" data-act="lockItem" data-id="${x.id}" aria-pressed="${x.lock}" aria-label="${x.lock ? 'Unlock' : 'Lock'} stashed ${esc(itemLabel(x))}">${x.lock ? 'Locked' : 'Lock'}</button>
      <button class="btn sm" data-act="equipItem" data-id="${x.id}" aria-label="${cur && cur.lock ? `Cannot equip, the equipped ${SLOT_NAME[slot].toLowerCase()} is locked` : `Equip ${esc(itemLabel(x))}`}" ${cur && cur.lock ? 'disabled' : ''}>Equip</button></div></div>`; }).join('') : '<div class="tw-row"><div class="tw-sub">Nothing stashed for this slot. Worse drops wait here (oldest scrapped for Sweat when full).</div></div>') + '</div>';
  return { title: SLOT_NAME[slot], body };
}
/* ---------- inventory: the bottom sheet with the hero preview, item grid, compare panel and try-on ---------- */
const KIND = { sword: 'short sword', longsword: 'longsword', axe: 'axe', spear: 'spear', greatsword: 'greatsword', tunic: 'tunic', vest: 'leather vest', chain: 'chainmail', plate: 'plate armour', cape: 'caped plate armour', cloth: 'cloth boots', leather: 'leather boots', iron: 'iron greaves' };
const lookKey = (it) => (it && (it.look || lookOf(it))) || '';
export const kindOf = (it) => KIND[lookKey(it).split('.')[1]] || SLOT_NAME[it.slot].toLowerCase();
export const tileLabel = (it, equipped) => `Tier ${it.tier} ${it.rarity} ${kindOf(it)}${setName(it) ? `, ${setName(it)} set piece` : ''}${it.lvl ? ` +${it.lvl}` : ''}, power ${pw(it)}${equipped ? ', equipped' : ''}${it.lock ? ', locked' : ''}`;
export const INV_TABS = [['all', 'All'], ['weapon', 'Weapon'], ['armour', 'Armour'], ['boots', 'Boots']], INV_SORTS = [['power', 'Power'], ['rarity', 'Rarity'], ['newest', 'Newest']];
export const newInv = (slot = 'all') => ({ type: 'inv', slot, sort: 'power', sel: null, msg: '', order: null });
const LOCK_SVG = '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M7 10V8a5 5 0 0 1 10 0v2h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V8a3 3 0 0 0-6 0z"/></svg>';
const SHORT = { 'short sword': 'Short sword', longsword: 'Longsword', axe: 'Axe', spear: 'Spear', greatsword: 'Greatsword', tunic: 'Tunic', 'leather vest': 'Vest', chainmail: 'Chainmail', 'plate armour': 'Plate', 'caped plate armour': 'Caped plate', 'cloth boots': 'Cloth', 'leather boots': 'Leather', 'iron greaves': 'Greaves' };
const icon = (look) => { const c = iconInfo(look); return `<img class="inv-ic" alt="" width="${c.w * c.s}" height="${c.h * c.s}" src="${c.url}">`; };
const tileHtml = ({ it, equipped }, sel) => `<button class="inv-tile r-${it.rarity}${sel ? ' on' : ''}" data-act="invSel" data-id="${it.id}" aria-pressed="${sel}" aria-label="${esc(tileLabel(it, equipped))}">
  <span class="inv-bd" aria-hidden="true">${equipped ? '<i class="inv-eq">Equipped</i>' : ''}${it.lock ? `<i class="inv-lk">${LOCK_SVG}</i>` : ''}</span>
  <span class="inv-ib">${icon(lookKey(it))}</span><span class="inv-t" aria-hidden="true">Tier ${it.tier}</span><span class="inv-k" aria-hidden="true">${esc(SHORT[kindOf(it)] || '')}</span>${it.set ? `<span class="inv-sp" aria-hidden="true">${setDot(it.set)}${esc(setName(it))}</span>` : ''}</button>`;
const slotCount = (g, sl) => inventory(g, sl).length;
// the looks the preview wears: what is equipped, with the selected item tried on over its slot
export const gearLooks = (g, tryOn = null) => { const l = SLOTS.map((s) => lookKey(tryOn && tryOn.slot === s ? tryOn : g.gear[s])), c = setCounts(g, tryOn), full = SET_IDS.find((id) => c[id] === 3); return full ? [...l, full] : l; };   // a 4th entry: the set whose 3 piece trim the hero wears
const STAT_FMT = { atk: (v) => fmt(v), hp: (v) => fmt(v), spd: (v) => `${v.toFixed(2)}/s` };
const dTxt = (d, unit = (v) => String(v), eps = 0.05) => Math.abs(d) < eps ? '<span class="inv-d">no change</span>' : `<span class="inv-d ${d > 0 ? 'up' : 'dn'}"><span aria-hidden="true">${d > 0 ? '+' : '-'}${unit(Math.abs(d))}</span><span class="sr">${d > 0 ? 'up' : 'down'} ${unit(Math.abs(d))}</span></span>`;
export function cmpHtml(g, ui) {
  const it = ui.sel != null ? findItem(g, ui.sel) : null, msg = ui.msg ? `<p class="inv-msg">${esc(ui.msg)}</p>` : '';
  if (!it) { const h = heroStats(g); return `${msg}<div class="inv-nm">Your hero</div><div class="inv-ln">Attack <b class="tnum">${fmt(h.atk)}</b></div><div class="inv-ln">Health <b class="tnum">${fmt(h.hp)}</b></div><div class="inv-ln">Speed <b class="tnum">${h.spd.toFixed(2)}/s</b></div><p class="inv-hint">Tap an item to compare it and try it on.</p>`; }
  const c = compareItem(g, it), nm = STAT_NAME[c.stat], f = STAT_FMT[c.stat];
  const pl = c.same ? `Power <b class="tnum">${pw(it)}</b> <span class="inv-d">worn now</span>` : `Power <b class="tnum">${pw(it)}</b> ${dTxt(c.dPower)}<span class="inv-vs">${c.cur ? `equipped is ${pw(c.cur)}` : 'slot is empty'}</span>`;
  const sl = c.same ? `${nm} <b class="tnum">${f(c.after)}</b>` : `${nm} <b class="tnum">${f(c.before)} &rarr; ${f(c.after)}</b> ${dTxt(c.dStat, (v) => c.stat === 'spd' ? v.toFixed(2) : fmt(v), c.stat === 'spd' ? 0.005 : 0.5)}`;
  const sn = it.set ? `<div class="inv-ln">${setTag(it.set)} <b class="tnum">${setCounts(g)[it.set] || 0}/3${c.same ? '' : ` &rarr; ${setCounts(g, it)[it.set] || 0}/3`}</b></div>` : '';
  const sg = c.sets.flatMap((x) => setGain(x.id, x.from, x.to).map(([d, t]) => `<div class="inv-ln inv-sc"><span class="inv-d ${d > 0 ? 'up' : 'dn'}"><span aria-hidden="true">${d > 0 ? '+' : '-'}</span><span class="sr">${d > 0 ? 'gains' : 'loses'}</span> ${esc(CONFIG.sets[x.id].name)} ${esc(t)}</span></div>`)).join('');
  return `${msg}<div class="inv-nm" style="color:${RCOL[it.rarity]}">${esc(itemName(it))} ${esc(setName(it))} ${esc(kindOf(it))}${c.same ? '' : ' <span class="inv-try">Trying on</span>'}</div><div class="inv-ln">${pl}</div><div class="inv-ln">${sl}</div>${sn}${sg}${it.aff.length ? `<div class="tw-chips">${chips(it)}</div>` : '<div class="inv-hint">No affixes.</div>'}`;
}
// the three buttons under the preview: label, text, disabled, pressed
export function invActs(g, ui) {
  const it = ui.sel != null ? findItem(g, ui.sel) : null, none = 'Select an item first';
  if (!it) return [{ k: 'invEquip', txt: 'Equip', off: true, label: `Equip. ${none}` }, { k: 'invLock', txt: 'Lock', off: true, label: `Lock. ${none}` }, { k: 'invForge', txt: 'Forge', off: true, label: `Forge. ${none}` }];
  const cur = g.gear[it.slot], eq = cur === it, nm = `${itemName(it)} ${kindOf(it)}`;
  return [
    { k: 'invEquip', txt: eq ? 'Equipped' : 'Equip', off: eq || !!(cur && cur.lock), label: eq ? `${nm} is already equipped` : cur && cur.lock ? `Cannot equip, the equipped ${SLOT_NAME[it.slot].toLowerCase()} is locked` : `Equip ${nm}` },
    { k: 'invLock', txt: it.lock ? 'Unlock' : 'Lock', off: false, pressed: it.lock, label: `${it.lock ? 'Unlock' : 'Lock'} ${nm}. Locked items are never replaced by drops` },
    { k: 'invForge', txt: 'Forge', off: false, label: `Forge ${nm}: open the forge for this item` }];
}
const actHtml = (a) => `<button class="btn sm ${a.k === 'invEquip' ? '' : 'soft'}" data-act="${a.k}" data-inv-act="${a.k}" ${a.pressed !== undefined ? `aria-pressed="${a.pressed}"` : ''} aria-label="${esc(a.label)}" ${a.off ? 'disabled' : ''}>${a.txt}</button>`;
// The grid order is fixed when the sheet opens or the sort changes, so forging or equipping never moves a tile. New items go last.
const invList = (g, ui) => { const l = inventory(g, ui.slot, ui.sort); if (!ui.order) ui.order = inventory(g, 'all', ui.sort).map((x) => x.it.id);
  const ix = (x) => { const i = ui.order.indexOf(x.it.id); return i < 0 ? Infinity : i; }; return l.sort((a, b) => ix(a) - ix(b)); };
const gridHtml = (g, ui) => { const l = invList(g, ui); return l.length ? l.map((x) => tileHtml(x, x.it.id === ui.sel)).join('') : `<p class="inv-empty">No ${ui.slot === 'all' ? '' : SLOT_NAME[ui.slot].toLowerCase() + ' '}items yet. Bosses drop gear.</p>`; };
const prevLabel = (g, ui) => { const it = ui.sel != null ? findItem(g, ui.sel) : null, w = SLOTS.map((s) => (it && it.slot === s ? it : g.gear[s])).filter(Boolean); return `Your hero wearing ${w.length ? w.map((x) => `${x.rarity} ${kindOf(x)}`).join(', ') : 'no gear'}${it && g.gear[it.slot] !== it ? `. Trying on ${kindOf(it)}` : ''}`; };
export function invSheet(g, ui) {
  const it = ui.sel != null ? findItem(g, ui.sel) : null; if (!it) ui.sel = null;
  const body = `<div class="inv-top"><div class="inv-prev"><canvas id="inv-prev" role="img" aria-label="${esc(prevLabel(g, ui))}"></canvas></div>
      <div class="inv-cmp" id="inv-cmp" role="status" aria-live="polite" aria-atomic="true">${cmpHtml(g, ui)}</div></div>
    <div class="inv-acts" id="inv-acts">${invActs(g, ui).map(actHtml).join('')}</div>
    <div class="inv-bar"><div class="inv-tabs" role="tablist" aria-label="Item slot">${INV_TABS.map(([k, n]) => `<button class="inv-tab${ui.slot === k ? ' on' : ''}" role="tab" aria-selected="${ui.slot === k}" aria-controls="inv-grid" data-act="invTab" data-slot="${k}" aria-label="${n}, ${slotCount(g, k)} item${slotCount(g, k) === 1 ? '' : 's'}">${n}</button>`).join('')}</div>
      <label class="inv-sort"><select data-change="invSort" aria-label="Sort items by">${INV_SORTS.map(([k, n]) => `<option value="${k}" ${ui.sort === k ? 'selected' : ''}>&#8645; ${n}</option>`).join('')}</select></label></div>
    <div class="inv-grid" id="inv-grid" role="tabpanel" aria-label="Items">${gridHtml(g, ui)}</div>`;
  return { title: 'Inventory', body };
}
// Patch the open inventory in place after a tap: tiles, tabs, compare panel, buttons and the preview. Nothing is rebuilt, so the preview canvas keeps running and focus stays put.
export function invPatch(state, ui) {
  const g = ensureGame(state), root = document.getElementById('inv-grid'); if (!root) return;
  if (ui.sel != null && !findItem(g, ui.sel)) ui.sel = null;
  const fo = document.activeElement, fid = fo && root.contains(fo) ? fo.dataset.id : null;
  for (const b of document.querySelectorAll('.inv-tab')) { const on = b.dataset.slot === ui.slot; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); const n = slotCount(g, b.dataset.slot), nm = INV_TABS.find((t) => t[0] === b.dataset.slot)[1], lb = `${nm}, ${n} item${n === 1 ? '' : 's'}`; if (b.getAttribute('aria-label') !== lb) b.setAttribute('aria-label', lb); }
  const sort = document.querySelector('[data-change="invSort"]'); if (sort && sort.value !== ui.sort) sort.value = ui.sort;
  const gh = gridHtml(g, ui), key = JSON.stringify([ui.slot, ui.sort, ui.sel, invList(g, ui).map((x) => [x.it.id, x.it.lock, x.equipped, x.it.rarity, x.it.lvl])]);
  if (root.dataset.key !== key) { root.dataset.key = key; root.innerHTML = gh; if (fid) { const t = root.querySelector(`[data-id="${fid}"]`); if (t) t.focus({ preventScroll: true }); } }
  const cmp = document.getElementById('inv-cmp'), ch = cmpHtml(g, ui); if (cmp && cmp.innerHTML !== ch) cmp.innerHTML = ch;
  const acts = invActs(g, ui); document.querySelectorAll('[data-inv-act]').forEach((b, i) => { const a = acts[i]; if (b.textContent !== a.txt) b.textContent = a.txt; b.disabled = a.off; b.setAttribute('aria-label', a.label); if (a.pressed !== undefined) b.setAttribute('aria-pressed', a.pressed); });
  const pv = document.getElementById('inv-prev'), pl = prevLabel(g, ui); if (pv && pv.getAttribute('aria-label') !== pl) pv.setAttribute('aria-label', pl);
  if (IV) { IV.key = ''; invDraw(IV, Date.now()); }
}
// The preview: the hero at x4 on a stone tile, idle breathing and an occasional swing so the weapon shows. Reduced motion draws one still frame (and again when the look changes).
let IV = null;
const PW = 36, PH = 32;   // preview size in art pixels: the 32 x 28 hero with a little floor around it
export function unmountInv() { if (!IV) return; cancelAnimationFrame(IV.raf); IV = null; }
export function mountInv(state, ui) {
  unmountInv(); const cv = document.getElementById('inv-prev'); if (!cv) return;
  const dpr = window.devicePixelRatio || 1, sc = Math.max(1, Math.round(4 * dpr)), rm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  cv.width = PW * sc; cv.height = PH * sc; cv.style.width = PW * sc / dpr + 'px'; cv.style.height = PH * sc / dpr + 'px';
  const v = IV = { state, ui, cv, ctx: cv.getContext('2d'), sc, rm, raf: 0, key: '', t0: Date.now() };
  invDraw(v, v.t0);
  if (!rm) { const loop = () => { if (IV !== v) return; v.raf = requestAnimationFrame(loop); invDraw(v, Date.now()); }; v.raf = requestAnimationFrame(loop); }
}
function invDraw(v, now) {
  const g = ensureGame(v.state), it = v.ui.sel != null ? findItem(g, v.ui.sel) : null, t = (now - v.t0) % 3200;
  const f = v.rm ? 'idleA' : t < 2700 ? (Math.floor(t / 500) % 2 ? 'idleB' : 'idleA') : t < 2800 ? 'windup' : t < 2990 ? 'strike' : 'idleA', looks = gearLooks(g, it), key = f + '|' + looks.join('|');
  if (key === v.key) return; v.key = key;
  const { ctx, sc } = v, W = PW * sc, H = PH * sc, ox = 2, oy = 2; ctx.imageSmoothingEnabled = false;
  const ell = (cx, cy, rx, ry) => { for (let d = -ry; d <= ry; d++) { const h = Math.round(rx * Math.sqrt(1 - (d / (ry + 0.5)) ** 2)); ctx.fillRect((cx - h) * sc, (cy + d) * sc, 2 * h * sc, sc); } };
  ctx.fillStyle = PAL.coolD; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = PAL.coolM; ell(ox + 10, oy + 26, 13, 4); ctx.fillStyle = PAL.coolL; ell(ox + 10, oy + 25, 11, 2);   // stone floor tile
  ctx.fillStyle = hexA(PAL.ink, 0.4); ell(ox + 10, oy + 27, 9, 2);   // shadow
  ctx.drawImage(getHero(f, looks).img, ox * sc, oy * sc, 32 * sc, 28 * sc);
}
// 'Equipped Tier 5 epic axe. Attack 25 to 31.' Call it before equip(), since it reads the stats as they are now.
export function equipMsg(g, it) { const c = compareItem(g, it), f = STAT_FMT[c.stat]; return `Equipped ${itemName(it)} ${kindOf(it)}. ${STAT_NAME[c.stat]} ${f(c.before)} to ${f(c.after)}.`; }
// Tap on the battle canvas: true if it landed on the hero. Uses the same whole-number scaling as blit().
export function heroHit(cv, ev) {
  const dpr = window.devicePixelRatio || 1, r = cv.getBoundingClientRect(), bw = Math.max(1, Math.round(cv.clientWidth * dpr)), s = Math.max(1, Math.ceil(bw / (AW + 2 * PAD))), ox = Math.floor((bw - (AW + 2 * PAD) * s) / 2);
  const ax = ((ev.clientX - r.left) * dpr - ox) / s, ay = (ev.clientY - r.top) * dpr / s;
  return Math.abs(ax - HERO[0]) <= 20 && ay >= HERO[1] - 36 && ay <= HERO[1] + 6;
}

const FOCUS_ROWS = [['endurance', 'Stamina', (g) => `+10% Sweat from training (now +${g.focusUp.endurance * Math.round(CONFIG.staminaPer * 100)}%)`], ['precision', 'Precision', (g) => `+2% crit (now ${pct(heroStats(g).crit)})`], ['luck', 'Luck', (g) => `+2% epic drops (now ${pct(CONFIG.rarity.epic.p + CONFIG.luckPer * g.focusUp.luck)})`]];
// The newer ones: name, effect per level, and a 'now' text. Locked ones (need = boss floor) show as a dimmed row until that boss falls.
const FU = CONFIG.focusUp, fx = (g, k) => g.focusUp[k] * FU[k].per, pp = (k) => Math.round(FU[k].per * 100);
FOCUS_ROWS.push(
  ['iron', 'Iron Skin', (g) => `-${pp('iron')}% damage taken (now -${Math.round(fx(g, 'iron') * 100)}%)`], ['hands', 'Quick Hands', (g) => `+${pp('hands')}% speed (now +${Math.round(fx(g, 'hands') * 100)}%)`],
  ['warlord', "Warlord's Edge", (g) => `+${pp('warlord')}% damage to bosses (now +${Math.round(fx(g, 'warlord') * 100)}%)`], ['breath', 'Second Breath', (g) => `+${pp('breath')}% lifesteal (now +${Math.round(fx(g, 'breath') * 100)}%)`],
  ['thorn', 'Thornmail', (g) => `+${pp('thorn')}% thorns (now +${Math.round(fx(g, 'thorn') * 100)}%)`], ['mastery', 'Forge Mastery', (g) => `-${pp('mastery')}% forge cost (now -${Math.round(fx(g, 'mastery') * 100)}%)`],
  ['sense', 'Treasure Sense', (g) => `+${pp('sense')}% chance a boss drop is one tier higher (now ${Math.round(fx(g, 'sense') * 100)}%)`], ['ring', 'Key Ring', (g) => `+${FU.ring.per} key cap (now ${keyCap(g)})`],
  ['overkill', 'Overkill', (g) => `+${pp('overkill')}% crit damage (now x${Math.round(heroStats(g).critMult * 100) / 100})${heroStats(g).crit > 0 ? '' : '. No effect until you have crit chance: buy Precision first'}`], ['dilation', 'Time Dilation', (g) => `+${FU.dilation.per} s boss timer (now ${Math.round(bossTimer(g))} s)`],
  ['ascendant', 'Ascendant', (g) => `+${FU.ascendant.per} soul per ascension (now +${fx(g, 'ascendant')})`],
  ['fortify', 'Fortify', (g) => `+${pp('fortify')}% Health (now +${Math.round(fx(g, 'fortify') * 100)}%)`], ['keen', 'Keen Edge', (g) => `+${pp('keen')}% Attack (now +${Math.round(fx(g, 'keen') * 100)}%)`],
  ['gilded', 'Gilded Keys', (g) => `+${pp('gilded')}% chance a paid session gives 1 extra key (now ${Math.round(Math.min(FU.gilded.cap, fx(g, 'gilded')) * 100)}%)`], ['echo', 'Echo', (g) => `+${pp('echo')}% chance a boss drops a second item (now ${Math.round(Math.min(FU.echo.cap, fx(g, 'echo')) * 100)}%, at most ${Math.round(FU.echo.cap * 100)}%)`]
);
const FOCUS_NAME = Object.fromEntries(FOCUS_ROWS.map((r) => [r[0], r[1]]));
export const focusUnlockTxt = (id) => `Beat the floor ${FU[id].need} boss to unlock`;
// What the section shows: every open upgrade, then the next 2 locked ones (in unlock order). The rest stay hidden.
const FOCUS_LOCKS = 2;
function focusShown(g) { const open = FOCUS_ROWS.filter((r) => focusOpen(g, r[0])), locked = FOCUS_ROWS.filter((r) => !focusOpen(g, r[0])).slice(0, FOCUS_LOCKS); return { open, locked, sig: open.map((r) => r[0]).join() + '|' + locked.map((r) => r[0]).join() }; }
// At the current max with a higher cap coming: say when. At the final max: just Max.
export const capNote = (g, id) => { const n = focusNextCap(g, id); return n ? `Max for now. Rises to ${n.max} at the floor ${n.floor} boss` : ''; };
export const capLine = (g) => { const f = nextCapFloor(g); return f ? `Next cap raise: floor ${f} boss (+${Math.round(CONFIG.capPct * 100)}% max levels)` : 'All level caps raised'; };
function focusParts(g, [id, nm, desc]) {
  const lv = g.focusUp[id], mx = focusMax(g, id), max = lv >= mx, note = max ? capNote(g, id) : '';
  const plan = focusBulkPlan(g, id, buyMode), n = plan.count || 1, cost = max ? 0 : plan.cost;
  const off = max || plan.count <= 0 || g.focus < cost;
  return { cost, off, main: `<div class="tw-nm">${nm} <span class="tw-lv">Lv ${lv}/${mx}</span></div><div class="tw-sub">${desc(g)}</div>${note ? `<div class="tw-sub tw-capnote">${esc(note)}</div>` : ''}`,
    label: max ? `${nm} is at max level${note ? `. ${note}` : ''}` : `Upgrade ${nm}${n > 1 ? ` by ${n}` : ''} to level ${lv + n} for ${cost} Focus`, txt: btnTxt(max, 'focus', cost, buyMode === 1 ? 1 : plan.count),
    row: `${nm}, level ${lv} of ${mx}. ${desc(g)}${note ? `. ${note}` : ''}` };
}
function focusRow(g, row) {
  const id = row[0], p = focusParts(g, row);
  return `<div class="tw-row" data-row="up:${id}" role="group" aria-label="${esc(p.row)}"><div class="tw-main">${p.main}</div>
    <button class="btn sm tw-buy tnum" data-act="buyFocus" data-up="${id}" data-fcost="${p.cost}" aria-label="${esc(p.label)}" ${p.off ? 'disabled' : ''}>${p.txt}</button></div>`;
}
const lockedRow = ([id, nm]) => `<div class="tw-row tw-lock" data-row="lock:${id}" role="group" aria-label="${esc(`Locked. ${focusUnlockTxt(id)} ${nm}`)}"><div class="tw-main" aria-hidden="true"><div class="tw-nm"><span class="tw-pad">&#128274;</span> ${focusUnlockTxt(id)}: ${esc(nm)}</div></div></div>`;
const capLineHtml = (g) => `<p class="small muted tw-capline" id="tw-capline" role="note" aria-label="${esc(capLine(g))}">${esc(capLine(g))}</p>`;
const focusHtml = (g) => { const f = focusShown(g); return f.open.map((r) => focusRow(g, r)).join('') + f.locked.map(lockedRow).join(''); };
// Soul tree: each row shows the effect now and next, like the stat rows.
const TAL = {
  might: ['Might', (v) => `+${Math.round(v * 100)}% Attack`, 0.08], vigour: ['Vigour', (v) => `+${Math.round(v * 100)}% Health`, 0.08],
  head: ['Head start', (v) => `Start on floor ${1 + v}`, 5], wind: ['Second wind', (v) => `+${v} s boss timer`, 15],
  prospector: ['Prospector', (v) => `+${Math.round(v * 100)}% Sweat from sessions`, 0.10], hoarder: ['Hoarder', (v) => `${CONFIG.stash + v} stash slots`, 1],
  fortune: ['Fortune', (v) => `+${Math.round(v * 100)}% epic drops`, 0.02], ancestral: ['Ancestral forge', (v) => `-${Math.round(v * 100)}% forge cost`, 0.05]
};
function talentParts(g, k) {
  const [nm, fx] = TAL[k], d = CONFIG.talents[k], lv = g.talents[k], max = lv >= d.max, cost = max ? 0 : talentCost(k, lv), per = d.per;
  return { cost, off: max || soulsLeft(g) < cost, main: `<div class="tw-nm">${nm} <span class="tw-lv">Lv ${lv}/${d.max}</span></div><div class="tw-sub">${fx(lv * per)}${max ? '' : ` &rarr; ${fx((lv + 1) * per)}`}</div>`,
    label: max ? `${nm} is at max level` : `Upgrade ${nm} to level ${lv + 1} for ${cost} Souls`, txt: btnTxt(max, 'souls', cost) };
}
const talentRow = (g, k) => { const p = talentParts(g, k);
  return `<div class="tw-row" data-row="tal:${k}"><div class="tw-main">${p.main}</div><button class="btn sm tw-buy tnum" data-act="buyTalent" data-talent="${k}" aria-label="${esc(p.label)}" ${p.off ? 'disabled' : ''}>${p.txt}</button></div>`; };
function respecParts(g) {
  const ok = canRespec(g);
  return { cost: 0, off: !ok, main: `<div class="tw-nm">Refund all talents</div><div class="tw-sub">${g.respecUsed ? 'Used this ascension. Comes back when you ascend' : g.soulsSpent ? 'Free, once each ascension' : 'Nothing to refund yet'}</div>`,
    label: ok ? `Refund all ${g.soulsSpent} spent Souls for free, once per ascension` : g.respecUsed ? 'Refund used this ascension' : 'Nothing to refund', txt: 'Refund' };
}
const respecRow = (g) => { const p = respecParts(g);
  return `<div class="tw-row" data-row="respec"><div class="tw-main">${p.main}</div><button class="btn sm soft tw-buy" data-act="respec" aria-label="${esc(p.label)}" ${p.off ? 'disabled' : ''}>${p.txt}</button></div>`; };
// ---- weekly bounty card ----
const longDay = (d) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).toLocaleDateString('en-AU', { weekday: 'long' }); };
export function bountyHtml(state) {
  const st = bountyStatus(state, todayStr()); if (!st) return '';
  const b = st.b, g = ensureGame(state), p = Math.round(100 * st.now / st.target);
  const sub = st.claimed ? 'Claimed. A new bounty arrives on Monday.' : st.claimable ? (st.last ? 'Done. Claim it before today ends.' : 'Done. Open your chest.') : `${st.now} of ${st.target} done. Ends ${longDay(st.endsOn)}.`;
  return `<div class="tw-row tw-bounty"><div class="tw-main"><div class="tw-nm">${esc(bountyText(b))}</div><div class="tw-sub tnum">${esc(sub)}</div>
    <div class="tw-prog" role="progressbar" aria-label="${esc(`Bounty progress: ${st.now} of ${st.target}`)}" aria-valuemin="0" aria-valuemax="${st.target}" aria-valuenow="${st.now}"><i style="width:${p}%"></i></div>
    <div class="tw-sub">Chest: a rare or better item (tier ${tierNow(g)}) and 1 boss key.</div></div>
    <button class="btn sm tw-buy" data-act="claimBounty" aria-label="${esc(st.claimed ? 'Bounty already claimed' : st.claimable ? `Claim the bounty chest: ${bountyText(b)}` : `Claim, not finished yet: ${st.now} of ${st.target}`)}" ${st.claimable ? '' : 'disabled'}>${st.claimed ? 'Claimed' : 'Claim'}</button></div>`;
}
/* ---------- pets ---------- */
const petImg = (id, sc = 0) => { const c = petIcon(id), k = sc || c.s; return `<img class="pt-ic" alt="" width="${c.w * k}" height="${c.h * k}" src="${c.url}">`; };
const aOrAn = (nm) => (/^[aeiou]/i.test(nm) ? 'An' : 'A') + ' ' + nm;
const barHtml = (label, now, max) => `<div class="tw-prog" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${now}"><i style="width:${Math.round(100 * now / max)}%"></i></div>`;
function petRow(g, id, on) {
  const o = g.pets.owned[id], nm = petName(id), max = o.lv >= CONFIG.pets.maxLv, fx = petText(id, o.lv);
  const bar = on ? (max ? barHtml(`${nm} experience: max level`, 1, 1) : barHtml(`${nm} experience: ${o.xp} of ${petNeed(o.lv)}`, o.xp, petNeed(o.lv))) : '';
  return `<div class="tw-row tw-pet" role="group" aria-label="${esc(`${nm}, level ${o.lv}${max ? ', max level' : ''}${on ? ', active' : ''}. ${fx}`)}"><span class="pt-box" aria-hidden="true">${petImg(id)}</span>
    <div class="tw-main"><div class="tw-nm">${esc(nm)} <span class="tw-lv">Lv ${o.lv}${max ? ' (max)' : ''}</span></div>${bar}<div class="tw-sub">${esc(fx)}${on && !max ? ` &middot; ${o.xp}/${petNeed(o.lv)} XP` : ''}</div></div>
    <button class="btn sm ${on ? 'soft ' : ''}tw-buy" data-act="setPet" data-id="${id}" aria-label="${on ? `${esc(nm)} is your active pet` : `Make ${esc(nm)} your active pet`}" ${on ? 'disabled' : ''}>${on ? 'Active' : 'Choose'}</button></div>`;
}
function eggRow(e) {
  const C = CONFIG.pets, ready = eggReady(e), t = ready ? 'An egg is ready to hatch' : `Egg: ${e.warm} of ${C.need} fasting hours`;
  return `<div class="tw-row tw-pet" role="group" aria-label="${esc(t)}"><span class="pt-box" aria-hidden="true">${petImg(ready ? 'crack' : 'egg')}</span>
    <div class="tw-main"><div class="tw-nm">${ready ? 'Egg: ready to hatch' : esc(t)}</div>${ready ? '' : barHtml(`Egg warmth: ${e.warm} of ${C.need} fasting hours`, e.warm, C.need)}</div>
    ${ready ? '<button class="btn sm tw-buy" data-act="hatchEgg" aria-label="Hatch the egg that is ready">Hatch</button>' : ''}</div>`;
}
export function petsHtml(g) {
  const p = g.pets, C = CONFIG.pets, act = activePet(g), n = sessionsToEgg(g);
  const rows = (act ? [petRow(g, act, true)] : []).concat(p.eggs.map(eggRow), PET_IDS.filter((id) => p.owned[id] && id !== act).map((id) => petRow(g, id, false)));
  return rows.join('') + `<div class="tw-row tw-petnote"><div class="tw-sub">Every ${C.every} sessions lays an egg. Fasting hours hatch it. Your active pet grows from fasts and sessions. Next egg in ${n} session${n === 1 ? '' : 's'}.${p.eggs.length >= C.maxEggs ? ' Your nest is full, so the next egg becomes XP.' : ''}</div></div>`;
}
// The hatch sheet: the new pet big with a pop-in, what it does, and Make active. A duplicate gives its XP to the pet you already have.
export function petSheet(g, ui) {
  const id = ui.species, nm = petName(id), o = g.pets.owned[id], on = activePet(g) === id; if (!o) return { title: 'Pet', body: '<p class="small muted">That pet is gone.</p>' };
  const head = ui.dupe ? `Another ${esc(nm)}. Yours gained ${CONFIG.pets.dupeXp} XP.${ui.up ? ` It reached Lv ${o.lv}.` : ''}` : `${aOrAn(esc(nm))} hatched!`;
  return { title: ui.dupe ? 'Egg hatched' : 'New pet', body: `<div class="pt-hatch"><div class="pt-big"><span class="pt-pop">${petImg(id, 8)}</span></div><p class="pt-msg" role="status" aria-live="polite">${head}</p>
    <p class="small muted">Lv ${o.lv}: ${esc(petText(id, o.lv))}. Grows from fasting hours and sessions while active.</p>
    <div class="pt-btns">${on ? '<button class="btn soft" disabled aria-label="This is your active pet">Active pet</button>' : `<button class="btn" data-act="makeActive" data-id="${id}" aria-label="Make ${esc(nm)} your active pet">Make active</button>`}<button class="btn soft" data-act="closeSheet" aria-label="Close">Done</button></div></div>` };
}
const WAIT_TXT = 'Waiting at the boss door. Train to earn a key.';
export function awayHtml(a) {
  if (!a) return '';
  const hrs = a.seconds >= 3600 ? `${Math.round(a.seconds / 360) / 10} h` : `${Math.round(a.seconds / 60)} min`;
  const best = a.best ? ` Best drop: ${esc(a.best.rarity)} ${esc(SLOT_NAME[a.best.slot].toLowerCase())}, +${pct(a.best.bonus)}${a.best.power ? `, power ${Math.round(a.best.power * 10) / 10}` : ''}${a.best.equipped ? ' (equipped)' : ' (in the stash)'}.` : '';
  return `<div class="note tw-away"><h3>While you were away</h3><p>${hrs}${a.capped ? ' (the most it can count)' : ''}: your hero climbed ${a.floors} floor${a.floors === 1 ? '' : 's'} to floor ${a.to} and beat ${a.bosses} boss${a.bosses === 1 ? '' : 'es'}${a.focus ? ` (+${a.focus} Focus)` : ''}.${best}${a.capsUp ? ` ${CAPS_TXT}.` : ''}${unlockNames(a.unlocked).length ? ` New Focus upgrade${a.unlocked.length > 1 ? 's' : ''}: ${esc(unlockNames(a.unlocked).join(', '))}.` : ''}${a.waiting ? ` ${WAIT_TXT}` : ''}</p></div>`;
}
export const keysLabel = (n) => `${n} boss key${n === 1 ? '' : 's'}`;
const badgeText = (g) => {
  const z = zoneOf(g.floor).name, k = CONFIG.bossEvery - (g.floor % CONFIG.bossEvery), gr = g.grit >= 0.005 ? Math.round(g.grit * 100) : 0;
  const kc = `<span class="bk" role="img" aria-label="${keysLabel(g.keys)}"><span aria-hidden="true">&#128273;</span> ${g.keys}</span>`, door = atDoor(g);
  return `${kc}<span class="bl">${z} &middot; Floor ${g.floor} &middot; ${isBoss(g.floor) ? (door ? 'Boss door' : 'Boss') : `boss in ${k}`}${gr ? ` &middot; Grit +${gr}%` : ''}</span><span class="bs">${z} &middot; F${g.floor} &middot; ${isBoss(g.floor) ? (door ? 'door' : 'boss') : `boss ${k}`}${gr ? ` &middot; +${gr}%` : ''}</span>`;
};
// Narrow screens (or a long zone name) get the short text.
function fitBadge(b) {
  b.classList.remove('sm'); const box = b.parentElement;
  if (box && (box.clientWidth < 340 || b.scrollWidth > b.clientWidth + 1)) b.classList.add('sm');
}
// 'Crypt, floor 34: your hero fights a ghost. Crypt: enemies regenerate. Burst damage helps.'
export function canvasLabel(g) {
  const n = enemyName(g.floor, isBoss(g.floor)), who = isBoss(g.floor) ? `the ${n}` : `${/^[aeiou]/.test(n) ? 'an' : 'a'} ${n}`, pet = activePet(g), pn = pet ? `, with their ${petName(pet)} beside them` : '';
  if (atDoor(g)) return `${zoneOf(g.floor).name}, floor ${g.floor}: your hero waits at the closed door of ${who}${pn}. Train to earn a boss key.`;
  return `${zoneOf(g.floor).name}, floor ${g.floor}: your hero fights ${who}${pn}. ${traitLine(g.floor)}`;
}
export function telemetryHtml(g) {
  const cf = combatForecast(g, g.floor);
  const dpsTxt = cf.dps > 0 ? (cf.dps < 100 ? cf.dps.toFixed(1) : fmt(cf.dps)) : '0';
  const ttkTxt = isFinite(cf.t) ? `${cf.t.toFixed(1)}s` : '—';
  const cls = cf.status === 'win' ? 'ok' : cf.status === 'door' ? 'wait' : 'warn';
  return `<div class="tw-tele-item"><span class="tw-tele-k">DPS</span><b class="tnum">${dpsTxt}</b></div>
    <div class="tw-tele-item"><span class="tw-tele-k">${cf.enemy.boss ? 'TTK / Timer' : 'TTK'}</span><b class="tnum">${ttkTxt}${cf.enemy.boss ? ` / ${Math.round(cf.timer)}s` : ''}</b></div>
    <div class="tw-tele-hint ${cls}">${esc(cf.hint)}</div>`;
}
function fastSynHtml(state, g) {
  const run = runningFast(state); if (!run) return '';
  const hrs = Math.max(0, (Date.now() - new Date(run.start)) / 3.6e6);
  const minH = (state.settings && state.settings.fastMinHours) || 12;
  const owl = 1 + (petFx(g).focus || 0);
  const nowFocus = Math.round(focusForFast(hrs, minH) * owl);
  const goalFocus = Math.round(focusForFast(run.goalHours, minH) * owl);
  const msg = nowFocus > 0 ? `Fasting ${Math.floor(hrs)}h: +${nowFocus} Focus ready (${goalFocus} at ${run.goalHours}h goal)` : `Fasting ${Math.floor(hrs)}h / ${minH}h min: +${goalFocus} Focus at ${run.goalHours}h goal`;
  return `<p class="tw-fastsyn" role="status"><span aria-hidden="true">&#9670;</span> ${esc(msg)}</p>`;
}
export function viewTower(state) {
  const g = ensureGame(state); ensureBounty(state);
  const cur = (ic, nm, key, v) => `<div class="tw-cur" role="group" data-twg="${key}" aria-label="${nm} ${Math.round(v)}"><span class="tw-ci" aria-hidden="true">${ic}</span><b class="tnum" data-tw="${key}" aria-hidden="true">${fmt(v)}</b><span aria-hidden="true">${nm}</span></div>`;
  const asc = g.tokens > 0 ? `<div class="section"><h2 class="title">Ascend</h2><div class="note tw-asc"><h3>Ascend token &times;${g.tokens}</h3><p>Reset to floor 1 for <b>+${soulsFor(g)} souls</b> (from floor ${g.runMax}). Souls are spent in the Soul tree and kept forever. Your best gear item and any locked items stay. Other slots and unlocked stash items reset. Stats, Focus upgrades and currencies stay.</p>
    <button class="btn sm" data-act="ascend" data-tw-asc ${canAscend(g) ? '' : 'disabled'}>Ascend</button>${canAscend(g) ? '' : `<p class="small muted" style="margin:8px 0 0">Reach floor ${CONFIG.ascendMinFloor} first. You are at ${g.runMax}.</p>`}</div></div>` : '';
  const subTabs = `<div class="tw-subtabs" role="tablist" aria-label="Tower sections">${[['hero', 'Hero'], ['pets', 'Pets'], ['gear', 'Gear'], ['focus', 'Focus']].map(([k, l]) => `<button role="tab" aria-selected="${towerSub === k}" class="${towerSub === k ? 'on' : ''}" data-act="towerSub" data-sub="${k}">${l}</button>`).join('')}</div>`;
  const pane = (k) => `class="section tw-pane" data-tw-pane="${k}"${towerSub === k ? '' : ' hidden'}`;
  return `<div class="tw-layout"><div class="tw-col-main"><div class="section"><div class="tw-battle"><div class="tw-badge tnum" id="tw-badge">${badgeText(g)}</div><canvas id="tw-canvas" role="img" data-act="heroTap" aria-label="${esc(canvasLabel(g))}"></canvas><div class="tw-live" id="tw-live" role="status" aria-live="polite"></div></div>
    <p class="tw-trait" id="tw-trait">${esc(traitLine(g.floor))}</p><div class="tw-tele" id="tw-tele">${telemetryHtml(g)}</div><p class="tw-wait" id="tw-wait" ${atDoor(g) ? '' : 'hidden'}>${WAIT_TXT}</p>
    <div id="tw-away">${awayHtml(g.away)}</div>
    <div class="tw-curs">${cur('&#9889;', 'Sweat', 'sweat', g.sweat)}${cur('&#9670;', 'Focus', 'focus', g.focus)}${cur('&#10022;', 'Souls', 'souls', soulsLeft(g))}</div>
    ${restedPending(state, todayStr()) ? `<p class="tw-rested" role="status"><span aria-hidden="true">&#9790;</span> Rested: +${Math.round(CONFIG.restedBonus * 100)}% Sweat on your next session</p>` : ''}${fastSynHtml(state, g)}</div>
  <div class="section"><h2 class="title">Weekly bounty</h2><div class="tw-card" id="tw-bounty">${bountyHtml(state)}</div></div></div>
  <div class="tw-col-side">${subTabs}
  <div ${pane('hero')}><div class="tw-sec-head"><h2 class="title">Hero</h2>${buyModeBar()}</div><div class="tw-card">${['atk', 'hp', 'spd'].map((s) => statRow(g, s)).join('')}</div>${asc}</div>
  <div ${pane('pets')}><h2 class="title">Pets</h2><div class="tw-card" id="tw-pets" data-sig="${esc(JSON.stringify(g.pets))}">${petsHtml(g)}</div><div class="section"><h2 class="title">Soul tree</h2><div class="tw-card" id="tw-souls">${TALENTS.map((k) => talentRow(g, k)).join('')}${respecRow(g)}</div></div></div>
  <div ${pane('gear')}><h2 class="title">Gear</h2><div class="tw-card" id="tw-gear">${gearHtml(g)}</div></div>
  <div ${pane('focus')}><div class="tw-sec-head"><h2 class="title">Focus upgrades</h2>${buyModeBar()}</div>${capLineHtml(g)}<div class="tw-card" id="tw-focus" data-sig="${focusShown(g).sig}">${focusHtml(g)}</div><p class="small muted tw-note">Spend Focus on the Forge too: tap a gear slot above. Beating a boss for the first time can unlock more upgrades.</p></div>
  <details class="tw-how-det"><summary>How you earn</summary><div class="tw-card tw-how"><p><b><span aria-hidden="true">&#9889;</span> Sweat</b> from training. Full session ${CONFIG.sessionSweat}, minimum day ${CONFIG.minimumSweat}, times your streak bonus (up to &times;${1 + CONFIG.streakStep * CONFIG.streakCap}). Only ${CONFIG.dailyLimit} sessions a day pay, the 2nd half.</p><p><b>&#9889; Bonus</b> level-up +${CONFIG.levelUpSweat} and an Ascend token, new best +${CONFIG.pbSweat}.</p><p><b>&#9670; Focus</b> from fasts that reach your &ldquo;counts after&rdquo; hours: ${CONFIG.focusBase}, plus ${CONFIG.focusPerHour} for each extra hour, up to ${CONFIG.focusCap}. Boss kills also pay Focus (&lceil;floor &times; ${CONFIG.bossFocus}&rceil;).</p><p><b>Weekly bounty</b> a goal for the week from your real training. Claim it for a chest with a rare or better item and a boss key, until the Monday after it ends.</p><p><b>Pets</b> every ${CONFIG.pets.every} sessions lays an egg (you hold up to ${CONFIG.pets.maxEggs}). Each fasting hour warms the first egg, and it hatches at ${CONFIG.pets.need} hours. Your active pet grows from fasts and sessions and gives a bonus.</p><p><b>Gear sets</b> each move has a 3 piece set. Level up that move in real life to get a piece. Wear 2 or 3 pieces for bonuses. <b>Rest days</b> you plan in Settings keep your streak, and the next session after one earns Rested (+${Math.round(CONFIG.restedBonus * 100)}% Sweat).</p><p><b><span aria-hidden="true">&#128273;</span> Boss keys</b> from training: 1 for each session (the first ${CONFIG.dailyLimit} a day, minimum days count) and 1 more for a level-up. A boss needs a key. You hold up to ${CONFIG.keyCap}, and a lost boss fight keeps its key.</p><p><b>&#10022; Souls</b> from ascending, spent on talents. Missed days cost nothing. The hero keeps climbing.</p></div></details></div></div>`;
}

const R = (x, c, X, Y, w, h) => { x.fillStyle = c; x.fillRect(X, Y, w, h); };
// 3x5 pixel digits for damage numbers
const GLYPH = { 0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001001010010', 8: '111101111101111', 9: '111101111001111', k: '101101110101101', M: '101111111101101', '!': '010010010000010', B: '110101110101110', '.': '000000000000010', '-': '000000111000000', K: '101101110101101', O: '111101101101111' };
function text(x, s, X, Y, col = PAL.white, sc = 1) {
  const draw = (ox, oy, c) => { x.fillStyle = c; let cx = X + ox; for (const ch of s) { const gl = GLYPH[ch]; if (gl) for (let i = 0; i < 15; i++) if (gl[i] === '1') x.fillRect(cx + i % 3 * sc, Y + oy + Math.floor(i / 3) * sc, sc, sc); cx += 4 * sc; } };
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) draw(dx, dy, PAL.ink);
  draw(0, 0, col);
}
const textW = (s, sc = 1) => (s.length * 4 - 1) * sc;
function shadow(x, cx, cy, rx, ry) {
  x.fillStyle = hexA(PAL.ink, 0.4);
  for (let d = -ry; d <= ry; d++) { const h = Math.round(rx * Math.sqrt(1 - (d / ry) ** 2)); x.fillRect(cx - h, cy + d, 2 * h, 1); }
}
function bar(x, cx, y, w, f, col, ghost = f) {   // f is the real fill, ghost is the pale recent-damage segment behind it
  R(x, PAL.ink, cx - w / 2 - 1, y - 1, w + 2, 5); R(x, PAL.coolD, cx - w / 2, y, w, 3);
  const fw = Math.max(f > 0.002 ? 1 : 0, Math.round(w * Math.max(0, Math.min(1, f)))), gw = Math.round(w * Math.max(0, Math.min(1, ghost)));
  if (gw > fw) R(x, PAL.goldL, cx - w / 2 + fw, y, gw - fw, 3);
  R(x, col, cx - w / 2, y, fw, 3); R(x, hexA(PAL.white, 0.35), cx - w / 2, y, fw, 1);
}

// The boss door: stone posts and lintel, iron bars, a gold padlock. Drawn over the boss while the hero waits for a key.
function gate(x, cx, by) {
  const w = 32, h = 40, X = cx - w / 2, Y = by - h, mid = Y + 22;
  R(x, PAL.ink, X - 1, Y - 2, w + 2, h + 2);
  R(x, hexA(PAL.coolD, 0.7), X + 3, Y + 3, w - 6, h - 3);
  for (let i = 6; i < w - 5; i += 4) { R(x, PAL.coolM, X + i, Y + 3, 2, h - 3); R(x, PAL.coolL, X + i, Y + 3, 1, h - 3); }
  R(x, PAL.coolM, X + 3, mid, w - 6, 3); R(x, PAL.coolL, X + 3, mid, w - 6, 1);
  R(x, PAL.coolM, X, Y, 3, h); R(x, PAL.coolL, X, Y, 1, h); R(x, PAL.coolM, X + w - 3, Y, 3, h); R(x, PAL.coolD, X + w - 1, Y, 1, h);
  R(x, PAL.coolL, X - 1, Y - 2, w + 2, 4); R(x, PAL.coolM, X - 1, Y + 1, w + 2, 1);
  R(x, PAL.ink, cx - 4, mid - 1, 8, 8); R(x, PAL.goldM, cx - 3, mid, 6, 6); R(x, PAL.goldL, cx - 3, mid, 6, 1); R(x, PAL.woodM, cx - 1, mid + 2, 2, 3);
  R(x, PAL.goldL, cx - 2, mid - 3, 1, 3); R(x, PAL.goldL, cx + 1, mid - 3, 1, 3); R(x, PAL.goldM, cx - 2, mid - 4, 4, 1);
}

/* ---------- live loop ---------- */
let M = null;
const PAINT_MS = 1000 / 20 - 2;   // about 20 fps
const HITSTOP_MS = 80, SHAKE_MS = 240, SHAKE_PX = 2.5;   // live boss kill: freeze, then shake the screen 2 to 3 px
const STRIKE_MS = 190, HURT_MS = 140;   // strike frame length after the windup, and how long the hurt frame shows
const FIGHT = CONFIG.rest * 0.7, KO_AT = FIGHT + 0.15, EASE_MS = 130, GHOST_HOLD = 380, LIFT = { bat: 9, wisp: 6 };   // a lost try: fight for 7 s, hero falls just after, then the rest pause
export const towerMounted = () => !!M;
export function unmountTower() {
  if (!M) return;
  cancelAnimationFrame(M.raf); document.removeEventListener('visibilitychange', M.onVis); if (M.io) M.io.disconnect();
  try { M.save(M.state); } catch (e) { /* ignore */ }
  M = null;
}
const newBar = () => ({ v: 1, from: 1, t0: 0, ghost: 1, hit: -1e9 });
// opts.live: the boss floor to play as the live fight (hit-stop, shake, loot card). opts.tone(ok): the app plays a short tone.
export function mountTower(state, save, opts = {}) {
  unmountTower();
  const cv = document.getElementById('tw-canvas'); if (!cv) return;
  const g = ensureGame(state), now = Date.now();
  const [art, a] = mk(AW + 2 * PAD, AH), ctx = cv.getContext('2d');
  const rm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const m = M = { state, g, save, cv, ctx, art, a, scene: sceneFor(g.floor), rm, raf: 0, floor: g.floor, spawnT: now - 1000, S: null, key: '', hi: 0, fi: 0, hl: 0, fl: 0, lastProg: 0, eb: newBar(), hb: newBar(), down: 0, hLunge: -1e9, fLunge: -1e9, hFlash: -1e9, fFlash: -1e9, floats: [], lastSave: now, lastUi: 0, drawn: 0, vis: true, io: null, gearSig: '', cw: 0, ch: 0, live: opts.live ? { floor: opts.live, done: false } : null, tone: opts.tone || null, freeze: 0, shake: -1e9, msgAt: 0, loot: null };
  const loop = () => { if (M !== m) return; m.raf = requestAnimationFrame(loop); tick(m); };
  m.onVis = () => {
    if (document.visibilityState === 'hidden') {
      cancelAnimationFrame(m.raf); m.raf = 0;
      try { save(state); m.lastSave = Date.now(); } catch (e) { /* ignore */ }
    } else if (M === m && !m.raf) {
      m.raf = requestAnimationFrame(loop);
    }
  };
  document.addEventListener('visibilitychange', m.onVis);
  if (g.away) { g.away = null; try { save(state); } catch (e) { /* ignore */ } }   // the banner shows once
  if (!g.lastTick) g.lastTick = now;
  if ('IntersectionObserver' in window) { m.io = new IntersectionObserver((es) => { const v = es[es.length - 1].isIntersecting; if (v && !m.vis) m.drawn = 0; m.vis = v; }); m.io.observe(cv); }   // no painting while the canvas is off screen
  paint(m, now);
  if (document.visibilityState !== 'hidden') m.raf = requestAnimationFrame(loop);
}
function tick(m) {
  const { g } = m, now = Date.now();
  if (now < m.freeze) { g.lastTick = now; return; }   // hit-stop: the whole fight holds for a beat on the killing blow
  let dt = (now - g.lastTick) / 1000;
  if (dt < 0) { g.lastTick = now; dt = 0; }
  if (dt > 30) {   // phone slept or tab was away: use the offline sim and show the banner
    const away = offlineCatchUp(m.state, now);
    const el = document.getElementById('tw-away'); if (el && away) { el.innerHTML = awayHtml(away); g.away = null; }
    m.key = ''; updateUi(m, now);
  } else if (dt > 0) {
    const s = advance(g, dt); g.lastTick = now;
    if (s.drops.length) { m.lastUi = 0; if (m.live && !m.live.done && s.bosses) { m.live.done = true; showLoot(m, s.drops[s.drops.length - 1], s.unlocked, s.capsUp); } }
  }
  if (now - m.lastSave > 5000) { try { m.save(m.state); } catch (e) { /* ignore */ } m.lastSave = now; }
  if (now - m.lastUi > 1000) updateUi(m, now);
  if (!m.vis || now - m.drawn < (m.rm ? 500 : PAINT_MS)) return;   // sim runs every frame, painting is capped to save battery
  paint(m, now, m.drawn ? Math.min((now - m.drawn) / 1000, 0.25) : 0);
}
// Updates numbers, rows and button states in place, so the canvas and scene are never rebuilt (and VoiceOver keeps its focus).
export function refreshTowerUi(state) {
  const g = ensureGame(state);
  for (const [k, nm] of [['sweat', 'Sweat'], ['focus', 'Focus'], ['souls', 'Souls']]) {
    const v = k === 'souls' ? soulsLeft(g) : g[k], e = document.querySelector(`[data-tw="${k}"]`), t = fmt(v); if (e && e.textContent !== t) e.textContent = t;
    const gp = document.querySelector(`[data-twg="${k}"]`), l = `${nm} ${Math.round(v)}`; if (gp && gp.getAttribute('aria-label') !== l) gp.setAttribute('aria-label', l);
  }
  const patch = (key, p) => {
    const row = document.querySelector(`[data-row="${key}"]`); if (!row) return;
    const main = row.querySelector('.tw-main'), b = row.querySelector('.tw-buy');
    if (main.innerHTML !== p.main) main.innerHTML = p.main;
    if (b.innerHTML !== p.txt) b.innerHTML = p.txt;
    if (b.getAttribute('aria-label') !== p.label) b.setAttribute('aria-label', p.label);
    if (p.row && row.getAttribute('aria-label') !== p.row) row.setAttribute('aria-label', p.row);
    b.dataset.cost = p.cost; b.dataset.fcost = p.cost; b.disabled = p.off;
  };
  for (const st of ['atk', 'hp', 'spd']) patch('stat:' + st, statParts(g, st));
  const fe = document.getElementById('tw-focus'), fs = focusShown(g).sig;
  if (fe && fe.dataset.sig !== fs) { const had = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.up; fe.dataset.sig = fs; fe.innerHTML = focusHtml(g); if (had) { const b = fe.querySelector(`[data-up="${had}"]`); if (b) b.focus({ preventScroll: true }); } }   // a boss opened or moved a row
  const cl = document.getElementById('tw-capline'); if (cl && cl.textContent !== capLine(g)) { cl.textContent = capLine(g); cl.setAttribute('aria-label', capLine(g)); }
  for (const r of focusShown(g).open) patch('up:' + r[0], focusParts(g, r));
  for (const k of TALENTS) patch('tal:' + k, talentParts(g, k));
  patch('respec', respecParts(g));
  document.querySelectorAll('[data-tw-asc]').forEach((e) => { e.disabled = !canAscend(g); });
  const be = document.getElementById('tw-bounty'); if (be) { const bh = bountyHtml(state); if (be.dataset.sig !== bh) { be.dataset.sig = bh; be.innerHTML = bh; } }
  const pe = document.getElementById('tw-pets'), ps = JSON.stringify(g.pets);
  if (pe && pe.dataset.sig !== ps) { const fo = document.activeElement, key = fo && pe.contains(fo) && fo.dataset ? [fo.dataset.act, fo.dataset.id] : null; pe.dataset.sig = ps; pe.innerHTML = petsHtml(g); if (key) { const b = [...pe.querySelectorAll('[data-act]')].find((x) => x.dataset.act === key[0] && x.dataset.id === key[1] && !x.disabled) || pe.querySelector(`[data-act="${key[0]}"]:not([disabled])`); if (b) b.focus({ preventScroll: true }); } }
  const ge = document.getElementById('tw-gear'), gs = JSON.stringify([g.gear, g.stash.length, stashMax(g)]); if (ge && ge.dataset.sig !== gs) { ge.dataset.sig = gs; ge.innerHTML = gearHtml(g); }
  const te = document.getElementById('tw-tele'); if (te) { const th = telemetryHtml(g); if (te.innerHTML !== th) te.innerHTML = th; }
  document.querySelectorAll('.tw-bulk button').forEach((b) => { const on = String(buyMode) === b.dataset.mode; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
  document.querySelectorAll('.tw-subtabs button').forEach((b) => { const on = towerSub === b.dataset.sub; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  document.querySelectorAll('[data-tw-pane]').forEach((p) => { p.hidden = p.dataset.twPane !== towerSub; });
}
function updateUi(m, now) {
  const { g } = m; m.lastUi = now;
  refreshTowerUi(m.state);
  const b = document.getElementById('tw-badge'); if (b) { const t = badgeText(g); if (b.innerHTML !== t) b.innerHTML = t; fitBadge(b); }
  const lb = canvasLabel(g); if (m.cv.getAttribute('aria-label') !== lb) m.cv.setAttribute('aria-label', lb);
  const tl = document.getElementById('tw-trait'), tt = traitLine(g.floor); if (tl && tl.textContent !== tt) tl.textContent = tt;
  const wt = document.getElementById('tw-wait'); if (wt) wt.hidden = !atDoor(g);
  if (m.msgAt && now - m.msgAt > 10000) closeLoot();   // the lost-fight note fades after 10 s
}
// The loot card and the lost-fight note live in #tw-live over the canvas.
const R_HEX = { common: PAL.steelL, rare: PAL.blueL, epic: PAL.purL };
export function closeLoot() { const el = document.getElementById('tw-live'); if (el) el.innerHTML = ''; if (M) { M.msgAt = 0; M.loot = null; } }
const unlockNames = (ids) => (ids || []).map((id) => FOCUS_NAME[id]).filter(Boolean);
const CAPS_TXT = `Focus caps raised: max levels +${Math.round(CONFIG.capPct * 100)}%`;
export const unlockHtml = (ids, capsUp = false) => { const n = unlockNames(ids), l = (t) => `<div class="tw-sub tw-lkey tw-lunlock"><span aria-hidden="true">&#128275;</span> ${t}</div>`; return (capsUp ? l(esc(CAPS_TXT)) : '') + (n.length ? l(`New Focus upgrade${n.length > 1 ? 's' : ''}: ${esc(n.join(', '))}`) : ''); };
export function lootHtml(g, rec, kicker = 'Boss down', extra = '') {
  const it = rec, cur = g.gear[it.slot], stashed = !it.equipped && !!findItem(g, it.id), off = !stashed || !!(cur && cur.lock);
  return `<div class="tw-loot" role="group" aria-label="${esc(`${kicker === 'Boss down' ? 'Boss loot' : kicker}: ${itemLabel(it)}, ${it.equipped ? 'equipped' : stashed ? 'in the stash' : 'scrapped'}`)}"><div class="tw-lk">${esc(kicker)}</div>
    <div class="tw-lr"><span class="tw-li" style="border-color:${R_HEX[it.rarity]}">${icon(lookKey(it))}</span><div class="tw-lm"><div class="tw-ln" style="color:${R_HEX[it.rarity]}">${esc(itemName(it))} ${esc(setName(it))} ${esc(kindOf(it))}</div><div class="tw-lp">${it.rarity}${it.set ? ` &middot; ${esc(setName(it))} set` : ''} &middot; Power ${pw(it)} &middot; +${pct(it.bonus)} ${STAT_NAME[SLOT_STAT[it.slot]]}</div></div></div>
    <div class="tw-chips">${chips(it) || '<span class="tw-sub">No traits</span>'}</div>${extra}
    <div class="tw-lb"><button class="btn sm" data-act="lootEquip" data-id="${it.id}" aria-label="${off ? (it.equipped ? 'Already equipped' : cur && cur.lock ? 'Cannot equip, the equipped item is locked' : 'Cannot equip') : `Equip ${esc(itemLabel(it))}`}" ${off ? 'disabled' : ''}>${it.equipped ? 'Equipped' : 'Equip'}</button><button class="btn sm soft" data-act="lootKeep" aria-label="Keep it and close">Keep</button></div></div>`;
}
function showLoot(m, rec, unlocked = [], capsUp = false) {
  const el = document.getElementById('tw-live'); if (!el) return;
  m.loot = rec; el.innerHTML = lootHtml(m.g, rec, 'Boss down', unlockHtml(unlocked, capsUp));
  const b = el.querySelector('button:not([disabled])'); if (b) b.focus({ preventScroll: true });
  if (m.tone) m.tone(true);
}
// The chest from a claimed bounty uses the same loot card, over the battle canvas.
export function showChest(g, rec, keys) {
  const el = document.getElementById('tw-live'); if (!el) return;
  el.innerHTML = lootHtml(g, rec, 'Bounty chest', keys > 0 ? `<div class="tw-sub tw-lkey"><span aria-hidden="true">&#128273;</span> +${keys} boss key</div>` : '<div class="tw-sub tw-lkey">Boss keys are full</div>');
  if (M) { M.loot = rec; M.msgAt = 0; }
  const b = el.querySelector('button:not([disabled])'); if (b) b.focus({ preventScroll: true });
}
function showLost(m) {
  const el = document.getElementById('tw-live'); if (!el) return;
  el.innerHTML = '<div class="tw-lose">Not this time. Upgrade and try again. Your key is kept for this boss.</div>'; m.msgAt = Date.now();
  if (m.tone) m.tone(false);
}

/* ---------- the visual fight: discrete hits that add up to what the sim says ---------- */
// Every hit is an event. A won fight has round(t x speed) hero hits, the last one landing at the kill, and the foe hits once a second. Damage per hit is split from the real totals
// (crits weigh double, picked by a hash so a floor always plays the same). A lost try plays 7 s of real-rate hits scaled to the real totals, then the hero falls.
export function schedule(f, floor) {
  const h = f.hero, e = f.enemy, S = { win: f.win, hero: [], foe: [], ko: f.win ? null : KO_AT }, cm = h.critMult || 2, net = Math.max(0, f.net ?? e.atk), timer = f.timer || CONFIG.bossTimer;
  const win = f.win, span = win ? f.t : FIGHT, N = Math.max(1, Math.round(span * h.spd));
  const w = Array.from({ length: N }, (_, k) => (hash(floor * 131 + k, 17) < h.crit ? cm : 1)), sw = w.reduce((p, q) => p + q, 0);
  const tl = win ? f.t : f.late ? timer : isFinite(f.tDie) ? f.tDie : timer, dealt = win ? e.hp : Math.max(0, f.dps) * tl;   // sim seconds the fight really ran, and the damage done in them
  for (let k = 0; k < N; k++) S.hero.push({ t: span * (k + 1) / N, d: dealt * w[k] / sw, c: w[k] > 1 });
  const M = win ? Math.floor(f.t + 1e-9) : Math.floor(FIGHT), share = win ? 1 : f.late || !isFinite(f.tDie) ? Math.min(0.9, net * tl / h.hp) : 1;
  for (let j = 1; j <= M; j++) S.foe.push({ t: win ? j : FIGHT * j / M, d: win ? net : h.hp * share / M });
  return S;
}
const shown = (b, now, rm) => (rm ? b.v : b.from + (b.v - b.from) * Math.min(1, (now - b.t0) / EASE_MS) * (2 - Math.min(1, (now - b.t0) / EASE_MS)));   // ease out
function drop(b, d, now, quiet) {
  const cur = shown(b, now, quiet); b.from = cur; b.v = Math.max(0, b.v - d); b.t0 = quiet ? -1e9 : now; b.hit = now;
  if (quiet) { b.from = b.v; b.ghost = b.v; } else b.ghost = Math.max(b.ghost, cur);
}
function sync(m, f, now, dt) {
  const { g } = m, p = g.prog, fx = !m.rm, h = f.hero, e = f.enemy;
  const key = [g.floor, f.win, f.late, f.t.toFixed(3), h.spd, h.atk, h.hp, h.crit].join('|');
  if (key !== m.key || p + 0.01 < m.lastProg || now - m.drawn > 1500 || !m.S) {   // new floor, new try, a bought upgrade or a long gap: rebuild and catch up quietly
    m.key = key; m.S = schedule(f, g.floor); m.hi = m.fi = m.hl = m.fl = 0; m.down = 0; m.eb = newBar(); m.hb = newBar(); m.floats = [];
    if (m.floor !== g.floor) { m.floor = g.floor; m.spawnT = now; m.scene = sceneFor(g.floor); }
  }
  m.lastProg = p;
  const S = m.S, stale = (t) => !fx || t < p - 0.35;
  while (m.hl < S.hero.length && S.hero[m.hl].t - 0.1 <= p) { if (fx && !stale(S.hero[m.hl].t)) m.hLunge = now; m.hl++; }
  while (m.fl < S.foe.length && S.foe[m.fl].t - 0.11 <= p) { if (fx && !stale(S.foe[m.fl].t)) m.fLunge = now; m.fl++; }
  while (m.hi < S.hero.length && S.hero[m.hi].t <= p) {
    const k = S.hero[m.hi++], q = stale(k.t); drop(m.eb, k.d / e.hp, now, q);
    if (!q && m.live && !m.live.done && e.boss && f.win && g.floor === m.live.floor && m.hi === S.hero.length) { m.freeze = now + HITSTOP_MS; m.shake = now; }   // the killing blow of the live fight
    if (!q) { m.fFlash = now; if (m.floats.length < 10) m.floats.push({ s: fmt(k.d) + (k.c ? '!' : ''), x: FOE[0] + Math.round(Math.random() * 10 - 5), y: FOE[1] - (e.boss ? 46 : 40), t: now, c: k.c ? PAL.goldL : PAL.white, sc: k.c ? 2 : 1 }); }
  }
  while (m.fi < S.foe.length && S.foe[m.fi].t <= p) {
    const k = S.foe[m.fi++], q = stale(k.t); drop(m.hb, k.d / h.hp, now, q);
    if (!q) { m.hFlash = now; if (m.floats.length < 10) m.floats.push({ s: fmt(k.d), x: HERO[0] + Math.round(Math.random() * 8 - 4), y: HERO[1] - 42, t: now, c: PAL.redL, sc: 1 }); }
  }
  if (S.ko !== null && p >= S.ko && !m.down) {   // knocked down
    m.down = fx && p - S.ko < 0.35 ? now : now - 1000; drop(m.hb, 1, now, !fx || p - S.ko > 0.35);
    if (fx && p - S.ko < 0.35) m.floats.push({ s: 'KO', x: HERO[0], y: HERO[1] - 42, t: now, c: PAL.redL, sc: 1 });
    if (m.live && !m.live.done && e.boss && g.floor === m.live.floor) { m.live.done = true; showLost(m); }
  }
  for (const b of [m.eb, m.hb]) {   // the ghost holds a moment after a hit, then catches up
    const cur = shown(b, now, m.rm);
    if (m.rm || now - b.hit > GHOST_HOLD) b.ghost = m.rm ? cur : Math.max(cur, b.ghost - dt * 0.9); else b.ghost = Math.max(b.ghost, cur);
  }
}
function flicker(m, now) {
  const a = m.a;
  for (const l of m.scene.lights) { const n = (Math.sin(now / 90 + l.x * 1.7) + Math.sin(now / 53 + l.x * 0.6) + 2) / 4; glow(a, l, 0.02 + 0.13 * n * n); }
}
function paint(m, now, dt = 0) {
  const { g, a } = m, f = fight(g, g.floor), e = f.enemy, boss = e.boss, elite = !boss && isElite(g.floor), kind = enemyKind(g.floor, boss);
  sync(m, f, now, dt);
  const fx = !m.rm, p = g.prog, win = f.win;
  a.imageSmoothingEnabled = false;
  a.drawImage(m.scene.canvas, 0, 0);
  if (fx) { flicker(m, now); drawAtmosphere(a, g.floor, now, m.rm); }
  const dying = win && p >= f.t, alive = win ? p < f.t + 0.5 : true;
  const spawn = Math.min(1, (now - m.spawnT) / 350), eA = fx ? (dying ? Math.max(0, 1 - (p - f.t) / 0.5) : 1) * spawn : (dying ? 0 : 1);
  const door = atDoor(g), down = !!m.down, walking = win && dying && fx;
  const bobH = walking && !down ? (Math.floor(now / 120) % 2) : 0;   // the walk after a kill: a 1 px hop
  // frames: idle breathes at about 2 fps; each scheduled hit plays windup then strike; being hit shows hurt; KO and death show down. Reduced motion: idle A only, plus down.
  const idle = fx && Math.floor(now / 500) % 2 ? 'idleB' : 'idleA';
  const act = (t0, wind) => { const t = now - t0; return !fx || t < 0 ? null : t < wind ? 'windup' : t < wind + STRIKE_MS ? 'strike' : null; };
  const ha = act(m.hLunge, 100), fa = act(m.fLunge, 110), hHurt = fx && now - m.hFlash < HURT_MS, fHurt = fx && now - m.fFlash < HURT_MS;
  const hf = down ? 'down' : hHurt ? 'hurt' : walking ? 'idleA' : ha || idle, ef = dying && fx ? 'down' : fHurt ? 'hurt' : fa || idle;
  const hs = getHero(hf, gearLooks(g)), es = getSprite(kind, ef, elite), ep = es.pad || 0;
  const hStep = hf === 'strike' ? 2 : hf === 'windup' ? -1 : 0, fStep = ef === 'strike' ? -2 : ef === 'windup' ? 1 : 0;   // the small step that goes with each frame
  const lift = dying ? 0 : (LIFT[kind] || 0) + (LIFT[kind] && fx ? Math.round(Math.sin(now / 260) * 2) : 0);
  shadow(a, HERO[0], HERO[1] + 1, 9, 3);
  const pid = activePet(g);
  if (pid) {   // the active pet stands behind and left of the hero: 2 frame idle bob, a small hop as the enemy falls. Reduced motion: frame A, no hop
    const pk = fx && dying ? Math.min(1, (p - f.t) / 0.5) : 0, pf = getPet(pid, fx && Math.floor((now + 250) / 500) % 2 ? 1 : 0), pcx = HERO[0] - 16;
    shadow(a, pcx, HERO[1] + 1, 6, 2); a.drawImage(pf.img, Math.round(pcx - pf.px), HERO[1] + 2 - pf.h - Math.round(Math.sin(pk * Math.PI) * 4));
  }
  if (alive && eA > 0) shadow(a, FOE[0], FOE[1] + 1, boss ? 13 : 9, boss ? 4 : 3);
  const hx = Math.round(HERO[0] - hs.px + hStep), hy = HERO[1] - hs.h + 3 - bobH, hurt = fx && now - m.hFlash < 80;
  if (down) { a.globalAlpha = 0.85; a.drawImage(hs.img, hx, hy); } else a.drawImage(hurt ? hs.flash : hs.img, hx, hy);
  a.globalAlpha = 1;
  const ex = Math.round(FOE[0] - es.px + fStep), ey = FOE[1] - es.h + 3 - lift;
  if (alive && eA > 0) { a.globalAlpha = eA; a.drawImage(fx && now - m.fFlash < 80 ? es.flash : es.img, ex - ep, ey - ep); a.globalAlpha = 1; }
  if (door) gate(a, FOE[0], FOE[1] + 2);   // closed gate in front of the boss while the hero has no key
  // bars: they only move on hits
  if (!down) bar(a, HERO[0], hy + hs.top - 5, 20, shown(m.hb, now, m.rm), PAL.greenM, m.hb.ghost);
  if (!door && alive && eA > 0.5) bar(a, FOE[0], Math.max(4, ey + es.top - 5), boss ? 28 : 20, shown(m.eb, now, m.rm), PAL.redM, m.eb.ghost);
  // floating numbers
  m.floats = m.floats.filter((fo) => now - fo.t < 900);
  for (const fo of m.floats) { const age = (now - fo.t) / 900; a.globalAlpha = age > 0.7 ? 1 - (age - 0.7) / 0.3 : 1; text(a, fo.s, Math.round(fo.x - textW(fo.s, fo.sc) / 2), Math.round(fo.y - 16 * (1 - (1 - age) ** 2)), fo.c, fo.sc); }
  a.globalAlpha = 1;
  blit(m); m.drawn = now;
}

// Scale the art buffer up by a whole number, centred and cropped at the sides, crisp on any pixel ratio.
function blit(m) {
  const { cv, ctx } = m, dpr = window.devicePixelRatio || 1, w = cv.clientWidth, bw = Math.max(1, Math.round(w * dpr));
  const s = Math.max(1, Math.ceil(bw / (AW + 2 * PAD))), bh = AH * s, ch = bh / dpr + 'px';
  if (cv.style.height !== ch) cv.style.height = ch;
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
  ctx.imageSmoothingEnabled = false;
  const ox = Math.floor((bw - (AW + 2 * PAD) * s) / 2), sk = !m.rm && Date.now() - m.shake < SHAKE_MS, sx = sk ? Math.round((Math.random() * 2 - 1) * SHAKE_PX * dpr) : 0, sy = sk ? Math.round((Math.random() * 2 - 1) * SHAKE_PX * dpr) : 0;
  ctx.fillStyle = PAL.ink; ctx.fillRect(0, 0, bw, bh);
  ctx.drawImage(m.art, 0, 0, AW + 2 * PAD, AH, ox + sx, sy, (AW + 2 * PAD) * s, bh);
}
