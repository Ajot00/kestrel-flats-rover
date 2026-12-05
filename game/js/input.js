// input.js — keyboard + mouse state for the rover.
// WASD/arrows drive, Space drills, E scans, U opens upgrades at the lander,
// P pauses, M mutes. Clicks are reported in world coordinates so a click
// on the map is a scan ping at that spot.

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    // Edge-triggered actions: set true for one frame when pressed.
    pressed: new Set(),
    mouse: { x: 0, y: 0, worldX: 0, worldY: 0, clicked: false, clickWorldX: 0, clickWorldY: 0 },
    // The camera offset the main loop writes each frame, so clicks can be
    // translated from screen pixels into world coordinates.
    camera: { x: 0, y: 0 },
  };

  const GAME_KEYS = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Space', 'KeyE', 'KeyU', 'KeyP', 'KeyM', 'KeyR', 'KeyB',
    'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Enter',
  ]);

  function onKeyDown(e) {
    if (!GAME_KEYS.has(e.code)) return;
    e.preventDefault();
    if (!e.repeat) input.pressed.add(e.code);
    input.keys.add(e.code);
  }

  function onKeyUp(e) {
    input.keys.delete(e.code);
  }

  function onMouseMove(e) {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = e.clientX - rect.left;
    input.mouse.y = e.clientY - rect.top;
    input.mouse.worldX = input.mouse.x + input.camera.x;
    input.mouse.worldY = input.mouse.y + input.camera.y;
  }

  function onMouseDown(e) {
    onMouseMove(e);
    input.mouse.clicked = true;
    input.mouse.clickWorldX = input.mouse.worldX;
    input.mouse.clickWorldY = input.mouse.worldY;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  // If the window loses focus mid-drive, forget held keys: a stuck W
  // would otherwise drive the rover off on its own when focus returns.
  window.addEventListener('blur', () => input.keys.clear());
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  return input;
}

// Held-key helpers the rover physics reads every frame.
export function driveForward(input) {
  return input.keys.has('KeyW') || input.keys.has('ArrowUp');
}
export function driveBack(input) {
  return input.keys.has('KeyS') || input.keys.has('ArrowDown');
}
export function turnLeft(input) {
  return input.keys.has('KeyA') || input.keys.has('ArrowLeft');
}
export function turnRight(input) {
  return input.keys.has('KeyD') || input.keys.has('ArrowRight');
}

// Consume one frame's edge-triggered presses (drill, scan, pause...).
export function consumePressed(input, code) {
  if (input.pressed.has(code)) {
    input.pressed.delete(code);
    return true;
  }
  return false;
}

// Clear the per-frame edges at the end of each update.
export function endFrame(input) {
  input.pressed.clear();
  input.mouse.clicked = false;
}
