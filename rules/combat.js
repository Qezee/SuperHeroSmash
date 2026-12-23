// Who hits whom this frame, and what it does.
(function () {
  const C = CONFIG, FG = C.fight, BL = C.block, S = C.tile, HW = C.body.halfW;

  const hurtHeight = f => (f.act === 'down' ? 12 : f.crouch ? C.body.crouchH : C.body.h);
  const hurtPad = f => (!f.grounded && (f.act === 'flying' || f.act === 'hit') ? FG.airHurtPad : 0);
  function hitbox(f) { // in map pixels, or null when the attack is not active
    if (f.act !== 'attack') return null;
    const mv = FIGHTERS[f.type].moves[f.move];
    if (f.t <= mv.windup || f.t > mv.windup + mv.active + f.airActive) return null;
    return boxOf(f, mv);
  }
  function boxOf(f, mv) {
    const [a, b, low, high] = mv.box;
    return { x0: f.x + (f.face > 0 ? a : -b), x1: f.x + (f.face > 0 ? b : -a), y0: f.y - high, y1: f.y - low };
  }
  function wallBetween(m, a, b) {
    const ay = a.y - 12, by = b.y - 12, n = 8;
    for (let i = 1; i < n; i++) if (World.solid(m, Math.floor((a.x + (b.x - a.x) * i / n) / S), Math.floor((ay + (by - ay) * i / n) / S))) return true;
    return false;
  }

  // Heavies break the wall or ceiling they strike (floors: see plunge in fighter.js)
  function strikeCity(m, f) {
    const box = hitbox(f), mv = FIGHTERS[f.type].moves[f.move];
    if (!box || !mv.breaks || f.t !== mv.windup + 1 || f.hitstop) return;
    let { x0, x1, y0, y1 } = box;
    if (f.move !== 'heavyUp') { y0 = f.y - C.body.h; y1 = f.y; } // a hole tall enough to walk through
    World.smash(m, Math.floor(x0 / S), Math.floor(y0 / S), Math.ceil(x1 / S) - 1, Math.ceil(y1 / S) - 1, f.move === 'heavyUp' ? 0 : f.face * 4, f.move === 'heavyUp' ? -4 : 0);
  }

  function resolve(s) {
    for (const f of s.fighters) strikeCity(s.map, f);
    const hits = [];
    s.fighters.forEach((a, i) => {
      const box = hitbox(a);
      if (!box) return;
      s.fighters.forEach((v, j) => {
        if (i === j || a.hitMask & (1 << j) || Fighter.untouchable(v)) return;
        const p = hurtPad(v);
        if (box.x1 <= v.x - HW - p || box.x0 >= v.x + HW + p || box.y1 <= v.y - hurtHeight(v) - p || box.y0 >= v.y + p) return;
        if (wallBetween(s.map, a, v)) return;
        hits.push([a, v, i, j, FIGHTERS[a.type].moves[a.move]]);
      });
    });
    for (const [a, v, i, j, mv] of hits) { a.hitMask |= 1 << j; land(s, a, v, mv, i); } // found first, applied after, so trades are fair
  }

  function land(s, a, v, mv, by) {
    const dir = mv.bothSides ? (v.x >= a.x ? 1 : -1) : a.face;
    const event = kind => s.events.push({ kind, x: v.x, y: v.y - 16, power: mv.damage });
    a.hitstop = v.hitstop = mv.stop;

    if (v.act === 'block') {
      if (v.perfectReady && v.t <= BL.perfect) {
        Fighter.set(a, 'stagger', BL.staggerFrames); a.vx = 0; // stays in reach of a counter
        v.hitstop = 0; v.stun = 0;
        return event('perfect');
      }
      v.health = Math.max(1, v.health - mv.damage * BL.chip); // blocking never knocks you out
      v.guard -= mv.damage * BL.guardCost; v.guardWait = BL.guardDelay;
      v.vx = dir * BL.push; v.stun = BL.stun;
      if (v.guard <= 0) { v.guard = BL.guardAfterBreak; Fighter.set(v, 'guard broken', BL.breakFrames); return event('break'); }
      return event('block');
    }

    a.connected = true; a.hitAt = a.t; v.lastHitBy = by;
    if (!s.stats.firstHit) s.stats.firstHit = s.frame;
    v.health = Math.max(0, v.health - mv.damage * Math.max(FG.comboFloor, 1 - FG.comboScale * v.combo));
    v.combo++;
    v.clingDir = 0; v.lock = 0; v.dropping = false; v.rising = false; v.coyote = 0;
    v.doubleReady = true; v.airDodge = true; v.face = -dir;
    v.buffer = v.attackBuffer = v.dodgeBuffer = 0;
    const out = v.health === 0;
    if (mv.launch || out || v.combo >= FG.comboLaunch) {
      const weak = 1 - v.health / FG.health, k = FG.launchFull + (FG.launchEmpty - FG.launchFull) * weak, [lx, ly] = (a.airActive && mv.airLaunch) || mv.launch || FG.lightLaunch;
      const push = k / FIGHTERS[v.type].weight;
      v.vx = dir * lx * push; v.vy = ly * push; v.grounded = false;
      Fighter.set(v, out ? 'out' : 'flying', FG.flyStun + Math.floor(FG.flyStunGrow * weak));
      return event(out ? 'out' : 'launch');
    }
    v.vx = dir * mv.push;
    v.vy = mv.lift || (v.grounded ? 0 : -2);
    if (v.vy < 0) v.grounded = false;
    Fighter.set(v, 'hit', mv.stun);
    event('hit');
  }
  globalThis.Combat = { resolve, hitbox, boxOf, hurtHeight, hurtPad };
})();
