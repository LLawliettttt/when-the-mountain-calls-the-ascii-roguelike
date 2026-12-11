// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules
// forward from a fresh world for a fixed script, steered by a small Dijkstra autopilot,
// so the frame is what a short game really looks like and the same seed always gives
// the same frame. No Math.random anywhere: every choice comes from the world's seeded
// generators, so seed=1 always stages the same scenes.
import { GRID } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** Whether a cell hurts to stand on with the gear the player currently carries. */
function isHazard(state, x, y) {
  const ch = state.grid[y][x];
  if (ch === ':' && !state.gear.lantern) return true;
  if (ch === '%' && !state.gear.ward) return true;
  return false;
}

function walkable(state, x, y, rope) {
  const ch = state.grid[y][x];
  if (ch === '.' || ch === ':' || ch === '%') return true;
  return ch === '=' && rope;
}

/**
 * Cheapest path from (sx, sy) to any cell `isTarget` accepts; null when none is reachable.
 * `costOf(x, y, ch)` prices stepping onto a cell, Infinity to forbid it. A simple linear
 * Dijkstra: the pass is only 60x30, so this stays fast.
 */
function dijkstra(state, sx, sy, isTarget, costOf) {
  const W = GRID.width;
  const H = GRID.height;
  const key = (x, y) => y * W + x;
  const dist = new Array(W * H).fill(Infinity);
  const prev = new Array(W * H).fill(-1);
  const done = new Array(W * H).fill(false);
  dist[key(sx, sy)] = 0;
  for (;;) {
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < W * H; i += 1) {
      if (!done[i] && dist[i] < bestDist) {
        bestDist = dist[i];
        best = i;
      }
    }
    if (best === -1) return null;
    done[best] = true;
    const x = best % W;
    const y = Math.floor(best / W);
    if (isTarget(x, y) && !(x === sx && y === sy)) {
      const path = [];
      let cur = best;
      while (cur !== key(sx, sy)) {
        path.unshift({ x: cur % W, y: Math.floor(cur / W) });
        cur = prev[cur];
      }
      return path;
    }
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      const nk = key(nx, ny);
      if (done[nk]) continue;
      const cost = costOf(nx, ny, state.grid[ny][nx]);
      if (cost === Infinity) continue;
      if (dist[best] + cost < dist[nk]) {
        dist[nk] = dist[best] + cost;
        prev[nk] = best;
      }
    }
  }
}

function encounterAt(state, x, y) {
  for (const e of state.encounters) if (e.alive && e.x === x && e.y === y) return e;
  return null;
}

function isGearCell(state, x, y) {
  for (const g of state.gearSpots) if (!g.taken && g.x === x && g.y === y) return true;
  return false;
}

/** Cost of stepping onto a cell for ordinary travel: hazards hurt, encounters block. */
function travelCost(state) {
  return (x, y, ch) => {
    if (!walkable(state, x, y, state.gear.rope)) return Infinity;
    if (encounterAt(state, x, y) !== null) return Infinity;
    if (x === state.quest.target.x && y === state.quest.target.y && state.quest.type === 'beast') return Infinity;
    let cost = 1;
    if (isHazard(state, x, y)) cost += 10;
    return cost;
  };
}

/** Resolve an open menu without losing HP: lure, then bribe, then sneak, then fight. */
function resolveSafe(world) {
  let guard = 0;
  let forceFight = false;
  while (world.state.menu !== null && !world.state.over && guard < 8) {
    guard += 1;
    const menu = world.state.menu;
    let id = 'fight';
    if (!forceFight) {
      if (menu.options.find((o) => o.id === 'bribe' && o.enabled)) id = 'bribe';
      else if (menu.options.find((o) => o.id === 'lure' && o.enabled)) id = 'lure';
      else if (menu.options.find((o) => o.id === 'sneak' && o.enabled)) id = 'sneak';
    }
    world.resolveEncounter(id);
    // A failed sneak leaves the menu open: do not try it twice in a row.
    forceFight = id === 'sneak' && world.state.menu !== null;
  }
}

/** Resolve an open menu by fighting: the end scene's way to die. */
function resolveFight(world) {
  let guard = 0;
  while (world.state.menu !== null && !world.state.over && guard < 8) {
    guard += 1;
    world.resolveEncounter('fight');
  }
}

/**
 * Walk to (tx, ty) one real turn at a time. `onMenu` says what to do when an encounter
 * opens mid-walk: 'safe' resolves it gently and carries on, 'fight' fights it, 'stop'
 * leaves the menu open and reports back. Returns 'arrived', 'menu', 'over' or 'unreachable'.
 */
function walkTo(world, tx, ty, onMenu, costOf) {
  const state = world.state;
  let steps = 0;
  for (;;) {
    if (state.over) return 'over';
    if (state.menu !== null) {
      if (onMenu === 'stop') return 'menu';
      if (onMenu === 'fight') resolveFight(world);
      else resolveSafe(world);
      if (state.over) return 'over';
      if (state.menu !== null) return 'menu';
    }
    if (state.player.x === tx && state.player.y === ty) return 'arrived';
    if (steps >= 1000) return 'unreachable';
    const path = dijkstra(state, state.player.x, state.player.y, (x, y) => x === tx && y === ty, costOf ?? travelCost(state));
    if (path === null || path.length === 0) return 'unreachable';
    const step = path[0];
    world.move(step.x - state.player.x, step.y - state.player.y);
    steps += 1;
  }
}

/** The door between regions 1 and 2 (the vertical band at x=19,20). */
function doorToRegion2(state) {
  for (const d of state.doors) {
    if (d.a === 1 && d.b === 2 && d.orientation === 'h') return d;
  }
  return null;
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return
 * the screen to draw over it.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name !== 'play' && name !== 'end') {
    return { screen: SCREEN_TITLE };
  }
  if (name === 'play') {
    // Leg 1: step one cell into region 2. Leg 2: walk back into region 1, which the
    // pass answers by changing behind the player. Leg 3: walk to the nearest stranger
    // and stop with the tactical choices open.
    const door = doorToRegion2(state);
    if (door !== null) walkTo(world, door.x + 2, door.y, 'safe');
    if (!state.over) walkTo(world, 10, 5, 'safe');
    if (!state.over) {
      // The autopilot never steps onto a stranger (travelCost forbids it), so aim
      // for a cell beside the nearest stranger, then step onto it to open the menu.
      const costOf = travelCost(state);
      let best = null;
      for (const foe of state.encounters) {
        if (!foe.alive) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ax = foe.x + dx;
          const ay = foe.y + dy;
          if (ax < 0 || ax >= GRID.width || ay < 0 || ay >= GRID.height) continue;
          if (!walkable(state, ax, ay, state.gear.rope)) continue;
          if (encounterAt(state, ax, ay) !== null) continue;
          const path = dijkstra(state, state.player.x, state.player.y, (x, y) => x === ax && y === ay, costOf);
          if (path !== null && (best === null || path.length < best.path.length)) best = { foe, ax, ay, path };
        }
      }
      if (best !== null) {
        walkTo(world, best.ax, best.ay, 'safe');
        if (!state.over && state.menu === null && best.foe.alive
          && Math.abs(best.foe.x - state.player.x) + Math.abs(best.foe.y - state.player.y) === 1) {
          world.move(best.foe.x - state.player.x, best.foe.y - state.player.y);
        }
      }
    }
    const over = state.over;
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY };
  }
  // end: walk into the dangers until the mountain claims the climber.
  const costOf = (x, y, ch) => {
    if (!walkable(state, x, y, state.gear.rope)) return Infinity;
    if (encounterAt(state, x, y) !== null) return Infinity;
    if (x === state.quest.target.x && y === state.quest.target.y) return Infinity;
    let cost = 1;
    if (isGearCell(state, x, y)) cost += 50; // do not pick up the gear that would save you
    return cost;
  };
  let rounds = 0;
  while (!state.over && rounds < 3000) {
    rounds += 1;
    if (state.menu !== null) {
      resolveFight(world);
      continue;
    }
    const px = state.player.x;
    const py = state.player.y;
    if (isHazard(state, px, py)) {
      // Step off the danger, then straight back onto it next round.
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      let stepped = false;
      for (const [dx, dy] of dirs) {
        const nx = px + dx;
        const ny = py + dy;
        if (nx < 0 || nx >= GRID.width || ny < 0 || ny >= GRID.height) continue;
        if (!walkable(state, nx, ny, state.gear.rope)) continue;
        if (isHazard(state, nx, ny)) continue;
        if (encounterAt(state, nx, ny) !== null) continue;
        world.move(dx, dy);
        stepped = true;
        break;
      }
      if (!stepped) break;
      continue;
    }
    // An adjacent hazard is the fastest way down.
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let onto = null;
    for (const [dx, dy] of dirs) {
      const nx = px + dx;
      const ny = py + dy;
      if (nx < 0 || nx >= GRID.width || ny < 0 || ny >= GRID.height) continue;
      if (isHazard(state, nx, ny)) {
        onto = [dx, dy];
        break;
      }
    }
    if (onto !== null) {
      world.move(onto[0], onto[1]);
      continue;
    }
    // Otherwise walk to the nearest hazard.
    const path = dijkstra(state, px, py, (x, y) => isHazard(state, x, y), costOf);
    if (path !== null && path.length > 0) {
      const step = path[0];
      world.move(step.x - px, step.y - py);
      continue;
    }
    // No hazard left to reach: fight the nearest stranger.
    let target = null;
    let bestPath = null;
    for (const foe of state.encounters) {
      if (!foe.alive) continue;
      const p = dijkstra(state, px, py, (x, y) => x === foe.x && y === foe.y, costOf);
      if (p !== null && (bestPath === null || p.length < bestPath.length)) {
        bestPath = p;
        target = foe;
      }
    }
    if (target !== null) {
      const r = walkTo(world, target.x, target.y, 'fight', costOf);
      if (r === 'unreachable') break;
      continue;
    }
    // Last resort: the cursed altar itself, for curse quests.
    if (state.quest.type === 'curse') {
      const r = walkTo(world, state.quest.target.x, state.quest.target.y, 'fight', costOf);
      if (r === 'unreachable' || r === 'arrived') {
        if (!state.over) world.move(0, 0);
      }
      continue;
    }
    break;
  }
  return { screen: state.over ? SCREEN_OVER : SCREEN_PLAY };
}
