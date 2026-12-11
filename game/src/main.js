// Boot and the one loop: a turn-based game, so the loop only redraws (cheap) and input
// acts at once — one keypress is one turn. The game moves between four screens: title,
// play, paused and game over, with an encounter menu opening over play.
//
// ?seed=N fixes the pass, the quest and the clue. ?shot=start|play|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { createWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = SCREEN_TITLE;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    screen = SCREEN_PLAY;
    announce(`Playing. ${world.state.quest.text}. ${world.state.clue}`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    announce(world.state.won ? `Quest complete in ${world.state.turn} turns.` : `The mountain claims you: ${world.state.deathCause}. ${world.state.turn} turns.`);
  }

  function handleMove(dx, dy) {
    if (screen !== SCREEN_PLAY || world.state.menu !== null) return;
    const before = world.state.turn;
    world.move(dx, dy);
    if (world.state.over) endGame();
    else if (world.state.menu !== null) announce('A stranger bars your path. Choose: 1 fight, 2 sneak, 3 bribe, 4 lure, 5 retreat.');
    else if (world.state.turn !== before) announce(`Turn ${world.state.turn}. Region ${world.state.visited.filter(Boolean).length} of 9 visited.`);
  }

  function handleChoice(key) {
    if (screen !== SCREEN_PLAY || world.state.menu === null) return;
    const option = world.state.menu.options.find((o) => o.key === key);
    if (option === undefined) return;
    world.resolveEncounter(option.id);
    if (world.state.over) endGame();
    else if (world.state.menu === null) announce('The way is clear.');
  }

  function handleAction(action) {
    if (action & ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE) startGame();
      else if (screen === SCREEN_OVER) startGame();
      else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
    if (action & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
    if (action & ACTION_RESTART) {
      if (screen === SCREEN_OVER || screen === SCREEN_PAUSED) startGame();
    }
  }

  createInput(canvas, {
    move: handleMove,
    choice: handleChoice,
    action: handleAction,
  });

  // Leaving the tab pauses a running game rather than letting anything change unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  function frame() {
    requestAnimationFrame(frame);
    renderer.draw(world.state, screen);
  }

  announce('When the Mountain Calls. Press Space to begin the climb.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
