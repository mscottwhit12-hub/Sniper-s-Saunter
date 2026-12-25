/* Sniper motion engine. Units cm; model frame x = nose, y = up, z = the cat's right.
   One set of pose numbers -> spine, scapulae, IK legs, tail physics -> skin with delta mush. Needs THREE. */
(function (root, make) { if (typeof module === 'object') module.exports = make(require('./three.min.js')); else root.SniperCat = make(root.THREE); })(this, function (THREE) {
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, D = Math.PI / 180;
const v3 = (x, y, z) => new V3(x, y, z), clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
const ss = t => (t = clamp(t, 0, 1), t * t * (3 - 2 * t)), mj = s => s * s * s * (10 - 15 * s + 6 * s * s);
const AX = v3(1, 0, 0), AY = v3(0, 1, 0), AZ = v3(0, 0, 1);
const rotZ = a => new Q4().setFromAxisAngle(AZ, a * D), rotY = a => new Q4().setFromAxisAngle(AY, a * D), rotX = a => new Q4().setFromAxisAngle(AX, a * D);
const sin1 = x => Math.sin(2 * Math.PI * x), cos1 = x => Math.cos(2 * Math.PI * x);
const FACIAL = new Set(['ear', 'earY', 'splay', 'lid', 'jy', 'browUp', 'browDown', 'wide', 'squint', 'wrinkle', 'snarl', 'smile', 'frown', 'spread', 'tongue', 'tUp', 'tSide', 'tCup']);   // the face has its own, quicker pace
const LEGS = ['LH', 'RH', 'LF', 'RF'], still = a => !!(a && a.def.still);

/* ---------- pose parameters: everything a behaviour can say ---------- */
const REST = {
  hx: 0, hy: 0, cy: 0, hz: 0, flex: 0, side: 0, twist: 0, roll: 0, yaw: 0, pit: 0, pr: 0,        // trunk: shift, hip/chest height, curvature
  nk: 0, hd: 0, hyaw: 0, hroll: 0, hb: 0, gx: 0, gy: 0,                                   // neck, head (degrees, + = up / right), gaze
  tb: -28, tc: 62, ty: 0, ts: 0, stiff: 1,                                                // tail: base pitch, curl, sideways
  pp: 0, haunch: 0, shL: 0, shR: 0, tw: 0, cu: 0, tl: 0, tk: 0, ear: 0, earY: 0, lid: 0, jy: 0, scap: 0, breath: 1,
  fG: 0, fC: 0, fL: 0, fJ: 0, fK: 0, fH: 0, tr: 0,                                                             // shape fixes (model.fix) for grooming, leg washing, lying down, leap crouch, landing, loaf (fH). tr = tail round his right side
  splay: 0, browUp: 0, browDown: 0, wide: 0, squint: 0, wrinkle: 0, snarl: 0, smile: 0, frown: 0, spread: 0, tongue: 0, tUp: 0, tSide: 0, tCup: 0          // face: ears out to the side (degrees), then one number 0..1 per muscle group
};
const MUSCLES = ['browUp', 'browDown', 'wide', 'squint', 'wrinkle', 'snarl', 'smile', 'frown', 'spread', 'tongue', 'tCup'], FACE_KEYS = ['ear', 'earY', 'splay', 'lid', 'jy', 'tUp', 'tSide', ...MUSCLES];
/* the nine faces of the user's expression sheet. Anything not named is at rest. */
const FACES = {
  neutral: {},
  happy: { smile: 1, squint: .8, browUp: .8, lid: .4 },
  angry: { splay: 68, earY: 42, browDown: 1, wrinkle: .8, snarl: 1, spread: 1, jy: 22, tCup: .8, tUp: .25 },
  surprised: { wide: 1, jy: 5, frown: .75, browUp: .2 },
  blink: { lid: 1 },
  sleepy: { lid: .5, splay: 20, earY: 12, frown: .15 },
  sad: { browUp: 1, frown: 1, splay: 92, earY: 40, lid: .08 },
  mew: { jy: 19, tongue: 1, spread: .1, browDown: .15 },
  snarl: { splay: 42, earY: 40, browDown: .9, wrinkle: 1, snarl: 1, spread: 1, jy: 12 }
};
const face = (k, o) => ({ ...FACES[k], ...o });
for (const l of LEGS) Object.assign(REST, { [l + 'x']: 0, [l + 'y']: 0, [l + 'z']: 0, [l + 'f']: 0, [l + 'c']: 0, [l + 'b']: 0, [l + 'o']: 0, [l + 'p']: 0, [l + 'r']: 0, [l + 'w']: 0, [l + 't']: 0 }); // foot offset, flat metapodium, curl, body-attached, elbow/knee out, paw turned (degrees): toes up, rolled onto its side, toes out
const KEYS = Object.keys(REST);

/* ---------- what a cat's joints allow ----------
   Legs: angle between the two bones in degrees, 180 = straight, [fully bent, fully straight]. Published cat goniometry (Jaeger et al. 2007).
   wrist is measured on the palm side; standing on it may push it to 210. out = how far the upper bone may swing [toward, away from] the midline, turn = twist of the limb.
   Spine and neck: degrees one model joint may turn from the standing pose (one model joint stands for about three vertebrae in the back, two in the neck). */
const LIMITS = {
  jaw: [0, 38], shoulder: [32, 163], elbow: [22, 163], wrist: [22, 210], hip: [33, 164], knee: [24, 164], hock: [21, 167], toesF: [-65, 100], toesH: [-55, 115],
  armOut: [-18, 38], thighOut: [-12, 62], turn: 72, waist: 52, blade: [-34, 24], slide: 1.4, speed: 1100, sideSpeed: 260,
  Spine_1: { p: [-14, 20], y: 15, r: 4 }, spine: { p: [-14, 10], y: 15, r: 4, rChest: 14 },
  Neck_1: { p: [-24, 16], y: 24, r: 14 }, Neck_2: { p: [-24, 16], y: 24, r: 14 }, Neck_3: { p: [-24, 18], y: 24, r: 14 }, Head: { p: [-42, 34], y: 32, r: 28 }
};
/* Every limb joint, in every direction it can turn, in degrees from the standing pose. Checked last, on the finished bones, by rein().
   a = sideways, + is away from the midline; t = twist about the bone, + turns the front of it outward. Each is [least, most] with the joint open, then [least, most] with it fully folded:
   ligaments slacken as a joint folds, so a folded knee may twist and a straight one may not. fold = degrees of bend at which the second pair counts in full.
   Bending itself (f) keeps the ranges in LIMITS. Walking cats: hip 15 sideways and 15 twist, knee 12 twist, hock up to 25 twist and 9 sideways in all (Brown et al. 2018, PMC6078300);
   forepaw 14 inward and 18 outward (PMC7821726). The rest are estimates. */
const REIN = {
  hip: { a: [-16, 40, -26, 70], t: [-22, 30, -28, 45], fold: 60 }, knee: { a: [-6, 6, -9, 11], t: [-9, 9, -22, 16], fold: 75 }, hock: { a: [-7, 7, -18, 15], t: [-13, 13, -24, 18], fold: 55 }, toesH: { a: [-12, 12, -12, 12], t: [-10, 10, -10, 10], fold: 60 },
  shoulder: { a: [-16, 30, -20, 42], t: [-22, 26, -30, 45], fold: 45 }, elbow: { a: [-5, 5, -8, 8], t: [-6, 6, -12, 24], fold: 60 }, wrist: { a: [-10, 14, -12, 16], t: [-15, 19, -15, 19], fold: 60 }, toesF: { a: [-12, 12, -12, 12], t: [-10, 10, -10, 10], fold: 60 },
  tail: [105, 66, 50, 45, 45, 45, 45, 45, 45, 45, 45, 45]
};
/* free up to 85 % of the way to the limit, then it eases into it and never passes */
const soft = (x, a, b) => { const k = .15, f = (x, m) => { const s = m * (1 - k); return x <= s ? x : s + m * k * (1 - Math.exp(-(x - s) / (m * k))); }; return x >= 0 ? f(x, Math.max(b, .01)) : -f(-x, Math.max(-a, .01)); };
const over = (x, r) => x < r[0] ? r[0] - x : x > r[1] ? x - r[1] : 0;
/* smallest cost near a preferred value: scan, then narrow down */
const seek = (f, a, b) => { let x = a, m = Infinity; const n = 12, h = (b - a) / n; for (let i = 0; i <= n; i++) { const c = f(a + h * i); if (c < m) { m = c; x = a + h * i; } } let lo = Math.max(a, x - h), hi = Math.min(b, x + h), g = .618034, p = hi - g * (hi - lo), q = lo + g * (hi - lo), fp = f(p), fq = f(q); for (let i = 0; i < 11; i++) { if (fp < fq) { hi = q; q = p; fq = fp; p = hi - g * (hi - lo); fp = f(p); } else { lo = p; p = q; fp = fq; q = lo + g * (hi - lo); fq = f(q); } } return (lo + hi) / 2; };

/* ---------- gait table from cat studies: stride frequency 1.898 u^0.628 (Galvez-Lopez 2011), hind leads fore by ~20 % in the walk ---------- */
const GAITS = {
  stalk: { off: { LH: 0, RH: .5, LF: .22, RF: .72 }, duty: .76, dutyF: .78, lift: 2.2, liftF: 2.6 },
  walk: { off: { LH: 0, RH: .5, LF: .21, RF: .71 }, duty: .66, dutyF: .69, lift: 2.0, liftF: 2.6 },
  trot: { off: { LH: 0, RH: .5, LF: .52, RF: 1.02 }, duty: .44, dutyF: .45, lift: 4.0, liftF: 4.4 },
  gallop: { off: { LH: 0, RH: .14, LF: .63, RF: .49 }, duty: .25, dutyF: .23, lift: 8.5, liftF: 7 }
};
function gaitAt(u, stalk) {           // u in cm/s -> blended gait
  const wT = ss((u - 85) / 40), wG = ss((u - 225) / 60), a = stalk ? GAITS.stalk : GAITS.walk, mix = (p, q, t) => {
    const o = {}; for (const l of LEGS) o[l] = lerp(p.off[l], q.off[l], t);
    return { off: o, duty: lerp(p.duty, q.duty, t), dutyF: lerp(p.dutyF, q.dutyF, t), lift: lerp(p.lift, q.lift, t), liftF: lerp(p.liftF, q.liftF, t) };
  };
  const g = mix(mix(a, GAITS.trot, wT), GAITS.gallop, wG), m = Math.max(u, 4) / 100;
  g.freq = stalk ? 1.05 * Math.pow(m / .2, .6) : lerp(1.898 * Math.pow(m, .628), 2.05 + .32 * m, wG); g.wT = wT * (1 - wG); g.wG = wG; g.wW = 1 - wT; return g;
}

/* faces in the poses fitted to his pictures: jaw, lids and muscles only, the ears were fitted already */
const PHOTO_FACE = { hiss: { browDown: 1, wrinkle: .8, snarl: 1, spread: 1, jy: 22 }, sleep: { lid: 1 }, chin: { lid: .5 }, clean: { lid: .5 }, stretch: { smile: .6, squint: .7, lid: .4 }, roll: { smile: .8, squint: .6, lid: .25 }, loaf: { lid: .3 } };
class Cat {
  constructor(M) {
    this.M = M; this.names = M.bones.map(b => b[0]); this.I = {}; this.names.forEach((n, i) => this.I[n] = i); this.nb = this.names.length;
    this.h0 = M.bones.map(b => v3(...b[2])); this.t0 = M.bones.map(b => v3(...b[3])); this.par = M.bones.map(b => b[1] == null ? -1 : this.I[b[1]]);
    this.R = this.names.map(() => new Q4()); this.P = this.h0.map(v => v.clone());
    this.ground = () => 0; this.p = { ...REST }; this.vel = {}; for (const k of KEYS) this.vel[k] = 0;
    this.pos = v3(0, 0, 0); this.head = 0; this.speed = 0; this.omega = 0; this.phase = 0; this.time = 0; this.air = null; this.act = null; this.gw = 0;
    this.gh = 0; this.gc = 0; this.cx0 = -27.4;                        // body centre in model x
    this.foot = {}; const f = this.foot;
    for (const l of LEGS) {
      const s = l[0], F = l[1] === 'F', c = F ? ['Scapula_', 'Humerus_', 'Forearm_', 'Carpus_', 'PawF_'] : [null, 'Femur_', 'Tibia_', 'Metatarsus_', 'PawH_'];
      const id = c.map(n => n && this.I[n + s]), home = this.h0[id[4]].clone();
      f[l] = { l, F, s: s === 'L' ? -1 : 1, id, home, neutral: home.x + (F ? -1.8 : .9), pos: v3(home.x - this.cx0, home.y, home.z), yaw: 0, mode: 'plant', from: v3(), t: 0, fromYaw: 0, p: 0, curl: 0, slip: 0, miss: 0 };
      /* how high the sole hangs in the resting model: taken off the paw's standing height, so soles (not joints, and not the pads) meet the ground */
      { const n = M.pads ? M.pads.v0 : M.V.length; let lo = 9; for (let i = 0; i < n; i++) if (M.wi[i * 6] === id[4] && M.ww[i * 6] > .9) lo = Math.min(lo, M.V[i][1]); f[l].sole = lo; home.y -= lo; }
      f[l].pos.y = home.y;
    }
    this.mh = this.h0[this.I.PawF_L].y; this.tail = null; this.blinkT = 2; this.blink = 0; this.earN = [0, 0]; this.gaze = [0, 0]; this.gazeT = 1; this.gz = [0, 0];
    this.helpers = M.bones.map((b, i) => b.length > 4 ? [i, this.par[i], this.I[b[4]]] : null).filter(Boolean); this.pw = 0; this.pk = null;
    this.initSkin(); this.initLids(); this.solve(0); this.skin();
  }
  /* ---------- frames ---------- */
  fwd(h = this.head) { return v3(Math.cos(h), 0, -Math.sin(h)); }
  toWorld(p, h = this.head) { const c = Math.cos(h), s = Math.sin(h), x = p.x - this.cx0; return v3(this.pos.x + c * x + s * p.z, p.y, this.pos.z - s * x + c * p.z); }

  /* ---------- step the controller ---------- */
  update(dt, inp) {
    if (this.headAt !== undefined && dt > 0 && !this.inStep) { let d = this.head - this.headAt; d = Math.atan2(Math.sin(d), Math.cos(d)); d = Math.abs(d) < .3 ? clamp(d / Math.min(dt, .05), -3, 3) : 0; this.push = d || this.push ? lerp(this.push || 0, d, Math.min(1, dt * 12)) : 0; if (Math.abs(this.push) < 1e-4) this.push = 0; }
    dt = Math.min(dt, .05); if (dt <= 0) return; if (dt > .018) { const n = Math.ceil(dt / .017); this.inStep = 1; for (let i = 0; i < n; i++) this.update(dt / n, inp); this.inStep = 0; return; } this.time += dt; const T = this.time, p = this.p;
    if (this.act) this.act.t += dt; this.clipStep(dt);
    const still = this.act && this.act.def.still, down = !this.act && !this.air && (p.hy < -10 || p.cy < -12 || Math.abs(p.roll) > 30 || p.side > 40), wantV = still || this.air || down ? 0 : (inp.speed || 0), acc = wantV > this.speed ? 190 : 330;
    if (!this.air) this.speed += clamp(wantV - this.speed, -acc * dt, acc * dt); if (Math.abs(this.speed) < .5 && wantV === 0) this.speed = 0;
    const turnMax = lerp(1.5, 2.6, clamp(this.speed / 100, 0, 1)), wantW = still || this.air ? 0 : clamp(inp.turn || 0, -1, 1) * (this.speed > 3 ? turnMax : 0);
    this.omega += clamp(wantW - this.omega, -7 * dt, 7 * dt); this.head += this.omega * dt; this.headAt = this.head; this.spin = this.omega + (this.push || 0);
    const u = this.speed, g = this.g = gaitAt(u, inp.stalk); this.gw += (clamp(u / 14, 0, 1) - this.gw) * Math.min(1, dt * 7); const gw = this.gw;
    if (!this.air) { const f = this.fwd(); this.pos.addScaledVector(f, u * dt); }
    { const a = Math.abs(this.spin) * gw, k = ss(a / 1.2) * (1 - g.wG); g.duty -= .07 * k * g.wW; g.dutyF -= .07 * k * g.wW; g.freq = Math.max(g.freq * (1 + .22 * a), Math.min(g.duty * a / .6, inp.stalk ? 1.9 : 2.4)); } this.phase += g.freq * dt * (u > 1 ? 1 : 0);
    /* targets */
    const tg = { ...REST }; let rate = 9;
    if (u > 1 || !this.act) this.locomotion(tg, g, gw, inp);
    if (this.act) { const d = this.act.def, k = d.pose(this.act.t, this, tg); if (k) Object.assign(tg, k); rate = d.rate || 7; if (this.act && d.dur && this.act.t > d.dur) { const n = d.next; this.act = null; if (n) this.play(n); } }
    if (this.air) this.jumpStep(dt, tg); this.tgt = tg;
    if (this.mood) { const f = FACES[this.mood]; for (const k of FACE_KEYS) tg[k] = f[k] === undefined ? REST[k] : f[k]; }   // a chosen expression wins over whatever the movement does with his face
    /* springs: critically damped, so every pose change eases in and out */
    this.rise = down ? .5 : Math.max(0, (this.rise || 0) - dt); const direct = this.air ? 24 : this.rise > 0 ? lerp(22, 7, this.rise / .5) : gw > .3 ? 26 : rate; for (const k of KEYS) { const w = FACIAL.has(k) ? 11 : (this.act && !this.air) ? rate : direct; const e = Math.exp(-w * dt), d = p[k] - tg[k], q = (this.vel[k] + w * d) * dt; p[k] = tg[k] + (d + q) * e; this.vel[k] = (this.vel[k] - w * q) * e; }   // exact step: stable at any frame rate
    /* life: breathing, blinking, gaze, ears */
    this.blinkT -= dt; if (this.blinkT < 0) { this.blinkT = 1.8 + 4 * this.rnd(); this.blink = 1; } this.blink = Math.max(0, this.blink - dt * 5.5);
    this.gazeT -= dt; if (this.gazeT < 0) { this.gazeT = .7 + 2.6 * this.rnd(); const a = gw > .5 ? .35 : 1; this.gaze = [(this.rnd() - .5) * 46 * a, (this.rnd() - .45) * 16 * a]; this.earN = [this.rnd() < .35 ? 28 * (this.rnd() - .3) : 0, this.rnd() < .35 ? 28 * (this.rnd() - .3) : 0]; }
    for (let i = 0; i < 2; i++) this.gz[i] += (this.gaze[i] - this.gz[i]) * Math.min(1, dt * 7);
    this.earA = this.earA || [0, 0]; for (let i = 0; i < 2; i++) this.earA[i] += (this.earN[i] - this.earA[i]) * Math.min(1, dt * 12);
    this.feet(dt, g, gw);
    this.carry(dt, u, gw); if (this.dip) this.dip();
    /* photo pose: ease in over the behaviour, ease out before it ends or when anything else takes over */
    const a = this.act, want = this.usePhotoPose && a && !this.air && this.M.poses && this.M.poses[a.k] && !(a.def.dur && a.t > a.def.dur - .8) && !(a.k === 'sleep' && a.t < .7) ? a.k : null;
    const goal = want && (this.pw <= 0 || this.pk === want) ? 1 : 0; if (goal && this.pw <= 0) this.pk = want;
    this.pw = goal ? Math.min(1, this.pw + dt / .9) : Math.max(0, this.pw - dt / (this.air || !a ? .25 : .6)); if (!this.pw) this.pk = null;
    this.solve(dt);
  }
  poseWeight() { let w = ss(this.pw); if (this.pk === 'swipe' && this.act && this.act.k === 'swipe' && this.act.t > 1.1 && this.act.t < 2.7) w *= .84 + .16 * Math.cos((this.act.t - 1.1) * 10); return w; }
  /* blend every bone's local turn and offset from what the engine solved toward the pose fitted to the photo */
  applyPose(H) {
    const P = this.M.poses[this.pk], w = this.poseWeight(), R = this.R, X = this.P, par = this.par, hi = H.clone().invert(), helper = new Set(this.helpers.map(h => h[0]));
    const ql = [], ol = [];
    for (let i = 0; i < this.nb; i++) { const p = par[i]; if (helper.has(i)) continue;
      if (p < 0) { const d = X[i].clone().sub(this.pos); d.applyQuaternion(hi); d.x += this.cx0; d.y -= this.ground(this.pos.x, this.pos.z) || 0; ol[i] = d; ql[i] = hi.clone().multiply(R[i]); }
      else { const pi = R[p].clone().invert(); ql[i] = pi.clone().multiply(R[i]); ol[i] = X[i].clone().sub(X[p]).applyQuaternion(pi); }
    }
    const t = this.act && this.act.k === 'pounce' ? this.act.t : 0, wig = t > .8 ? Math.sin(t * 15) * .06 * w : 0;
    for (let i = 0; i < this.nb; i++) { const p = par[i]; if (helper.has(i)) continue;
      const q = ql[i].slerp(new Q4(...P.q[i]), w), o = ol[i].lerp(v3(...P.o[i]), w);
      if (p < 0) { q.premultiply(rotY(wig / D)); const at = this.toWorld(o); at.y += this.ground(this.pos.x, this.pos.z) || 0; this.setBone(i, at, H.clone().multiply(q)); }
      else this.setBone(i, o.applyQuaternion(R[p]).add(X[p]), R[p].clone().multiply(q));
    }
  }
  /* helper joints turn half way between the bones on either side, so bends keep their volume */
  /* the tongue: three bones from the jaw. tongue = how far out (0 rest, 1 tip at the lip, 2.2 a full lick), tUp = tip curls up (+) or down (-), tSide = toward his right (+) or left (-). tCup (edges curl up) is a point shape in express().
     It arches off the floor of the mouth before it goes out, so it clears the lower teeth, and it cannot come out through a closed mouth. */
  tongueBones() {
    const I = this.I, a = I.Tongue_1; if (a === undefined) return; const p = this.p, room = ss((p.jy - .5) / 5), out = clamp(p.tongue, 0, 2.4) * room, far = Math.max(0, out - .9), u = clamp(p.tUp, -1, 1), up = u > 0 ? u * ss((p.jy - 6) / 13) : u * ss(far / 1.1), sd = clamp(p.tSide, -1, 1) * ss((p.jy - 3) / 11) * (.35 + .65 * ss(out / 1.6)), on = ss(out / .5);
    const breathe = room * .9 * Math.sin(this.time * 2.6), pit = [9 * on + 2.5 * Math.abs(sd) + 3 * Math.max(0, up) + breathe, -3 * on + (up > 0 ? 13 : 0) * up - 4 * far, -13 * on + 26 * up - 11 * far], yaw = [2 * sd, 10 * sd, 24 * sd], go = [.10, .42, .48];
    let q = I.Jaw; for (let k = 0; k < 3; k++) { const b = a + k, h = this.h0[b].clone(); h.x += go[k] * out; if (!k) h.y += .21 * on + .08 * Math.abs(sd); this.setBone(b, this.at(q, h), this.R[q].clone().multiply(rotY(-yaw[k])).multiply(rotZ(pit[k]))); q = b; }
  }
  help() { this.tongueBones(); for (const [i, p, c] of this.helpers) { this.setBone(i, this.P[c], this.R[p].clone().slerp(this.R[c], .5)); } }
  rnd() { this.seed = ((this.seed || 7) * 16807) % 2147483647; return this.seed / 2147483647; }

  /* ---------- locomotion layer: how the trunk rides on the four contacts ---------- */
  locomotion(o, g, gw, inp) {
    const f = this.phase, W = g.wW * gw, T = g.wT * gw, G = g.wG * gw, st = inp.stalk ? gw : 0, w = this.spin * gw, idle = 1 - gw;
    // walk: two shallow bobs per stride, pelvis rolls and swings onto the loaded leg, shoulders answer half a beat later
    o.hy = W * (-1.0 + .35 * cos1(2 * f - .06)) + T * (-1.2 - .85 * cos1(2 * f - .04)) + G * (-1.6 + 1.7 * sin1(f + .02));
    o.cy = W * (-.7 + .35 * cos1(2 * f + .40)) + T * (-.9 - .75 * cos1(2 * f)) + G * (-1.5 + 1.8 * sin1(f - .46));
    o.side = W * 7 * sin1(f - .02) + T * 3 * sin1(f) - Math.sign(w) * Math.min(Math.abs(w) * 17, Math.atan(Math.abs(w) * 14.5 / Math.max(this.speed, 1)) / D * 1.5);
    o.yaw = W * 2.2 * sin1(f + .2) + w * 3; o.roll = W * 2.0 * sin1(f + .05) - w * 2.2 * (1 + 2.2 * G); o.twist = W * -4.0 * sin1(f + .10) + T * -2 * sin1(f);
    o.hz = W * .55 * sin1(f + .08);
    // gallop: back rounds as the hind legs come under, then opens to a long flat reach
    o.flex = W * 1.2 * sin1(2 * f) + G * (13 + 46 * cos1(f + .06)); o.hx = G * 1.5 * sin1(f);
    // head stays level and looks into the turn first
    o.nk = lerp(3, -20, gw) + W * 1.2 * cos1(2 * f + .2) - T * 2 - G * 9; o.hd = lerp(0, -3, gw) + G * 2; o.hyaw = -w * 24; o.hroll = -w * 4;
    // tail: relaxed S in the walk with a slow counter-sway, streams out behind at speed
    o.tb = lerp(-30, lerp(-20, -8, T), gw) + G * 14 + W * 3 * cos1(2 * f); o.tc = lerp(58, 66, W) * (1 - .55 * T) * (1 - .85 * G); o.ty = W * 7 * sin1(f + .3) + w * 14; o.ts = W * 12 * sin1(f + .12) + w * 22 + idle * 10 * sin1(this.time * .13);
    o.ear = G * .18;
    if (idle > .05) { const t = this.time; o.hz += idle * .5 * sin1(t * .09); o.side += idle * 2.5 * sin1(t * .09 + .1); o.roll += idle * 1.2 * sin1(t * .09); o.hyaw += idle * this.gz[0] * .7; o.hd += idle * this.gz[1] * .6; }
    if (inp.peer) { const k = idle; o.nk = lerp(o.nk, -46, k); o.hd = lerp(o.hd, -34, k); o.cy -= 5 * k; o.hx += 3 * k; o.hyaw *= .5; o.tb = lerp(o.tb, -14, k); }
    if (st) { o.hy += st * -7.6; o.cy += st * -9.8; o.nk = lerp(o.nk, -36, st); o.hd = lerp(o.hd, 2, st); o.tb = lerp(o.tb, -34, st); o.tc = lerp(o.tc, 34, st); o.ts += st * 10 * sin1(this.time * .9); o.ear = .12 * st; o.browDown = .5 * st; o.wide = .5 * st; o.scap = st * 1.2; o.flex += -4 * st; for (const l of LEGS) o[l + 'o'] = .4 * st; }
  }

  lift0(F) { const dx = F.pos.x - this.pos.x, dz = F.pos.z - this.pos.z, c = Math.cos(this.head), n = Math.sin(this.head); F.rx = c * dx - n * dz; F.rz = n * dx + c * dz; }

  /* How high hips and chest ride over the ground. Slow or standing they follow the paws. On the move they follow the ground itself, averaged along his line and read
     just far enough ahead to cancel the smoothing: following the paws alone left the body up to 10 cm behind on a slope at a run, and the paws hung in the air. */
  carry(dt, u, gw) {
    const f = this.foot, side = (a, b, k) => k * Math.max(a.gy, b.gy) + (1 - k) * Math.min(a.gy, b.gy), own = this.under !== undefined && this.under !== .5, m = this.air || own ? 0 : ss((u - 25) / 45) * gw, rate = this.air ? 0 : (this.quick || 10) * (1 + m), kk = Math.min(1, dt * rate);
    const under = x0 => { const d = this.fwd(), at = x0 + u * dt * (1 / Math.max(kk, .02) - 1); let g = 0; for (const [q, w] of [[-12, .15], [-6, .22], [0, .26], [6, .22], [12, .15]]) g += w * this.level(this.pos.x + d.x * (at + q), this.pos.z + d.z * (at + q)); return g; };
    for (const [k, a, b, h] of [['gh', f.LH, f.RH, this.underH], ['gc', f.LF, f.RF, this.under]]) { let to = side(a, b, h || .5); if (m) to = lerp(to, under(a.neutral - this.cx0), m); this[k] += (to - this[k]) * kk; }
  }
  /* ---------- feet: planted paws are world-locked, swing paws aim at where the body will be ---------- */
  target(l) {
    const F = this.foot[l], p = still(this.act) && this.tgt && F.mode !== 'free' ? this.tgt : this.p, q = v3(F.home.x + p[l + 'x'], 0, F.home.z + p[l + 'z']); return this.toWorld(q);
  }
  /* ground under a paw; a wall or a drop taller than a step counts as the level he is standing on */
  level(x, z) { const g = this.ground(x, z), b = this.ground(this.pos.x, this.pos.z); return Math.abs(g - b) > 9 ? b : g; }
  feet(dt, g, gw) {
    const u = this.speed, moving = u > 1 && !this.air, T = 1 / g.freq; let busy = 0; for (const l of LEGS) if (this.foot[l].mode === 'step') busy++;
    for (const l of LEGS) {
      const F = this.foot[l], p = this.p, body = p[l + 'b'], lift = p[l + 'y'], prev = F.pos.clone(), pm = F.mode;
      if (this.air) { this.airFoot(F, dt); F.slip = 0; continue; }
      const free = body > .02 || lift > .15;
      if (moving && !free) {
        /* one rule at every speed: down from phase 0 to the duty factor, then an arc to where the body will be at the next mid-stance */
        const reach = F.F ? 26 : 21, du = Math.min(F.F ? g.dutyF : g.duty, reach / Math.max(u * T, 1)), ph = ((this.phase - g.off[l]) % 1 + 1) % 1, wrap = F.ph !== undefined && ph < F.ph - .5; F.ph = ph; F.duty = du;
        if (F.mode === 'free' || F.mode === 'step') { F.mode = 'swing'; F.from.copy(F.pos); F.fromYaw = F.yaw; F.p0 = Math.min(ph, .9); this.lift0(F); }
        else if (F.mode === 'plant' && (ph >= du && ph < .8 || F.miss > .6 && ph > du * .45)) { F.mode = 'swing'; F.from.copy(F.pos); F.fromYaw = F.yaw; F.p0 = ph; this.lift0(F); }   // lift on time, or early if the leg runs out
        if (F.mode === 'swing') {
          const land = wrap || ph < F.p0, s = land ? 1 : clamp((ph - F.p0) / (1 - F.p0), 0, 1), left = land ? 0 : (1 - ph) * T, half = du * T * .5, hh = this.head + this.spin * (left + half * .6);
          const c = this.pos.clone(), mid = this.head + this.spin * left * .5; c.addScaledVector(this.fwd(mid), u * (left + half));
          const nx = F.neutral - this.cx0 + (F.F ? 2.2 : -1.5) * g.wG + clamp(F.ox || 0, -4, 4) * .5, nz = clamp(F.oz || 0, -6, 6) * .9 + F.home.z * lerp(lerp(.80, .60, g.wT), .55, g.wG), C = Math.cos(hh), S = Math.sin(hh);
          const to = v3(c.x + C * nx + S * nz, 0, c.z - S * nx + C * nz); if (this.footing) this.footing(F, to, s, dt); to.y = this.level(to.x, to.z) + F.home.y;
          /* the arc is flown relative to the body (so a paw is never left metres behind at speed) and ends on the world-fixed landing spot */
          const tq = this.spin * half * .6, tc = Math.cos(tq), ts = Math.sin(tq), x1 = tc * nx + ts * nz + u * half, z1 = tc * nz - ts * nx, kick = g.wG * (F.F ? 6.5 * Math.sin(Math.PI * clamp((s - .35) / .65, 0, 1)) : -8 * Math.sin(Math.PI * clamp(s / .5, 0, 1))), x = lerp(F.rx, x1, mj(s)) - Math.min(u * T * (1 - du), 24) * .35 * s * (1 - s) * (1 - s) + kick, w = this.toWorld(v3(x + this.cx0, 0, lerp(F.rz, z1, ss(s)))), k = ss((s - .8) / .2);
          F.pos.set(lerp(w.x, to.x, k), lerp(F.from.y, to.y, ss(s)), lerp(w.z, to.z, k)); if (this.over) this.over(F, to, s); const up = (F.F ? g.liftF : g.lift) * Math.sin(Math.PI * Math.pow(s, .78)), over = Math.max(0, this.level(F.pos.x, F.pos.z) + F.home.y - F.pos.y); F.pos.y += Math.max(up, over + up * .5);
          F.yaw = lerp(F.fromYaw, hh + ((F.F ? this.leanF : this.leanH) || 0), ss(s)); F.curl = Math.sin(Math.PI * Math.pow(s, .62)) * (F.F ? lerp(.85, 1, g.wT) : .8);
          if (land) { F.mode = 'plant'; F.pos.y = to.y; F.curl = 0; F.miss = 0; }
        }
      } else if (free) {
        F.ph = undefined; const first = F.mode !== 'free'; F.mode = 'free';
        const to = this.target(l); to.y = this.level(to.x, to.z) + F.home.y + lift; if (first) { F.from.copy(F.pos); F.t = 0; F.fromYaw = F.yaw; }
        F.t = Math.min(1, F.t + dt / .3); F.free = to; F.pos.lerpVectors(F.from, to, ss(F.t)); F.yaw = lerp(F.fromYaw, this.head, ss(F.t)); F.curl = p[l + 'c'];
      } else {
        const to = this.target(l); to.y = this.level(to.x, to.z) + F.home.y;
        if (F.mode === 'free' || F.mode === 'swing') { F.mode = 'step'; F.from.copy(F.pos); F.t = 0; F.fromYaw = F.yaw; F.late = 0; busy++; }
        F.ph = undefined; let far = Math.hypot(to.x - F.pos.x, to.z - F.pos.z); if (still(this.act) && F.mode === 'plant' && far < .2) { F.pos.lerp(to, Math.min(1, dt * 4)); far = 0; }   // the last millimetres after he settles, so both sides end up alike
        const mate = this.foot[(l[0] === 'L' ? 'R' : 'L') + l[1]], alone = !(mate.mode === 'step' && mate.t < .7);
        if (F.mode === 'plant' && alone && (far > 1.3 && busy < 1 || far > 7 && busy < 2)) { F.mode = 'step'; F.from.copy(F.pos); F.t = 0; F.fromYaw = F.yaw; busy++; }
        if (F.mode === 'step') { F.t += dt / (this.stepTime || .24); const s = clamp(F.t, 0, 1); F.pos.lerpVectors(F.from, to, mj(s)); F.pos.y += Math.min(2.2, .5 + .25 * F.from.distanceTo(to)) * Math.sin(Math.PI * s); F.yaw = lerp(F.fromYaw, this.head, ss(s)); F.curl = .35 * Math.sin(Math.PI * s); if (s >= 1) { F.mode = 'plant'; F.curl = 0; F.pos.y = to.y; } }
      }
      F.gy = F.mode === 'plant' ? F.pos.y - F.home.y : (F.gy === undefined ? 0 : lerp(F.gy, F.aim === undefined ? this.level(F.pos.x, F.pos.z) : F.aim, Math.min(1, dt * (F.aim === undefined ? 9 : 30))));
      F.slip = F.mode === 'plant' && pm === 'plant' ? Math.hypot(F.pos.x - prev.x, F.pos.z - prev.z) : 0;
    }
    for (const l of LEGS) if (this.foot[l].gy === undefined) this.foot[l].gy = 0;
  }

  /* ---------- jump: gather, hind-leg drive, ballistic flight, fore paws first, hind paws land in behind them ----------
     The poses follow the user's leap picture (animation/leap/goal_leap.png). Short hops use the same poses, turned down. */
  // on: vo = how fast he moves on after landing (cm/s; 0 = he settles). chain = straight out of the landing before, at speed v0: the crouch he lands in is the gather for the next one.
  jump(dist, toY, on = {}) {
    const last = this.air, chain = !!(last && on.chain); if (last && !chain) return; const y0 = chain ? last.y0 + last.dy : this.ground(this.pos.x, this.pos.z), dy = toY - y0, big = clamp((dist - 80) / 100, 0, 1), G = 981, v0 = chain ? on.v0 : this.speed, run = chain || v0 > 30, cr = chain ? .14 : run ? .2 : lerp(.42, .52, big), push = lerp(.1, .085, big);
    const apex = Math.max(dy, 0) + 9 + dist * .07 + Math.max(0, dist - 100) * .22, D = lerp(7, 12, big), xc = run ? v0 * cr * .9 : v0 * cr / 3 - 2.5;
    let vy = Math.sqrt(2 * G * apex), y1 = 0, tf = 0, vx = 0, x1 = 0; for (let k = 0; k < 8; k++) { y1 = .5 * vy * push; vy = Math.sqrt(2 * G * Math.max(apex - y1, 3)); tf = (vy + Math.sqrt(Math.max(vy * vy + 2 * G * (y1 - dy), 0))) / G; const ve = run ? v0 * .8 : 0; vx = (dist - D - ve * push / 2) / (tf + push / 2); x1 = (ve + vx) / 2 * push; }
    const vo = Math.min(on.vo || 0, vx * .6); const f = this.fwd(); this.act = null; if (chain) this.jyNow = 0; this.air = { gh: chain ? 0 : this.gh - y0, gc: chain ? 0 : this.gc - y0, chain, vo, t: 0, ph: 'crouch', cr, push, dist, y0, dy, vy, vx, tf, big, D, xc, x1, y1, run, t1: cr + push, t2: cr + push + tf, end: cr + push + tf + (vo ? .27 : run ? .34 : lerp(.42, .5, big)), f: 0, from: this.pos.clone(), v0, dir: f, feet: {} };
    const a = this.air, at = (x, z, y) => v3(a.from.x + f.x * x - f.z * z, y, a.from.z + f.z * x + f.x * z);
    for (const l of LEGS) { const F = this.foot[l], home = F.home.x - this.cx0, e = a.xc + dist; F.mode = 'air';
      a.feet[l] = { lock: F.pos.clone(), gather: chain ? F.pos.clone() : at(home + (run ? xc + 7 : F.F ? lerp(-2, -9.5, big) : lerp(7, 10.5, big)), F.home.z * (run && !F.F ? 1.5 : .85), F.pos.y), land: at(e + home + (F.F ? lerp(.5, -2.5, big) : lerp(5, 11, big)) + (F.s > 0 ? 1.4 : 0), F.home.z * .85, y0 + dy + F.home.y) }; }
  }
  /* smooth curve through [time, value] keys */
  key(K, t) { const n = K.length; if (t <= K[0][0]) return K[0][1]; if (t >= K[n - 1][0]) return K[n - 1][1]; let i = 0; while (t > K[i + 1][0]) i++; const [t0, a] = K[i], [t1, b] = K[i + 1], h = t1 - t0, u = (t - t0) / h, m = j => { if (j <= 0 || j >= n - 1) return 0; const p = (K[j][1] - K[j - 1][1]) / (K[j][0] - K[j - 1][0]), q = (K[j + 1][1] - K[j][1]) / (K[j + 1][0] - K[j][0]); return p * q <= 0 ? 0 : 2 * p * q / (p + q); }; return (1 + 2 * u) * (1 - u) * (1 - u) * a + u * (1 - u) * (1 - u) * h * m(i) + u * u * (3 - 2 * u) * b + u * u * (u - 1) * h * m(i + 1); }
  /* where the trunk is at time t of the jump: [distance along the ground, height], cm */
  airAt(a, t) {
    const { cr, t1, t2 } = a, ve = a.run ? a.v0 * .8 : 0; if (t < cr) { const s = t / cr; return [a.run ? a.v0 * t * (1 - .1 * s) : a.v0 * cr / 3 * (1 - Math.pow(1 - s, 3)) - 2.5 * ss(s), 0]; }
    if (t < t1) { const u = t - cr; return [a.xc + ve * u + (a.vx - ve) * u * u / (2 * a.push), .5 * a.vy * u * u / a.push]; }
    if (t < t2) { const u = t - t1; return [a.xc + a.x1 + a.vx * u, a.y1 + a.vy * u - 490.5 * u * u]; }
    const k = 3, s = clamp((t - t2) * (a.vx - a.vo) / (k * a.D), 0, 1); return [a.xc + a.dist - a.D * Math.pow(1 - s, k) + a.vo * (t - t2), a.dy];
  }
  jumpStep(dt, o) {
    const a = this.air; a.t += dt; const t = a.t, { cr, t1, t2, end } = a, A = lerp(.7, 1, a.big);
    const [x, y] = this.airAt(a, t);
    this.pos.x = a.from.x + a.dir.x * x; this.pos.z = a.from.z + a.dir.z * x; o.jy = 0; this.jyNow = y; a.f = clamp((t - t1) / a.tf, 0, 1);
    /* one clock for the poses: 0 start, 1 deepest crouch, 2 hind paws leave, 3 fore paws touch, 4 settled. Read a little ahead because the springs trail behind. */
    const T = t + .05, c = T < cr ? (a.chain ? .8 + .2 * T / cr : T / cr) : T < t1 ? 1 + (T - cr) / a.push : T < t2 ? 2 + (T - t1) / a.tf : 3 + (T - t2) / (end - t2); a.c = c; const K = (...k) => this.key(k, c), up = K([0, 0], [.95, -1.5], [1.6, 7], [2.08, 10], [2.32, 8.5], [2.55, -1], [2.8, -10], [3, -11.5], [3.2, -9], [3.45, 0], [4, 0]) * A, tilt = clamp(a.dy * .12, -4, 4) * K([1, 0], [2, 1], [3, 0]);
    Object.assign(o, { hy: K([0, 0], [.9, -6], [1.6, -3], [2.1, 0], [2.6, 0], [3, 0], [3.2, -2.5], [3.42, -4], [4, 0]) * A - up / 2 - tilt, cy: K([0, 0], [.9, -7.5], [1.6, -2.5], [2.1, 0], [2.6, 0], [3, -1], [3.2, -6.5], [3.42, -7.6], [4, 0]) * A + up / 2 + tilt,
      pp: K([0, 0], [.9, -20], [1.5, -8], [2, 0], [2.9, 0], [3.35, -12], [4, 0]) * A, fJ: K([0, 0], [.55, 0], [.95, 1], [1.4, .7], [1.8, 0]) * a.big, fK: K([2.7, 0], [2.95, 1], [3.55, 1], [3.8, 0]) * a.big,
      flex: K([0, 0], [.9, 95], [1.6, 8], [2.15, -14], [2.35, -14], [2.6, 10], [2.85, 24], [3.1, 34], [3.4, 60], [4, 0]) * A, hx: K([0, 0], [.9, 1.5], [2, 0], [3.4, 2], [4, 0]),
      nk: K([0, 0], [.9, -52], [1.6, -14], [2.1, -8], [2.5, -26], [2.9, -20], [3.3, -46], [4, 0]) * A, hd: K([0, 0], [.9, 2], [2.1, 4], [2.5, -8], [2.9, -12], [3.3, -2], [4, 0]) * A,
      tb: K([0, -28], [.9, 72], [1.7, 84], [2.15, 70], [2.5, 46], [2.7, 48], [3, 58], [3.4, 62], [4, -28]) * A, tc: K([0, 62], [.9, 26], [2.1, 14], [2.6, 10], [3, 22], [3.4, 30], [4, 62]), ear: K([0, 0], [1.6, .12], [2.6, .12], [3.4, 0]), wide: K([0, 0], [.9, .5], [3.2, .4], [3.8, 0]), stiff: 1.6 });
    if (t >= end) { this.air = null; this.jyNow = 0; for (const l of LEGS) { const F = this.foot[l]; F.mode = 'plant'; F.gy = F.pos.y - F.home.y; F.curl = 0; F.att = 0; } this.gh = .5 * (this.foot.LH.gy + this.foot.RH.gy); this.gc = .5 * (this.foot.LF.gy + this.foot.RF.gy); this.speed = a.vo || a.v0 * .7; }
  }
  /* a paw in the jump: on its take-off spot, then carried by the trunk along keyed offsets from its standing place, then onto its landing spot. Every hand-over is a blend, so no paw can snap. */
  airFoot(F, dt) {
    const a = this.air, t = a.t, A = a.feet[F.l], late = F.s < 0 ? 0 : 1, off = F.F ? (a.run ? .02 : a.cr - .05) + late * .025 : a.t1 - .02 + late * .015, land = F.F ? a.t2 - .01 + late * .035 : a.t2 + lerp(.07, .1, a.big) + late * .035, c = a.c === undefined ? 0 : a.c, K = (...k) => this.key(k, c), amp = lerp(.62, 1, a.big);
    F.yaw = this.head; const w0 = t < off ? 0 : ss((t - off) / (F.F ? .13 : .11)), span = Math.min(.17, .5 * a.tf), w1 = ss((t - land + span) / span), g = A.lock.clone(), now = this.airAt(a, t), L = A.land.clone();
    /* just before it touches and just after it leaves, a paw still travels with the body, so it meets and quits the ground without a jerk */
    const ride = (v, when, k) => { const q = this.airAt(a, when); v.addScaledVector(a.dir, (now[0] - q[0]) * k); v.y += (now[1] - q[1]) * k; }; if (t < land) ride(L, land, ss((land - t) / .06)); if (t > off) ride(g, off, ss((t - off) / .06));
    if (!a.run || !F.F) { const s = a.run ? clamp((t - late * .02) / .16, 0, 1) : clamp((t - (F.F ? .2 : .04) - late * .12) / .17, 0, 1); g.lerp(A.gather, ss(s)); g.y += (a.chain ? 0 : a.run ? 3.5 : 1.6) * Math.sin(Math.PI * s); }
    const q = F.home.clone(); q.y += F.sole; if (F.F) { q.x += K([1, 0], [1.7, 6], [2.12, 9], [2.35, 13], [2.6, 17], [2.85, 17], [3.05, 14]) * amp; q.y += K([1, 0], [1.7, 9], [2.12, 13], [2.35, 11], [2.6, 7.5], [2.85, 5], [3.05, 3]) * amp; q.z *= .8; }
    else { q.x += K([1.6, -10], [2, -20], [2.3, -23], [2.52, -9], [2.75, 4], [3, 7], [3.2, 9]) * amp; q.y += K([1.6, 0], [2, 5], [2.3, 9], [2.52, 6], [2.75, 6], [3, 7], [3.2, 6]) * amp; q.z *= .85; }
    const b = F.F ? this.I.Spine_5 : this.I.Hips, m = this.at(b, q), z = this.was; if (z) { m.x += this.pos.x - z.x; m.z += this.pos.z - z.z; m.y += (this.jyNow || 0) - z.y; }
    const P = g.lerp(m, w0).lerp(L, w1), fl = this.level(P.x, P.z) + F.home.y, gy = t > a.t1 + .5 * a.tf ? Math.min(fl, A.land.y) : Math.min(fl, A.lock.y); if (P.y < gy) P.y = gy;
    if (!F.F) { const S = this.at(b, this.h0[F.id[1]]), back = v3(-1, 0, 0).applyQuaternion(this.R[b]), down = v3(0, -1, 0).applyQuaternion(this.R[b]); if (z) { S.x += this.pos.x - z.x; S.z += this.pos.z - z.z; S.y += (this.jyNow || 0) - z.y; } const v = P.clone().sub(S), x = v.dot(back), y = v.dot(down), side = v.clone().addScaledVector(back, -x).addScaledVector(down, -y), ph = Math.atan2(x, y) / D, q1 = ph > 0 ? soft(ph, -90, 72) : ph, L = soft(Math.hypot(x, y), 0, 24.6 - 1.6 * ss((q1 - 45) / 15));
      const far = P.clone().copy(S).add(side).addScaledVector(back, L * Math.sin(q1 * D)).addScaledVector(down, L * Math.cos(q1 * D)); if (far.y > P.y || t > a.t1) P.copy(far); if (P.y < gy) P.y = gy; }   // a hind paw never aims further than hip and leg can follow
    F.pos.copy(P);
    F.att = w0 * (1 - w1); F.curl = F.att * (F.F ? K([1, .3], [2, .95], [2.3, .8], [2.6, .25], [3, 0]) : K([2, .15], [2.3, .3], [2.7, .75], [3, .5]));
  }

  /* ---------- pose numbers -> bones ---------- */
  setBone(i, pos, q) { this.P[i].copy(pos); this.R[i].copy(q); }
  at(i, rest) { return rest.clone().sub(this.h0[i]).applyQuaternion(this.R[i]).add(this.P[i]); }
  solve(dt) {
    this.was = v3(this.pos.x, this.jyNow || 0, this.pos.z);
    const p = this.p, I = this.I, H = new Q4().setFromAxisAngle(AY, this.head), jy = (this.jyNow || 0) + (this.air ? this.air.y0 : 0);
    /* trunk: bend the chain, then hang it between a hip height and a chest height */
    const ch = [0, 1, 2, 3, 4, 5, 6].map(i => I[i ? 'Spine_' + i : 'Hips']), wF = [0, .20, .22, .21, .17, .12, .08], wS = [0, .14, .17, .19, .19, .17, .14], q = new Q4(), qs = [], ps = [v3()];
    for (let i = 0; i < 7; i++) {
      if (i) { const l = LIMITS.spine; q.multiply(rotY(soft(-p.side * wS[i], -l.y, l.y))).multiply(rotZ(soft(-p.flex * wF[i], ...l.p))).multiply(rotX(i < 4 ? soft(p.twist / 6, -l.r, l.r) : soft(p.twist / 3 - soft(p.twist / 6, -l.r, l.r), -l.rChest, l.rChest))); }
      qs.push(q.clone()); ps.push(ps[i].clone().add(this.t0[ch[i]].clone().sub(this.h0[ch[i]]).applyQuaternion(q)));
    }
    const E = ps[7], hip0 = this.h0[I.Hips], ch0 = this.t0[ch[6]], lean = this.air && this.air.from ? 1 - ss(this.air.t / this.air.t1) : 0, gH = this.air ? jy + (lean && this.air.gh * lean) : this.gh, gC = this.air ? jy + (lean && this.air.gc * lean) : this.gc;   // on a slope he pushes off from the lean he stands in
    const y1 = hip0.y + p.hy + gH, y2 = ch0.y + p.cy + gC, chord = Math.hypot(E.x, E.y), len = Math.hypot(chord, E.z), dY = clamp(y2 - y1, -.97 * len, .97 * len);
    const el = Math.asin(clamp(dY / Math.hypot(E.x, E.y, 0), -.98, .98)) - Math.atan2(E.y, E.x), yaw0 = Math.atan2(E.z, chord * Math.cos(Math.asin(clamp(dY / chord, -.98, .98))));
    const B = H.clone().multiply(rotY(yaw0 / D - p.yaw)).multiply(new Q4().setFromAxisAngle(AZ, el + p.pit * D));
    const cdir = E.clone().applyQuaternion(B).normalize(); if (p.roll) B.premultiply(new Q4().setFromAxisAngle(cdir, p.roll * D));
    const Ew = E.clone().applyQuaternion(B), mid = this.toWorld(v3((hip0.x + ch0.x) / 2 + p.hx, 0, p.hz)); mid.y = (y1 + y2) / 2; const start = mid.addScaledVector(Ew, -.5);
    for (let i = 0; i < 7; i++) this.setBone(ch[i], ps[i].clone().applyQuaternion(B).add(start), B.clone().multiply(qs[i]));
    if (Math.abs(p.pp) > .01) { const i = I.Hips, m = this.h0[I.Femur_L].clone().add(this.h0[I.Femur_R]).multiplyScalar(.5), at = this.at(i, m);
      const x = v3(1, 0, 0).applyQuaternion(this.R[i]), pitch = Math.asin(clamp(x.y, -1, 1)) / D, r = new Q4().setFromAxisAngle(x.clone().cross(AY).normalize(), (p.pp) * D).multiply(this.R[i]); const s1 = this.R[ch[1]], rel = r.clone().invert().multiply(this.within(r, s1, LIMITS.Spine_1)); r.copy(s1).multiply(rel.invert());
      this.setBone(i, at.sub(m.clone().sub(this.h0[i]).applyQuaternion(r)), r); }
    if (p.pr) for (let i = 0; i < 6; i++) this.R[ch[i]].multiply(rotX(soft(p.pr, -LIMITS.waist, LIMITS.waist) * [1, .92, .84, .76, .5, .25][i]));   // pelvis rolled onto one haunch; the turn is taken up in the chest (T4 to T11), hardly at all in the lower back
    /* neck and head: world-stabilised, so the head stays level while the shoulders roll under it */
    const cR = this.R[ch[6]], look = this.gw < .5 ? 1 : .4, hy = p.hyaw, nT = H.clone().multiply(rotY(-hy * .55)).multiply(rotZ(p.nk)), hT = H.clone().multiply(rotY(-hy)).multiply(rotZ(p.hd)).multiply(rotX(p.hroll));
    if (p.hb > .001) { const bR = cR.clone(); nT.slerp(bR.clone().multiply(rotY(-hy * .55)).multiply(rotZ(p.nk)), p.hb); hT.slerp(bR.multiply(rotY(-hy)).multiply(rotZ(p.hd)).multiply(rotX(p.hroll)), p.hb); }
    let pt = this.at(ch[6], this.t0[ch[6]]); const nf = [.45, .85, 1], nh = [0, .06, .38];
    let up = cR;
    for (let i = 0; i < 3; i++) { const n = 'Neck_' + (i + 1), b = I[n], r = this.within(up, cR.clone().slerp(nT, nf[i]).slerp(hT, nh[i]), LIMITS[n]); this.setBone(b, pt, r); pt = this.at(b, this.t0[b]); up = r; }
    hT.copy(this.within(up, hT, LIMITS.Head)); this.setBone(I.Head, pt, hT);
    if (I.Jaw !== undefined) { const j = I.Jaw; this.setBone(j, this.at(I.Head, this.h0[j]), hT.clone().multiply(rotZ(-clamp(p.jy, ...LIMITS.jaw)))); }
    for (const s of ['L', 'R']) { const b = I['Ear_' + s], q1 = s === 'L' ? 1 : -1, n = (this.earA ? this.earA[s === 'L' ? 0 : 1] : 0) * (this.mood ? .3 : 1), r = hT.clone().multiply(rotX(-q1 * clamp(p.splay, -15, 95))).multiply(rotY(q1 * clamp(p.ear * 62 + p.earY + n, -30, 80))).multiply(rotX(-q1 * p.ear * 48)).multiply(rotZ(p.ear * 22)); this.setBone(b, this.at(I.Head, this.h0[b]), r); }
    for (const l of LEGS) { const F = this.foot[l], b = F.F ? I.Spine_5 : I.Hips, r0 = this.h0[F.id[F.F ? 0 : 1]], w = this.at(b, r0).sub(this.pos), c = Math.cos(this.head), s = Math.sin(this.head), k = dt ? Math.min(1, dt * 6) : 1; F.ox = lerp(F.ox || 0, c * w.x - s * w.z - (r0.x - this.cx0), k); F.oz = lerp(F.oz || 0, s * w.x + c * w.z - r0.z, k); }
    const turn = {}; for (const l of ['LH', 'LF']) turn[l[1]] = new Q4().setFromAxisAngle(AY, this.head + this.lean(this.foot[l], dt));
    for (const l of LEGS) { const F = this.foot[l]; F.F ? this.fore(F, turn.F) : this.hind(F, turn.H); this.rein(F, dt); if (this.tempo(F, this.R[F.F ? I.Spine_5 : I.Hips], dt)) { this.rein(F, 0); this.tempo(F, this.R[F.F ? I.Spine_5 : I.Hips], 0); } }
    for (const l of LEGS) this.settle(this.foot[l], dt);
    for (const l of ['LF', 'RF']) if (p[l + 't'] > .001) this.tuck(this.foot[l], ss(p[l + 't']) * ss((-p.cy - 4) / 6));   // only while his chest is down
    /* haunch and flank helpers sit exactly on the thigh and pelvis; a deep fold slides them out sideways so the belly has room between the thighs */
    for (const s of ['L', 'R']) { if (I['Haunch_' + s] === undefined) continue; const lat = AZ.clone().applyQuaternion(this.R[I.Hips]).multiplyScalar((s === 'L' ? -1 : 1) * p.haunch);
      for (const [n, from, push] of [['Haunch_', I['Femur_' + s], 1.7], ['Flank_', I.Hips, .9]]) { const h = I[n + s]; this.setBone(h, this.at(from, this.h0[h]).addScaledVector(lat, push), this.R[from].clone()); } }
    this.tailStep(dt, H);
    if (this.pw > 0 && this.pk) this.applyPose(H);
    this.help(); if (this.clip) this.clipPose();
  }
  /* ---------- a movement worked out beforehand (model.roll, from animation/roll) ----------
     The clip holds his bones from standing to lying (LAY), and it carries him over the floor. It starts once he stands still, takes over within .2 s, and hands him back to the solver lying down. */
  clipData() {
    const C = this.M.roll; if (!C || C.Q) return C; const raw = s => { const t = typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('latin1'), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u.buffer; };
    C.Q = new Int16Array(raw(C.q)); C.X = new Int16Array(raw(C.p)); C.V = new Uint16Array(raw(C.v)); C.B = new Uint8Array(raw(C.b)); C.O = new Int8Array(raw(C.o)); return C;
  }
  clipStep(dt) {
    const a = this.act, C = this.clipData(); let c = this.clip;
    if (a && a.def.clip && C) {
      if (!c || c.act !== a) { const p = this.p; if (a.aim !== undefined || this.speed || this.air || Math.abs(p.hy) > 1.5 || Math.abs(p.cy) > 1.5 || Math.abs(p.flex) > 8 || p.tw > .05 || p.fH > .02 || LEGS.some(l => this.foot[l].mode !== 'plant')) { a.t = 0; return; } c = this.clip = { act: a, t: 0, w: 0, x: this.pos.x, z: this.pos.z, h: this.head }; }
      c.v = lerp(c.v || 1, c.quick ? 3 : 1, Math.min(1, dt * 10)); c.t = Math.min(C.end, c.t + dt * c.v); a.t = c.t;   // quick: he is wanted elsewhere
       c.w = Math.min(1, c.w + dt / .2);
      const [x, z, yaw] = this.clipPath(C, c.t), k = Math.cos(c.h), s = Math.sin(c.h); this.pos.x = c.x + k * x + s * z; this.pos.z = c.z - s * x + k * z; this.head = this.headAt = c.h + yaw;
      if (c.t > .25) for (const l of LEGS) { const F = this.foot[l], to = this.target(l); to.y = this.level(to.x, to.z) + F.home.y; F.pos.copy(to); F.from.copy(to); F.yaw = this.head; F.mode = 'plant'; F.curl = 0; F.gy = to.y - F.home.y; }   // under the clip the solver already lies where it will take over
    } else if (c) { c.w -= dt / .3; if (c.w <= 0) this.clip = null; }
  }
  clipPath(C, t) { const u = clamp(t * C.hz, 0, C.path.length - 1), i = Math.min(C.path.length - 2, u | 0), f = u - i; return C.path[i].map((a, k) => lerp(a, C.path[i + 1][k], f)); }
  clipPose() {
    const c = this.clip, C = this.clipData(), n = C.bones.length, N = C.Q.length / 4 / n, u = clamp(c.t * C.hz, 0, N - 1), i = Math.min(N - 2, u | 0), f = u - i, at = [Math.max(0, i - 1), i, i + 1, Math.min(N - 1, i + 2)], w4 = [f * (-.5 + f * (1 - .5 * f)), 1 + f * f * (-2.5 + 1.5 * f), f * (.5 + f * (2 - 1.5 * f)), f * f * (-.5 + .5 * f)], w = ss(c.w), H = new Q4().setFromAxisAngle(AY, c.h), P = v3(), q = new Q4();
    /* the floor under him as a plane, so that on a slope he rolls along it */
    const g = (x, z) => this.level(this.pos.x + x, this.pos.z + z) || 0, gx = clamp((g(9, 0) - g(-9, 0)) / 18, -.5, .5), gz = clamp((g(0, 9) - g(0, -9)) / 18, -.5, .5), y0 = (g(9, 0) + g(-9, 0) + g(0, 9) + g(0, -9)) / 4, lean = c.lean || (c.lean = [gx, gz, y0]); lean[0] += (gx - lean[0]) * .15; lean[1] += (gz - lean[1]) * .15; lean[2] += (y0 - lean[2]) * .3;
    const T = new Q4().setFromUnitVectors(AY, v3(-lean[0], 1, -lean[1]).normalize()), M = T.clone().multiply(H), o = v3(this.pos.x, lean[2], this.pos.z), old = this.R.map(r => r.clone());
    for (let j = 0; j < n; j++) { const b = C.bones[j]; let a = [0, 0, 0, 0, 0, 0, 0]; for (let k = 0; k < 4; k++) { const e = (at[k] * n + j), W = w4[k]; for (let m = 0; m < 4; m++) a[m] += W * C.Q[e * 4 + m]; for (let m = 0; m < 3; m++) a[4 + m] += W * C.X[e * 3 + m] / 200; }
      q.set(a[0], a[1], a[2], a[3]).normalize().premultiply(M); P.set(a[4], a[5], a[6]).applyQuaternion(H); P.x += c.x - o.x; P.z += c.z - o.z; P.applyQuaternion(T).add(o); this.P[b].lerp(P, w); this.R[b].slerp(q, w); }
    this.help(); if (!this.act || !this.act.def.clip) return; if (c.w >= 1) { if (this.tail) { const b = this.I.Tail_01; for (let k = 0; k < 12; k++) this.tail[k].copy(this.P[b + k]); this.tail[12].copy(this.at(b + 11, this.t0[b + 11])); for (const v of this.tv) v.set(0, 0, 0); } }
  }
  /* the skin's own numbers while a clip plays: only the lying shape fades in at the end */
  clipSkin(p) { const c = this.clip, C = this.clipData(), k = ss((c.t - C.lay[0]) / C.lay[1]), w = ss(c.w), q = { ...p }; for (const n of ['shL', 'shR', 'fG', 'fC', 'fL', 'fJ', 'fK', 'LFt', 'RFt']) q[n] = p[n] * (1 - w); for (const [n, v] of [['fH', LAY.fH], ['LFf', LAY.LFf], ['RFf', LAY.RFf], ['LHf', LAY.LHf], ['RHf', LAY.RHf]]) q[n] = lerp(p[n], v * k, w); return q; }
  clipFlesh(O) { const c = this.clip, C = this.clipData(), n = C.V.length, N = C.O.length / 3 / n, u = clamp(c.t * C.oz, 0, N - 1), i = Math.min(N - 2, u | 0), f = u - i, w = ss(c.w) * C.os, v = v3(), A = i * n * 3, B = A + n * 3; for (let j = 0; j < n; j++) { const e = j * 3; v.set(lerp(C.O[A + e], C.O[B + e], f), lerp(C.O[A + e + 1], C.O[B + e + 1], f), lerp(C.O[A + e + 2], C.O[B + e + 2], f)).multiplyScalar(w).applyQuaternion(this.R[C.B[j]]); const q = C.V[j] * 3; O[q] += v.x; O[q + 1] += v.y; O[q + 2] += v.z; } }
  /* front paw folded in under the chest. TUCK holds the four joint turns (bend, sideways, twist) and all of them lie inside LIMITS and REIN: forearm forward along the floor and turned palm-inward,
     wrist bent the way a wrist bends, toes curled. Blended joint by joint from where the ordinary solver left the leg. */
  tuck(F, w) {
    const ch = this.chainOf(F), old = ch.map(j => this.R[j.p].clone().invert().multiply(this.R[j.i])), is = F.id[0]; this.setBone(is, this.P[is].clone(), this.R[is].clone().multiply(rotZ(TUCK.blade * w)));
    ch.forEach((j, i) => { const [f, a, t] = TUCK[j.k]; this.setBone(j.i, this.at(j.p, this.h0[j.i]), this.R[j.p].clone().multiply(old[i].slerp(this.turnTo(j, { f, a, t }, F.s), w))); });
  }
  /* a paw on or near the ground lies along its slope: pitch up to 20 degrees, sideways up to 10. Level ground changes nothing, and neither does the edge of a step. */
  sunk(F) { return F.sole ? clamp(this.p[F.l + 'f'], 0, 1) * (1 - ss(clamp(this.p[F.l + 'b'], 0, 1))) : 0; }
  settle(F, dt) {
    const low = this.sunk(F); if (low) { const Q = this.P[F.id[4]]; Q.y -= clamp(Q.y - F.home.y - this.level(Q.x, Q.z), 0, low * F.sole); }
    const i = F.id[4], P = this.P[i], hang = 1 - ss(clamp(this.p[F.l + 'b'], 0, 1)), h = hang > 0 ? P.y - F.home.y - this.level(P.x, P.z) : 9, k = hang * (1 - ss((h - .3) / 3)); let a = 0, b = 0;
    if (k > 0) { const c = F.gr && Math.hypot(P.x - F.gr[0], P.z - F.gr[1]) + Math.abs(F.yaw - F.gr[2]) < .02 ? F.gr : null;   // a planted paw keeps what it measured
      if (c) [, , , a, b] = c; else { const C = Math.cos(F.yaw), S = Math.sin(F.yaw), y = (u, w) => this.level(P.x + C * u + S * w, P.z - S * u + C * w), tilt = (d, w, m) => Math.abs(d / w) > .6 ? 0 : clamp(Math.atan(d / w) / D, -m, m); a = tilt(y(3, 0) - y(0, 0), 3, 20); b = tilt(y(1.3, 1.5) - y(1.3, -1.5), 3, 10); F.gr = [P.x, P.z, F.yaw, a, b]; } }
    const e = dt ? 1 - Math.exp(-dt * 30) : 1; F.ta = lerp(F.ta || 0, a * k, e); F.tb = lerp(F.tb || 0, b * k, e);
    if (Math.abs(F.ta) + Math.abs(F.tb) > .01) { const Y = rotY(F.yaw / D), t = Y.clone().multiply(rotZ(F.ta)).multiply(rotX(-F.tb)).multiply(Y.clone().invert()); this.setBone(i, P.clone(), t.multiply(this.R[i])); }
  }
  /* a bone's turn relative to the one before it, held inside its limits */
  within(a, b, l) { const e = new THREE.Euler().setFromQuaternion(a.clone().invert().multiply(b), 'YZX'); return a.clone().multiply(rotY(soft(e.y / D, -l.y, l.y))).multiply(rotZ(soft(e.z / D, ...l.p))).multiply(rotX(soft(e.x / D, -l.r, l.r))); }
  /* angle at a joint from bone direction u to v (both pointing away from the joint), seen along the limb's hinge axis; runs past 180 when the joint is over-straightened */
  hinge(u, v, N, s) { let a = Math.atan2(u.clone().cross(v).dot(N) * s, u.dot(v) - u.dot(N) * v.dot(N)) / D; return a < -60 ? a + 360 : a; }
  /* the middle joint may only point where the limb's hinge lets it: elbow back, knee forward, give or take the limb's own twist */
  pole(want, d, lat, F) {
    const a = F.F ? d.clone().cross(lat) : lat.clone().cross(d), k = a.length(), w = want.clone().addScaledVector(d, -want.dot(d)).normalize(); if (k < .05) return w; a.multiplyScalar(1 / k); const b = d.clone().cross(a), t = Math.atan2(w.dot(b), w.dot(a)) / D, l = LIMITS.turn; let u = soft(t, -l, l);
    if (Math.abs(t) > 150) u *= (180 - Math.abs(t)) / 30;   // straight across: pick neither side, so it cannot flip from one to the other
    return a.multiplyScalar(Math.cos(u * D)).addScaledVector(b, Math.sin(u * D));
  }
  /* upper bone direction and middle joint for a limb of two bones, kept from swinging too far in or out */
  limb(A, C, l1, l2, want, lat, F, r2, rOut) {
    const cs = a => Math.sqrt(l1 * l1 + l2 * l2 - 2 * l1 * l2 * Math.cos(a * D)), d = C.clone().sub(A), L0 = d.length(); d.multiplyScalar(1 / L0); const L = clamp(L0, cs(r2[0]), cs(r2[1])), a = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), side = lat.clone().multiplyScalar(F.s);
    let n = this.pole(want, d, lat, F); const out = n => Math.asin(clamp((a * d.dot(side) + h * n.dot(side)) / l1, -1, 1)) / D, bad = over(out(n), rOut);
    if (bad > 0) { const m = F.F ? d.clone().cross(lat).normalize() : lat.clone().cross(d).normalize(), at = k => n.clone().lerp(m, k).normalize(); if (over(out(m), rOut) < bad) { let lo = 0, hi = 1; for (let i = 0; i < 12; i++) { const k = (lo + hi) / 2; if (over(out(at(k)), rOut) > 0) lo = k; else hi = k; } n = at(hi); } }
    return { B: A.clone().addScaledVector(d, a).addScaledVector(n, h), C: A.clone().addScaledVector(d, L), miss: Math.abs(L0 - L), N: F.F ? n.clone().cross(d) : d.clone().cross(n), out: over(out(n), rOut) };
  }
  /* turn direction v about axis N so that the joint angle from u lands inside r */
  hold(u, v, N, s, r) { const a = this.hinge(u, v, N, s), b = clamp(a, r[0], r[1]); return a === b ? v : v.applyAxisAngle(N, (b - a) * s * D); }
  /* two-bone IK; pole = which way the middle joint points */
  two(A, C, l1, l2, pole) {
    const d = C.clone().sub(A); let L = d.length(); const mx = (l1 + l2) * .9985, mn = Math.abs(l1 - l2) * 1.02 + .3; d.multiplyScalar(1 / L); let miss = 0; if (L > mx) { miss = L - mx; L = mx; } else if (L < mn) { miss = mn - L; L = mn; }
    const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), n = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    return { B: A.clone().addScaledVector(d, a).addScaledVector(n, h), C: A.clone().addScaledVector(d, L), miss };
  }
  frame(dir, lat) { const x = dir.clone().normalize(), z = lat.clone().addScaledVector(x, -lat.dot(x)).normalize(), y = z.clone().cross(x); return new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); }
  aim(i, a, b, lat, lat0) { const r0 = this.frame(this.t0[i].clone().sub(this.h0[i]), lat0 || AZ), r1 = this.frame(b.clone().sub(a), lat); this.setBone(i, a, r1.multiply(r0.invert())); }
  /* In a turn the back bends, so the hips point up to 30 degrees to the outside of where he is heading and the chest a little too. Hind paws and knees belong to the hips, fore paws to the chest. */
  lean(F, dt) { const x = AX.clone().applyQuaternion(this.R[F.F ? this.I.Spine_5 : this.I.Hips]), k = F.F ? 'leanF' : 'leanH', to = Math.hypot(x.x, x.z) < .5 ? 0 : Math.atan2(Math.sin(Math.atan2(-x.z, x.x) - this.head), Math.cos(Math.atan2(-x.z, x.x) - this.head)) * ss(Math.abs(this.spin || 0) / .7) * this.gw; return this[k] = dt ? lerp(this[k] || 0, to, Math.min(1, dt * 5)) : to; }
  footFrames(F, H) {
    const p = this.p, b = clamp(p[F.l + 'b'], 0, 1); let M = F.pos.clone(), Rf = new Q4().setFromAxisAngle(AY, F.yaw || 0);
    if (b > .001) { const c = F.F ? this.I.Spine_5 : this.I.Hips, hy = F.home.y + F.sole, m = this.at(c, F.home.clone().add(v3(p[F.l + 'x'], p[F.l + 'y'] + F.sole, p[F.l + 'z']))); if (m.y < hy * .8 + (this.ground(m.x, m.z) || 0)) m.y = hy * .8 + this.ground(m.x, m.z); M.lerp(m, ss(b)); Rf.slerp(this.R[c], ss(b)); }
    { const w = p[F.l + 'w'], q = p[F.l + 'p'], r = p[F.l + 'r']; if (w || q || r) Rf.multiply(rotY(-F.s * w)).multiply(rotZ(q)).multiply(rotX(F.s * r)); }
    M.y += F.sole * this.sunk(F);   // sitting and lying: hip, knee and shin keep the fold they were shaped for, and settle() lowers the flat foot alone
    if (this.air && F.att) Rf.slerp(this.R[F.F ? this.I.Spine_5 : this.I.Hips], F.att);
    return [M, Rf, b];
  }
  legAngle(R, from, to, r0) { const v = to.clone().sub(from).applyQuaternion(R.clone().invert()); return (Math.atan2(v.x, -v.y) - Math.atan2(r0.x, -r0.y)) / D; }   // + = paw ahead
  fore(F, H) {
    const [is, ih, ir, im, ip] = F.id, p = this.p, h0 = this.h0, [M, Rf, bd] = this.footFrames(F, H), cb = this.I.Spine_5, Rc = this.R[cb], yawR = bd > .5 ? Rc : new Q4().copy(H), l = F.l;
    const restTop = h0[is], S = this.at(cb, restTop), th = this.legAngle(yawR, S, M, F.home.clone().sub(restTop)), lat = AZ.clone().applyQuaternion(Rc);
    /* the metacarpus leans with the leg in stance, folds back in swing, lies flat when crouched */
    const mc0 = h0[ip].clone().sub(h0[im]), flat = p[l + 'f'], psi = clamp(th * .75, -45, 26) - F.curl * 88, Rm0 = Rf.clone().multiply(rotZ(lerp(psi, 62, flat))); const mc = mc0.clone().applyQuaternion(Rm0), W = M.clone().sub(mc);
    /* scapula: swings with the leg (~half the step comes from it), rides up as the paw takes weight, slides to help reach */
    const load = F.mode === 'plant' || this.air ? 1 : 0; F.ld = lerp(F.ld || 0, load, .18); const vert = restTop.y - F.home.y, now = S.y - M.y, squash = clamp((vert - now) * .22, 0, 1.6);   // the chest sinks between the blades, by no more than muscle allows
    let dS = clamp(th * .52, -30, 22) + clamp((vert - now) * 1.5, -6, 8); const up = AY.clone().applyQuaternion(Rc), S2 = S.clone().addScaledVector(up, squash + F.ld * .45 * this.gw + p.scap - .15);
    let G; const l1 = h0[ih].distanceTo(h0[ir]), l2 = h0[ir].distanceTo(h0[im]), gv = h0[ih].clone().sub(restTop), S0 = S2.clone(), J = LIMITS;
    for (let k = 0; k < 6; k++) { const Rs = Rc.clone().multiply(rotZ(dS)); G = gv.clone().applyQuaternion(Rs).add(S2); const ov = G.distanceTo(W) - (l1 + l2) * .985; if (ov <= 0) break; dS += th > 0 ? 1.5 : -4; S2.addScaledVector(W.clone().sub(G).normalize(), Math.min(ov, .8)); }
    dS = soft(dS, ...J.blade); { const o = S2.clone().sub(S0), n = o.length(); if (n > 0) S2.copy(S0).addScaledVector(o, soft(n, -1, J.slide) / n); }
    const e0 = h0[ir].clone().sub(h0[ih].clone().lerp(h0[im], .5)); e0.z += F.s * (3.5 * p[l + 'o']); const Hl = bd > .5 ? Rc : H.clone().slerp(Rc, .5), G0 = gv.clone().applyQuaternion(Rc.clone().multiply(rotZ(dS))).add(S2), pole = e0.applyQuaternion(Hl);
    /* a leg reaching far forward or back carries its elbow along: down under a forward arm, never out to the side */
    { const d0 = h0[im].clone().sub(h0[ih]).normalize().applyQuaternion(Hl), d1 = W.clone().sub(G0).normalize(), t = ss((d0.angleTo(d1) / D - 25) / 30) * (1 - ss(bd)); if (t) pole.lerp(pole.clone().applyQuaternion(new Q4().setFromUnitVectors(d0, d1)), t); } const up8 = ss((M.y - F.home.y - this.ground(M.x, M.z) - 7) / 9); if (up8) pole.normalize().lerp(v3(-.25, -1, F.s * .45).applyQuaternion(Rc).normalize(), up8);   // a raised fore leg hangs its elbow down
    /* shoulder blade and wrist share the work so that shoulder, elbow and wrist all stay inside their limits */
    const psi0 = lerp(psi, 62, flat), dS0 = dS;
    const leg = (ps, ds) => { const Rs = Rc.clone().multiply(rotZ(ds)), G = gv.clone().applyQuaternion(Rs).add(S2), c = mc0.clone().applyQuaternion(Rf.clone().multiply(rotZ(ps))), W = M.clone().sub(c), r = this.limb(G, W, l1, l2, pole, lat, F, J.elbow, J.armOut); r.G = G; r.W = W; r.c = c; r.Rs = Rs;
      r.sh = this.hinge(S2.clone().sub(G), r.B.clone().sub(G), r.N, 1); r.wr = this.hinge(r.B.clone().sub(r.C), c, r.N, 1); return r; };
    const cost = (ps, ds) => { const r = leg(ps, ds); return (r.miss * 12) ** 2 + over(r.sh, [J.shoulder[0] + 3, J.shoulder[1] - 3]) ** 2 + over(r.wr, [J.wrist[0] + 3, J.wrist[1] - 3]) ** 2 + r.out ** 2 + ((ps - psi0) ** 2 + (ds - dS0) ** 2) * .004; };
    let ps = psi0; if (cost(ps, dS) > .01) { const [a, b] = J.blade; for (let k = 0; k < 2; k++) { ps = seek(q => cost(q, dS), -75, 75); dS = seek(q => cost(ps, q), a, b); } ps = seek(q => cost(q, dS), -75, 75); }
    const r = leg(ps, dS); F.miss = r.miss; this.setBone(is, S2, r.Rs); G = r.G;
    const u1 = this.hold(S2.clone().sub(G), r.B.clone().sub(G), r.N, 1, J.shoulder), B = G.clone().add(u1), turn = new Q4().setFromUnitVectors(r.B.clone().sub(G).normalize(), u1.clone().normalize()), C = r.C.clone().sub(r.B).applyQuaternion(turn).add(B);
    const m0 = r.c.clone(), m1 = this.hold(B.clone().sub(C), r.c, r.N, 1, J.wrist), Rm = new Q4().setFromUnitVectors(m0.normalize(), m1.clone().normalize()).multiply(Rf.clone().multiply(rotZ(ps)));
    this.aim(ih, G, B, lat); this.aim(ir, B, C, lat); this.setBone(im, C, Rm); const MM = C.clone().add(m1); F.off = MM.distanceTo(M);
    this.setBone(ip, MM, this.toes(im, ip, Rm, Rf.clone().multiply(rotZ(-F.curl * 62)), J.toesF)); F.ang = { shoulder: this.hinge(S2.clone().sub(G), u1, r.N, 1), elbow: this.hinge(G.clone().sub(B), C.clone().sub(B), r.N, -1), wrist: this.hinge(B.clone().sub(C), m1, r.N, 1) };
  }
  /* no joint turns faster than muscle can turn it: past that speed the bone lags behind and catches up over the next frames */
  tempo(F, base, dt) {
    const ids = F.F ? F.id : F.id.slice(1), old = F.q, now = ids.map((b, i) => (i ? this.R[ids[i - 1]] : base).clone().invert().multiply(this.R[b])); let late = 0;
    if (old && dt > 0) { const m = LIMITS.speed * lerp(1, 1.6, ss((this.speed - 110) / 150)) * dt; for (let i = 0; i < ids.length; i++) { const a = old[i].angleTo(now[i]) / D; if (a > m) { now[i] = old[i].clone().slerp(now[i], m / a); late = 1; } }
      if (late) for (let i = 0; i < ids.length; i++) this.setBone(ids[i], i ? this.at(ids[i - 1], this.h0[ids[i]]) : this.P[ids[0]].clone(), (i ? this.R[ids[i - 1]] : base).clone().multiply(now[i])); }
    F.q = now; return late;
  }
  /* ---------- the last word on a leg ----------
     The solvers above place hip, knee and paw but let the bones in between take up any sideways turn. Here each bone's turn against the one above it is split into bend, sideways and twist,
     every part is held inside its range, and the leg then reaches for its paw again with what is left. A leg already inside its ranges is not touched. */
  sideOf(d, t) { return AZ.clone().addScaledVector(d, -d.z).normalize().applyAxisAngle(d, t * D); }
  boxOf(d, t) { const z = this.sideOf(d, t); return new Q4().setFromRotationMatrix(new THREE.Matrix4().makeBasis(d, z.clone().cross(d), z)); }
  chainOf(F) {   // [bone above, bone, direction at rest, name]
    if (F.ch) return F.ch; const h = this.h0, id = F.id, n = F.F ? ['shoulder', 'elbow', 'wrist', 'toesF'] : ['hip', 'knee', 'hock', 'toesH'], b = [id[1], id[2], id[3], id[4]], up = F.F ? id[0] : this.I.Hips;
    return F.ch = n.map((k, i) => { const u = (i < 3 ? h[b[i + 1]] : this.t0[b[i]]).clone().sub(h[b[i]]), len = u.length(); u.divideScalar(len); return { p: i ? b[i - 1] : up, i: b[i], k, u, len, f0: Math.atan2(u.y, u.x) / D, a0: Math.asin(u.z) / D, inv: this.boxOf(u, 0).invert() }; });
  }
  turnOf(j, s) { const r = this.R[j.p].clone().invert().multiply(this.R[j.i]), d = j.u.clone().applyQuaternion(r), z = this.sideOf(j.u, 0).applyQuaternion(r), z1 = this.sideOf(d, 0); let f = Math.atan2(d.y, d.x) / D - j.f0; f -= 360 * Math.round(f / 360);
    return { f, a: (Math.asin(clamp(d.z, -1, 1)) / D - j.a0) * s, t: Math.atan2(z1.clone().cross(z).dot(d), z1.dot(z)) / D * s }; }
  turnTo(j, q, s) { const e = (q.a * s + j.a0) * D, g = (q.f + j.f0) * D, d = v3(Math.cos(e) * Math.cos(g), Math.cos(e) * Math.sin(g), Math.sin(e)); return this.boxOf(d, q.t * s).multiply(j.inv); }
  pace(F, dt) { return F.F || !dt || !F.hipAt || this.air || this.act ? null : LIMITS.sideSpeed / Math.max(this.gw, .05) * dt; }
  room(j, f) { const L = REIN[j.k], k = ss(Math.abs(f) / L.fold), r = m => [lerp(L[m][0], L[m][2], k), lerp(L[m][1], L[m][3], k)]; return { a: r('a'), t: r('t') }; }
  rein(F, dt) {
    const s = F.s, ch = this.chainOf(F), q = ch.map(j => this.turnOf(j, s)), goal = this.P[ch[3].i].clone(), foot = this.R[ch[3].i].clone(); let hit = 0, back = 0;
    /* what the middle joint may not twist, the ball joint at the top can: hand it over, the bones stay in line */
    { const j = ch[1], out = o => { const r = this.room(j, o.f); return Math.abs(o.a - soft(o.a, ...r.a)) + Math.abs(o.t - soft(o.t, ...r.t)); };
      if (out(q[1]) > 1e-3) { const up = this.R[ch[0].p], keep = this.R[ch[0].i].clone(), t0 = q[0].t, at = x => { this.R[ch[0].i].copy(up).multiply(this.turnTo(ch[0], { ...q[0], t: t0 + x }, s)); return this.turnOf(j, s); }, r = this.room(ch[0], q[0].f).t;
        const x = seek(x => out(at(x)) ** 2 + x * x * .0004, Math.min(0, r[0] * .85 - t0), Math.max(0, r[1] * .85 - t0)); q[1] = at(x); q[0].t = t0 + x; this.R[ch[0].i].copy(keep); back = x * (1 - ss(this.gw * 1.25)); if (Math.abs(x - back) > 1e-4) hit = 1; } }
    const lim = i => this.bendRange(F, i, q[i].a);
    for (let i = 0; i < 3; i++) { const r = this.room(ch[i], q[i].f); for (const m of ['a', 't']) { const x = soft(q[i][m], ...r[m]); if (Math.abs(x - q[i][m]) > 1e-4) { q[i][m] = x; hit = 1; } } const x = clamp(q[i].f, ...lim(i)); if (Math.abs(x - q[i].f) > .05) { q[i].f = x; hit = 1; } }
    const slow = this.pace(F, dt), old = F.hipAt, hipBox = slow ? m => { const r = this.room(ch[0], q[0].f)[m], c = clamp(old[m], ...r); return [Math.max(r[0], c - slow), Math.min(r[1], c + slow)]; } : m => this.room(ch[0], q[0].f)[m];
    if (slow) for (const m of ['a', 't']) { const x = clamp(q[0][m], ...hipBox(m)); if (Math.abs(x - q[0][m]) > 1e-4) { q[0][m] = x; hit = 1; } }
    F.hipAt = q[0]; F.held = 0; if (!hit) { this.reinToes(F, ch[3], foot, s); return; }
    const P0 = this.P[ch[0].i].clone(), P = [P0], R = [], base = this.R[ch[0].p].clone();
    const pose = () => { let up = base; for (let i = 0; i < 3; i++) { R[i] = up.clone().multiply(this.turnTo(ch[i], q[i], s)); P[i + 1] = P[i].clone().addScaledVector(ch[i].u.clone().applyQuaternion(R[i]), ch[i].len); up = R[i]; } };
    const ease = [[1, .8, 1.2], [1, 0, .25], [.7, .1, .3]];   // how willingly each joint gives: bend, sideways, twist
    pose();
    for (let n = 0; n < 14; n++) {
      const e = goal.clone().sub(P[3]); if (e.length() < .02) break; const J = [];
      for (let i = 0; i < 3; i++) { const up = i ? R[i - 1] : base, z = AZ.clone().applyQuaternion(up), d = ch[i].u.clone().applyQuaternion(R[i]), arm = P[3].clone().sub(P[i]), ax = [z, d.clone().cross(z).normalize().multiplyScalar(s), d.clone().multiplyScalar(s)], r = i ? this.room(ch[i], q[i].f) : { a: hipBox('a'), t: hipBox('t') }, box = [lim(i), r.a, r.t];
        'fat'.split('').forEach((m, k) => { const w = ease[i][k]; if (w) J.push({ i, m, w, r: box[k], v: ax[k].cross(arm) }); }); }
      /* damped least squares: 3 x 3 */
      const step = J => { const A = [[2, 0, 0], [0, 2, 0], [0, 0, 2]]; for (const c of J) { const v = [c.v.x, c.v.y, c.v.z]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) A[a][b] += c.w * v[a] * v[b]; }
        const M = new THREE.Matrix3().set(...A[0], ...A[1], ...A[2]).invert(), y = e.clone().applyMatrix3(M); return J.map(c => c.w * c.v.dot(y) / D); };
      let dq = step(J); const free = J.filter((c, k) => { const x = q[c.i][c.m]; return !(dq[k] > 0 && x >= c.r[1] - .01 || dq[k] < 0 && x <= c.r[0] + .01); }); if (!free.length) break; if (free.length < J.length) dq = step(free); else free.splice(0, free.length, ...J);
      free.forEach((c, k) => { q[c.i][c.m] = clamp(q[c.i][c.m] + clamp(dq[k], -12, 12), Math.min(c.r[0], q[c.i][c.m]), Math.max(c.r[1], q[c.i][c.m])); });
      for (let i = 0; i < 3; i++) { const r = i ? this.room(ch[i], q[i].f) : { a: hipBox('a'), t: hipBox('t') }; q[i].a = clamp(q[i].a, ...r.a); q[i].f = clamp(q[i].f, ...lim(i)); q[i].t = clamp(q[i].t, ...r.t); }
      pose();
    }
    if (back) { const o = { ...q[0], t: q[0].t - back }; R[0] = base.clone().multiply(this.turnTo(ch[0], o, s)); }
    for (let i = 0; i < 3; i++) this.setBone(ch[i].i, P[i], R[i]); this.P[ch[3].i].copy(P[3]); F.held = P[3].distanceTo(goal); F.off = Math.max(F.off || 0, F.held); F.miss = Math.max(F.miss, F.held);
    this.reinToes(F, ch[3], foot, s);
  }
  /* the paw stays flat and pointed where it was put, as far as the toes can turn; past that it pivots on its pad */
  reinToes(F, j, foot, s) { this.R[j.i].copy(foot); const q = this.turnOf(j, s), r = this.room(j, q.f), a = soft(q.a, ...r.a), t = soft(q.t, ...r.t); if (Math.abs(a - q.a) + Math.abs(t - q.t) < 1e-4) return; q.a = a; q.t = t; this.R[j.i].copy(this.R[j.p]).multiply(this.turnTo(j, q, s)); }
  /* the bend ranges of LIMITS as degrees from the standing pose, for a bone leaning a degrees sideways: the angle meant is the true one between the two bones */
  bendRange(F, i, a = 0) {
    const c = F.bend || (F.bend = []); if (!c[i]) { const h = this.h0, at = k => h[F.id[k]], w = (i ? at(i).clone().sub(at(i + 1)) : F.F ? at(0).clone().sub(at(1)) : this.t0[this.I.Hips].clone().sub(h[this.I.Hips]).applyAxisAngle(AZ, 25 * D)).normalize(); c[i] = { w, g: Math.atan2(w.y, w.x) / D, k: Math.hypot(w.x, w.y), sg: F.F ? [1, -1, 1][i] : [-1, 1, -1][i], n: (F.F ? ['shoulder', 'elbow', 'wrist'] : ['hip', 'knee', 'hock'])[i] }; }
    const b = c[i], j = this.chainOf(F)[i], e = (a * F.s + j.a0) * D, f = x => { const y = x > 180 ? x : Math.acos(clamp((Math.cos(x * D) - Math.sin(e) * b.w.z) / (Math.cos(e) * b.k), -1, 1)) / D; let q = b.g + b.sg * y - j.f0; q -= 360 * Math.round(q / 360); return q; }, [lo, hi] = LIMITS[b.n].map(f); return lo < hi ? [lo, hi] : [hi, lo];
  }
  /* toes against the bones of the foot, + = bent up */
  toes(im, ip, Rm, Rt, r) { const e = new THREE.Euler().setFromQuaternion(Rm.clone().invert().multiply(Rt), 'YZX'), g0 = this.rot0 || (this.rot0 = {}), k = g0[ip] === undefined ? (g0[ip] = (d => Math.atan2(d.y, d.x) / D)(this.t0[ip].clone().sub(this.h0[ip])) - (d => Math.atan2(d.y, d.x) / D)(this.h0[ip].clone().sub(this.h0[im]))) : g0[ip], a = e.z / D + k; return Rm.clone().multiply(rotY(e.y / D)).multiply(rotZ(clamp(a, r[0], r[1]) - k)).multiply(rotX(e.x / D)); }
  hind(F, H) {
    const [, ih, ir, im, ip] = F.id, p = this.p, h0 = this.h0, [M, Rf, bd] = this.footFrames(F, H), Rh = this.R[this.I.Hips], yawR = bd > .5 ? Rh : H, l = F.l, S = this.at(this.I.Hips, h0[ih]), lat = AZ.clone().applyQuaternion(Rh);
    const th = this.legAngle(yawR, S, M, F.home.clone().sub(h0[ih])), mt0 = h0[ip].clone().sub(h0[im]), flat = p[l + 'f'], l1 = h0[ih].distanceTo(h0[ir]), l2 = h0[ir].distanceTo(h0[im]);
    const vh0 = h0[ih].y - F.home.y, drop = clamp((h0[ih].y - F.home.y - (S.y - M.y)) * 1.6, -14, 16); let psi = lerp(clamp(th * .85, -58, 34) + drop - F.curl * 34, 64 + 7 * p.haunch, flat), A, Rm;
    for (let k = 0; k < 10; k++) { Rm = Rf.clone().multiply(rotZ(psi)); A = M.clone().sub(mt0.clone().applyQuaternion(Rm)); const ov = S.distanceTo(A) - (l1 + l2) * .985; if (ov <= 0) break; psi -= 5; }   // heel lifts when the leg runs out
    const k0 = h0[ir].clone().sub(h0[ih].clone().lerp(h0[im], .5)); k0.y += clamp(vh0 - (S.y - M.y), 0, 18) * .2; k0.z += F.s * (.5 + 4.5 * p[l + 'o']) * (p[l + 'o'] || flat ? 1 : 0); const kp = k0.applyQuaternion(bd > .5 ? Rh : H.clone().slerp(Rh, .4)); if (flat && bd <= .5) kp.normalize().lerp(v3(1, lerp(.2, .8, p['sh' + F.l[0]]), F.s * lerp(.2 + p.haunch * .65, WRAP.knee, p['sh' + F.l[0]])).applyQuaternion(H).normalize(), clamp(+flat, 0, 1));   // sitting: knees point forward, not out
    /* the foot leans as far as it must for hip, knee and hock to stay inside their limits */
    /* the hip is measured from the blade of the pelvis, which rises about 25 degrees above the model's pelvis bone */
    const J = LIMITS, back = this.t0[this.I.Hips].clone().sub(this.h0[this.I.Hips]).applyAxisAngle(AZ, 25 * D).applyQuaternion(Rh), psi0 = psi;
    const leg = ps => { const c = mt0.clone().applyQuaternion(Rf.clone().multiply(rotZ(ps))), A = M.clone().sub(c), r = this.limb(S, A, l1, l2, kp, lat, F, J.knee, J.thighOut); r.c = c; r.hip = this.hinge(back, r.B.clone().sub(S), r.N, -1); r.hk = this.hinge(r.B.clone().sub(r.C), c, r.N, -1); return r; };
    const cost = ps => { const r = leg(ps); return (r.miss * 12) ** 2 + over(r.hip, [J.hip[0] + 3, J.hip[1] - 3]) ** 2 + over(r.hk, [J.hock[0] + 3, J.hock[1] - 3]) ** 2 + r.out ** 2 + (ps - psi0) ** 2 * .004; };
    if (cost(psi) > .01) psi = seek(cost, -75, 80);
    const r = leg(psi); F.miss = r.miss; const u1 = this.hold(back, r.B.clone().sub(S), r.N, -1, J.hip), B = S.clone().add(u1), C = r.C.clone().sub(r.B).applyQuaternion(new Q4().setFromUnitVectors(r.B.clone().sub(S).normalize(), u1.clone().normalize())).add(B);
    const m0 = r.c.clone(), m1 = this.hold(B.clone().sub(C), r.c, r.N, -1, J.hock); Rm = new Q4().setFromUnitVectors(m0.normalize(), m1.clone().normalize()).multiply(Rf.clone().multiply(rotZ(psi)));
    this.aim(ih, S, B, lat); this.aim(ir, B, C, lat); this.setBone(im, C, Rm); const MM = C.clone().add(m1); F.off = MM.distanceTo(M); this.setBone(ip, MM, this.toes(im, ip, Rm, Rf.clone().multiply(rotZ(-F.curl * 48)), J.toesH));
    F.ang = { hip: this.hinge(back, u1, r.N, -1), knee: this.hinge(S.clone().sub(B), C.clone().sub(B), r.N, 1), hock: this.hinge(B.clone().sub(C), m1, r.N, -1) };
  }
  /* tail: 12 links pulled toward the posed curve by springs that get softer toward the tip */
  tailStep(dt, H) {
    const p = this.p, I = this.I, n = 12, hR = this.R[I.Hips], q = hR.clone(), ids = [], pts = [this.at(I.Hips, this.h0[I.Tail_01])]; const lv = H.clone().multiply(rotY(0)); q.slerp(H, .5 * (1 - Math.min(1, Math.abs(p.roll) / 40)));
    if (this.tailBend) { const B = this.tailBend, a = v3(...B.root); q.multiply(rotY(p.ty * B.first)).multiply(rotZ(-p.tb * B.first)); pts[0] = this.h0[I.Tail_01].clone().sub(a).applyQuaternion(q).add(this.at(I.Hips, a)); }   // the tail starts to bend inside the rump, not where the first tail bone sits
    else if (p.fH > .001) { const a = v3(...WRAP.root), r = hR.clone().multiply(rotZ(WRAP.droop)); pts[0].lerp(this.h0[I.Tail_01].clone().sub(a).applyQuaternion(r).add(this.at(I.Hips, a)), ss(p.fH)); }   // lying down, the tail leaves the rump downward
    for (let i = 0; i < n; i++) { const b = I['Tail_' + String(i + 1).padStart(2, '0')]; ids.push(b); const w = this.tailBend ? this.tailBend.base[i] || 0 : i < 3 ? .333 : 0, c = this.tailBend ? this.tailBend.curl[i] : i < 2 ? 0 : (i - 1) / 55; q.multiply(rotY((p.ty * w + p.ts * c))).multiply(rotZ(-(p.tb * w + p.tc * c))); const d = this.t0[b].clone().sub(this.h0[b]).applyQuaternion(q); const e = pts[i].clone().add(d), gy = (this.tailGround || this.ground)(e.x, e.z, e.y) + 1.05 - i * .035; if (e.y < gy) { e.y = gy; const L = d.length(), v = e.clone().sub(pts[i]); v.setLength(L); e.copy(pts[i]).add(v); if (e.y < gy) e.y = gy; } pts.push(e); }
    const tw = clamp(p.tw, 0, 1), ext = i => 1 + ((i > n - 3 ? WRAP.tip : WRAP.k) - 1) * tw;
    if (tw > .001) { const w = this.wrapPath(pts[0], n, (p.ts + 150) / 10); this.mixLine(pts, w, ss(tw)); }
    const was0 = p.fH > .001 && this.tail && this.tail[0].distanceTo(pts[0]) < 40 ? this.tail.map(v => v.clone()) : null;
    if (!this.tail || dt === 0 || this.tail[0].distanceTo(pts[0]) > 40) this.tail = pts.map(v => v.clone()), this.tv = pts.map(() => v3());
    else {
      const sub = Math.max(1, Math.ceil(dt / .009)), h = dt / sub, T = this.tail, vv = this.tv;
      if (!!this.air !== !!this.ride) { this.ride = !!this.air; if (this.tp) { const q = pts[0].clone().sub(this.tp[0]).multiplyScalar((this.ride ? -.9 : .9) / dt); for (const w of vv) w.add(q); } }
      if (this.air) { const mv = pts[0].clone().sub(T[0]).multiplyScalar(.9); for (let i = 0; i <= n; i++) { T[i].add(mv); if (this.tp) this.tp[i].add(mv); } }   // in a jump the tail is carried along, so the push-off does not drag it down
      const base0 = T[0].clone();
      for (let s = 1; s <= sub; s++) {
        T[0].lerpVectors(base0, pts[0], s / sub);
        for (let i = 1; i <= n; i++) { const k = lerp(620, 95, Math.pow((i - 1) / (n - 1), .7)) * p.stiff, c = 1.35 * Math.sqrt(k); const old = T[i].clone(); vv[i].addScaledVector(pts[i].clone().sub(T[i]), k * h).multiplyScalar(Math.max(0, 1 - c * h)); vv[i].addScaledVector(pts[i].clone().sub(this.tp ? this.tp[i] : pts[i]).multiplyScalar(1 / dt), c * h * .82); T[i].addScaledVector(vv[i], h); const L = this.h0[ids[i - 1]].distanceTo(this.t0[ids[i - 1]]) * ext(i), d = T[i].clone().sub(T[i - 1]).setLength(L); T[i].copy(T[i - 1]).add(d); const gy = (this.tailGround || this.ground)(T[i].x, T[i].z, T[i].y) + 1 - i * .035; if (T[i].y < gy) T[i].y = gy; vv[i].copy(T[i]).sub(old).multiplyScalar(1 / h); }
      }
    }
    { let r = hR.clone(), moved = 0; const T = this.tail, was = T.map(v => v.clone()); for (let i = 0; i < n; i++) { const b = ids[i], d0 = this.t0[b].clone().sub(this.h0[b]).applyQuaternion(r).normalize(), v = was[i + 1].clone().sub(was[i]), L = v.length(), a = d0.angleTo(v) / D; v.divideScalar(L);
      if (a > REIN.tail[i]) { moved = 1; const x = d0.clone().cross(v); if (x.length() < 1e-4) x.copy(AZ).applyQuaternion(r); v.copy(d0).applyAxisAngle(x.normalize(), REIN.tail[i] * D); } if (moved && p.fH > .001) { const e = T[i].clone().addScaledVector(v, L), g = ((this.tailGround || this.ground)(e.x, e.z, e.y) + 1 - i * .035 - T[i].y) / L; if (v.y < g) { const y = Math.min(g, .95), k = Math.sqrt((1 - y * y) / Math.max(1e-6, v.x * v.x + v.z * v.z)); v.set(v.x * k, y, v.z * k); } }   // lying down: a reined tail slides along the floor, never under it
      if (moved) T[i + 1].copy(T[i]).addScaledVector(v, L); r = new Q4().setFromUnitVectors(d0, v).multiply(r); } }
    if (was0 && dt) { const T = this.tail, d = T[0].clone().sub(was0[0]), cap = LIE_TAIL * dt; let m = 0; for (let i = 1; i <= n; i++) m = Math.max(m, T[i].clone().sub(was0[i]).sub(d).length());   // lying down and getting up, the tail swings round, it never whips
      if (m > cap) for (let i = 1; i <= n; i++) { const L = this.h0[ids[i - 1]].distanceTo(this.t0[ids[i - 1]]) * ext(i), q = was0[i].clone().add(d).lerp(T[i], cap / m), g = (this.tailGround || this.ground)(q.x, q.z, q.y) + 1 - (i - 1) * .035; T[i].copy(T[i - 1]).add(q.sub(T[i - 1]).setLength(L)); if (T[i].y < g) T[i].y = g; } }
    this.tp = pts; let r = hR.clone(); for (let i = 0; i < n; i++) { const b = ids[i], d0 = this.t0[b].clone().sub(this.h0[b]).applyQuaternion(r).normalize(), d1 = this.tail[i + 1].clone().sub(this.tail[i]).normalize(); r = new Q4().setFromUnitVectors(d0, d1).multiply(r); this.setBone(b, this.tail[i], r); }
  }

  /* line a turns into line b link by link (heading, slope, length), so a tail on its way round never folds through itself */
  mixLine(a, b, t) {
    if (t >= 1) { for (let i = 1; i < a.length; i++) a[i].copy(b[i]); return; }
    const back = this.head + Math.PI, near = (x, y) => y + Math.atan2(Math.sin(x - y), Math.cos(x - y)); let ha = back, hb = back; const o = [a[0].clone()];
    for (let i = 1; i < a.length; i++) { const u = a[i].clone().sub(a[i - 1]), v = b[i].clone().sub(b[i - 1]), lu = u.length(), lv = v.length(), fu = Math.hypot(u.x, u.z), fv = Math.hypot(v.x, v.z); if (fu > .15 * lu) ha = near(Math.atan2(-u.z, u.x), ha); if (fv > .15 * lv) hb = near(Math.atan2(-v.z, v.x), hb);
      const h = lerp(ha, hb, t), e = lerp(Math.atan2(u.y, fu), Math.atan2(v.y, fv), t), l = lerp(lu, lv, t); o.push(o[i - 1].clone().add(v3(l * Math.cos(e) * Math.cos(h), l * Math.sin(e), -l * Math.cos(e) * Math.sin(h)))); }
    for (let i = 1; i < a.length; i++) a[i].copy(o[i]);
  }
  /* n + 1 points spaced evenly from the tail root along WRAP (cat frame, cm); sway curls the tip a little */
  wrapPath(root, n, sway) {
    const g = this.ground(this.pos.x, this.pos.z) || 0, u = ss(this.p.cu), c = [root.clone(), ...WRAP.path.map((q, i) => { const v = this.toWorld(v3(...q).lerp(v3(...WRAP.lie[i]), ss(this.p.tl)).lerp(v3(...WRAP.wash[i]), ss(this.p.tk)).lerp(v3(...WRAP.loaf[i]), ss(this.p.tr)).lerp(v3(...WRAP.curl[i]), u)); v.y += g; return v; })], cu = new THREE.CatmullRomCurve3(c, false, 'centripetal'), o = cu.getSpacedPoints(n); o[0].copy(root);
    let a = 0; const len = cu.getLength(), at = [0]; for (let i = 1; i <= n; i++) at.push(a += 1.523 * (i > n - 3 ? WRAP.tip : WRAP.k)); for (let i = 1; i <= n; i++) cu.getPointAt(Math.min(1, at[i] / Math.max(a, len)), o[i]);
    const f = this.fwd(); for (let i = n - 3; i <= n; i++) o[i].addScaledVector(f, sway * .35 * ((i - n + 4) / 4) ** 2); return o;
  }

  /* ---------- skinning + delta mush ---------- */
  initSkin() {
    const M = this.M, n = this.n = M.V.length, V = this.rest = new Float32Array(n * 3); M.V.forEach((v, i) => V.set(v, i * 3)); this.out = new Float32Array(n * 3); this.tris = M.T;
    const nb = Array.from({ length: n }, () => new Set()); for (const t of M.T) for (let i = 0; i < 3; i++) { nb[t[i]].add(t[(i + 1) % 3]); nb[t[(i + 1) % 3]].add(t[i]); }
    this.ns = new Int32Array(n + 1); const a = []; nb.forEach((s, i) => { a.push(...s); this.ns[i + 1] = a.length; }); this.nl = new Int32Array(a); this.iters = 3; this.mush = 1; this.slip = 6;   // skin slides over bending joints as over muscle: bumps the bones make are evened out, the shape he was drawn with is kept
    this.mask = new Float32Array(n); for (let i = 0; i < n; i++) { const x = V[i * 3], y = V[i * 3 + 1]; this.mask[i] = (x > -21.5 && x < -13.8 && y < 17.5 && Math.abs(V[i * 3 + 2]) > 1 ? .25 : 1) * ss(x > -26 ? (y - 10.5) / 4 : (y - 7.5) / 4.5) * (1 - ss((x + 11.5) / 3.5) * ss((y - 24) / 3)) * ss((x + 48) / 4); }
    this.a = new Float32Array(n * 3); this.b = new Float32Array(n * 3); const sm = this.smooth(V), fr = this.frames(sm); this.del = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const d = [0, 1, 2].map(k => V[i * 3 + k] - sm[i * 3 + k]); for (let c = 0; c < 3; c++) this.del[i * 3 + c] = d[0] * fr[i * 9 + c * 3] + d[1] * fr[i * 9 + c * 3 + 1] + d[2] * fr[i * 9 + c * 3 + 2]; }
  }
  smooth(src) {
    let a = this.a, b = this.b; a.set(src); const { ns, nl, n } = this;
    for (let k = 0; k < this.iters; k++) { for (let i = 0; i < n; i++) { let x = 0, y = 0, z = 0, s = ns[i], e = ns[i + 1], w = 1 / (e - s); for (let j = s; j < e; j++) { const q = nl[j] * 3; x += a[q]; y += a[q + 1]; z += a[q + 2]; } const q = i * 3; b[q] = a[q] * .4 + x * w * .6; b[q + 1] = a[q + 1] * .4 + y * w * .6; b[q + 2] = a[q + 2] * .4 + z * w * .6; } const t = a; a = b; b = t; }
    return Float32Array.from(a);
  }
  frames(P) {
    const n = this.n, N = new Float32Array(n * 3), F = this.fr || (this.fr = new Float32Array(n * 9));
    for (const [i, j, k] of this.tris) { const a = i * 3, b = j * 3, c = k * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, b, c]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; } }
    for (let i = 0; i < n; i++) { const q = i * 3; let x = N[q], y = N[q + 1], z = N[q + 2], l = 1 / (Math.hypot(x, y, z) || 1); x *= l; y *= l; z *= l; let tx = 0, ty = 0, tz = 0; for (let e = this.ns[i]; e < this.ns[i + 1]; e++) { const j = this.nl[e] * 3, c = this.rest[j] - this.rest[q] + .37 * (this.rest[j + 1] - this.rest[q + 1]); tx += c * (P[j] - P[q]); ty += c * (P[j + 1] - P[q + 1]); tz += c * (P[j + 2] - P[q + 2]); } const d = tx * x + ty * y + tz * z; tx -= d * x; ty -= d * y; tz -= d * z; l = 1 / (Math.hypot(tx, ty, tz) || 1); tx *= l; ty *= l; tz *= l; F.set([x, y, z, tx, ty, tz, y * tz - z * ty, z * tx - x * tz, x * ty - y * tx], i * 9); }
    return F;
  }
  initLids() {
    const e = this.M.eye, V = this.rest, c = v3(...e.eye), ax = v3(...e.ax), hz = v3(...e.hz), up = v3(...e.up); this.lids = [];
    for (let i = 0; i < this.n; i++) { const s = V[i * 3 + 2] < 0 ? -1 : 1, d = v3(V[i * 3], V[i * 3 + 1], V[i * 3 + 2] * s).sub(c), r = d.length(); if (r > e.RE + .75) continue; const a = d.dot(hz), b = d.dot(up), f = d.dot(ax); if (f < .1 || r < e.RE - .12) continue; const el = Math.atan2(b, f) / D, w = (1 - ss((r - e.RE - .3) / .45)) * (1 - ss((Math.abs(a) - 1.0) / .5)); if (w < .02) continue; const u = el > 0 ? w * (1 - ss((el - 44) / 40)) : -w * (1 - ss((-el - 36) / 30)); this.lids.push([i, s, u]); }
    this.eyeC = [v3(e.eye[0], e.eye[1], -e.eye[2]), c]; this.eyeH = hz; this.RE = e.RE;
  }
  skin() { if (!this.clip) return this.skinned(); const p = this.p; this.p = this.clipSkin(p); try { return this.skinned(); } finally { this.p = p; } }
  skinned() {
    const M_ = this.M;
    const n = this.n, nb = this.nb, m = new Float32Array(nb * 12), V = this.rest, wi = this.M.wi, ww = this.M.ww, S = this.a.slice(), mt = new THREE.Matrix4();
    for (let b = 0; b < nb; b++) { mt.makeRotationFromQuaternion(this.R[b]); const e = mt.elements, h = this.h0[b], P = this.P[b]; for (let r = 0; r < 3; r++) { m[b * 12 + r * 4] = e[r]; m[b * 12 + r * 4 + 1] = e[4 + r]; m[b * 12 + r * 4 + 2] = e[8 + r]; m[b * 12 + r * 4 + 3] = P.getComponent(r) - (e[r] * h.x + e[4 + r] * h.y + e[8 + r] * h.z); } }
    const br = this.p.breath * .20 * Math.sin(this.time * (2 * Math.PI) * (this.speed > 120 ? 1.1 : .42));
    let src = V; if (br || 1) { src = this.tmp || (this.tmp = new Float32Array(n * 3)); const md = this.pw > 0 && this.pk ? this.M.poses[this.pk].d : null, mw = md ? this.poseWeight() : 0; for (let i = 0; i < n; i++) { const q = i * 3, x = V[q], y = V[q + 1], w = Math.exp(-(((x + 25) / 6) ** 2)) * ss((24 - y) / 6) * ss((y - 11.5) / 3); src[q] = x; src[q + 1] = y - w * br * .8; src[q + 2] = V[q + 2] * (1 + w * br * .16); if (md) { src[q] += md[q] * mw; src[q + 1] += md[q + 1] * mw; src[q + 2] += md[q + 2] * mw; } } }
    this.express(src);
    for (let i = 0; i < n; i++) { const q = i * 3, x = src[q], y = src[q + 1], z = src[q + 2]; let X = 0, Y = 0, Z = 0; for (let k = i * 6; k < i * 6 + 6; k++) { const w = ww[k]; if (!w) break; const b = wi[k] * 12; X += w * (m[b] * x + m[b + 1] * y + m[b + 2] * z + m[b + 3]); Y += w * (m[b + 4] * x + m[b + 5] * y + m[b + 6] * z + m[b + 7]); Z += w * (m[b + 8] * x + m[b + 9] * y + m[b + 10] * z + m[b + 11]); } S[q] = X; S[q + 1] = Y; S[q + 2] = Z; }
    const rc = M_.reach; if (rc) for (const sd of [0, 1]) { const k = this.reach(sd ? 'R' : 'L') * (1 - (this.pw > 0 && this.pk ? this.poseWeight() : 0)); if (k < .001) continue; for (let j = 0; j < rc.v.length; j++) { if (rc.s[j] !== sd) continue; const q = rc.v[j] * 3, x = src[q], y = src[q + 1], z = src[q + 2]; for (let r = 0; r < 3; r++) { let X = 0; for (const [b, w] of rc.w[j]) { const e = b * 12 + r * 4; X += w * (m[e] * x + m[e + 1] * y + m[e + 2] * z + m[e + 3]); } S[q + r] += k * (X - S[q + r]); } } }
    const sh = M_.sit; if (sh) { const late = x => ss((x - .3) / .7), a = late(this.p.shL), b = late(this.p.shR), u = 1 - (this.pw > 0 && this.pk ? this.poseWeight() : 0); for (let j = 0; j < sh.v.length; j++) { const z = V[sh.v[j] * 3 + 2], w = u * (z < -.3 ? a : z > .3 ? b : Math.min(a, b)); (this.sat || (this.sat = new Float32Array(n)))[sh.v[j]] = w; if (w < .001) continue; const q = sh.v[j] * 3, d = j * 3, e = sh.b[j] * 12; for (let r = 0; r < 3; r++) S[q + r] += w * (m[e + r * 4] * sh.d[d] + m[e + r * 4 + 1] * sh.d[d + 1] + m[e + r * 4 + 2] * sh.d[d + 2]); } }
    const fl = M_.flat; if (fl) for (let j = 0; j < fl.v.length; j++) { const w = clamp(this.p[(V[fl.v[j] * 3 + 2] < 0 ? 'L' : 'R') + 'Ff'], 0, 1); if (w < .001) continue; const q = fl.v[j] * 3, d = j * 3, e = fl.b[j] * 12; for (let r = 0; r < 3; r++) S[q + r] += w * (m[e + r * 4] * fl.d[d] + m[e + r * 4 + 1] * fl.d[d + 1] + m[e + r * 4 + 2] * fl.d[d + 2]); }   // front paw lying flat: the heel pad comes down to the floor
    const O = this.out, g0 = this.ground(this.pos.x, this.pos.z) || 0; const free = 1 - (this.pw > 0 && this.pk ? this.poseWeight() : 0); O.set(S);   // poses fitted to a photo already have their final skin
    if (this.mush) { const sm = this.smooth(S), F = this.frames(sm), d = this.del; for (let i = 0; i < n; i++) { const q = i * 3, f = i * 9, w = free * this.mask[i] * (this.sat ? 1 - this.sat[i] : 1); if (!w) continue; const v = [0, 1, 2].map(k => sm[q + k] + d[q] * F[f + k] + d[q + 1] * F[f + 3 + k] + d[q + 2] * F[f + 6 + k] - S[q + k]), l = Math.hypot(...v), c = w / Math.sqrt(1 + (l / this.slip) ** 2); for (let k = 0; k < 3; k++) O[q + k] = S[q + k] + c * v[k]; } }
    /* small hand-overs of skin where a pose presses two parts together: offsets kept in one bone's frame, faded in with the pose */
    const fx = M_.fix; if (fx) for (const k in fx) { const f = fx[k], arm = k === 'fT' || k === 'fS', w = free * (arm ? ss(this.p.fH) : k === 'sit' ? Math.min(ss((this.p.shL - .3) / .7), ss((this.p.shR - .3) / .7)) : ss(this.p[k])); if (w < .001) continue; const tk = arm ? [ss(this.p.LFt), ss(this.p.RFt)] : 0; for (let j = 0; j < f.v.length; j++) { const q = f.v[j] * 3, d = j * 3, e = f.b[j] * 12, z = V[q + 2]; let u = w; if (arm) { const h = z < -.3 ? tk[0] : z > .3 ? tk[1] : (tk[0] + tk[1]) / 2; u *= k === 'fT' ? h : 1 - h; } for (let r = 0; r < 3; r++) O[q + r] += u * (m[e + r * 4] * f.d[d] + m[e + r * 4 + 1] * f.d[d + 1] + m[e + r * 4 + 2] * f.d[d + 2]); } }
    if (this.clip) this.clipFlesh(O);
    for (let i = 0; i < n; i++) { const q = i * 3; if (O[q + 1] > g0 + 8) continue; let g = this.ground(O[q], O[q + 2]) || 0; if (Math.abs(g - g0) > 6) g = g0; if (O[q + 1] < g - .25) O[q + 1] = g - .25; }
    return O;
  }
  /* the face, on the resting head: muscles move points, then the lids close and the eye is cut off along the lid edges */
  express(P) {
    const F = this.M.face, p = this.p; if (!F) return;
    for (const k of MUSCLES) { const w = clamp(p[k], -.2, 1.3), m = F.m[k]; if (!m || Math.abs(w) < .001) continue; for (let j = 0; j < m.v.length; j++) { const q = m.v[j] * 3; P[q] += w * m.d[j * 3]; P[q + 1] += w * m.d[j * 3 + 1]; P[q + 2] += w * m.d[j * 3 + 2]; } }
    { const w = 1 - ss(p.jy / 15 + p.snarl * 1.2), m = F.m.hide; if (w > .001) for (let j = 0; j < m.v.length; j++) { const q = m.v[j] * 3; for (let c = 0; c < 3; c++) P[q + c] += w * m.d[j * 3 + c]; } }
    const bl = this.blink > 0 ? Math.sin(Math.PI * Math.min(1, this.blink)) : 0, cl = clamp(Math.max(p.lid, bl), 0, 1);
    F.eye.forEach((e, sd) => { const s = sd ? 1 : -1, at = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2] * s], to = (i, c, w) => { P[i * 3] += (c[0] - P[i * 3]) * w; P[i * 3 + 1] += (c[1] - P[i * 3 + 1]) * w; P[i * 3 + 2] += (c[2] * s - P[i * 3 + 2]) * w; };
      e.up.forEach((i, j) => to(i, F.shut.up[j], cl)); e.low.forEach((i, j) => to(i, F.shut.low[j], cl * cl));
      const A = at(e.in), Z = at(e.out), U = [A, ...e.up.map(at), Z], L = [A, ...e.low.map(at), Z], line = (l, z) => { let j = 0; while (j < l.length - 2 && z > l[j + 1][2]) j++; const a = l[j], b = l[j + 1]; return a[1] + (b[1] - a[1]) * clamp((z - a[2]) / (b[2] - a[2]), 0, 1); };
      for (let j = 0; j < e.ball.length; j++) { const i = e.ball[j], q = i * 3, z = P[q + 2] * s, hi = line(U, z) - F.lash, lo = line(L, z) + .02, y = clamp(P[q + 1], Math.min(lo, hi), hi); P[q] = F.pl[0] - y * F.pl[1] - z * F.pl[2] + (e.pupil.includes(i) ? .1 : 0) + (F.bulge ? F.bulge[j] * (1 - cl) : 0) - .3 * cl * cl; P[q + 1] = y; } });
  }
  /* 0..1: how far the forearm lies forward along the floor (0 hanging, folded or lifted high) */
  reach(s) { const I = this.I, d = this.P[I['Carpus_' + s]].clone().sub(this.P[I['Forearm_' + s]]).applyQuaternion(this.R[I.Spine_5].clone().invert()), f = Math.atan2(d.x, -d.y) / D; return ss((f - 45) / 35) * (1 - ss((f - 102) / 22)); }
  lidSign() { if (this._ls) return this._ls; const e = this.M.eye, t = v3(...e.up).applyAxisAngle(this.eyeH, .3); return this._ls = t.dot(v3(...e.ax)) > 0 ? 1 : -1; }
  /* stand him exactly as fitted to one of the photos (cat frame: at the origin, facing +x) */
  photo(k) {
    const P = this.M.poses[k], helper = new Set(this.helpers.map(h => h[0])); this.pk = k; this.pw = 1; this.act = null; this.air = null; this.blink = 0; for (const f of FACE_KEYS) this.p[f] = 0; if (PHOTO_FACE[k]) Object.assign(this.p, PHOTO_FACE[k]); this.p.breath = 0;
    for (let i = 0; i < this.nb; i++) { const p = this.par[i]; if (helper.has(i)) continue; const q = new Q4(...P.q[i]), o = v3(...P.o[i]); if (p < 0) this.setBone(i, o, q); else this.setBone(i, o.applyQuaternion(this.R[p]).add(this.P[p]), this.R[p].clone().multiply(q)); }
    if (this.p.jy) this.R[this.I.Jaw].copy(this.R[this.I.Head]).multiply(rotZ(-this.p.jy)); this.help(); return this.skin();
  }
  play(k) { const d = Cat.ACTS[k]; if (!d) { this.act = null; return; } this.foldAt = this.p.fH > .9 ? .05 : .95; this.act = { k, def: d, t: 0 }; }
}

/* ---------- behaviours: keyed pose numbers; feet are re-planted by the foot planner, never slid ---------- */
const both = (k, v) => ({ ['L' + k]: v, ['R' + k]: v });
const keyed = (t, ks) => { let i = 0; while (i < ks.length - 1 && t >= ks[i + 1][0]) i++; return ks[i][1]; };
const SIT = { pp: -21, shL: 1, shR: 1, tw: 1, hx: 2.2, hy: -21, cy: 1.2, flex: 42, nk: 12, hd: 2, tb: 6, tc: -14, ty: -34, ts: -165, ...both('Hx', 16), ...both('Hf', 1), LHo: .38, RHo: .38, LHz: -.8, RHz: .8, ...both('Fx', -1.0), LFz: 1.3, RFz: -1.3 };
/* where the tail lies when he sits: root, round his left haunch, tip at the front paws. k, tip = how much longer the links get on the way */
const LIE_TAIL = 150;   // cm per second, the fastest any part of the tail swings while he lies down or gets up
const WRAP = { root: [-43.4, 25.4, 0], droop: 25, k: 1.8, tip: 1.3, knee: .6, path: [[-40.6, 2.0, -1.7], [-39.8, 1.5, -5.2], [-36.2, 1.4, -8.9], [-30, 1.4, -10.9], [-23, 1.4, -10.7], [-17, 1.5, -7.6]],
  lie: [[-49.4, 4.0, -2.0], [-50.0, 1.6, -6.2], [-48.6, 1.4, -10.8], [-42.6, 1.4, -13.8], [-35.6, 1.4, -14.2], [-29, 1.6, -12.6]],
  loaf: [[-50.2, 7.6, .4], [-51.4, 3.2, 2.9], [-43.8, 1.5, 11.0], [-39.0, 1.4, 13.9], [-33.0, 1.4, 14.6], [-27.4, 1.5, 13.8]],   // round his right side, as in the user's loaf pictures
  wash: [[-43.6, 1.7, 4.6], [-43.4, 1.4, 10], [-40.6, 1.4, 14.8], [-35.4, 1.4, 17], [-29, 1.4, 16.6], [-23.4, 1.5, 13.6]],
  curl: [[-49.6, 4.2, -2.6], [-50.0, 1.9, -8.6], [-46.4, 1.4, -14.6], [-39.8, 1.4, -19.0], [-32, 1.4, -21.4], [-25, 1.5, -21.6]] };   // curl: the same tail when he sleeps on his right side, round behind the thighs and along the hind paws
const TUCK = { blade: -25, shoulder: [9.7, 10.5, 5.4], elbow: [70.7, 7, 79], wrist: [-128, -10, -13], toesF: [-64, -10, 0] };   // degrees from standing. The forearm is turned palm-inward (cats manage 90 to 128 degrees, BMC Vet Res 2021, s12917-021-02767-3), so wrist and toes fold round an axis upright to the floor
const LIE = { hx: -1.9, hy: -18.4, cy: -13, flex: 8.6, pp: -8.4, haunch: .77, nk: 20, hd: 0, tw: 1, tl: 1, ts: -165, ...both('Hx', 9.1), ...both('Hf', 1), LHo: .35, RHo: .35, LHz: -.5, RHz: .5, ...both('Fx', 12.5), ...both('Ff', 1), LFz: 1.2, RFz: -1.2, LFo: .14, RFo: .14, fL: 1, lid: .5 };   // the first lying pose, still the way into the chin rest, the curl and the roll
/* the loaf, after the user's two pictures (animation/loaf): hips as high as the chest, thighs folded level beside the belly, knees by the flank, hocks and feet flat on the floor under them, tail round his right side.
   LAY has the front legs straight out, LOAF folds them in under the chest (Ft). The rounded haunches and belly come from MODEL.fix.fH, the chest from fT (paw folded) and fS (paw out). */
const LAY = { hx: -1.9, hy: -15, cy: -12.8, flex: 24, pp: -12, haunch: .77, nk: -4, hd: 0, tw: 1, tl: 1, tr: 1, ts: -165, fH: 1, ...both('Hx', 8), ...both('Hf', 1), LHo: .35, RHo: .35, LHz: -1.3, RHz: 1.3, ...both('Fx', 12.5), ...both('Ff', 1), LFz: 1.2, RFz: -1.2, LFo: .14, RFo: .14, lid: .1, browUp: .5, smile: .3 };
const LOAF = { ...LAY, ...both('Ft', 1), ...both('Fx', 8) };
const STRETCH = { smile: .6, squint: .7, browUp: .4, hx: -1.5, hy: 6, cy: -10.6, flex: -36, nk: -15, hd: 0, tb: 52, tc: 95, ts: 8, ...both('Fx', 12.2), ...both('Ff', 1), ...both('Hx', 1), lid: .4, ear: 0 };
const CURL = { hy: -16.8, cy: -17.9, flex: 88.7, roll: 70.3, hb: 1, nk: -49.8, hd: -51.4, hyaw: 11.1, hroll: 15.1, tw: 1, cu: 1, LHb: 1, RHb: 1, LFb: 1, RFb: 1, LHx: -2.8, RHx: -4.4, LHy: -0.74, RHy: 4.8, LFx: 14.7, RFx: 6.0, LFy: 10.2, RFy: 5.3, LFc: 0.59, RFc: 0.64, haunch: 0.6, LHz: 2.8, RFz: -0.82, RFo: 0.28, LHo: 0.35, LFo: 0.08, RHo: 0.18, LFz: 2.1, RHz: -2.6, lid: 1, ear: .12, breath: 1.7, stiff: .8 };
const GROOM = { ...SIT, flex: 37.87, nk: -35.7, hd: -17.51, RFx: 7.39, RFz: 1.11, hyaw: 11.08, hroll: -2.98, side: 5.57, RFb: 1, RFy: 11.97, RFc: 0.92, RFo: 0.3, twist: -2.14, fG: 1 };   // right paw held to his mouth, elbow down
const WASH = { ...SIT, pp: -20.84, shL: 0, shR: 0, tw: 1, hx: -1.41, hy: -16.96, cy: -3.95, flex: 67.47, nk: -2.85, hd: -6.39, tb: 6, tc: -14, ty: -34, ts: -165, LHx: -8.92, RHx: 13.95, LHf: 0.04, RHf: 0, LHo: 0.22, RHo: 0.75, LHz: -2.46, RHz: 14.98, LFx: -1.87, RFx: -3.06, LFz: -6.73, RFz: -4.66, tk: 1, side: 59.7, roll: -50.78, twist: -21.99, hyaw: 132.37, hroll: -42.85, haunch: 0.5, RHb: 1, RHy: 8.96, RHp: 16.76, LHb: 1, LHr: 2.88, LHy: 4.46, LHp: -8.38, hz: 1.04, yaw: -22.22, pit: 19.82, RHr: -4.55, RHw: 41.89, LHw: 20.2, LFo: 0.43, RFo: 0.79, LFw: 13.14, RFw: 33.09, pr: -32.96, fC: 1 };   // fitted to the user's two pictures (animation/leg_lick): on his left haunch, right hind leg straight up, head round to it
/* how he gets there: weight onto the left haunch and front paws set wide, then the bent leg comes up, then it straightens, then the head goes to it */
const WASH_RH = { RHb: 0, RHx: 14, RHy: 0, RHz: 3, RHf: 1, RHp: 0, RHr: 0, RHw: 0, RHo: .3 }, WASH_LH = ['LHb', 'LHx', 'LHy', 'LHz', 'LHp', 'LHr', 'LHw', 'LHo', 'LHf', 'shL'], WASH_IN = ['hx', 'hy', 'cy', 'hz', 'flex', 'side', 'twist', 'roll', 'yaw', 'pit', 'pr', 'pp'], washAt = (k, o) => { const q = { ...WASH, ...o }; for (const n of WASH_IN) if (!(o && n in o)) q[n] = lerp(SIT[n] || 0, WASH[n], k); return q; };
const calm = (t, c) => ({ hyaw: c.gz[0] * .45, hd: c.gz[1] * .4, lid: .16 + .12 * Math.sin(t * .5) });
Cat.ACTS = {
  meow: { still: 1, dur: 2.2, next: 'sit', rate: 9, pose: t => ({ ...SIT, hd: t > .5 && t < 1.5 ? 10 : 2, ...(t > .5 && t < 1.45 ? face('mew', { lid: .2 }) : {}) }) },
  sit: { still: 1, rate: 5, pose: (t, c) => ({ ...SIT, hyaw: c.gz[0] * .9, hd: 2 + c.gz[1] * .7, hroll: c.gz[0] * .08, ts: -150 + 10 * Math.sin(t * 1.1) }) },
  /* down onto his belly with the front legs out, then for the loaf one paw goes under after the other */
  lay: { still: 1, rate: 4.5, pose: (t, c) => ({ ...LAY, ...calm(t, c) }) },
  /* getting up: the paws come out from under him first */
  getup: { still: 1, dur: .45, rate: 9, pose: (t, c) => ({ ...LAY, ...calm(t, c) }) },
  loaf: { still: 1, rate: 4.5, pose: (t, c) => ({ ...LAY, ...(t > c.foldAt ? { LFt: 1, LFx: 8 } : {}), ...(t > c.foldAt + .45 ? { RFt: 1, RFx: 8 } : {}), ...calm(t, c) }) },
  /* down into the bow, hold, push the chest up over the paws, step them back, then lean forward and round the back */
  stretch: { still: 1, dur: 5.8, rate: 5, pose: t => t < 3 ? STRETCH : t < 3.55 ? { ...STRETCH, hx: 1, hy: 2, cy: -4.5, flex: 0, nk: -14, tb: 30, ...both('Fx', 10), ...both('Ff', 0) } : t < 5.2 ? { hx: 4, hy: 1.5, cy: 1.5, flex: 34, nk: -8, hd: -8, tb: -50, tc: 70, ...both('Fx', 1), ...both('Hx', 1), lid: .7 } : {} },
  groom: { still: 1, dur: 7.5, next: 'sit', rate: 7, pose: t => { const s = Math.sin(t * 9.5), up = t > .3 && t < 6.7, dn = t > .55 && t < 6.9; return { ...(up ? GROOM : SIT), ...(dn ? { nk: GROOM.nk + 2 * s, hd: GROOM.hd + 4 * s, hyaw: GROOM.hyaw, hroll: GROOM.hroll, lid: .6, squint: .4, jy: 10 + 4 * s, tongue: 1.35 + .6 * s, tUp: .4 * s } : { nk: 10, hd: 0, hyaw: 0, hroll: 0, lid: .2 }) }; } },
  swipe: { still: 1, dur: 3.4, rate: 11, pose: t => { const k = (t - .7) % .62, hit = t > .7 && t < 2.6, h = hit && k < .2; return { hy: -4, cy: -1.5, hx: -1.5, flex: 6, nk: 4, hd: -2, hyaw: 6, tb: -14, tc: 40, ts: 30 * Math.sin(t * 6), ear: .1, browDown: .5, wide: .7, ...(h ? { jy: 7, snarl: .35 } : {}), ...both('Hf', .25), ...(t > .4 && t < 2.7 ? { RFb: .0, RFy: h ? 27 : 23, RFx: h ? 21 : 15, RFz: h ? 2 : 3, RFc: h ? -.25 : .7 } : {}) }; } },
  pounce: { still: 1, dur: 2.2, rate: 8, pose: (t, c, o) => { const w = Math.sin(t * 15) * ss((t - .8) * 2); if (t > 2.1) c.jump(62, c.ground(c.pos.x + 62 * Math.cos(c.head), c.pos.z - 62 * Math.sin(c.head))); return { hy: .5, cy: -14.5, hx: -2, hz: .9 * w, roll: 3 * w, side: 5 * w, yaw: 2 * w, flex: -10, nk: 6, hd: 4, tb: -48, tc: 34, ts: 38 * Math.sin(t * 7), ear: .05, lid: 0, browDown: .55, wide: .7, ...both('Hf', .2), ...both('Hx', 1), ...both('Fx', 8), ...both('Ff', .7), LFo: .5, RFo: .5 }; } },
  clean: { still: 1, dur: 9.8, next: 'sit', rate: 7, pose: t => {
    const end = 9.8 - t, up = { nk: 4, hd: 0, hyaw: 24, hroll: 0 }, back = { tw: 0, tk: 0, ts: 0, ty: 0, tb: -20, tc: 10 }, left = {}; for (const n of WASH_LH) left[n] = SIT[n] || 0;
    if (t < .15 || end < .7) return SIT;
    if (t < .75) return washAt(0.09, { ...up, ...left, ...back, ...WASH_RH, RHx: 17.61, RHz: 6.79, hyaw: 8, fC: 0.43, haunch: 0.58, shR: 1, RHo: 0.55 });                       // front paws step out to the left
    if (end < 1.6) return washAt(0.09, { ...up, ...left, ...back, ...WASH_RH, RHx: 17.61, RHz: 6.79, hyaw: 8, fC: 0.43, haunch: 0.58, shR: 1, RFx: SIT.RFx, RFz: SIT.RFz, RHo: 0.55 });
    if (t < 1.2 || end < 2.2) return washAt(0.63, { ...up, ...back, ...WASH_RH, tk: 1, fC: 0.72, hy: -19.81, LHx: 0.75, LHy: 10.03, LHz: -0.9, LHp: -25.13, LHo: 0.45, RHx: 26.08, RHz: 5.68, RHo: 0.58 });        // left hind leg folds in under him, the hip goes down on it
    if (t < 1.65 || end < 2.65) return washAt(0.88, { ...up, RHx: 15.43, RHy: 6.42, RHz: 11.1, RHp: 21.37, RHr: 13.38, RHw: 4.71, fC: 0.54, LHx: 0.02, LHy: 8.76, LHz: -1.95, RHo: 0.76 });       // right hind leg up, still bent
    if (t < 2.1 || end < 3.1) return { ...WASH, ...up, hyaw: 50 };                                                                                         // straight up
    const s = Math.sin(t * 8); return { ...WASH, nk: WASH.nk + 3 * s, hd: WASH.hd + 4 * s, lid: .35, jy: 10 + 4 * s, tongue: 1.35 + .6 * s, tUp: .4 * s }; } },
  chin: { still: 1, rate: 3, pose: (t, c) => ({ ...LIE, fL: 0, hy: -15.6, cy: -15.8, flex: 8, nk: -62, hd: 30, hyaw: c.gz[0] * .2, tb: -34, tc: -10, ...both('Fx', 12), LFz: -.5, RFz: .5, LFo: 0, RFo: 0, splay: 14, earY: 8, lid: .55 + .3 * Math.sin(t * .4) }) },
  hiss: { still: 1, dur: 3.2, rate: 9, pose: t => ({ ...(t > .15 && t < 2.7 ? face('angry', { jy: 26 }) : { browDown: .6, splay: 30, earY: 20 }), hx: -5, hy: -8.5, cy: -6.5, flex: 24, side: 6, yaw: 4, nk: -10, hd: -4, hyaw: 10, tb: -16, tc: 30, ts: 30 * Math.sin(t * 9), ...both('Hf', .5), ...both('Hx', 3), LFx: 3, LFo: .7, RFo: .6, ...(t > .25 && t < 2.6 ? { RFy: 7.5, RFx: 7, RFc: .5 } : {}) }) },
  /* down into the loaf, over onto his right side, then nose and hind paws come together and the upper paws drop in front of him */
  sleep: { still: 1, rate: 3.2, pose: t => t < 1 ? LIE : CURL },
  /* over his shoulder onto his side, across his back and up on the other side. The body comes from model.roll, worked out from his weight (animation/roll); here are only his face and where it ends */
  roll: { still: 1, clip: 1, dur: 5.58, next: 'lay', rate: 5, pose: t => {
    const slow = Math.max(0, Math.sin((t - 1.9) * 3.1)), f = t < .15 ? {} : t < .95 ? { squint: .3, lid: .15 } : t < 1.25 ? { squint: 1, lid: .7, smile: .3 } : t < 1.9 ? { smile: .6, squint: .5, lid: .25 } : t < 4 ? { smile: 1, squint: .7, browUp: .4, lid: .2 + .6 * slow * slow } : t < 4.9 ? { wide: .35, browUp: .3, smile: .3 } : { lid: .1, browUp: .5, smile: .3 };
    return t < .25 ? f : { ...LAY, lid: 0, browUp: 0, smile: 0, ...f }; } }
};
Cat.FACES = FACES; Cat.TONGUE = ['tongue', 'tUp', 'tSide', 'tCup']; Cat.MUSCLES = MUSCLES; Cat.REIN = REIN; Cat.LIMITS = LIMITS; Cat.REST = REST; Cat.SIT = SIT; Cat.LOAF = LOAF; Cat.LAY = LAY; Cat.LIE = LIE; Cat.TUCK = TUCK; Cat.WRAP = WRAP; Cat.GROOM = GROOM; Cat.WASH = WASH; Cat.LEGS = LEGS; Cat.gaitAt = gaitAt; return Cat;
});
