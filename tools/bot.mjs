// Headless playtest bot: the in-game AI planner plays both sides through
// seeded battles on every campaign map, at campaign-realistic hero levels.
// Run: node tools/bot.mjs [battlesPerMap]
import { makeBattle, current, planAction, executePlan, advanceTurn, startActivation } from '../game/src/engine.js';
import { MAPS, ROSTER } from '../game/src/data.js';

const perMap = Number(process.argv[2] || 40);
let allOk = true;

for (let mapIndex = 0; mapIndex < MAPS.length; mapIndex++) {
  const level = 1 + mapIndex; // heroes gain a level per cleared map
  const levels = Object.fromEntries(ROSTER.map((r) => [r.id, level]));
  let wins = 0, rounds = 0, deaths = 0, stuck = 0;
  for (let i = 0; i < perMap; i++) {
    const state = makeBattle(mapIndex, 1000 * (mapIndex + 1) + i * 37 + 11, { levels, bonus: {} });
    let guard = 0;
    startActivation(state, current(state));
    while (state.phase === 'battle' && guard++ < 600) {
      const unit = current(state);
      if (!unit || !unit.alive) { advanceTurn(state); continue; }
      executePlan(state, unit, planAction(state, unit));
      if (state.phase === 'battle') advanceTurn(state);
    }
    if (guard >= 600) stuck++;
    if (state.phase === 'won') wins++;
    rounds += state.round;
    deaths += state.deaths;
  }
  const rate = wins / perMap;
  console.log(
    `${MAPS[mapIndex].name.padEnd(30)} heroes Lv${level}  wins ${wins}/${perMap}` +
    `  avg rounds ${(rounds / perMap).toFixed(1)} (par ${MAPS[mapIndex].par})` +
    `  avg warden deaths ${(deaths / perMap).toFixed(2)}${stuck ? `  STUCK ${stuck}` : ''}`,
  );
  if (rate < 0.55 || stuck) allOk = false;
}
console.log(allOk ? 'BOT: all maps winnable, no stuck battles.' : 'BOT: balance problems found (see above).');
process.exit(allOk ? 0 : 1);
