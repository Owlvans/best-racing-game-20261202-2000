// input.js — keyboard state: arrows / WASD to drive, P pause, R restart,
// Enter / Space to start. One object, read every frame.

export function makeInput() {
  const keys = new Set();
  const input = {
    up: false,
    down: false,
    left: false,
    right: false,
    pressed: new Set(), // keys pressed since the last frame (edge-triggered)
  };

  function update() {
    input.up = keys.has('ArrowUp') || keys.has('KeyW');
    input.down = keys.has('ArrowDown') || keys.has('KeyS');
    input.left = keys.has('ArrowLeft') || keys.has('KeyA');
    input.right = keys.has('ArrowRight') || keys.has('KeyD');
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) input.pressed.add(e.code);
    keys.add(e.code);
    update();
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    update();
  });
  window.addEventListener('blur', () => {
    keys.clear();
    update();
  });

  // Consume one edge-triggered press; true once per physical keypress.
  input.consume = (code) => {
    if (input.pressed.has(code)) {
      input.pressed.delete(code);
      return true;
    }
    return false;
  };
  input.endFrame = () => input.pressed.clear();

  return input;
}
