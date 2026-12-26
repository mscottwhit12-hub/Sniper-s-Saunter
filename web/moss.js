// Moss on the rocks: small leaf cards (the same leaf picture as the trees) lying on the stone, over a few solid pads of it.
// It only grows where moss would: on damp rocks (by the water, under the trees, in patches), on tops and on faces turned from the sun.
// Faces he stands on stay bare. makeMoss(THREE, K, land, shade, wild) -> { group, count }   Needs K.rocks (kit.js), so build it after the stones.
function makeMoss(THREE, K, land, shade, wild) {
  const { H, streamD, level, edge, CZ } = land, { ss, lerp, clamp, lin, mix, mul, noise, fbm } = K, R = K.rng(913), TAU = Math.PI * 2;
  const LO = lin('#4f7426'), MID = lin('#7fa232'), HI = lin('#bccd52'), sl = Math.hypot(shade.SUN.dir.x, shade.SUN.dir.z), sx0 = shade.SUN.dir.x / sl, sz0 = shade.SUN.dir.z / sl;
  const cells = new Map(); let count = 0;
  const buf = (x, z) => { const k = Math.floor(x / 8) + ',' + Math.floor(z / 8); if (!cells.has(k)) cells.set(k, { position: [], normal: [], color: [], uv: [] }); return cells.get(k); };
  // One ragged six-sided card at p on a face with normal n. lift: how far its middle stands off; rim: its edge.
  const card = (p, n, size, lift, rim, tint, solid) => {
    const t = Math.abs(n[1]) < .9 ? [n[2], 0, -n[0]] : [1, 0, 0], d = t[0] * n[0] + t[1] * n[1] + t[2] * n[2], u = t.map((v, i) => v - n[i] * d), l = Math.hypot(...u), a = u.map(v => v / l), b = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
    const va = Math.floor(R() * 4), uo = (va % 2) * .5 + .25, vo = (va >> 1) * .5 + .25, spin = R() * TAU, turn = R() * TAU, ur = solid ? .09 : .249;
    const at = (e, r, h) => [0, 1, 2].map(i => p[i] + (a[i] * Math.cos(e) + b[i] * Math.sin(e)) * r + n[i] * h);
    const ring = [...Array(6).keys()].map(k => { const e = turn + k / 6 * TAU, r = size * (k % 2 ? R.r(.75, 1) : R.r(1.05, 1.4)); return [at(e, r, rim * R.r(.4, 1.6)), uo + Math.cos(e + spin) * ur, vo + Math.sin(e + spin) * ur]; });
    const top = [at(0, 0, lift), uo, vo], B = buf(p[0], p[2]), nn = [n[0] + R.r(-.25, .25), n[1] + R.r(-.1, .3), n[2] + R.r(-.25, .25)], nl = Math.hypot(...nn);
    for (let k = 0; k < 6; k++) for (const [q, uu, vv] of [top, ring[k], ring[(k + 1) % 6]]) { B.position.push(...q); B.normal.push(nn[0] / nl, nn[1] / nl, nn[2] / nl); B.color.push(...mul(tint, q === top[0] ? 1.12 : .9)); B.uv.push(uu, vv); }
    count++; };
  const inStone = (x, y, z) => K.near(x, z).some(s => { const r = s.span(x, z); return r && r[0] < y && r[1] > y; });
  for (const rock of K.rocks) {
    const { x, y, z } = rock, e = edge(x, z); if (e > 1.22) continue;
    const small = Math.min(rock.sx, rock.sy, rock.sz), wet = ss(1.5, .1, streamD(x, z) - Math.max(rock.sx, rock.sz)), shady = ss(3.2, 1.2, wild.treeD(x, z)), damp = .55 * wet + .25 * shady + .9 * (fbm(x * .33 + 4, z * .33 + 8) - .47);
    if (damp + .55 * (K.h2(x * 3.1, z * 2.7) - .5) < .08) continue;   // this rock stays bare
    const size = clamp(.038 + .045 * small, .042, .095) * (e > .98 ? 1.7 : 1.08), cx = -x, cz = CZ - z, cl = Math.hypot(cx, cz) || 1;
    // First the faces it could grow on, then a few separate patches among them: thick in the middle, ragged at the edge, bare stone between.
    const T = []; let total = 0;
    for (const f of rock.faces) {
      const n = f.n, up = ss(.2, .9, n[1]), away = ss(-.35, .8, -(n[0] * sx0 + n[2] * sz0) / (Math.hypot(n[0], n[2]) || 1)); if (n[1] < -.2 || rock.walk && n[1] > .75) continue;
      if (e > .98 && (n[0] * cx + n[2] * cz) / cl < -.25 && n[1] < .6) continue;   // the far side of the ring is never seen
      const like = .62 * up + .42 * away * (1 - up * .5) + .3 * damp; if (like < .3) continue;
      for (const [a, b, c] of f.tris) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], area = Math.hypot(...w) / 2; if (area < 1e-5) continue;
        let m = w.map(q => q / area / 2); if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0) m = m.map(q => -q);
        const weight = area * like * like; total += weight; T.push({ a, u, v, m, area, up, like, weight }); } }
    if (!T.length) continue;
    const reach = clamp(small, .14, .8), patches = [], many = Math.max(1, Math.round(T.reduce((t, q) => t + q.area, 0) / (reach * reach) * .2 * (.6 + .8 * R())));
    for (let i = 0; i < many; i++) { let pick = R() * total, t = T[0]; for (const q of T) { t = q; if ((pick -= q.weight) <= 0) break; } let s = R(), v = R(); if (s + v > 1) { s = 1 - s; v = 1 - v; }
      patches.push([...[0, 1, 2].map(k => t.a[k] + t.u[k] * s + t.v[k] * v), reach * R.r(.6, 1.35)]); }
    for (const { a, u, v, m, area, up } of T) {
      const want = area / (size * size) * 1.0; for (let i = Math.floor(want) + (R() < want % 1 ? 1 : 0); i > 0; i--) { let s = R(), t = R(); if (s + t > 1) { s = 1 - s; t = 1 - t; }
        const p = [0, 1, 2].map(k => a[k] + u[k] * s + v[k] * t);
        // How far inside the nearest patch: 1 at its middle, 0 at its edge, the edge torn by two sizes of noise.
        let q = -9; for (const c of patches) q = Math.max(q, 1 - Math.hypot(p[0] - c[0], (p[1] - c[1]) * 1.25, p[2] - c[2]) / c[3]);
        q += 1.1 * (noise(p[0] * 7 + p[1] * 5, p[2] * 7 - p[1] * 4) - .5) + .6 * (noise(p[0] * 17 - p[1] * 9, p[2] * 17 + p[1] * 11) - .5);
        if (q < .08) continue;
        if (p[1] < H(p[0], p[2]) - .01 || streamD(p[0], p[2]) < 0 && p[1] < level(p[0], p[2]) + .02 || inStone(p[0] + m[0] * .08, p[1] + m[1] * .08, p[2] + m[2] * .08)) continue;
        const thick = ss(.15, .7, q), tint = mix(mix(LO, MID, ss(.25, .7, noise(p[0] * 6 + 9, p[2] * 6 + p[1] * 6))), HI, up * ss(.35, .95, thick * noise(p[0] * 3.3, p[2] * 3.3 + p[1] * 3) * 1.4) * .8), sz = size * R.r(.7, 1.15) * (.55 + .5 * thick), thin = rock.walk ? .5 : 1;
        if (thick > .4 && R() < .7) card(p, m, sz * .9, .012 * thin, .004, mul(tint, .8), true);
        card(p, m, sz * 1.1, (.012 + .045 * thick * R()) * thin, .012 * thin, mul(tint, R.r(.85, 1.15)), false); } } }
  const group = new THREE.Group(), mat = shade.mat('leaf', { double: 1, card: 1, leaf: '.7', params: { map: wild.cards.leafMap, alphaTest: .45, alphaToCoverage: true } });
  for (const B of cells.values()) { const g = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(B[k], s)); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m); }
  return { group, count };
}
