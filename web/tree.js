// Foliage-card tree. Plain three.js (r147, same as the Sniper viewer). Units: metres, +y up, base at y = 0.
// makeTree(THREE) -> { group, bark, cores, leaves, wind, stats }
// opts.wood / opts.pads replace the default tree's limbs and foliage pads; opts.map shares one leaf texture between trees.
// opts.calm smooths the foliage into broad masses; opts.lit(shader, isLeaf) patches in baked light (see island2.js).
function makeTree(THREE, seed = 7, opts = {}) {
  const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const rr = (a, b) => a + (b - a) * rnd();
  const lin = h => new THREE.Color(h).convertSRGBToLinear();
  const geo = (pos, nor, col, uv, extra) => {
    const g = new THREE.BufferGeometry(), set = (n, a, s) => a && g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    set('position', pos, 3); set('normal', nor, 3); set('color', col, 3); set('uv', uv, 2);
    for (const k in extra || {}) set(k, ...extra[k]);
    if (!nor) g.computeVertexNormals();
    return g;
  };

  // ---------- Wood: faceted tubes along hand-placed paths. Each point is [x, y, z, radius]. ----------
  const WOOD = opts.wood || [
    { n: 8, twist: .22, rough: .15, p: [[.04, -.08, 0, .27], [.02, .3, .02, .3], [-.1, .74, .05, .25], [-.25, 1.22, .05, .215], [-.13, 1.72, -.02, .195], [.07, 2.06, -.05, .185], [.09, 2.38, -.04, .145], [-.04, 2.72, 0, .125], [-.09, 3.05, .02, .1], [0, 3.6, 0, .05]] },
    // left limb and its fork
    { n: 6, p: [[-.05, 1.72, 0, .16], [-.34, 1.95, .08, .125], [-.64, 2.13, .12, .1], [-1.05, 2.07, .16, .075], [-1.38, 2.34, .14, .055], [-1.68, 2.65, .1, .03]] },
    { n: 5, p: [[-.6, 2.08, .12, .085], [-.76, 2.42, -.02, .07], [-.84, 2.85, -.16, .04]] },
    // upper right limb and its fork
    { n: 6, p: [[.04, 2.15, -.04, .14], [.24, 2.36, -.06, .11], [.46, 2.54, -.1, .095], [.92, 2.66, -.12, .065], [1.3, 2.95, -.1, .03]] },
    { n: 5, p: [[.52, 2.52, -.1, .08], [.68, 2.8, -.2, .06], [.78, 3.1, -.26, .035]] },
    // lower right limb carrying the small pad
    { n: 6, p: [[-.08, 1.3, .06, .15], [.2, 1.52, .12, .115], [.45, 1.63, .18, .09], [.88, 1.54, .24, .062], [1.16, 1.8, .24, .045], [1.32, 2.05, .22, .025]] },
    { n: 5, p: [[.52, 1.58, .19, .06], [.72, 1.79, .14, .05], [.85, 2.02, .12, .025]] },
    // back limbs, so the tree holds up from every side
    { n: 6, p: [[0, 1.95, -.08, .13], [.02, 2.22, -.42, .1], [-.14, 2.46, -.78, .075], [-.2, 2.9, -1.05, .035]] },
    { n: 5, p: [[-.02, 2.55, .02, .1], [-.14, 2.78, .34, .075], [-.2, 3.1, .62, .035]] },
    // upper left limb, inside the crown
    { n: 5, p: [[-.06, 2.72, 0, .09], [-.42, 2.98, -.04, .075], [-.86, 3.2, -.1, .055], [-1.2, 3.5, -.1, .03]] },
    // roots
    { n: 5, root: 1, p: [[-.13, .98, .1, .1], [-.2, .42, .27, .15], [-.36, .08, .56, .09], [-.5, -.05, .74, .03]] },
    { n: 5, root: 1, p: [[-.1, 1.02, .12, .1], [.15, .42, .24, .15], [.38, .1, .5, .095], [.56, -.05, .66, .03]] },
    { n: 5, root: 1, p: [[-.08, .98, .04, .1], [.23, .4, .02, .14], [.56, .15, -.04, .085], [.84, .11, .04, .06], [1.06, .02, .16, .04], [1.22, -.05, .18, .015]] },
    { n: 5, root: 1, p: [[-.16, .92, .02, .1], [-.32, .32, -.06, .13], [-.62, .06, -.2, .075], [-.84, -.05, -.24, .02]] },
    { n: 5, root: 1, p: [[-.1, .95, -.02, .1], [.08, .34, -.28, .13], [.14, .07, -.64, .08], [.3, -.05, -.86, .02]] },
  ];
  const wp = [], wc = [], cA = lin('#8d5a3b'), cB = lin('#6b412e'), cTop = lin('#58372b');
  for (const w of WOOD) {
    const P = w.p.map(q => V(q[0], q[1], q[2])), rings = [];
    let u = V(0, 0, 1);
    P.forEach((p, i) => {
      const t = P[Math.min(i + 1, P.length - 1)].clone().sub(P[Math.max(i - 1, 0)]).normalize();
      u = u.clone().addScaledVector(t, -u.dot(t)).normalize();
      const v = t.clone().cross(u), ring = [];
      for (let k = 0; k < w.n; k++) {
        const a = k / w.n * Math.PI * 2 + i * (w.twist || .12);
        const ridge = w.rough ? 1 + (k % 2 ? w.rough : -w.rough) * (i < 7 ? 1 : .4) : rr(.9, 1.1);
        ring.push(p.clone().addScaledVector(u, Math.cos(a) * w.p[i][3] * ridge).addScaledVector(v, Math.sin(a) * w.p[i][3] * ridge));
      }
      rings.push(ring);
    });
    const tri = (a, b, c) => {
      const h = (a.y + b.y + c.y) / 3, col = cA.clone().lerp(cB, rnd() * .75).lerp(cTop, THREE.MathUtils.smoothstep(h, 1.1, 2.7) * .8);
      col.multiplyScalar(.72 + .28 * THREE.MathUtils.smoothstep(h, -.05, .35));
      for (const q of [a, b, c]) { wp.push(q.x, q.y, q.z); wc.push(col.r, col.g, col.b); }
    };
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < w.n; k++) {
      const a = rings[i][k], b = rings[i][(k + 1) % w.n], c = rings[i + 1][(k + 1) % w.n], d = rings[i + 1][k];
      if ((i + k) % 2) { tri(a, b, c); tri(a, c, d); } else { tri(a, b, d); tri(b, c, d); }
    }
    const end = rings[rings.length - 1];
    for (let k = 1; k + 1 < w.n; k++) tri(end[0], end[k], end[k + 1]);
  }

  // ---------- Foliage pads: [centre x, y, z, radius x, y, z, cards] ----------
  const PADS = opts.pads || [
    [.02, 3.82, .08, 1.2, .95, 1.08, 74],
    [.55, 4.02, -.25, .8, .68, .8, 30],
    [-1.22, 3.66, -.1, .74, .6, .72, 34],
    [-1.62, 2.76, .12, .84, .5, .74, 44],
    [-.72, 2.72, -.5, .56, .4, .55, 22],
    [1.32, 3.18, -.05, .84, .58, .8, 46],
    [1.1, 2.12, .2, .74, .38, .56, 38],
    [-.3, 3.35, -1.05, .98, .66, .74, 40],
    [.72, 3.3, -.95, .7, .52, .6, 26],
    [-.3, 3.42, .62, .84, .56, .6, 30],
  ];
  // Leaf clump atlas, 2 x 2 variants. Colour and mask are drawn apart so the cut-out edges never pick up a halo.
  let map = opts.map;
  if (!map) {
  const S = 1024, H = S / 2, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c.getContext('2d', { willReadFrequently: true }); };
  const C = mk(), M = mk();
  C.fillStyle = '#c4c4c4'; C.fillRect(0, 0, S, S);
  const leaf = (x, y, a, L, W, shade) => {
    for (const g of [C, M]) {
      g.save(); g.translate(x, y); g.rotate(a);
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * .38, -W, L, 0); g.quadraticCurveTo(L * .38, W, 0, 0);
      g.fillStyle = g === M ? '#fff' : `rgb(${shade},${shade},${shade})`; g.fill();
      if (g === C) { g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * .38, W, L, 0); g.closePath(); g.fillStyle = 'rgba(60,70,60,.13)'; g.fill(); }
      g.restore();
    }
  };
  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * H + H / 2, oy = (v >> 1) * H + H / 2;
    M.fillStyle = '#fff'; M.beginPath(); M.arc(ox, oy, H * .29, 0, 7); M.fill();
    const rows = [[.25, 19, .23], [.19, 15, .24], [.1, 10, .23], [.02, 6, .2]];
    rows.forEach(([r, n, L], j) => {
      for (let k = 0; k < n; k++) {
        const a = (k + rr(-.4, .4)) / n * Math.PI * 2, d = H * r * rr(.85, 1.1), len = Math.min(H * L * rr(.75, 1.2), H * .47 - d);
        leaf(ox + Math.cos(a) * d, oy + Math.sin(a) * d, a + rr(-.45, .45), len, len * rr(.5, .72), Math.round(opts.calm ? rr(184, 218) + j * 7 : rr(176, 222) + j * 9));
      }
    });
  }
  const cd = C.getImageData(0, 0, S, S), md = M.getImageData(0, 0, S, S).data;
  for (let i = 0; i < md.length; i += 4) cd.data[i + 3] = md[i + 3];
  map = new THREE.DataTexture(new Uint8Array(cd.data.buffer), S, S, THREE.RGBAFormat);
  map.encoding = THREE.sRGBEncoding; map.generateMipmaps = true; map.anisotropy = 4;
  map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
  }

  const lp = [], ln = [], lc = [], lu = [], lid = [], lw = [], kp = [], kc = [];
  const UP = V(0, 1, 0), hi = lin('#c6cf7c'), mid = lin('#a3b765'), lo = lin('#557d52'), coreC = lin(opts.calm ? '#6f8f4c' : '#3b5b3a');
  let cards = 0;
  const depthIn = (p, q) => Math.hypot((p.x - q[0]) / q[3], (p.y - q[1]) / q[4], (p.z - q[2]) / q[5]);
  const card = (p, n, size, pad, droop) => {
    const K = 6, id = rnd(), t = V(rr(-1, 1), rr(-1, 1), rr(-1, 1)).cross(n).normalize(), b = n.clone().cross(t), va = Math.floor(rnd() * 4), spin = rnd() * 6.3;
    const uo = (va % 2) * .5 + .25, vo = (va >> 1) * .5 + .25, rim = [];
    for (let k = 0; k < K; k++) {
      const a = k / K * Math.PI * 2, s = size * (k % 2 ? rr(.82, 1) : rr(1.05, 1.4));
      rim.push([p.clone().addScaledVector(t, Math.cos(a) * s).addScaledVector(b, Math.sin(a) * s).addScaledVector(n, -droop * size * (k % 2 ? rr(1.2, 1.9) : rr(.05, .6))), uo + Math.cos(a + spin) * .249, vo + Math.sin(a + spin) * .249]);
    }
    const tint = mid.clone().lerp(rnd() < .5 ? hi : lo, rr(0, .5) * (opts.calm ? .45 : 1)), c0 = V(pad[0], pad[1], pad[2]);
    const top = [p.clone().addScaledVector(n, size * .1), uo, vo];
    for (let k = 0; k < K; k++) {
      const T = [top, rim[k], rim[(k + 1) % K]], fn = T[1][0].clone().sub(T[0][0]).cross(T[2][0].clone().sub(T[0][0])).normalize();
      for (const [q, uu, vv] of T) {
        // Rounded pad normal for soft light, mixed with the face normal so the folds still read.
        const o = q.clone().sub(c0); o.set(o.x / pad[3], o.y / pad[4], o.z / pad[5]).normalize().multiplyScalar(opts.calm ? .85 : .5).addScaledVector(fn, opts.calm ? .22 : .75).normalize();
        const under = THREE.MathUtils.smoothstep((q.y - pad[1]) / pad[4], -1, .55), tree = THREE.MathUtils.smoothstep(q.y, 1.9, 4.4);
        const c = lo.clone().multiplyScalar(.6).lerp(tint, .1 + .9 * under).multiplyScalar(.76 + .32 * tree);
        lp.push(q.x, q.y, q.z); ln.push(o.x, o.y, o.z); lc.push(c.r, c.g, c.b); lu.push(uu, vv); lid.push(id);
        lw.push(Math.min(1, Math.hypot(q.x, q.z) / 2) * .6 + (q === top[0] ? 0 : .4));
      }
    }
    cards++;
  };
  for (const pad of PADS) {
    const [x, y, z, a, b, c, n] = pad, m = Math.cbrt(a * b * c);
    for (let i = 0; i < n; i++) {
      const h = 1 - 2 * (i + .5) / n, th = i * 2.39996 + x * 9, s = Math.sqrt(1 - h * h), d = V(Math.cos(th) * s, h, Math.sin(th) * s);
      const p = V(x + d.x * a * .86, y + d.y * b * .86, z + d.z * c * .86);
      if (PADS.some(q => q !== pad && depthIn(p, q) < .68)) continue;
      const nn = V(d.x / a, d.y / b, d.z / c).normalize().addScaledVector(UP, h > -.3 ? .3 : 0).add(V(rr(-.2, .2), rr(-.2, .2), rr(-.2, .2))).normalize();
      card(p, nn, m * (h > -.2 ? rr(.46, .68) : rr(.32, .44)), pad, h > 0 ? .34 : .2);
    }
    // Small loose tufts around the lower rim break up the outline.
    const F = Math.round(n * .42);
    for (let i = 0; i < F; i++) {
      const th = (i + rr(-.3, .3)) / F * Math.PI * 2, h = rr(-.55, .25), s = Math.sqrt(1 - h * h), p = V(x + Math.cos(th) * s * a * 1.02, y + h * b, z + Math.sin(th) * s * c * 1.02);
      if (PADS.some(q => q !== pad && depthIn(p, q) < .85)) continue;
      card(p, V(Math.cos(th) * .7 + rr(-.6, .6), rr(-.1, .8), Math.sin(th) * .7 + rr(-.6, .6)).normalize(), m * rr(.24, .36), pad, .2);
    }
    // Solid faceted core: hides the gaps, so far fewer cards are needed.
    const ico = new THREE.IcosahedronGeometry(1, 1).attributes.position;
    for (let i = 0; i < ico.count; i++) {
      kp.push(x + ico.getX(i) * a * .74, y + ico.getY(i) * b * .74, z + ico.getZ(i) * c * .74);
      const f = .62 + .3 * (ico.getY(i) * .5 + .5); kc.push(coreC.r * f, coreC.g * f, coreC.b * f);
    }
  }

  const wind = { uT: { value: 0 }, uAmp: { value: 1 }, uShow: { value: 0 } };
  const sway = 'vec3 transformed = vec3(position); transformed += uAmp * aW * vec3(sin(uT*1.3 + position.x*1.4 + position.y), .45*sin(uT*2.1 + position.z*2. + aId*6.), cos(uT*1.1 + position.z*1.3)) * .022;';
  const lit2 = opts.lit;
  const patch = lit => s => {
    Object.assign(s.uniforms, wind);
    s.vertexShader = 'attribute float aW, aId; varying float vId; uniform float uT, uAmp;\n' + s.vertexShader.replace('#include <begin_vertex>', sway + ' vId = aId;');
    if (!lit) return;
    if (lit2) lit2(s, true);
    s.fragmentShader = 'varying float vId; uniform float uShow;\n' + s.fragmentShader
      // Both sides of a card are lit as the outside of the pad.
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 geometryNormal = normal;')
      // Keep leaf coverage when the mask is sampled from small mips.
      .replace('#include <alphatest_fragment>', 'diffuseColor.a = clamp((diffuseColor.a - .45) / max(fwidth(diffuseColor.a), .001) + .5, 0., 1.); if (diffuseColor.a < .05) discard; if (uShow > .5) diffuseColor.rgb = .12 + .75 * (.5 + .5 * cos(6.283 * (vId * 5. + vec3(0., .33, .67))));');
  };
  const leafMat = new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: .45, alphaToCoverage: true });
  leafMat.onBeforeCompile = patch(true);
  leafMat.customProgramCacheKey = () => 'leaf' + !!lit2;
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: .45, side: THREE.DoubleSide });
  depth.onBeforeCompile = patch(false);

  const bark = new THREE.Mesh(geo(wp, null, wc), new THREE.MeshLambertMaterial({ vertexColors: true }));
  const cores = new THREE.Mesh(geo(kp, null, kc), new THREE.MeshLambertMaterial({ vertexColors: true }));
  const leaves = new THREE.Mesh(geo(lp, ln, lc, lu, { aId: [lid, 1], aW: [lw, 1] }), leafMat);
  leaves.customDepthMaterial = depth;
  if (lit2) for (const m of [bark.material, cores.material]) { const inner = m === cores.material; m.onBeforeCompile = s => lit2(s, inner); m.customProgramCacheKey = () => 'baked' + inner; }
  for (const m of [bark, cores, leaves]) m.castShadow = m.receiveShadow = true;
  const group = new THREE.Group(); group.add(bark, cores, leaves);
  const bb = new THREE.Box3().setFromObject(group);
  return { group, bark, cores, leaves, wind, map, stats: { cards, tris: (wp.length + kp.length + lp.length) / 9, height: bb.max.y, width: bb.max.x - bb.min.x, draws: 3 } };
}
