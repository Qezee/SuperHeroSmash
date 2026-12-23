// Collision against the chunk grid. No drawing code; only + - * / so every computer agrees.
(function () {
  const S = CONFIG.tile, HW = CONFIG.body.halfW, T = TILE, C_ = CONFIG.smash;
  const kind = (m, c, r) => (c < 0 || r < 0 || c >= m.w || r >= m.h ? 0 : m.tiles[r * m.w + c]);
  const solidKind = k => k !== T.EMPTY && k !== T.THIN && k !== T.STAIR;
  const thinKind = k => k === T.THIN || k === T.STAIR;
  const solid = (m, c, r) => solidKind(kind(m, c, r));

  const TOUGH = { [T.WALL]: C_.toughness.wall, [T.SLAB]: C_.toughness.slab, [T.STREET]: C_.toughness.street };
  // Speed needed to break every solid chunk in this area; Infinity if one can never break, 0 if nothing is solid
  function toughness(m, c0, r0, c1, r1) {
    let need = 0;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const k = kind(m, c, r); if (solidKind(k)) need = Math.max(need, TOUGH[k] || Infinity); }
    return need;
  }
  // Removes every breakable chunk in the area for the rest of the match and notes it for drawing
  function smash(m, c0, r0, c1, r1, dx, dy) {
    const cells = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const k = kind(m, c, r); if (TOUGH[k]) { m.tiles[r * m.w + c] = T.EMPTY; cells.push({ c, r, k }); } }
    if (cells.length) m.smashes.push({ cells, dx, dy });
    return cells.length;
  }

  // x is the body's centre, y its feet, h its height
  function free(m, x, y, h) {
    const c0 = Math.floor((x - HW) / S), c1 = Math.ceil((x + HW) / S) - 1;
    const r0 = Math.floor((y - h) / S), r1 = Math.ceil(y / S) - 1;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (solid(m, c, r)) return false;
    return true;
  }
  // What the feet rest on: 'solid', 'thin' or ''
  function support(m, x, y) {
    if (y % S !== 0) return '';
    const r = y / S, c0 = Math.floor((x - HW) / S), c1 = Math.ceil((x + HW) / S) - 1;
    let thin = '';
    for (let c = c0; c <= c1; c++) {
      const k = kind(m, c, r);
      if (solidKind(k)) return 'solid';
      if (thinKind(k)) thin = 'thin';
    }
    return thin;
  }
  function wallBeside(m, x, y, h, dir) {
    const edge = x + dir * HW;
    if (edge % S !== 0) return false;
    const c = dir > 0 ? edge / S : edge / S - 1;
    for (let r = Math.floor((y - h) / S); r <= Math.ceil(y / S) - 1; r++) if (solid(m, c, r)) return true;
    return false;
  }
  // Moves in short hops so nothing passes through a wall. Returns true if blocked.
  function moveX(m, f, dx, h) {
    const dir = Math.sign(dx);
    let left = Math.abs(dx);
    while (left > 0) {
      const step = Math.min(left, 8), nx = f.x + dir * step;
      if (!free(m, nx, f.y, h)) {
        f.x = dir > 0 ? Math.floor((nx + HW) / S) * S - HW : (Math.floor((nx - HW) / S) + 1) * S + HW;
        return true;
      }
      f.x = nx; left -= step;
    }
    return false;
  }
  // Returns 'land', 'bump' or ''
  function moveY(m, f, dy, h, passThin) {
    const dir = Math.sign(dy);
    let left = Math.abs(dy);
    while (left > 0) {
      const step = Math.min(left, 8), ny = f.y + dir * step;
      if (dir > 0) {
        const line = Math.floor(ny / S) * S;
        const under = line >= f.y ? support(m, f.x, line) : '';
        if (under === 'solid' || (under && !passThin)) { f.y = line; return 'land'; }
      } else if (!free(m, f.x, ny, h)) {
        f.y = (Math.floor((ny - h) / S) + 1) * S + h;
        return 'bump';
      }
      f.y = ny; left -= step;
    }
    return '';
  }
  globalThis.World = { kind, solid, solidKind, thinKind, free, support, wallBeside, moveX, moveY, toughness, smash };
})();
