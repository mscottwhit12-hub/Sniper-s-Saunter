// Floating meadow island, version 2: calm rocks and foliage, baked indirect light. Plain three.js r147, needs tree.js.
// The indirect light in island-bake.js comes from bake.js. Run it again after moving anything; without a match the island
// falls back to plain sky light. Units: metres, +y up, +z towards the concept camera.
// makeIsland2(THREE, bake) -> { group, height(x, z), inside(x, z), uT, uAmp, uBlue, mats, stats, targets, occluders, skyLight }
// The late sun: direction towards it, colour, strength.
const SUN2 = { dir: new THREE.Vector3(10, 7.6, 4).normalize(), color: new THREE.Color(1, .80, .52), power: 2.05 };
function makeIsland2(THREE, bake) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), lin = h => new THREE.Color(h).convertSRGBToLinear(), TAU = Math.PI * 2;
  let seed = 11;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const rr = (a, b) => a + (b - a) * rnd(), pick = a => a[Math.floor(rnd() * a.length)];
  const ss = THREE.MathUtils.smoothstep, clamp = THREE.MathUtils.clamp;
  const h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = ss(x - i, 0, 1), v = ss(y - j, 0, 1); return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v; };
  const group = new THREE.Group(), uT = { value: 0 }, uAmp = { value: 1 }, uBlue = { value: 0 }, uAmb = { value: new THREE.Color(1, 1, 1) }, mats = [];
  const targets = [], occluders = [], RANGE = 1.6;   // baked light is stored as sqrt(light / RANGE) in bytes
  const uSun = { value: SUN2.dir.clone() }, uSunC = { value: SUN2.color.clone().multiplyScalar(SUN2.power) };
  // Adds the baked light to a Lambert material. Leaves and grass also let some sun through when seen against it.
  const lit = (s, leaf) => {
    Object.assign(s.uniforms, { uAmb, uSun, uSunC });
    s.vertexShader = 'attribute vec3 aIrr; varying vec3 vIrr; uniform vec3 uSun;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', `vIrr = aIrr * aIrr * ${RANGE.toFixed(2)};\n#include <beginnormal_vertex>`);
    // A crown is shaded as one mass: its own nearest leaves throw no shadow on it.
    if (leaf) s.vertexShader = s.vertexShader.replace('#include <shadowmap_vertex>', `worldPosition.xyz += uSun * ${leaf === true ? '.55' : '.12'};\n#include <shadowmap_vertex>`);
    s.fragmentShader = 'varying vec3 vIrr; uniform vec3 uAmb, uSunC;\n' + s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse += vIrr * uAmb * diffuseColor.rgb;'
      + (leaf ? 'float bk = pow(clamp(-dot(normalize(vViewPosition), directionalLights[0].direction), 0., 1.), 2.); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.05, 1.1, .4) * uSunC * (.04 + .42 * bk) * smoothstep(.12, .5, dot(vIrr, vec3(.333)));' : ''));
  };

  // ---------- Layout ----------
  const CZ = -1.6;                       // the island's middle is at (0, CZ)
  const RIM = [[6.95, -.75], [6.35, .35], [5.6, 1.45], [4.75, 2.45], [3.75, 3.2], [2.3, 4.0], [1.2, 4.55], [-.1, 4.72], [-1.4, 4.78], [-2.7, 4.2], [-3.7, 3.75], [-4.75, 2.9], [-5.8, 1.6], [-6.65, .1], [-6.95, -1.6], [-6.75, -3.2], [-6.0, -5.0], [-4.9, -6.5], [-3.2, -7.8], [-1.0, -8.15], [1.0, -7.95], [3.3, -7.45], [5.3, -5.9], [6.55, -4.1]]
    .map(([x, z]) => ({ x, z: z - CZ, a: (Math.atan2(z - CZ, x) + TAU) % TAU })).sort((a, b) => a.a - b.a);
  const N = RIM.length;
  const rimAt = a => {                   // rim radius at an angle, on straight edges between corners
    a = (a % TAU + TAU) % TAU; let i = RIM.findIndex(r => r.a > a); if (i < 0) i = 0;
    const p = RIM[(i + N - 1) % N], q = RIM[i], dx = q.x - p.x, dz = q.z - p.z, c = Math.cos(a), s = Math.sin(a);
    return (p.x * dz - p.z * dx) / (c * dz - s * dx);
  };
  const inside = (x, z) => Math.hypot(x, z - CZ) / rimAt(Math.atan2(z - CZ, x)); // 0 middle, 1 rim
  const PATHS = [
    { w: .74, p: [[-2.3, 4.1], [-1.75, 3.1], [-.85, 2.1], [.05, .7], [0, -.8], [-.35, -2.4], [-.2, -3.7], [.6, -4.8], [1.22, -5.7], [1.5, -7]] },
    { w: .5, p: [[.05, .9], [1.3, 1.25], [2.4, 1.95], [3.3, 2.8]] },
    { w: .42, p: [[-.3, -2.2], [-1.2, -1.9], [-1.9, -1.95]] },
  ];
  const pathD = (x, z) => { let m = 9; for (const P of PATHS) for (let i = 0; i + 1 < P.p.length; i++) {
    const [ax, az] = P.p[i], [bx, bz] = P.p[i + 1], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t) - P.w); } return m + (noise(x * 2.3, z * 2.3) - .5) * .34; };
  const POND = { x: 2.45, z: -2.55, rx: 1.62, rz: 1.25, y: -.06 };
  const pondD = (x, z) => Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz);
  const height = (x, z) => {
    const t = inside(x, z), pd = pathD(x, z);
    let h = .1 + (noise(x * .7 + 9, z * .7) - .5) * .22 + .62 * Math.exp(-((x + 2.9) ** 2 + (z + 5.3) ** 2) / 3.4) + .22 * Math.exp(-((x - 5) ** 2 + (z + 3.8) ** 2) / 2.5);
    h *= .35 + .65 * ss(pd, -.1, .7); h -= .05 * ss(-pd, 0, .3);
    h = THREE.MathUtils.lerp(-.5, h, ss(pondD(x, z), .7, 1.12));
    return h - .3 * ss(t, .86, 1.0);
  };

  // ---------- Solid geometry: one flat-shaded, vertex-coloured mesh ----------
  const buf = () => ({ p: [], c: [] });
  const solid = buf(), sky = buf();
  const tri = (B, a, b, c, ca, cb = ca, cc = ca) => { B.p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); for (const k of [ca, cb, cc]) B.c.push(k.r, k.g, k.b); };
  const shade = (c, d = .1) => c.clone().multiplyScalar(rr(1 - d, 1 + d));
  // Eight corners: 0-3 bottom ring, 4-7 top ring.
  const hex = (B, q, col, d = .07) => { for (const [a, b, c, e] of [[4, 5, 6, 7], [3, 2, 1, 0], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) { const k = shade(col, d); tri(B, q[a], q[c], q[b], k); tri(B, q[a], q[e], q[c], k); } };
  const place = (x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V(1, 1, 1));
  const box = (M, x, y, z, sx, sy, sz, col, jit = 0, d) => hex(solid, [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]].map(([a, b, c]) => V(x + a * sx / 2 + rr(-jit, jit), y + b * sy / 2 + rr(-jit, jit), z + c * sz / 2 + rr(-jit, jit)).applyMatrix4(M)), col, d);
  const ICO = [0, 1].map(d => new THREE.IcosahedronGeometry(1, d).attributes.position);
  const STONE = ['#b5a99b', '#a59b91', '#bfb2a1', '#9a928b'].map(lin), MOSS = lin('#7f9a45'), GRASS = lin('#7e9348'), GRASS2 = lin('#99a558'), GRASS3 = lin('#60793c');
  const DIRT = lin('#b08a62'), DIRT2 = lin('#9a7450'), WOODC = lin('#8a5c3e'), WOODD = lin('#6b4531');
  const rock = (x, y, z, sx, sy, sz, o = {}) => {
    const P = ICO[o.d ?? 1], id = rnd() * 99, ry = rnd() * 6, col = o.col || pick(STONE), j = o.j ?? .2;
    const pt = i => { const a = P.getX(i), b = P.getY(i), c = P.getZ(i), k = 1 - j + 2 * j * h2(Math.round(a * 50) + id, Math.round(b * 50) * 1.7 + Math.round(c * 50) * 3.1), X = a * k * sx, Z = c * k * sz; return V(x + X * Math.cos(ry) - Z * Math.sin(ry), y + b * k * sy, z + X * Math.sin(ry) + Z * Math.cos(ry)); };
    for (let i = 0; i < P.count; i += 3) {
      const a = pt(i), b = pt(i + 1), c = pt(i + 2), n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      const k = shade(o.moss && n.y > o.moss ? MOSS : col, o.v ?? .09); if (o.tone) o.tone(k, n); tri(o.B || solid, a, b, c, k);
    }
  };
  // A boulder cut by a few planes, so it has large flat faces with clean edges.
  const boulder = (x, y, z, sx, sy, sz, o = {}) => {
    const n = o.n || 13, ry = rnd() * TAU, col = o.col || pick(STONE), P = [];
    for (let i = 0; i < n; i++) { const h = 1 - 2 * (i + .5) / n, a = i * 2.39996 + ry, s = Math.sqrt(1 - h * h), d = V(Math.cos(a) * s + rr(-.28, .28), h + rr(-.2, .2), Math.sin(a) * s + rr(-.28, .28)).normalize(); P.push({ d, w: rr(.76, .98) }); }
    P.forEach((p, i) => {
      const u = V(p.d.y, p.d.z, p.d.x).cross(p.d).normalize(), v = p.d.clone().cross(u); let q = [[-3, -3], [3, -3], [3, 3], [-3, 3]].map(([a, b]) => p.d.clone().multiplyScalar(p.w).addScaledVector(u, a).addScaledVector(v, b));
      P.forEach((c, j) => { if (j === i || !q.length) return; const r = []; q.forEach((a, k) => { const b = q[(k + 1) % q.length], da = a.dot(c.d) - c.w, db = b.dot(c.d) - c.w; if (da <= 0) r.push(a); if (da * db < 0) r.push(a.clone().lerp(b, da / (da - db))); }); q = r; });
      if (q.length < 3) return;
      const W = q.map(a => V(x + a.x * sx, y + a.y * sy, z + a.z * sz)), m = W.reduce((s, a) => s.add(a), V(0, 0, 0)).divideScalar(W.length), k = shade(o.moss && p.d.y > o.moss ? MOSS : col, .035);
      const flip = W[1].clone().sub(W[0]).cross(W[2].clone().sub(W[0])).dot(p.d) < 0;
      W.forEach((a, t) => { const b = W[(t + 1) % W.length]; flip ? tri(solid, m, b, a, k) : tri(solid, m, a, b, k); });
    });
  };

  // Top surface
  const SEG = N * 4, RINGS = 34, top = [], ang = [];
  for (let i = 0; i < N; i++) { const a = RIM[i].a, b = i + 1 < N ? RIM[i + 1].a : RIM[0].a + TAU; for (let k = 0; k < 4; k++) ang.push(a + (b - a) * k / 4); }
  const rimY = RIM.map((r, i) => height(r.x * .995, r.z * .995 + CZ) + (h2(i, 4) - .5) * .16);
  for (let r = 0; r <= RINGS; r++) top.push(ang.map((a, s) => {
    const R = rimAt(a), t = r / RINGS, j = r && r < RINGS ? 1 : 0, aa = a + j * (h2(s, r) - .5) * .05, d = R * (t + j * (h2(r, s + 7) - .5) * .018), x = Math.cos(aa) * d, z = Math.sin(aa) * d + CZ;
    const i = Math.floor(s / 4), f = s % 4 / 4, e = rimY[i] * (1 - f) + rimY[(i + 1) % N] * f;
    return V(x, THREE.MathUtils.lerp(height(x, z), e, ss(t, .92, 1)), z);
  }));
  const groundC = q => {
    const g = GRASS.clone().lerp(GRASS2, noise(q.x * .9, q.z * .9 + 3)).lerp(GRASS3, .55 * ss(noise(q.x * 1.3 + 20, q.z * 1.3), .5, .9));
    const d = DIRT.clone().lerp(DIRT2, noise(q.x * 3, q.z * 3));
    return g.lerp(d, ss(-pathD(q.x, q.z), -.1, .12)).lerp(lin('#6f7f74'), ss(-pondD(q.x, q.z), -1.12, -.95));
  };
  const topC = top.map(R => R.map(groundC));
  for (let r = 0; r < RINGS; r++) for (let s = 0; s < SEG; s++) {
    const n = (s + 1) % SEG, [a, b, c, d] = [top[r][s], top[r][n], top[r + 1][n], top[r + 1][s]], [A, B, C, D] = [topC[r][s], topC[r][n], topC[r + 1][n], topC[r + 1][s]];
    if ((r + s) % 2) { tri(solid, a, b, c, A, B, C); if (r >= 0) tri(solid, a, c, d, A, C, D); } else { tri(solid, a, b, d, A, B, D); tri(solid, b, c, d, B, C, D); }
  }
  // Turf lip and earth body
  const body = (i, k) => { // [drop below rim, share of rim radius]
    const L = [[0, 1], [-.42, 1.015], [-.8, .96], [-1.6, .9], [-2.6, .77], [-3.6, .58], [-4.6, .36], [-5.5, .14]][k], r = RIM[(i + N) % N], e = rimY[(i + N) % N], j = k > 1 ? .16 : k ? .03 : 0;
    const f = L[1] * (1 + (h2(i % N, k * 3.3) - .5) * j * 2), y = e + L[0] + (k === 1 ? (h2(i % N, 8) - .5) * .5 : k > 1 ? (h2(i % N, k + 30) - .5) * .5 : 0);
    return V(r.x * f + (k > 4 ? .25 * (k - 4) * .3 : 0), y, r.z * f + CZ);
  };
  const EARTH = ['#9a7356', '#8a664e', '#a67e5e', '#7d5c49'].map(lin), DEEP = lin('#6a5148');
  for (let k = 0; k < 7; k++) for (let i = 0; i < N; i++) {
    const a = body(i, k), b = body((i + 1) % N, k), c = body((i + 1) % N, k + 1), d = body(i, k + 1);
    const col = () => { if (!k || (k === 1 && rnd() < .22)) return shade(rnd() < .4 ? GRASS3 : GRASS, .04); return shade(EARTH[0].clone().lerp(pick(EARTH), .45).lerp(DEEP, k / 9), .035); };
    if ((i + k) % 2) { tri(solid, a, b, c, col()); tri(solid, a, c, d, col()); } else { tri(solid, a, b, d, col()); tri(solid, b, c, d, col()); }
  }
  { const m = V(.45, rimY[0] - 6.3, CZ + .3); for (let i = 0; i < N; i++) tri(solid, body(i, 7), body((i + 1) % N, 7), m, shade(DEEP)); }
  // A point on the earth body: angle, and depth as a row number that can be fractional
  const onBody = (a, k) => { a = (a % TAU + TAU) % TAU; let i = RIM.findIndex(r => r.a > a); if (i < 0) i = 0; i = (i + N - 1) % N; const n = (i + 1) % N, f = ((a - RIM[i].a + TAU) % TAU) / ((RIM[n].a - RIM[i].a + TAU) % TAU), K = Math.floor(k), g = k - K; return body(i, K).lerp(body(n, K), f).lerp(body(i, K + 1).lerp(body(n, K + 1), f), g); };
  for (const [a, k, s] of [[2.18, 3.0, .85], [1.5, 3.9, .82], [1.02, 3.6, .7], [2.7, 3.1, .7], [.35, 3.2, .8], [3.6, 3.3, .9], [4.4, 3.0, .8], [5.1, 3.6, .85], [5.8, 3.0, .7], [1.8, 5.4, .55]]) { const p = onBody(a, k); boulder(p.x * .96, p.y, (p.z - CZ) * .96 + CZ, s * 1.2, s * 1.05, s * 1.1, { col: pick(STONE).clone().lerp(DEEP, .15), n: 14 }); }

  const G = (x, z, d = 0) => V(x, height(x, z) + d, z);
  // Boulders
  for (const [x, z, sx, sy, sz, m] of [[-4.4, -5.7, 1.05, 1.0, .85, .72], [-3.95, -4.35, .72, .5, .6, .7], [-4.75, -.95, .72, .62, .6, 9], [-5.3, -4.4, .5, .4, .5, .7], [-1.25, -5.0, .4, .3, .35, 9], [-1.75, -4.55, .28, .2, .25, 9], [5.75, -.1, .3, .22, .3, 9], [-3.7, -1.2, .3, .2, .25, 9]]) { const p = G(x, z, sy * .35); boulder(p.x, p.y, p.z, sx * 1.1, sy * 1.12, sz * 1.1, { moss: m }); }
  // Pond edge and waterfall stack
  for (let i = 0; i < 13; i++) { const a = i / 13 * TAU, x = POND.x + Math.cos(a) * POND.rx * 1.06, z = POND.z + Math.sin(a) * POND.rz * 1.1; if (a > 5.2 && a < 6.1) continue; const fr = Math.sin(a) > .1, s = rr(.24, .36) * (fr ? .8 : 1.3); boulder(x, (fr ? -.08 : .02) + s * .15, z, s * 1.6, s * (fr ? .85 : 1.1), s * 1.2, { moss: rnd() < .25 ? .85 : 9 }); }
  const FALL = V(3.72, 1.12, -3.62), FD = V(-.74, 0, .67);
  for (const [x, y, z, s, t] of [[4.35, .2, -2.85, .55, .6], [4.6, .85, -3.1, .5, .5], [3.05, .2, -4.0, .55, .55], [3.0, .7, -4.2, .45, .45], [3.75, .35, -3.8, .72, .62], [4.35, .5, -4.1, .85, .8], [3.65, 1.1, -4.45, .55, .45], [4.55, 1.2, -4.0, .52, .5], [4.2, 1.32, -4.55, .5, .42], [5.2, .35, -3.5, .55, .5], [4.9, .3, -4.7, .6, .55], [3.2, .15, -4.8, .5, .4], [4.72, .15, -2.3, .38, .35]]) boulder(x, y, z, s * 1.12, t * 1.1, s * 1.12, { moss: rnd() < .2 ? .85 : 9 });

  for (const [x, z, s] of [[4.06, -3.27, .27], [3.38, -4.0, .27]]) boulder(x, 1.04, z, s * 1.1, s, s * 1.1);
  // Stone arch with stepped side walls
  { const M = place(1.28, height(1.28, -5.6) - .06, -5.6, -.06), S = () => shade(pick(STONE), .1);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) box(M, s * .98, .2 + i * .38, 0, .5 + (i % 2) * .05, .36, .58, S(), .018);
      box(M, s * .97, 1.6, 0, .66, .15, .7, S(), .012);
      const top = s < 0 ? 5 : 4, reach = s < 0 ? 2.35 : 1.55, step = s < 0 ? .4 : .34;
      for (let r = 0; r < top; r++) { let x = 1.24 - (r % 2) * .08; const end = 1.24 + reach - r * step - .15; while (x < end - .12) { const w = Math.min(rr(.4, .62), end - x); box(M, s * (x + w / 2), .19 + r * .37, rr(-.03, .03), w - .025, .355, .5, S(), .02); x += w; } }
    }
    const n = 9, r0 = .74, r1 = 1.24, y0 = 1.69;
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI + .012, b = (i + 1) / n * Math.PI - .012, o = r1 + (i % 2 ? .05 : 0) + (i === 4 ? .1 : 0), at = (t, r, z) => V(Math.cos(t) * r, y0 + Math.sin(t) * r, z).applyMatrix4(M); hex(solid, [at(a, r0, -.3), at(a, r0, .3), at(b, r0, .3), at(b, r0, -.3), at(a, o, -.3), at(a, o, .3), at(b, o, .3), at(b, o, -.3)], S()); }
    for (const [x, y, w] of [[-1.36, 2.05, .4], [-1.3, 2.4, .32], [1.34, 1.85, .42], [1.3, 2.18, .3]]) box(M, x, y, 0, w, .34, .46, S(), .02);
  }
  // Bench: seat, legs, curved back, gold diamond
  { const bx = -2.4, bz = -2.65, M = place(bx, height(bx, bz) - .03, bz, .645).scale(V(.75, .8, .8)), c = lin('#b3aa9c'), c2 = lin('#a1988c');
    for (const s of [-1, 1]) { box(M, s * .78, .2, 0, .3, .42, .5, c2, .01); box(M, s * .78, .06, .02, .4, .12, .6, c2, .01); }
    box(M, 0, .48, .03, 2.15, .15, .68, c, .01);
    const T = [[-1.02, .52], [-1.02, 1.0], [-.88, 1.1], [-.62, 1.12], [-.42, 1.24], [.42, 1.24], [.62, 1.12], [.88, 1.1], [1.02, 1.0], [1.02, .52]], z0 = -.34, z1 = -.14, f = shade(c, .02), at = ([x, y], z) => V(x, y, z - (y - .5) * .14).applyMatrix4(M);
    for (let i = 0; i < T.length; i++) { const a = T[i], b = T[(i + 1) % T.length]; if (i && i + 1 < T.length) { tri(solid, at(T[0], z1), at(b, z1), at(a, z1), f); tri(solid, at(T[0], z0), at(a, z0), at(b, z0), c2); } const k = shade(c, .05); tri(solid, at(a, z1), at(b, z1), at(b, z0), k); tri(solid, at(a, z1), at(b, z0), at(a, z0), k); }
    const dia = (r, z, k) => { const q = [[0, .87 + r], [r * .82, .87], [0, .87 - r], [-r * .82, .87]].map(p => at(p, z)), m = at([0, .87], z + r * .25); for (let i = 0; i < 4; i++) tri(solid, q[(i + 1) % 4], q[i], m, shade(k, .14)); };
    dia(.23, z1 + .008, c2); dia(.17, z1 + .03, lin('#efe2c4')); dia(.105, z1 + .06, lin('#f0a92e'));
  }
  // Paving
  const slab = (x, z, s, ry) => { const M = place(x, height(x, z) + .02, z, ry); box(M, 0, 0, 0, s * rr(.9, 1.25), .07, s * rr(.7, .95), shade(pick(STONE), .08), .045); };
  for (const [x, z] of [[-1.75, -1.75], [-1.2, -1.65], [-1.95, -1.3], [-1.35, -2.15], [-.85, -2.1], [-1.45, -1.2], [-.45, -3.1], [-.05, -3.35], [-.35, -3.75], [.15, -4.0], [.0, -4.45], [.5, -4.55], [.45, -5.0], [.95, -5.0], [1.05, -5.6], [1.5, -5.5], [1.35, -6.1], [1.35, -6.7]]) slab(x, z, .46, rr(-.5, .5));
  for (let i = 0; i < 46; i++) { const P = pick(PATHS.slice(0, 2)).p, k = Math.floor(rnd() * (P.length - 1)), f = rnd(), x = P[k][0] + (P[k + 1][0] - P[k][0]) * f + rr(-.6, .6), z = P[k][1] + (P[k + 1][1] - P[k][1]) * f + rr(-.6, .6), s = rr(.04, .12); if (inside(x, z) < .94) rock(x, height(x, z) + s * .2, z, s * 1.3, s * .7, s, { d: 0 }); }

  // Fences
  const post = (x, z, h = 1.0) => { const M = place(x, height(x, z), z, rr(-.2, .2), 0, rr(-.03, .03)); box(M, 0, h / 2 - .1, 0, .2, h + .2, .2, WOODC, .008); box(M, 0, h + .03, 0, .24, .07, .24, WOODD, .006); };
  const fence = P => P.forEach((p, i) => { post(p[0], p[1], p[2]); const q = P[i + 1]; if (!q) return; for (const h of [.36, .74]) { const a = G(p[0], p[1], h + rr(-.04, .04)), b = G(q[0], q[1], h + rr(-.04, .04)), L = a.distanceTo(b), m = a.clone().add(b).multiplyScalar(.5); box(place(m.x, m.y, m.z, Math.atan2(-(b.z - a.z), b.x - a.x), 0, Math.asin((b.y - a.y) / L)), 0, 0, 0, L + .1, .13, .07, WOODC, .012); } });
  fence([[.42, 3.72], [1.95, 3.05]]); fence([[4.2, 1.62], [5.35, .55], [6.2, -.95, 1.15]]);
  // Dock: boards run across, the outer half hangs over the edge
  { const M = place(3.62, .1, 3.02, .585, .07), L = 2.5, n = 9;
    for (let i = 0; i < n; i++) box(M, rr(-.03, .03), rr(-.008, .008), (i + .5) / n * L - L / 2, 1.8 + rr(-.06, .06), .07, L / n - .025, shade(lin('#a37450'), .13), .008);
    for (const s of [-1, 1]) { box(M, s * .72, -.11, 0, .13, .15, L + .05, WOODD); box(M, s * .72, -.5, L / 2 - .2, .14, .85, .14, WOODD); hex(solid, [[-.05, -.9, .3], [.05, -.9, .3], [.05, -.76, .3], [-.05, -.76, .3], [-.05, -.24, 1.05], [.05, -.24, 1.05], [.05, -.1, 1.05], [-.05, -.1, 1.05]].map(p => V(p[0] + s * .72, p[1], p[2]).applyMatrix4(M)), WOODD); }
    box(M, 0, -.42, L / 2 - .2, 1.5, .1, .09, WOODD); }

  // Pine: skirts of folded shards
  { const px = -5.05, pz = -2.75, y0 = height(px, pz), A = lin('#557843'), B = lin('#869a55'), D = lin('#3a5a3a'), n = 7;
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU, b = (k + 1) / 6 * TAU, q = (t, r, y) => V(px + Math.cos(t) * r, y0 + y, pz + Math.sin(t) * r), c = shade(WOODD, .12); tri(solid, q(a, .2, -.1), q(b, .13, 1.6), q(b, .2, -.1), c); tri(solid, q(a, .2, -.1), q(a, .13, 1.6), q(b, .13, 1.6), c); }
    for (let i = 0; i < n; i++) { const f = i / (n - 1), y = .62 + f * 2.72, R = 1.12 * (1 - f) + .3 * f, K = 13 - Math.floor(f * 5), H = .78 - f * .1;
      for (let k = 0; k < K; k++) { const a = (k + (i % 2) * .5 + rr(-.12, .12)) / K * TAU, w = TAU / K * .62, r = R * rr(.88, 1.14), q = (t, d, h) => V(px + Math.cos(t) * d, y0 + y + h, pz + Math.sin(t) * d);
        const tip = q(a, r, rr(-.16, -.02)), ml = q(a - w, r * .7, .04), mr = q(a + w, r * .7, .04), ridge = q(a, r * .55, H * .5), up = q(a, .03, H), c = A.clone().lerp(B, rr(.05, .6)), e = c.clone().lerp(D, .55);
        tri(solid, up, ridge, ml, e, c, c); tri(solid, up, mr, ridge, e, c, c); tri(solid, ridge, tip, ml, c, B, c); tri(solid, ridge, mr, tip, c, c, B); } }
    for (let k = 0; k < 6; k++) { const q = t => V(px + Math.cos(t) * .24, y0 + 3.62, pz + Math.sin(t) * .24); tri(solid, V(px, y0 + 4.3, pz), q((k + 1) / 6 * TAU), q(k / 6 * TAU), shade(B)); }
  }

  // Small islets
  for (const [x, y, z, s] of [[-9.6, .4, -3.0, .62], [10.2, 2.3, -5.4, .55], [13.5, .4, -14, .8], [-8, -2, 9, .5]]) { rock(x, y, z, s, s * .42, s * .9, { col: GRASS, j: .1 }); rock(x, y - s * .75, z, s * .86, s * 1.05, s * .8, { col: STONE[1], j: .16 }); }

  // Long edges are split so the baked light can fade across big faces.
  const split = B => { const p = [], c = [], go = (T, C, n) => { let e = -1, m = .62; for (let i = 0; i < 3; i++) { const a = T[i], b = T[(i + 1) % 3], d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (d > m) { m = d; e = i; } } if (e < 0 || n > 7) { p.push(...T.flat()); c.push(...C.flat()); return; }
      const f = (e + 1) % 3, g = (e + 2) % 3, mid = (a, b) => a.map((v, i) => (v + b[i]) / 2), M = mid(T[e], T[f]), K = mid(C[e], C[f]); go([T[e], M, T[g]], [C[e], K, C[g]], n + 1); go([M, T[f], T[g]], [K, C[f], C[g]], n + 1); };
    const at = (a, i) => [a[i], a[i + 1], a[i + 2]]; for (let i = 0; i < B.p.length; i += 9) go([at(B.p, i), at(B.p, i + 3), at(B.p, i + 6)], [at(B.c, i), at(B.c, i + 3), at(B.c, i + 6)], 0); return { p, c }; };
  const mesh = (B, mat, cast) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 3)); if (B.n) g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3)); else g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = cast; group.add(m); if (!mats.includes(mat)) mats.push(mat); return m; };
  const baked = m => { m.onBeforeCompile = s => lit(s, false); m.customProgramCacheKey = () => 'baked'; return m; };
  const solidM = mesh(split(solid), baked(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })), true);
  targets.push({ mesh: solidM, flat: true }); occluders.push(solidM);

  // ---------- Trees, bushes and hanging roots ----------
  const big = makeTree(THREE, 7, { calm: true, lit }); big.group.position.copy(G(-2.6, -5.35, -.04)); big.group.scale.setScalar(1.15); group.add(big.group);
  const rx = 5.3, rz = -3.35, ry = height(rx, rz), at = (l) => l.map(([x, y, z, r]) => [rx + x, ry + y, rz + z, r]);
  const wood = [
    { n: 7, rough: .12, p: at([[0, -.12, 0, .24], [.02, .25, 0, .17], [.05, .8, 0, .135], [0, 1.3, .02, .12], [.04, 1.9, 0, .09], [0, 3, 0, .04]]) },
    { n: 5, p: at([[0, 1.05, 0, .09], [-.32, 1.5, .08, .065], [-.55, 1.95, .1, .035]]) }, { n: 5, p: at([[.02, 1.2, 0, .085], [.3, 1.6, -.04, .06], [.55, 2.0, -.05, .03]]) }, { n: 5, p: at([[0, 1.25, 0, .08], [.05, 1.6, -.3, .05], [0, 2, -.5, .03]]) },
    ...[[.5, .35], [2.2, .4], [3.9, .36], [5.2, .34]].map(([a, l]) => ({ n: 5, p: at([[0, .4, 0, .1], [Math.cos(a) * l * .6, .1, Math.sin(a) * l * .6, .09], [Math.cos(a) * l * 1.5, -.08, Math.sin(a) * l * 1.5, .02]]) })),
  ];
  for (const [a, k, len, r] of [[2.05, 4.6, 1.8, .1], [1.75, 5.0, 2.0, .12], [1.9, 5.8, 1.3, .08], [1.3, 5.2, 1.0, .09], [.72, 3.3, 1.8, .1], [.9, 4.0, 1.3, .08], [3.3, 4.4, 1.6, .1], [4.3, 4.8, 1.8, .1], [5.2, 4.4, 1.7, .1], [2.8, 4.3, 1.1, .07]]) {
    const s = onBody(a, k), ox = Math.cos(a), oz = Math.sin(a), p = [[s.x - ox * .3, s.y + .3, s.z - oz * .3, r]]; let x = s.x, z = s.z;
    for (let i = 1; i <= 4; i++) { x += rr(-.2, .2) + ox * .05; z += rr(-.2, .2) + oz * .05; p.push([x, s.y - len * i / 4, z, r * (1 - i / 4.6)]); }
    wood.push({ n: 5, p });
    for (const i of [1, 2, 3]) { const q = p[i], d = i % 2 ? 1 : -1, b = len * rr(.18, .3); wood.push({ n: 4, p: [[q[0], q[1], q[2], q[3] * .7], [q[0] + d * b * .7 * -oz, q[1] - b * .5, q[2] + d * b * .7 * ox, q[3] * .45], [q[0] + d * b * -oz, q[1] - b * 1.3, q[2] + d * b * ox, .012]] }); }
  }
  const bush = (x, z, r, h, n) => [x, height(x, z) + h * .55, z, r, h, r * .9, n];
  const pads = [
    [rx, ry + 3.0, rz, 1.0, 1.2, .98, 62], [rx + .04, ry + 3.95, rz, .62, .66, .6, 22], [rx - .5, ry + 2.35, rz + .25, .72, .6, .7, 26], [rx + .55, ry + 2.4, rz - .1, .72, .62, .72, 26], [rx + .02, ry + 2.35, rz - .5, .7, .6, .6, 20],
    bush(-1.55, -6.7, .62, .55, 24), bush(-1.0, -7.2, .45, .38, 14), bush(6.0, -2.35, .62, .5, 24), bush(5.45, -1.75, .42, .34, 14), bush(-5.6, -3.9, .5, .42, 16), bush(4.3, -6.1, .55, .45, 18), bush(-5.1, -5.4, .42, .4, 12),
  ];
  const small = makeTree(THREE, 23, { wood, pads, map: big.map, calm: true, lit }); group.add(small.group);
  for (const t of [big, small]) { t.wind.uT = uT; t.wind.uAmp = uAmp; mats.push(t.bark.material, t.cores.material, t.leaves.material); targets.push({ mesh: t.bark, flat: true }, { mesh: t.cores, flat: true }, { mesh: t.leaves, push: .3 }); occluders.push(t.bark, t.cores); }

  // ---------- Instanced plants ----------
  const swayMat = (k, extra) => { const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, ...extra });
    m.onBeforeCompile = s => { s.uniforms.uT = uT; s.uniforms.uAmp = uAmp;
      s.vertexShader = 'uniform float uT, uAmp;\n' + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = vec3(position); { vec3 o = instanceMatrix[3].xyz; float b = position.y * position.y; transformed.x += uAmp * b * ${k} * (sin(uT * 1.7 + o.x * 1.3 + o.z * .8) + .4 * sin(uT * 3.9 + o.x * 5.)); transformed.z += uAmp * b * ${k} * .6 * cos(uT * 1.4 + o.z * 1.7); }`);
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 geometryNormal = normal;'); lit(s, 'blade'); }; m.customProgramCacheKey = () => 'litsway' + k; return m; };
  const plant = (B, list, mat, cast = false) => { const m = mesh(B, mat, cast), I = new THREE.InstancedMesh(m.geometry, mat, list.length), Q = new THREE.Quaternion(), E = new THREE.Euler(); group.remove(m);
    list.forEach((l, i) => { I.setMatrixAt(i, new THREE.Matrix4().compose(l.p, l.q || Q.setFromEuler(E.set(l.t || 0, l.r ?? rnd() * TAU, 0, 'YXZ')), V(l.s, l.s * (l.h || 1), l.s))); I.setColorAt(i, l.c); });
    targets.push({ mesh: I, list }); I.receiveShadow = true; I.castShadow = cast; I.frustumCulled = false; group.add(I); return I; };
  const pt = (B, v, c, n) => { B.p.push(...v); B.c.push(c.r, c.g, c.b); B.n.push(...n); };
  const white = new THREE.Color(1, 1, 1);

  // Where plants may stand
  const SOLID = [[-2.6, -5.35, .62], [rx, rz, .3], [-5.05, -2.75, .3], [-4.4, -5.7, .85], [-3.95, -4.35, .6], [-4.75, -.95, .6], [4.0, -3.8, 1.25], [4.5, -4.6, .5]];
  const free = (x, z, m = .1) => inside(x, z) < .975 && pathD(x, z) > m && pondD(x, z) > 1.32 && !SOLID.some(([a, b, r]) => Math.hypot(x - a, z - b) < r)
    && !(Math.abs((x + 2.4) * .8 - (z + 2.65) * .6) < 1.15 && Math.abs((x + 2.4) * .6 + (z + 2.65) * .8) < .42) && !(Math.abs(z + 5.6) < .36 && x > -2.35 && x < 4.1) && !(Math.abs((x - 3.62) * .834 - (z - 3.02) * .552) < 1 && (x - 3.62) * .552 + (z - 3.02) * .834 > -1.35);

  const blade = { p: [], c: [], n: [] };
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + .4, h = .2 + .16 * h2(i, 2), l = .06 + .13 * h2(i, 5), w = .019, cx = Math.cos(a), cz = Math.sin(a), b = [cx * .035, 0, cz * .035], n = [cx * .25, .95, cz * .25], g0 = new THREE.Color(.5, .56, .45), g1 = new THREE.Color(.86, .92, .75), g2 = new THREE.Color(1.12, 1.1, .86);
    const L = [b[0] - cz * w, 0, b[2] + cx * w], R = [b[0] + cz * w, 0, b[2] - cx * w], mx = b[0] + cx * l * .4, mz = b[2] + cz * l * .4, ML = [mx - cz * w * .8, h * .6, mz + cx * w * .8], MR = [mx + cz * w * .8, h * .6, mz - cx * w * .8], T = [b[0] + cx * l, h, b[2] + cz * l];
    for (const [v, c] of [[L, g0], [R, g0], [MR, g1], [L, g0], [MR, g1], [ML, g1], [ML, g1], [MR, g1], [T, g2]]) pt(blade, v, c, n); }
  const tufts = [];
  for (let i = 0; i < 20000 && tufts.length < 6800; i++) { const x = rr(-7, 7), z = rr(-8.2, 4.8); if (!free(x, z)) continue; const t = inside(x, z), d = noise(x * .8 + 4, z * .8), e = ss(t, .75, .97), front = ss(z, .2, 2.5); if (rnd() > .08 + 1.1 * ss(d, .35, .8) + .55 * e + .3 * front) continue;
    tufts.push({ p: G(x, z, -.02), s: rr(.42, .62) * (1 + .3 * e + .15 * front) * (pathD(x, z) < .3 ? .75 : 1), h: rr(.85, 1.35), c: GRASS.clone().lerp(GRASS2, .2 + .6 * noise(x * .6, z * .6) + rr(0, .2)).lerp(GRASS3, rnd() * .2).multiplyScalar(1.02) }); }
  plant(blade, tufts, swayMat('.35'));

  // Ferns
  const fern = { p: [], c: [], n: [] };
  for (let f = 0; f < 11; f++) { const a = f / 11 * TAU + h2(f, 1) * .4, L = .8 + .35 * h2(f, 3), lift = .75 + .5 * h2(f, 6), cx = Math.cos(a), cz = Math.sin(a), at = s => [cx * L * s, .04 + lift * Math.sin(s * 2.35) * .72, cz * L * s], K = 11;
    for (let k = 1; k <= K; k++) { const s = k / (K + .6), p = at(s), q = at(s + .085), w = .36 * Math.sin(Math.min(1, s * 1.5 + .22) * 1.57) * (1.08 - s), e = at(Math.min(1.06, s + .16)), g = new THREE.Color(.62 + .55 * s, .68 + .5 * s, .55 + .3 * s);
      for (const d of [-1, 1]) for (const v of [p, q, [e[0] - cz * w * d, e[1] - .05, e[2] + cx * w * d]]) pt(fern, v, g, [cx * .35 - cz * d * .25, .88, cz * .35 + cx * d * .25]); } }
  const ferns = [[-6.0, -.75, 1.05], [-5.2, .15, 1.2], [-4.45, .75, 1.1], [-5.55, 1.05, .85], [-4.05, .05, .8], [-6.15, -1.9, .8], [-3.75, 1.65, .7], [3.0, -6.7, .7], [-6.1, -4.1, .75], [5.0, -5.4, .7], [-3.3, -7.2, .7]];
  plant(fern, ferns.map(([x, z, s]) => ({ p: G(x, z, -.02), s: s * .66, c: lin('#6c8f48').lerp(lin('#90a758'), rnd() * .6) })), swayMat('.05'), true);

  // Flowers: stem in the vertex colour, so each kind has its own mesh
  const stem = (B, h) => { const c = lin('#6d8b40'); for (const [x, z] of [[.008, 0], [0, .008]]) for (const v of [[-x, 0, -z], [x, 0, z], [0, h, 0]]) pt(B, v, c, [0, 1, 0]); };
  const daisy = { p: [], c: [], n: [] }; stem(daisy, .27);
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, r = .034, w = .3; for (const v of [[0, .27, 0], [Math.cos(a - w) * r, .28, Math.sin(a - w) * r], [Math.cos(a + w) * r, .28, Math.sin(a + w) * r]]) pt(daisy, v, lin('#efe8dc'), [0, 1, .15]); }
  for (let i = 0; i < 6; i++) for (const v of [[0, .29, 0], [Math.cos(i / 6 * TAU) * .012, .282, Math.sin(i / 6 * TAU) * .012], [Math.cos((i + 1) / 6 * TAU) * .012, .282, Math.sin((i + 1) / 6 * TAU) * .012]]) pt(daisy, v, lin('#f2b63c'), [0, 1, 0]);
  const spike = (lo, hi, bell) => { const B = { p: [], c: [], n: [] }; stem(B, .62); const K = 8; for (let k = 0; k < K; k++) for (let j = 0; j < 4; j++) { const f = k / (K - 1), a = (j + k * .5) / 4 * TAU, r = .078 * (1 - f * .75), y = .25 + f * .36, w = .5, c = lin(lo).lerp(lin(hi), f * .7 + h2(k, j) * .3), n = [Math.cos(a) * .7, .6, Math.sin(a) * .7]; for (const v of [[0, y + .05, 0], [Math.cos(a - w) * r, y - bell, Math.sin(a - w) * r], [Math.cos(a + w) * r, y - bell, Math.sin(a + w) * r]]) pt(B, v, c, n); } return B; };
  const patch = (list, s0, s1, need = .02) => list.flatMap(([x, z, r, n]) => Array.from({ length: n }, () => { const a = rnd() * TAU, d = Math.sqrt(rnd()) * r; return [x + Math.cos(a) * d, z + Math.sin(a) * d]; }).filter(([x, z]) => free(x, z, need)).map(([x, z]) => ({ p: G(x, z), s: rr(s0, s1), t: rr(0, .45), c: white })));
  plant(daisy, patch([[1.1, 2.4, .85, 42], [.4, 3.1, .7, 24], [-2.2, .2, .9, 26], [-1.2, -.6, .7, 14], [4.1, -.5, 1.0, 26], [2.4, -.4, .8, 12], [2.6, -5.0, .5, 10], [-3.4, -4.0, .7, 10], [-3.2, 2.6, .8, 14], [4.2, .8, .6, 12], [0, -7.2, .8, 12], [-4.4, -7, .8, 10]], .85, 1.2), swayMat('.12'));
  plant(spike('#5468c4', '#93a5ee', .035), patch([[-3.3, -.7, .75, 22], [-5.6, .35, .4, 8], [-4.6, 1.5, .5, 10], [-.5, -6.4, .6, 20], [3.9, -.7, .55, 16], [5.2, -.9, .5, 12], [-2.9, .8, .4, 8], [2.2, -7.2, .5, 9]], .68, 1.0), swayMat('.1'));
  plant(spike('#d98a2c', '#f7d06a', .02), patch([[-1.55, -4.2, .45, 14], [3.4, -6.4, .5, 14], [5.0, -1.6, .55, 14], [5.9, -1.4, .4, 10], [-3.0, -3.5, .4, 7], [6.1, -3.4, .3, 7]], .65, 1.0), swayMat('.1'));

  // Ivy: strands over the rim, a mat on the front face, and growth on the arch
  const ivy = { p: [], c: [], n: [] };
  for (const s of [-1, 1]) for (const T of [[[0, .1, 0], [s * .5, .32, -.06], [s * .28, -.3, -.03]], [[0, .1, 0], [s * .28, -.3, -.03], [0, -.62, .05]]]) for (const v of T) pt(ivy, v, new THREE.Color(s > 0 ? 1.1 : .86, s > 0 ? 1.1 : .9, .85), [s * .25, .35, .9]);
  const leavesL = [], leaf = (p, out, s) => { s *= .58; const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), out.clone().add(V(rr(-.5, .5), rr(-.1, .6), rr(-.5, .5))).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), rr(-.6, .6))); leavesL.push({ p, q, s, c: lin('#5f8a42').lerp(lin('#8fae55'), rnd() * .8) }); };
  const strand = (a, len, n = 3) => { for (let k = 0; k < n; k++) { const b = a + (k - (n - 1) / 2) * .045, L = len * rr(.6, 1.05), out = V(Math.cos(b), 0, Math.sin(b)); for (let d = 0; d < L; d += .045) { const p = onBody(b, 0); p.addScaledVector(out, .1 + .04 * Math.sin(d * 4 + k)); p.y -= d - .06; p.x += Math.sin(d * 2.3 + a * 9) * .06; leaf(p, out, .17 * (1 - .45 * d / L) * rr(.8, 1.2)); } } };
  for (const [a, l, n] of [[2.32, 2.9, 3], [2.5, 2.0, 3], [2.68, 1.3, 2], [1.02, 1.6, 2], [.5, 2.6, 4], [.36, 1.7, 3], [3.3, 2.2, 3], [3.9, 1.6, 3], [4.6, 2.6, 4], [5.3, 1.8, 3], [5.9, 2.3, 3]]) strand(a, l, n);
  for (let i = 0; i < 620; i++) { const f = Math.sqrt(rnd()), k = 1 + f * 4.6, a = 1.18 + rr(-.17, .17) * (1.25 - f * .6), p = onBody(a, k), out = V(Math.cos(a), .1, Math.sin(a)); p.addScaledVector(out, .1); leaf(p, out, rr(.14, .23)); }
  for (let i = 0; i < 360; i++) { const f = rnd(), x = -.98 + rr(-.26, .26) - (f > .6 ? rr(0, .35) : 0), y = f * 2.35; leaf(V(1.28 + x, .05 + y, -5.6 + .33 + .06 * rnd()), V(0, 0, 1), rr(.13, .2)); }
  for (let i = 0; i < 260; i++) { const t = rr(1.45, 2.7), r = 1.28; leaf(V(1.28 + Math.cos(t) * r, 1.72 + Math.sin(t) * r + .03, -5.6 + rr(-.32, .36)), V(Math.cos(t) * .6, .6, .6), rr(.14, .22)); }
  for (let i = 0; i < 120; i++) leaf(V(1.28 + 1.55 + rr(-.3, .3), .1 + rnd() * 1.1, -5.6 + .32), V(0, 0, 1), rr(.13, .2));
  plant(ivy, leavesL, swayMat('.02'), true);

  // ---------- Water ----------
  const uRefl = { value: new THREE.Color(.33, .42, .62) };
  const noiseGL = 'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}';
  const water = (g, frag, extra) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uT, uRefl, uSh: { value: .95 } }, transparent: true, side: THREE.DoubleSide, vertexShader: 'varying vec2 vU; varying vec3 vW; void main(){vU=uv;vW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}', fragmentShader: `uniform float uT, uSh; uniform vec3 uRefl; varying vec2 vU; varying vec3 vW; ${noiseGL} void main(){${frag}}`, ...extra })); group.add(m); mats.push(m.material); return m; };
  const foot = V(3.2, POND.y, -3.12);
  const pool = new THREE.CircleGeometry(1, 40); pool.rotateX(-Math.PI / 2);
  const p1 = water(pool, `vec2 p=vW.xz; float r=length(vU-.5)*2., d=distance(p,vec2(${foot.x},${foot.z}));
    vec2 q=p*2.6+vec2(n(p*1.7+uT*.25),n(p*1.7-uT*.2+7.))*.9; float c=abs(n(q+uT*.15)-.5)*2.;
    vec3 k=mix(vec3(.24,.50,.60),vec3(.49,.73,.77),smoothstep(.25,1.,r)); k=mix(k,vec3(.80,.91,.92),smoothstep(.07,.01,c)*.28);
    float w=sin(d*15.-uT*3.5)*.5+.5; k=mix(k,vec3(.93,.98,.98),smoothstep(.72,.95,w)*smoothstep(1.5,.25,d)*.7); k=mix(k,vec3(.97,1.,1.),smoothstep(.42,.12,d+n(p*9.+uT)*.2)); k=pow(k,vec3(2.2))*vec3(.50,.66,.72)*uSh; vec3 e=normalize(cameraPosition-vW); float fr=pow(1.-max(e.y,0.),3.); k=mix(k,uRefl,fr*.65); gl_FragColor=vec4(k,.95);`);
  p1.position.set(POND.x, POND.y, POND.z); p1.scale.set(POND.rx * 1.1, 1, POND.rz * 1.14);
  const p2 = water(pool, 'float c=abs(n(vW.xz*5.+uT*.5)-.5)*2.; gl_FragColor=vec4(mix(vec3(.45,.70,.77),vec3(.88,.96,.97),smoothstep(.16,.02,c)*.7),.95); gl_FragColor.rgb=pow(gl_FragColor.rgb,vec3(2.2))*.8;');
  p2.position.set(FALL.x + .2, FALL.y - .02, FALL.z - .18); p2.scale.set(.36, 1, .36);
  { const P = [[-.12, 0], [.1, -.02], [.27, -.14], [.36, -.4], [.41, -.75], [.44, -1.2]], pos = [], uv = [], ix = [], X = V(FD.z, 0, -FD.x), W = 4; let L = 0;
    P.forEach(([o, y], i) => { if (i) L += Math.hypot(o - P[i - 1][0], y - P[i - 1][1]); for (let k = 0; k <= W; k++) { const s = k / W - .5, b = o + (.25 - s * s) * .16, v = FALL.clone().addScaledVector(FD, b + .17).addScaledVector(X, s * (.56 + i * .035)); pos.push(v.x, v.y + y, v.z); uv.push(k / W, L); if (i && k) { const a = i * (W + 1) + k; ix.push(a - W - 2, a - 1, a, a - W - 2, a, a - W - 1); } } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
    water(g, 'float s=n(vec2(vU.x*11.,vU.y*2.2-uT*2.6)), e=smoothstep(0.,.12,vU.x)*smoothstep(1.,.88,vU.x); vec3 k=mix(vec3(.50,.75,.83),vec3(.96,.99,1.),smoothstep(.42,.72,s)); k=mix(k,vec3(1.),smoothstep(1.,1.35,vU.y)*.7); gl_FragColor=vec4(pow(k,vec3(2.2))*.95,(.72+.25*s)*mix(e,1.,.35));'); }

  // ---------- Sky, clouds, far peaks, drifting motes ----------
  const dome = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uT, uBlue, uSun },
    vertexShader: 'varying vec3 vD; void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uT, uBlue; uniform vec3 uSun; varying vec3 vD; ${noiseGL}
      float n3(vec3 p){float i=floor(p.y),f=fract(p.y);f=f*f*(3.-2.*f);return mix(n(p.xz+i*17.3),n(p.xz+(i+1.)*17.3),f);}
      void main(){ vec3 d=normalize(vD); float y=d.y;
        
        // Pastel after-world: deep blue overhead, lavender, a peach band, blue mist below
        vec3 k=mix(vec3(.40,.57,.78),vec3(.93,.74,.66),smoothstep(-.74,-.40,y)); k=mix(k,vec3(.68,.64,.80),smoothstep(-.40,-.20,y)); k=mix(k,vec3(.50,.62,.84),smoothstep(-.22,.06,y)); k=mix(k,vec3(.20,.39,.71),smoothstep(.02,.75,y));
        vec3 b=mix(vec3(.30,.60,.86),vec3(.52,.79,.95),smoothstep(-.8,-.15,y)); b=mix(b,vec3(.22,.53,.86),smoothstep(-.12,.25,y)); b=mix(b,vec3(.09,.33,.70),smoothstep(.15,.9,y)); k=mix(k,b,uBlue);
        vec3 p=d*vec3(4.,10.,4.)+vec3(uT*.01,0.,0.); float f=n3(p)*.5+n3(p*2.1)*.27+n3(p*4.3)*.15+n3(p*8.7)*.08;
        float c=smoothstep(.585,.66,f)*smoothstep(.7,0.,y)*mix(.75,.95,uBlue); float sh=smoothstep(.62,.80,f); k=mix(k,mix(mix(vec3(1.,.90,.84),vec3(.80,.74,.84),sh),mix(vec3(1.,.99,.97),vec3(.80,.87,.95),sh),uBlue),c);
        vec3 s=normalize(uSun*vec3(1.,.8,1.)); float g=max(dot(d,s),0.); k+=vec3(.42,.28,.10)*(pow(g,14.)+.35*pow(g,3.))*(1.-.4*uBlue);
        gl_FragColor=vec4(pow(k,vec3(2.2)),1.); }` }));
  dome.renderOrder = -1; group.add(dome);
  const CL = lin('#e6d9cf'), CD = lin('#cfc4d2');
  const cloud = (x, y, z, s) => { const n = 7; for (let i = 0; i < n; i++) { const f = i / (n - 1) - .5, r = s * (1 - Math.abs(f) * 1.15) * rr(.75, 1.1) * .62; rock(x + f * s * 3.1, y + r * .35 + rr(-.1, .1) * s, z + rr(-.4, .4) * s, r * 1.35, r * .85, r, { B: sky, j: .07, v: .04, col: CL, tone: (k, m) => k.lerp(CD, ss(-m.y, -.25, .8) * .75) }); } };
  for (const c of [[-11.4, -3.6, 1.6, 1.8], [11.2, -5.6, 3.6, 2.3], [12.2, -1.0, -2.6, 1.15], [-15, 1.6, -13, 1.2], [-13, -7, -16, 2.4], [9, -6, -19, 2.6], [17, -4, 13, 2], [-16, -6, 14, 2.2], [27, -9, 21, 2.4], [-20, -3, -3, 1.6], [21, -7, -8, 2.2]]) cloud(...c);
  targets.push({ mesh: mesh(sky, baked(new THREE.MeshLambertMaterial({ vertexColors: true })), false), open: true });
  // Peaks fade to nothing at the foot, so they seem to stand in the mist
  { const fp = [], fc = [];
    for (const [x, z, r, h] of [[-17, -17, 8, 10], [-24, -23, 9, 8], [-9, -21, 7, 6], [17, -31, 9, 6], [26, -15, 9, 8], [20, 24, 10, 9], [-21, 21, 10, 8], [0, 34, 10, 7]]) {
      const y = -31, K = 12, m = V(x, y + h, z), R = (k, q, t) => { k %= K; const a = (k + (h2(k, x) - .5) * .6) / K * TAU, d = r * q * (k % 2 ? 1.15 : .62) * (.8 + .4 * h2(k + x, 3)); return V(x + Math.cos(a) * d, y + h * (t + (k % 2 ? .1 : -.08) * t), z + Math.sin(a) * d); };
      const put = (a, b, c, k, A) => [a, b, c].forEach((v, i) => { fp.push(v.x, v.y, v.z); fc.push(k.r, k.g, k.b, A[i]); });
      for (let k = 0; k < K; k++) { const a = R(k, .3, .66), b = R(k + 1, .3, .66), c = R(k + 1, 1, 0), d = R(k, 1, 0), n = b.clone().sub(m).cross(a.clone().sub(m)).normalize(), l = clamp(.5 + .7 * (n.x * .7 + n.z * .5) * Math.sign(n.y || 1), 0, 1), rk = lin('#8fa3c4').lerp(lin('#b9bccd'), l), sn = lin('#b4c4de').lerp(lin('#f1ebea'), l); put(m, b, a, sn, [.85, .75, .75]); put(a, b, c, rk, [.65, .65, 0]); put(a, c, d, rk, [.65, 0, 0]); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(fc, 4));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false })); m.renderOrder = -.5; group.add(m); mats.push(m.material); }
  const mp = []; for (let i = 0; i < 90; i++) mp.push(rr(-9, 9), rr(-2, 6), rr(-9, 6));
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3));
  group.add(new THREE.Points(mg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT }, vertexShader: 'uniform float uT; varying float vA; void main(){vec3 p=position; p.y+=.35*sin(uT*.3+p.x*3.); p.x+=.3*sin(uT*.22+p.z*2.); vA=.45+.45*sin(uT*.9+p.x*7.); vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=clamp(130./-m.z,2.,9.);}', fragmentShader: 'varying float vA; void main(){float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(1.,.95,.78,smoothstep(1.,.1,d)*vA*.8);}' })));

  // ---------- Baked light: one RGB per vertex, or per plant ----------
  // Open sky seen in a direction, in the same linear units as the sun.
  const S0 = new THREE.Color(.20, .235, .33), S1 = new THREE.Color(.27, .34, .52), S2 = new THREE.Color(.40, .33, .33);
  const skyLight = (d, o = new THREE.Color()) => d.y > 0 ? o.copy(S2).lerp(S1, ss(d.y, 0, .5)) : o.copy(S2).lerp(S0, ss(-d.y, 0, .5));
  const n1 = V(0, 0, 0), k1 = new THREE.Color(); let need = 0, at0 = 0;
  for (const t of targets) { t.count = t.list ? t.list.length : t.mesh.geometry.attributes.position.count; if (!t.open) need += t.count * 3; }
  const ok = bake && bake.length === need;
  for (const t of targets) {
    const a = new Uint8Array(t.count * 3);
    if (ok && !t.open) { a.set(bake.subarray(at0, at0 + a.length)); at0 += a.length; }
    else { const N = t.mesh.geometry.attributes.normal; for (let i = 0; i < t.count; i++) { t.list ? n1.set(0, 1, 0) : n1.fromBufferAttribute(N, i); skyLight(n1.multiplyScalar(.6), k1); ['r', 'g', 'b'].forEach((c, j) => { a[i * 3 + j] = Math.sqrt(k1[c] / RANGE) * 255; }); } }
    t.mesh.geometry.setAttribute('aIrr', t.list ? new THREE.InstancedBufferAttribute(a, 3, true) : new THREE.BufferAttribute(a, 3, true));
  }

  let tris = 0, draws = 0; group.traverse(o => { if (o.geometry && !o.isPoints) { draws++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } });
  return { group, height, inside, uT, uAmp, uBlue, uAmb, uRefl, mats, targets, occluders, skyLight, need, RANGE, baked: ok, pond: p1, stats: { tris: Math.round(tris), draws: draws + 1, width: 13.9, depth: 12.9 } };
}
