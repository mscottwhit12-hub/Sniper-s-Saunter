/* Sniper jumps up onto a ledge as tall as he is.
   Everything about the movement is data (CLIP): time keys for the body and for each paw. bake() turns it into frames with the same rig, joint limits and skin as every other movement.
   Units: cm, seconds, degrees. x = toward the ledge, y = up, z = his right. */
(function (root, make) { if (typeof module === 'object') module.exports = make(require('./three.min.js')); else root.SniperJumpUp = make(root.THREE); })(this, function (THREE) {
const LEDGE = { x: 34, h: 39 };
/* moments: names used on the timeline */
const CLIP = {
  name: 'jump-up', ledge: LEDGE, dur: 4.3, smooth: .028,
  marks: [[0, 'Look'], [.5, 'Gather'], [1.6, 'Push'], [1.95, 'In the air'], [2.18, 'Front paws'], [2.46, 'Hind paws'], [2.58, 'Reach out'], [2.95, 'Stand']],
  /* the hind-leg drive: starts once the chest is up, and speeds up until the arc starts */
  push: { t: 1.69, x: 1.4, y: 13.7, v: [20, 34] },
  /* the arc of his centre of mass, from just before the last hind paw leaves (t0) to just after the first front paw lands (t1). Nothing but the pull g acts on it, so he can only slow down on the way up. Earth is 981; less = more hang */
  flight: { t0: 1.86, t1: 2.2, from: [8.3, 24], to: [26, 51], g: 350 },
  body: {
    x: [[0, 0], [.5, .4], [1.0, .2], [1.4, -.8], [1.6, .4]], y: [[0, 24.1], [.4, 24.3], [.75, 21.5], [1.15, 13.8], [1.45, 10.8], [1.6, 12]],
    xEnd: [[2.34, 32.2], [2.48, 37], [2.64, 42], [2.84, 46.2], [3.15, 48.8], [3.7, 50], [4.3, 50]], yEnd: [[2.34, 53], [2.48, 54.2], [2.64, 53.6], [2.84, 52.4], [3.05, 54], [3.45, 60.4], [3.9, 63.1], [4.3, 63.1]],
    pitch: [[0, 2.8], [.5, 5], [1.15, 6], [1.45, 9], [1.62, 16], [1.77, 30], [1.93, 46], [2.05, 41], [2.2, 24], [2.36, 8], [2.5, -3], [2.66, -2], [2.86, 2], [3.2, 4], [3.7, 2.8]],
    flex: [[0, 0], [.6, 8], [1.15, 48], [1.45, 60], [1.7, 30], [1.93, -8], [2.05, -8], [2.2, 14], [2.36, 44], [2.5, 60], [2.64, 50], [2.82, 26], [3.05, 20], [3.6, 0]],
    side: [[0, 0], [.7, 3], [1.4, -4], [1.8, 0], [2.04, 8], [2.24, 5], [2.48, -6], [2.9, -3], [3.6, 0]],
    yaw: [[0, 0], [1.2, 2], [1.75, 3], [2.04, -2], [2.36, -4], [2.9, -1], [3.6, 0]], roll: [[0, 0], [.8, 2], [1.4, -2], [1.8, 2], [2.06, 6], [2.36, -3], [2.75, 1.5], [3.5, 0]], twist: [[0, 0], [1.4, 3], [1.8, -8], [2.1, 7], [2.46, 4], [3, 0]], hz: [[0, 0], [.75, .7], [1.15, -.5], [1.4, .5], [1.7, 0], [2.5, -.6], [2.9, .4], [3.6, 0]],
    pp: [[0, 0], [1.2, -14], [1.5, -16], [1.8, 0], [2.2, 0], [2.5, -14], [3.4, 0]], scap: [[0, 0], [1.3, 1], [1.65, 0], [2.2, 0], [2.4, .8], [3.4, 0]],
    nk: [[0, 3], [.4, 10], [.8, -6], [1.2, -16], [1.42, -8], [1.7, 14], [1.95, 22], [2.12, 2], [2.28, -16], [2.5, -26], [2.85, -18], [3.4, 0], [4, 3]],
    hd: [[0, 0], [.4, 22], [.8, 28], [1.2, 34], [1.32, 28], [1.46, 35], [1.75, 30], [1.95, 14], [2.1, -8], [2.25, -18], [2.5, -10], [2.9, -2], [3.3, 4], [4, 0]],
    hyaw: [[0, -6], [.5, 0], [1.6, 0], [2.2, 3], [2.7, 4], [3.3, 12], [4.1, 8]], hroll: [[0, 0], [1.2, -3], [1.9, 2], [2.2, -3], [2.8, 0]],
    tb: [[0, -52], [.8, -46], [1.4, -34], [1.75, -30], [2.0, -44], [2.2, -8], [2.44, 34], [2.7, 40], [3.25, -10], [4.05, -52]], tc: [[0, 92], [1.3, 62], [1.9, 40], [2.2, 46], [2.55, 56], [3.25, 84], [4.05, 92]],
    ty: [[0, 0], [1.2, -5], [1.8, 4], [2.1, -9], [2.46, 7], [3, -3], [3.8, 0]], ts: [[0, 6], [.7, -14], [1.1, 16], [1.42, -16], [1.8, 0], [2.1, -20], [2.46, 22], [3, -10], [4, 4]],
    ear: [[0, 0], [1.7, 0], [2.0, .14], [2.3, .1], [2.8, 0]], wide: [[0, 0], [.5, .5], [2.3, .5], [3.1, 0]]
  },
  /* paws. x, y, z = a spot on the ground or the ledge. from = hanging from the shoulder or hip: [forward, up, outward]. c = how far the paw is folded, a = how far it turns with the body, hop = how high a step lifts */
  paws: {
    RF: [{ t: 0, x: 11.8, z: 3.1 }, { t: .30, x: 11.8, z: 3.1 }, { t: .54, x: 13.8, z: 3.3 }, { t: 1.58, x: 13.8, z: 3.3 }, { t: 1.74, from: [6, -13, 0], c: .7, a: .3 }, { t: 1.9, from: [3, -4, 0], c: .85, a: .6 }, { t: 2.06, from: [8, -5, 0], c: .5, a: .4 }, { t: 2.24, x: 40, z: 3.0 }, { t: 2.56, x: 40, z: 3.0 }, { t: 2.79, x: 60.2, z: 3.2, hop: 4 }],
    LF: [{ t: 0, x: 11.8, z: -3.1 }, { t: 1.65, x: 11.8, z: -3.1 }, { t: 1.8, from: [5, -13, 0], c: .8, a: .3 }, { t: 1.93, from: [5, -4, 0], c: .85, a: .6 }, { t: 2.06, from: [12.5, -5.5, 0], c: .3, a: .4 }, { t: 2.18, x: 42.5, z: -3.3 }, { t: 2.66, x: 42.5, z: -3.3 }, { t: 2.9, x: 62, z: -3.1, hop: 4 }],
    LH: [{ t: 0, x: -13.2, z: -5.1 }, { t: .62, x: -13.2, z: -5.1 }, { t: .86, x: -1, z: -4.6 }, { t: 1.915, x: -1, z: -4.6 }, { t: 1.995, from: [-6.5, -21, 0], c: .05, a: .2 }, { t: 2.07, from: [-8.5, -17.5, 0], c: .15, a: .3 }, { t: 2.17, from: [-9, -14, 0], c: .4, a: .5 }, { t: 2.31, from: [-1, -11.5, 0], c: .7, a: .4 }, { t: 2.42, from: [6, -10.5, 0], c: .6, a: .2 }, { t: 2.53, x: 38.2, z: -4.8 }],
    RH: [{ t: 0, x: -13.2, z: 5.1 }, { t: .88, x: -13.2, z: 5.1 }, { t: 1.12, x: -4, z: 4.8 }, { t: 1.88, x: -4, z: 4.8 }, { t: 1.96, from: [-7, -20, 0], c: .1, a: .2 }, { t: 2.03, from: [-8, -16.5, 0], c: .2, a: .3 }, { t: 2.11, from: [-8, -14, 0], c: .45, a: .5 }, { t: 2.24, from: [-1, -12, 0], c: .75, a: .4 }, { t: 2.35, from: [6, -10.5, 0], c: .6, a: .2 }, { t: 2.46, x: 36.8, z: 4.8 }]
  }
};
/* jumping down from the same ledge. He faces the other way: x runs from the ledge out over the edge. */
const DOWN = {
  name: 'jump-down', ledge: { x: 16, h: 39, side: -1 }, dur: 4, smooth: .028,
  marks: [[0, 'Look down'], [.56, 'Step up'], [1.45, 'Perch'], [1.7, 'Lower'], [2.06, 'In the air'], [2.28, 'Front paws'], [2.52, 'Hind paws'], [2.57, 'Reach out'], [2.9, 'Stand']],
  push: { t: 1.8, x: 14.5, y: 53.4, v: [42, 0] },
  flight: { t0: 2.03, t1: 2.3, from: [28.5, 50], to: [49.5, 29.5], g: 600 },
  body: {
    x: [[0, 0], [.5, .8], [.8, 2.4], [1.1, 5], [1.35, 7.4], [1.6, 9]], y: [[0, 63.1], [.4, 63], [.8, 60.6], [1.1, 57], [1.4, 53.6], [1.6, 53]],
    xEnd: [[2.42, 57], [2.54, 62], [2.66, 65.4], [2.9, 66.8], [3.5, 67], [4, 67]], yEnd: [[2.4, 20.6], [2.5, 17.8], [2.64, 17], [2.8, 18.4], [3.15, 23.2], [3.5, 24.1], [4, 24.1]],
    pitch: [[0, 2.8], [0.5, 0], [0.9, -5], [1.65, -9], [1.8, -17], [1.95, -32], [2.08, -45], [2.2, -51], [2.3, -47], [2.42, -29], [2.54, -10], [2.66, 0], [3, 4], [3.5, 2.8]],
    flex: [[0, 0], [0.6, 6], [1.65, 26], [1.85, 18], [2.05, -6], [2.18, -6], [2.3, 10], [2.44, 40], [2.56, 54], [2.7, 40], [2.95, 16], [3.5, 0]],
    side: [[0, 0], [0.7, -3], [1.7, 4], [2.1, -7], [2.3, -4], [2.55, 5], [3, 2], [3.5, 0]], yaw: [[0, 0], [1, -2], [2.1, 2], [2.45, 3], [2.9, 1], [3.5, 0]], roll: [[0, 0], [0.75, -2], [1.05, 2], [1.85, -2], [2.15, -5], [2.45, 3], [2.8, -1], [3.4, 0]], twist: [[0, 0], [1.7, 4], [2.1, -6], [2.5, -3], [3, 0]], hz: [[0, 0], [0.85, -.6], [1.1, .6], [1.9, 0], [2.55, .5], [3.3, 0]],
    pp: [[0, 0], [1.1, -6], [2, 0], [2.3, 0], [2.55, -12], [3.3, 0]], scap: [[0, 0], [1, .8], [1.9, 0], [2.3, 0], [2.45, 1], [3.3, 0]],
    nk: [[0, 3], [0.35, -14], [0.8, -30], [1.65, -38], [1.9, -44], [2.1, -34], [2.3, -12], [2.5, -6], [2.7, -16], [3.2, 0], [3.8, 3]], hd: [[0, 0], [0.35, -24], [0.6, -34], [0.9, -30], [1.65, -38], [1.9, -36], [2.1, -26], [2.3, -8], [2.55, 4], [2.9, 2], [3.7, 0]],
    hyaw: [[0, 6], [0.4, -5], [0.75, 6], [1.7, 0], [2.4, -3], [3.1, -10], [3.8, -7]], hroll: [[0, 0], [0.75, 3], [1.7, 0], [2.2, 3], [2.7, 0]],
    tb: [[0, -52], [0.6, -38], [1.1, -14], [1.9, 26], [2.15, 40], [2.35, 34], [2.55, 8], [2.9, -26], [3.7, -52]], tc: [[0, 92], [0.8, 70], [1.9, 30], [2.2, 34], [2.5, 58], [3, 84], [3.7, 92]],
    ty: [[0, 0], [1, 5], [2, -5], [2.3, 9], [2.6, -7], [3.1, 3], [3.7, 0]], ts: [[0, -6], [0.6, 18], [1.1, -20], [2, 14], [2.35, -20], [2.7, 16], [3.2, -8], [3.9, -4]],
    ear: [[0, 0], [1.9, 0], [2.2, .12], [2.6, 0]], wide: [[0, 0], [0.4, .5], [2.4, .5], [3.1, 0]]
  },
  paws: {
    RF: [{ t: 0, x: 11.8, z: 3.1 }, { t: 1.7, x: 11.8, z: 3.1 }, { t: 1.84, from: [7.5, -9, 0], c: .6, a: .2 }, { t: 1.98, from: [11, -13, 0], c: .3, a: .3 }, { t: 2.14, from: [10, -16, 0], c: .15, a: .3 }, { t: 2.34, x: 62.5, z: 3.2 }, { t: 2.5, x: 62.5, z: 3.2 }, { t: 2.63, x: 77.5, z: 3.2, hop: 3 }],
    LF: [{ t: 0, x: 11.8, z: -3.1 }, { t: 1.78, x: 11.8, z: -3.1 }, { t: 1.91, from: [7, -10, 0], c: .6, a: .2 }, { t: 2.02, from: [12, -13, 0], c: .2, a: .3 }, { t: 2.14, from: [10, -17, 0], c: .05, a: .2 }, { t: 2.28, x: 59, z: -3.2 }, { t: 2.56, x: 59, z: -3.2 }, { t: 2.71, x: 79, z: -3.1, hop: 3 }],
    LH: [{ t: 0, x: -13.2, z: -5.1 }, { t: .56, x: -13.2, z: -5.1 }, { t: .8, x: -2.5, z: -4.8 }, { t: 1.02, x: -2.5, z: -4.8 }, { t: 1.24, x: 8.6, z: -4.7 }, { t: 2.05, x: 8.6, z: -4.7 }, { t: 2.14, from: [-14, -9, 0], c: .15, a: .5 }, { t: 2.22, from: [-13, -5, 0], c: .4, a: .6 }, { t: 2.34, from: [-9, -9, 0], c: .6, a: .5 }, { t: 2.45, from: [2, -12, 0], c: .5, a: .2 }, { t: 2.58, x: 54.5, z: -4.9 }],
    RH: [{ t: 0, x: -13.2, z: 5.1 }, { t: .78, x: -13.2, z: 5.1 }, { t: 1.03, x: 2, z: 4.8 }, { t: 1.24, x: 2, z: 4.8 }, { t: 1.42, x: 7, z: 4.8 }, { t: 2.01, x: 7, z: 4.8 }, { t: 2.1, from: [-14, -9, 0], c: .15, a: .5 }, { t: 2.19, from: [-13, -5, 0], c: .45, a: .6 }, { t: 2.3, from: [-9, -9, 0], c: .65, a: .5 }, { t: 2.41, from: [2, -12, 0], c: .5, a: .2 }, { t: 2.52, x: 52, z: 4.9 }]
  }
};
/* how the tail bends. The first tail bone sits about 4 cm behind his rump, so bending there leaves a straight stub. root = where the bend starts now, at the rump itself, and first = the share of lift and swing taken there;
   base = what the first three joints add; curl = spread evenly along the rest */
const TAIL = { root: [-43.4, 26.2, 0], first: .55, base: [.25, .13, .07], curl: [.05, .08, .09, .09, .09, .09, .09, .09, .09, .08, .08, .08] };
/* smooth curve through [time, value] keys: no overshoot, eases to a stop wherever two keys are equal */
function key(K, t) { const n = K.length; if (t <= K[0][0]) return K[0][1]; if (t >= K[n - 1][0]) return K[n - 1][1]; let i = 0; while (t > K[i + 1][0]) i++; const [t0, a] = K[i], [t1, b] = K[i + 1], h = t1 - t0, u = (t - t0) / h; const m = j => { if (j <= 0 || j >= n - 1) return 0; const h0 = K[j][0] - K[j - 1][0], h1 = K[j + 1][0] - K[j][0], p = (K[j][1] - K[j - 1][1]) / h0, q = (K[j + 1][1] - K[j][1]) / h1; if (p * q <= 0) return 0; const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; return (w1 + w2) / (w1 / p + w2 / q); }; return (1 + 2 * u) * (1 - u) * (1 - u) * a + u * (1 - u) * (1 - u) * h * m(i) + u * u * (3 - 2 * u) * b + u * u * (u - 1) * h * m(i + 1); }
const gauss = (f, t, s) => { if (!s) return f(t); let a = 0, w = 0; for (let i = -6; i <= 6; i++) { const g = Math.exp(-i * i / 8); a += g * f(t + i * s / 2); w += g; } return a / w; };
const DIRECT = ['side', 'yaw', 'roll', 'twist', 'hz', 'pp', 'scap', 'nk', 'hd', 'hyaw', 'hroll', 'tb', 'tc', 'ty', 'ts', 'ear', 'wide', 'flex'];
/* full key lists for the body path: ground part, true arc, ledge part */
function path(C) { if (!C.flight) return { x: C.body.x, y: C.body.y, vx: 0, vy: 0 }; const f = C.flight, T = f.t1 - f.t0, vx = (f.to[0] - f.from[0]) / T, vy = (f.to[1] - f.from[1] + .5 * f.g * T * T) / T, x = C.body.x.slice(), y = C.body.y.slice(), g = C.push; let U = f.t0 - g.t; /* the push runs into the arc with matching place, speed and pull, so its force has already faded out before the arc starts */ const q5 = (a, va, b, vb, ab, u) => { const u3 = u * u * u, u4 = u3 * u, u5 = u4 * u; return a * (1 - 10 * u3 + 15 * u4 - 6 * u5) + va * U * (u - 6 * u3 + 8 * u4 - 3 * u5) + b * (10 * u3 - 15 * u4 + 6 * u5) + vb * U * (-4 * u3 + 7 * u4 - 3 * u5) + ab * U * U * (.5 * u3 - u4 + .5 * u5); }; for (const q of [0, 1]) { const t0 = q && g.ty || g.t; U = f.t0 - t0; for (let i = 0; i < 16; i++) { const u = i / 16; q ? y.push([t0 + U * u, q5(g.y, g.v[1], f.from[1], vy, -f.g, u)]) : x.push([t0 + U * u, q5(g.x, g.v[0], f.from[0], vx, 0, u)]); } }   /* ty: upward push may start later than the forward one */ for (let i = 0; i <= 10; i++) { const u = T * i / 10; x.push([f.t0 + u, f.from[0] + vx * u]); y.push([f.t0 + u, f.from[1] + vy * u - .5 * f.g * u * u]); } if (C.land) { const l = C.land, U = l.t - f.t1, a = [f.to[0], f.to[1]], v0 = [vx, vy - f.g * T], b = [l.x, l.y]; for (let i = 1; i <= 16; i++) { const u = i / 16, u3 = u * u * u, u4 = u3 * u, u5 = u4 * u, [X, Y] = [0, 1].map(q => a[q] * (1 - 10 * u3 + 15 * u4 - 6 * u5) + v0[q] * U * (u - 6 * u3 + 8 * u4 - 3 * u5) - (q ? f.g : 0) * U * U * (.5 * u * u - 1.5 * u3 + 1.5 * u4 - .5 * u5) + b[q] * (10 * u3 - 15 * u4 + 6 * u5) + l.v[q] * U * (-4 * u3 + 7 * u4 - 3 * u5)); x.push([f.t1 + U * u, X]); y.push([f.t1 + U * u, Y]); } }   // the landing takes the arc over with its own speed and pull and brakes it evenly
  return { x: x.concat(C.body.xEnd), y: y.concat(C.body.yEnd), vx, vy }; }
/* step() poses the cat at time t; call it with rising t */
function player(cat, C, fix) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), D = Math.PI / 180, AY = V(0, 1, 0), AZ = V(0, 0, 1), I = cat.I, L = C.ledge, P = path(C), s = C.smooth, at = (K, t) => gauss(q => key(K, q), t, s);
  const ground = C.ground || ((x, z) => (x - L.x) * (L.side || 1) > 0 ? L.h : 0); const level = C.level || ground; cat.tailBend = TAIL; cat.ground = ground; cat.level = level; cat.head = 0; cat.gw = 0; cat.speed = 0; cat.act = null; cat.blink = 0; cat.earA = [0, 0]; const rest = { ...cat.p };
  /* length and lean of the straight line from hip to chest for a given roundness */
  function body(t) {
    const p = Object.assign(cat.p, { }), b = C.body; for (const k of DIRECT) p[k] = at(b[k], t); for (const k in C.extra) p[k] = at(C.extra[k], t);
    const e = fix ? fix(t) : [0, 0, 0], x = at(P.x, t) + e[0], y = at(P.y, t) + e[1], pt = at(b.pitch, t) + (e[2] || 0), len = 28.2 * (1 - Math.pow(p.flex / 95, 2) * .16), dy = len * Math.sin(pt * D); cat.pos.set(x, 0, 0); if (e[3]) p.hz += e[3];
    p.hy = y - dy / 2 - cat.h0[I.Hips].y; p.cy = y + dy / 2 - cat.t0[I.Spine_6].y; p.breath = 1; p.stiff = 1.25;
    const load = k => k; p.fJ = 0; p.fK = 0; return p;
  }
  const joint = l => { const F = cat.foot[l], b = F.F ? I.Spine_5 : I.Hips; return cat.at(b, cat.h0[F.id[1]]); };
  /* hanging keys become fixed points in space once, from where the body is at that moment */
  const tracks = {}; cat.air = { y0: 0 }; cat.jyNow = 0; cat.gh = cat.gc = 0;
  for (const l of ['LH', 'RH', 'LF', 'RF']) { const F = cat.foot[l], T = { x: [], y: [], z: [], c: [], a: [] }; for (const k of C.paws[l]) { let q; if (k.at) q = [k.at[0], k.at[1] + F.home.y, k.z]; else if (k.from) { body(k.t); cat.solve(0); const j = joint(l); q = [j.x + k.from[0], j.y + k.from[1], j.z + F.s * k.from[2]]; q[2] = F.s * Math.max(1.8, F.s * q[2]); if (C.whole) q[1] = Math.max(q[1], ground(q[0], q[2]) + F.home.y + 1.5); } else q = [k.x, level(k.x, k.z) + F.home.y, k.z]; T.x.push([k.t, q[0]]); T.y.push([k.t, q[1]]); T.z.push([k.t, q[2]]); T.c.push([k.t, k.c || 0]); T.a.push([k.t, k.a || 0]); }
    /* a short step on the flat gets a little lift */
    T.hop = []; const K = C.paws[l]; for (let i = 1; i < K.length; i++) if (!K[i].from && !K[i - 1].from && K[i].x !== K[i - 1].x) T.hop.push([K[i - 1].t, K[i].t, K[i].hop || (F.F ? 2.6 : 2.2)]); tracks[l] = T; }
  cat.tail = null; for (const l in cat.foot) cat.foot[l].q = null; let last = null;
  function step(t) {
    const dt = last === null ? 0 : t - last; last = t; cat.time = t; body(t);
    for (const l in tracks) { const F = cat.foot[l], T = tracks[l], g = K => gauss(q => key(K, q), t, .008); F.mode = 'plant'; F.yaw = 0; let y = g(T.y), c = g(T.c); for (const [a, b, h] of T.hop) if (t > a && t < b) { const u = (t - a) / (b - a), k = Math.sin(Math.PI * Math.pow(u, .85)); y += h * k * k; c = Math.max(c, .6 * k * k); } F.pos.set(g(T.x), y, g(T.z)); F.curl = c; F.att = g(T.a); }
    for (const l in cat.foot) cat.foot[l].q = null;   // no speed cap here: bake() evens the legs out over time instead, which leaves no lag
    cat.solve(dt); if (C.arm) { let on = 0; for (const l in C.arm) on = raised(cat, l, C.arm[l], t, at) || on; if (on) cat.help(); } return cat;
  }
  return { step, tracks, body, dur: C.dur, path: P, ground };
}
/* C.arm: a front leg raised to strike. The ordinary solver looks for the best leg anew at every moment; that serves a leg that stands or steps, but with the paw up beside the head it jumps from one answer to another.
   Here all ten turns of the leg (shoulder blade, shoulder, elbow, wrist, toes) are found together: paw on its path, sole and toes facing as drawn, every joint inside its range, and otherwise as near as can be to
   the leg drawn in `like` = [time, blade, shoulder bend, out, twist, elbow bend, twist, wrist bend, sideways, twist, toes]. The same answer wherever he starts from, so it cannot jump. n = how much it counts against the ordinary solver. */
const ARM = [['blade', 7], ['f', 26, 0], ['a', 14, 0], ['t', 14, 0], ['f', 26, 1], ['t', 11, 1], ['f', 24, 2], ['a', 8, 2], ['t', 9, 2], ['f', 26, 3]];
/* A.palm = { joint number in ARM: extra degrees }: lets forearm and wrist turn the pads further inward than a standing leg may */
function raised(cat, l, A, t, at) {
  const n = at(A.n, t); if (n < .001) return 0; const F = cat.foot[l], s = F.s, I = cat.I, D = Math.PI / 180, V = (x, y, z) => new THREE.Vector3(x, y, z), ch = cat.chainOf(F), is = F.id[0], Rc = cat.R[I.Spine_5], S = cat.P[is].clone(), ax = V(0, 0, 1), dir = K => V(...[1, 2, 3].map(i => at(K.map(k => [k[0], k[i]]), t))).normalize();
  const goal = F.pos, sole = dir(A.sole), toes = dir(A.toes), like = ARM.map((_, i) => at(A.like.map(k => [k[0], k[i + 1]]), t)), old = [is, ...ch.map(j => j.i)].map((b, i) => cat.R[i ? ch[i - 1].p : I.Spine_5].clone().invert().multiply(cat.R[b]));
  const range = (i, x) => { if (!i) return [-34, 24]; const [m, , j] = ARM[i], f = x[[1, 4, 6, 9][j]]; return j === 3 ? [-65, 100] : m === 'f' ? cat.bendRange(F, j, j ? 0 : x[2]) : wide(i, cat.room(ch[j], f)[m]); }, wide = (i, r) => { const e = A.palm && A.palm[i]; return e ? [r[0], r[1] + e] : r; };
  const pose = x => { const R = [Rc.clone().multiply(new THREE.Quaternion().setFromAxisAngle(ax, x[0] * D))], P = [cat.h0[ch[0].i].clone().sub(cat.h0[is]).applyQuaternion(R[0]).add(S)], q = [{ f: x[1], a: x[2], t: x[3] }, { f: x[4], a: 0, t: x[5] }, { f: x[6], a: x[7], t: x[8] }, { f: x[9], a: 0, t: 0 }]; ch.forEach((j, i) => { R.push(R[i].clone().multiply(cat.turnTo(j, q[i], s))); if (i < 3) P.push(P[i].clone().addScaledVector(j.u.clone().applyQuaternion(R[i + 1]), j.len)); }); return { R, P }; };
  const miss = x => { const { R, P } = pose(x), a = V(0, -1, 0).applyQuaternion(R[4]).sub(sole), b = V(1, 0, 0).applyQuaternion(R[4]).sub(toes), p = P[3].sub(goal); return [p.x * 6, p.y * 6, p.z * 6, a.x * 1.1, a.y * 1.1, a.z * 1.1, b.x * .6, b.y * .6, b.z * .6, ...x.map((v, i) => (v - like[i]) / ARM[i][1] * .8)]; };
  /* damped least squares, only ever downhill; a joint that has come to its stop is left there and the others make up for it */
  const hold = x => { for (let q = 0; q < 2; q++) x.forEach((v, i) => { const [a, b] = range(i, x); x[i] = Math.max(a, Math.min(b, v)); }); return x; }, sum = e => e.reduce((q, v) => q + v * v, 0);
  const solve = (J, e, free, mu) => { const m = free.length, N = free.map((r, i) => [...free.map((c, j) => J[r].reduce((q, v, z) => q + v * J[c][z], 0) + (i === j ? mu : 0)), -J[r].reduce((q, v, z) => q + v * e[z], 0)]); for (let i = 0; i < m; i++) for (let r = 0; r < m; r++) if (r !== i) { const f = N[r][i] / N[i][i]; for (let c = i; c <= m; c++) N[r][c] -= f * N[i][c]; } return N.map((q, i) => q[m] / q[i]); };
  let x = hold(like.slice()), e = miss(x), c0 = sum(e), mu = .02;
  for (let k = 0; k < 40; k++) { const J = x.map((_, i) => { const y = x.slice(); y[i] += .1; return miss(y).map((v, m) => (v - e[m]) * 10); }), lim = x.map((_, i) => range(i, x)); let done = true;
    for (let z = 0; z < 8; z++) { let free = x.map((_, i) => i), d; for (let w = 0; w < 5; w++) { d = solve(J, e, free, mu); const keep = free.filter((i, q) => !(d[q] > 0 && x[i] >= lim[i][1] - .01 || d[q] < 0 && x[i] <= lim[i][0] + .01)); if (keep.length === free.length) break; free = keep; }
      const y = x.slice(); free.forEach((i, q) => { y[i] += d[q]; }); hold(y); const f = miss(y), c = sum(f); if (c < c0) { done = c0 - c < 1e-5; x = y; e = f; c0 = c; mu = Math.max(1e-4, mu * .3); break; } mu *= 5; }
    if (done) break; }
  const { R } = pose(x); let up = Rc; [is, ...ch.map(j => j.i)].forEach((b, i) => { const want = (i ? R[i - 1].clone().invert() : Rc.clone().invert()).multiply(R[i]), q = up.clone().multiply(old[i].clone().slerp(want, n)); cat.setBone(b, i ? cat.at(ch[i - 1].p, cat.h0[b]) : S, q); up = q; }); F.arm = x; F.armMiss = pose(x).P[3].distanceTo(goal) * n; return 1;
}
/* centre of mass: share of body weight carried by each bone */
const MASS = { Hips: .13, Spine_1: .07, Spine_2: .08, Spine_3: .09, Spine_4: .1, Spine_5: .1, Spine_6: .05, Neck_2: .05, Head: .09, Tail_04: .012 }; for (const s of 'LR') for (const [k, w] of [['Humerus_', .03], ['Forearm_', .016], ['PawF_', .006], ['Femur_', .045], ['Tibia_', .018], ['PawH_', .01]]) MASS[k + s] = w;
function centre(cat, P) { let x = 0, y = 0, w = 0; for (const k in MASS) { const v = (P || cat.P)[cat.I[k]], m = MASS[k]; x += v.x * m; y += v.y * m; w += m; } return [x / w, y / w]; }
/* shift the body so that the centre of mass, legs and head included, follows the arc exactly while he is in the air; the shift fades in and out on either side */
function* trueArc(cat, C) {
  if (!C.flight) return null;   // always a paw on something: nothing to correct
  const f = C.flight, P = path(C), T = f.t1 - f.t0, h = 1 / (C.fast ? 120 : 240), n = Math.round(T / h), IN = .16, OUT = .2; let D = null;
  const arc = u => [f.from[0] + P.vx * u, f.from[1] + P.vy * u - .5 * f.g * u * u];
  const fix = t => { if (!D) return [0, 0]; const u = t - f.t0, i = u / h, end = (k, m, L, w) => { const a = w; return [0, 1].map(q => (a * a * (3 - 2 * a)) * D[k][q] + a * a * (a - 1) * L * (D[m + 1][q] - D[m][q]) / h); }; if (u <= -IN || u >= T + OUT) return [0, 0]; if (u < 0) return end(0, 0, IN, 1 + u / IN); if (u > T) return end(n, n - 1, -OUT, 1 - (u - T) / OUT); const j = Math.min(n - 1, Math.floor(i)), k = i - j; return [0, 1].map(q => D[j][q] + (D[j + 1][q] - D[j][q]) * k); };
  for (let k = 0; k < 4; k++) { const pl = player(cat, C, fix), N = []; for (let i = 0; i <= n; i++) { if (i % 8 === 7) yield 0; const t = f.t0 + i * h; pl.step(t); const c = centre(cat), a = arc(i * h), o = fix(t); N.push([o[0] + a[0] - c[0], o[1] + a[1] - c[1]]); } for (let z = 0; z < 6; z++) for (let i = 1, p = N[0]; i < n; i++) { const c = N[i]; N[i] = [0, 1].map(q => (p[q] + 2 * c[q] + N[i + 1][q]) / 4); p = c; } D = N; }
  return fix;
}
/* C.whole: x and y are the path of his centre of mass from first to last frame, not of his trunk, so what the ground has to push with is exactly what was drawn. And while he is in the air nothing can change how much he turns:
   legs swinging one way turn the trunk the other way. The trunk is therefore turned so that his angular momentum stays the same from take-off to landing. */
function* carried(cat, C) {
  const f = C.flight, P = path(C), h = 1 / 120, n = Math.round(C.dur / h), s = C.smooth, at = (K, t) => gauss(q => key(K, q), t, s), ks = Object.keys(MASS), a = Math.ceil(f.t0 / h), b = Math.floor(f.t1 / h); let D = C.start || null;   // start: the finished shifts for flat ground, one row per 1/120 s, so that one round is enough for any other ground
  const fix = t => { if (!D) return [0, 0, 0]; const i = Math.max(0, Math.min(n - .0001, t / h)), j = i | 0, k = i - j, p = D[Math.max(0, j - 1)], q = D[j], r = D[j + 1], w = D[Math.min(n, j + 2)]; return [0, 1, 2].map(c => q[c] + .5 * k * (r[c] - p[c] + k * (2 * p[c] - 5 * q[c] + 4 * r[c] - w[c] + k * (3 * (q[c] - r[c]) + w[c] - p[c])))); };
  for (let k = 0; k < (C.rounds || 10); k++) {
    const pl = player(cat, C, fix), N = [], X = []; for (let i = 0; i <= n; i++) { if (i % 16 === 15) yield 0; const t = i * h; pl.step(t); const c = centre(cat), o = fix(t); N.push([o[0] + at(P.x, t) - c[0], o[1] + at(P.y, t) - c[1], o[2]]); X.push(ks.map(m => { const v = cat.P[cat.I[m]]; return [v.x - c[0], v.y - c[1]]; })); }
    const w = [], I = []; for (let i = a; i < b; i++) { let L = 0, J = 0; ks.forEach((m, q) => { const [x, y] = X[i][q], [x1, y1] = X[i + 1][q]; L += MASS[m] * (x * y1 - y * x1) / h; J += MASS[m] * (x * x + y * y); }); w.push(L / J); I.push(J); }
    const L0 = w.reduce((x, y) => x + y, 0) / I.reduce((x, y) => x + 1 / y, 0); let d = 0, worst = 0; for (let i = a; i < b; i++) { const e = L0 / I[i - a] - w[i - a]; worst = Math.max(worst, Math.abs(e)); d += e * h * 180 / Math.PI * .8; N[i + 1][2] += d; }
    if (C.log) C.log.push([worst.toFixed(2), L0.toFixed(0)]); D = N;
  }
  if (C.keep) C.keep.D = D; return fix;
}
/* C.cop: for movements that keep paws on the ground. Drawn are the spot on the floor his weight presses on (x and z) and the height of his centre of mass; where the body has to be follows from that.
   A body whose weight presses beside its centre tips away from that spot, and every leg, head or tail that is swung pushes back on the rest: both are in the sum. So he has to lean over to the other
   front paw before one can leave the floor, a fast paw has to be held back by the body, and he falls onto it as far as he has let himself go. */
function* balanced(cat, C) {
  const h = 1 / 120, n = Math.round(C.dur / h), s = C.smooth, at = (K, t) => gauss(q => key(K, q), t, s), ks = Object.keys(MASS), wt = ks.map(k => MASS[k]), W = wt.reduce((a, b) => a + b, 0), g = 981; let D = C.start || null;
  const fix = t => { if (!D) return [0, 0, 0, 0]; const i = Math.max(0, Math.min(n - .0001, t / h)), j = i | 0, k = i - j, p = D[Math.max(0, j - 1)], q = D[j], r = D[j + 1], w = D[Math.min(n, j + 2)]; return [0, 1, 2, 3].map(c => q[c] + .5 * k * (r[c] - p[c] + k * (2 * p[c] - 5 * q[c] + 4 * r[c] - w[c] + k * (3 * (q[c] - r[c]) + w[c] - p[c])))); };
  const T = Array.from({ length: n + 1 }, (_, i) => i * h), Y = T.map(t => at(C.body.y, t)), px = T.map(t => at(C.cop.x, t)), pz = T.map(t => at(C.cop.z, t)), d2 = (a, i) => i < 1 || i >= n ? 0 : (a[i + 1] - 2 * a[i] + a[i - 1]) / h / h, G = Y.map((_, i) => g + d2(Y, i));
  /* where the centre of mass has to be for the weight to press on p: X - (Y / G) X'' = p - turning */
  const solve = (p, S) => { const a = Y.map((y, i) => y / G[i] / h / h), c = [], d = []; for (let i = 0; i <= n; i++) { const lo = i ? (i === n ? -2 : -1) * a[i] : 0, up = i < n ? (i ? -1 : -2) * a[i] : 0, m = 1 + 2 * a[i] - lo * (i ? c[i - 1] : 0); c.push(up / m); d.push((p[i] + S[i] - lo * (i ? d[i - 1] : 0)) / m); } for (let i = n - 1; i >= 0; i--) d[i] -= c[i] * d[i + 1]; return d; };
  for (let k = 0; k < (C.rounds || 8); k++) {
    const pl = player(cat, C, fix), O = [], M = [], c3 = []; for (let i = 0; i <= n; i++) { if (i % 16 === 15) yield 0; pl.step(T[i]); const c = [0, 0, 0], X = ks.map((m, q) => { const v = cat.P[cat.I[m]]; c[0] += v.x * wt[q] / W; c[1] += v.y * wt[q] / W; c[2] += v.z * wt[q] / W; return [v.x, v.y, v.z]; }); O.push(fix(T[i])); M.push(X); c3.push(c); }
    /* turning of head, legs, tail and trunk about his centre, looked at from the side (z) and from the front (x) */
    const Lz = [], Lx = []; for (let i = 0; i <= n; i++) { const a = Math.max(0, i - 1), b = Math.min(n, i + 1), dt = (b - a) * h; let z = 0, x = 0; ks.forEach((_, q) => { const v = [0, 1, 2].map(e => ((M[b][q][e] - c3[b][e]) - (M[a][q][e] - c3[a][e])) / dt), r = [0, 1, 2].map(e => M[i][q][e] - c3[i][e]); z += wt[q] / W * (r[0] * v[1] - r[1] * v[0]); x += wt[q] / W * (r[1] * v[2] - r[2] * v[1]); }); Lz.push(z); Lx.push(x); }
    const soft = A => A.map((_, i) => { let x = 0, w = 0; for (let j = -7; j <= 7; j++) { const e = Math.exp(-j * j / 18); x += A[Math.max(0, Math.min(n, i + j))] * e; w += e; } return x / w; }), sz = soft(Lz), sx = soft(Lx), rate = (A, i) => i && i < n ? (A[i + 1] - A[i - 1]) / 2 / h : 0;
    const X = solve(px, T.map((_, i) => -rate(sz, i) / G[i])), Z = solve(pz, T.map((_, i) => rate(sx, i) / G[i])); let worst = 0;
    D = O.map((o, i) => { const e = [X[i] - c3[i][0], Y[i] - c3[i][1], Z[i] - c3[i][2]]; worst = Math.max(worst, Math.hypot(...e)); return [o[0] + e[0], o[1] + e[1], 0, o[3] + e[2]]; });
    if (C.log) C.log.push(worst.toFixed(3));
  }
  if (C.keep) C.keep.D = D; return fix;
}
/* when each paw stands on something: [from, to] */
function contacts(C) { const o = {}; for (const l in C.paws) { const K = C.paws[l], w = o[l] = []; K.forEach((k, i) => { if (k.from) return; const e = K[i + 1], b = !e ? C.dur : !e.from && e.x === k.x ? e.t : k.t, z = w[w.length - 1]; if (z && z[1] === k.t) z[1] = b; else w.push([k.t, b]); }); } return o; }
/* Evens out the skin after a pose is built. Blending between bones pinches faces together at the armpit, elbow, groin and under the tail. Here every point and its neighbours try to keep the shape
   they have in the resting mesh, only turned, while a light pull holds them to where the bones put them. So one hard fold is shared out over the skin around it. Head and paws are left alone. */
const RELAX = { rounds: 30, hold: .05, lower: .22, open: 16, sharp: .75, pinned: /^(Head|Jaw|Tongue_|Ear_|PawF_|PawH_|Help_Skull)/ };
function relaxer(cat, rounds = RELAX.rounds) {
  const { n, rest: V, ns, nl } = cat, { wi, ww } = cat.M, pin = cat.names.map(b => RELAX.pinned.test(b)), low = cat.names.map(b => /^(Carpus|Metatarsus|Help_Wrist|Help_Hock)/.test(b) ? 1 : /^(Forearm|Tibia)/.test(b) ? .35 : 0), hold = new Float32Array(n), q = new Float32Array(n * 4), P = new Float32Array(n * 3), m = new Float64Array(9);
  for (let i = 0; i < n; i++) { let w = 0, a = 0; for (let k = i * 6; k < i * 6 + 6; k++) { if (pin[wi[k]]) w += ww[k]; a += low[wi[k]] * ww[k]; } hold[i] = w > .85 ? 1e6 : RELAX.hold + RELAX.lower * a + 6 * w * w; }
  const free = hold.map(h => h > 1e5 ? 0 : Math.max(0, 1 - (h - RELAX.hold) / .2)), seen = {}, edges = [], flank = i => V[i * 3] > -39 && V[i * 3] < -25 && V[i * 3 + 1] > 14.5 && V[i * 3 + 1] < 25 && Math.abs(V[i * 3 + 2]) > 2;   // flank: the skin between belly and thigh stays nearly as flat as it was drawn
  for (const t of cat.tris) for (let i = 0; i < 3; i++) { const a = t[i], b = t[(i + 1) % 3], c = t[(i + 2) % 3], o = seen[b + '_' + a]; if (o === undefined) seen[a + '_' + b] = c; else if (free[a] + free[b] + free[c] + free[o] > 0) { const r = Math.abs(bend(V, b * 3, a * 3, o * 3, c * 3)); edges.push([b, a, o, c, flank(a) && flank(b) ? Math.max(.3, r) : Math.max(RELAX.sharp, r + .26)]); } }
  return (v, R) => {
    P.set(v);
    for (let i = 0; i < n; i++) { let x = 0, y = 0, z = 0, w = 0, a = null; for (let k = i * 6; k < i * 6 + 6; k++) { const c = ww[k]; if (!c) break; const r = R[wi[k]]; a = a || r; const s = a.dot(r) < 0 ? -c : c; x += r.x * s; y += r.y * s; z += r.z * s; w += r.w * s; } const l = 1 / Math.hypot(x, y, z, w); q[i * 4] = x * l; q[i * 4 + 1] = y * l; q[i * 4 + 2] = z * l; q[i * 4 + 3] = w * l; }
    for (let it = 0; it < rounds; it++) {
      /* the turn that best carries each point's resting neighbourhood onto the posed one, starting from the last one found */
      for (let i = 0; i < n; i++) { if (hold[i] > 1e5) continue; const p = i * 3, o = i * 4; m.fill(0); for (let e = ns[i]; e < ns[i + 1]; e++) { const j = nl[e] * 3, d0 = P[j] - P[p], d1 = P[j + 1] - P[p + 1], d2 = P[j + 2] - P[p + 2], v0 = V[j] - V[p], v1 = V[j + 1] - V[p + 1], v2 = V[j + 2] - V[p + 2]; m[0] += d0 * v0; m[1] += d0 * v1; m[2] += d0 * v2; m[3] += d1 * v0; m[4] += d1 * v1; m[5] += d1 * v2; m[6] += d2 * v0; m[7] += d2 * v1; m[8] += d2 * v2; }
        const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3], m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7], m8 = m[8];
        for (let s = 0; s < 2; s++) { const x = q[o], y = q[o + 1], z = q[o + 2], w = q[o + 3], a0 = 1 - 2 * (y * y + z * z), a1 = 2 * (x * y + w * z), a2 = 2 * (x * z - w * y), b0 = 2 * (x * y - w * z), b1 = 1 - 2 * (x * x + z * z), b2 = 2 * (y * z + w * x), c0 = 2 * (x * z + w * y), c1 = 2 * (y * z - w * x), c2 = 1 - 2 * (x * x + y * y);
          let ax = a1 * m6 - a2 * m3 + b1 * m7 - b2 * m4 + c1 * m8 - c2 * m5, ay = a2 * m0 - a0 * m6 + b2 * m1 - b0 * m7 + c2 * m2 - c0 * m8, az = a0 * m3 - a1 * m0 + b0 * m4 - b1 * m1 + c0 * m5 - c1 * m2; const dt = a0 * m0 + a1 * m3 + a2 * m6 + b0 * m1 + b1 * m4 + b2 * m7 + c0 * m2 + c1 * m5 + c2 * m8;
          const k = 1 / (Math.abs(dt) + 1e-6); ax *= k; ay *= k; az *= k; const g = Math.sqrt(ax * ax + ay * ay + az * az); if (g < 1e-5) break; const h = Math.min(g, 1) / 2, S = Math.sin(h) / g, C = Math.cos(h), bx = ax * S, by = ay * S, bz = az * S; q[o] = C * x + bx * w + by * z - bz * y; q[o + 1] = C * y + by * w + bz * x - bx * z; q[o + 2] = C * z + bz * w + bx * y - by * x; q[o + 3] = C * w - bx * x - by * y - bz * z; } }
      /* each point goes to where its neighbours, turned that way, say it should be */
      for (let i = 0; i < n; i++) { if (hold[i] > 1e5) continue; const p = i * 3, o = i * 4, h = hold[i] * (ns[i + 1] - ns[i]); let X = v[p] * h, Y = v[p + 1] * h, Z = v[p + 2] * h, W = h; for (let e = ns[i]; e < ns[i + 1]; e++) { const j = nl[e], t = j * 3, u = j * 4, pj = hold[j] > 1e5 ? o : u, dx = V[p] - V[t], dy = V[p + 1] - V[t + 1], dz = V[p + 2] - V[t + 2], sg = q[o] * q[pj] + q[o + 1] * q[pj + 1] + q[o + 2] * q[pj + 2] + q[o + 3] * q[pj + 3] < 0 ? -1 : 1, x = q[o] + q[pj] * sg, y = q[o + 1] + q[pj + 1] * sg, z = q[o + 2] + q[pj + 2] * sg, w = q[o + 3] + q[pj + 3] * sg, l = 2 / (x * x + y * y + z * z + w * w), tx = (y * dz - z * dy), ty = (z * dx - x * dz), tz = (x * dy - y * dx); X += P[t] + dx + l * (w * tx + y * tz - z * ty); Y += P[t + 1] + dy + l * (w * ty + z * tx - x * tz); Z += P[t + 2] + dz + l * (w * tz + x * ty - y * tx); W++; } P[p] = X / W; P[p + 1] = Y / W; P[p + 2] = Z / W; }
    }
    /* what is still folded sharper than it was drawn is opened up: the crease and the two points facing each other across it move toward one another */
    for (let it = 0; it < RELAX.open; it++) for (const e of edges) { const [a, b, c, d, top] = e, A = a * 3, B = b * 3, C = c * 3, E = d * 3, t = bend(P, A, B, C, E), x = Math.abs(t) - top; if (x <= 0) continue; const k = Math.min(1, x / .6) * .12; for (let q = 0; q < 3; q++) { const g = (P[C + q] + P[E + q] - P[A + q] - P[B + q]) / 2 * k; P[A + q] += g * free[a]; P[B + q] += g * free[b]; P[C + q] -= g * free[c]; P[E + q] -= g * free[d]; } }
    v.set(P); return v;
  };
}
/* angle between the two faces on either side of edge A-B, 0 = flat */
function bend(P, A, B, C, E) { const ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2], cx = P[C] - P[A], cy = P[C + 1] - P[A + 1], cz = P[C + 2] - P[A + 2], ex = P[E] - P[A], ey = P[E + 1] - P[A + 1], ez = P[E + 2] - P[A + 2], px = uy * cz - uz * cy, py = uz * cx - ux * cz, pz = ux * cy - uy * cx, qx = uy * ez - uz * ey, qy = uz * ex - ux * ez, qz = ux * ey - uy * ex; return Math.PI - Math.acos(Math.max(-1, Math.min(1, (px * qx + py * qy + pz * qz) / (Math.sqrt((px * px + py * py + pz * pz) * (qx * qx + qy * qy + qz * qz)) || 1)))); }
/* the finished movement at fps frames a second: { v: skin points, p, r: bones }. A paw in the air swings through its joint angles evenly; a paw on the ground stays exactly where it stands. */
function* bake(cat, C, fps) {
  const SUB = C.fast ? 2 : 4, H = fps * SUB, n = Math.round(C.dur * H), pl = player(cat, C, yield* (C.cop ? balanced : C.whole ? carried : trueArc)(cat, C)), I = cat.I, con = contacts(C), W = C.legs || .026, even = cat.even || (cat.even = relaxer(cat)), chain = {}, raw = [], out = C.out || []; out.ready = 0;
  /* the evening-out is blended over neighbouring frames, so no fold can snap open; then every point rests on what is really under it. out.ready = how many frames are done */
  const G = [.06, .24, .4, .24, .06], finish = i => { const real = pl.ground, v = out[i].v; for (let j = 0; j < 5; j++) { const w = out[Math.max(0, Math.min(out.length - 1, i + j - 2))].w, g = G[j]; for (let k = 0; k < v.length; k++) v[k] += w[k] * g; } for (let k = 0; k < v.length; k += 3) { const g = real(v[k], v[k + 2]) - .25; if (v[k + 1] < g && v[k + 1] > g - 1.2) v[k + 1] = g; } out.ready = i + 1; if (i > 2) out[i - 3].w = out[i - 3].w && null; };
  for (const l in con) { const id = cat.foot[l].id; chain[l] = cat.foot[l].F ? id.map((b, i) => [b, i ? id[i - 1] : I.Spine_5]) : id.slice(1).map((b, i) => [b, i ? id[i] : I.Hips]); }
  for (let i = 0; i <= n; i++) { pl.step(i / H); const f = { P: cat.P.map(v => v.clone()), R: cat.R.map(q => q.clone()), p: { ...cat.p }, x: cat.pos.x, q: {}, o: {} }; for (const l in chain) for (const [b, a] of chain[l]) { const v = cat.R[a].clone().invert(); f.q[b] = v.clone().multiply(cat.R[b]); f.o[b] = cat.P[b].clone().sub(cat.P[a]).applyQuaternion(v); } raw.push(f); yield .5 * i / n; }
  for (let i = 0; i <= n; i += SUB) { const f = raw[i], t = i / H; f.P.forEach((v, b) => cat.P[b].copy(v)); f.R.forEach((q, b) => cat.R[b].copy(q)); Object.assign(cat.p, f.p); cat.pos.x = f.x; cat.time = t;
    for (const l in chain) { let gap = 9; for (const [a, b] of con[l]) gap = Math.min(gap, Math.max(a - t, t - b, 0)); const s = Math.min(W, gap * .55); if (s < .002) continue;
      for (const [b, a] of chain[l]) { const q0 = f.q[b], q = [0, 0, 0, 0], o = [0, 0, 0]; let w = 0; for (let j = -Math.ceil(2.6 * s * H); j <= 2.6 * s * H; j++) { const g = raw[Math.max(0, Math.min(n, i + j))], k = Math.exp(-.5 * (j / H / s) ** 2), e = g.q[b], m = e.dot(q0) < 0 ? -k : k; q[0] += e.x * m; q[1] += e.y * m; q[2] += e.z * m; q[3] += e.w * m; const d = g.o[b]; o[0] += d.x * k; o[1] += d.y * k; o[2] += d.z * k; w += k; }
        cat.R[b].set(...q).normalize().premultiply(cat.R[a]); cat.P[b].set(o[0] / w, o[1] / w, o[2] / w).applyQuaternion(cat.R[a]).add(cat.P[a]); } }
    for (const s of ['L', 'R']) for (const [k, from] of [['Haunch_', I['Femur_' + s]], ['Flank_', I.Hips]]) { const h = I[k + s]; if (h !== undefined) cat.setBone(h, cat.at(from, cat.h0[h]), cat.R[from].clone()); }
    cat.help();
    /* the skin's own floor is level with the ground under his body, which squashed paws reaching past the edge. Here each point only rests on what is really under it. */
    const real = cat.ground; cat.ground = () => -1e4; const v = Float32Array.from(cat.skin()), w = even(Float32Array.from(v), cat.R); cat.ground = real; for (let k = 0; k < v.length; k++) w[k] -= v[k]; out.push({ v, w, p: cat.P.map(v => v.clone()), r: cat.R.map(q => q.clone()) }); if (out.length > 2) finish(out.length - 3); yield .5 + .5 * i / n; }
  while (out.ready < out.length) finish(out.ready);
  return out;
}
/* the same two jumps for another place. H = how much higher (or lower) he lands, d = extra distance on the way up, s0 and s1 = slope of the ground where he starts and lands (degrees, + = uphill), ground(x, z) = height of what is there.
   Everything is in his own frame: he starts at x = 0 looking along +x, and y = 0 is the lower of the two levels. A low step gets a smaller crouch, a flatter back and a lower arc. */
function fit(kind, o) {
  if (kind === 'climb' || kind === 'letdown') { const C = (kind === 'climb' ? climb : letdown)(o.H, o.d || 0), m = kind === 'climb' ? 1.3 : 1.2, s = t => { const x = Math.max(0, Math.min(1, (t - m + .5) / .7)); return x * x * (3 - 2 * x); }; C.body.pitch.forEach(q => { q[1] += (o.s0 || 0) * (1 - s(q[0])) + (o.s1 || 0) * s(q[0]); }); return Object.assign(C, { ground: o.ground, level: o.level, fast: o.fast }); }
  const up = kind === 'up', C = JSON.parse(JSON.stringify(up ? CLIP : DOWN)), H = o.H, k = H / LEDGE.h, u = Math.max(0, Math.min(1, k)), mix = (a, b) => a + (b - a) * u, b = C.body, f = C.flight, T = f.t1 - f.t0; C.ledge.h = H; C.ground = o.ground; C.level = o.level; C.fast = o.fast; const lift = (K, d) => K.forEach(q => { q[1] += d; });
  const d = o.d || 0; if (up && d) { C.ledge.x += d; f.from[0] += d * .2; f.to[0] += d; b.xEnd.forEach(q => { q[1] += d; }); for (const l in C.paws) C.paws[l].forEach(q => { if (q.x > 30) q.x += d; }); }   // d = how much further than usual
  if (up) { const c = mix(.5, 1), low = y => 24.1 - (24.1 - y) * c; b.y.forEach(q => { if (q[0] > .4) q[1] = low(q[1]); }); C.push.y = low(C.push.y); C.push.v[1] *= mix(.7, 1); f.to[1] = H + mix(15, 12); const end = mix(-30, 16), dy = f.to[1] - f.from[1]; f.g = Math.max(200, 2 * (dy / T - end) / T); b.yEnd[0][1] = 39 + mix(13.6, 14); lift(b.yEnd, H - 39); b.pitch.forEach(q => { if (q[0] > 1.5 && q[0] < 2.4) q[1] *= mix(.4, 1); }); }
  else { for (const l of ['LF', 'RF']) C.paws[l].filter(q => q.from)[0].from[1] += 3.5; /* front paws clear a lip that is not square */ lift(b.y, H - 39); C.push.y += H - 39; f.from[1] = H + mix(18, 11); f.to[1] = mix(23.5, 29.5); const v0 = mix(45, 5), dy = f.to[1] - f.from[1]; f.g = Math.max(200, 2 * (v0 * T - dy) / (T * T)); b.pitch.forEach(q => { if (q[0] > 1.7 && q[0] < 2.6) q[1] *= mix(.4, 1); }); b.flex.forEach(q => { if (q[0] > 2 && q[0] < 2.25) q[1] += mix(14, 0); }); }
  /* lie along the slope at both ends, and let the middle of his body follow the ground under it */
  const s = t => { const x = Math.max(0, Math.min(1, (t - f.t0 + .1) / (T + .2))); return x * x * (3 - 2 * x); }; b.pitch.forEach(q => { q[1] += (o.s0 || 0) * (1 - s(q[0])) + (o.s1 || 0) * s(q[0]); });
  return C;
}
/* ---------- low enough to reach with a paw: climb instead of jump. Always at least one paw down, so no flight. Real seconds. ---------- */
/* the end of a jump, from the moment the hind paws land: same movement, moved to time T (rate = how much faster) and place dx */
function tail(C, from, T, rate, dx, dy, keep) { const o = {}; for (const k in C.body) { if (k === 'xEnd' || k === 'yEnd') continue; const src = k === 'x' ? C.body.xEnd : k === 'y' ? C.body.yEnd : C.body[k], add = k === 'x' ? dx : k === 'y' ? dy : 0; o[k] = [[T, key(src, from) + add]]; for (const q of src) if (q[0] > from + .03) o[k].push([T + (q[0] - from) / rate, q[1] + add]); } return o; }
const join = (a, b) => { const o = {}; for (const k in b) o[k] = (a[k] || [[0, b[k][b[k].length - 1][1]]]).concat(b[k]); return o; };
/* up: one paw reaches up and tests it, the other follows, the hind paws walk in, a small hop brings them up right behind the front paws, and the front legs shoot forward. H = height, d = extra distance to the edge */
/* a paw on its way through the air, at a fixed place */
const reach = (t, x, y, z, c) => ({ t, from: true, at: [x, y], z, c, a: .3 });
function climb(H, d = 0) {
  d += 5; const k = H / 31, E = 24 + d, T = 1.66, R = 1.45, y = r => 24.1 + r * k, end = tail(CLIP, 2.46, T, R, E - 33, H - 39), after = t => T + (t - 2.46) / R;
  return { name: 'climb', ledge: { x: E, h: H }, dur: after(4.1), last: after(3.3), smooth: .024, marks: [[0, 'Look'], [.2, 'One paw'], [.76, 'Second paw'], [1.02, 'Walk in'], [1.4, 'Hop'], [T, 'Hind paws'], [after(2.58), 'Reach out'], [after(2.95), 'Stand']],
    body: join({
      x: [[0, 0], [.2, -1], [.46, 1 + d * .4], [.74, 1 + d * .5], [.98, 3 + d * .5], [1.12, 6.5 + d * .75], [1.26, 11 + d], [1.36, 12 + d], [1.5, 17 + d]], y: [[0, 24.1], [.2, 23.6], [.46, y(3)], [.74, y(3)], [1, y(6.5)], [1.24, y(6.5)], [1.36, y(4)], [1.5, y(12)]],
      pitch: [[0, 2.8], [.2, 5], [.46, 5 + 10 * k], [.74, 5 + 10 * k], [1, 4 + 29 * k], [1.24, 4 + 32 * k], [1.38, 4 + 31 * k], [1.52, 3 + 22 * k]], flex: [[0, 0], [.46, 6], [1, 4], [1.24, 14], [1.38, 26], [1.5, 6]],
      side: [[0, 0], [.2, -3], [.7, -3], [.95, 2.5], [1.38, 0]], yaw: [[0, 0], [.46, -2], [1, 2], [1.4, 0]], roll: [[0, 0], [.25, -4], [.7, -3], [.95, 3], [1.38, 0]], twist: [[0, 0], [.46, -5], [1, 4], [1.4, 0]], hz: [[0, 0], [.95, 0], [1.08, .7], [1.2, -.7], [1.4, 0]],
      pp: [[0, 0], [1.2, -4], [1.38, -12], [1.5, 0]], scap: [[0, 0], [.46, .3], [1.38, .2]], nk: [[0, 3], [.2, 10], [.46, 2], [.74, -2], [1, 4], [1.38, 0], [1.52, -12]], hd: [[0, 0], [.2, 12], [.46, -16], [.74, -14], [1, 0], [1.38, 4], [1.52, -6]],
      hyaw: [[0, -4], [.46, 5], [.74, 3], [1, -3], [1.4, 0]], hroll: [[0, 0], [.46, 3], [1, -2], [1.4, 0]], tb: [[0, -52], [.46, -44], [1, -28], [1.38, -20], [1.52, 5]], tc: [[0, 92], [.5, 78], [1.2, 60], [1.52, 50]], ty: [[0, 0], [.46, 5], [1, -5], [1.4, 0]], ts: [[0, 6], [.4, 20], [.9, -18], [1.4, 8]],
      ear: [[0, 0], [1.4, 0], [1.6, .08]], wide: [[0, 0], [.3, .5], [1.6, .4]] }, end),
    paws: {
      RF: [{ t: 0, x: 11.8, z: 3.1 }, { t: .2, x: 11.8, z: 3.1 }, reach(.31, 15.5, .6 * H + 3, 3.2, .6), reach(.41, E - 1, H + 5, 3.2, .3), { t: .5, x: E + 6, z: 3.2 }, { t: .58, x: E + 6, z: 3.2 }, { t: .7, x: E + 7, z: 3.1, hop: 2.2 }, { t: after(2.56), x: E + 7, z: 3.1 }, { t: after(2.79), x: 60.2 + E - 33, z: 3.2, hop: 4 }],
      LF: [{ t: 0, x: 11.8, z: -3.1 }, { t: .76, x: 11.8, z: -3.1 }, reach(.86, 16, .6 * H + 3, -3.3, .6), reach(.95, E, H + 5, -3.3, .3), { t: 1.04, x: E + 9.5, z: -3.3 }, { t: after(2.66), x: E + 9.5, z: -3.3 }, { t: after(2.9), x: 62 + E - 33, z: -3.1, hop: 4 }],
      LH: [{ t: 0, x: -13.2, z: -5.1 }, { t: .88, x: -13.2, z: -5.1 }, { t: 1.02, x: -1 + d, z: -4.8 }, { t: 1.46, x: -1 + d, z: -4.8 }, reach(1.55, 9 + d, .55 * H + 3, -4.8, .6), reach(1.64, E - 1, H + 4.5, -4.8, .5), { t: T + .07, x: 38.2 + E - 33, z: -4.8 }],
      RH: [{ t: 0, x: -13.2, z: 5.1 }, { t: 1, x: -13.2, z: 5.1 }, { t: 1.14, x: 2 + d, z: 4.8 }, { t: 1.42, x: 2 + d, z: 4.8 }, reach(1.5, 10 + d, .55 * H + 3, 4.8, .6), reach(1.58, E - 1, H + 4.5, 4.8, .5), { t: T, x: 36.8 + E - 33, z: 4.8 }] } };
}
/* down: hind paws come up to the edge, one front paw reaches down to the ground, then the other a little further out, then the hind legs follow one after the other */
function letdown(H) {
  const k = H / 31, X = -19.75, T = 1.5, R = 1.3, end = tail(DOWN, 2.52, T, R, X, 0), after = t => T + (t - 2.52) / R;
  end.tb = [[T, 46 + 18 * k], [T + .3, 48 + 14 * k], [T + .8, 20], [T + 1.1, 5]]; end.tc = [[T, 40], [T + .5, 70], [T + 1.1, 92]];   // tail held up, clear of what he came down from
  return { name: 'letdown', ledge: { x: 16, h: H, side: -1 }, dur: after(3.9), last: after(3.2), smooth: .024, marks: [[0, 'Look down'], [.3, 'Step up'], [.76, 'One paw'], [1, 'Second paw'], [1.28, 'Hind legs'], [after(2.57), 'Reach out'], [after(2.9), 'Stand']],
    body: join({
      x: [[0, 0], [.25, .8], [.5, 4], [.76, 9], [.9, 13.5], [1.1, 24], [1.24, 30], [1.38, 36]], y: [[0, H + 24.1], [.25, H + 23.5], [.5, H + 18], [.76, H + 14], [.9, H + 14], [1.03, 43.5 + (H - 31) * .9], [1.12, 38.5 + (H - 31) * .75], [1.24, 35 + (H - 31) * .65], [1.38, 27.5 + (H - 31) * .25]],
      pitch: [[0, 2.8], [.25, 0], [.5, -6], [.76, -13], [.9, -26 * k], [1.1, -49 * k], [1.24, -50 * k], [1.38, -36 * k]], flex: [[0, 0], [.3, 6], [.76, 26], [.94, 16], [1.12, 2], [1.26, 8], [1.38, 34]],
      side: [[0, 0], [.6, -2], [.85, -3], [1.12, 2], [1.35, 0]], yaw: [[0, 0], [.94, -3], [1.2, 3], [1.4, 1]], roll: [[0, 0], [.35, -2], [.55, 2], [.9, -4], [1.15, 4], [1.38, 1]], twist: [[0, 0], [.94, -6], [1.2, 5], [1.4, 0]], hz: [[0, 0], [.4, -.6], [.6, .6], [.8, 0]],
      pp: [[0, 0], [.6, -6], [1, 0], [1.38, -6]], scap: [[0, 0], [.6, .6], [1, 0], [1.38, .8]], nk: [[0, 3], [.2, -14], [.45, -30], [.8, -34], [1.05, -22], [1.26, -8], [1.38, -6]], hd: [[0, 0], [.2, -24], [.4, -32], [.8, -32], [1.05, -16], [1.3, 0]],
      hyaw: [[0, 6], [.25, -4], [.5, 4], [.9, 5], [1.15, -5], [1.4, -3]], hroll: [[0, 0], [.4, 2], [.9, 0]], tb: [[0, -52], [.4, -40], [.76, -22], [1.0, 14 + 14 * k], [1.2, 34 + 24 * k], [1.38, 46 + 16 * k]], tc: [[0, 92], [.5, 72], [1, 40], [1.38, 40]], ty: [[0, 0], [.6, 5], [1.1, -6], [1.4, 0]], ts: [[0, -6], [.4, 16], [.8, -16], [1.2, 14]],
      ear: [[0, 0], [1.1, 0], [1.3, .06]], wide: [[0, 0], [.3, .5], [1.4, .4]] }, end),
    paws: {
      RF: [{ t: 0, x: 11.8, z: 3.1 }, { t: .76, x: 11.8, z: 3.1 }, { t: .87, from: [8, -6, 0], c: .7, a: .2 }, { t: .99, from: [11, -14, 0], c: .2, a: .3 }, { t: 1.1, x: 36, z: 3.2 }, { t: after(2.5), x: 36, z: 3.2 }, { t: after(2.66), x: 77.5 + X, z: 3.2, hop: 3 }],
      LF: [{ t: 0, x: 11.8, z: -3.1 }, { t: .88, x: 11.8, z: -3.1 }, { t: .95, from: [8, -1, 0], c: .8, a: .2 }, { t: 1.11, from: [12, -14, 0], c: .2, a: .3 }, { t: 1.24, x: 42, z: -3.2 }, { t: after(2.6), x: 42, z: -3.2 }, { t: after(2.76), x: 79 + X, z: -3.1, hop: 3 }],
      LH: [{ t: 0, x: -13.2, z: -5.1 }, { t: .26, x: -13.2, z: -5.1 }, { t: .4, x: -2.5, z: -4.8 }, { t: .53, x: -2.5, z: -4.8 }, { t: .67, x: 8.6, z: -4.7 }, { t: 1.28, x: 8.6, z: -4.7 }, reach(1.335, 19, H + 3, -4.8, .7), { t: 1.41, from: [2, -9, 0], c: .8, a: .4 }, { t: 1.49, from: [7, -12, 0], c: .5, a: .2 }, { t: 1.6, x: 54.5 + X, z: -4.9 }],
      RH: [{ t: 0, x: -13.2, z: 5.1 }, { t: .39, x: -13.2, z: 5.1 }, { t: .54, x: 2, z: 4.8 }, { t: .66, x: 2, z: 4.8 }, { t: .77, x: 7, z: 4.8 }, { t: 1.18, x: 7, z: 4.8 }, reach(1.235, 17, H + 3, 4.8, .7), { t: 1.31, from: [2, -9, 0], c: .8, a: .4 }, { t: 1.39, from: [7, -12, 0], c: .5, a: .2 }, { t: T, x: 52 + X, z: 4.9 }] } };
}
/* Real-life timing. The keys above were drawn with weak gravity and a long wind-up; the poses and the path stay, only the clock over them changes.
   While he is in the air the clock runs at the one rate that turns the arc's pull into real gravity. [moment, rate] pairs before and after it ease into each other. at(real) = moment in the drawing, of(moment) = real seconds. */
const EARTH = 981, PACE = { up: { before: [[0, 1.5], [.3, 1.6], [.5, 2], [1.35, 2]], after: [[2.75, 1.45], [3.2, 1.5]] }, down: { before: [[0, 1.6], [.5, 1.8], [1.4, 1.9]], after: [[2.75, 1.25], [3.1, 1.4]] } };
function timing(C) {
  if (!C.flight || C.whole) return { at: t => Math.max(0, Math.min(C.dur, t)), of: t => t, rate: 1, dur: C.dur };   // the climbs and the pounce are drawn in real seconds
  const f = C.flight, r = Math.sqrt(EARTH / f.g), P = PACE[C.ledge.side ? 'down' : 'up'], K = [...P.before, [C.push.t - .08, r], [f.t1 + .06, r], ...P.after], N = 400, h = C.dur / N, T = [0], pace = t => { let i = 0; while (i < K.length - 1 && t > K[i + 1][0]) i++; const a = K[i], b = K[i + 1]; if (!b || t <= a[0]) return a[1]; const u = (t - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * u * u * (3 - 2 * u); };
  for (let i = 0; i < N; i++) T.push(T[i] + h / pace((i + .5) * h));
  const of = t => { const x = Math.max(0, Math.min(N, t / h)), i = Math.min(N - 1, Math.floor(x)); return T[i] + (T[i + 1] - T[i]) * (x - i); };
  const at = s => { let a = 0, b = N; if (s <= 0) return 0; if (s >= T[N]) return C.dur; while (b - a > 1) { const m = (a + b) >> 1; T[m] <= s ? a = m : b = m; } return h * (a + (s - T[a]) / (T[b] - T[a])); };
  return { at, of, rate: r, dur: T[N] };
}
return { MASS, path, climb, letdown, timing, fit, relaxer, CLIP, DOWN, TAIL, player, key, LEDGE, contacts, bake, centre, balanced, raised };
});
