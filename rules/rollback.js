// Online match for two computers. Each side sends only its buttons. Your own buttons act after a
// tiny fixed delay; the other player's are guessed (still holding what they last held) and, when the
// real ones arrive and differ, the match rewinds and replays to now. No network code in here.
(function () {
  function create({ me, types, lives, id = 0, net = CONFIG.net }) {
    const you = 1 - me, size = net.maxAhead + 3, snaps = [], sums = {}, used = [];
    const given = [0, 1].map(() => new Array(net.delay).fill(0)); // buttons known so far, one entry per frame
    let s = Sim.create(2, { types, lives }), n = 0, dirty = Infinity, acked = net.delay;
    let nextCheck = net.checkEvery, lastCheck = null, theirCheck = null;
    let lead = 0, offset = 0, echo = null;
    const recent = {}; // effects already shown, so a replay does not show them twice
    const stats = { ping: 0, rewinds: 0, deepest: 0, stalls: 0, splitAt: 0 };

    const guess = f => given[you][Math.min(f, given[you].length - 1)] || 0;
    function run(f, shown) {
      snaps[f % size] = Sim.clone(s);
      const pair = []; pair[me] = given[me][f]; pair[you] = used[f % size] = guess(f);
      Sim.step(s, pair);
      const fresh = (key, gap) => { const old = recent[key]; if (old !== undefined && f < n && Math.abs(f - old) < gap) return false; recent[key] = f; return true; };
      for (const e of s.events) if (fresh(e.kind + (e.player === undefined ? '' : e.player), 12)) shown.events.push(e);
      for (const w of s.map.smashes) { const cells = w.cells.filter(c => fresh(c.c + ',' + c.r, 30)); if (cells.length) shown.smashes.push({ ...w, cells }); }
    }
    const ready = () => n < given[you].length + net.maxAhead;

    // Plays one frame. Returns what to show, or null while waiting for the other player.
    function step(buttons) {
      if (!ready()) { stats.stalls++; return null; }
      given[me].push(buttons);
      const shown = { events: [], smashes: [], before: null };
      if (dirty < n) {
        s = Sim.clone(snaps[dirty % size]); stats.rewinds++; stats.deepest = Math.max(stats.deepest, n - dirty);
        for (let f = dirty; f < n; f++) run(f, shown);
      }
      dirty = Infinity;
      shown.before = s.fighters.map(f => ({ ...f }));
      run(n, shown); n++;
      while (nextCheck < n && nextCheck <= given[you].length) { // both sides' buttons are final up to here
        lastCheck = [nextCheck, sums[nextCheck] = Sim.hash(snaps[nextCheck % size])];
        delete sums[nextCheck - net.checkEvery * 20]; nextCheck += net.checkEvery;
      }
      compare();
      return shown;
    }
    function compare() {
      if (theirCheck && sums[theirCheck[0]] !== undefined) { if (sums[theirCheck[0]] !== theirCheck[1] && !stats.splitAt) stats.splitAt = theirCheck[0]; theirCheck = null; }
    }

    // Every message repeats all buttons the other side has not confirmed, so lost messages do no harm.
    const packet = now => ({ id, n, from: acked, list: given[me].slice(acked), ack: given[you].length, lead, check: lastCheck, t: now, echo: echo && [echo.t, now - echo.at] });
    function receive(p, now) {
      if (p.id !== id) return;
      acked = Math.max(acked, p.ack);
      p.list.forEach((b, i) => {
        const f = p.from + i;
        if (f !== given[you].length) return; // already known
        given[you].push(b);
        if (f < n && used[f % size] !== b) dirty = Math.min(dirty, f);
      });
      if (p.check) theirCheck = p.check;
      if (!echo || p.t > echo.t) echo = { t: p.t, at: now };
      if (p.echo) { const ping = now - p.echo[0] - p.echo[1]; stats.ping += (ping - stats.ping) * (stats.ping ? 0.05 : 1); }
      // Both sides see the same travel time, so half the difference is how far one runs ahead.
      lead += (n - p.n - lead) * 0.05; offset = (lead - p.lead) / 2;
    }
    // Whoever is ahead plays up to 5% slower until both are level.
    const pace = () => 1 + Math.max(0, Math.min(0.05, (offset - 0.5) * 0.02));
    return { step, ready, packet, receive, pace, stats, me, id, get s() { return s; }, get frame() { return n; }, get known() { return Math.min(n, given[you].length); }, get offset() { return offset; } };
  }
  globalThis.Rollback = { create };
})();
