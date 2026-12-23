// Turns keys and gamepads into one number per frame (see INPUT in rules/fighter.js).
(function () {
  const I = INPUT;
  const KEYS = [{ // by key position, so other keyboard layouts work
    KeyA: I.LEFT, KeyD: I.RIGHT, KeyW: I.UP, KeyS: I.DOWN, Space: I.JUMP, KeyF: I.LIGHT, KeyG: I.HEAVY,
    KeyR: I.SPECIAL, KeyE: I.BLOCK, KeyQ: I.DODGE, ShiftLeft: I.SPRINT,
  }, {
    ArrowLeft: I.LEFT, ArrowRight: I.RIGHT, ArrowUp: I.UP, ArrowDown: I.DOWN, ShiftRight: I.JUMP, Comma: I.LIGHT,
    Period: I.HEAVY, KeyL: I.SPECIAL, Slash: I.BLOCK, KeyM: I.DODGE, KeyN: I.SPRINT,
  }];
  const PAD = { 0: I.JUMP, 1: I.SPECIAL, 2: I.LIGHT, 3: I.HEAVY, 4: I.BLOCK, 5: I.DODGE, 7: I.SPRINT,
    12: I.UP, 13: I.DOWN, 14: I.LEFT, 15: I.RIGHT };
  const STICK = 0.4;
  // Presses and releases wait in line and are played one per match step, so quick taps
  // survive even when the screen updates slowly.
  const down = new Set(), waiting = {};
  const queue = (code, isDown) => { const q = waiting[code] || (waiting[code] = []); if (q.length < 6) q.push(isDown); else q[5] = isDown; };

  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === 'INPUT') return;
    if (!KEYS.some(k => e.code in k)) return;
    e.preventDefault(); if (!e.repeat) queue(e.code, true);
  });
  addEventListener('keyup', e => { if (KEYS.some(k => e.code in k)) queue(e.code, false); });
  addEventListener('blur', () => { down.clear(); for (const c in waiting) waiting[c].length = 0; });

  function nextStep() { // call once before each match step
    for (const c in waiting) if (waiting[c].length) { if (waiting[c].shift()) down.add(c); else down.delete(c); }
  }

  function pad(index) {
    const p = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean)[index];
    if (!p) return 0;
    let v = 0;
    for (const b in PAD) if (p.buttons[b] && p.buttons[b].pressed) v |= PAD[b];
    const [x = 0, y = 0] = p.axes;
    if (x < -STICK) v |= I.LEFT; if (x > STICK) v |= I.RIGHT;
    if (y < -STICK) v |= I.UP; if (y > STICK) v |= I.DOWN;
    return v;
  }
  function read(player) {
    let v = pad(player);
    for (const code in KEYS[player]) if (down.has(code)) v |= KEYS[player][code];
    return v;
  }
  globalThis.Input = { read, nextStep };
})();
