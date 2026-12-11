// The game's rules and state, with no drawing and no browser in it: a seeded mountain pass
// of 9 regions, one quest per seed, gear-gated hazards, tactical encounters, a pass that
// changes when the player backtracks, and death or triumph ending the run. move() takes one
// turn per step; resolveEncounter() spends the choice. Nothing here allocates after
// createWorld returns except the short trail log.
import { BANDS, COST, FOG_RADIUS, GRID, PLAYER_START_HP, PLAYER_START_RATIONS, REGIONS, SNEAK_BASE } from './config.js';
import { createRandom, randomInt, shuffle } from './random.js';

export const THEMES = {
  meadow: 'high meadow',
  chasm: 'chasm pass',
  dark: 'dark cave',
  cursed: 'cursed ruins',
  forest: 'pine forest',
  rocky: 'rocky scree',
};

const ENCOUNTER_KINDS = {
  bandit: { name: 'a hungry bandit', char: 'b' },
  troll: { name: 'a rock troll', char: 't' },
  wraith: { name: 'a pale wraith', char: 'g' },
  snake: { name: 'a coiled mountain snake', char: 's' },
};

const GEAR_KINDS = {
  rope: { name: 'Rope', char: 'R', note: 'Chasms can be crossed now.' },
  lantern: { name: 'Lantern', char: 'L', note: 'The dark holds no fear now.' },
  ward: { name: 'Ward', char: 'W', note: 'The curse cannot touch you now.' },
};

const QUEST_KINDS = {
  relic: { name: 'Sun Relic', label: '*', text: 'Recover the Sun Relic' },
  curse: { name: 'old altar', label: 'A', text: 'Break the curse at the old altar' },
  beast: { name: 'beast of the peaks', label: 'B', text: 'Drive out the beast of the peaks' },
};

/** The region number (1-9) of a cell; band cells count toward the region on their far side. */
export function regionAt(x, y) {
  const col = x < 19 ? 0 : x < 39 ? 1 : 2;
  const row = y < 9 ? 0 : y < 19 ? 1 : 2;
  return row * 3 + col + 1;
}

/** Compass words for a region seen from region 1 (top-left). */
function compassOf(region) {
  const col = (region - 1) % 3;
  const row = Math.floor((region - 1) / 3);
  const vertical = ['north', 'the middle heights', 'south'][row];
  const horizontal = ['west', 'the middle', 'east'][col];
  if (row === 1 && col === 1) return 'the heart of the pass';
  if (row === 1) return `${horizontal}, through the middle heights`;
  if (col === 1) return `${vertical}, through the middle heights`;
  return `${vertical}-${horizontal}`;
}

function themePhrase(theme) {
  if (theme === 'chasm') return 'beyond the chasm — bring a rope';
  if (theme === 'dark') return 'in the dark cave — bring a lantern';
  if (theme === 'cursed') return 'among the cursed ruins — bring a ward';
  if (theme === 'forest') return 'past the pines';
  if (theme === 'rocky') return 'across the scree';
  return 'in the high meadow';
}

export function createWorld(seed) {
  const state = {
    seed,
    grid: [],
    player: { x: 0, y: 0 },
    hp: PLAYER_START_HP,
    maxHp: PLAYER_START_HP,
    rations: PLAYER_START_RATIONS,
    noise: 0,
    turn: 0,
    gear: { rope: false, lantern: false, ward: false },
    quest: { type: 'relic', name: '', text: '', targetRegion: 1, target: { x: 0, y: 0 }, label: '*' },
    clue: '',
    themes: [],
    encounters: [],
    gearSpots: [],
    items: [],
    doors: [],
    visited: [false, false, false, false, false, false, false, false, false],
    fog: false,
    changes: 0,
    menu: null,
    over: false,
    won: false,
    deathCause: '',
    log: [],
    faced: 0,
    driven: 0,
  };
  let gen = createRandom(seed);
  let play = createRandom((seed ^ 0x9e3779b9) | 0);

  function log(message) {
    state.log.push(message);
    if (state.log.length > 40) state.log.shift();
  }

  function inBounds(x, y) {
    return x >= 0 && x < GRID.width && y >= 0 && y < GRID.height;
  }

  function tile(x, y) {
    return state.grid[y][x];
  }

  function setTile(x, y, ch) {
    state.grid[y][x] = ch;
  }

  function walkableChar(ch, rope) {
    if (ch === '.' || ch === ':' || ch === '%') return true;
    if (ch === '=' && rope) return true;
    return false;
  }

  function occupied(x, y) {
    for (const g of state.gearSpots) if (!g.taken && g.x === x && g.y === y) return true;
    for (const e of state.encounters) if (e.alive && e.x === x && e.y === y) return true;
    for (const item of state.items) if (!item.taken && item.x === x && item.y === y) return true;
    if (state.quest.target.x === x && state.quest.target.y === y) return true;
    return false;
  }

  function encounterAt(x, y) {
    for (const e of state.encounters) if (e.alive && e.x === x && e.y === y) return e;
    return null;
  }

  function gearSpotAt(x, y) {
    for (const g of state.gearSpots) if (!g.taken && g.x === x && g.y === y) return g;
    return null;
  }

  function itemAt(x, y) {
    for (const item of state.items) if (!item.taken && item.x === x && item.y === y) return item;
    return null;
  }

  /** Breadth-first path from (sx, sy) to (tx, ty); null when unreachable. Encounters block the way unless they are the target cell. */
  function findPath(sx, sy, tx, ty, rope) {
    if (sx === tx && sy === ty) return [];
    const key = (x, y) => y * GRID.width + x;
    const prev = new Map();
    const queue = [[sx, sy]];
    prev.set(key(sx, sy), null);
    while (queue.length > 0) {
      const [x, y] = queue.shift();
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dx, dy] of dirs) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny)) continue;
        const k = key(nx, ny);
        if (prev.has(k)) continue;
        const isTarget = nx === tx && ny === ty;
        if (!walkableChar(tile(nx, ny), rope)) continue;
        if (!isTarget && encounterAt(nx, ny) !== null) continue;
        prev.set(k, [x, y]);
        if (isTarget) {
          const path = [];
          let cur = [nx, ny];
          while (cur !== null && !(cur[0] === sx && cur[1] === sy)) {
            path.unshift({ x: cur[0], y: cur[1] });
            cur = prev.get(key(cur[0], cur[1]));
          }
          return path;
        }
        queue.push([nx, ny]);
      }
    }
    return null;
  }

  function reachableFromStart(x, y, rope) {
    return findPath(state.player.x, state.player.y, x, y, rope) !== null;
  }

  /** A random interior cell of a region that can hold something: walkable, not the region label cell, not already occupied. */
  function pickCell(region, rope, tries) {
    const rect = REGIONS[region - 1];
    for (let i = 0; i < tries; i += 1) {
      const x = rect.x0 + 1 + randomInt(gen, rect.x1 - rect.x0 - 1);
      const y = rect.y0 + randomInt(gen, rect.y1 - rect.y0 + 1);
      if (x === rect.x0 + 1 && y === rect.y0) continue; // the region's number label
      const ch = tile(x, y);
      if (!walkableChar(ch, rope)) continue;
      if (occupied(x, y)) continue;
      if (!reachableFromStart(x, y, rope)) continue;
      return { x, y };
    }
    return null;
  }

  function generate() {
    gen = createRandom(seed);
    play = createRandom((seed ^ 0x9e3779b9) | 0);
    state.grid = [];
    for (let y = 0; y < GRID.height; y += 1) state.grid.push(new Array(GRID.width).fill('#'));
    state.encounters = [];
    state.gearSpots = [];
    state.items = [];
    state.doors = [];
    state.beast = null;
    state.visited = [false, false, false, false, false, false, false, false, false];
    state.fog = false;
    state.changes = 0;
    state.menu = null;
    state.over = false;
    state.won = false;
    state.deathCause = '';
    state.log = [];
    state.faced = 0;
    state.driven = 0;
    state.hp = PLAYER_START_HP;
    state.rations = PLAYER_START_RATIONS;
    state.noise = 0;
    state.turn = 0;
    state.gear = { rope: false, lantern: false, ward: false };

    // Carve the nine region interiors.
    for (let r = 0; r < 9; r += 1) {
      const rect = REGIONS[r];
      for (let y = rect.y0; y <= rect.y1; y += 1) {
        for (let x = rect.x0; x <= rect.x1; x += 1) setTile(x, y, '.');
      }
    }
    // One door per boundary between neighbouring regions.
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        const left = row * 3 + col + 1;
        const right = left + 1;
        const rect = REGIONS[left - 1];
        const y = rect.y0 + randomInt(gen, rect.y1 - rect.y0 + 1);
        const bandX = BANDS.vertical[col];
        setTile(bandX, y, '.');
        setTile(bandX + 1, y, '.');
        state.doors.push({ x: bandX, y, a: left, b: right, orientation: 'h', blocked: false });
      }
    }
    for (let col = 0; col < 3; col += 1) {
      for (let row = 0; row < 2; row += 1) {
        const top = row * 3 + col + 1;
        const bottom = top + 3;
        const rect = REGIONS[top - 1];
        const x = rect.x0 + randomInt(gen, rect.x1 - rect.x0 + 1);
        const bandY = BANDS.horizontal[row];
        setTile(x, bandY, '.');
        setTile(x, bandY + 1, '.');
        state.doors.push({ x, y: bandY, a: top, b: bottom, orientation: 'v', blocked: false });
      }
    }

    // Themes: region 1 is always meadow; the rest are shuffled.
    const themePool = shuffle(gen, ['chasm', 'dark', 'cursed', 'forest', 'rocky', 'meadow', 'meadow', 'meadow']);
    state.themes = ['meadow', ...themePool];
    for (let r = 1; r < 9; r += 1) {
      const theme = state.themes[r];
      const rect = REGIONS[r];
      if (theme === 'chasm') {
        const cx = rect.x0 + 8;
        for (let y = rect.y0; y <= rect.y1; y += 1) {
          setTile(cx, y, '=');
          setTile(cx + 1, y, '=');
        }
      } else if (theme === 'dark') {
        for (let y = rect.y0; y <= rect.y1; y += 1) {
          for (let x = rect.x0; x <= rect.x1; x += 1) {
            if (tile(x, y) === '.') setTile(x, y, ':');
          }
        }
      } else if (theme === 'cursed') {
        scatter(rect, '%', 8);
      } else if (theme === 'forest') {
        scatter(rect, 'T', 10);
      } else if (theme === 'rocky') {
        scatter(rect, '#', 8);
      }
    }

    // Player start: region 1.
    const start = REGIONS[0];
    state.player.x = start.x0 + 1 + randomInt(gen, 6);
    state.player.y = start.y0 + 1 + randomInt(gen, 4);

    // Gear in three distinct non-chasm regions, each reachable without any gear.
    const gearRegions = shuffle(gen, [2, 3, 4, 5, 6, 7, 8, 9].filter((r) => state.themes[r - 1] !== 'chasm')).slice(0, 3);
    const gearKinds = ['rope', 'lantern', 'ward'];
    for (let i = 0; i < 3; i += 1) {
      const cell = pickCell(gearRegions[i], false, 60);
      if (cell !== null) state.gearSpots.push({ x: cell.x, y: cell.y, kind: gearKinds[i], taken: false });
    }

    // The one quest for this seed.
    const questTypes = ['relic', 'curse', 'beast'];
    const questType = questTypes[randomInt(gen, questTypes.length)];
    const questRegion = 2 + randomInt(gen, 8);
    const quest = QUEST_KINDS[questType];
    state.quest = { type: questType, name: quest.name, text: quest.text, targetRegion: questRegion, target: { x: 0, y: 0 }, label: quest.label };
    const qRect = REGIONS[questRegion - 1];
    let target = null;
    for (let i = 0; i < 60 && target === null; i += 1) {
      let x;
      let y;
      if (state.themes[questRegion - 1] === 'chasm') {
        x = qRect.x0 + 10 + randomInt(gen, qRect.x1 - (qRect.x0 + 10));
        y = qRect.y0 + randomInt(gen, qRect.y1 - qRect.y0 + 1);
      } else {
        x = qRect.x0 + 1 + randomInt(gen, qRect.x1 - qRect.x0 - 1);
        y = qRect.y0 + randomInt(gen, qRect.y1 - qRect.y0 + 1);
      }
      if (x === qRect.x0 + 1 && y === qRect.y0) continue;
      if (!walkableChar(tile(x, y), true)) continue;
      if (occupied(x, y)) continue;
      if (!reachableFromStart(x, y, true)) continue;
      target = { x, y };
    }
    if (target === null) target = { x: qRect.x0 + 2, y: qRect.y0 + 1 };
    state.quest.target = target;
    const theme = state.themes[questRegion - 1];
    const compass = compassOf(questRegion);
    const phrase = themePhrase(theme);
    if (questType === 'relic') state.clue = `A guide's mark, scratched in charcoal: "The Sun Relic sleeps in region ${questRegion}, ${compass}, ${phrase}."`;
    else if (questType === 'curse') state.clue = `A guide's mark, scratched in charcoal: "The old altar stands in region ${questRegion}, ${compass}, ${phrase}."`;
    else state.clue = `A guide's mark, scratched in charcoal: "The beast dens in region ${questRegion}, ${compass}, ${phrase}."`;

    // Four ordinary encounters in four distinct regions.
    const encounterRegions = shuffle(gen, [2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 4);
    const kinds = shuffle(gen, ['bandit', 'troll', 'wraith', 'snake']);
    for (let i = 0; i < 4; i += 1) {
      const cell = pickCell(encounterRegions[i], false, 60);
      if (cell !== null) state.encounters.push({ x: cell.x, y: cell.y, kind: kinds[i], name: ENCOUNTER_KINDS[kinds[i]].name, alive: true });
    }

    // Ration caches and one healing spring.
    const rationRegions = shuffle(gen, [2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 4);
    for (let i = 0; i < 4; i += 1) {
      const cell = pickCell(rationRegions[i], false, 60);
      if (cell !== null) state.items.push({ x: cell.x, y: cell.y, kind: 'ration', taken: false });
    }
    const springRegion = 2 + randomInt(gen, 8);
    const springCell = pickCell(springRegion, false, 60);
    if (springCell !== null) state.items.push({ x: springCell.x, y: springCell.y, kind: 'spring', taken: false });

    state.visited[0] = true;
    log(`Seed ${seed}. ${state.quest.text}.`);
    log(`Clue: ${state.clue}`);
    log('You stand in region 1 (high meadow). The mountain calls.');
  }

  function scatter(rect, ch, count) {
    let placed = 0;
    for (let i = 0; i < count * 8 && placed < count; i += 1) {
      const x = rect.x0 + 1 + randomInt(gen, rect.x1 - rect.x0 - 1);
      const y = rect.y0 + 1 + randomInt(gen, rect.y1 - rect.y0 - 1);
      if (tile(x, y) !== '.') continue;
      setTile(x, y, ch);
      placed += 1;
    }
  }

  function hurt(amount, cause) {
    if (state.over) return;
    state.hp -= amount;
    log(`- ${amount} HP: ${cause}.`);
    if (state.hp <= 0) {
      state.hp = 0;
      state.over = true;
      state.won = false;
      state.deathCause = cause;
      log(`The mountain claims you — ${cause}.`);
    }
  }

  function win(reason) {
    if (state.over) return;
    state.over = true;
    state.won = true;
    log(reason);
  }

  /** The pass changes when the player comes back through a region already crossed. */
  function backtrackEvent(region) {
    const options = ['rockfall', 'shortcut', 'relocate'];
    if (!state.fog) options.push('storm');
    if (!state.encounters.some((e) => e.alive)) options.splice(options.indexOf('relocate'), 1);
    const kind = options[randomInt(play, options.length)];
    state.changes += 1;
    if (kind === 'rockfall') {
      const doors = state.doors.filter((d) => !d.blocked && (d.a === region || d.b === region));
      if (doors.length === 0) {
        state.fog = true;
        log('Storm clouds swallow the peaks. The fog closes in.');
        return;
      }
      const door = doors[randomInt(play, doors.length)];
      door.blocked = true;
      if (door.orientation === 'h') {
        setTile(door.x, door.y, '#');
        setTile(door.x + 1, door.y, '#');
      } else {
        setTile(door.x, door.y, '#');
        setTile(door.x, door.y + 1, '#');
      }
      const dir = door.orientation === 'h' ? (door.a === region ? 'east' : 'west') : (door.a === region ? 'south' : 'north');
      log(`The pass has changed! A rockfall seals the ${dir} trail out of region ${region}.`);
    } else if (kind === 'shortcut') {
      // Open a second door on a random boundary.
      const boundary = randomInt(play, 12);
      if (boundary < 6) {
        const row = Math.floor(boundary / 2);
        const col = boundary % 2;
        const left = row * 3 + col + 1;
        const rect = REGIONS[left - 1];
        const bandX = BANDS.vertical[col];
        let y = rect.y0 + randomInt(play, rect.y1 - rect.y0 + 1);
        let guard = 0;
        while (tile(bandX, y) === '.' && guard < 20) {
          y = rect.y0 + randomInt(play, rect.y1 - rect.y0 + 1);
          guard += 1;
        }
        setTile(bandX, y, '.');
        setTile(bandX + 1, y, '.');
        state.doors.push({ x: bandX, y, a: left, b: left + 1, orientation: 'h', blocked: false });
        log(`The pass has changed! The shaking mountain opens a new crack between regions ${left} and ${left + 1}.`);
      } else {
        const b = boundary - 6;
        const col = Math.floor(b / 2);
        const row = b % 2;
        const top = row * 3 + col + 1;
        const rect = REGIONS[top - 1];
        const bandY = BANDS.horizontal[row];
        let x = rect.x0 + randomInt(play, rect.x1 - rect.x0 + 1);
        let guard = 0;
        while (tile(x, bandY) === '.' && guard < 20) {
          x = rect.x0 + randomInt(play, rect.x1 - rect.x0 + 1);
          guard += 1;
        }
        setTile(x, bandY, '.');
        setTile(x, bandY + 1, '.');
        state.doors.push({ x, y: bandY, a: top, b: top + 3, orientation: 'v', blocked: false });
        log(`The pass has changed! The shaking mountain opens a new crack between regions ${top} and ${top + 3}.`);
      }
    } else if (kind === 'relocate') {
      const live = state.encounters.filter((e) => e.alive);
      const foe = live[randomInt(play, live.length)];
      const fromRegion = regionAt(foe.x, foe.y);
      const toRegion = 2 + randomInt(play, 8);
      const cell = pickCellForRelocate(toRegion);
      if (cell !== null) {
        foe.x = cell.x;
        foe.y = cell.y;
        log(`You hear boots on stone — ${foe.name} has moved from region ${fromRegion} to region ${toRegion}.`);
      } else {
        state.fog = true;
        log('Storm clouds swallow the peaks. The fog closes in.');
      }
    } else {
      state.fog = true;
      log(`Storm clouds swallow the peaks. The fog closes in — you can barely see ${FOG_RADIUS} steps ahead.`);
    }
  }

  function pickCellForRelocate(region) {
    const rect = REGIONS[region - 1];
    for (let i = 0; i < 60; i += 1) {
      const x = rect.x0 + 1 + randomInt(play, rect.x1 - rect.x0 - 1);
      const y = rect.y0 + randomInt(play, rect.y1 - rect.y0 + 1);
      if (x === rect.x0 + 1 && y === rect.y0) continue;
      if (!walkableChar(tile(x, y), state.gear.rope)) continue;
      if (occupied(x, y)) continue;
      if (x === state.player.x && y === state.player.y) continue;
      return { x, y };
    }
    return null;
  }

  function openMenu(encounter, kind) {
    const isBeast = kind === 'beast';
    const fightCost = isBeast ? COST.fight.beast : COST.fight[encounter.kind];
    const bribeCost = isBeast ? COST.beastBribeRations : COST.bribeRations;
    const options = [
      { key: '1', id: 'fight', label: `Fight — drive it off, -${fightCost} HP, +2 noise`, enabled: true },
      { key: '2', id: 'sneak', label: 'Sneak — slip past unseen, fail costs -2 HP', enabled: true },
      { key: '3', id: 'bribe', label: `Bribe — ${bribeCost} rations, it wanders off`, enabled: state.rations >= bribeCost },
      { key: '4', id: 'lure', label: 'Lure — 1 ration, 2 turns, it chases the bait away', enabled: state.rations >= COST.lureRations },
      { key: '5', id: 'retreat', label: 'Retreat — fall back the way you came', enabled: true },
    ];
    state.menu = { kind, encounter, options };
    state.faced += 1;
    log(isBeast ? 'The beast of the peaks bars the lair!' : `${cap(encounter.name)} bars your path! Choose: 1 fight, 2 sneak, 3 bribe, 4 lure, 5 retreat.`);
  }

  function cap(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /** One turn: step dx, dy. Blocked steps and opening a menu cost no turn. */
  function move(dx, dy) {
    if (state.over || state.menu !== null) return;
    const nx = state.player.x + dx;
    const ny = state.player.y + dy;
    if (!inBounds(nx, ny)) return;
    const ch = tile(nx, ny);
    const foe = encounterAt(nx, ny);
    if (foe !== null) {
      state.prevX = state.player.x;
      state.prevY = state.player.y;
      openMenu(foe, 'encounter');
      return;
    }
    const isQuest = state.quest.target.x === nx && state.quest.target.y === ny;
    if (isQuest && state.quest.type === 'beast') {
      state.prevX = state.player.x;
      state.prevY = state.player.y;
      const beast = { x: nx, y: ny, kind: 'beast', name: 'the beast of the peaks', alive: true };
      state.beast = beast;
      openMenu(beast, 'beast');
      return;
    }
    if (ch === '#') {
      log('Blocked by rock.');
      return;
    }
    if (ch === 'T') {
      log('The pines are too thick to push through.');
      return;
    }
    if (ch === '=' && !state.gear.rope) {
      log('The chasm yawns below. You need a Rope to cross.');
      return;
    }
    if (!walkableChar(ch, state.gear.rope)) return;
    state.prevX = state.player.x;
    state.prevY = state.player.y;
    state.player.x = nx;
    state.player.y = ny;
    state.turn += 1;

    if (isQuest && state.quest.type === 'relic') {
      win('QUEST COMPLETE — the Sun Relic is yours. The mountain lets you go.');
      return;
    }
    if (isQuest && state.quest.type === 'curse') {
      if (state.gear.ward) {
        win('QUEST COMPLETE — the Ward breaks the curse. The altar goes quiet.');
        return;
      }
      hurt(COST.altarRepel, 'the curse hurls you back from the altar');
      state.player.x = state.prevX;
      state.player.y = state.prevY;
      log('Without a Ward, the altar will not let you near.');
      return;
    }

    const spot = gearSpotAt(nx, ny);
    if (spot !== null) {
      spot.taken = true;
      state.gear[spot.kind] = true;
      log(`You find the ${GEAR_KINDS[spot.kind].name}! ${GEAR_KINDS[spot.kind].note}`);
    }
    const item = itemAt(nx, ny);
    if (item !== null) {
      item.taken = true;
      if (item.kind === 'ration') {
        state.rations += COST.rationPickup;
        log(`Ration cache: +${COST.rationPickup} rations.`);
      } else {
        state.hp = Math.min(state.maxHp, state.hp + COST.springHeal);
        log(`A mountain spring: +${COST.springHeal} HP.`);
      }
    }

    if (ch === ':' && !state.gear.lantern) hurt(COST.darkStep, 'lost in the dark');
    if (state.over) return;
    if (ch === '%' && !state.gear.ward) hurt(COST.curseStep, 'the curse');
    if (state.over) return;

    const region = regionAt(nx, ny);
    if (!state.visited[region - 1]) {
      state.visited[region - 1] = true;
      log(`You enter region ${region} (${THEMES[state.themes[region - 1]]}).`);
    } else if (region !== regionAt(state.prevX, state.prevY)) {
      backtrackEvent(region);
    }
  }

  /** Resolve the open encounter menu. Returns true when the menu closed. */
  function resolveEncounter(id) {
    const menu = state.menu;
    if (menu === null || state.over) return true;
    const option = menu.options.find((o) => o.id === id);
    if (option === undefined || !option.enabled) {
      log('That choice is not available right now.');
      return false;
    }
    const foe = menu.encounter;
    const isBeast = menu.kind === 'beast';
    if (id === 'fight') {
      state.turn += 1;
      const dmg = isBeast ? COST.fight.beast : COST.fight[foe.kind];
      state.noise += 2;
      hurt(dmg, isBeast ? 'mauled by the beast' : `slain by ${foe.name}`);
      if (state.over) return true;
      if (isBeast) {
        state.beast = null;
        state.driven += 1;
        win('QUEST COMPLETE — you drive the beast from the peaks. The mountain is quiet.');
        return true;
      }
      foe.alive = false;
      state.driven += 1;
      log(`You drive off ${foe.name}, bleeding (-${dmg} HP, +2 noise).`);
      state.menu = null;
      return true;
    }
    if (id === 'sneak') {
      state.turn += 1;
      const chance = Math.max(0.15, SNEAK_BASE - 0.05 * state.noise);
      if (play() < chance) {
        if (isBeast) {
          state.player.x = foe.x;
          state.player.y = foe.y;
          log('You slip past the beast — but it still guards the lair.');
        } else {
          foe.alive = false;
          state.player.x = foe.x;
          state.player.y = foe.y;
          log(`You slip past ${foe.name} unheard.`);
        }
        state.menu = null;
        return true;
      }
      state.noise += 1;
      hurt(COST.sneakFail, isBeast ? 'the beast spots you' : `${foe.name} spots you`);
      if (!state.over) log('It spots you! Choose again — quickly.');
      return !state.over;
    }
    if (id === 'bribe') {
      state.turn += 1;
      const cost = isBeast ? COST.beastBribeRations : COST.bribeRations;
      state.rations -= cost;
      if (isBeast) {
        state.beast = null;
        state.driven += 1;
        win('QUEST COMPLETE — fed and paid off, the beast leaves the peaks.');
        return true;
      }
      foe.alive = false;
      state.driven += 1;
      log(`${cap(foe.name)} takes your rations and wanders off.`);
      state.menu = null;
      return true;
    }
    if (id === 'lure') {
      state.turn += COST.lureTurns;
      state.rations -= COST.lureRations;
      state.noise += 1;
      if (isBeast) {
        state.beast = null;
        state.driven += 1;
        win('QUEST COMPLETE — the beast chases the thrown ration down the slope. The lair is yours.');
        return true;
      }
      const fromRegion = regionAt(foe.x, foe.y);
      const toRegion = 2 + randomInt(play, 8);
      const cell = pickCellForRelocate(toRegion);
      if (cell !== null) {
        foe.x = cell.x;
        foe.y = cell.y;
        log(`${cap(foe.name)} chases the bait away to region ${toRegion}.`);
      } else {
        foe.alive = false;
        log(`${cap(foe.name)} chases the bait over the ridge and is gone.`);
      }
      state.menu = null;
      return true;
    }
    // retreat
    state.turn += 1;
    state.player.x = state.prevX;
    state.player.y = state.prevY;
    log('You fall back the way you came.');
    state.menu = null;
    return true;
  }

  function reset() {
    generate();
  }

  generate();
  return { state, reset, move, resolveEncounter, findPath, regionAt, tile };
}
