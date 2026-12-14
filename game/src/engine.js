// FERNWARD — pure tactics rules. No DOM, no canvas: the browser UI and the
// headless bot (tools/bot.mjs) both drive this same engine, so balance found
// by the bot is balance the player gets.
//
// Turn model: initiative. Every living unit acts once per round in SPD order
// (heroes win ties), moving then taking one action. The UI shows that exact
// order in the turn strip, so what you see is what the engine does.

import { GRID_W, GRID_H, TERRAIN, STATUS, ABILITIES, CLASSES, ROSTER, MAPS } from './data.js';

export const key = (x, y) => x + ',' + y;
export const inGrid = (x, y) => x >= 0 && y >= 0 && x < GRID_W && y < GRID_H;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Deterministic RNG so bot battles and staged screenshots are reproducible.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let nextUid = 1;
export function makeUnit(clsId, x, y, opts = {}) {
  const c = CLASSES[clsId];
  const level = opts.level || 1;
  const bonus = opts.bonus || {};
  const maxHp = c.hp + (level - 1) * 3 + (bonus.hp || 0);
  return {
    uid: nextUid++, cls: clsId, name: opts.name || c.name, side: c.side,
    x, y, level, maxHp, hp: maxHp,
    atk: c.atk + (level - 1) + (bonus.atk || 0),
    def: c.def + Math.floor((level - 1) / 2) + (bonus.def || 0),
    spd: c.spd, move: c.move + (bonus.move || 0), rng: c.rng,
    hit: c.hit, crit: c.crit + (bonus.crit || 0),
    ability: c.ability, ability2: c.ability2 || null, cd: 0, cd2: 0,
    statuses: {}, shield: 0, acted: false, moved: false, alive: true,
    boss: !!c.boss, facing: c.side === 'hero' ? 1 : -1,
  };
}

// Build a battle state from a campaign map. `save` carries hero levels + boons.
export function makeBattle(mapIndex, seed, save = {}) {
  const map = MAPS[mapIndex];
  const bonus = save.bonus || {};
  const units = [];
  for (const [rid, x, y] of map.heroes) {
    const r = ROSTER.find((h) => h.id === rid);
    units.push(makeUnit(r.cls, x, y, { name: r.name, level: (save.levels || {})[rid] || 1, bonus }));
  }
  const foeLevel = 1 + Math.floor(mapIndex / 2);
  for (const [cls, x, y] of map.foes) units.push(makeUnit(cls, x, y, { level: foeLevel }));
  const state = {
    mapIndex, map, seed, rng: makeRng(seed), units,
    terrain: map.rows.map((row) => row.split('')),
    round: 1, order: [], turnIdx: 0, phase: 'battle', // battle | won | lost
    log: [], gateHp: map.gateHp || 0, gateMax: map.gateHp || 0,
    wavesSpawned: [], deaths: 0, kills: 0, cdBonus: bonus.cd || 0,
    objectiveText: objectiveText(map),
  };
  beginRound(state);
  pushLog(state, map.intro);
  return state;
}

export function objectiveText(map) {
  const o = map.objective;
  if (o.kind === 'rout') return 'Objective: rout the blight';
  if (o.kind === 'seize') return 'Objective: seize the Sun Altar (or rout)';
  if (o.kind === 'defend') return `Objective: hold the Garden Gate ${o.rounds} rounds`;
  return 'Objective: fell the Old Rootheart';
}

export function pushLog(state, text, kind = 'info') {
  state.log.push({ text, kind, round: state.round });
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
}

export const terrainAt = (state, x, y) => TERRAIN[state.terrain[y][x]];
export const unitAt = (state, x, y) => state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const heroes = (state) => state.units.filter((u) => u.alive && u.side === 'hero');
export const foes = (state) => state.units.filter((u) => u.alive && u.side === 'foe');
export const current = (state) => state.order[state.turnIdx] || null;

// Initiative: SPD descending, heroes win ties, then name for determinism.
export function initiative(units) {
  return units.filter((u) => u.alive).slice().sort((a, b) =>
    b.spd - a.spd || (a.side === b.side ? a.name.localeCompare(b.name) : a.side === 'hero' ? -1 : 1));
}

function beginRound(state) {
  state.order = initiative(state.units);
  state.turnIdx = 0;
  for (const u of state.units) { u.acted = false; u.moved = false; }
  // Wave reinforcements arrive at the start of their round.
  for (const wave of state.map.waves || []) {
    if (wave.round === state.round && !state.wavesSpawned.includes(wave.round)) {
      state.wavesSpawned.push(wave.round);
      for (const [cls, x, y] of wave.foes) {
        let [sx, sy] = [x, y];
        if (unitAt(state, sx, sy)) { const free = freeNear(state, sx, sy); if (!free) continue; [sx, sy] = free; }
        const u = makeUnit(cls, sx, sy, { level: 2 });
        state.units.push(u);
        pushLog(state, `🌱 A ${CLASSES[cls].name} bursts from the soil!`, 'warn');
      }
      state.order = initiative(state.units);
    }
  }
}

function freeNear(state, x, y) {
  for (let r = 1; r < 5; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const nx = x + dx, ny = y + dy;
        if (inGrid(nx, ny) && !unitAt(state, nx, ny) && terrainAt(state, nx, ny).cost < 99) return [nx, ny];
      }
  return null;
}

// Start-of-activation upkeep: terrain + status ticks, cooldowns. Returns events.
export function startActivation(state, unit) {
  const events = [];
  unit.moved = false;
  if (unit.cd > 0) unit.cd--;
  if (unit.cd2 > 0) unit.cd2--;
  const t = terrainAt(state, unit.x, unit.y);
  if (t.heal && unit.hp < unit.maxHp) {
    const healed = Math.min(t.heal, unit.maxHp - unit.hp);
    unit.hp += healed;
    events.push({ type: 'heal', unit, amount: healed, why: t.name });
    pushLog(state, `${unit.name} rests in the ${t.name.toLowerCase()} (+${healed} HP).`, 'good');
  }
  if (t.hurt) events.push(...damage(state, unit, t.hurt, null, `the ${t.name.toLowerCase()}`));
  for (const [id, st] of Object.entries(unit.statuses)) {
    if (id === 'poison') events.push(...damage(state, unit, 3, null, 'poison'));
    if (id === 'burn') events.push(...damage(state, unit, 4, null, 'burning'));
    if (!unit.alive) break;
    st.turns--;
    if (st.turns <= 0) {
      delete unit.statuses[id];
      if (id === 'shield') unit.shield = 0;
    }
  }
  return events;
}

// Dijkstra movement range. Foes block; allies can be passed but not landed on.
export function reachable(state, unit) {
  const out = new Map();
  if (unit.statuses.rooted) { out.set(key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, path: [] }); return out; }
  const best = new Map([[key(unit.x, unit.y), 0]]);
  const prev = new Map();
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > (best.get(key(cur.x, cur.y)) ?? 99)) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inGrid(nx, ny)) continue;
      const t = terrainAt(state, nx, ny);
      if (t.cost >= 99) continue;
      const occ = unitAt(state, nx, ny);
      if (occ && occ.side !== unit.side) continue;
      const cost = cur.cost + t.cost;
      if (cost > unit.move || cost >= (best.get(key(nx, ny)) ?? 99)) continue;
      best.set(key(nx, ny), cost);
      prev.set(key(nx, ny), cur);
      queue.push({ x: nx, y: ny, cost });
    }
  }
  for (const [k, cost] of best) {
    const [x, y] = k.split(',').map(Number);
    const occ = unitAt(state, x, y);
    if (occ && occ !== unit) continue; // can pass allies, cannot stop on them
    const path = [];
    let node = { x, y };
    while (!(node.x === unit.x && node.y === unit.y)) {
      path.unshift({ x: node.x, y: node.y });
      node = prev.get(key(node.x, node.y));
      if (!node) break;
    }
    out.set(k, { x, y, cost, path });
  }
  return out;
}

// Tiles a unit could attack from a given position (its weapon range ring).
export function attackTilesFrom(unit, x, y) {
  const tiles = [];
  for (let ty = 0; ty < GRID_H; ty++)
    for (let tx = 0; tx < GRID_W; tx++) {
      const d = Math.abs(tx - x) + Math.abs(ty - y);
      if (d >= unit.rng[0] && d <= unit.rng[1]) tiles.push({ x: tx, y: ty });
    }
  return tiles;
}

// Every tile any foe could strike next activation (move + range). Threat overlay.
export function threatTiles(state) {
  const set = new Map();
  for (const foe of foes(state)) {
    for (const spot of reachable(state, foe).values())
      for (const t of attackTilesFrom(foe, spot.x, spot.y)) set.set(key(t.x, t.y), t);
  }
  return set;
}

// The damage forecast the UI shows before you commit — same math as resolveHit.
export function forecast(state, attacker, defender, opts = {}) {
  const power = opts.power ?? attacker.atk;
  const reasons = [];
  let atk = power;
  const aTerr = terrainAt(state, attacker.x, attacker.y);
  const dTerr = terrainAt(state, defender.x, defender.y);
  if (!opts.ability && aTerr.sun) { atk += 3; reasons.push('+3 sunbeam'); }
  if (aTerr.high && !dTerr.high) { atk += 2; reasons.push('+2 high ground'); }
  let dmg = Math.max(1, atk - defender.def - dTerr.def);
  if (dTerr.def) reasons.push(`−${dTerr.def} ${dTerr.name.toLowerCase()}`);
  if (defender.statuses.marked) { dmg += 3; reasons.push('+3 MARKED'); }
  if (opts.lightning && defender.statuses.soaked) { dmg *= 2; reasons.push('×2 SOAKED ⚡'); }
  let hit = opts.hit ?? attacker.hit;
  if (dTerr.avo) { hit -= dTerr.avo; reasons.push(`−${dTerr.avo}% ${dTerr.name.toLowerCase()}`); }
  if (defender.statuses.rooted) { hit += 15; reasons.push('+15 rooted'); }
  hit = Math.max(5, Math.min(100, hit));
  const crit = attacker.crit;
  const critDmg = Math.floor(dmg * 1.6);
  const shield = defender.shield || 0;
  const lethal = dmg >= defender.hp + shield;
  // Counterattack: defender strikes back if attacker is inside its range.
  let counter = null;
  const d = dist(attacker, defender);
  if (!opts.noCounter && d >= defender.rng[0] && d <= defender.rng[1] && !lethal) {
    const c = forecast(state, defender, attacker, { noCounter: true });
    counter = { dmg: c.dmg, hit: c.hit, lethal: c.dmg >= attacker.hp + (attacker.shield || 0) };
  }
  return { dmg, critDmg, hit, crit, lethal, counter, reasons, shield };
}

export function applyStatus(state, unit, id) {
  if (!unit.alive || !STATUS[id]) return;
  unit.statuses[id] = { turns: STATUS[id].turns };
  pushLog(state, `${unit.name} is ${STATUS[id].label}.`, id === 'shield' ? 'good' : 'warn');
}

// Deal damage through shield; handle death. Returns events for animation/log.
export function damage(state, unit, amount, source, why = '') {
  const events = [];
  if (!unit.alive || amount <= 0) return events;
  let left = amount;
  if (unit.shield > 0) {
    const absorbed = Math.min(unit.shield, left);
    unit.shield -= absorbed; left -= absorbed;
    events.push({ type: 'shieldHit', unit, amount: absorbed });
    if (unit.shield <= 0) delete unit.statuses.shield;
  }
  unit.hp -= left;
  events.push({ type: 'damage', unit, amount, hpLeft: Math.max(0, unit.hp), why });
  if (unit.hp <= 0) {
    unit.hp = 0; unit.alive = false;
    if (unit.side === 'hero') state.deaths++; else state.kills++;
    events.push({ type: 'death', unit });
    pushLog(state, `💀 ${unit.name} falls${why ? ' to ' + why : ''}!`, unit.side === 'hero' ? 'bad' : 'good');
  }
  checkEnd(state);
  return events;
}

function healUnit(state, unit, amount, why = '') {
  const healed = Math.min(amount, unit.maxHp - unit.hp);
  unit.hp += healed;
  if (healed > 0) pushLog(state, `${unit.name} recovers ${healed} HP${why ? ' (' + why + ')' : ''}.`, 'good');
  return healed > 0 ? [{ type: 'heal', unit, amount: healed }] : [];
}

// One weapon/ability hit roll against a defender. Misses say why.
export function resolveHit(state, attacker, defender, opts = {}) {
  const events = [];
  const f = forecast(state, attacker, defender, opts);
  const roll = state.rng() * 100;
  if (roll >= f.hit) {
    const why = f.reasons.find((r) => r.includes('%')) || 'dodged';
    events.push({ type: 'miss', unit: defender, attacker, why });
    pushLog(state, `${attacker.name} attacks ${defender.name} — MISS (${f.hit}% · ${why})!`, 'miss');
    return events;
  }
  const crit = state.rng() * 100 < f.crit;
  const dmg = crit ? f.critDmg : f.dmg;
  events.push({ type: 'hit', unit: defender, attacker, amount: dmg, crit, lightning: !!opts.lightning });
  pushLog(state,
    `${attacker.name} hits ${defender.name} for ${dmg}${crit ? ' CRIT!' : ''}` +
    (f.reasons.length ? ` (${f.reasons.join(', ')})` : '') + '.', attacker.side === 'hero' ? 'good' : 'bad');
  events.push(...damage(state, defender, dmg, attacker));
  if (defender.alive && opts.status) { applyStatus(state, defender, opts.status); events.push({ type: 'status', unit: defender, status: opts.status }); }
  if (defender.alive && opts.knock) events.push(...knockback(state, defender, attacker, opts.knock));
  return events;
}

// Shove a unit away from a source. Deep water drowns; bramble wounds; walls stop.
export function knockback(state, unit, from, tiles) {
  const events = [];
  const dx = Math.sign(unit.x - from.x), dy = Math.sign(unit.y - from.y);
  if (dx === 0 && dy === 0) return events;
  // Prefer the dominant axis so diagonal shoves read clearly.
  const step = Math.abs(unit.x - from.x) >= Math.abs(unit.y - from.y) ? [dx, 0] : [0, dy];
  for (let i = 0; i < tiles && unit.alive; i++) {
    const nx = unit.x + step[0], ny = unit.y + step[1];
    if (!inGrid(nx, ny)) {
      events.push(...damage(state, unit, 4, from, 'the garden wall'));
      pushLog(state, `${unit.name} slams into the garden wall (+4)!`, 'warn');
      break;
    }
    const t = terrainAt(state, nx, ny);
    if (state.terrain[ny][nx] === 'w') {
      unit.x = nx; unit.y = ny;
      events.push({ type: 'drown', unit });
      pushLog(state, `🌊 ${unit.name} is shoved into deep water and drowns!`, 'warn');
      events.push(...damage(state, unit, 999, from, 'deep water'));
      break;
    }
    if (t.block || unitAt(state, nx, ny)) {
      events.push(...damage(state, unit, 3, from, 'the impact'));
      pushLog(state, `${unit.name} crashes into an obstacle (+3)!`, 'warn');
      break;
    }
    unit.x = nx; unit.y = ny;
    events.push({ type: 'knock', unit, x: nx, y: ny });
    if (t.hurt) events.push(...damage(state, unit, t.hurt, from, 'bramble'));
  }
  return events;
}

// Perform a basic attack (with counterattack). Caller ends the activation.
export function basicAttack(state, attacker, defender) {
  const events = resolveHit(state, attacker, defender, {});
  if (defender.alive && attacker.alive && state.phase === 'battle') {
    const d = dist(attacker, defender);
    if (d >= defender.rng[0] && d <= defender.rng[1]) {
      pushLog(state, `${defender.name} counterattacks!`, 'info');
      events.push(...resolveHit(state, defender, attacker, { noCounter: true }));
    }
  }
  return events;
}

// Ability targets from the unit's current tile: list of {unit} or {x,y}.
export function abilityTargets(state, unit, abilityId) {
  const ab = ABILITIES[abilityId];
  if (!ab) return [];
  const inRange = (x, y) => { const d = Math.abs(x - unit.x) + Math.abs(y - unit.y); return d >= ab.range[0] && d <= ab.range[1]; };
  if (ab.kind === 'wave' || ab.kind === 'summon') return [{ x: unit.x, y: unit.y, self: true }];
  if (ab.kind === 'dash') {
    const out = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
      for (let i = 1; i <= ab.range[1]; i++) {
        const x = unit.x + dx * i, y = unit.y + dy * i;
        if (!inGrid(x, y) || terrainAt(state, x, y).cost >= 99 || unitAt(state, x, y)?.side === unit.side) break;
        out.push({ x, y, dx, dy, steps: i });
      }
    return out;
  }
  const wantAlly = ab.kind === 'heal' || ab.kind === 'ward';
  return state.units
    .filter((u) => u.alive && (wantAlly ? u.side === unit.side : u.side !== unit.side) && inRange(u.x, u.y))
    .map((u) => ({ unit: u, x: u.x, y: u.y }));
}

// Execute an ability. Returns events; sets cooldown.
export function useAbility(state, unit, abilityId, target) {
  const ab = ABILITIES[abilityId];
  const events = [{ type: 'ability', unit, ability: abilityId, target }];
  pushLog(state, `${ab.icon} ${unit.name} uses ${ab.name}!`, unit.side === 'hero' ? 'good' : 'bad');
  const foesHit = [];
  if (ab.kind === 'strike' || ab.kind === 'mark') {
    const t = target.unit;
    if (ab.kind === 'mark') { applyStatus(state, t, ab.status); events.push({ type: 'status', unit: t, status: ab.status }); }
    else events.push(...resolveHit(state, unit, t, { power: unit.atk + ab.power - 6, hit: ab.hit, status: ab.status, knock: ab.knock, noCounter: true }));
  } else if (ab.kind === 'splash') {
    const cx = target.x, cy = target.y;
    events.push({ type: 'splash', x: cx, y: cy, ability: abilityId });
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const u = unitAt(state, cx + dx, cy + dy);
      if (u && u.side !== unit.side) {
        foesHit.push(u);
        events.push(...resolveHit(state, unit, u, { power: unit.atk + ab.power - 6, hit: ab.hit, status: ab.status, noCounter: true }));
      }
    }
  } else if (ab.kind === 'chain') {
    let from = unit, pool = foes(state).filter((f) => f.side !== unit.side);
    let next = target.unit;
    for (let leap = 0; leap < ab.leaps && next; leap++) {
      events.push({ type: 'bolt', from: { x: from.x, y: from.y }, to: { x: next.x, y: next.y } });
      events.push(...resolveHit(state, unit, next, { power: unit.atk + ab.power - 6, hit: ab.hit, lightning: true, noCounter: true }));
      pool = pool.filter((f) => f !== next && f.alive);
      from = next;
      next = pool.filter((f) => dist(from, f) <= 3).sort((a, b) => dist(from, a) - dist(from, b))[0] || null;
    }
  } else if (ab.kind === 'dash') {
    const { dx, dy, steps } = target;
    for (let i = 1; i <= steps; i++) {
      const u = unitAt(state, unit.x + dx * i, unit.y + dy * i);
      if (u && u.side !== unit.side) foesHit.push(u);
    }
    unit.x += dx * steps; unit.y += dy * steps;
    events.push({ type: 'dashTo', unit, x: unit.x, y: unit.y });
    for (const u of foesHit) if (u.alive)
      events.push(...resolveHit(state, unit, u, { power: unit.atk + ab.power - 6, hit: ab.hit, noCounter: true }));
  } else if (ab.kind === 'heal') {
    events.push(...healUnit(state, target.unit, ab.power, ab.name));
  } else if (ab.kind === 'ward') {
    const t = target.unit;
    t.shield = Math.max(t.shield, ab.power);
    applyStatus(state, t, 'shield');
    for (const bad of ['poison', 'burn', 'rooted']) delete t.statuses[bad];
    events.push({ type: 'ward', unit: t, amount: ab.power });
    pushLog(state, `${t.name} gains a ${ab.power} HP bark shield and is cleansed.`, 'good');
  } else if (ab.kind === 'wave') {
    events.push({ type: 'wave', x: unit.x, y: unit.y });
    for (const u of state.units.filter((o) => o.alive && o.side !== unit.side && dist(unit, o) <= 2)) {
      events.push(...resolveHit(state, unit, u, { power: unit.atk + ab.power - 6, hit: ab.hit, status: ab.status, knock: ab.knock, noCounter: true }));
    }
  } else if (ab.kind === 'summon') {
    let spawned = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
      if (spawned >= 2) break;
      const x = unit.x + dx, y = unit.y + dy;
      if (inGrid(x, y) && !unitAt(state, x, y) && terrainAt(state, x, y).cost < 99) {
        const u = makeUnit('husk', x, y, { level: 2 });
        state.units.push(u);
        events.push({ type: 'summon', unit: u });
        spawned++;
      }
    }
    pushLog(state, `🌱 ${spawned} thorn husks answer the Rootheart!`, 'warn');
  }
  const cd = Math.max(1, ab.cd - (unit.side === 'hero' ? state.cdBonus : 0));
  if (abilityId === unit.ability) unit.cd = cd; else unit.cd2 = cd;
  checkEnd(state);
  return events;
}

export function checkEnd(state) {
  if (state.phase !== 'battle') return state.phase;
  const o = state.map.objective;
  if (heroes(state).length === 0) state.phase = 'lost';
  else if (o.kind === 'boss' && !state.units.some((u) => u.alive && u.boss)) state.phase = 'won';
  else if (foes(state).length === 0 && !(state.map.waves || []).some((w) => w.round > state.round)) state.phase = 'won';
  else if (o.kind === 'seize' && heroes(state).some((h) => state.terrain[h.y][h.x] === 'A')) state.phase = 'won';
  else if (o.kind === 'defend' && state.gateHp <= 0) state.phase = 'lost';
  else if (o.kind === 'defend' && state.round > o.rounds) state.phase = 'won';
  if (state.phase === 'won') pushLog(state, '🌻 Victory! The garden breathes again.', 'good');
  if (state.phase === 'lost') pushLog(state, '🥀 The blight takes the garden…', 'bad');
  return state.phase;
}

// Advance to the next living unit; wraps into a new round. Returns its upkeep events.
export function advanceTurn(state) {
  if (state.phase !== 'battle') return [];
  let guard = 0;
  while (guard++ < 200) {
    state.turnIdx++;
    if (state.turnIdx >= state.order.length) {
      state.round++;
      checkEnd(state);
      if (state.phase !== 'battle') return [];
      beginRound(state);
      pushLog(state, `— Round ${state.round} —`, 'info');
      if (state.map.objective.kind === 'defend')
        pushLog(state, `The gate holds (${state.gateHp}/${state.gateMax} HP). ${Math.max(0, state.map.objective.rounds - state.round + 1)} rounds to go.`, 'info');
    }
    const unit = current(state);
    if (!unit || !unit.alive) continue;
    const events = startActivation(state, unit);
    if (!unit.alive) { events.push(...advanceTurn(state)); return events; }
    checkEnd(state);
    return events;
  }
  return [];
}

// Stars for a won map: 1 win + 1 at/under par + 1 no warden deaths.
export function starsFor(state) {
  if (state.phase !== 'won') return 0;
  return 1 + (state.round <= state.map.par ? 1 : 0) + (state.deaths === 0 ? 1 : 0);
}

// --- AI planner -------------------------------------------------------------
// Scores every (destination, action) pair for a unit and returns the best.
// Used for enemy turns in the browser and for both sides in the bot.
export function planAction(state, unit) {
  const foesOf = state.units.filter((u) => u.alive && u.side !== unit.side);
  const alliesOf = state.units.filter((u) => u.alive && u.side === unit.side);
  const spots = [...reachable(state, unit).values()];
  let best = null;
  const consider = (score, plan) => { if (!best || score > best.score) best = { score, ...plan }; };

  // Simulate standing on a spot without mutating the real unit for long.
  const ox = unit.x, oy = unit.y;
  for (const spot of spots) {
    unit.x = spot.x; unit.y = spot.y;
    const terr = terrainAt(state, spot.x, spot.y);
    let base = -spot.cost * 0.15;
    if (terr.avo) base += 1.2;
    if (terr.def) base += terr.def * 0.9;
    if (terr.sun) base += 1.6;
    if (terr.hurt) base -= 4;
    if (terr.heal && unit.hp < unit.maxHp - 2) base += 1.5;
    // Danger: standing where many foes can reach is costly for the fragile.
    let danger = 0;
    for (const f of foesOf) if (dist(spot, f) <= f.move + f.rng[1]) danger += f.atk * 0.32;
    base -= danger * (unit.hp < unit.maxHp * 0.45 ? 0.38 : 0.2);
    // Objective pressure.
    if (state.map.objective.kind === 'seize' && unit.side === 'hero') {
      const altar = findTile(state, 'A');
      if (altar) base -= dist(spot, altar) * 0.55;
    }
    if (state.map.objective.kind === 'defend') {
      const gate = findTile(state, 'G');
      if (gate) base -= dist(spot, gate) * (unit.side === 'foe' ? 0.7 : 0.25);
    }
    // Approach the nearest foe when nothing better is on.
    const nearest = Math.min(...foesOf.map((f) => dist(spot, f)), 99);
    consider(base - nearest * 1.05, { dest: spot, action: { kind: 'wait' } });

    // Basic attacks from here.
    for (const f of foesOf) {
      const d = dist(spot, f);
      if (d < unit.rng[0] || d > unit.rng[1]) continue;
      const fc = forecast(state, unit, f);
      let score = base + expectedDamage(fc) * 1.15 + (fc.lethal ? 26 : 0);
      if (f.boss) score += 4;
      if (fc.counter) score -= expectedDamage(fc.counter) * 0.75 + (fc.counter.lethal ? 22 : 0);
      consider(score, { dest: spot, action: { kind: 'attack', target: f } });
    }
    // Attacking the gate (defend map, foes only).
    if (unit.side === 'foe' && state.map.objective.kind === 'defend' && state.gateHp > 0) {
      const gate = findTile(state, 'G');
      if (gate && dist(spot, gate) >= unit.rng[0] && dist(spot, gate) <= unit.rng[1] && !unitAt(state, gate.x, gate.y))
        consider(base + 13, { dest: spot, action: { kind: 'gate' } });
    }
    // Abilities from here.
    for (const [abilityId, cd] of [[unit.ability, unit.cd], [unit.ability2, unit.cd2]]) {
      if (!abilityId || cd > 0) continue;
      const ab = ABILITIES[abilityId];
      for (const target of abilityTargets(state, unit, abilityId)) {
        let score = base + scoreAbility(state, unit, ab, target, foesOf, alliesOf);
        if (score > base + 2) consider(score, { dest: spot, action: { kind: 'ability', ability: abilityId, target } });
      }
    }
  }
  unit.x = ox; unit.y = oy;
  return best || { score: 0, dest: { x: ox, y: oy, path: [] }, action: { kind: 'wait' } };
}

function expectedDamage(fc) {
  return (fc.hit / 100) * (fc.dmg * (1 - (fc.crit || 0) / 100) + (fc.critDmg || fc.dmg) * ((fc.crit || 0) / 100));
}

function scoreAbility(state, unit, ab, target, foesOf, alliesOf) {
  if (ab.kind === 'heal') {
    const missing = target.unit.maxHp - target.unit.hp;
    return missing > 4 ? Math.min(missing, ab.power) * 1.5 : -9;
  }
  if (ab.kind === 'ward') {
    const t = target.unit;
    const sick = ['poison', 'burn', 'rooted'].some((s) => t.statuses[s]);
    return (t.shield > 0 ? -9 : 7) + (sick ? 8 : 0) + (t.hp < t.maxHp * 0.5 ? 5 : 0);
  }
  if (ab.kind === 'mark') {
    return target.unit.statuses.marked ? -9 : 9 + (target.unit.boss ? 6 : 0) + target.unit.maxHp * 0.08;
  }
  if (ab.kind === 'summon') return foesOf.length >= 0 && alliesOf.length < 7 ? 16 : -9;
  if (ab.kind === 'wave') {
    const near = foesOf.filter((f) => dist(unit, f) <= 2);
    return near.length ? near.length * 9 : -9;
  }
  if (ab.kind === 'splash') {
    let score = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const u = unitAt(state, target.x + dx, target.y + dy);
      if (u && u.side !== unit.side) {
        score += 6 + (ab.status === 'soaked' && !u.statuses.soaked ? 5 : 0) + (u.hp <= 6 ? 12 : 0);
      }
    }
    return score || -9;
  }
  if (ab.kind === 'chain') {
    let score = 0, from = target.unit, pool = foesOf.filter((f) => f !== target.unit);
    for (let leap = 0; leap < ab.leaps && from; leap++) {
      const fc = forecast(state, unit, from, { power: unit.atk + ab.power - 6, hit: ab.hit, lightning: true, noCounter: true });
      score += expectedDamage(fc) * 1.2 + (fc.lethal ? 24 : 0);
      const next = pool.filter((f) => dist(from, f) <= 3).sort((a, b) => dist(from, a) - dist(from, b))[0];
      pool = pool.filter((f) => f !== next);
      from = next;
    }
    return score;
  }
  if (ab.kind === 'dash') {
    let score = 0;
    for (let i = 1; i <= target.steps; i++) {
      const u = unitAt(state, unit.x + target.dx * i, unit.y + target.dy * i);
      if (u && u.side !== unit.side) score += 10 + (u.hp <= 9 ? 14 : 0);
    }
    return score || -9;
  }
  // strike-like abilities
  const fc = forecast(state, unit, target.unit, { power: unit.atk + ab.power - 6, hit: ab.hit, noCounter: true });
  let score = expectedDamage(fc) * 1.15 + (fc.lethal ? 26 : 0);
  if (ab.knock) {
    const beyond = { x: target.unit.x + Math.sign(target.unit.x - unit.x) * ab.knock, y: target.unit.y + Math.sign(target.unit.y - unit.y) * ab.knock };
    if (inGrid(beyond.x, beyond.y) && state.terrain[beyond.y][beyond.x] === 'w') score += 30;
    if (inGrid(beyond.x, beyond.y) && state.terrain[beyond.y][beyond.x] === 'b') score += 6;
  }
  if (ab.status && !target.unit.statuses[ab.status]) score += 5;
  return score;
}

export function findTile(state, glyph) {
  for (let y = 0; y < GRID_H; y++)
    for (let x = 0; x < GRID_W; x++)
      if (state.terrain[y][x] === glyph) return { x, y };
  return null;
}

// Execute a planned action (AI/bot). Returns events.
export function executePlan(state, unit, plan) {
  const events = [];
  if (plan.dest && (plan.dest.x !== unit.x || plan.dest.y !== unit.y)) {
    unit.facing = plan.dest.x >= unit.x ? 1 : -1;
    unit.x = plan.dest.x; unit.y = plan.dest.y; unit.moved = true;
    events.push({ type: 'move', unit, x: unit.x, y: unit.y, path: plan.dest.path || [] });
  }
  const a = plan.action;
  if (a.kind === 'attack' && a.target.alive) events.push(...basicAttack(state, unit, a.target));
  else if (a.kind === 'ability') events.push(...useAbility(state, unit, a.ability, a.target));
  else if (a.kind === 'gate') {
    const dmg = Math.max(1, unit.atk - 2);
    state.gateHp = Math.max(0, state.gateHp - dmg);
    events.push({ type: 'gateHit', amount: dmg, gateHp: state.gateHp });
    pushLog(state, `${unit.name} batters the Garden Gate for ${dmg} (${state.gateHp}/${state.gateMax})!`, 'bad');
    checkEnd(state);
  } else pushLog(state, `${unit.name} waits.`, 'info');
  unit.acted = true;
  checkEnd(state);
  return events;
}
