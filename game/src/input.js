// input.js — keyboard and mouse state for the player car and the screens. The game reads
// a plain control object each step; this module owns the listeners and the edge-triggered
// "pressed" set the menus use.

export function createInput() {
  const held = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, clicked: false, down: false };

  const down = (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!held.has(e.code)) pressed.add(e.code);
    held.add(e.code);
  };
  const up = (e) => held.delete(e.code);
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', () => held.clear());
  window.addEventListener('mousemove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  });
  window.addEventListener('mousedown', () => {
    mouse.down = true;
    mouse.clicked = true;
  });
  window.addEventListener('mouseup', () => {
    mouse.down = false;
  });

  return {
    mouse,
    /** The player car's controls, in the shape car.js expects. */
    controls() {
      const steer = (held.has('ArrowRight') || held.has('KeyD') ? 1 : 0) - (held.has('ArrowLeft') || held.has('KeyA') ? 1 : 0);
      return {
        throttle: held.has('ArrowUp') || held.has('KeyW') ? 1 : 0,
        brake: held.has('ArrowDown') || held.has('KeyS') ? 1 : 0,
        steer,
        handbrake: held.has('Space') || held.has('ShiftLeft') || held.has('ShiftRight'),
      };
    },
    /** True once per physical press; the caller drains the set each frame. */
    wasPressed(code) {
      return pressed.has(code);
    },
    anyPressed() {
      return pressed.size > 0;
    },
    drain() {
      pressed.clear();
      mouse.clicked = false;
    },
  };
}
