// The test city block, built from 16 px chunks.
(function () {
  const T = globalThis.TILE = { EMPTY: 0, WALL: 1, SLAB: 2, STREET: 3, BEDROCK: 4, THIN: 5, STAIR: 6, PIPE: 7 };
  const STOREY = 8;            // floor height in chunks, slab included (8 = 128 px)
  const SKY = 14, TALLEST = 5; // chunks of open sky above the tallest building, and its floors
  const W = 90, STREET = SKY + TALLEST * STOREY, SEWER_FLOOR = STREET + 7, H = SEWER_FLOOR + 3;
  const WINDOW = 3;            // window height in chunks, above a one-chunk sill
  const FLIGHT = STOREY - 1;   // steps in one flight of stairs

  // Row numbers count from the top. Openings are [side, floor]; floor 0 is the ground floor.
  const BUILDINGS = [
    { name: 'Building A', c0: 22, c1: 39, floors: 3, stairs: 30,
      doors: [['L', 0]], windows: [['R', 0], ['L', 1], ['R', 2]], partitions: [{ c: 26, floor: 1, kind: 'crawl' }] },
    { name: 'Building B', c0: 50, c1: 69, floors: 5, stairs: 56,
      doors: [['L', 0]], windows: [['R', 0], ['L', 1], ['R', 2], ['L', 3], ['R', 4]],
      partitions: [{ c: 66, floor: 2, kind: 'crawl' }, { c: 66, floor: 3, kind: 'door' }] },
  ];
  const MANHOLES = [18, 44, 71];

  globalThis.buildMap = function () {
    const tiles = new Uint8Array(W * H);
    const set = (c, r, k) => { tiles[r * W + c] = k; };
    const fill = (c0, r0, c1, r1, k) => { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) set(c, r, k); };

    fill(0, STREET, W - 1, STREET + 1, T.STREET);
    fill(0, SEWER_FLOOR, W - 1, H - 1, T.BEDROCK);
    fill(0, STREET + 2, 11, SEWER_FLOOR - 1, T.BEDROCK);
    fill(W - 12, STREET + 2, W - 1, SEWER_FLOOR - 1, T.BEDROCK);
    fill(56, STREET + 2, 59, SEWER_FLOOR - 2, T.PIPE); // crawl under this one
    for (const c of MANHOLES) {
      fill(c, STREET, c + 1, STREET, T.THIN);
      fill(c, STREET + 1, c + 1, STREET + 1, T.EMPTY);
      fill(c, STREET + 3, c + 1, STREET + 3, T.THIN);
      fill(c, STREET + 5, c + 1, STREET + 5, T.THIN);
    }

    for (const b of BUILDINGS) {
      const roof = STREET - b.floors * STOREY;
      fill(b.c0, roof, b.c0, STREET - 1, T.WALL);
      fill(b.c1, roof, b.c1, STREET - 1, T.WALL);
      for (let f = 1; f <= b.floors; f++) fill(b.c0, STREET - f * STOREY, b.c1, STREET - f * STOREY, T.SLAB);
      for (let f = 0; f < b.floors; f++) {
        const ground = STREET - f * STOREY, s = b.stairs;
        const open = f % 2 ? s - 1 : s + 1; // flights alternate direction; open above every step but the first, plus the landing
        fill(open, ground - STOREY, open + FLIGHT - 1, ground - STOREY, T.THIN); // stairwell opening, walkable
        for (let i = 0; i < FLIGHT; i++) set(f % 2 ? s + FLIGHT - 1 - i : s + i, ground - 1 - i, T.STAIR);
      }
      const col = side => (side === 'L' ? b.c0 : b.c1);
      for (const [side, f] of b.doors) fill(col(side), STREET - f * STOREY - 3, col(side), STREET - f * STOREY - 1, T.EMPTY);
      for (const [side, f] of b.windows) fill(col(side), STREET - f * STOREY - 1 - WINDOW, col(side), STREET - f * STOREY - 2, T.EMPTY);
      for (const p of b.partitions) {
        const g = STREET - p.floor * STOREY;
        fill(p.c, g - STOREY + 1, p.c, g - (p.kind === 'crawl' ? 2 : 3), T.WALL);
      }
    }
    return { w: W, h: H, tiles, smashes: [], streetRow: STREET, sewerFloorRow: SEWER_FLOOR, storey: STOREY,
      buildings: BUILDINGS, manholes: MANHOLES,
      spawns: [{ x: 264, y: STREET * 16, face: 1 }, { x: 1176, y: STREET * 16, face: -1 }] };
  };
})();
