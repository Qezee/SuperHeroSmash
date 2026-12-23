// One fighter for one frame: movement, then whatever attack, block, dodge or stun is under way.
(function () {
  const FG = CONFIG.fight, BL = CONFIG.block, D = CONFIG.dodge;
  const C = CONFIG, M = C.move, J = C.jump, WL = C.wall, S = C.tile, B = C.body;
  const I = globalThis.INPUT = { LEFT: 1, RIGHT: 2, UP: 4, DOWN: 8, JUMP: 16, LIGHT: 32, HEAVY: 64,
    SPECIAL: 128, BLOCK: 256, DODGE: 512, SPRINT: 1024 };

  const K = f => FIGHTERS[f.type]; // this fighter's own speeds and attacks

  const create = (spawn, type = 'standard') => ({ type, lives: 0, lastHitBy: -1, lost: '', x: spawn.x, y: spawn.y, vx: 0, vy: 0, face: spawn.face, state: 'idle',
    grounded: true, crouch: false, clingDir: 0, doubleReady: true, rising: false,
    coyote: 0, buffer: 0, downTap: 0, dropping: false, lock: 0, land: 0, stepOffset: 0, prevInput: 0,
    act: '', t: 0, move: '', hitMask: 0, connected: false, hitAt: 0, airActive: 0, struck: false, attackBuffer: 0, attackKind: 0, dodgeBuffer: 0, airDodge: true,
    health: FG.health, guard: BL.guard, guardWait: 0, blockCool: 0, perfectReady: false,
    stun: 0, hitstop: 0, combo: 0, safe: 0, outs: 0, kos: 0 });
  function respawn(f, spawn) {
    Object.assign(f, create(spawn, f.type), { outs: f.outs, kos: f.kos, lives: f.lives, prevInput: f.prevInput, safe: FG.spawnSafe });
  }

  const toward = (v, target, by) => (v < target ? Math.min(v + by, target) : Math.max(v - by, target));

  function step(m, f, input) {
    if (f.act === 'gone') { f.prevInput = input; return; }
    const held = b => (input & b) !== 0;
    const pressed = b => (input & b) !== 0 && (f.prevInput & b) === 0;
    let dir = (held(I.RIGHT) ? 1 : 0) - (held(I.LEFT) ? 1 : 0);
    const up = held(I.UP) && !held(I.DOWN), down = held(I.DOWN) && !held(I.UP);
    f.buffer = pressed(I.JUMP) ? J.buffer : Math.max(0, f.buffer - (f.hitstop ? 0 : 1));
    f.dodgeBuffer = pressed(I.DODGE) ? FG.buffer : Math.max(0, f.dodgeBuffer - (f.hitstop ? 0 : 1));
    if (pressed(I.LIGHT) || pressed(I.HEAVY)) { f.attackBuffer = FG.buffer; f.attackKind = pressed(I.HEAVY) ? 2 : 1; }
    else if (!f.hitstop) f.attackBuffer = Math.max(0, f.attackBuffer - 1);
    if (f.hitstop > 0) { f.hitstop--; f.prevInput = input; return; } // both fighters freeze briefly on a hit
    if (f.safe > 0) f.safe--;
    if (f.blockCool > 0) f.blockCool--;
    if (f.guardWait > 0) f.guardWait--;
    else if (f.act !== 'block') f.guard = Math.min(BL.guard, f.guard + BL.guardRegen);
    if (f.lock > 0) { f.lock--; dir = 0; }
    if (f.coyote > 0) f.coyote--;
    if (f.land > 0) f.land--;
    f.stepOffset = toward(f.stepOffset, 0, 3);
    const crouchTwice = pressed(I.DOWN) && f.downTap > 0;
    f.downTap = crouchTwice ? 0 : pressed(I.DOWN) ? J.dropTap : Math.max(0, f.downTap - 1);
    if (!held(I.DOWN) || f.grounded) f.dropping = false; // keep holding crouch to pass the steps below too

    // The floor may have been broken away
    if (f.grounded && !World.support(m, f.x, f.y)) { f.grounded = false; f.coyote = J.coyote; }

    const want = { dir, up, down, block: held(I.BLOCK), sprint: held(I.SPRINT) };
    if (!f.act && !f.clingDir) begin(m, f, want);
    if (f.act) {
      f.crouch = f.crouch && !World.free(m, f.x, f.y, B.h);
      perform(m, f, want, f.crouch ? B.crouchH : B.h);
      finish(m, f, want, input);
      return;
    }

    // Crouch, and stay low while there is no headroom
    f.crouch = f.grounded ? down || (f.crouch && !World.free(m, f.x, f.y, B.h)) : f.crouch && !World.free(m, f.x, f.y, B.h);
    let h = f.crouch ? B.crouchH : B.h;

    if (f.clingDir) { wall(m, f, dir, up, down, h); }
    else {
      if (crouchTwice) drop(m, f);
      jump(m, f, down, h);
      h = f.crouch ? B.crouchH : B.h;
      walk(m, f, dir, up, held(I.SPRINT), h);
      if (!f.grounded) fall(m, f, held(I.JUMP), h, down);
      const canGrab = dir !== 0 && !f.crouch && World.wallBeside(m, f.x, f.y, h, dir); // no reach here, or ledges overhead would catch you in windows
      if (canGrab && (up || (!f.grounded && f.vy >= 0))) grab(f, dir);
    }

    finish(m, f, want, input);
  }

  function finish(m, f, want, input) {
    f.prevInput = input;
    if (f.grounded) f.airDodge = true;
    if (f.clingDir) f.airDodge = true;
    const edge = C.outMargin;
    if (f.x < -edge || f.x > m.w * S + edge || f.y > m.h * S + edge || f.y < -edge) f.lost = f.act === 'out' ? 'knockout' : 'ring-out'; // the match takes it from here
    f.state = f.act ? actName(f) : name(f, want.dir, want.up, want.down, want.sprint);
  }

  const set = (f, act, stun) => { f.act = act; f.t = 0; f.stun = stun || 0; };

  // Start an attack, dodge or block if one is asked for
  function begin(m, f, want) {
    if (f.attackBuffer) return attack(f, want);
    if (f.dodgeBuffer && (f.grounded || f.airDodge)) return dodge(f, want);
    if (want.block && f.grounded && World.free(m, f.x, f.y, B.h)) {
      f.perfectReady = f.blockCool === 0; f.blockCool = BL.perfectCooldown; f.crouch = false;
      set(f, 'block');
    }
  }
  function attack(f, want) {
    const kind = f.attackKind === 2 ? 'heavy' : 'light';
    const dashing = f.grounded && !f.act && want.sprint && Math.abs(f.vx) > K(f).run + 0.2;
    if (want.dir) f.face = want.dir;
    f.move = dashing ? 'dash' : kind + (want.up ? 'Up' : want.down ? 'Down' : want.dir ? 'Side' : 'Neutral');
    f.attackBuffer = 0; f.hitMask = 0; f.connected = false; f.rising = false;
    f.airActive = f.grounded ? 0 : FG.airActive; f.struck = false;
    set(f, 'attack');
  }
  function dodge(f, want) {
    f.dodgeBuffer = 0; f.vx = want.dir * D.speed; f.rising = false;
    if (!f.grounded) { f.airDodge = false; f.vy = 0; }
    set(f, 'dodge');
  }

  function perform(m, f, want, h) {
    f.t++;
    if (f.act === 'attack') {
      const mv = K(f).moves[f.move], active = mv.active + f.airActive, total = mv.windup + active + mv.recover;
      if (f.t === mv.windup && mv.lunge && f.grounded) f.vx = f.face * mv.lunge;
      if (!f.grounded && want.dir) f.vx = toward(f.vx, want.dir * K(f).run, M.airAccel); // steer during air attacks
      const plunge = mv.plunge && f.airActive > 0 && !f.struck && f.t > mv.windup;
      if (plunge && !f.grounded && !f.connected) { f.t = mv.windup + 1; f.vy = J.fastFall - J.gravity; } // dives, and can hit, until it lands
      body(m, f, h, f.t < mv.windup || f.t > mv.windup + active ? 0.35 : 0.12);
      if (plunge && f.grounded) {
        f.struck = true; f.t = mv.windup + active;
        if (breakFloor(m, f, C.smash.plungeSpare, 0, 4)) { f.grounded = false; f.vy = 1; }
      }
      if (f.t >= total || (f.connected && f.t >= f.hitAt + mv.afterHit)) f.act = '';
    } else if (f.act === 'dodge') {
      const moving = f.t <= D.moveFrames;
      if (moving && !f.grounded) f.vy = -J.gravity; // hangs in the air while moving
      body(m, f, h, moving ? 0 : 0.6);
      if (f.t >= D.frames) f.act = '';
    } else if (f.act === 'block') {
      body(m, f, h, 0.4);
      if (f.stun > 0) f.stun--;
      else if (!f.grounded) f.act = '';
      else if (f.attackBuffer) { f.act = ''; attack(f, want); }
      else if (f.dodgeBuffer) dodge(f, want);
      else if (f.buffer || !want.block) f.act = '';
    } else if (f.act === 'hit' || f.act === 'stagger' || f.act === 'guard broken') {
      body(m, f, h, 0.15, FG);
      if (--f.stun <= 0) { f.act = ''; f.combo = 0; }
    } else if (f.act === 'flying') {
      if (fly(m, f, h)) { set(f, 'down'); f.vx *= 0.5; }
      else if (f.act === 'out') return; // a wall finished them
      else if (f.stun > 0) f.stun--;
      else if (f.buffer || f.attackBuffer || (f.dodgeBuffer && f.airDodge)) { // recover in the air
        f.combo = 0; f.act = ''; f.vx *= 0.5;
        if (!f.buffer) begin(m, f, want);
      }
    } else if (f.act === 'down') {
      body(m, f, h, 0.3);
      if (f.t >= FG.downFrames && f.grounded) set(f, 'getting up');
    } else if (f.act === 'getting up') {
      body(m, f, h, 0.5);
      if (f.t >= FG.getUpFrames) { f.act = ''; f.combo = 0; }
    } else if (f.act === 'out') {
      if (f.grounded) body(m, f, h, 0.3); else fly(m, f, h);
      if (f.t >= FG.outFrames) f.lost = 'knockout';
    }
  }

  // Sliding and falling without steering
  function body(m, f, h, friction, air = J) {
    if (f.grounded) f.vx = toward(f.vx, 0, friction);
    if (f.vx && World.moveX(m, f, f.vx, h)) f.vx = 0;
    if (f.grounded && !World.support(m, f.x, f.y)) f.grounded = false;
    if (f.grounded) return;
    f.vy = Math.min(f.vy + air.gravity, air.maxFall);
    const hit = World.moveY(m, f, f.vy, h);
    if (hit === 'land') { f.grounded = true; f.doubleReady = true; }
    if (hit) f.vy = 0;
  }
  // Thrown through the air: fast bodies break through the city, slow ones bounce. Returns true on landing.
  function fly(m, f, h) {
    const SM = C.smash, HW = B.halfW, falling = f.vy >= 0;
    f.vx = toward(f.vx, 0, FG.launchDecay);
    if (f.vy < 0) f.vy = Math.min(0, f.vy + FG.launchDecay);
    f.vy = f.vy > FG.maxFall ? Math.max(FG.maxFall, f.vy - FG.launchDecay) : Math.min(f.vy + FG.gravity, FG.maxFall);
    if (f.vx && World.moveX(m, f, f.vx, h)) {
      const d = f.vx > 0 ? 1 : -1, c = d > 0 ? Math.floor((f.x + HW) / S) : Math.ceil((f.x - HW) / S) - 1;
      const r0 = Math.floor((f.y - h) / S), r1 = Math.ceil(f.y / S) - 1;
      if (Math.abs(f.vx) >= World.toughness(m, c, r0, c, r1)) {
        World.smash(m, c, Math.floor((f.y - h - SM.spare) / S), c, r1, f.vx, f.vy);
        f.vx = d * through(f, Math.abs(f.vx));
      } else f.vx *= -FG.bounce;
    }
    const hit = World.moveY(m, f, f.vy, h, f.vy > FG.maxFall); // spiked bodies tear past thin platforms
    if (!hit) return false;
    const c0 = Math.floor((f.x - HW) / S), c1 = Math.ceil((f.x + HW) / S) - 1, wide0 = Math.floor((f.x - HW - SM.spare) / S), wide1 = Math.ceil((f.x + HW + SM.spare) / S) - 1;
    if (hit === 'bump') {
      const r = Math.floor((f.y - h) / S) - 1;
      if (-f.vy >= World.toughness(m, c0, r, c1, r)) { World.smash(m, wide0, r, wide1, r, f.vx, f.vy); f.vy = -through(f, -f.vy); }
      else f.vy *= -FG.bounce;
      return false;
    }
    if (falling && f.vy > FG.maxFall && World.support(m, f.x, f.y) === 'solid') { // spiked into the ground
      const r = f.y / S;
      if (f.vy >= World.toughness(m, c0, r, c1, r)) {
        breakFloor(m, f, SM.spare, f.vx, f.vy); f.vy = through(f, f.vy);
        return false;
      }
    }
    f.grounded = true; f.doubleReady = true; f.vy = 0;
    return true;
  }
  // Opens the floor underfoot, right through the street's two layers. Returns how many chunks broke.
  function breakFloor(m, f, spare, dx, dy) {
    const r = f.y / S, c0 = Math.floor((f.x - B.halfW - spare) / S), c1 = Math.ceil((f.x + B.halfW + spare) / S) - 1;
    let street = false;
    for (let c = c0; c <= c1; c++) street = street || World.kind(m, c, r) === TILE.STREET;
    return World.smash(m, c0, r, c1, r + (street ? 1 : 0), dx, dy);
  }
  // Breaking through hurts and slows you; returns the speed left
  function through(f, speed) {
    const SM = C.smash;
    f.hitstop = SM.stop;
    if (f.act !== 'out') {
      f.health = Math.max(0, f.health - SM.damage);
      if (f.health === 0) set(f, 'out');
    }
    return Math.max(0, speed * SM.keep - SM.cost);
  }

  const untouchable = f => f.safe > 0 || f.act === 'out' || f.act === 'gone' || f.act === 'getting up' || f.combo >= FG.comboMax
    || (f.act === 'dodge' && f.t >= D.safeFrom && f.t <= D.safeTo);
  const LABEL = { flying: 'knocked flying', down: 'on the ground', out: 'knocked out' };
  const MOVE_LABEL = { dash: 'dash attack' };
  const actName = f => f.act === 'attack' ? MOVE_LABEL[f.move] || f.move.replace(/^(light|heavy)(.*)$/, (_, k, d) => d.toLowerCase() + ' ' + k)
    : LABEL[f.act] || f.act;

  // Fall through a yellow platform or stair. Returns true if there was one to fall through.
  function drop(m, f) {
    if (!f.grounded || World.support(m, f.x, f.y) !== 'thin') return false;
    f.y += 1; f.vy = 1; f.grounded = false; f.coyote = 0; f.buffer = 0; f.dropping = true;
    f.crouch = f.crouch && !World.free(m, f.x, f.y, B.h); // stay low under a low ceiling
    return true;
  }

  function jump(m, f, down, h) {
    if (!f.buffer) return;
    if (down && drop(m, f)) return;
    if (f.crouch && !World.free(m, f.x, f.y, B.h)) return;
    if (f.grounded || f.coyote > 0) f.vy = -J.speed;
    else if (f.doubleReady) { f.vy = -J.doubleSpeed; f.doubleReady = false; }
    else return;
    f.grounded = false; f.coyote = 0; f.buffer = 0; f.rising = true;
  }

  function walk(m, f, dir, up, sprint, h) {
    const top = f.crouch ? M.crouchWalk : sprint ? K(f).sprint : K(f).run;
    if (dir) {
      f.vx = toward(f.vx, dir * top, f.grounded ? M.groundAccel : M.airAccel);
      f.face = dir;
    } else if (!f.lock) f.vx = toward(f.vx, 0, f.grounded ? M.groundFriction : M.airFriction);
    if (!f.vx) return;
    if (f.grounded && up && dir) climbStep(m, f, dir, h);
    if (World.moveX(m, f, f.vx, h)) f.vx = 0;
    if (f.grounded && !World.support(m, f.x, f.y)) {
      if (World.support(m, f.x, f.y + S) === 'thin' && World.free(m, f.x, f.y + S, h)) { f.y += S; f.stepOffset = -S; } // walk down stairs
      else { f.grounded = false; f.coyote = J.coyote; }
    }
  }

  // Holding Up while walking takes the next stair
  function climbStep(m, f, dir, h) {
    const nx = f.x + f.vx, row = f.y / S - 1;
    const c = Math.floor((nx + dir * (B.halfW - 0.01)) / S);
    const k = World.kind(m, c, row);
    const onStair = World.support(m, f.x, f.y) === 'thin';
    if (k !== TILE.STAIR && !(onStair && k !== TILE.EMPTY)) return;
    if (World.free(m, nx, f.y - S, h) && World.support(m, nx, f.y - S)) { f.y -= S; f.stepOffset = S; }
  }

  function fall(m, f, jumpHeld, h, down) {
    if (f.rising && (!jumpHeld || f.vy >= 0)) { if (f.vy < 0) f.vy *= J.releaseCut; f.rising = false; }
    f.vy = down && f.vy >= 0 ? J.fastFall : Math.min(f.vy + J.gravity, J.maxFall);
    const hit = World.moveY(m, f, f.vy, h, f.dropping);
    if (hit === 'land') { f.grounded = true; f.doubleReady = true; f.land = J.landFrames; f.rising = false; }
    if (hit) f.vy = 0;
  }

  function grab(f, dir) {
    f.clingDir = dir; f.face = dir; f.vx = 0; f.vy = 0;
    f.grounded = false; f.doubleReady = true; f.rising = false; f.coyote = 0;
  }

  function wall(m, f, dir, up, down, h) {
    const d = f.clingDir;
    if (f.buffer) { // wall jump
      f.vx = -d * WL.jumpX; f.vy = -WL.jumpY; f.face = -d;
      f.clingDir = 0; f.lock = WL.lock; f.buffer = 0; f.rising = true;
      return;
    }
    if (dir !== d) { f.clingDir = 0; return; }
    if (!up && !down && enterOpening(m, f, d, h)) return;
    if (up) World.moveY(m, f, -WL.climb, h);
    if (down && World.moveY(m, f, WL.slide, h) === 'land') { f.clingDir = 0; f.grounded = true; return; }
    if (!World.wallBeside(m, f.x, f.y, h + WL.lintelReach, d)) { // over the top, or past the bottom
      f.clingDir = 0; f.vy = 0; f.vx = d * M.run;
    }
  }

  // Slip into a window or onto a ledge that is nearly lined up
  function enterOpening(m, f, d, h) {
    for (let n = 0; n <= Math.max(WL.assistUp, WL.assistDown); n++) for (const y of [f.y - n, f.y + n]) {
      if (y < f.y - WL.assistUp || y > f.y + WL.assistDown) continue;
      if (World.free(m, f.x, y, h) && World.free(m, f.x + d * 4, y, h)) {
        f.stepOffset = f.y - y; // drawn as a quick glide, not a jump cut
        f.y = y; f.x += d * 4; f.vx = d * M.run; f.vy = 0; f.clingDir = 0;
        return true;
      }
    }
    return false;
  }

  function name(f, dir, up, down, sprint) {
    if (f.clingDir) return up ? 'wall climb' : down ? 'wall slide' : 'wall cling';
    if (!f.grounded) return f.vy < 0 ? (f.doubleReady ? 'jump' : 'double jump') : 'fall';
    if (f.crouch) return Math.abs(f.vx) > 0.1 ? 'crouch walk' : 'crouch';
    if (f.land && !dir) return 'land';
    if (Math.abs(f.vx) > 0.1) return sprint && dir ? 'sprint' : 'run';
    return 'idle';
  }
  globalThis.Fighter = { create, step, respawn, set, untouchable, actName };
})();
