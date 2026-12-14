// FERNWARD — data tables: terrain, classes, abilities, campaign maps, boons.
// Everything the rules and renderer need to know about *what exists* lives here;
// engine.js decides what happens, render.js decides what it looks like.

export const GRID_W = 11;
export const GRID_H = 8;

// Terrain glyphs used by the map strings below.
// cost: movement points to enter (99 = impassable). def/avo: combat bonuses for
// the unit standing on it. heal/hurt: HP change at the start of that unit's turn.
export const TERRAIN = {
  '.': { name: 'Moss',        cost: 1,  def: 0, avo: 0,  heal: 0, hurt: 0 },
  ',': { name: 'Fern bed',    cost: 1,  def: 0, avo: 15, heal: 0, hurt: 0 },
  'f': { name: 'Flowerfield', cost: 1,  def: 0, avo: 0,  heal: 2, hurt: 0 },
  's': { name: 'Sunbeam',     cost: 1,  def: 0, avo: 0,  heal: 0, hurt: 0, sun: true },
  '~': { name: 'Pond',        cost: 2,  def: 0, avo: 0,  heal: 0, hurt: 0, wet: true },
  'w': { name: 'Deep water',  cost: 99, def: 0, avo: 0,  heal: 0, hurt: 0, wet: true },
  'r': { name: 'Rubble',      cost: 2,  def: 1, avo: 0,  heal: 0, hurt: 0 },
  'h': { name: 'High stone',  cost: 2,  def: 2, avo: 10, heal: 0, hurt: 0, high: true },
  'b': { name: 'Bramble',     cost: 2,  def: 0, avo: 0,  heal: 0, hurt: 3 },
  'T': { name: 'Old tree',    cost: 99, def: 0, avo: 0,  heal: 0, hurt: 0, block: true },
  'R': { name: 'Ruined wall', cost: 99, def: 0, avo: 0,  heal: 0, hurt: 0, block: true },
  'G': { name: 'Garden gate', cost: 1,  def: 1, avo: 0,  heal: 0, hurt: 0, gate: true },
  'A': { name: 'Sun altar',   cost: 1,  def: 1, avo: 0,  heal: 3, hurt: 0, altar: true },
};

// Status effects. `turns` counts down at the start of the bearer's activation.
export const STATUS = {
  soaked: { label: 'SOAKED', icon: '💧', color: '#2e9fd8', turns: 2,
            text: 'Lightning deals double damage to soaked units.' },
  marked: { label: 'MARKED', icon: '◎', color: '#e2543e', turns: 2,
            text: 'Takes +3 damage from every hit.' },
  rooted: { label: 'ROOTED', icon: '🌿', color: '#4d9e4d', turns: 1,
            text: 'Cannot move this activation.' },
  poison: { label: 'POISON', icon: '☠', color: '#8e5bb5', turns: 3,
            text: 'Loses 3 HP at the start of each activation.' },
  burn:   { label: 'BURNING', icon: '🔥', color: '#e07b2a', turns: 2,
            text: 'Loses 4 HP at the start of each activation.' },
  shield: { label: 'SHIELDED', icon: '🛡', color: '#3e8ea8', turns: 2,
            text: 'A bark shield absorbs damage first.' },
};

// Ability kinds understood by engine.js:
//   strike  single target damage (+ optional status / knockback)
//   chain   damage that leaps to nearby foes (soaked foes take double)
//   splash  damage + status in a plus-shaped area around the target tile
//   line    damage every foe in a straight line from the user
//   dash    move through a line, damaging every foe passed
//   heal    restore HP to an ally (+ optional shield / cleanse)
//   ward    shield an ally and cleanse their bad statuses
//   mark    apply a status at range, no damage roll
//   wave    damage + knockback every foe within radius of the user
//   summon  call reinforcements on free tiles near the user
export const ABILITIES = {
  slam:     { name: 'Shield Slam', icon: '🪲', kind: 'strike', cd: 3, range: [1, 1], power: 6, hit: 90,
              knock: 2, status: 'rooted',
              text: 'Shove a foe 2 tiles and root it. Slam it into bramble or deep water!' },
  splash:   { name: 'Pond Splash', icon: '💦', kind: 'splash', cd: 3, range: [1, 2], power: 4, hit: 100,
              status: 'soaked',
              text: 'Soak a plus-shaped area. Soaked foes take DOUBLE lightning damage.' },
  pollen:   { name: 'Pollen Mark', icon: '🌼', kind: 'mark', cd: 2, range: [2, 4], power: 0, hit: 100,
              status: 'marked',
              text: 'Mark a foe: it takes +3 damage from every hit for 2 turns.' },
  tempest:  { name: 'Stormcap Tempest', icon: '⚡', kind: 'chain', cd: 3, range: [2, 3], power: 9, hit: 95,
              leaps: 3, lightning: true,
              text: 'Lightning leaps to up to 3 foes. SOAKED foes take double!' },
  ward:     { name: 'Bark Ward', icon: '🐢', kind: 'ward', cd: 3, range: [0, 2], power: 10, hit: 100,
              text: 'Give an ally a 10 HP bark shield and cleanse poison, burn and roots.' },
  dash:     { name: 'Foxfire Dash', icon: '🦊', kind: 'dash', cd: 3, range: [1, 4], power: 8, hit: 95,
              text: 'Dash in a straight line through foes, striking each one you pass.' },
  sting:    { name: 'Venom Sting', icon: '🐝', kind: 'strike', cd: 3, range: [1, 1], power: 5, hit: 95,
              status: 'poison', text: 'A poisonous sting: 3 HP a turn for 3 turns.' },
  spit:     { name: 'Acid Spit', icon: '🫧', kind: 'strike', cd: 2, range: [2, 3], power: 7, hit: 85,
              status: 'soaked', text: 'Corrosive spit that also soaks its target.' },
  spores:   { name: 'Spore Burst', icon: '🍄', kind: 'splash', cd: 3, range: [2, 3], power: 5, hit: 90,
              status: 'poison', text: 'A bursting cloud of poisonous spores.' },
  maul:     { name: 'Bramble Maul', icon: '🌵', kind: 'strike', cd: 3, range: [1, 1], power: 9, hit: 85,
              knock: 1, text: 'A huge thorned swing that knocks its target back.' },
  rootwave: { name: 'Root Wave', icon: '🌳', kind: 'wave', cd: 3, range: [0, 0], power: 7, hit: 90,
              knock: 1, status: 'rooted',
              text: 'Roots erupt around the Rootheart, damaging and rooting everyone near.' },
  summon:   { name: 'Call the Blight', icon: '🌱', kind: 'summon', cd: 4, range: [0, 0], power: 0, hit: 100,
              text: 'The Rootheart calls two thorn husks from the soil.' },
  mend:     { name: 'Sap Mend', icon: '🍯', kind: 'heal', cd: 3, range: [0, 2], power: 12, hit: 100,
              text: 'Warm sap knits wounds: restore 12 HP to an ally.' },
};

// Unit classes. atk/def/spd drive combat and initiative; rng is [min, max]
// attack distance (Manhattan); move is movement points per activation.
export const CLASSES = {
  // --- the six wardens (player) ---
  knight:  { name: 'Beetle Knight', side: 'hero', hp: 34, atk: 11, def: 5, spd: 5, move: 4, rng: [1, 1],
             hit: 92, crit: 8, ability: 'slam', color: '#31517d', accent: '#e8b64c', glyph: '🪲',
             blurb: 'A horned shell and an unbreakable vow.' },
  lancer:  { name: 'Frog Lancer', side: 'hero', hp: 27, atk: 10, def: 3, spd: 8, move: 5, rng: [1, 2],
             hit: 90, crit: 12, ability: 'splash', color: '#3f9e4d', accent: '#d8f0a0', glyph: '🐸',
             blurb: 'Sets up the storm: soak first, strike second.' },
  archer:  { name: 'Bee Archer', side: 'hero', hp: 22, atk: 10, def: 2, spd: 9, move: 5, rng: [2, 4],
             hit: 94, crit: 15, ability: 'pollen', color: '#e0a81e', accent: '#3a2c14', glyph: '🐝',
             blurb: 'Marks the target; the garden does the rest.' },
  sage:    { name: 'Stormcap Sage', side: 'hero', hp: 23, atk: 12, def: 2, spd: 6, move: 4, rng: [2, 3],
             hit: 90, crit: 10, ability: 'tempest', color: '#7a4fa3', accent: '#ffd94d', glyph: '🍄',
             blurb: 'Her cap crackles whenever rain is near.' },
  guardian:{ name: 'Turtle Guardian', side: 'hero', hp: 32, atk: 8, def: 6, spd: 4, move: 3, rng: [1, 1],
             hit: 88, crit: 5, ability: 'ward', color: '#2e7d6b', accent: '#bfe8d8', glyph: '🐢',
             blurb: 'Slow, kind, and very hard to move.' },
  duelist: { name: 'Fox Duelist', side: 'hero', hp: 25, atk: 11, def: 3, spd: 10, move: 6, rng: [1, 1],
             hit: 93, crit: 20, ability: 'dash', color: '#d96c2c', accent: '#fff0dd', glyph: '🦊',
             blurb: 'Three steps ahead, already behind you.' },
  // --- the blight (enemy) ---
  husk:    { name: 'Thorn Husk', side: 'foe', hp: 20, atk: 9, def: 2, spd: 5, move: 4, rng: [1, 1],
             hit: 88, crit: 5, ability: null, color: '#5d4a2f', accent: '#a8c256', glyph: '🌵',
             blurb: 'An empty shell the blight walks around in.' },
  wasp:    { name: 'Blight Wasp', side: 'foe', hp: 16, atk: 9, def: 1, spd: 9, move: 6, rng: [1, 1],
             hit: 90, crit: 12, ability: 'sting', color: '#8a6d1f', accent: '#2c2110', glyph: '🐝',
             blurb: 'Fast, furious, and full of venom.' },
  slug:    { name: 'Acid Slug', side: 'foe', hp: 22, atk: 10, def: 2, spd: 4, move: 3, rng: [2, 3],
             hit: 84, crit: 5, ability: 'spit', color: '#6b8e3e', accent: '#d4e88a', glyph: '🐌',
             blurb: 'It dissolves what it cannot eat.' },
  witch:   { name: 'Spore Witch', side: 'foe', hp: 19, atk: 11, def: 1, spd: 6, move: 4, rng: [2, 3],
             hit: 88, crit: 8, ability: 'spores', color: '#9c4a6e', accent: '#f2c6da', glyph: '🍄',
             blurb: 'She sneezes; the whole grove coughs.' },
  brute:   { name: 'Bramble Brute', side: 'foe', hp: 36, atk: 13, def: 4, spd: 4, move: 4, rng: [1, 1],
             hit: 84, crit: 8, ability: 'maul', color: '#4a5d23', accent: '#c94f38', glyph: '🦔',
             blurb: 'A hedge that learned to hate.' },
  mender:  { name: 'Sap Mender', side: 'foe', hp: 20, atk: 7, def: 2, spd: 6, move: 4, rng: [1, 2],
             hit: 85, crit: 3, ability: 'mend', color: '#a8732a', accent: '#ffe9b0', glyph: '🍯',
             blurb: 'It patches the blight back together.' },
  boss:    { name: 'The Old Rootheart', side: 'foe', hp: 78, atk: 14, def: 4, spd: 6, move: 3, rng: [1, 2],
             hit: 90, crit: 10, ability: 'rootwave', ability2: 'summon', color: '#3d2b1a', accent: '#e2543e',
             glyph: '🌳', boss: true,
             blurb: 'The garden’s first tree, turned against it.' },
};

// The six wardens by name — the campaign roster.
export const ROSTER = [
  { id: 'bram',  name: 'Bram',  cls: 'knight' },
  { id: 'pip',   name: 'Pip',   cls: 'lancer' },
  { id: 'sella', name: 'Sella', cls: 'archer' },
  { id: 'morel', name: 'Morel', cls: 'sage' },
  { id: 'tova',  name: 'Tova',  cls: 'guardian' },
  { id: 'fen',   name: 'Fen',   cls: 'duelist' },
];

// Campaign maps. rows: 8 strings of 11 terrain glyphs. heroes/foes: [classOrRosterId, x, y].
// objective kinds: rout (defeat all), seize (stand on the altar), defend (hold the
// gate for N rounds), boss (defeat the Rootheart).
export const MAPS = [
  {
    id: 'gate', name: 'I · The Moss Gate', par: 6, objective: { kind: 'rout' },
    intro: 'Thorn husks have taken the Moss Gate. Drive them out, wardens!',
    rows: [
      '....,,.....',
      '..T....,,..',
      '.,...hh....',
      '....hh..b..',
      '..,,....b..',
      '....~~.....',
      '..f.~~..,..',
      '....,,.....',
    ],
    heroes: [['bram', 1, 3], ['pip', 1, 4], ['sella', 0, 2], ['morel', 0, 5], ['tova', 1, 6], ['fen', 0, 4]],
    foes: [['husk', 8, 2], ['husk', 9, 4], ['husk', 8, 5], ['wasp', 9, 1], ['slug', 10, 6], ['husk', 7, 3]],
  },
  {
    id: 'pond', name: 'II · Lilypond Crossing', par: 7, objective: { kind: 'seize' },
    intro: 'Seize the Sun Altar across the lilypond — or rout the blight first.',
    rows: [
      '....ww...A.',
      '..,.ww..h..',
      '....~~....,',
      '.f..~~..b..',
      '....~~..b..',
      ',,..~~.....',
      '....ww..,..',
      '..f.ww.....',
    ],
    heroes: [['bram', 1, 3], ['pip', 2, 4], ['sella', 0, 2], ['morel', 0, 5], ['tova', 1, 6], ['fen', 2, 2]],
    foes: [['husk', 7, 2], ['slug', 8, 4], ['wasp', 9, 6], ['witch', 9, 1], ['husk', 6, 5], ['brute', 8, 3], ['mender', 10, 2]],
  },
  {
    id: 'gatehold', name: 'III · Hold the Garden Gate', par: 8, objective: { kind: 'defend', rounds: 6 },
    intro: 'The blight comes in waves. Keep the Garden Gate standing for 6 rounds!',
    rows: [
      '.....R.....',
      '..,,.R..,..',
      '.....R.....',
      '..f..G..b..',
      '.....R..b..',
      '.,...R.....',
      '.....R..,,.',
      '..,,.R.....',
    ],
    heroes: [['bram', 4, 3], ['pip', 4, 2], ['sella', 3, 1], ['morel', 3, 5], ['tova', 4, 4], ['fen', 4, 6]],
    foes: [['husk', 8, 2], ['husk', 9, 4], ['wasp', 9, 1], ['slug', 10, 5], ['husk', 8, 6]],
    waves: [
      { round: 3, foes: [['wasp', 10, 2], ['husk', 10, 4], ['witch', 10, 6]] },
      { round: 5, foes: [['brute', 10, 3], ['husk', 10, 5], ['mender', 10, 1]] },
    ],
    gateHp: 30,
  },
  {
    id: 'ruins', name: 'IV · The Sunken Ruins', par: 8, objective: { kind: 'rout' },
    intro: 'Sunbeams empower whoever stands in them (+3 ATK). Use the light!',
    rows: [
      '..R..s...R.',
      '..R.....s..',
      '....hh.....',
      '.s..hh..b..',
      '....,,..b..',
      '..b....s...',
      '.b..~~.....',
      '....~~..,..',
    ],
    heroes: [['bram', 1, 4], ['pip', 2, 3], ['sella', 0, 2], ['morel', 0, 5], ['tova', 1, 6], ['fen', 2, 5]],
    foes: [['brute', 8, 3], ['witch', 9, 1], ['wasp', 8, 6], ['slug', 10, 4], ['husk', 7, 2], ['husk', 7, 5], ['mender', 10, 2], ['wasp', 9, 7]],
  },
  {
    id: 'heart', name: 'V · The Old Rootheart', par: 9, objective: { kind: 'boss' },
    intro: 'The first tree of the garden has turned. Soak it, mark it, fell it!',
    rows: [
      '..T..s...T.',
      '.....,.....',
      '.,..hhh....',
      '....hAh....',
      '..b.hhh..b.',
      '.....,.....',
      '.f..~~~..f.',
      '....~~~....',
    ],
    heroes: [['bram', 2, 4], ['pip', 3, 5], ['sella', 1, 2], ['morel', 1, 5], ['tova', 2, 6], ['fen', 3, 2]],
    foes: [['boss', 8, 3], ['witch', 9, 1], ['slug', 10, 5], ['husk', 7, 5], ['wasp', 9, 6], ['mender', 10, 2]],
  },
];

// Between-map boons: pick 1 of 3 after each victory. Applied to the whole roster.
export const BOONS = [
  { id: 'sap',    icon: '🍯', name: 'Golden Sap',    text: 'All wardens +4 max HP and heal fully.' },
  { id: 'thorns', icon: '🌹', name: 'Thorn Polish',  text: 'All wardens +1 ATK.' },
  { id: 'bark',   icon: '🪵', name: 'Ironbark',      text: 'All wardens +1 DEF.' },
  { id: 'boots',  icon: '🍃', name: 'Leaf Boots',    text: 'All wardens +1 MOV.' },
  { id: 'pollen', icon: '🌼', name: 'Lucky Pollen',  text: 'All wardens +6% crit.' },
  { id: 'rain',   icon: '🌦', name: 'Rain Charm',    text: 'Abilities recharge 1 turn faster.' },
];

export const TIPS = [
  'Pip soaks a crowd with Pond Splash — then Morel’s lightning deals DOUBLE.',
  'Sella’s Pollen Mark adds +3 to every hit. Mark the brute, then focus it.',
  'Shield Slam foes into bramble (3 dmg) or deep water (they drown!).',
  'Standing in a sunbeam grants +3 ATK. Fern beds grant +15 avoid.',
  'Press T to see every tile the blight can reach next turn.',
  'Undo (U) is free until you attack. Plan boldly!',
  'Fen’s Foxfire Dash strikes every foe he passes through.',
  'Tova’s Bark Ward cleanses poison and roots — save it for the wasps.',
];
