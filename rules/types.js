// Builds each fighter's speeds and attacks from CONFIG.fighters. Real characters can later replace whole moves here.
(function () {
  const M = CONFIG.move;
  globalThis.FIGHTERS = {};
  for (const type in CONFIG.fighters) {
    const k = CONFIG.fighters[type], moves = {};
    for (const name in CONFIG.moves) {
      const mv = CONFIG.moves[name], time = n => Math.max(1, Math.round(n * k.time));
      moves[name] = { ...mv, windup: time(mv.windup), recover: time(mv.recover), afterHit: time(mv.afterHit), damage: mv.damage * k.damage };
    }
    FIGHTERS[type] = { run: M.run * k.speed, sprint: M.sprint * k.speed, weight: k.weight, moves };
  }
})();
