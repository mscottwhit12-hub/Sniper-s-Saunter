// Shared tools for the forest: random numbers, noise, mesh buffers, chamfered stones, plane-cut rocks, and the list of solid things.
// Units: metres, +y up, -z north. Colours are linear RGB arrays.
function makeKit(THREE) {
  const K = {}, clamp = K.clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = K.lerp = (a, b, t) => a + (b - a) * t;
  const ss = K.ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };   // works with a > b too
  K.rng = seed => { const f = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.r = (a, b) => a + (b - a) * f(); f.pick = a => a[Math.floor(f() * a.length)]; return f; };
  const h2 = K.h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = K.noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v; };
  K.fbm = (x, y, n = 4) => { let s = 0, a = .5; for (let i = 0; i < n; i++) { s += a * noise(x, y); x = x * 2.03 + 17; y = y * 2.03 + 9; a *= .5; } return s; };
  K.lin = h => { const c = new THREE.Color(h).convertSRGBToLinear(); return [c.r, c.g, c.b]; };
  K.mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; K.mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  // Distance from a point to a polyline [[x, z, ...extra]]; extras are interpolated.
  K.poly = (P, x, z) => { let best = 1e9, out = null; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (d < best) { best = d; out = { d, i, t, e: a.slice(2).map((v, k) => lerp(v, b[k + 2], t)), side: Math.sign((x - a[0]) * dz - (z - a[1]) * dx) }; } } return out; };

  /* ---------- buffers ---------- */
  K.buf = () => ({ p: [], c: [], i: [] });
  K.vert = (B, x, y, z, c) => { B.p.push(x, y, z); B.c.push(c[0], c[1], c[2]); return B.p.length / 3 - 1; };
  K.tri = (B, a, b, c, ca, cb = ca, cc = ca) => { const i = K.vert(B, ...a, ca); K.vert(B, ...b, cb); K.vert(B, ...c, cc); B.i.push(i, i + 1, i + 2); };
  K.geo = (B, extra) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 3)); for (const k in extra || {}) g.setAttribute(k, new THREE.Float32BufferAttribute(...extra[k])); g.setIndex(B.i); g.computeVertexNormals();
    if (B.m) { const n = g.attributes.normal; for (const [i0, i1, x, y, z, lift] of B.m) for (let i = i0; i < i1; i++) { let a = B.p[i * 3] - x, b = B.p[i * 3 + 1] - y, c = B.p[i * 3 + 2] - z; const l = Math.hypot(a, b, c) || 1; b = b / l + (lift || 0); a /= l; c /= l; const k = Math.hypot(a, b, c) || 1; n.setXYZ(i, a / k, b / k, c / k); } } return g; };
  // Marks what was added since vertex i0 as one mass around a point, so light wraps round it as a whole.
  K.mass = (B, i0, x, y, z, lift) => { (B.m = B.m || []).push([i0, B.p.length / 3, x, y, z, lift]); };

  /* ---------- a stone with chamfered edges, from 8 corners: corner i has x = bit 0, y = bit 1, z = bit 2 ---------- */
  K.ao = null;   // set to (x, y, z) => 0..1 while building, to darken creases
  const EDGES = [], FACES = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];
  for (let a = 0; a < 3; a++) for (let i = 0; i < 8; i++) if (!(i >> a & 1)) EDGES.push([i, i | 1 << a, a]);
  K.stone = (B, q, bev, col, o = {}) => {
    const n0 = B.p.length / 3, c = [0, 1, 2].map(k => q.reduce((s, v) => s + v[k], 0) / 8);
    for (let i = 0; i < 8; i++) { const u = [1, 2, 4].map(b => { const n = q[i ^ b], d = [n[0] - q[i][0], n[1] - q[i][1], n[2] - q[i][2]], l = Math.hypot(...d) || 1, k = Math.min(bev, l * .35) / l; return [d[0] * k, d[1] * k, d[2] * k]; });
      for (let a = 0; a < 3; a++) { const s = u[(a + 1) % 3], t = u[(a + 2) % 3], x = q[i][0] + s[0] + t[0], y = q[i][1] + s[1] + t[1], z = q[i][2] + s[2] + t[2], k = (K.ao ? K.ao(x, y, z) : 1) * (a === 1 && i & 2 ? 1.05 : 1); K.vert(B, x, y, z, [col[0] * k, col[1] * k, col[2] * k]); } }
    const P = B.p, put = (a, b, d) => { if (o.open && !(Math.floor(a / 3) & 2) && !(Math.floor(b / 3) & 2) && !(Math.floor(d / 3) & 2)) return; const A = (n0 + a) * 3, D = (n0 + b) * 3, E = (n0 + d) * 3, ux = P[D] - P[A], uy = P[D + 1] - P[A + 1], uz = P[D + 2] - P[A + 2], vx = P[E] - P[A], vy = P[E + 1] - P[A + 1], vz = P[E + 2] - P[A + 2];
      const s = (uy * vz - uz * vy) * ((P[A] + P[D] + P[E]) / 3 - c[0]) + (uz * vx - ux * vz) * ((P[A + 1] + P[D + 1] + P[E + 1]) / 3 - c[1]) + (ux * vy - uy * vx) * ((P[A + 2] + P[D + 2] + P[E + 2]) / 3 - c[2]); s > 0 ? B.i.push(n0 + a, n0 + b, n0 + d) : B.i.push(n0 + a, n0 + d, n0 + b); };
    for (const [a, b, d] of FACES) for (let s = 0; s < 2; s++) { const v = (x, y) => ((s << a) | (x << b) | (y << d)) * 3 + a; put(v(0, 0), v(1, 0), v(1, 1)); put(v(0, 0), v(1, 1), v(0, 1)); }
    for (const [i, j, a] of EDGES) { const b = (a + 1) % 3, d = (a + 2) % 3; put(i * 3 + b, i * 3 + d, j * 3 + d); put(i * 3 + b, j * 3 + d, j * 3 + b); }
    for (let i = 0; i < 8; i++) put(i * 3, i * 3 + 1, i * 3 + 2);
  };
  // Flagstone: a flat stone with a worn outline. ring = corners in order, yAt(x, z) = height of its top.
  K.flag = (B, ring, yAt, h, bev, col, R) => {
    const P = []; ring.forEach((p, i) => { const n = ring.length, a = ring[(i + n - 1) % n], b = ring[(i + 1) % n], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), ca = Math.min(R.r(.015, .085), la * .32) / la, cb = Math.min(R.r(.015, .085), lb * .32) / lb; P.push([lerp(p[0], a[0], ca), lerp(p[1], a[1], ca)], [lerp(p[0], b[0], cb), lerp(p[1], b[1], cb)]); });
    const n = P.length, cx = P.reduce((s, p) => s + p[0], 0) / n, cz = P.reduce((s, p) => s + p[1], 0) / n, k0 = B.p.length / 3, rows = [[1, -h, .5], [1, -bev * .8, .92], [0, 0, 1.03]]; let area = 0; P.forEach((p, i) => { const q = P[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; });
    for (const [out, dy, c] of rows) for (const p of P) { const d = Math.hypot(p[0] - cx, p[1] - cz), f = out ? 1 : 1 - bev * R.r(.8, 1.5) / d, x = cx + (p[0] - cx) * f, z = cz + (p[1] - cz) * f; K.vert(B, x, yAt(x, z) + dy + (out ? 0 : R.r(-.003, .003)), z, K.mul(col, c)); } const m = K.vert(B, cx, yAt(cx, cz) + .002, cz, K.mul(col, 1.05));
    const t = (a, b, c) => area < 0 ? B.i.push(a, b, c) : B.i.push(a, c, b); for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { const a = k0 + r * n + i, b = k0 + r * n + (i + 1) % n; t(a, b, b + n); t(a, b + n, a + n); } for (let i = 0; i < n; i++) t(k0 + 2 * n + i, k0 + 2 * n + (i + 1) % n, m); };
  // Box-shaped stone in a turned frame: centre (x, y, z), half sizes, direction (ux, uz) of its long side, corner jitter.
  K.block = (B, x, y, z, hl, hh, ht, ux, uz, col, R, j = .012, bev = .022, o) => { const q = []; for (let i = 0; i < 8; i++) { const a = (i & 1 ? hl : -hl) + R.r(-j, j), b = (i & 2 ? hh : -hh) + R.r(-j, j), d = (i & 4 ? ht : -ht) + R.r(-j, j); q.push([x + ux * a - uz * d, y + b, z + uz * a + ux * d]); } K.stone(B, q, bev, col, o); };

  /* ---------- things that stop him or that he can stand on, in a 1 m hash ---------- */
  const cells = new Map(), solids = K.solids = [], key = (i, j) => i * 4096 + j;
  const enter = (s, x0, x1, z0, z1) => { solids.push(s); for (let i = Math.floor(x0); i <= Math.floor(x1); i++) for (let j = Math.floor(z0); j <= Math.floor(z1); j++) { const k = key(i + 1000, j + 1000); let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(s); } };
  const NONE = []; K.near = (x, z) => cells.get(key(Math.floor(x) + 1000, Math.floor(z) + 1000)) || NONE;
  // Each solid answers span(x, z) with [bottom, top] or null.
  K.solidBox = (x, z, hl, ht, ux, uz, y0, y1) => { const ex = Math.abs(ux) * hl + Math.abs(uz) * ht, ez = Math.abs(uz) * hl + Math.abs(ux) * ht, r = [y0, y1]; enter({ span: (a, b) => { const dx = a - x, dz = b - z; return Math.abs(dx * ux + dz * uz) <= hl && Math.abs(dz * ux - dx * uz) <= ht ? r : null; } }, x - ex, x + ex, z - ez, z + ez); };
  K.solidPost = (x, z, rad, y0, y1) => { const r = [y0, y1]; enter({ span: (a, b) => (a - x) ** 2 + (b - z) ** 2 <= rad * rad ? r : null }, x - rad, x + rad, z - rad, z + rad); };
  // Anything with its own shape: span(x, z) gives [bottom, top] or null.
  K.solidShape = (x0, x1, z0, z1, span) => enter({ span }, x0, x1, z0, z1);
  // A round limb from a to b, [x, y, z, radius] each: roots, logs.
  K.solidLimb = (a, b) => { const dx = b[0] - a[0], dz = b[2] - a[2], L = dx * dx + dz * dz || 1e-9, m = Math.max(a[3], b[3]), r = [0, 0]; K.solidShape(Math.min(a[0], b[0]) - m, Math.max(a[0], b[0]) + m, Math.min(a[2], b[2]) - m, Math.max(a[2], b[2]) + m, (x, z) => { const t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / L, 0, 1), d = (x - a[0] - dx * t) ** 2 + (z - a[2] - dz * t) ** 2, q = lerp(a[3], b[3], t); if (d > q * q * .92) return null; const y = lerp(a[1], b[1], t), h = Math.sqrt(q * q - d); r[0] = y - h; r[1] = y + h; return r; }); };
  const solidHull = (P, x0, x1, z0, z1) => enter({ span: (a, b) => { let lo = -1e9, hi = 1e9; for (const [nx, ny, nz, w] of P) { const s = w - nx * a - nz * b; if (Math.abs(ny) < 1e-6) { if (s < 0) return null; } else if (ny > 0) hi = Math.min(hi, s / ny); else lo = Math.max(lo, s / ny); if (lo > hi) return null; } return [lo, hi]; } }, x0, x1, z0, z1);

  /* ---------- rock: a ball cut by planes, so it has large flat faces ---------- */
  // Every face is broken into more facets: a point on each edge and one in the middle, pushed in or out by noise of where it is,
  // so the two faces sharing an edge move it alike and no crack opens. Collisions keep the plain plane-cut shape.
  K.rocks = [];   // what moss.js grows on: every face of every rock, as triangles with their normal
  const lump = a => noise(a[0] * 5.3 + a[1] * 3.1 + 11, a[2] * 5.3 - a[1] * 4.7 + 3);
  K.rock = (B, R, x, y, z, sx, sy, sz, o = {}) => {
    const fine = !o.ghost, amp = Math.min(.24, .24 * Math.min(sx, sy, sz)), rec = { x, y, z, sx, sy, sz, walk: o.walk, faces: [] }; if (fine) K.rocks.push(rec);
    const push = a => { const d = [(a[0] - x) / (sx * sx), (a[1] - y) / (sy * sy), (a[2] - z) / (sz * sz)], l = Math.hypot(...d) || 1, k = amp * (lump(a) - .58) / l; return [a[0] + d[0] * k, a[1] + (o.top ? 0 : d[1] * k), a[2] + d[2] * k]; };
    const n = o.n || 13, ry = R() * 6.28, col = o.col, P = []; const tilt = o.tilt || .28;
    for (let i = 0; i < n; i++) { const h = 1 - 2 * (i + .5) / n, a = i * 2.39996 + ry, s = Math.sqrt(1 - h * h), d = [Math.cos(a) * s + R.r(-tilt, tilt), h + R.r(-.2, .2), Math.sin(a) * s + R.r(-tilt, tilt)], l = Math.hypot(...d); P.push([d[0] / l, d[1] / l, d[2] / l, R.r(.74, .98)]); }
    if (o.top) P[0] = [0, 1, 0, o.top];   // a block with a level top
    const box = [1e9, -1e9, 1e9, -1e9], cy = o.ground;
    P.forEach((p, i) => {
      let u = [p[1], -p[0], 0]; if (Math.hypot(...u) < .1) u = [0, p[2], -p[1]]; let l = Math.hypot(...u); u = u.map(k => k / l); const v = [p[1] * u[2] - p[2] * u[1], p[2] * u[0] - p[0] * u[2], p[0] * u[1] - p[1] * u[0]];
      let q = [[-3, -3], [3, -3], [3, 3], [-3, 3]].map(([a, b]) => [0, 1, 2].map(k => p[k] * p[3] + u[k] * a + v[k] * b));
      P.forEach((c, j) => { if (j === i || !q.length) return; const r = []; q.forEach((a, k) => { const b = q[(k + 1) % q.length], da = a[0] * c[0] + a[1] * c[1] + a[2] * c[2] - c[3], db = b[0] * c[0] + b[1] * c[1] + b[2] * c[2] - c[3]; if (da <= 0) r.push(a); if (da * db < 0) { const t = da / (da - db); r.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]); } }); q = r; });
      if (q.length < 3) return;
      const W = q.map(a => [x + a[0] * sx, y + a[1] * sy, z + a[2] * sz]); let k = R.r(.93, 1.07), base = o.moss && p[1] > o.moss ? o.mossCol : col;
      const C = W.map(a => { box[0] = Math.min(box[0], a[0]); box[1] = Math.max(box[1], a[0]); box[2] = Math.min(box[2], a[2]); box[3] = Math.max(box[3], a[2]); const g = cy === undefined ? 1 : .55 + .45 * ss(0, .5 * sy + .15, a[1] - cy); return K.mul(base, k * g * (.92 + .1 * ss(-1, 1, (a[1] - y) / sy))); });
      let m = [0, 1, 2].map(k => W.reduce((s, a) => s + a[k], 0) / W.length); const mc = [0, 1, 2].map(k => C.reduce((s, a) => s + a[k], 0) / C.length * 1.03);
      if (fine) { const V = [], D = []; W.forEach((a, t) => { const s = (t + 1) % W.length, b = W[s]; V.push(a); D.push(C[t]); if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < .09) return; const e = [0, 1, 2].map(k => (a[k] + b[k]) / 2), q = push(e); V.push(q); D.push(K.mul(K.mix(C[t], C[s], .5), .8 + .38 * lump([e[2] + 7, e[0], e[1]]))); });
        if (!(o.top && i === 0)) m = push(m); W.length = 0; W.push(...V); C.length = 0; C.push(...D); }
      const tone = fine ? .9 + .2 * lump([m[1], m[2] + 5, m[0]]) : 1, im = K.vert(B, ...m, K.mul(mc, tone)), i0 = W.map((a, t) => K.vert(B, ...a, C[t]))[0];
      const ax = W[0][0] - m[0], ay = W[0][1] - m[1], az = W[0][2] - m[2], bx = W[1][0] - m[0], by = W[1][1] - m[1], bz = W[1][2] - m[2], flip = (ay * bz - az * by) * p[0] / sx + (az * bx - ax * bz) * p[1] / sy + (ax * by - ay * bx) * p[2] / sz < 0;
      const face = { tris: [] }; if (fine) rec.faces.push(face);
      for (let t = 0; t < W.length; t++) { const s = (t + 1) % W.length; flip ? B.i.push(im, i0 + s, i0 + t) : B.i.push(im, i0 + t, i0 + s); if (fine) face.tris.push([m, W[t], W[s]]); }
      if (fine) { const n = [p[0] / sx, p[1] / sy, p[2] / sz], l = Math.hypot(...n); face.n = n.map(v => v / l); }
    });
    if (!o.ghost) solidHull(P.map(p => { const a = p[0] / sx, b = p[1] / sy, c = p[2] / sz; return [a, b, c, p[3] + a * x + b * y + c * z]; }), ...box);
  };
  return K;
}
