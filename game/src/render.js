// Drawing only: the world's state and the current screen in, pixels out, plus the side
// panel in the DOM. One monospace glyph per pass cell, large and high-contrast; the panel
// beside it always shows seed, region, quest, clue, gear, HP and turn. Text is rebuilt
// only when it changes, so a frame allocates nothing.
import { CELL, FOG_RADIUS, FONT, GRID, PALETTE, REGIONS } from './config.js';
import { THEMES, regionAt } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TILE_COLORS = {
  '.': PALETTE.floor,
  ':': PALETTE.dark,
  '=': PALETTE.chasm,
  '%': PALETTE.cursed,
  '#': PALETTE.wall,
  T: PALETTE.tree,
};

const GEAR_CHARS = { rope: 'R', lantern: 'L', ward: 'W' };
const ENCOUNTER_CHARS = { bandit: 'b', troll: 't', wraith: 'g', snake: 's' };

function wrapText(text, maxChars) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line === '') {
      line = word;
      continue;
    }
    if (line.length + 1 + word.length <= maxChars) {
      line += ` ${word}`;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const panelEls = {
    seed: document.getElementById('seed'),
    region: document.getElementById('region'),
    quest: document.getElementById('quest'),
    clue: document.getElementById('clue'),
    gear: document.getElementById('gear'),
    hp: document.getElementById('hp'),
    turn: document.getElementById('turn'),
    rations: document.getElementById('rations'),
    noise: document.getElementById('noise'),
    choices: document.getElementById('choices'),
    log: document.getElementById('log'),
  };
  let lastPanel = '';

  function cellColor(state, x, y, ch) {
    if (state.fog) {
      const d = Math.max(Math.abs(x - state.player.x), Math.abs(y - state.player.y));
      if (d > FOG_RADIUS) return PALETTE.dim;
    }
    if (ch === ':' && !state.gear.lantern) return PALETTE.floorDark;
    return TILE_COLORS[ch] ?? PALETTE.floor;
  }

  function drawCell(ch, x, y, color, bold) {
    context.font = `${bold ? 'bold ' : ''}16px ${FONT}`;
    context.fillStyle = color;
    context.textAlign = 'left';
    context.textBaseline = 'top';
    context.fillText(ch, x * CELL.width + 2, y * CELL.height + 1);
  }

  function drawPass(state) {
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, GRID.width * CELL.width, GRID.height * CELL.height);
    for (let y = 0; y < GRID.height; y += 1) {
      for (let x = 0; x < GRID.width; x += 1) {
        const ch = state.grid[y][x];
        drawCell(ch, x, y, cellColor(state, x, y, ch), false);
      }
    }
    // Region numbers 1-9, top-left inside each region.
    for (let r = 0; r < 9; r += 1) {
      const rect = REGIONS[r];
      drawCell(String(r + 1), rect.x0 + 1, rect.y0, PALETTE.region, true);
    }
    // Gear, items and the quest mark.
    for (const spot of state.gearSpots) {
      if (!spot.taken) drawCell(GEAR_CHARS[spot.kind], spot.x, spot.y, PALETTE.gear, true);
    }
    for (const item of state.items) {
      if (!item.taken) drawCell(item.kind === 'ration' ? 'o' : '+', item.x, item.y, item.kind === 'ration' ? PALETTE.ration : PALETTE.spring, true);
    }
    const q = state.quest.target;
    drawCell(state.quest.label, q.x, q.y, PALETTE.quest, true);
    // Encounters, then the player on top.
    for (const foe of state.encounters) {
      if (foe.alive) drawCell(ENCOUNTER_CHARS[foe.kind], foe.x, foe.y, PALETTE.encounter, true);
    }
    if (state.beast) drawCell('B', state.beast.x, state.beast.y, PALETTE.encounter, true);
    drawCell('@', state.player.x, state.player.y, PALETTE.player, true);
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 800;
    const lineHeight = 26;
    const height = 96 + lines.length * lineHeight + 56;
    const x = (GRID.width * CELL.width - width) / 2;
    const y = (GRID.height * CELL.height - height) / 2;
    context.fillStyle = 'rgba(13, 17, 23, 0.92)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = accent ?? PALETTE.panelBorder;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.font = `bold 30px ${FONT}`;
    context.fillStyle = PALETTE.text;
    context.fillText(title, GRID.width * CELL.width / 2, y + 52);
    context.font = `17px ${FONT}`;
    context.fillStyle = PALETTE.muted;
    for (let i = 0; i < lines.length; i += 1) {
      context.fillText(lines[i], GRID.width * CELL.width / 2, y + 96 + i * lineHeight);
    }
    context.font = `bold 18px ${FONT}`;
    context.fillStyle = PALETTE.quest;
    context.fillText(prompt, GRID.width * CELL.width / 2, y + height - 22);
  }

  function drawEncounter(state) {
    const menu = state.menu;
    const title = menu.kind === 'beast' ? 'The beast of the peaks bars the lair!' : `${menu.encounter.name.charAt(0).toUpperCase() + menu.encounter.name.slice(1)} bars your path!`;
    const lines = menu.options.map((o) => `${o.key}. ${o.label}${o.enabled ? '' : '  (not now)'}`);
    const width = 820;
    const lineHeight = 26;
    const height = 84 + lines.length * lineHeight + 48;
    const x = (GRID.width * CELL.width - width) / 2;
    const y = GRID.height * CELL.height - height - 12;
    context.fillStyle = 'rgba(13, 17, 23, 0.94)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.encounter;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.font = `bold 24px ${FONT}`;
    context.fillStyle = PALETTE.text;
    context.fillText(title, GRID.width * CELL.width / 2, y + 42);
    context.font = `17px ${FONT}`;
    for (let i = 0; i < lines.length; i += 1) {
      context.fillStyle = menu.options[i].enabled ? PALETTE.text : PALETTE.muted;
      context.fillText(lines[i], GRID.width * CELL.width / 2, y + 80 + i * lineHeight);
    }
    context.font = `bold 16px ${FONT}`;
    context.fillStyle = PALETTE.quest;
    context.fillText('Press 1-5 to choose', GRID.width * CELL.width / 2, y + height - 14);
  }

  function updatePanel(state, screen) {
    const gearList = ['rope', 'lantern', 'ward'].filter((k) => state.gear[k]);
    const gearText = gearList.length === 0 ? 'none yet' : gearList.map((k) => k[0].toUpperCase() + k.slice(1)).join(', ');
    const region = regionAt(state.player.x, state.player.y);
    const visitedCount = state.visited.filter(Boolean).length;
    const data = {
      seed: String(state.seed),
      region: `${region} (${THEMES[state.themes[region - 1]]})`,
      quest: `${state.quest.text} — region ${state.quest.targetRegion}`,
      clue: state.clue,
      gear: gearText,
      hp: `${state.hp}/${state.maxHp}`,
      turn: String(state.turn),
      rations: String(state.rations),
      noise: String(state.noise),
      screen,
      menu: state.menu === null ? '' : state.menu.options.map((o) => `${o.key}:${o.id}:${o.enabled ? '1' : '0'}`).join('|'),
      log: state.log.slice(-5).join('\n'),
      over: state.over ? '1' : '0',
      won: state.won ? '1' : '0',
      visited: String(visitedCount),
    };
    const key = JSON.stringify(data);
    if (key === lastPanel) return;
    lastPanel = key;
    panelEls.seed.textContent = data.seed;
    panelEls.region.textContent = data.region;
    panelEls.quest.textContent = data.quest;
    panelEls.clue.textContent = data.clue;
    panelEls.gear.textContent = data.gear;
    panelEls.hp.textContent = data.hp;
    panelEls.turn.textContent = data.turn;
    panelEls.rations.textContent = data.rations;
    panelEls.noise.textContent = data.noise;
    const choices = panelEls.choices;
    choices.innerHTML = '';
    if (state.menu !== null) {
      for (const o of state.menu.options) {
        const li = document.createElement('li');
        if (!o.enabled) li.className = 'off';
        li.innerHTML = `<b>${o.key}</b> ${o.label}`;
        choices.appendChild(li);
      }
    } else if (screen === SCREEN_TITLE) {
      const li = document.createElement('li');
      li.textContent = 'Press Space to begin the climb.';
      choices.appendChild(li);
    } else if (state.over) {
      const li = document.createElement('li');
      li.textContent = 'Press Space or R to climb again.';
      choices.appendChild(li);
    } else {
      const li = document.createElement('li');
      li.textContent = 'Move with arrow keys, WASD or HJKL. One turn per step.';
      choices.appendChild(li);
    }
    const logEl = panelEls.log;
    logEl.innerHTML = '';
    const lines = state.log.slice(-5);
    for (let i = 0; i < lines.length; i += 1) {
      const li = document.createElement('li');
      if (i === lines.length - 1) li.className = 'latest';
      li.textContent = lines[i];
      logEl.appendChild(li);
    }
  }

  /** Paint one frame: the pass, the side panel, then the overlay for the screen the game is on. */
  function draw(state, screen) {
    drawPass(state);
    if (screen === SCREEN_TITLE) {
      context.fillStyle = 'rgba(13, 17, 23, 0.55)';
      context.fillRect(0, 0, GRID.width * CELL.width, GRID.height * CELL.height);
      const lines = [
        ...wrapText(state.quest.text, 66),
        ...wrapText(state.clue, 66),
        '',
        'Move with arrow keys, WASD or HJKL. One turn per step.',
        'Find gear to pass the dangers. The pass changes behind you.',
        'original ASCII art, no external assets',
      ];
      drawPanel('When the Mountain Calls', lines, 'Press Space to begin the climb', PALETTE.quest);
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The mountain waits.'], 'Press P to keep climbing');
    } else if (screen === SCREEN_OVER) {
      const visitedCount = state.visited.filter(Boolean).length;
      const gearList = ['rope', 'lantern', 'ward'].filter((k) => state.gear[k]);
      const outcome = state.won ? 'QUEST COMPLETE' : 'THE MOUNTAIN CLAIMS YOU';
      const cause = state.won ? state.log[state.log.length - 1] : `Cause of death: ${state.deathCause}.`;
      const lines = [
        cause,
        '',
        `Turns: ${state.turn}   Regions visited: ${visitedCount} of 9`,
        `Gear carried: ${gearList.length === 0 ? 'none' : gearList.join(', ')}`,
        `Encounters faced: ${state.faced}   Driven off: ${state.driven}`,
        `The pass changed ${state.changes} time${state.changes === 1 ? '' : 's'} behind you.`,
        '',
        'original ASCII art, no external assets',
      ];
      drawPanel(outcome, lines, 'Press Space or R to climb again', state.won ? PALETTE.quest : PALETTE.encounter);
    } else if (state.menu !== null) {
      drawEncounter(state);
    }
    updatePanel(state, screen);
  }

  return { draw };
}
