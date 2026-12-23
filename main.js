// Runs the match at exactly 60 steps per second, whatever the screen's refresh rate.
(function () {
  const V = CONFIG.view, STEP = 1000 / 60;
  const canvas = document.getElementById('game'), screen = canvas.getContext('2d'), info = document.getElementById('info'), mode = document.getElementById('mode'), help = document.getElementById('help'), note = document.getElementById('note'), lobby = document.getElementById('lobby'), codeBox = document.getElementById('code'), copy = document.getElementById('copy'), leave = document.getElementById('leave');
  const opt = { boxes: false, slow: false, wholeMap: false, dummy: 'stands', types: ['fast', 'heavy'] }; // dummy: '' means a second person plays
  let online = null, slide = [{ x: 0, y: 0 }, { x: 0, y: 0 }], slideBefore = slide; // slide: how far a corrected fighter is still drawn from its true place
  let s, before, cams, camsBefore, paused = false, last = 0, bank = 0, frames = 0, work = 0, since = 0;

  // The match is drawn small, enlarged in whole steps to keep pixels sharp, then fitted to the window.
  const small = document.createElement('canvas'), g = small.getContext('2d');
  small.width = V.w; small.height = V.h;
  const view = { w: V.w, h: V.h }; // what one player sees
  function fit() {
    const d = devicePixelRatio || 1, scale = Math.min(innerWidth / V.w, innerHeight / V.h), k = Math.max(1, Math.ceil(scale * d - 0.01));
    if (canvas.width !== V.w * k) { canvas.width = V.w * k; canvas.height = V.h * k; }
    canvas.style.width = V.w * scale + 'px'; canvas.style.height = V.h * scale + 'px';
    view.w = onScreen().length === 1 ? V.w : V.w / 2;
    label();
    if (s) s.fighters.forEach((_, i) => snapCamera(i));
  }
  const onScreen = () => (online ? [online.me] : opt.dummy ? [0] : [0, 1]); // whose views this window shows
  function label() {
    mode.textContent = (online ? online.status() : opt.dummy ? `Practice, dummy ${opt.dummy}` : 'Match, 3 lives') + '     H: controls';
    note.textContent = online ? online.note() : '';
    lobby.hidden = !!online; leave.hidden = !online; copy.hidden = !(online && online.room && online.me === 0 && !online.match);
  }
  function setDummy(name) { opt.dummy = name; fit(); }
  function nextType(i) { const all = Object.keys(FIGHTERS); opt.types[i] = all[(all.indexOf(opt.types[i]) + 1) % all.length]; if (online) online.begin(opt.types); else reset(); }

  const inviteLink = () => location.origin + location.pathname + '?room=' + online.room;
  function goOnline(me, room = '') {
    history.replaceState(null, '', room ? (me ? '?room=' : '?host=') + room : '?online=' + (me + 1));
    online = Online.start(me, opt.types, {
      begin(match) { opt.types = online.types.slice(); adopt(match); },
      show: showOnline,
      clock() { if (performance.now() - last > 50) { play(performance.now()); label(); } }, // window hidden: keep playing, skip drawing
    }, room);
    help.hidden = true; fit();
  }
  function adopt(match) {
    s = match; before = s.fighters.map(f => ({ ...f })); cams = []; camsBefore = []; bank = 0;
    slide = slideBefore = s.fighters.map(() => ({ x: 0, y: 0 })); s.fighters.forEach((_, i) => snapCamera(i));
    shownLast = copies();
  }
  // The match changes its fighters in place, so remember copies of them: otherwise every normal step
  // looks like a correction and your own fighter gets pulled around.
  let shownLast = [];
  const copies = () => s.fighters.map(f => ({ ...f }));
  function showOnline(shown, now) {
    const was = shownLast; s = now; camsBefore = cams.map(c => ({ ...c }));
    before = shown.before;
    // A correction moves a fighter; draw it sliding there. Big jumps (a lost life) are not smoothed.
    slideBefore = slide.map((e, i) => { const x = e.x + was[i].x - before[i].x, y = e.y + was[i].y - before[i].y; return Math.abs(x) + Math.abs(y) > 160 || was[i].outs !== before[i].outs ? { x: 0, y: 0 } : { x, y }; });
    slide = slideBefore.map(e => ({ x: e.x * CONFIG.net.smooth, y: e.y * CONFIG.net.smooth }));
    Render.react(shown.events, shown.smashes);
    settle(was, shown.events.some(e => e.kind === 'rematch'));
    shownLast = copies();
  }
  addEventListener('resize', fit);

  function snapCamera(i) { cams[i] = Render.makeCamera(s.fighters[i]); Render.follow(cams[i], s.fighters[i], s.map, view); camsBefore[i] = { ...cams[i] }; }
  function reset() {
    s = Sim.create(2, { lives: opt.dummy ? 0 : CONFIG.match.lives, types: opt.types }); before = Sim.clone(s).fighters; cams = []; camsBefore = [];
    s.fighters.forEach((_, i) => snapCamera(i));
  }
  function bringDummy() { // next to player 1, on whichever side has room
    const [a, b] = s.fighters, dir = World.free(s.map, a.x + a.face * 40, a.y, CONFIG.body.h) ? a.face : -a.face;
    if (!a.grounded || !World.free(s.map, a.x + dir * 40, a.y, CONFIG.body.h)) return;
    Object.assign(b, Fighter.create({ x: a.x + dir * 40, y: a.y, face: -dir }, b.type), { grounded: false, kos: b.kos, outs: b.outs });
    before[1] = { ...b }; snapCamera(1);
  }

  function advance(inputs) {
    const wasOver = s.over;
    before = s.fighters.map(f => ({ ...f })); camsBefore = cams.map(c => ({ ...c }));
    Sim.step(s, inputs);
    Render.react(s.events, s.map.smashes);
    settle(before, wasOver && !s.over);
  }
  function settle(was, fresh) { // cameras; no sliding across the map after a lost life or rematch
    s.fighters.forEach((f, i) => {
      if (!fresh && f.outs === was[i].outs) return;
      before[i] = { ...f }; slide[i] = slideBefore[i] = { x: 0, y: 0 };
      if (fresh || f.act !== 'gone') snapCamera(i);
    });
    cams.forEach((c, i) => Render.follow(c, s.fighters[i], s.map, view));
  }
  const mix = (a, b, t) => a + (b - a) * t;
  function paint(t) {
    const pos = s.fighters.map((f, i) => ({ x: mix(before[i].x + slideBefore[i].x, f.x + slide[i].x, t), y: mix(before[i].y + before[i].stepOffset + slideBefore[i].y, f.y + f.stepOffset + slide[i].y, t) }));
    const views = onScreen().map((i, k) => ({ player: i, x: k * view.w, y: 0, w: view.w, h: view.h,
      cam: { x: mix(camsBefore[i].x, cams[i].x, t), y: mix(camsBefore[i].y, cams[i].y, t) } }));
    Render.draw(g, s, pos, views, opt);
    screen.imageSmoothingEnabled = false; screen.drawImage(small, 0, 0, canvas.width, canvas.height);
  }
  function readInputs() {
    Input.nextStep();
    const one = Input.read(0), two = Input.read(1);
    if (one || two) help.hidden = true; // out of the way once you play; H brings it back
    if (two && opt.dummy) { setDummy(''); reset(); return [0, 0]; } // a second person joined: start a real match
    return [one, opt.dummy ? Dummy.input(opt.dummy, s) : two];
  }
  function play(now) { // as many steps as time has passed
    const size = STEP * (online ? online.pace() : 1);
    bank = Math.min(bank + Math.max(0, now - last) * (opt.slow && !online ? CONFIG.debug.slowFactor : 1), STEP * (online ? 15 : 5)); last = Math.max(last, now);
    if (paused) bank = 0;
    while (bank >= size) { if (online) online.tick(); else advance(readInputs()); bank -= size; }
    return Math.min(1, bank / size);
  }
  function loop() {
    requestAnimationFrame(loop);
    const start = performance.now(), t = play(start);
    paint(paused || (online && !online.match) ? 1 : t);
    frames++; work += performance.now() - start;
    const now = start;
    if (now - since > 250) {
      const f = s.fighters[online ? online.me : 0]; label();
      info.textContent = opt.boxes ? `${Math.round(frames * 1000 / (now - since))} fps, ${(work / frames).toFixed(2)} ms\nx ${f.x.toFixed(1)}  y ${f.y.toFixed(1)}\nspeed ${f.vx.toFixed(2)}, ${f.vy.toFixed(2)}${online ? '\n' + online.details() : ''}` : '';
      frames = work = 0; since = now;
    }
  }
  lobby.onsubmit = e => { e.preventDefault(); const c = cleanCode(codeBox.value); if (c) { codeBox.blur(); goOnline(1, c); } };
  document.getElementById('host').onclick = e => { e.target.blur(); goOnline(0, Net.newCode()); };
  copy.onclick = () => { copy.blur(); navigator.clipboard.writeText(inviteLink()).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = inviteLink(); }); };
  leave.onclick = () => { location.href = location.pathname; };
  const cleanCode = t => (t || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  addEventListener('keydown', e => {
    if (e.target === codeBox) return;
    if (e.repeat || e.metaKey || e.ctrlKey) return;
    if (e.code === 'Digit1') opt.boxes = !opt.boxes;
    if (e.code === 'Digit2') opt.slow = !opt.slow;
    if (e.code === 'Digit3') { if (online) online.begin(opt.types); else reset(); }
    if (e.code === 'Digit4') opt.wholeMap = !opt.wholeMap;
    // (the Claude app's browser pane would replace this page instead of opening a window)
    if (e.code === 'Digit9' && !online) { goOnline(0); if (!/Electron|Claude/.test(navigator.userAgent)) open('?online=2', 'city-brawler-2', `width=${Math.round(outerWidth)},height=${Math.round(outerHeight)}`); }
    if (e.code === 'Digit0' && online) { online.nextFake(); label(); }
    if (e.code === 'Digit5' && online) { const all = ['', ...Dummy.MODES]; online.setDummy(all[(all.indexOf(online.dummy) + 1) % all.length]); label(); }
    else if (e.code === 'Digit5') { const person = !opt.dummy; setDummy(Dummy.MODES[(Dummy.MODES.indexOf(opt.dummy) + 1) % Dummy.MODES.length]); if (person) reset(); }
    const own = online && online.room; // in a room, both keys change your own fighter
    if (e.code === 'Digit7') nextType(own ? online.me : 0);
    if (e.code === 'Digit8') nextType(own ? online.me : 1);
    if (e.code === 'Digit6' && opt.dummy && !online) bringDummy();
    if (e.code === 'KeyH') help.hidden = !help.hidden;
  });

  // For tests and the browser console: CB.pause(); CB.advance([INPUT.RIGHT, 0], 60); CB.state()
  globalThis.CB = {
    state: () => s, get online() { return online; }, opt, reset, setDummy, bringDummy, pause: (on = true) => { paused = on; },
    advance: (inputs, n = 1) => { for (let i = 0; i < n; i++) advance([].concat(inputs)); paint(1); return s.fighters.map(f => f.state); },
    place: (x, y, i = 0) => { Object.assign(s.fighters[i], { x, y, vx: 0, vy: 0, act: '', clingDir: 0, crouch: false, grounded: !!World.support(s.map, x, y) }); before[i] = { ...s.fighters[i] }; snapCamera(i); paint(1); },
  };
  fit(); reset();
  const ask = new URLSearchParams(location.search), side = ask.get('online');
  if (side === '1' || side === '2') goOnline(side - 1);
  else if (cleanCode(ask.get('host'))) goOnline(0, cleanCode(ask.get('host')));
  else if (cleanCode(ask.get('room'))) goOnline(1, cleanCode(ask.get('room')));
  last = since = performance.now(); requestAnimationFrame(loop);
})();
