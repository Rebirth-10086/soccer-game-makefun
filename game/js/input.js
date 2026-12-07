// input.js — keyboard + mouse state, and the small edge detection (pressed this
// frame) the game actions need. No game logic lives here, only raw input.

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, down: false, clicked: false, movedAt: 0 };

  const GAME_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ',
    'w', 'a', 's', 'd', 'W', 'A', 'S', 'D', 'j', 'J', 'k', 'K',
    't', 'T', 'l', 'L', 'Enter', 'r', 'R', 'p', 'P',
  ]);

  function onKeyDown(event) {
    if (GAME_KEYS.has(event.key)) event.preventDefault();
    if (!event.repeat) {
      keys.add(event.key.toLowerCase());
      pressed.add(event.key.toLowerCase());
    }
  }
  function onKeyUp(event) {
    keys.delete(event.key.toLowerCase());
  }
  function updateMouse(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    mouse.x = (event.clientX - rect.left) * scaleX;
    mouse.y = (event.clientY - rect.top) * scaleY;
    mouse.movedAt = performance.now();
  }
  function onMouseMove(event) {
    updateMouse(event);
  }
  function onMouseDown(event) {
    updateMouse(event);
    mouse.down = true;
    mouse.clicked = true;
  }
  function onMouseUp() {
    mouse.down = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);

  return {
    keys,
    mouse,

    /** True while the key is held. */
    isDown(key) {
      return keys.has(key.toLowerCase());
    },

    /** True only on the frame the key went down. */
    wasPressed(key) {
      return pressed.has(key.toLowerCase());
    },

    /** Movement vector from WASD or the arrow keys, normalised. */
    moveVector() {
      let x = 0;
      let y = 0;
      if (keys.has('a') || keys.has('arrowleft')) x -= 1;
      if (keys.has('d') || keys.has('arrowright')) x += 1;
      if (keys.has('w') || keys.has('arrowup')) y -= 1;
      if (keys.has('s') || keys.has('arrowdown')) y += 1;
      if (x !== 0 && y !== 0) {
        const inv = 1 / Math.hypot(x, y);
        x *= inv;
        y *= inv;
      }
      return { x, y };
    },

    sprintHeld() {
      return keys.has('shift') || keys.has('l');
    },

    passPressed() {
      return pressed.has('j') || mouse.clicked;
    },

    throughPressed() {
      return pressed.has('t');
    },

    shootHeld() {
      return keys.has('k') || keys.has(' ');
    },

    /** Clear the one-frame edge flags at the end of each update. */
    endFrame() {
      pressed.clear();
      mouse.clicked = false;
    },
  };
}
