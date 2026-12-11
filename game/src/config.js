// Every tuning number and colour in one place. The pass is a fixed 60x30 grid of ASCII
// cells; the renderer draws one glyph per cell, so no rule below depends on the screen size.

export const GRID = { width: 60, height: 30 };
export const CELL = { width: 16, height: 18 };

/** Region rectangles, 3x3, numbered 1-9 in reading order. */
export const REGIONS = [
  { x0: 1, y0: 1, x1: 18, y1: 8 },
  { x0: 21, y0: 1, x1: 38, y1: 8 },
  { x0: 41, y0: 1, x1: 58, y1: 8 },
  { x0: 1, y0: 11, x1: 18, y1: 18 },
  { x0: 21, y0: 11, x1: 38, y1: 18 },
  { x0: 41, y0: 11, x1: 58, y1: 18 },
  { x0: 1, y0: 21, x1: 18, y1: 28 },
  { x0: 21, y0: 21, x1: 38, y1: 28 },
  { x0: 41, y0: 21, x1: 58, y1: 28 },
];

/** The wall bands between neighbouring regions (two cells thick). */
export const BANDS = { vertical: [19, 39], horizontal: [9, 19] };

export const PLAYER_START_HP = 10;
export const PLAYER_START_RATIONS = 2;

export const COST = {
  darkStep: 1, // HP lost per step in a dark cave without a Lantern
  curseStep: 2, // HP lost per step on cursed ground without a Ward
  altarRepel: 3, // HP lost touching the altar without a Ward
  fight: { bandit: 2, troll: 3, wraith: 2, snake: 1, beast: 3 },
  sneakFail: 2,
  bribeRations: 2,
  beastBribeRations: 3,
  lureRations: 1,
  lureTurns: 2,
  springHeal: 3,
  rationPickup: 2,
};

export const SNEAK_BASE = 0.65; // success chance, less 0.05 per point of noise, floor 0.15
export const FOG_RADIUS = 6; // cells of clear sight once the storm rolls in

export const PALETTE = {
  backdrop: '#0d1117',
  floor: '#6b7a8d',
  floorDark: '#3a4552',
  wall: '#e6edf3',
  rock: '#8b949e',
  chasm: '#4fc3f7',
  dark: '#565f89',
  cursed: '#c678dd',
  tree: '#4caf50',
  gear: '#ffa657',
  ration: '#f2c94c',
  spring: '#7ee787',
  encounter: '#ff7b72',
  quest: '#ffd700',
  player: '#ffd700',
  region: '#79c0ff',
  panel: '#161b22',
  panelBorder: '#30363d',
  text: '#e6edf3',
  muted: '#8b949e',
  dim: '#30363d',
};

export const FONT = 'ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace';
