// Keyboard input for a turn-based roguelike: one keypress is one turn. Movement is the
// arrow keys, WASD and HJKL; encounter choices are 1-5; Space/Enter confirms, P pauses,
// R starts a fresh run on the end screen.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;

const MOVES = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
  KeyH: [-1, 0],
  KeyJ: [0, 1],
  KeyK: [0, -1],
  KeyL: [1, 0],
};
const CHOICES = {
  Digit1: '1', Digit2: '2', Digit3: '3', Digit4: '4', Digit5: '5',
  Numpad1: '1', Numpad2: '2', Numpad3: '3', Numpad4: '4', Numpad5: '5',
};
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);

export function createInput(target, handlers) {
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (Object.hasOwn(MOVES, event.code)) {
      const [dx, dy] = MOVES[event.code];
      event.preventDefault();
      handlers.move(dx, dy);
      return;
    }
    if (Object.hasOwn(CHOICES, event.code)) {
      event.preventDefault();
      handlers.choice(CHOICES[event.code]);
      return;
    }
    if (CONFIRM.has(event.code)) {
      event.preventDefault();
      handlers.action(ACTION_CONFIRM);
    } else if (PAUSE.has(event.code)) {
      event.preventDefault();
      handlers.action(ACTION_PAUSE);
    } else if (RESTART.has(event.code)) {
      event.preventDefault();
      handlers.action(ACTION_RESTART);
    }
  });
  target.addEventListener('pointerdown', () => {
    handlers.action(ACTION_CONFIRM);
  });
}
