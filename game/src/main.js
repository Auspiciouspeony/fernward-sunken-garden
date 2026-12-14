// FERNWARD — screens, input, animation and save data. The rules live in
// engine.js; this file turns clicks and keys into engine calls and engine
// events back into particles, floaters and sound.

import { MAPS, ROSTER, BOONS, ABILITIES, CLASSES, TIPS } from './data.js';
import {
  makeBattle, current, reachable, attackTilesFrom, threatTiles, forecast,
  basicAttack, useAbility, abilityTargets, advanceTurn, startActivation,
  planAction, executePlan, starsFor, unitAt, dist, key, pushLog, initiative,
} from './engine.js';
import {
  VIEW_W, VIEW_H, BOARD, PANEL, tileCenter, tileAt, drawBackground, drawBattle,
  drawTitle, drawCampaign, drawHelp, drawEndOverlay, drawBoonChoice,
  titleButtons, campaignNodes, endButtons, boonRects, buttonRects,
} from './render.js';
import { ensureAudio, setMuted, isMuted, sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = Number(params.get('seed') || 7);

// --- save data --------------------------------------------------------------
const SAVE_KEY = 'fernward-save-v1';
function freshSave() { return { unlocked: 0, stars: {}, levels: {}, boons: [], boonFor: [] }; }
function loadSave() {
  try { return { ...freshSave(), ...JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') }; }
  catch { return freshSave(); }
}
function storeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(view.save)); } catch { /* private mode */ } }
function bonusFromBoons(boons) {
  const bonus = { hp: 0, atk: 0, def: 0, move: 0, crit: 0, cd: 0 };
  for (const id of boons) {
    if (id === 'sap') bonus.hp += 4;
    if (id === 'thorns') bonus.atk += 1;
    if (id === 'bark') bonus.def += 1;
    if (id === 'boots') bonus.move += 1;
    if (id === 'pollen') bonus.crit += 6;
    if (id === 'rain') bonus.cd += 1;
  }
  return bonus;
}

// --- view state -------------------------------------------------------------
const view = {
  screen: 'title', // title | campaign | battle
  state: null,
  save: loadSave(),
  time: 0,
  ui: {
    mode: 'choose', // choose | target | abilityTarget | anim | over
    moveTiles: null, targetTiles: null, attackable: [], pathPreview: [],
    forecastTarget: null, inspect: null, cursor: null, threat: false, threatSet: null,
    canUndo: false, abilityEnabled: false, abilityLabel: '✦ Ability [2]', abilityId: null,
    prompt: '', fx: [], animPos: new Map(), shake: 0, muted: false,
    hoverNode: -1, hoverBoon: -1, boonChoices: null, starsEarned: 0, levelUps: [],
    saveNote: '',
  },
};
let preMove = null;      // {x, y} for undo
let busyUntil = 0;       // input lock timestamp (seconds, view.time)
let pendingAiAt = -1;
let endHandled = false;

const ui = view.ui;
const now = () => view.time;

// --- fx helpers -------------------------------------------------------------
function floater(x, y, text, color, size = 24) {
  ui.fx.push({ kind: 'floater', x, y, text, color, size, born: now(), life: SHOT ? 999 : 1.25 });
}
function particles(x, y, colors, n = 16, speed = 130) {
  const parts = [];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.35 + Math.random() * 0.85);
    parts.push({ vx: Math.cos(a) * v, vy: Math.sin(a) * v - 70, r: 2.5 + Math.random() * 4, color: colors[i % colors.length] });
  }
  ui.fx.push({ kind: 'particles', x, y, parts, born: now(), life: SHOT ? 999 : 0.85 });
}
function ring(x, y, color, radius = 70) {
  ui.fx.push({ kind: 'ring', x, y, color, radius, born: now(), life: SHOT ? 999 : 0.6 });
}
function banner(text, color) {
  ui.fx.push({ kind: 'banner', text, color, born: now(), life: SHOT ? 999 : 1.7 });
}

// Turn engine events into sound + particles + floaters.
function playEvents(events) {
  for (const ev of events) {
    const c = ev.unit ? tileCenter(ev.unit.x, ev.unit.y) : null;
    switch (ev.type) {
      case 'hit':
        if (c) {
          floater(c.x, c.y - 34, ev.crit ? `${ev.amount} CRIT!` : `-${ev.amount}`, ev.crit ? '#ffb02e' : '#ff5c47', ev.crit ? 30 : 25);
          particles(c.x, c.y, ev.lightning ? ['#ffd94d', '#fff6b0', '#7ec8f0'] : ['#ff9d5c', '#e2543e', '#fff0dd'], ev.crit ? 24 : 15);
        }
        if (ev.lightning) sfx.zap(); else if (ev.crit) sfx.crit(); else sfx.hit();
        ui.shake = Math.max(ui.shake, ev.crit ? 7 : 3.5);
        break;
      case 'miss':
        if (c) floater(c.x, c.y - 34, `MISS · ${ev.why}`, '#c9b8f0', 19);
        sfx.miss();
        break;
      case 'damage':
        if (c && ev.why) floater(c.x, c.y - 30, `-${ev.amount} ${ev.why}`, '#ffb02e', 18);
        break;
      case 'heal':
        if (c) { floater(c.x, c.y - 34, `+${ev.amount} HP`, '#5fce62', 22); particles(c.x, c.y, ['#a8e88a', '#fff6b0'], 12, 80); }
        sfx.heal();
        break;
      case 'death':
        if (c) { floater(c.x, c.y - 40, '💀', '#fff', 30); particles(c.x, c.y, ['#a8c256', '#fdf6e0', '#5da24e'], 26, 160); }
        sfx.death();
        break;
      case 'drown':
        if (c) { floater(c.x, c.y - 40, '🌊 DROWNED!', '#7ec8f0', 24); particles(c.x, c.y, ['#5ec2dd', '#dff4ff'], 28, 150); }
        sfx.splash();
        break;
      case 'status':
        if (c) floater(c.x, c.y - 36, ev.status.toUpperCase() + '!', '#ffd94d', 19);
        break;
      case 'bolt': {
        const a = tileCenter(ev.from.x, ev.from.y), b = tileCenter(ev.to.x, ev.to.y);
        ui.fx.push({ kind: 'bolt', x1: a.x, y1: a.y - 14, x2: b.x, y2: b.y - 10, seed: Math.floor(Math.random() * 99), born: now(), life: SHOT ? 999 : 0.55 });
        sfx.zap();
        break;
      }
      case 'splash': {
        const p = tileCenter(ev.x, ev.y);
        ring(p.x, p.y, '#5ec2dd', 95);
        particles(p.x, p.y, ['#5ec2dd', '#dff4ff', '#2e9fd8'], 30, 170);
        sfx.splash();
        break;
      }
      case 'wave': {
        const p = tileCenter(ev.x, ev.y);
        ring(p.x, p.y, '#7a9e3e', 170);
        particles(p.x, p.y, ['#7a9e3e', '#4a5d23', '#c9bd97'], 34, 200);
        ui.shake = Math.max(ui.shake, 8);
        sfx.hit();
        break;
      }
      case 'ward':
        if (c) { floater(c.x, c.y - 36, `🛡 +${ev.amount}`, '#7ec8f0', 21); ring(c.x, c.y, '#7ec8f0', 55); }
        sfx.ward();
        break;
      case 'summon':
        if (c) { floater(c.x, c.y - 36, '🌱', '#a8c256', 26); particles(c.x, c.y, ['#7a5a30', '#a8c256'], 18, 120); }
        break;
      case 'gateHit':
        floater(BOARD.x + BOARD.w / 2, BOARD.y + 90, `⛩ GATE ${ev.gateHp} HP`, '#ff5c47', 26);
        ui.shake = Math.max(ui.shake, 6);
        sfx.hit();
        break;
      case 'shieldHit':
        if (c) floater(c.x, c.y - 48, `🛡-${ev.amount}`, '#7ec8f0', 17);
        break;
      case 'knock':
        if (c) particles(c.x, c.y + 20, ['#c9bd97', '#a8c256'], 8, 90);
        break;
    }
  }
}

// --- battle flow ------------------------------------------------------------
function startBattle(mapIndex, seed = (Math.random() * 1e9) | 0) {
  view.state = makeBattle(mapIndex, seed, { levels: view.save.levels, bonus: bonusFromBoons(view.save.boons) });
  view.screen = 'battle';
  endHandled = false;
  ui.fx = []; ui.animPos.clear(); ui.threat = false; ui.threatSet = null;
  ui.inspect = null; ui.forecastTarget = null; preMove = null;
  banner(view.state.map.name, '#f7ecc8');
  setupActivation(true);
}

function actingUnit() { return view.state ? current(view.state) : null; }

function refreshChoices() {
  const state = view.state, unit = actingUnit();
  ui.attackable = [];
  ui.moveTiles = null;
  ui.targetTiles = null;
  ui.abilityEnabled = false;
  if (!unit || state.phase !== 'battle') return;
  const ab = unit.ability ? ABILITIES[unit.ability] : null;
  ui.abilityLabel = ab ? `${ab.icon} ${ab.name} [2]` : '✦ Ability [2]';
  if (unit.side !== 'hero' || ui.mode === 'anim') return;
  ui.abilityEnabled = !!(ab && unit.cd === 0);
  if (ui.mode === 'choose' || ui.mode === 'target') {
    if (!unit.moved) ui.moveTiles = reachable(state, unit);
    ui.attackable = state.units.filter((u) =>
      u.alive && u.side === 'foe' && dist(unit, u) >= unit.rng[0] && dist(unit, u) <= unit.rng[1]);
    if (ui.mode === 'target') ui.targetTiles = attackTilesFrom(unit, unit.x, unit.y)
      .filter((t) => { const u = unitAt(state, t.x, t.y); return u && u.side === 'foe'; });
  } else if (ui.mode === 'abilityTarget' && ui.abilityId) {
    ui.targetTiles = abilityTargets(state, unit, ui.abilityId).map((t) => ({ x: t.x, y: t.y }));
    ui.attackable = state.units.filter((u) => u.alive && u.side === 'foe' &&
      ui.targetTiles.some((t) => t.x === u.x && t.y === u.y));
  }
  if (ui.threat) ui.threatSet = threatTiles(state);
  ui.canUndo = !!preMove && ui.mode !== 'anim';
}

function setupActivation(first = false) {
  const state = view.state;
  if (!state) return;
  if (state.phase !== 'battle') { finishBattle(); return; }
  const unit = actingUnit();
  if (!unit) return;
  ui.inspect = unit;
  ui.forecastTarget = null;
  ui.pathPreview = [];
  preMove = null;
  if (unit.side === 'hero') {
    ui.mode = 'choose';
    const tip = TIPS[(state.round + state.mapIndex) % TIPS.length];
    ui.prompt = `${unit.name}'s turn — blue tiles move, red rings can be attacked. ${first && state.round === 1 ? '💡 ' + tip : ''}`;
    sfx.turn();
  } else {
    ui.mode = 'anim';
    ui.prompt = `${unit.name} is moving…`;
    pendingAiAt = now() + 0.55;
  }
  refreshChoices();
}

function afterAction(events, lockSeconds = 0.75) {
  playEvents(events);
  ui.mode = 'anim';
  ui.moveTiles = null; ui.targetTiles = null; ui.attackable = []; ui.forecastTarget = null;
  busyUntil = now() + lockSeconds;
  pendingAiAt = -2; // sentinel: advance when lock expires
}

function advance() {
  const state = view.state;
  const events = advanceTurn(state);
  playEvents(events);
  if (state.phase !== 'battle') { finishBattle(); return; }
  setupActivation();
}

function runEnemyTurn() {
  const state = view.state, unit = actingUnit();
  if (!unit || unit.side !== 'foe' || state.phase !== 'battle') return;
  const plan = planAction(state, unit);
  const from = { x: unit.x, y: unit.y };
  const events = executePlan(state, unit, plan);
  animateMove(unit, from);
  afterAction(events, 0.85);
}

function animateMove(unit, from) {
  if (from.x === unit.x && from.y === unit.y) return;
  const a = tileCenter(from.x, from.y), b = tileCenter(unit.x, unit.y);
  ui.animPos.set(unit.uid, { x: a.x, y: a.y, tx: b.x, ty: b.y, born: now(), dur: 0.34 });
  sfx.move();
}

function finishBattle() {
  const state = view.state;
  ui.mode = 'over';
  ui.moveTiles = null; ui.targetTiles = null; ui.attackable = [];
  if (endHandled) return;
  endHandled = true;
  if (state.phase === 'won') {
    sfx.win();
    ui.starsEarned = starsFor(state);
    const map = state.map;
    view.save.stars[map.id] = Math.max(view.save.stars[map.id] || 0, ui.starsEarned);
    view.save.unlocked = Math.max(view.save.unlocked || 0, Math.min(MAPS.length - 1, state.mapIndex + 1));
    ui.levelUps = [];
    for (const r of ROSTER) {
      const before = view.save.levels[r.id] || 1;
      const after = Math.min(6, before + 1);
      if (after > before) { view.save.levels[r.id] = after; ui.levelUps.push(`${r.name} Lv${after}`); }
    }
    storeSave();
    for (let i = 0; i < 60; i++)
      particles(240 + Math.random() * 800, 200 + Math.random() * 200, ['#ffd94d', '#ff8fb2', '#a8e88a', '#7ec8f0'], 3, 90);
  } else {
    sfx.lose();
  }
}

// Player actions -------------------------------------------------------------
function playerMoveTo(spot) {
  const unit = actingUnit();
  if (!unit || unit.moved) return;
  preMove = { x: unit.x, y: unit.y };
  const from = { x: unit.x, y: unit.y };
  unit.facing = spot.x >= unit.x ? 1 : -1;
  unit.x = spot.x; unit.y = spot.y; unit.moved = true;
  animateMove(unit, from);
  pushLog(view.state, `${unit.name} moves.`, 'info');
  ui.prompt = `${unit.name} moved — attack a red-ringed foe, use an ability [2], undo [U], or end turn [Space].`;
  if (view.state.map.objective.kind === 'seize' && view.state.terrain[unit.y][unit.x] === 'A') {
    view.state.phase = 'won';
    pushLog(view.state, `☀ ${unit.name} seizes the Sun Altar!`, 'good');
    afterAction([], 0.5);
    return;
  }
  refreshChoices();
}

function playerAttack(target) {
  const unit = actingUnit();
  if (!unit || !target.alive) return;
  unit.facing = target.x >= unit.x ? 1 : -1;
  const events = basicAttack(view.state, unit, target);
  unit.acted = true;
  afterAction(events, 0.8);
}

function playerAbility(target) {
  const unit = actingUnit();
  if (!unit || !ui.abilityId) return;
  const from = { x: unit.x, y: unit.y };
  const events = useAbility(view.state, unit, ui.abilityId, target);
  animateMove(unit, from);
  unit.acted = true;
  ui.abilityId = null;
  afterAction(events, 0.9);
}

function playerWait() {
  const unit = actingUnit();
  if (!unit || unit.side !== 'hero') return;
  pushLog(view.state, `${unit.name} waits.`, 'info');
  unit.acted = true;
  afterAction([], 0.25);
}

function playerUndo() {
  const unit = actingUnit();
  if (!unit || !preMove || ui.mode === 'anim') return;
  const from = { x: unit.x, y: unit.y };
  unit.x = preMove.x; unit.y = preMove.y; unit.moved = false;
  preMove = null;
  animateMove(unit, from);
  ui.mode = 'choose';
  ui.prompt = `${unit.name} steps back. Choose again — undo is free until you attack.`;
  sfx.ui();
  refreshChoices();
}

function enterAbilityMode() {
  const unit = actingUnit();
  if (!unit || !unit.ability || unit.cd > 0 || ui.mode === 'anim') return;
  ui.abilityId = unit.ability;
  ui.mode = 'abilityTarget';
  const ab = ABILITIES[unit.ability];
  ui.prompt = `${ab.icon} ${ab.name}: ${ab.text} Click a highlighted target (Esc cancels).`;
  sfx.select();
  refreshChoices();
  // Self-target abilities (wave/summon) fire immediately.
  const targets = abilityTargets(view.state, unit, unit.ability);
  if (targets.length === 1 && targets[0].self) playerAbility(targets[0]);
}

// --- input ------------------------------------------------------------------
function canvasPos(ev) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (ev.clientX - rect.left) / rect.width * VIEW_W,
    y: (ev.clientY - rect.top) / rect.height * VIEW_H,
  };
}
const inRect = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

canvas.addEventListener('pointermove', (ev) => {
  const p = canvasPos(ev);
  if (view.screen === 'campaign') {
    ui.hoverNode = campaignNodes().findIndex((n) => Math.hypot(p.x - n.x, p.y - n.y) < 48);
  }
  if (ui.boonChoices) ui.hoverBoon = boonRects().findIndex((r) => inRect(p, r));
  if (view.screen !== 'battle' || !view.state) return;
  const tile = tileAt(p.x, p.y);
  ui.cursor = tile;
  updateHover(tile);
});

function updateHover(tile) {
  const state = view.state, unit = actingUnit();
  ui.pathPreview = [];
  if (!tile || !unit) { ui.forecastTarget = null; return; }
  const hovered = unitAt(state, tile.x, tile.y);
  if (hovered) ui.inspect = hovered;
  else if (unit.side === 'hero') ui.inspect = unit;
  // Forecast when hovering a foe we could hit (attack or ability).
  ui.forecastTarget = null;
  if (unit.side === 'hero' && hovered && hovered.side === 'foe' && ui.mode !== 'anim' && ui.mode !== 'over') {
    if (ui.mode === 'abilityTarget' && ui.abilityId) {
      const targets = abilityTargets(state, unit, ui.abilityId);
      if (targets.some((t) => t.unit === hovered)) ui.forecastTarget = hovered;
    } else if (dist(unit, hovered) >= unit.rng[0] && dist(unit, hovered) <= unit.rng[1]) {
      ui.forecastTarget = hovered;
    }
  }
  if (ui.mode === 'choose' && ui.moveTiles && !hovered) {
    const spot = ui.moveTiles.get(key(tile.x, tile.y));
    if (spot) ui.pathPreview = spot.path;
  }
}

canvas.addEventListener('pointerdown', (ev) => {
  ensureAudio();
  const p = canvasPos(ev);
  if (ui.help) { ui.help = false; sfx.ui(); return; }
  if (ui.boonChoices) {
    const i = boonRects().findIndex((r) => inRect(p, r));
    if (i >= 0) chooseBoon(ui.boonChoices[i]);
    return;
  }
  if (view.screen === 'title') {
    for (const b of titleButtons(view)) {
      if (!inRect(p, b)) continue;
      sfx.ui();
      if (b.id === 'campaign') view.screen = 'campaign';
      else if (b.id === 'help') ui.help = true;
      else if (b.id === 'reset') { view.save = freshSave(); storeSave(); ui.saveNote = 'A fresh garden awaits. 🌱'; }
      return;
    }
    return;
  }
  if (view.screen === 'campaign') {
    const i = campaignNodes().findIndex((n) => Math.hypot(p.x - n.x, p.y - n.y) < 52);
    if (i >= 0 && i <= (view.save.unlocked || 0)) { sfx.select(); startBattle(i); }
    return;
  }
  if (view.screen !== 'battle' || !view.state) return;
  const state = view.state;
  if (state.phase !== 'battle') {
    for (const b of endButtons(view)) {
      if (!inRect(p, b)) continue;
      sfx.ui();
      if (b.id === 'retry') startBattle(state.mapIndex);
      else if (b.id === 'campaign') view.screen = 'campaign';
      else if (b.id === 'next') offerBoonOrNext();
      return;
    }
    return;
  }
  if (ui.mode === 'anim' || now() < busyUntil) return;
  // Panel buttons first.
  for (const b of buttonRects(ui)) {
    if (!inRect(p, b) || !b.enabled) continue;
    if (b.id === 'attack') { ui.mode = 'target'; ui.prompt = 'Choose a foe in range — hover shows the forecast, click to strike.'; refreshChoices(); }
    else if (b.id === 'ability') enterAbilityMode();
    else if (b.id === 'undo') playerUndo();
    else if (b.id === 'wait') playerWait();
    return;
  }
  const tile = tileAt(p.x, p.y);
  if (!tile) return;
  const unit = actingUnit();
  if (!unit || unit.side !== 'hero') return;
  const clicked = unitAt(state, tile.x, tile.y);
  if (ui.mode === 'abilityTarget' && ui.abilityId) {
    const targets = abilityTargets(state, unit, ui.abilityId);
    const target = targets.find((t) => t.x === tile.x && t.y === tile.y);
    if (target) { playerAbility(target); return; }
    ui.mode = 'choose'; ui.abilityId = null; refreshChoices(); return;
  }
  if (clicked && clicked.side === 'foe' &&
      dist(unit, clicked) >= unit.rng[0] && dist(unit, clicked) <= unit.rng[1]) {
    playerAttack(clicked);
    return;
  }
  if (ui.mode === 'choose' && ui.moveTiles && !unit.moved) {
    const spot = ui.moveTiles.get(key(tile.x, tile.y));
    if (spot && (spot.x !== unit.x || spot.y !== unit.y)) { playerMoveTo(spot); return; }
  }
  if (clicked) { ui.inspect = clicked; sfx.select(); }
});

function offerBoonOrNext() {
  const state = view.state;
  const next = state.mapIndex + 1;
  if (next >= MAPS.length) { view.screen = 'campaign'; return; }
  if (view.save.boonFor.includes(state.map.id)) { startBattle(next); return; }
  const pool = BOONS.filter((b) => !view.save.boons.includes(b.id));
  const picks = [];
  const rng = Math.random;
  while (picks.length < Math.min(3, pool.length)) {
    const b = pool[Math.floor(rng() * pool.length)];
    if (!picks.includes(b)) picks.push(b);
  }
  if (!picks.length) { startBattle(next); return; }
  ui.boonChoices = picks;
  ui.pendingNextMap = next;
}

function chooseBoon(boon) {
  view.save.boons.push(boon.id);
  view.save.boonFor.push(view.state.map.id);
  storeSave();
  ui.boonChoices = null;
  sfx.heal();
  startBattle(ui.pendingNextMap);
}

window.addEventListener('keydown', (ev) => {
  ensureAudio();
  const k = ev.key.toLowerCase();
  if (k === 'm') { setMuted(!isMuted()); ui.muted = isMuted(); return; }
  if (k === 'h') { ui.help = !ui.help; return; }
  if (ui.help) { if (k === 'escape' || k === 'enter') ui.help = false; return; }
  if (view.screen === 'title' && (k === 'enter' || k === ' ')) { view.screen = 'campaign'; return; }
  if (view.screen === 'campaign' && k === 'escape') { view.screen = 'title'; return; }
  if (view.screen !== 'battle' || !view.state) return;
  const state = view.state;
  if (state.phase !== 'battle') {
    if (k === 'enter') { state.phase === 'won' ? offerBoonOrNext() : startBattle(state.mapIndex); }
    if (k === 'escape') view.screen = 'campaign';
    return;
  }
  if (k === 't') {
    ui.threat = !ui.threat;
    ui.threatSet = ui.threat ? threatTiles(state) : null;
    sfx.ui();
    return;
  }
  if (ui.mode === 'anim' || now() < busyUntil) return;
  const unit = actingUnit();
  if (!unit || unit.side !== 'hero') return;
  if (!ui.cursor) ui.cursor = { x: unit.x, y: unit.y };
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    ev.preventDefault();
    ui.cursor = {
      x: Math.max(0, Math.min(10, ui.cursor.x + moves[k][0])),
      y: Math.max(0, Math.min(7, ui.cursor.y + moves[k][1])),
    };
    updateHover(ui.cursor);
    sfx.select();
  } else if (k === 'enter') {
    const tile = ui.cursor;
    const clicked = unitAt(state, tile.x, tile.y);
    if (ui.mode === 'abilityTarget' && ui.abilityId) {
      const target = abilityTargets(state, unit, ui.abilityId).find((t) => t.x === tile.x && t.y === tile.y);
      if (target) playerAbility(target);
    } else if (clicked && clicked.side === 'foe' && dist(unit, clicked) >= unit.rng[0] && dist(unit, clicked) <= unit.rng[1]) {
      playerAttack(clicked);
    } else if (ui.moveTiles && !unit.moved) {
      const spot = ui.moveTiles.get(key(tile.x, tile.y));
      if (spot && (spot.x !== unit.x || spot.y !== unit.y)) playerMoveTo(spot);
    }
  } else if (k === '1') {
    ui.mode = 'target';
    ui.prompt = 'Choose a foe in range — hover shows the forecast, Enter/click to strike.';
    refreshChoices();
  } else if (k === '2') enterAbilityMode();
  else if (k === 'u') playerUndo();
  else if (k === ' ') { ev.preventDefault(); playerWait(); }
  else if (k === 'escape') {
    if (ui.mode === 'abilityTarget' || ui.mode === 'target') { ui.mode = 'choose'; ui.abilityId = null; refreshChoices(); }
    else view.screen = 'campaign';
  }
});

// --- staged screenshots -----------------------------------------------------
// Real renders of the real game, arranged mid-battle so the cover shows the
// whole loop at once: move range, attack rings, lethal forecast, turn order.
function stageShot(kind) {
  view.save = { unlocked: 4, stars: { gate: 3, pond: 3, gatehold: 2, ruins: 2 }, levels: { bram: 4, pip: 4, sella: 4, morel: 4, tova: 4, fen: 4 }, boons: ['sap', 'thorns'], boonFor: [] };
  if (kind === 'campaign') { view.screen = 'campaign'; ui.hoverNode = 4; return; }
  const mapIndex = kind === 'boss' ? 4 : kind === 'ability' ? 1 : 3;
  view.state = makeBattle(mapIndex, SEED, { levels: view.save.levels, bonus: bonusFromBoons(view.save.boons) });
  view.screen = 'battle';
  const state = view.state;
  const byName = (name) => state.units.find((u) => u.name === name);
  const byCls = (cls, n = 0) => state.units.filter((u) => u.cls === cls)[n];
  const place = (u, x, y, hpFrac = 1) => { if (u) { u.x = x; u.y = y; u.hp = Math.max(1, Math.round(u.maxHp * hpFrac)); } };

  if (kind === 'cover') {
    state.round = 3;
    place(byName('Bram'), 3, 4, 0.82); place(byName('Pip'), 4, 1, 0.9);
    place(byName('Sella'), 2, 3, 1); place(byName('Morel'), 2, 5, 0.74);
    place(byName('Tova'), 3, 6, 0.95); place(byName('Fen'), 5, 5, 0.88);
    place(byCls('brute'), 5, 3, 0.24); place(byCls('witch'), 8, 1, 0.8);
    place(byCls('wasp', 0), 6, 6, 0.7); place(byCls('wasp', 1), 9, 2, 1);
    place(byCls('slug'), 9, 5, 0.85); place(byCls('husk', 0), 6, 2, 0.6);
    place(byCls('husk', 1), 6, 3, 1); place(byCls('mender'), 9, 3, 0.9);
    const brute = byCls('brute');
    brute.statuses.marked = { turns: 2 };
    byCls('husk', 0).statuses.soaked = { turns: 2 };
    byName('Bram').statuses.shield = { turns: 2 }; byName('Bram').shield = 8;
    state.order = initiative(state.units);
    const sella = byName('Sella');
    state.turnIdx = state.order.indexOf(sella);
    state.order.forEach((u, i) => { u.acted = i < state.turnIdx; });
    sella.cd = 0; byName('Morel').cd = 0; byName('Pip').cd = 1;
    ui.mode = 'choose';
    ui.inspect = sella;
    ui.prompt = "Sella's turn — the brute is MARKED and in range. Blue tiles move, red rings attack, T shows danger.";
    ui.cursor = null;
    state.log = [
      { text: '💦 Pip uses Pond Splash! Thorn Husk is SOAKED.', kind: 'good' },
      { text: '🌼 Sella uses Pollen Mark! Bramble Brute is MARKED (+3 per hit).', kind: 'good' },
      { text: 'Fen hits Blight Wasp for 12 CRIT!', kind: 'good' },
      { text: 'Blight Wasp attacks Bram — MISS (76% · −15% fern bed)!', kind: 'miss' },
      { text: 'Morel hits Thorn Husk for 18 (×2 SOAKED ⚡).', kind: 'good' },
      { text: '— Round 3 —', kind: 'info' },
    ];
    refreshChoices();
    ui.forecastTarget = brute;
    ui.pathPreview = [{ x: 3, y: 3 }, { x: 4, y: 3 }];
  } else if (kind === 'ability') {
    state.round = 4;
    place(byName('Bram'), 4, 3, 0.7); place(byName('Pip'), 5, 2, 0.85);
    place(byName('Sella'), 2, 2, 1); place(byName('Morel'), 3, 4, 0.9);
    place(byName('Tova'), 3, 6, 1); place(byName('Fen'), 6, 5, 0.65);
    place(byCls('husk'), 6, 3, 0.55); place(byCls('brute'), 7, 4, 0.72);
    place(byCls('slug'), 8, 2, 0.9); place(byCls('witch'), 8, 5, 0.8);
    place(byCls('wasp'), 7, 6, 0.75); place(byCls('mender'), 9, 3, 1);
    for (const cls of ['husk', 'brute', 'slug']) byCls(cls).statuses.soaked = { turns: 2 };
    const morel = byName('Morel');
    state.order = initiative(state.units);
    state.turnIdx = state.order.indexOf(morel);
    state.order.forEach((u, i) => { u.acted = i < state.turnIdx; });
    morel.cd = 0;
    ui.mode = 'abilityTarget';
    ui.abilityId = 'tempest';
    ui.inspect = morel;
    ui.threat = true;
    ui.prompt = '⚡ Stormcap Tempest: lightning leaps to 3 foes — SOAKED foes take DOUBLE. Threat overlay ON.';
    ui.cursor = null;
    state.log = [
      { text: '💦 Pip uses Pond Splash! Three foes are SOAKED.', kind: 'good' },
      { text: '🌼 Sella marks the Bramble Brute.', kind: 'good' },
      { text: 'Acid Slug spits at Bram for 5.', kind: 'bad' },
      { text: '— Round 4 —', kind: 'info' },
    ];
    refreshChoices();
    ui.forecastTarget = byCls('husk');
    const a = tileCenter(morel.x, morel.y), b = tileCenter(6, 3), c = tileCenter(7, 4), d = tileCenter(8, 2);
    ui.fx.push(
      { kind: 'bolt', x1: a.x, y1: a.y - 16, x2: b.x, y2: b.y - 10, seed: 7, born: 0, life: 999 },
      { kind: 'bolt', x1: b.x, y1: b.y - 10, x2: c.x, y2: c.y - 10, seed: 21, born: 0, life: 999 },
      { kind: 'bolt', x1: c.x, y1: c.y - 10, x2: d.x, y2: d.y - 10, seed: 42, born: 0, life: 999 },
    );
    particles(b.x, b.y, ['#ffd94d', '#fff6b0', '#7ec8f0'], 20, 150);
    floater(b.x, b.y - 44, '⚡ ×2 SOAKED', '#ffb02e', 24);
  } else if (kind === 'boss') {
    state.round = 5;
    place(byName('Bram'), 6, 4, 0.66); place(byName('Pip'), 5, 6, 0.8);
    place(byName('Sella'), 3, 2, 0.92); place(byName('Morel'), 3, 5, 0.78);
    place(byName('Tova'), 4, 6, 0.9); place(byName('Fen'), 5, 2, 0.85);
    place(byCls('boss'), 7, 3, 0.58);
    place(byCls('witch'), 10, 1, 0.7); place(byCls('slug'), 9, 5, 0.85);
    place(byCls('husk'), 8, 6, 0.6); place(byCls('wasp'), 8, 1, 0.8); place(byCls('mender'), 10, 3, 0.95);
    const boss = byCls('boss');
    boss.statuses.marked = { turns: 2 };
    boss.statuses.soaked = { turns: 2 };
    byName('Bram').statuses.rooted = { turns: 1 };
    const fen = byName('Fen');
    state.order = initiative(state.units);
    state.turnIdx = state.order.indexOf(fen);
    state.order.forEach((u, i) => { u.acted = i < state.turnIdx; });
    fen.cd = 0; byName('Morel').cd = 0;
    ui.mode = 'choose';
    ui.inspect = fen;
    ui.prompt = "Fen's turn — the Rootheart is SOAKED and MARKED. One more storm could end this!";
    ui.cursor = null;
    state.log = [
      { text: '🌳 The Old Rootheart uses Root Wave! Bram is ROOTED.', kind: 'bad' },
      { text: '💦 Pip soaks the Rootheart. 🌼 Sella marks it.', kind: 'good' },
      { text: 'Morel hits The Old Rootheart for 21 (×2 SOAKED ⚡, +3 MARKED).', kind: 'good' },
      { text: '🌱 The Rootheart calls thorn husks from the soil!', kind: 'warn' },
      { text: '— Round 5 —', kind: 'info' },
    ];
    refreshChoices();
    ring(tileCenter(boss.x, boss.y).x, tileCenter(boss.x, boss.y).y, '#7a9e3e', 150);
    particles(tileCenter(boss.x, boss.y).x, tileCenter(boss.x, boss.y).y, ['#a8c256', '#ffd94d'], 22, 160);
  }
  busyUntil = Infinity; // staged scene: no AI, no timers
  pendingAiAt = -1;
}

// --- main loop --------------------------------------------------------------
let lastTs = performance.now();
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  if (!SHOT) view.time += dt;
  else view.time = 2.0;
  // Animation positions.
  for (const [uid, anim] of ui.animPos) {
    if (!anim.tx && anim.tx !== 0) continue;
    const k = Math.min(1, (now() - anim.born) / anim.dur);
    const e = 1 - (1 - k) * (1 - k);
    anim.x = anim.x + (anim.tx - anim.x) * Math.min(1, e * 1.6);
    anim.y = anim.y + (anim.ty - anim.y) * Math.min(1, e * 1.6);
    if (k >= 1) ui.animPos.delete(uid);
  }
  ui.fx = ui.fx.filter((fx) => now() - fx.born <= (fx.life || 0.9) + 0.1);
  ui.shake = Math.max(0, ui.shake - dt * 26);
  // Timed flow: enemy turns and post-action advance.
  if (!SHOT && view.screen === 'battle' && view.state && view.state.phase === 'battle') {
    if (pendingAiAt > 0 && now() >= pendingAiAt) { pendingAiAt = -1; runEnemyTurn(); }
    else if (pendingAiAt === -2 && now() >= busyUntil) { pendingAiAt = -1; advance(); }
  }
  // Draw.
  ctx.save();
  if (ui.shake > 0) ctx.translate((Math.random() - 0.5) * ui.shake, (Math.random() - 0.5) * ui.shake);
  drawBackground(ctx, view.time);
  if (view.screen === 'title') drawTitle(ctx, view);
  else if (view.screen === 'campaign') drawCampaign(ctx, view);
  else if (view.screen === 'battle' && view.state) {
    drawBattle(ctx, view);
    if (view.state.phase !== 'battle') drawEndOverlay(ctx, view);
  }
  if (ui.boonChoices) drawBoonChoice(ctx, view);
  if (ui.help) drawHelp(ctx, view);
  ctx.restore();
  requestAnimationFrame(frame);
}

if (SHOT) stageShot(SHOT);
requestAnimationFrame(frame);

// Test/debug handle (also handy for curious players in the console).
window.__fernward = { view, startBattle, actingUnit, refreshChoices };
