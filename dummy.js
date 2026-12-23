// Training dummy: stands in for player 2 by pressing buttons. A practice tool, not an opponent.
(function () {
  const I = INPUT, MODES = ['stands', 'blocks', 'attacks'];
  function input(mode, s) {
    const me = s.fighters[1], foe = s.fighters[0];
    if (mode === 'blocks') return I.BLOCK;
    if (mode === 'attacks' && s.frame % 100 === 0 && Math.abs(foe.x - me.x) < 60 && Math.abs(foe.y - me.y) < 40) return I.HEAVY | (foe.x > me.x ? I.RIGHT : I.LEFT);
    return 0;
  }
  globalThis.Dummy = { MODES, input };
})();
