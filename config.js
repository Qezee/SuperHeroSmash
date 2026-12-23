// Every tunable number. Distances are in game pixels, times in frames (60 per second),
// speeds in pixels per frame (3.0 = 180 pixels per second).
globalThis.CONFIG = {
  tile: 16,                 // size of one wall chunk
  // What every player sees, whatever their screen: 64 x 36 chunks. Split screen gives each player half
  // the width and the same height.
  view: { w: 1024, h: 576 },
  body: { halfW: 7, h: 30, crouchH: 15 }, // crouching fits a one-chunk gap
  move: {
    run: 3.0, sprint: 4.6, crouchWalk: 1.2,
    groundAccel: 0.5, groundFriction: 0.55,
    airAccel: 0.3, airFriction: 0.06,
  },
  // Air speeds follow Mario in Smash Ultimate (run 1.76, fall 1.5, fast fall 2.4, gravity 0.087,
  // 56-frame jump), scaled so that his run matches ours.
  jump: {
    speed: 4.05,            // about 55 px high
    doubleSpeed: 3.7,      // about 45 px more
    fastFall: 4.1,          // holding down while falling
    releaseCut: 0.5,        // letting go early keeps this share of upward speed
    gravity: 0.148, maxFall: 2.55, // lower = floatier; to keep the same height, lower the speeds above too
    coyote: 6,              // still allowed to jump this long after leaving a ledge
    buffer: 6,              // a jump pressed this early still counts on landing
    dropTap: 16,            // second crouch press within this time drops through a yellow platform
    landFrames: 5,          // visual only
  },
  wall: {
    climb: 1.8, slide: 2.2,
    jumpX: 3.6, jumpY: 3.7,
    lock: 9,                // steering ignored just after a wall jump
    assistUp: 10,           // how far a clinging fighter is lifted to fit an opening or ledge
    assistDown: 20,         // and lowered, so a full jump at a window still gets through
    lintelReach: 20,        // lets a climb continue past windows; keep above window height minus body height (48 - 30)
  },
  fight: {
    health: 500,
    buffer: 7,              // an attack or dodge pressed this early still comes out
    comboLaunch: 4,         // this hit in a row always launches, even a light
    comboMax: 7,            // after this many the victim is untouchable until they recover
    comboScale: 0.1, comboFloor: 0.4, // each hit in a combo does 10% less, down to 40%
    gravity: 0.148, maxFall: 2.55, // for fighters who were hit or launched
    launchDecay: 0.087,     // launches start fast, then lose this much speed per frame
    airHurtPad: 8,          // a tumbling fighter is this much easier to hit on every side
    airActive: 3,           // attacks made in the air stay active this much longer
    launchFull: 0.62, launchEmpty: 1.9, // launch strength at full health and at zero: short enough to chase, then huge
    lightLaunch: [4.5, -5], // sideways and upward speed when a combo's last light launches
    flyStun: 28, flyStunGrow: 14, // helpless time after a launch, longer at low health
    bounce: 0.45,           // speed kept when bouncing off a wall
    downFrames: 20, getUpFrames: 20, // untouchable while getting up
    outFrames: 90, spawnSafe: 60,
  },
  block: {
    chip: 0.15,             // share of damage that gets through
    guard: 100, guardCost: 2.6, guardRegen: 0.35, guardDelay: 45,
    stun: 9, push: 2.5,
    perfect: 7,             // blocking this close before a hit staggers the attacker
    perfectCooldown: 24,    // no perfect block if you were tapping block this recently
    staggerFrames: 48, breakFrames: 80, guardAfterBreak: 50,
  },
  dodge: { frames: 26, safeFrom: 2, safeTo: 15, moveFrames: 13, speed: 5.4 },
  // Attacks. Times in frames: windup, active, recover. afterHit: if it lands, the attacker is free to
  // move, jump or attack again this soon after the hit (a miss or a block costs the full recover). box = [from, to, low, high]: forward from the
  // body's centre, and up from the feet. A box starting above 15 misses crouching fighters.
  // breaks: strikes walls and ceilings. plunge: used in the air, dives and breaks the floor it lands on.
  moves: {
    lightNeutral: { windup: 4, active: 3, recover: 9, afterHit: 5, damage: 4, box: [2, 25, 17, 27], stun: 23, push: 1.4, stop: 4 },
    lightSide:    { windup: 5, active: 3, recover: 11, afterHit: 6, damage: 5, box: [2, 31, 17, 27], stun: 25, push: 1.9, stop: 4, lunge: 2.6 },
    lightUp:      { windup: 5, active: 4, recover: 10, afterHit: 5, damage: 5, box: [-12, 17, 24, 50], stun: 27, push: 0.4, lift: -4.4, stop: 4 },
    lightDown:    { windup: 5, active: 3, recover: 10, afterHit: 5, damage: 4, box: [2, 29, 0, 11], stun: 23, push: 1.0, stop: 4 },
    heavyNeutral: { windup: 13, active: 4, recover: 19, afterHit: 9, damage: 12, box: [2, 29, 5, 28], launch: [5.2, -5.2], stop: 8, breaks: true },
    heavySide:    { windup: 16, active: 4, recover: 21, afterHit: 11, damage: 14, box: [2, 36, 7, 26], launch: [8, -3.4], stop: 10, breaks: true, lunge: 3.2 },
    heavyUp:      { windup: 12, active: 5, recover: 21, afterHit: 8, damage: 13, box: [-15, 19, 22, 58], launch: [0.8, -8.2], stop: 9, breaks: true },
    heavyDown:    { windup: 14, active: 4, recover: 21, afterHit: 10, damage: 13, box: [-28, 28, 0, 14], launch: [4, -6.4], airLaunch: [1.6, 9], stop: 9, plunge: true, bothSides: true },
    dash:         { windup: 6, active: 8, recover: 18, afterHit: 9, damage: 9, box: [2, 27, 2, 26], launch: [4.6, -4], stop: 7, lunge: 5.4 },
  },
  match: { lives: 3, rematchWait: 60 },
  // Test fighters. Everything is a multiple of the numbers above.
  // time: length of windup, recover and afterHit (higher = slower attacks). weight: resists launches.
  fighters: {
    standard: { speed: 1, damage: 1, time: 1, weight: 1 },
    fast: { speed: 1.15, damage: 0.85, time: 0.88, weight: 0.88 },
    heavy: { speed: 0.87, damage: 1.2, time: 1.12, weight: 1.18 },
  },
  smash: {                  // a launched body meeting a wall, floor or ceiling
    toughness: { wall: 3.4, slab: 4, street: 4.4 }, // speed needed to break through; slower bounces off
    keep: 0.86, cost: 0.3,  // speed left after breaking through: share kept, then a flat loss
    damage: 3,              // to the launched fighter, per break
    stop: 3,                // tiny freeze on each break
    plungeSpare: 14,        // extra width of the hole made by a down heavy from the air
    spare: 6,               // holes are this much bigger than the body
  },
  outMargin: 60,            // how far past the sides or top of the map counts as a ring-out
  camera: { ease: 0.12, lookAhead: 36, up: 24 },
  arrow: { near: 300, far: 1100, big: 2, small: 0.6 }, // opponent arrow: full size when near, small when far
  net: {
    delay: 2,               // frames before your own buttons act online; higher = fewer corrections, less snappy
    maxAhead: 10,           // frames played on guesses before waiting for the other player
    checkEvery: 30,         // how often both sides compare their matches
    smooth: 0.8,            // how gently a corrected fighter slides into place (share of the error kept per frame)
    // Room codes. The meeting service only introduces the two computers; the match runs directly between them.
    meet: 'wss://0.peerjs.com/peerjs?key=peerjs&version=1.5.4', // free public PeerJS service
    stun: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'], // tell each computer its internet address
    // Relay: passes the match along when the two computers can't connect directly. Everyone who opens the
    // page can read these details, so use a free plan with no payment card attached. Empty urls = no relay.
    relay: { urls: ['turn:standard.relay.metered.ca:80', 'turns:standard.relay.metered.ca:443?transport=tcp'], username: '0e0e845498b2ca4548a3e81d', credential: 'yd5MFL38ItDgiA2X' },
    codeLength: 5,
    // Fake internet for testing, key 0. ping: there and back, in ms. jitter: random extra. loss: share of messages lost.
    fake: [
      { name: 'none', ping: 0, jitter: 0, loss: 0 },
      { name: 'same city', ping: 40, jitter: 5, loss: 0.005 },
      { name: 'same country', ping: 80, jitter: 10, loss: 0.01 },
      { name: 'far or poor wifi', ping: 160, jitter: 30, loss: 0.05 },
    ],
  },
  debug: { slowFactor: 0.2 },
};
