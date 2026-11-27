// Keyboard and mouse input, normalised to one frame of pilot intent:
// pitch and roll in [-1, 1], throttleUp / throttleDown as held buttons,
// plus edge-triggered actions (pause, camera, restart, mute) the main loop polls.
export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set(); // keys pressed since the last pollActions() call
  const state = {
    pitch: 0, // -1 nose up .. +1 nose down (stick convention: pull = climb)
    roll: 0, // -1 left .. +1 right
    throttleUp: false,
    throttleDown: false,
    mouseSteer: false,
    mousePitch: 0,
    mouseRoll: 0,
  };

  function onKeyDown(event) {
    if (event.repeat) return;
    keys.add(event.code);
    pressed.add(event.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
  }
  function onKeyUp(event) {
    keys.delete(event.code);
  }
  function onBlur() {
    keys.clear();
  }
  function onMouseMove(event) {
    if (!state.mouseSteer) return;
    const rect = canvas.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    state.mouseRoll = Math.max(-1, Math.min(1, nx));
    state.mousePitch = Math.max(-1, Math.min(1, ny));
  }
  function onMouseDown(event) {
    if (event.button === 0) state.mouseSteer = true;
  }
  function onMouseUp() {
    state.mouseSteer = false;
    state.mousePitch = 0;
    state.mouseRoll = 0;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);

  function read() {
    const up = keys.has('ArrowUp') || keys.has('KeyW');
    const down = keys.has('ArrowDown') || keys.has('KeyS');
    const left = keys.has('ArrowLeft') || keys.has('KeyA');
    const right = keys.has('ArrowRight') || keys.has('KeyD');
    // Arrow Up pulls the nose up; W/S are the throttle on the keyboard layout.
    state.pitch = (down ? 1 : 0) - (up ? 1 : 0);
    state.roll = (right ? 1 : 0) - (left ? 1 : 0);
    state.throttleUp = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyE');
    state.throttleDown = keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyQ');
    if (state.mouseSteer) {
      state.pitch = state.mousePitch;
      state.roll = state.mouseRoll;
    }
    return state;
  }

  // Edge-triggered actions: returns the set of action names pressed since last call.
  function pollActions() {
    const actions = new Set();
    const map = {
      KeyP: 'pause',
      Escape: 'pause',
      KeyC: 'camera',
      KeyR: 'restart',
      KeyM: 'mute',
      Enter: 'confirm',
      Digit1: 'mission1',
      Digit2: 'mission2',
      Digit3: 'mission3',
    };
    for (const code of pressed) {
      if (map[code]) actions.add(map[code]);
    }
    pressed.clear();
    return actions;
  }

  function anyKey() {
    return pressed.size > 0;
  }

  return { read, pollActions, anyKey, state };
}
