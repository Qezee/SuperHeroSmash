// Grey-box drawing and the follow camera. Never changes the match.
(function () {
  const S = CONFIG.tile, B = CONFIG.body, T = TILE;
  const COLORS = { [T.WALL]: '#a9aeb8', [T.SLAB]: '#868c98', [T.STREET]: '#6b6f78', [T.BEDROCK]: '#30333a', [T.PIPE]: '#5c7d6a' };
  const FIGHTER = ['#f0a030', '#4aa8e8'];

  const makeCamera = f => ({ x: f.x, y: f.y - CONFIG.camera.up });
  function follow(cam, f, m, view) {
    const c = CONFIG.camera, look = f.clingDir ? 0 : Math.max(-1.5, Math.min(1.5, f.vx / CONFIG.move.sprint)) * c.lookAhead;
    cam.x += (f.x + look - cam.x) * c.ease;
    cam.y += (f.y - c.up - cam.y) * c.ease;
    const mapW = m.w * S; // stay inside the map, or centre it if the window is wider
    cam.x = view.w >= mapW ? mapW / 2 : Math.max(view.w / 2, Math.min(mapW - view.w / 2, cam.x));
    cam.y = Math.min(m.h * S - view.h / 2, cam.y);
  }

  function city(g, m) {
    const street = m.streetRow * S;
    g.fillStyle = '#262a31'; g.fillRect(0, street, m.w * S, m.h * S - street); // sewer back wall
    for (const b of m.buildings) {
      const top = street - b.floors * m.storey * S;
      g.fillStyle = '#434854'; g.fillRect(b.c0 * S, top, (b.c1 - b.c0 + 1) * S, street - top);
    }
    const t = g.getTransform(); // draw only the chunks on screen
    const c0 = Math.max(0, Math.floor(-t.e / t.a / S)), c1 = Math.min(m.w - 1, Math.floor((g.canvas.width - t.e) / t.a / S));
    const r0 = Math.max(0, Math.floor(-t.f / t.d / S)), r1 = Math.min(m.h - 1, Math.floor((g.canvas.height - t.f) / t.d / S));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const k = m.tiles[r * m.w + c], x = c * S, y = r * S;
      if (!k) continue;
      if (k === T.THIN) { g.fillStyle = '#c9b458'; g.fillRect(x, y, S, 4); continue; }
      if (k === T.STAIR) { g.fillStyle = '#7f8794'; g.fillRect(x, y, S, 4); g.fillStyle = '#596070'; g.fillRect(x + 6, y + 4, 4, 12); continue; }
      g.fillStyle = COLORS[k]; g.fillRect(x, y, S, S);
      if (k !== T.BEDROCK) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, y + S - 1, S, 1); g.fillRect(x + S - 1, y, 1, S); }
    }
    g.fillStyle = '#d7dbe2'; g.font = '8px monospace'; g.textAlign = 'center';
    for (const b of m.buildings) g.fillText(b.name, (b.c0 + b.c1 + 1) / 2 * S, street - b.floors * m.storey * S - 6);
    for (const c of m.manholes) g.fillText('manhole', (c + 1) * S, street + 28);
  }

  function fighter(g, f, x, y, i, debug, crowded) {
    if (f.act === 'gone') return;
    const h = f.crouch ? B.crouchH : B.h, cx = Math.round(x), feet = Math.round(y), w = B.halfW * 2;
    const lying = f.act === 'down' || (f.act === 'out' && f.grounded);
    const jitter = f.hitstop && f.act !== 'attack' ? (f.hitstop % 2 ? 1 : -1) : 0;
    const bw = lying ? h : w, bh = lying ? 12 : h, left = cx - bw / 2 + jitter, top = feet - bh;
    const ghost = f.act !== 'down' && f.act !== 'out' && Fighter.untouchable(f);
    g.globalAlpha = ghost ? 0.45 : f.act === 'out' ? 0.6 : 1;
    g.fillStyle = f.hitstop && f.act !== 'attack' && f.act !== 'block' ? '#ffffff' : FIGHTER[i]; g.fillRect(left, top, bw, bh);
    g.globalAlpha = 1;
    g.fillStyle = '#1b1d22'; g.fillRect(f.face > 0 ? left + bw - 5 : left + 2, top + Math.min(5, bh - 6), 3, 3); // eye shows facing
    if (f.clingDir) g.fillRect(f.clingDir > 0 ? left + w - 2 : left, top + 10, 2, 8);
    if (f.act === 'attack') { // faint while winding up, solid while it can hit
      const mv = FIGHTERS[f.type].moves[f.move], end = mv.windup + mv.active + f.airActive, live = f.t > mv.windup && f.t <= end;
      if (f.t <= end) {
        const q = Combat.boxOf({ x, y, face: f.face }, mv), grow = live ? 1 : 0.35 * f.t / mv.windup;
        const near = f.face > 0 ? q.x0 : q.x1, len = (q.x1 - q.x0) * grow;
        g.globalAlpha = live ? 0.95 : 0.5; g.fillStyle = live ? '#fff3c4' : FIGHTER[i];
        if (mv.bothSides) g.fillRect(Math.round(x - len / 2), Math.round(q.y0), Math.round(len), Math.round(q.y1 - q.y0));
        else g.fillRect(Math.round(f.face > 0 ? near : near - len), Math.round(q.y0), Math.round(len), Math.round(q.y1 - q.y0));
        g.globalAlpha = 1;
      }
    }
    if (f.act === 'block') {
      g.strokeStyle = f.t <= CONFIG.block.perfect && f.perfectReady ? '#ffffff' : f.guard > 40 ? '#7fe0c0' : '#ff8a5c';
      g.lineWidth = 2; g.strokeRect(left - 4, top - 4, w + 8, h + 8);
    }
    g.fillStyle = '#fff'; g.font = '8px monospace'; g.textAlign = 'center'; g.fillText(f.state, cx, top - (crowded && i ? 17 : 7));
    if (debug) {
      const hh = Combat.hurtHeight(f), q = Combat.hitbox(f); g.lineWidth = 1;
      g.strokeStyle = '#33ff66'; const p = Combat.hurtPad(f); g.strokeRect(f.x - B.halfW - p + .5, f.y - hh - p + .5, w + 2 * p - 1, hh + 2 * p - 1);
      if (q) { g.strokeStyle = '#ff3333'; g.strokeRect(q.x0 + .5, q.y0 + .5, q.x1 - q.x0 - 1, q.y1 - q.y0 - 1); }
    }
  }

  // Short-lived sparks. Only visual, so they may differ between computers.
  const SPARK = { hit: '#ffffff', launch: '#ffd257', out: '#ff5a4a', block: '#7fe0c0', perfect: '#ffffff', break: '#ff8a5c', 'ring-out': '#ff5a4a', knockout: '#ff5a4a' };
  let sparks = [], shake = 0;
  // Falling pieces of the city. They keep flying for looks and touch nothing.
  let debris = [];
  const COLOR_OF = COLORS;
  function crumble(smashes) {
    for (const w of smashes) {
      for (const { c, r, k } of w.cells) for (let i = 0; i < 5; i++) debris.push({ x: c * S + Math.random() * S, y: r * S + Math.random() * S, size: 2 + Math.floor(Math.random() * 5),
        vx: w.dx * (0.2 + Math.random() * 0.6) + Math.random() * 2 - 1, vy: w.dy * 0.4 - Math.random() * 2.5, life: 45 + Math.random() * 45, color: COLOR_OF[k] });
      shake = Math.max(shake, Math.min(6, 2 + w.cells.length * 0.5));
    }
    for (const p of debris) { p.vy += 0.16; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.life--; }
    debris = debris.filter(p => p.life > 0).slice(-500);
  }
  function react(events, smashes) {
    crumble(smashes);
    if (events.some(e => e.kind === 'rematch')) { debris = []; sparks = []; shake = 0; }
    for (const e of events) {
      if (e.kind === 'rematch') continue;
      const n = e.kind === 'hit' || e.kind === 'block' ? 5 : 14;
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 1 + Math.random() * (n / 5); sparks.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 10 + Math.random() * 10, color: SPARK[e.kind] }); }
      if (e.kind === 'launch' || e.kind === 'out' || e.kind === 'ring-out') shake = Math.max(shake, e.power * 0.3);
    }
    for (const p of sparks) { p.x += p.vx; p.y += p.vy; p.life--; }
    sparks = sparks.filter(p => p.life > 0); shake = shake < 0.3 ? 0 : shake * 0.85;
  }

  function hud(g, s, v) {
    const bw = Math.min(150, v.w / 2 - 16);
    s.fighters.forEach((f, i) => {
      const x = i ? v.x + v.w - 8 - bw : v.x + 8, y = v.y + 8;
      g.fillStyle = 'rgba(12,14,18,.75)'; g.fillRect(x - 2, y - 2, bw + 4, 26);
      g.fillStyle = '#3a3f4a'; g.fillRect(x, y, bw, 7); g.fillRect(x, y + 9, bw, 3);
      const part = f.health / CONFIG.fight.health, hw = Math.ceil(bw * part), gw = Math.round(bw * f.guard / CONFIG.block.guard);
      g.fillStyle = part > 0.3 ? FIGHTER[i] : '#ff5a4a'; g.fillRect(i ? x + bw - hw : x, y, hw, 7);
      g.fillStyle = '#7fe0c0'; g.fillRect(i ? x + bw - gw : x, y + 9, gw, 3);
      g.fillStyle = '#fff'; g.font = '8px monospace'; g.textAlign = i ? 'right' : 'left';
      const score = s.lives ? 'lives ' + '\u25CF '.repeat(f.lives) + '\u25CB '.repeat(s.lives - f.lives) : 'KOs ' + f.kos;
      g.fillText(`P${i + 1} ${f.type}  ${Math.ceil(f.health)}  ${score}`, i ? x + bw : x, y + 21);
    });
    if (s.over) result(g, s, v);
  }
  function result(g, s, v) {
    const st = s.stats, lines = [s.winner < 0 ? 'Draw' : `Player ${s.winner + 1} wins`, '',
      `Ring-outs ${st.ringOuts}   knockouts ${st.knockouts}`, `First hit after ${(st.firstHit / 60).toFixed(1)} s`, `City chunks broken ${st.chunks}`, '', 'Jump: rematch'];
    const w = 220, h = lines.length * 13 + 22, x = Math.round(v.x + (v.w - w) / 2), y = Math.round(v.y + v.h / 3 - h / 2);
    g.fillStyle = 'rgba(12,14,18,.88)'; g.fillRect(x, y, w, h);
    g.textAlign = 'center'; lines.forEach((t, i) => { g.fillStyle = i ? '#d7dbe2' : s.winner < 0 ? '#fff' : FIGHTER[s.winner]; g.font = (i ? '9' : 'bold 14') + 'px monospace'; g.fillText(t, x + w / 2, y + 22 + i * 13); });
  }
  function arrows(g, s, v, positions) { // points at opponents who are off screen
    positions.forEach((p, i) => {
      if (i === v.player || s.fighters[i].act === 'gone') return;
      const dx = p.x - v.cam.x, dy = p.y - 15 - v.cam.y, hw = v.w / 2 - 20, hh = v.h / 2 - 20;
      if (Math.abs(dx) < v.w / 2 && Math.abs(dy) < v.h / 2) return;
      const k = Math.min(hw / Math.abs(dx || 1e-6), hh / Math.abs(dy || 1e-6));
      g.save(); g.translate(v.x + v.w / 2 + dx * k, Math.max(v.y + 46, v.y + v.h / 2 + dy * k)); g.rotate(Math.atan2(dy, dx));
      const A = CONFIG.arrow, far = Math.min(1, Math.max(0, (Math.sqrt(dx * dx + dy * dy) - A.near) / (A.far - A.near)));
      const size = A.big + (A.small - A.big) * far; g.scale(size, size);
      g.fillStyle = FIGHTER[i]; g.beginPath(); g.moveTo(9, 0); g.lineTo(-6, -7); g.lineTo(-6, 7); g.fill(); g.restore();
    });
  }

  // views: [{ player, cam, x, y, w, h }]
  function draw(g, s, positions, views, opt) {
    const cw = g.canvas.width, ch = g.canvas.height;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#1d2230'; g.fillRect(0, 0, cw, ch);
    const sx = shake * (Math.random() * 2 - 1), sy = shake * (Math.random() * 2 - 1);
    for (const v of views) {
      g.save(); g.beginPath(); g.rect(v.x, v.y, v.w, v.h); g.clip();
      if (opt.wholeMap) { const z = Math.min(v.w / (s.map.w * S), v.h / (s.map.h * S)); g.setTransform(z, 0, 0, z, v.x, v.y); }
      else g.setTransform(1, 0, 0, 1, Math.round(v.x + v.w / 2 - v.cam.x + sx), Math.round(v.y + v.h / 2 - v.cam.y + sy));
      city(g, s.map);
      const [p, q] = positions, crowded = q && Math.abs(p.x - q.x) < 80 && Math.abs(p.y - q.y) < 20; // keep labels apart
      s.fighters.forEach((f, i) => fighter(g, f, positions[i].x, positions[i].y, i, opt.boxes, crowded));
      for (const p of debris) { g.globalAlpha = Math.min(1, p.life / 20); g.fillStyle = p.color; g.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size); }
      g.globalAlpha = 1;
      for (const p of sparks) { g.fillStyle = p.color; g.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 3, 3); }
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (!opt.wholeMap) arrows(g, s, v, positions);
      hud(g, s, v);
      g.restore();
    }
    if (views.length > 1) { g.fillStyle = '#0c0e12'; g.fillRect(views[1].x - 1, 0, 2, ch); }
  }
  globalThis.Render = { makeCamera, follow, react, draw };
})();
