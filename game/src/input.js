// Keyboard and mouse controls. Held keys are polled by the flight model;
// one-shot keys (camera, gear, flaps, pause) arrive as a queue of actions.
// Mouse steering is opt-in: hold the left button and the nose follows the
// pointer offset from screen centre, like a gentle yoke.

export function createInput(canvas) {
  const held = new Set();
  const actions = [];
  const mouse = { down: false, x: 0, y: 0 };

  const GAME_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE',
  ]);

  addEventListener('keydown', (e) => {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);
    const action = {
      KeyC: 'camera', KeyG: 'gear', KeyF: 'flaps', KeyP: 'pause',
      KeyR: 'restart', KeyM: 'mute', Enter: 'confirm', Space: 'confirm',
      Digit1: 'mission1', Digit2: 'mission2', Escape: 'pause',
    }[e.code];
    if (action) actions.push(action);
  });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => { held.clear(); mouse.down = false; });

  canvas.addEventListener('pointerdown', (e) => {
    mouse.down = true;
    mouse.x = e.clientX; mouse.y = e.clientY;
    actions.push('confirm');
  });
  addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
  addEventListener('pointerup', () => { mouse.down = false; });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    actions.push(e.deltaY < 0 ? 'throttleUp' : 'throttleDown');
  }, { passive: false });

  const down = (...codes) => codes.some((c) => held.has(c));

  return {
    // Continuous axes for the flight model, each -1..1 (throttle is a rate).
    axes(viewW, viewH) {
      let pitch = (down('ArrowUp', 'KeyW') ? 1 : 0) - (down('ArrowDown', 'KeyS') ? 1 : 0);
      let roll = (down('ArrowRight', 'KeyD') ? 1 : 0) - (down('ArrowLeft', 'KeyA') ? 1 : 0);
      const rudder = (down('KeyE') ? 1 : 0) - (down('KeyQ') ? 1 : 0);
      if (mouse.down) {
        roll += clampAxis((mouse.x / viewW - 0.5) * 2.4);
        pitch += clampAxis((0.5 - mouse.y / viewH) * 2.4);
      }
      return {
        pitch: clampAxis(pitch),
        roll: clampAxis(roll),
        rudder,
        throttleRate: (down('ShiftLeft', 'ShiftRight') ? 0.55 : 0) -
          (down('ControlLeft', 'ControlRight') ? 0.7 : 0),
        brake: down('Space', 'KeyB'),
      };
    },
    drainActions() {
      const out = actions.slice();
      actions.length = 0;
      return out;
    },
    mouseSteering: () => mouse.down,
  };
}

function clampAxis(v) { return v < -1 ? -1 : v > 1 ? 1 : v; }
