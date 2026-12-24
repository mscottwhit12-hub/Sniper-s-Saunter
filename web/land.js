// The lie of the land: one height function on a 0.4 m grid that the ground mesh, the grass, the water and Sniper's paws all share.
// makeLand(THREE, K) -> { H(x, z), G, PATHS, STREAM, edge(x, z), out(x, z), near(), far(), mask, ... }   Metres, -z is north.
function makeLand(THREE, K) {
  const { ss, lerp, clamp, noise, fbm, poly } = K;
  // Trails: [x, z, half width]. They lie on the ground as it is, just smoothed.
  const PATHS = [
    [[.1, 10.5, .5], [0, 7, .52], [-.1, 4, .5], [-.35, 1, .5], [-.7, -1.3, .6], [-2.3, -3.6, .48], [-4.6, -6, .45], [-6.2, -9, .45], [-5.2, -12, .45], [-2.6, -13.6, .55]],
    [[-.7, -1.3, .6], [.2, -1.75, .5], [.95, -1.95, .45]], [[4.65, -2.85, .45], [6.3, -3.3, .5], [8.3, -5.6, .55], [9.3, -8.8, .55], [7.6, -12, .7]],
    [[.1, 10.5, .5], [-2.6, 11, .45], [-6.2, 9.6, .5], [-8.6, 6, .5], [-9, 2, .5], [-7.6, -2, .5], [-4.6, -6, .55]],
    [[0, 7, .52], [1.6, 5.9, .35], [2.75, 5.35, .32]], [[5.6, 4.15, .32], [8.6, 2.6, .45], [9.4, -1, .5], [8.3, -5.6, .55]]
  ];
  // Stream: [x, z, water level, half width]. It falls in from the north cliff and leaves through a cleft in the south-east.
  const STREAM = [[2.1, -17.2, .2, 1.5], [1.7, -15.2, .2, 1.75], [.9, -12.6, .17, 1.15], [.7, -9.4, .12, 1.0], [1.5, -6, .07, 1.05], [2.7, -2.4, .02, 1.1], [2.75, .8, -.02, 1.15], [3.9, 4.7, -.08, 1.1], [6.2, 8.2, -.25, 1.05], [9.9, 11.2, -.55, 1.05], [14.5, 14.4, -.7, 1.0], [20, 18.6, -1.1, 1.1], [30, 26, -2.2, 1.2]];
  const MOUNDS = [[-2.9, 1.9, 1.7, .34], [5.7, .4, 1.5, .28], [-10.8, 5, 2.4, .4], [-5.6, 3.6, 2.2, .3], [4.2, -10.5, 2.2, .35], [-9.8, -7, 2.4, .5], [10.6, -5.6, 1.8, .4]];
  const RX = 14, RZ = 17, CZ = -1;
  // 1 at the foot of the stone ring, less inside, more behind it.
  const edge = (x, z) => { const a = Math.atan2(z - CZ, x); return Math.hypot(x / RX, (z - CZ) / RZ) / (1 + .045 * Math.sin(3 * a + 1) + .03 * Math.sin(5 * a + 2)); };
  const macro = (x, z) => { const e = edge(x, z); let h = .42 + .35 * ss(-3, -11, x) + .25 * ss(5, 11, x) + (noise(x * .16 + 3, z * .16) - .5) * .5 + (noise(x * .5, z * .5 + 5) - .5) * .14; for (const [a, b, r, k] of MOUNDS) h += k * ss(r, r * .35, Math.hypot(x - a, z - b)); h += .3 * ss(.82, 1, e) + (4.3 + 2.2 * noise(x * .12 + 9, z * .12)) * ss(1.03, 1.24, e) + 1.6 * ss(1.4, 2.6, e) * (.4 + noise(x * .07, z * .07 + 2)); return h; };
  const flat = (x, z) => { let h = .42 + .35 * ss(-3, -11, x) + .25 * ss(5, 11, x) + (noise(x * .16 + 3, z * .16) - .5) * .4; return h; };
  const raw = (x, z) => {
    let h = macro(x, z);
    { const s = poly(STREAM, x, z), w = s.e[1], y = s.e[0], b = lerp(1.15, 2.4, ss(.6, 4, h - y)); if (s.d < w + b + 1) { const j = (noise(x * .7, z * .7) - .5) * .5; h = lerp(y - .5 + .38 * ss(w * .3, w, s.d) - .1 * noise(x * 1.3, z * 1.3), h, ss(w * .9, w + b, s.d + j * ss(w, w + .5, s.d))); } }
    for (const P of PATHS) { const p = poly(P, x, z), k = ss(p.e[0] + 1.1, p.e[0], p.d); if (k > 0) { const a = P[p.i], b = P[p.i + 1], sd = poly(STREAM, x, z); h = lerp(h, flat(lerp(a[0], b[0], p.t), lerp(a[1], b[1], p.t)) - .03, k * ss(sd.e[1] - .1, sd.e[1] + .5, sd.d)); } }
    return h;
  };
  const X0 = -30, Z0 = -34, C = .4, NX = 151, NZ = 161, G = new Float32Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) G[j * NX + i] = raw(X0 + i * C, Z0 + j * C);
  // Exactly the height of the drawn triangles.
  const H = (x, z) => { const a = (x - X0) / C, b = (z - Z0) / C, i = Math.floor(a), j = Math.floor(b); if (i < 0 || j < 0 || i > NX - 2 || j > NZ - 2) return macro(x, z); const u = a - i, v = b - j, k = j * NX + i, h10 = G[k + 1], h01 = G[k + NX]; return u + v < 1 ? G[k] + (h10 - G[k]) * u + (h01 - G[k]) * v : G[k + NX + 1] + (h01 - G[k + NX + 1]) * (1 - u) + (h10 - G[k + NX + 1]) * (1 - v); };
  const slope = (x, z) => { const e = .4; return Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e); };
  const pathD = (x, z) => { let m = 99; for (const P of PATHS) { const p = poly(P, x, z); m = Math.min(m, p.d - p.e[0]); } return m; };
  const streamD = (x, z) => { const s = poly(STREAM, x, z); return s.d - s.e[1]; }, level = (x, z) => poly(STREAM, x, z).e[0];

  /* ---------- ground colours ---------- */
  const c = K.lin, GR = [c('#4d6f2d'), c('#5b7738'), c('#74853f'), c('#3b5a29')], ROCK = [c('#7d7d74'), c('#8c8a7e'), c('#6f716b')], DIRT = [c('#7d654b'), c('#66503a'), c('#8f785a')], WET = c('#5b5140'), BED = c('#7d8067');
  const mask = { n: 512, x: X0, z: Z0, s: (NX - 1) * C / 512, sz: (NZ - 1) * C / 512, d: new Uint8Array(512 * 512 * 4) };   // grass density, height, warmth, -
  const tint = (x, z) => { const n1 = noise(x * .22, z * .22), n2 = noise(x * .8 + 7, z * .8); return K.mix(K.mix(GR[0], GR[1], n1), n2 > .5 ? GR[2] : GR[3], Math.abs(n2 - .5) * 1.1); };
  const wetAt = (x, z, h) => { const q = poly(STREAM, x, z); return q.d < q.e[1] + 1.6 ? ss(q.e[0] + .22, q.e[0] + .03, h) : 0; };
  const near = () => {
    const P = new Float32Array(NX * NZ * 3), Co = new Float32Array(NX * NZ * 3), grassy = new Float32Array(NX * NZ * 3), I = [];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i, x = X0 + i * C, z = Z0 + j * C, h = G[k], s = slope(x, z), rim = i === 0 || j === 0 || i === NX - 1 || j === NZ - 1; P.set([x, rim ? h - 5 : h, z], k * 3);
      const rk = ss(.95, 1.4, s + (noise(x * .7, z * .7) - .5) * .4), pd = pathD(x, z) + (noise(x * 1.7, z * 1.7) - .5) * .55; let col = tint(x, z); col = K.mix(col, K.mix(K.mix(DIRT[0], DIRT[1], noise(x * 1.1, z * 1.1 + 3)), DIRT[2], .5 * K.h2(i, j)), ss(.22, -.12, pd) * .96); { const q = poly(STREAM, x, z), bank = ss(q.e[1] + .95, q.e[1] + .1, q.d) * (.45 + .5 * noise(x * .9 + 5, z * .9)); col = K.mix(col, DIRT[1], bank); } col = K.mix(col, K.mix(ROCK[Math.floor(K.h2(i, j) * 3)], ROCK[1], .5), rk); const w = wetAt(x, z, h); col = K.mix(col, h < level(x, z) ? BED : WET, w * .8);
      const cu = (H(x + 1.2, z) + H(x - 1.2, z) + H(x, z + 1.2) + H(x, z - 1.2)) / 4 - h, f = clamp(1 - cu * .3, .66, 1.12) * (.93 + .14 * K.h2(j, i)); Co.set(K.mul(col, f), k * 3); grassy.set(K.mul(tint(x, z), clamp(1 - cu * .3, .66, 1.12)), k * 3); }
    for (let j = 0; j + 1 < NZ; j++) for (let i = 0; i + 1 < NX; i++) { const k = j * NX + i; I.push(k, k + NX, k + 1, k + 1, k + NX, k + NX + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(Co, 3)); g.setIndex(I); g.computeVertexNormals(); land.colors = grassy; return g;
  };
  // A plain skirt of forest floor behind the ring, only ever glimpsed between trunks.
  const far = () => { const B = K.buf(), g = K.mul(c('#4d6d33'), .9), n = 40; for (let r = 0; r < 4; r++) for (let i = 0; i < n; i++) { const p = (a, q) => { const R = [24, 34, 52, 90][q] || 90, t = a / n * Math.PI * 2, x = Math.cos(t) * R, z = Math.sin(t) * R - 2; return [x, (q ? macro(x, z) : macro(x, z) - 3) + q * 1.2, z]; }; if (r === 3) break; const a = p(i, r), b = p(i + 1, r), d = p(i, r + 1), e = p(i + 1, r + 1); K.tri(B, a, e, d, g); K.tri(B, a, b, e, g); } return K.geo(B); };
  /* where grass grows: fill once the stones are known */
  const fillMask = clear => { const n = mask.n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = X0 + (i + .5) * mask.s, z = Z0 + (j + .5) * mask.sz, k = (j * n + i) * 4, h = H(x, z), pd = pathD(x, z), sl = slope(x, z); let d = ss(1.3, .8, sl) * (1 - wetAt(x, z, h)) * (edge(x, z) > 1.9 ? 0 : 1); d *= ss(-.05, .3, pd + (noise(x * 2, z * 2) - .5) * .5); const lush = fbm(x * .3 + 5, z * .3, 3) / .875; d *= .25 + .75 * ss(.3, .58, lush); if (d > 0 && clear(x, z, h)) d = 0; const tall = clamp(.3 + 1.3 * (lush - .34), .15, 1) * lerp(.5, 1, ss(.1, 1.2, pd)); mask.d.set([d * 255, tall * 255, ss(.35, .75, noise(x * .3 + 20, z * .3)) * 255, 0], k); } };
  const out = (x, z) => edge(x, z) > .985;   // he may roam inside the ring
  const inNear = (x, z, m = 0) => x > X0 + m && x < X0 + (NX - 1) * C - m && z > Z0 + m && z < Z0 + (NZ - 1) * C - m;
  const land = { H, G, X0, Z0, C, NX, NZ, PATHS, STREAM, RX, RZ, CZ, near, far, mask, fillMask, slope, pathD, streamD, level, macro, edge, out, inNear, LIFT: 0 }; return land;
}
