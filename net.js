// Direct link between two copies of the game (WebRTC). They find each other in one of two ways:
//   desk: two windows on this computer, through the browser itself
//   room: two computers, through a public meeting service, with a short code
(function () {
  const word = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join(''); // no 0/O, 1/I/L
  const kept = name => { let v = sessionStorage.getItem(name); if (!v) sessionStorage.setItem(name, v = word(16)); return v; }; // survives a reload

  // Both ways carry an offer from the guest and an answer from the host: { kind, key, sdp }.
  // They give { send(message), close() } and call hear(message, sender).
  function desk(side, hear) {
    const c = new BroadcastChannel('city-brawler');
    c.onmessage = e => { if (e.data.side !== side) hear(e.data); };
    return { send: m => c.postMessage({ ...m, side }), close: () => c.close() };
  }
  // The service only passes on real offers and answers, written the way the PeerJS library does.
  function meeting(side, code, hear, trouble) {
    const host = 'city-brawler-' + code, id = side ? 'city-brawler-guest-' + kept('guest') : host;
    let ws = null, beatAt = 0, dialAt = Infinity, done = false;
    function dial() {
      dialAt = Infinity;
      ws = new WebSocket(`${CONFIG.net.meet}&id=${id}&token=${kept('token')}`);
      ws.onmessage = e => {
        const m = JSON.parse(e.data), p = m.payload;
        if (m.type === 'OPEN') { trouble(''); hear({ kind: 'ready' }); }
        else if (m.type === 'ID-TAKEN') trouble('That room code is already in use.');
        else if (m.type === 'EXPIRE' && side) { trouble(`Nobody is hosting room ${code} right now. Still trying...`); hear({ kind: 'nobody' }); }
        else if ((m.type === 'OFFER' || m.type === 'ANSWER') && p && p.sdp) hear({ kind: m.type.toLowerCase(), key: p.connectionId, sdp: p.sdp.sdp }, m.src);
      };
      ws.onclose = () => { if (!done) { trouble('Can\'t reach the meeting service. Still trying...'); dialAt = performance.now() + 3000; } };
    }
    dial();
    return {
      // The service forgets a silent room after a minute. This runs on the background clock, because
      // browsers slow a page's own timers down while you are in another tab sending the invite.
      pump(now) {
        if (now >= dialAt) dial();
        if (now >= beatAt && ws.readyState === 1) { beatAt = now + 5000; ws.send('{"type":"HEARTBEAT"}'); }
      },
      send(m, to = host) {
        if (ws.readyState !== 1) return;
        const payload = { sdp: { type: m.kind, sdp: m.sdp }, type: 'data', connectionId: m.key };
        if (m.kind === 'offer') Object.assign(payload, { label: m.key, reliable: false, serialization: 'json' });
        ws.send(JSON.stringify({ type: m.kind.toUpperCase(), dst: to, payload }));
      },
      close() { done = true; ws.close(); },
    };
  }

  // What a connection description says about that side's network. Two address servers are asked:
  // a strict network shows each of them a different door, so nobody else can knock.
  const outside = sdp => (sdp.match(/a=candidate:.*typ srflx.*/g) || []).map(l => l.split(' ')).filter(p => !p[4].includes(':')); // internet addresses
  const homes = sdp => outside(sdp).map(p => p[4]);
  function network(sdp) {
    const doors = new Set(outside(sdp).map(p => p[4] + ' ' + p[5]));
    return doors.size === 0 ? 'blocked (no internet address found)' : doors.size > 1 ? 'strict' : 'looks fine';
  }

  // side: 0 waits for a guest, 1 looks for the host.
  // on: { open(), close(), setup(message), play(message), desk(message) }
  function open(side, on, room = '') {
    let problem = '', reachable = !room, tries = 0, guest = '', mineIs = '', theirsIs = '', knockedAt = 0, relayed = false, myHomes = [], theirHomes = [];
    const cantConnect = () => myHomes.some(h => theirHomes.includes(h)) ? 'You are both on the same network, but your computers can\'t reach each other.\nMac: System Settings > Privacy & Security > Local Network, turn on your browser, then restart it.\nDo this on both computers. Guest wifi can also block it. Still trying...' : `Found each other, but the two networks can't connect directly.\nYour network: ${mineIs}. Their network: ${theirsIs}.\nStill trying...`;
    const way = room ? meeting(side, room, hear, t => { problem = t; }) : desk(side, hear);
    let pc = null, fast = null, sure = null, key = '', up = false, outbox = [], fake = CONFIG.net.fake[0], since = 0, closed = false;

    function drop() {
      const was = up; up = false; outbox = [];
      if (pc) { pc.onconnectionstatechange = null; pc.close(); } pc = fast = sure = null; key = '';
      if (was) on.close();
    }
    function build() {
      const mine = pc = new RTCPeerConnection({ iceServers: room ? [{ urls: CONFIG.net.stun }, ...(CONFIG.net.relay.urls.length ? [CONFIG.net.relay] : [])] : [] });
      pc.onconnectionstatechange = () => { if (mine === pc && ['failed', 'closed'].includes(mine.connectionState)) drop(); };
      // fast: button messages, never resent, any order. sure: match settings, always arrive.
      fast = pc.createDataChannel('fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
      sure = pc.createDataChannel('sure', { negotiated: true, id: 2 });
      const opened = () => {
        if (mine === pc) mine.getStats().then(all => { // is the match going through the relay?
          const list = [...all.values()], pair = list.find(x => x.type === 'candidate-pair' && x.state === 'succeeded' && x.nominated);
          relayed = !!pair && list.some(x => (x.id === pair.localCandidateId || x.id === pair.remoteCandidateId) && x.candidateType === 'relay');
        });
        if (mine === pc && !up && fast.readyState === 'open' && sure.readyState === 'open') { up = true; problem = ''; tries = 0; knockedAt = 0; on.open(); } };
      fast.onopen = sure.onopen = opened;
      fast.onclose = sure.onclose = () => { if (mine === pc) drop(); };
      fast.onmessage = e => { if (mine === pc) on.play(JSON.parse(e.data)); };
      sure.onmessage = e => { if (mine === pc) on.setup(JSON.parse(e.data)); };
      return mine;
    }
    const gathered = p => new Promise(done => { // whole address list in one message, at most 3 seconds
      if (p.iceGatheringState === 'complete') return done();
      p.addEventListener('icegatheringstatechange', () => { if (p.iceGatheringState === 'complete') done(); }); setTimeout(done, 3000);
    });
    async function describe(p, kind, to) {
      await p.setLocalDescription(); await gathered(p);
      // Browsers hide this computer's address behind a random .local name, which needs network access to
      // look up. Also offer its internal address, so two windows on one computer always connect.
      const sdp = p.localDescription.sdp.replace(/a=candidate:.*\.local .*\r\n/g, line => line.replace(/[0-9a-f-]+\.local/, '127.0.0.1') + (room ? line : ''));
      mineIs = network(sdp); myHomes = homes(sdp);
      if (p === pc) way.send({ kind, key, sdp }, to);
    }
    async function hear(m, src) {
      if (m.sdp && m.key === key || m.kind === 'offer') { theirsIs = network(m.sdp); theirHomes = homes(m.sdp); }
      if (m.kind === 'ready') { reachable = true; return; }
      if (m.kind === 'nobody') { if (!up) drop(); return; }
      if (m.kind === 'desk') return on.desk(m.body);
      if (m.kind === 'bye') return drop();
      try {
        if (side === 0 && m.kind === 'offer' && m.key !== key) {
          if (room && up && src !== guest) return; // room is full; the same guest may come back after a reload
          drop(); key = m.key; guest = src; knockedAt = knockedAt || performance.now();
          const p = build(); await p.setRemoteDescription({ type: 'offer', sdp: m.sdp }); await describe(p, 'answer', src);
        } else if (side === 1 && m.kind === 'answer' && m.key === key && pc) await pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
      } catch (err) { console.warn('connection attempt failed', err); drop(); }
    }
    async function knock() { // the guest makes the offer
      theirsIs = ''; key = 'dc_' + word(12).toLowerCase();
      try { await describe(build(), 'offer'); } catch (err) { console.warn('connection attempt failed', err); drop(); }
    }
    // Called often: sends delayed messages when due, and keeps looking for the host.
    function pump(now) {
      if (closed) return;
      if (way.pump) way.pump(now);
      if (outbox.length) { const due = outbox.filter(m => m.at <= now); if (due.length) { outbox = outbox.filter(m => m.at > now); due.forEach(m => post(m.data)); } }
      if (room && side === 0 && !up && knockedAt && now - knockedAt > 20000) problem = cantConnect();
      if (side === 1 && !up && reachable && now - since > (pc ? (room ? 15000 : 4000) : room ? 3000 : 700)) {
        if (pc) {
          drop();
          if (room && ++tries >= 2) problem = theirsIs ? cantConnect() : 'Found the room, but got no answer. It may already have two players.\nStill trying...';
        }
        since = now; knock();
      }
    }
    const post = data => { if (up && fast.readyState === 'open') fast.send(data); };
    function play(message, now) { // through the fake internet
      if (!up || Math.random() < fake.loss) return;
      const data = JSON.stringify(message);
      if (fake.ping) outbox.push({ at: now + fake.ping / 2 + (Math.random() - 0.5) * fake.jitter, data }); else post(data);
    }
    const setup = message => { if (up && sure.readyState === 'open') sure.send(JSON.stringify(message)); };
    function close() { if (closed) return; closed = true; if (!room) way.send({ kind: 'bye' }); up = false; if (pc) pc.close(); pc = null; way.close(); }
    addEventListener('pagehide', close);
    return { pump, play, setup, close, desk: body => { if (!closed && !room) way.send({ kind: 'desk', body }); }, setFake: f => { fake = f; }, get up() { return up; }, get problem() { return problem; }, get relayed() { return relayed; } };
  }
  globalThis.Net = { open, newCode: () => word(CONFIG.net.codeLength) };
})();
