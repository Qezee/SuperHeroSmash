// Runs one side of an online match: link, rollback match, buttons and what to tell the player.
(function () {
  const N = CONFIG.net;
  // Fingerprint of the game's files: both players must run the same version.
  const print = Promise.all([...document.querySelectorAll('script[src]')].map(e => fetch(e.src).then(r => r.text()))).then(all => {
    let h = 2166136261; const text = all.join(''); for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0; return h;
  }).catch(() => 0);

  function start(me, types, screen, room = '') { // screen: { begin(s), show(shown, s) }
    let match = null, fake = 0, dummy = '', far = 0, sent = -1, quiet = 0, waiting = true, screenDummy = '', wrongVersion = false;
    const link = Net.open(me, {
      open() { dummy = screenDummy = ''; far = 0; sent = -1; print.then(p => link.setup({ kind: 'hello', print: p })); },
      close() { match = null; waiting = true; },
      setup(m) {
        if (m.kind === 'hello') print.then(p => { wrongVersion = p !== m.print; if (me === 0 && !wrongVersion) begin(types); });
        if (m.kind === 'want' && me === 0) begin(known(m.types));
        if (m.kind === 'begin' && me === 1) { types = known(m.types); setFake(m.fake); play(m.id); }
        if (m.kind === 'fake') setFake(m.fake);
      },
      play(m) { if (match) match.receive(m, performance.now()); },
      desk(m) { if (room) return; if ('buttons' in m) far = m.buttons; if ('dummy' in m && me === 1) dummy = m.dummy; if ('dummy' in m) screenDummy = m.dummy; },
    }, room);
    const known = list => [0, 1].map(i => (FIGHTERS[list[i]] ? list[i] : 'standard'));
    function setFake(i) { fake = i; link.setFake(N.fake[i]); }
    function play(id) { match = Rollback.create({ me, types, lives: CONFIG.match.lives, id }); waiting = false; quiet = 0; screen.begin(match.s); }
    function begin(newTypes) { // either player may restart; player 1's window decides, so both start the same match
      if (!link.up || wrongVersion) return;
      if (me === 1) return link.setup({ kind: 'want', types: newTypes });
      types = newTypes; const id = Math.floor(Math.random() * 1e9);
      link.setup({ kind: 'begin', types, fake, id }); play(id);
    }

    // One step of time. Always sends, even while waiting, so a lost message can't jam the match.
    function tick() {
      if (!match) return;
      const now = performance.now();
      if (match.ready()) {
        Input.nextStep();
        // Both players may share this desk: either window hears both sets of keys and passes them on.
        // In a room everyone has their own computer, so every key and gamepad here is yours.
        const other = Input.read(1 - me), own = Input.read(me) | (room ? other : 0);
        if (!room && other !== sent) { link.desk({ buttons: other }); sent = other; }
        const shown = match.step(me === 1 && dummy ? Dummy.input(dummy, match.s) : own | far);
        quiet = 0; screen.show(shown, match.s);
      } else { match.step(0); quiet++; }
      link.play(match.packet(now), now);
    }
    addEventListener('blur', () => { if (room) return; sent = 0; link.desk({ buttons: 0 }); });

    // Browsers stop drawing hidden windows. A small background clock keeps the match going there.
    const clock = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 8)'], { type: 'text/javascript' })));
    clock.onmessage = () => { link.pump(performance.now()); screen.clock(); };

    return {
      me, room, tick, begin, link,
      get match() { return match; }, get types() { return types; }, get dummy() { return screenDummy; },
      pace: () => (match ? match.pace() : 1),
      nextFake() { if (room) return; setFake((fake + 1) % N.fake.length); link.setup({ kind: 'fake', fake }); },
      setDummy(name) { if (room) return; dummy = me === 1 ? name : dummy; screenDummy = name; link.desk({ dummy: name }); },
      status() {
        const f = N.fake[fake], p = match && match.stats;
        return (room ? `Room ${room}, ` : 'Online test, ') + `you are player ${me + 1}` + (p ? `     delay ${Math.round(p.ping)} ms` + (room ? (link.relayed ? ' via relay' : '') : ` (fake: ${f.name})`) : '') + (screenDummy ? `     P2 dummy ${screenDummy}` : '');
      },
      details() { const p = match && match.stats; return p ? `rewinds ${p.rewinds}, deepest ${p.deepest} frames\nwaits ${p.stalls} frames, ahead by ${match.offset.toFixed(1)}` : ''; },
      note() {
        if (wrongVersion) return 'You and the other player have different versions of the game.\nBoth reload the page (hold Shift while reloading).';
        if (waiting && link.problem) return link.problem;
        if (waiting && room) return me ? `Joining room ${room}...` : `Room code: ${room}\n\nWaiting for your friend. They enter the code, or open your link.`;
        if (waiting) return me ? 'Looking for player 1...' : 'Waiting for player 2...\nOpen this address in a second window:\n' + location.origin + location.pathname + '?online=2';
        if (match.stats.splitAt) return 'The two matches no longer agree. Press 3 to restart.';
        return quiet > 30 ? 'Waiting for the other player...' : '';
      },
    };
  }
  globalThis.Online = { start };
})();
