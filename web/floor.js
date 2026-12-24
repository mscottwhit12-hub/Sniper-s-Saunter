// Where Sniper can stand and what stops him. Units here: cm. Ground heights come from the land grid; stones, bridge, roots and trunks from K.solids.
// makeFloor(K, land) -> { at, march, spots, solid, VOID, area }
function makeFloor(K, land) {
  const VOID = -9000, STEP = 14.5, CLEAR = 25, { H } = land, area = { x0: -1500, x1: 1500, z0: -1900, z1: 1700, low: -160 };
  // Water and the way out of bounds on a 5 cm grid, so paws do not pay for polyline maths. 0 free, 1 out, 2 water.
  const C = .05, X0 = area.x0 / 100, Z0 = area.z0 / 100, W = Math.round((area.x1 - area.x0) / 100 / C), D = Math.round((area.z1 - area.z0) / 100 / C), kind = new Uint8Array(W * D);
  for (let j = 0; j < D; j += 2) for (let i = 0; i < W; i += 2) { const x = X0 + (i + 1) * C, z = Z0 + (j + 1) * C; let k = 0; if (land.out(x, z)) k = 1; else { const s = K.poly(land.STREAM, x, z); if (s.d < s.e[1] + 1.2 && H(x, z) < s.e[0] + .015) k = 2; } for (const q of [0, 1, W, W + 1]) kind[j * W + i + q] = k; }
  const kindAt = (x, z) => { const i = Math.floor((x - X0) / C), j = Math.floor((z - Z0) / C); return i < 0 || j < 0 || i >= W || j >= D ? 1 : kind[j * W + i]; };
  const open = (X, Z, water) => { const x = X / 100, z = Z / 100, g = water ? VOID : H(x, z) * 100, b = []; for (const s of K.near(x, z)) { const r = s.span(x, z); if (r && r[1] * 100 > g) b.push([r[0] * 100, r[1] * 100]); } if (!b.length) return [[g, 1e5]]; if (b.length > 1) b.sort((p, q) => p[0] - q[0]); const o = []; let y = g; for (const [lo, hi] of b) { if (lo > y + .5) o.push([y, lo]); y = Math.max(y, hi); } o.push([y, 1e5]); return o; };   // open spaces above a point, lowest first: [floor, ceiling]
  const R = { y: 0, ceil: 0, wall: false }, stop = ref => { R.wall = true; R.y = ref; R.ceil = 1e5; return R; };
  const at = (x, z, ref) => { const q = kindAt(x / 100, z / 100); if (q === 1) return stop(ref); const o = open(x, z, q === 2); R.wall = false; let k = -1; for (let i = 0; i < o.length; i++) if (o[i][0] <= ref + STEP) k = i; if (k < 0) return stop(ref); R.y = o[k][0]; R.ceil = o[k][1]; if (R.ceil < Math.max(R.y, ref) + CLEAR) R.wall = true; return R; };
  // Walks a straight line: how far it stays walkable, why it ended (0 clear, 1 wall, 2 drop), last height, lowest headroom.
  const march = (x, z, dx, dz, L, ref) => { const n = Math.max(1, Math.ceil(L / 4)), h = L / n, old = [ref, ref, ref]; let y = ref, low = 1e5; for (let i = 1; i <= n; i++) { const f = at(x + dx * h * i, z + dz * h * i, y), d = f.y - old[0]; if (f.wall || d > 18) return { d: h * (i - 1), k: 1, y, low }; if (y - f.y > STEP || d < -18) return { d: h * (i - 1), k: 2, y, low }; y = f.y; low = Math.min(low, f.ceil - y); old.shift(); old.push(y); } return { d: L, k: 0, y, low }; };
  const spots = (x, z) => { const q = kindAt(x / 100, z / 100); return q === 1 ? [] : open(x, z, q === 2).filter(o => o[0] !== VOID); };
  const solid = (X, y, Z) => { const x = X / 100, z = Z / 100, h = y / 100; if (h < H(x, z)) return true; for (const s of K.near(x, z)) { const r = s.span(x, z); if (r && h > r[0] && h < r[1]) return true; } return false; };
  return { at, march, spots, solid, VOID, kindAt, area };
}
