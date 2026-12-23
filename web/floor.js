// Where Sniper can stand, and what stops him. Units: cm.
// Looks straight down through the island's own triangles on a 2.5 cm grid and keeps every open space it finds:
// a floor height, its slope, and the ceiling above it. So he can walk under the bench as well as on it.
// makeFloor(THREE, solids, bushes, water) -> { at, march, spots, solid }
function makeFloor(THREE, solids, bushes, water) {
  const C = 2.5, X0 = -760, Z0 = -880, NX = 608, NZ = 592, VOID = -900, STEP = 12, CLEAR = 25;
  const T = [], v = new THREE.Vector3();
  const add = (m, keep) => { m.updateWorldMatrix(true, false); const P = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : P.count;
    for (let i = 0; i < n; i += 3) { const t = []; for (let k = 0; k < 3; k++) { v.fromBufferAttribute(P, ix ? ix.getX(i + k) : i + k).applyMatrix4(m.matrixWorld); t.push(v.x * 100, v.y * 100, v.z * 100); } if (keep(t)) T.push(t); } };
  // The pine's skirts are open shards, so only its trunk counts.
  const pine = t => Math.hypot(t[0] + 505, t[2] + 275) < 150 && Math.min(t[1], t[4], t[7]) > 45;
  for (const m of solids) add(m, t => Math.max(t[1], t[4], t[7]) > -100 && Math.min(t[1], t[4], t[7]) < 320 && !pine(t));
  const nSolid = T.length; for (const m of bushes) add(m, t => Math.max(t[1], t[4], t[7]) < 150);
  const count = new Uint16Array(NX * NZ); let start, H, order;
  const scan = put => T.forEach((t, id) => {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = t, det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (Math.abs(det) < 1e-4) return;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - X0) / C)), i1 = Math.min(NX - 1, Math.floor((Math.max(ax, bx, cx) - X0) / C)), j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - Z0) / C)), j1 = Math.min(NZ - 1, Math.floor((Math.max(az, bz, cz) - Z0) / C));
    const gx = ((by - ay) * (cz - az) - (cy - ay) * (bz - az)) / det, gz = ((cy - ay) * (bx - ax) - (by - ay) * (cx - ax)) / det;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = X0 + (i + .50137) * C - ax, z = Z0 + (j + .49871) * C - az, u = (x * (cz - az) - (cx - ax) * z) / det, w = ((bx - ax) * z - x * (bz - az)) / det; if (u < 0 || w < 0 || u + w > 1) continue; put(j * NX + i, ay + gx * x + gz * z, gx, gz, det < 0, id >= nSolid); } });
  scan(c => count[c]++);
  start = new Uint32Array(NX * NZ + 1); for (let i = 0; i < count.length; i++) start[i + 1] = start[i] + count[i];
  const n = start[NX * NZ], fill = start.slice(); H = new Float32Array(n * 3); const up = new Uint8Array(n);
  scan((c, y, gx, gz, u, b) => { const k = fill[c]++; H[k * 3] = y; H[k * 3 + 1] = gx; H[k * 3 + 2] = gz; up[k] = (u ? 1 : 0) | (b ? 2 : 0); });
  // Open spaces per column, lowest first: [floor, slope x, slope z, ceiling]
  const open = [], os = new Uint32Array(NX * NZ + 1); let odd = 0;
  for (let c = 0; c < NX * NZ; c++) {
    os[c] = open.length / 4; const a = start[c], b = start[c + 1]; if (a === b) continue;
    order = []; for (let k = a; k < b; k++) order.push(k); order.sort((p, q) => H[q * 3] - H[p * 3]); if (!(up[order[0]] & 1)) odd++;
    let depth = 0, ceil = 1e4; const got = [];
    for (const k of order) { if (up[k] & 1) { if (depth <= 0) { got.unshift([H[k * 3], up[k] & 2 ? 9 : H[k * 3 + 1], H[k * 3 + 2], ceil]); depth = 0; } depth++; } else { depth--; if (depth <= 0) { depth = 0; ceil = H[k * 3]; } } }
    if (depth === 0) got.unshift([VOID, 0, 0, ceil]);
    const x = X0 + (c % NX + .5) * C, z = Z0 + (Math.floor(c / NX) + .5) * C;
    for (const g of got) { if (water(x, z, g[0])) g[0] = VOID, g[1] = g[2] = 0; open.push(...g); }
  }
  os[NX * NZ] = open.length / 4; const O = new Float32Array(open);
  const cell = (x, z) => { const i = Math.floor((x - X0) / C), j = Math.floor((z - Z0) / C); return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i; };
  const yAt = (k, c, x, z) => { if (O[k] === VOID) return VOID; const gx = O[k + 1], gz = O[k + 2]; return gx === 9 ? O[k] : O[k] + Math.max(-2, Math.min(2, gx * (x - X0 - (c % NX + .5) * C) + gz * (z - Z0 - (Math.floor(c / NX) + .5) * C))); };
  // Gaps between boards are narrower than a paw: bridge them when there is floor at the same height on both sides.
  const near = (x, z, ref) => { const c = cell(x, z); if (c < 0) return VOID; for (let i = os[c]; i < os[c + 1]; i++) if (Math.abs(O[i * 4] - ref) < STEP) return O[i * 4]; return VOID; };
  const bridge = (x, z, ref) => { for (const [a, b] of [[4, 0], [0, 4], [3, 3], [3, -3], [6, 0], [0, 6], [4.5, 4.5], [4.5, -4.5]]) { const p = near(x + a, z + b, ref), q = near(x - a, z - b, ref); if (p !== VOID && q !== VOID) return (p + q) / 2; } return VOID; };
  const R = { y: 0, ceil: 0, wall: false };
  // The floor for someone standing at height `ref`. R.wall is set when something solid or too low is in the way.
  const at = (x, z, ref) => {
    const c = cell(x, z); R.y = VOID; R.ceil = 1e4; R.wall = false; if (c < 0) return R; if (os[c] === os[c + 1]) { const y = bridge(x, z, ref); if (y !== VOID) R.y = y; return R; }
    let k = -1; for (let i = os[c]; i < os[c + 1]; i++) if (O[i * 4] <= ref + STEP) k = i * 4;
    if (k < 0) { R.wall = true; R.y = ref; return R; }
    R.y = yAt(k, c, x, z); if (R.y < ref - STEP) { const y = bridge(x, z, ref); if (y !== VOID) { R.y = y; R.ceil = 1e4; return R; } }
    R.ceil = O[k + 3]; if (R.ceil < Math.max(R.y, ref) + CLEAR || O[k + 1] === 9) R.wall = true; return R;
  };
  // Walks a straight line. Returns how far it stays walkable, why it ended (0 clear, 1 wall, 2 drop), the last height and the lowest ceiling.
  const march = (x, z, dx, dz, L, ref) => {
    const n = Math.max(1, Math.ceil(L / 4)), h = L / n, old = [ref, ref, ref]; let y = ref, low = 1e4;
    for (let i = 1; i <= n; i++) { const f = at(x + dx * h * i, z + dz * h * i, y), d = f.y - old[0];
      if (f.wall || d > 17) return { d: h * (i - 1), k: 1, y, low }; if (y - f.y > STEP || d < -17) return { d: h * (i - 1), k: 2, y, low };
      y = f.y; low = Math.min(low, f.ceil - y); old.shift(); old.push(y); }
    return { d: L, k: 0, y, low };
  };
  const spots = (x, z) => { const c = cell(x, z), r = []; if (c >= 0) for (let i = os[c]; i < os[c + 1]; i++) if (O[i * 4] !== VOID && O[i * 4 + 1] !== 9) r.push([yAt(i * 4, c, x, z), O[i * 4 + 3]]); return r; };
  const solid = (x, y, z) => { const c = cell(x, z); if (c < 0 || os[c] === os[c + 1]) return false; for (let i = os[c]; i < os[c + 1]; i++) if (y >= O[i * 4] && y <= O[i * 4 + 3]) return false; return true; };
  return { at, march, spots, solid, VOID, stats: { tris: T.length, hits: n, odd, cols: count.reduce((s, c) => s + (c > 0), 0) } };
}
