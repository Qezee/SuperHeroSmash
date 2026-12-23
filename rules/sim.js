// The whole match state. Same inputs always give the same result, which online play relies on.
(function () {
  const MT = CONFIG.match;
  // lives 0 means endless practice. types: one fighter type per player.
  function create(playerCount, { lives = 0, types = [] } = {}) {
    const map = buildMap();
    const fighters = map.spawns.slice(0, playerCount).map((sp, i) => Object.assign(Fighter.create(sp, types[i]), { lives }));
    return { frame: 0, map, events: [], fighters, lives, over: 0, winner: -1, stats: { ringOuts: 0, knockouts: 0, firstHit: 0, chunks: 0 } };
  }

  function step(s, inputs) {
    if (s.over && s.over > MT.rematchWait && s.fighters.some((f, i) => (inputs[i] & INPUT.JUMP) && !(f.prevInput & INPUT.JUMP))) return rematch(s, inputs);
    s.events = []; s.map.smashes = []; // for drawing only; not part of the match
    s.fighters.forEach((f, i) => Fighter.step(s.map, f, inputs[i] || 0));
    Combat.resolve(s);
    s.fighters.forEach((f, i) => { if (f.lost) lose(s, f, i); });
    for (const w of s.map.smashes) s.stats.chunks += w.cells.length;
    if (s.lives && !s.over && s.fighters.length > 1) {
      const left = s.fighters.filter(f => f.act !== 'gone');
      if (left.length <= 1) { s.over = 1; s.winner = s.fighters.indexOf(left[0]); } // -1: everyone out at once
    } else if (s.over) s.over++;
    s.frame++;
  }

  function lose(s, f, i) {
    const how = f.lost;
    f.lost = ''; f.outs++;
    if (!s.over) {
      s.stats[how === 'ring-out' ? 'ringOuts' : 'knockouts']++;
      if (f.lastHitBy >= 0) s.fighters[f.lastHitBy].kos++;
      if (s.lives) f.lives--;
    }
    s.events.push({ kind: how, player: i, x: f.x, y: f.y - 16, power: 20 });
    if (s.lives && f.lives <= 0) { Fighter.set(f, 'gone'); f.state = 'gone'; f.vx = f.vy = 0; }
    else Fighter.respawn(f, s.map.spawns[i]);
  }

  function rematch(s, inputs) {
    const fresh = create(s.fighters.length, { lives: s.lives, types: s.fighters.map(f => f.type) });
    fresh.fighters.forEach((f, i) => { f.prevInput = inputs[i] || 0; });
    Object.assign(s, fresh, { events: [{ kind: 'rematch' }] });
  }

  const clone = s => ({ ...s, events: [], stats: { ...s.stats }, map: { ...s.map, smashes: [], tiles: s.map.tiles.slice() }, fighters: s.fighters.map(f => ({ ...f })) });
  function hash(s) {
    let h = 2166136261;
    const add = b => { h = Math.imul(h ^ b, 16777619) >>> 0; };
    s.map.tiles.forEach(add);
    const text = JSON.stringify([s.frame, s.fighters, s.over, s.winner, s.stats]);
    for (let i = 0; i < text.length; i++) add(text.charCodeAt(i));
    return h;
  }
  globalThis.Sim = { create, step, clone, hash };
})();
