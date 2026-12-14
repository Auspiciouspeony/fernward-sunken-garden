# fernward-sunken-garden

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Auspiciouspeony/fernward-sunken-garden/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Auspiciouspeony/fernward-sunken-garden/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**FERNWARD — Tactics of the Sunken Garden.** A complete turn-based tactics
campaign in the browser: six tiny wardens (a beetle knight, a frog lancer, a
bee archer, a stormcap sage, a turtle guardian and a fox duelist) defend a
sunlit ruined garden against the blight, across five groves that end at the
Old Rootheart, the garden's first tree turned against it.

## How it plays

- **Initiative turns** — every unit acts once per round in SPD order, and the
  strip at the bottom shows that exact order with HP bars and ability pips.
- **Readable combos** — Pip soaks a crowd with Pond Splash, then Morel's
  Stormcap Tempest lightning deals **double** to soaked foes as it leaps
  between them. Sella's Pollen Mark adds +3 to every hit. Bram shoves foes
  into bramble or deep water (they drown). Fen dashes through a line,
  striking everyone he passes. Tova shields and cleanses.
- **Honest forecasts** — hovering a foe shows damage, hit %, crit, the
  reasons behind the numbers (sunbeam, high stone, MARKED, SOAKED),
  counterattack damage and a LETHAL warning before you commit.
- **Terrain that matters** — sunbeams grant +3 ATK, fern beds +15 avoid,
  high stone +2 DEF, flowerfields heal, bramble wounds, ponds slow you down.
- **A real campaign** — rout, seize-the-altar, hold-the-gate-vs-waves and
  boss maps; stars for par and flawless clears, hero levels, choose-1-of-3
  boons between groves, and progress saved in `localStorage`.
- **Polish** — free undo until you attack, threat overlay (T), miss reasons
  in floaters and the battle log, particles, screen shake, generated
  WebAudio garden pad + birdsong + effects (no audio files), full keyboard
  and mouse play, title / campaign / help / victory / defeat screens.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
node tools/bot.mjs     # headless balance playtest: AI planner, both sides
MAKEFUN_OUTPUT_DIR=out node main.ts   # build the entry dossier locally
```

The game itself is plain static files under `game/` — no build step, no
network requests, no libraries. Open `game/index.html` through any static
server and play.

## Layout

- `game/src/data.js` — terrain, classes, abilities, campaign maps, boons
- `game/src/engine.js` — pure tactics rules + AI planner (shared with the bot)
- `game/src/render.js` — canvas renderer: garden, unit silhouettes, HUD
- `game/src/main.js` — screens, input, animation, save data, staged shots
- `game/src/audio.js` — synthesized WebAudio pad, birdsong and effects
- `tools/bot.mjs` — seeded headless playtests for balance
- `main.ts` / `vendor/makefun-game.ts` — entrypoint and kit dossier library

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
