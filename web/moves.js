// How Sniper gets up onto things and down again, by height: he walks over anything low, puts his paws up and climbs what he can reach, and jumps what is higher.
// The jumps and climbs come from jumpup.js, fitted to the ground that is really there and worked out a little at a time while he lines up.
// Units: cm, seconds, radians. drive.js calls: step(dt, intent) first (true = he is busy and has been moved), then rimFor() and show().
// makeMoves(THREE, Cat, J, model, floor, D) -> { hop, step, show, v, busy }
function makeMoves(THREE, Cat, J, M, floor, D) {
  const c = D.cat, V3 = THREE.Vector3, DEG = Math.PI / 180, ss = t => (t = Math.max(0, Math.min(1, t)), t * t * (3 - 2 * t)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const LOW = 24, REACH = 33.9, MAXH = 74, DROP = 105, FADE = .2, START = { up: .25, down: .3, climb: .02, letdown: .05, pounce: .03, swipe: .03 }, END = { up: 3.25, down: 3.05 }, SOON = { up: .55, down: .6, climb: .14, letdown: .16, pounce: .03, swipe: .03 }, FPS = innerWidthSmall() ? { jump: 30, climb: 40, pounce: 40, swipe: 40 } : { jump: 40, climb: 60, pounce: 60, swipe: 60 };
  function innerWidthSmall() { return typeof innerWidth === 'number' && innerWidth < 700; }
  // edge = how far in front of him the edge is, end = where he stands afterwards, land = the stretch his paws use there, spots = where each paw comes down
  const WAYS = {
    up: { up: 1, edge: 34, end: 50, land: [37, 62], spots: d => [[11.8, 3.1], [11.8, -3.1], [13.8, 3.3], [-1, -4.6], [-4, 4.8], [36.8 + d, 4.8], [38.2 + d, -4.8], [40 + d, 3], [42.5 + d, -3.3], [60.2 + d, 3.2], [62 + d, -3.1]] },
    climb: { up: 1, edge: 29, end: 46, land: [32, 58], spots: d => [[11.8, 3.1], [11.8, -3.1], [4 + d, -4.8], [7 + d, 4.8], [32.8 + d, 4.8], [34.2 + d, -4.8], [35 + d, 3.2], [36 + d, 3.1], [38.5 + d, -3.3], [56.2 + d, 3.2], [58 + d, -3.1]] },
    down: { edge: 16, end: 67, land: [54, 79.5], spots: () => [[-2.5, -4.8], [2, 4.8], [77.5, 3.2], [79, -3.1], [8.6, -4.7], [7, 4.8], [11.8, 3.1], [11.8, -3.1], [62.5, 3.2], [59, -3.2], [54.5, -4.9], [52, 4.9]] },
    letdown: { edge: 16, end: 47.25, land: [32, 59.5], spots: () => [[-2.5, -4.8], [2, 4.8], [8.6, -4.7], [7, 4.8], [11.8, 3.1], [11.8, -3.1], [36, 3.2], [42, -3.2], [34.75, -4.9], [32.25, 4.9], [57.75, 3.2], [59.25, -3.1]] }
  };
  // The ground along his line: x forward, z to his right. hi = the higher of the two levels, so a seat counts and what is under it does not.
  const frame = (X, Z, head, hi, lo) => { const C = Math.cos(head), S = Math.sin(head), to = (x, z = 0) => [X + C * x + S * z, Z - S * x + C * z]; return { X, Z, head, to, h: (x, z = 0) => { const q = floor.at(X + C * x + S * z, Z - S * x + C * z, hi); return q.y === floor.VOID ? lo - 60 : q.y; } }; };
  // Can he stand with his paws spread over x0..x1? Gives the height in the middle and the slope, or null.
  function stand(f, x0, x1, bump, steep) { const P = []; for (const x of [x0, (x0 + x1) / 2, x1]) for (const z of [-4.6, 0, 4.6]) P.push([x, f.h(x, z), z]); const m = P.reduce((a, p) => a + p[1], 0) / 9, xm = (x0 + x1) / 2; let sxy = 0, sxx = 0, szy = 0, szz = 0; for (const [x, y, z] of P) { sxy += (x - xm) * (y - m); sxx += (x - xm) ** 2; szy += z * (y - m); szz += z * z; } const k = sxy / sxx, kz = szy / szz; for (const [x, y, z] of P) if (Math.abs(y - m - k * (x - xm) - kz * z) > bump) return null; return Math.abs(k) > steep || Math.abs(kz) > .5 ? null : { y: m, k }; }
  const rest = h => (x, z) => { const y = h(x, z), q = Math.max((h(x + 1.7, z) + h(x - 1.7, z)) / 2, (h(x, z + 1.7) + h(x, z - 1.7)) / 2); return q > y && q < y + 3 ? q : y; };   // a paw rests on the highest thing under it
  const free = (f, x0, x1, y) => { for (let x = x0; x <= x1; x += 6) for (const z of [-6, 0, 6]) for (const u of [10, 19, 28]) if (floor.solid(...[f.to(x, z)].map(p => [p[0], y(x) + u, p[1]])[0])) return false; return true; };

  // One way up or down over the edge at (ex, ez), facing `head`. Returns everything the movement needs, or null if a paw would have nowhere to go.
  // Coming at the edge at a slant, one paw would land on the rim: then he starts a little further back and jumps a little further.
  function fit(kind, ex, ez, head, hi, lo) { let l = null; for (const more of WAYS[kind].up ? [0, 3, 6] : [0]) { rimmed = false; if ((l = fitAt(kind, ex, ez, head, hi, lo, more)) || !rimmed) break; } return l; }
  let rimmed = false;
  function fitAt(kind, ex, ez, head, hi, lo, more) {
    const S = WAYS[kind], up = !!S.up, C = Math.cos(head), N = Math.sin(head); let off = 0;
    if (up) { const g = frame(ex - C * S.edge, ez + N * S.edge, head, hi, lo), y = g.h(0); let w = S.edge; for (const z of [-7, 0, 7]) for (let x = 14; x < w; x++) if (g.h(x, z) > y + 9) w = x; off = Math.max(0, S.edge - 4 - w, 0) + (kind === 'up' ? Math.max(0, hi - 45 - y) * .4 : 0) + more; if (off > (kind === 'climb' ? 6 : 18)) return null; }   // a side that slopes out, or a high ledge, needs a longer jump, or his front paws would scrape up it
    const d = S.edge + off, f = frame(ex - C * d, ez + N * d, head, hi, lo), A = stand(f, -14, 14, 4.2, .5), B = A && stand(f, S.land[0] + off, S.land[1] + off, 4.6, up ? .5 : .4); if (!B) return null;
    const H = up ? B.y - A.y : A.y - B.y; if (H < 11 || H > (up ? MAXH : DROP) || H > REACH && (kind === 'climb' || kind === 'letdown')) return null;
    // every spot a paw comes down on has to be a spot, not a ledge
    if (S.spots(off).some(([x, z]) => { const h = f.h(x, z); return [[3, 0], [-2, 0], [1, 1.8], [1, -1.8]].some(([a, b]) => Math.abs(f.h(x + a, z + b) - h) > 2.4); })) { rimmed = true; return null; }
    for (let x = -24; x <= S.land[1] + 10 + off; x += 6) for (const z of [-7, 0, 7]) { const h = f.h(x, z), lim = up ? (x < 15 ? A.y + 7 : B.y + 7) : (x < 20 ? A.y + 6 : x < 28 ? A.y + 2 : Math.max(B.y + 7, kind === 'letdown' ? 0 : A.y + 2 - (A.y - B.y - 8) * (x - 28) / 21)); if (h > lim) return null; }
    const mid = up ? S.edge + off - 14 : S.land[0] - 4; if (!free(f, -18, S.land[1] + 4 + off, x => up ? (x < mid ? A.y + A.k * x : Math.max(A.y, B.y)) : (x < mid ? A.y : B.y + B.k * (x - S.end)))) return null;
    const end = S.end + off; for (let x = end + 16; x <= end + 34; x += 6) for (const z of [-4, 4]) for (const u of [20, 32]) if (floor.solid(f.to(x, z)[0], B.y + u, f.to(x, z)[1])) return null;   // room for his head where he lands
    const [tx, tz] = f.to(end); return { kind, x: f.X, z: f.Z, head, tx, tz, end, off, H, y: up ? A.y : B.y, hi, lo, ya: A.y, yb: B.y, s0: Math.atan(A.k) / DEG, s1: Math.atan(B.k) / DEG };
  }
  // The edge in front of him along a heading: how far, how high, and which way it faces.
  function edge(px, pz, h, range) {
    const C = Math.cos(h), S = Math.sin(h), w = floor.march(px, pz, C, -S, range, D.ref), r = []; if (!w.k) return r; const ref = w.y, seen = [];
    if (w.k === 1) { for (const u of [16, 24, 34]) for (const [y, top] of floor.spots(px + C * (w.d + u), pz - S * (w.d + u))) { if (y < ref + 9 || y > ref + MAXH + 4 || top - y < 34 || seen.some(q => Math.abs(q - y) < 7)) continue; seen.push(y); const f = frame(px, pz, h, y + 1, ref), at = z => { let x = w.d + u; const y0 = f.h(x, z); if (Math.abs(y0 - y) > 12) return null; for (; x > w.d - 6; x--) if (f.h(x, z) - f.h(x - 3, z) > 3.4 && f.h(x - 3, z) < ref + (y - ref) * .8) return x - .5; return null; }, e = at(0); if (e === null) continue; const a = at(-6), b = at(6); r.push({ e, hi: y + 4, lo: ref, up: 1, n: a !== null && b !== null ? Math.atan2(b - a, 12) : 0, H: y - ref }); } }
    else { const f = frame(px, pz, h, ref, ref - DROP - 10), at = z => { for (let x = Math.max(0, w.d - 8); x < w.d + 14; x++) if (f.h(x, z) - f.h(x + 3, z) > 3.4) return x + .5; return null; }, e = at(0); if (e !== null) { const a = at(-6), b = at(6); r.push({ e, hi: ref + 2, lo: ref - DROP - 10, up: 0, n: a !== null && b !== null ? Math.atan2(b - a, 12) : 0, H: 0 }); } }
    return r;
  }
  // Every way up or down over the edge ahead of a spot (x, z) at height y, looking along h. For planning a route; he does not have to be there.
  function ways(x, z, y, h, range = 60) { const r = [], keep = D.ref; D.ref = y; for (const e of edge(x, z, h, range)) for (const turn of e.n && Math.abs(e.n) < .8 ? [e.n, 0] : [0]) { const ex = x + Math.cos(h) * e.e, ez = z - Math.sin(h) * e.e; let l = null; for (const kind of e.up ? ['climb', 'up'] : ['letdown', 'down']) if (l = fit(kind, ex, ez, h + turn, e.hi, e.lo)) break; if (l) { r.push(l); break; } } D.ref = keep; return r; }
  // The best way up or down near him, ahead of where he faces.
  function find(range = 105, turns = [0, .22, -.22, .45, -.45, .7, -.7]) {
    let best = null, cost = 1e9; const p = c.pos, tried = new Set();
    for (const dh of turns) { const h0 = c.head + dh; for (const e of edge(p.x, p.z, h0, range)) for (const turn of e.n ? [e.n, 0] : [0]) { const h = h0 + turn; if (Math.abs(turn) > .8) continue; for (const side of [0, 5, -5, 10, -10]) for (const deep of [0, 3, -3]) {
      const C = Math.cos(h), S = Math.sin(h), ex = p.x + Math.cos(h0) * e.e + S * side + C * deep, ez = p.z - Math.sin(h0) * e.e + C * side - S * deep;
      for (const kind of e.up ? ['climb', 'up'] : ['letdown', 'down']) { const W = WAYS[kind], q = Math.hypot(ex - C * W.edge - p.x, ez + S * W.edge - p.z) + 38 * Math.abs(wrap(h - c.head)); if (q >= cost || q > 95) continue; const l = fit(kind, ex, ez, h, e.hi, e.lo); if (l && reachable(l)) { best = l; cost = q; break; } } } } }
    return best;
  }
  const reachable = l => { const p = c.pos, dx = l.x - p.x, dz = l.z - p.z, L = Math.hypot(dx, dz); if (L < 3) return true; const m = floor.march(p.x, p.z, dx / L, dz / L, L, D.ref); return !m.k && Math.abs(m.y - l.ya) < 8; };

  /* ---------- working the movement out, a little per frame ---------- */
  let spare = null, maker = null, E = null; const same = (a, b) => a && b && a.kind === b.kind && Math.hypot(a.x - b.x, a.z - b.z) < 1 && Math.abs(wrap(a.head - b.head)) < .02;
  const beside = (g, late) => (x, z, y) => { const h = g(x, z); return h - y > (late && late() ? .5 : 6) ? -1e4 : h; };   // the tail hangs beside what he climbs off, it is not lifted onto it
  const start = l => { if (E && E.l === l) return; const f = frame(l.x, l.z, l.head, l.hi, l.lo), g = (x, z) => f.h(x, z) - l.y; if (!spare) { spare = new Cat(M); spare.rnd = () => .5; } spare.tailGround = l.kind === 'pounce' ? (x, z) => { const h = g(x, z); return h > 6 + (x < 0 ? Math.max(0, l.k0 * x) : Math.max(0, l.yb - l.ya)) ? -1e4 : h; } : beside(g, () => l.kind === 'letdown' && spare.time > 1.1); const C = OWN[l.kind] ? OWN[l.kind].fit({ dy: l.yb - l.ya, k0: l.k0, k1: l.k1, ground: g, level: rest(g) }) : J.fit(l.kind, { H: l.H, d: l.off, s0: l.s0, s1: l.s1, fast: true, ground: g, level: rest(g) }), out = C.out = []; out.ready = 0; const T = J.timing(C), last = C.last || END[l.kind], fps = FPS[l.kind] || (C.flight ? FPS.jump : FPS.climb); pace = { n: 0, t: 0 }; E = { l, f, out, T, last, fps, dur: T.of(last), C, made: false }; maker = J.bake(spare, C, fps); };
  let pace = { n: 0, t: 0 }; // frames made per second of play, to know when he can start without having to wait half way
  const soon = () => E.made || pace.t > .05 && E.out.ready > 8 && (Math.ceil(E.last * E.fps) - E.out.ready) / (pace.n / pace.t) < (E.dur - E.T.of(START[E.l.kind])) * .75;
  const work = (ms, dt) => { if (!E || E.made) return; const had = E.out.ready, need = Math.ceil((E.last + .05) * E.fps), until = performance.now() + ms; do { const q = maker.next(); if (q.done || E.out.ready > need) { E.made = true; maker = null; break; } } while (performance.now() < until); if (had && ms > 5) { pace.n += E.out.ready - had; pace.t += dt; } };

  /* ---------- lining up, then playing it ---------- */
  let go = null, clip = null, look = 0, glance = 0, near = null, sv = 0; const X = { v: new Float32Array(c.n * 3), last: '' }, bones = { p: c.P.map(q => q.clone()), r: c.R.map(q => q.clone()) }, even = J.relaxer(c, 10); let soft = 1;
  D.M = M; Object.defineProperty(X, 'busy', { get: () => !!(go || clip && !clip.free) }); Object.defineProperty(X, 'now', { get: () => clip && !clip.free ? clip.l.kind : go ? 'line up' : rim ? 'walk over' : '' });
  // Take one particular way: a result of find(), fit() or ways(). He walks to l.x, l.z by himself (keep that under about a metre), then goes. False = busy or can't get to the start.
  X.take = l => { if (go || clip && !clip.free || c.air || !l || !reachable(l)) return false; rim = near = null; go = { l, t: 0, wait: 0 }; c.act = null; start(l); return true; };
  // Walk over one particular low edge: a result of low(). He has to be at its start already.
  X.walk = q => { if (rim || go || clip && !clip.free || c.air) return false; rim = { ...q, t: 0 }; near = null; sag = [0, 0]; X.last = 'walk over'; return true; };
  // How fast he goes on after the jump or climb he is in (cm/s; 0 = he settles where he lands). With a speed, walking takes over as soon as his paws are down.
  X.onward = v => { if (clip && !clip.out2) clip.vo = v; };
  // Changed his mind before taking off.
  X.quit = () => { wish = 0; if (go && !clip) go = null; if (clip && !clip.free && OWN[clip.l.kind]) clip.cut = true; };
  // Get this ready ahead of time, so there is no wait at the edge.
  X.prepare = l => { if (go || clip && !clip.made || !l) return; near = l; start(l); };   // also while the jump before it is still playing
  X.hop = () => { if (go || clip || c.air) return true; if (near && !(reachable(near) && Math.abs(wrap(near.head - c.head)) < 1.1 && Math.hypot(near.x - c.pos.x, near.z - c.pos.z) < 85)) near = null; const l = near || find(); if (!l) return false; const d = Math.hypot(l.x - c.pos.x, l.z - c.pos.z); if (c.speed > 150 && d < c.speed * c.speed / 1500) return false; /* flat out and already on top of it: a running leap */ rim = null; go = { l, t: 0, wait: 0 }; c.act = null; start(l); return true; };
  // Builds the second cat that works out the jumps, and runs its code once so the first real jump does not stutter.
  X.warm = () => { const g = x => x > 34 ? 30 : 0; spare = new Cat(M); spare.rnd = () => .5; const C = J.fit('up', { H: 30, d: 0, s0: 0, s1: 0, fast: true, ground: g, level: g }); C.out = []; const q = J.bake(spare, C, FPS.jump); for (let i = 0; i < 40; i++) q.next(); spare.even(Float32Array.from(spare.skin()), spare.R); };
  X.stop = () => { wish = 0; go = clip = rim = near = null; for (const l of Cat.LEGS) c.foot[l].aim = undefined; };
  const put = (F, x, z, hi) => { const q = floor.at(x, z, hi), g = q.y; F.pos.set(x, g + F.home.y, z); F.gy = g; F.mode = 'plant'; F.yaw = c.head; F.curl = 0; F.miss = 0; F.ph = undefined; F.att = 0; F.gr = null; F.q = null; F.nudge = F.spot = F.sw = 0; F.aim = undefined; };
  const spin = (e, dt) => { const to = Math.max(-3, Math.min(3, e * 6)), was = sv; sv = Math.abs(to) < Math.abs(was) ? to : was + Math.max(-16 * dt, Math.min(16 * dt, to - was)); c.head += Math.abs(sv * dt) > Math.abs(e) ? e : sv * dt; };

  /* ---------- the pounce (pounce.js): one leap on the ground in front of him ---------- */
  const PO = window.SniperPounce, SW = window.SniperSwipe, OWN = { pounce: PO, swipe: SW };   // movements he makes on the spot he is on, not over an edge
  // A stretch where the whole of it fits: level enough where he starts and lands, nothing in between that he could hit, room over his head. Straight ahead if possible, otherwise the smallest turn that works.
  function room() {
    let best = null, least = 9; const p = c.pos, near = D.ref + 6, S = PO.end; for (const back of [0, 12, -12, 25, -25]) { for (const turn of [0, .3, -.3, .6, -.6, 1, -1, 1.4, -1.4, 1.9, -1.9, 2.5, -2.5, 3.14]) {
      const h = c.head + turn, f = frame(p.x - Math.cos(h) * back, p.z + Math.sin(h) * back, h, near, D.ref - 6), A = stand(f, -14, 14, 3.4, .35), B = A && stand(f, S - 14, S + 15, 3.4, .35); if (!B || Math.abs(B.y - A.y) > 16) continue;
      const line = x => x < 22 ? A.y + A.k * x : x > S - 16 ? B.y + B.k * (x - S) : A.y + A.k * 22 + (B.y - B.k * 16 - A.y - A.k * 22) * (x - 22) / (S - 38); let ok = true;
      for (let x = -24; x <= S + 26 && ok; x += 5) for (const z of [-7, 0, 7]) { const d = f.h(x, z) - line(x); if (d > 5 || d < (x > 24 && x < S - 16 ? -14 : -5)) ok = false; }
      if (!ok || PO.spots.some(([x, z]) => { const y = f.h(x, z); return [[3, 0], [-2, 0], [1, 1.8], [1, -1.8]].some(([a, b]) => Math.abs(f.h(x + a, z + b) - y) > 2.4); }) || !free(f, -20, S + 26, line)) continue;
      for (let x = 10; x <= S + 20 && ok; x += 6) for (const u of [36, 46]) if (floor.solid(f.to(x, 0)[0], line(x) + u, f.to(x, 0)[1])) ok = false;
      const m = ok && floor.march(f.X, f.Z, Math.cos(h), -Math.sin(h), S + 20, A.y); if (!ok || m.k) continue;
      const [tx, tz] = f.to(S), l = { kind: 'pounce', x: f.X, z: f.Z, head: wrap(h), tx, tz, end: S, off: 0, H: 0, y: A.y, hi: Math.max(A.y, B.y) + 6, lo: Math.min(A.y, B.y) - 6, ya: A.y, yb: B.y, k0: A.k, k1: B.k }; if (!reachable(l)) continue;
      let bad = Math.max(0, Math.abs(A.k) - .16) * 10 + Math.max(0, Math.abs(B.k) - .2) * 6; for (let x = -56; x < -20; x += 6) for (const z of [-16, -8, 0, 8, 16]) if (Math.abs(z) < 4 - x * .25 && f.h(x, z) > line(x) + 3) bad += .15;   // best on gentle ground with room for the tail behind him
      if (bad < least) { least = bad; best = l; } if (!bad) return l; } if (least < .7) break; }
    return best;
  }
  // The same for the swipe (swipe.js), which needs much less: his own footing, a spot ahead for the paw to land on and nothing in the way of its swing.
  function reach() {
    const p = c.pos, near = D.ref + 6; for (const back of [0, 8, -8, 16, -16]) for (const turn of [0, .3, -.3, .6, -.6, 1, -1, 1.4, -1.4, 1.9, -1.9, 2.5, -2.5, 3.14]) {
      const h = c.head + turn, f = frame(p.x - Math.cos(h) * back, p.z + Math.sin(h) * back, h, near, D.ref - 6), A = stand(f, -14, 14, 3.4, .3); if (!A) continue; const line = x => A.y + A.k * x;
      if (SW.spots.some(([x, z]) => { const y = f.h(x, z); return Math.abs(y - line(x)) > 3.4 || [[3, 0], [-2, 0], [1, 1.8], [1, -1.8]].some(([a, b]) => Math.abs(f.h(x + a, z + b) - y) > 2.4); }) || !free(f, -20, 34, line)) continue;
      let ok = true; for (let x = 16; x <= 34 && ok; x += 3) for (let z = -15; z <= 9; z += 4) if (f.h(x, z) - line(x) > 4 || floor.solid(f.to(x, z)[0], line(x) + 14, f.to(x, z)[1])) ok = false; if (!ok) continue;
      const l = { kind: 'swipe', x: f.X, z: f.Z, head: wrap(h), tx: f.X, tz: f.Z, end: 0, off: 0, H: 0, y: A.y, hi: A.y + 6, lo: A.y - 6, ya: A.y, yb: A.y, k0: A.k, k1: A.k }; if (reachable(l)) return l; }
    return null;
  }
  let wish = 0, what = 'pounce'; const calm = () => !c.act && c.speed < 5 && Math.abs(c.p.hy - Cat.REST.hy) + Math.abs(c.p.cy - Cat.REST.cy) < 2;
  // He gets up first if he is lying or sitting. False = busy. With no room anywhere around him he only winds up (ACTS.pounce, ACTS.swipe).
  const ask = k => { if (go || clip && !clip.free || rim || c.air) return false; wish = 4; what = k; if (c.act) D.rise(); return true; }; X.pounce = () => ask('pounce'); X.swipe = () => ask('swipe');
  const wished = (dt, want) => { if (D.rolling()) return; wish = Math.hypot(want.x, want.z) > .15 || c.act && c.act.k !== 'getup' ? 0 : Math.max(0, wish - dt); if (!wish || !calm()) return; wish = 0; const l = what === 'swipe' ? reach() : room(); if (l && X.take(l)) return; c.play(what); };
  // Sent somewhere else while he pounces: before the leap he simply stops winding up, after it he goes as soon as he has his balance.
  const LEAP = { pounce: [1.42, 2.62], swipe: [.72, 1.48] }, drop = K => { const l = K.l, t = K.t, y = i => c.I[i], paw = {}; for (const n in c.foot) { let q = null; for (const k of K.C.paws[n]) if (!k.from && (!q || k.t <= t)) q = k; paw[n] = q; } const s = ((paw.LF.x + paw.RF.x) / 2 - 11.8 + (paw.LH.x + paw.RH.x) / 2 + 13.2) / 2, [x, z] = K.f.to(s);
    Object.assign(c, { head: l.head, headAt: l.head, speed: 0, omega: 0, spin: 0, gw: 0, push: 0, tail: null, act: null, air: null }); D.ref = floor.at(x, z, l.hi).y; c.pos.set(x, 0, z); c.p = { ...Cat.REST, hy: Math.min(0, bones.p[y('Hips')].y - D.ref - c.h0[y('Hips')].y), cy: Math.min(0, bones.p[y('Spine_6')].y - D.ref - c.t0[y('Spine_6')].y) }; for (const k in c.vel) c.vel[k] = 0;
    for (const n in c.foot) put(c.foot[n], ...K.f.to(paw[n].x, paw[n].z), l.hi); trail(); K.free = true; K.tf = t; ended = c.time; };

  function lineUp(dt, want) {
    const l = go.l, dx = l.x - c.pos.x, dz = l.z - c.pos.z, d = Math.hypot(dx, dz), h = wrap(l.head - c.head); go.t += dt; work(Math.max(8, dt * 400), dt);
    if (Math.hypot(want.x, want.z) > .5 && Math.cos(l.head) * want.x - Math.sin(l.head) * want.z < -.3 && go.t > .15 || go.t > 5) { go = null; return false; }   // pulled away: let go
    let speed = 0, turn = 0;
    if (d > 13 && !go.close) { const e = wrap(Math.atan2(-dz, dx) - c.head); if (Math.abs(e) > .9 && c.speed < 10) spin(e, dt); else { turn = Math.max(-1, Math.min(1, e * 2.6)); speed = Math.max(Math.min(95, 16 + d * 2.4, c.speed + 30) * Math.max(.25, 1 - Math.abs(e) * .8), c.speed - 420 * dt); } }
    else { go.close = true; if (c.speed < 25) { const k = 1 - Math.exp(-dt * 14), m = Math.min(1, 65 * dt / (d * k || 1)); c.pos.x += dx * k * m; c.pos.z += dz * k * m; spin(h, dt); } go.wait += dt; const down = Cat.LEGS.filter(n => c.foot[n].mode === 'plant').length;
      if (down >= (go.wait > .12 ? 2 : 3) && c.speed < 30 && Math.abs(h) < .13 && d < 2.5 && E.l === l && soon()) { begin(); return play(0); } }
    D.inp = { speed, turn }; c.update(dt, D.inp); D.ref = floor.at(c.pos.x, c.pos.z, D.ref).y; X.show(); return true;
  }
  let ended = -9;   // when the last one ended: right after it he needs no long wind-up
  function begin() { const l = go.l, at = E.T.of((c.time - ended < 1.2 ? SOON : START)[l.kind]); go = null; near = null; sv = 0; clip = Object.assign(E, { vo: 0, free: false, t: at, t0: at, from: { v: Float32Array.from(X.v), p: bones.p.map(q => q.clone()), r: bones.r.map(q => q.clone()) }, out2: false, q: new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), l.head) }); X.last = l.kind; c.act = null; c.speed = 0; }
  const trail = () => { c.tail = []; for (let k = 1; k <= 12; k++) c.tail.push(bones.p[c.I['Tail_' + String(k).padStart(2, '0')]].clone()); c.tail.push(c.tail[11].clone().multiplyScalar(2).sub(c.tail[10])); c.tv = c.tail.map(() => new V3()); c.tp = null; c.ride = false; };   // the tail goes on from where it is
  // Shows the finished frames, fading from the walk into them and back.
  const P = new V3(), Q = new THREE.Quaternion();
  function play(dt) {
    const K = clip, l = K.l, top = K.T.of((K.out.ready - 2) / K.fps); work(Math.max(8, dt * 400), dt); K.t = Math.min(K.t + dt, K.made ? 99 : top); const t = K.t; D.inp = { speed: 0, turn: 0 };
    if (K.cut && !K.out2 && (t < LEAP[l.kind][0] || t > LEAP[l.kind][1])) { drop(K); return false; }
    if (t >= (K.vo && K.made ? K.T.of(K.last - (K.C.flight ? .3 : .22)) : K.dur - FADE) && !K.out2) { K.out2 = true; K.tf = t; ended = c.time; Object.assign(c, { head: l.head, headAt: l.head, speed: 0, omega: 0, spin: 0, gw: 0, push: 0, tail: null, act: null, air: null }); c.p = { ...Cat.REST }; for (const k in c.vel) c.vel[k] = 0; D.ref = l.yb; c.pos.set(l.tx, 0, l.tz); D.ref = floor.at(l.tx, l.tz, l.yb + 6).y;
      trail();
      for (const n in c.foot) { const q = K.C.paws[n], z = q[q.length - 1]; put(c.foot[n], ...K.f.to(z.x, z.z), l.yb + 6); } c.gh = (c.foot.LH.gy + c.foot.RH.gy) / 2; c.gc = (c.foot.LF.gy + c.foot.RF.gy) / 2; }
    if (K.out2 && K.vo) { K.free = true; c.speed = K.vo; c.gw = .6; c.phase = 0; return false; }   // drive.js moves him from here on, show() fades the rest of this out
    if (K.out2) { c.update(dt || 1e-4, {}); X.show(); if (t >= K.dur) { clip = null; return true; } } else c.time += dt;
    const x = Math.max(0, Math.min(K.T.at(t) * K.fps, K.out.ready - 1.001)), i = Math.floor(x), u = x - i, A = K.out[i], B = K.out[i + 1] || A, C = Math.cos(l.head), S = Math.sin(l.head), a = K.out2 ? 1 - ss((t - K.dur + FADE) / FADE) : ss((t - K.t0) / FADE), o = K.out2 ? null : K.from, V = X.v, W = o ? o.v : V;
    for (let k = 0; k < V.length; k += 3) { const px = A.v[k] + (B.v[k] - A.v[k]) * u, py = A.v[k + 1] + (B.v[k + 1] - A.v[k + 1]) * u, pz = A.v[k + 2] + (B.v[k + 2] - A.v[k + 2]) * u; V[k] = W[k] + (l.x + C * px + S * pz - W[k]) * a; V[k + 1] = W[k + 1] + (l.y + py - W[k + 1]) * a; V[k + 2] = W[k + 2] + (l.z - S * px + C * pz - W[k + 2]) * a; }
    for (let b = 0; b < bones.p.length; b++) { P.lerpVectors(A.p[b], B.p[b], u); P.set(l.x + C * P.x + S * P.z, l.y + P.y, l.z - S * P.x + C * P.z); Q.slerpQuaternions(A.r[b], B.r[b], u).premultiply(K.q); if (o) { bones.p[b].copy(o.p[b]); bones.r[b].copy(o.r[b]); } bones.p[b].lerp(P, a); bones.r[b].slerp(Q, a); c.P[b].copy(bones.p[b]); c.R[b].copy(bones.r[b]); }
    if (!K.out2) { const m = P.copy(bones.p[c.I.Spine_3]), s = Math.max(0, Math.min(l.end, C * (m.x - l.x) - S * (m.z - l.z) - c.midX)); c.pos.x = l.x + C * s; c.pos.z = l.z - S * s; D.ref = floor.at(c.pos.x, c.pos.z, l.hi).y; if (D.ref < l.lo) D.ref = l.y; }
    return true;
  }

  /* ---------- low edges: walk right over them ---------- */
  let rim = null, sag = [0, 0]; const H = (x, z) => { const q = floor.at(x, z, rim.hi); return q.y === floor.VOID ? rim.lo : q.y; }, over = rest(H);
  const ground0 = c.ground, level0 = c.level; c.ground = (x, z) => rim && !clip ? H(x, z) : ground0(x, z); c.level = (x, z) => rim && !clip ? over(x, z) : level0(x, z);
  const done = q => ((c.pos.x - q.x) * (q.tx - q.x) + (c.pos.z - q.z) * (q.tz - q.z)) / q.L2;
  // A straight line over a low edge ahead, flat enough on both sides for four paws.
  function low(h) {
    const p = c.pos; for (const e of edge(p.x, p.z, h, 66)) for (const turn of Math.abs(e.n) > .05 && Math.abs(e.n) < .7 ? [e.n * .7, 0] : [0]) { const g = h + turn, C = Math.cos(g), S = Math.sin(g), ex = p.x + Math.cos(h) * e.e, ez = p.z - Math.sin(h) * e.e, f = frame(ex - C * 27, ez + S * 27, g, e.hi, e.lo), A = stand(f, -13, 13, 3.4, .4), B = A && stand(f, 46, 70, 4, .42); if (!B) continue;
      const up = B.y > A.y, T = Math.abs(B.y - A.y); if (T < 5 || T > LOW) continue; const top = Math.max(A.y, B.y), bot = Math.min(A.y, B.y); let ok = true; for (let x = -13; x < 71 && ok; x += 3) for (const z of [-7, 0, 7]) { const y = f.h(x, z); if (y > top + 5 || y < bot - 7 || (up ? x < 14 && y > A.y + 6 : x > 44 && y > B.y + 6)) ok = false; } if (!ok || !free(f, -10, 72, x => (x < (up ? 14 : 44) ? A.y : B.y) + (up || x > 44 || x < 14 ? 0 : 4))) continue;
      const [tx, tz] = f.to(56); return { x: f.X, z: f.Z, tx, tz, head: g, hi: top + 6, lo: bot - 6, ya: A.y, yb: B.y, off: !up, L2: 56 * 56 }; }
    return null;
  }
  let nextLow = 0, lowAt = null;
  // drive.js asks when something is in his way. True = a way over it was found.
  X.rimFor = (h, dist) => { if (rim || go || clip || c.air || dist > 44 + c.speed * .15) return false; const t = c.time; if (t < nextLow && lowAt && Math.abs(wrap(lowAt.h - h)) < .3 && Math.hypot(lowAt.x - c.pos.x, lowAt.z - c.pos.z) < 5) return false; const q = low(h); if (!q) { nextLow = t + .5; lowAt = { h, x: c.pos.x, z: c.pos.z }; return false; } rim = q; sag = [0, 0]; X.last = 'walk over'; return true; };
  function cross(dt, want) {
    const u = done(rim), w = Math.hypot(want.x, want.z), along = w > .15 ? (Math.cos(rim.head) * want.x - Math.sin(rim.head) * want.z) / w : 0;
    if (u < .12 && along < .25 || (rim.t = (rim.t || 0) + dt) > 6) { leave(); return false; }   // not on it yet and no longer wanted
    if (u > .97) { leave(); return false; }
    const e = wrap(Math.atan2(-(rim.tz - c.pos.z), rim.tx - c.pos.x) - c.head), inp = { turn: Math.max(-1, Math.min(1, e * 2.6)), speed: Math.max(44 * Math.max(.3, 1 - Math.abs(e) * .7), c.speed - 420 * dt), stalk: false }; if (Math.abs(e) > .6 && c.speed < 10) { spin(e, dt); inp.speed = 0; }
    const down = (a, b, hi, lo) => { const A = c.foot[a], B = c.foot[b], q = [A, B].map(F => F.mode === 'swing' && F.gap < -8 ? ss(((F.sw || 0) - .55) / .35) : 0), gone = Math.abs(A.gy - B.gy) > 8 && [A, B].some(F => F.mode === 'plant' && F.gy < Math.max(A.gy, B.gy) - 8) ? 1 : 0; return hi + (lo - hi) * Math.max(...q, gone); };
    c.under = rim.off ? down('LF', 'RF', .25, .05) : .28; c.underH = rim.off ? down('LH', 'RH', .4, .2) : .28; c.quick = rim.off ? 30 : 10;   // on the way down the chest has to sink before the first paw can reach
    D.inp = inp; c.update(dt, inp); D.ref = H(c.pos.x, c.pos.z); X.show(); return true;
  }
  const leave = () => { D.ref = H(c.pos.x, c.pos.z); rim = null; c.under = c.underH = .5; c.quick = 10; };
  const flat = (x, z) => { const h = H(x, z), C = Math.cos(c.head), S = Math.sin(c.head); return [[3.6, 0], [5.6, 0], [-3, 0], [0, 2], [0, -2]].every(([a, b]) => Math.abs(H(x + C * a + S * b, z - S * a + C * b) - h) < 2.3) && H(x - C * 8, z + S * 8) - h < 6; };
  // Keeps a paw off drops and walls he is walking up to; over a low edge, puts it down on a flat spot and not on the rim.
  const firm = (x, z) => { const q = floor.at(x, z, D.ref); if (!q.wall && Math.abs(q.y - D.ref) < 7) return true; const dx = x - c.pos.x, dz = z - c.pos.z, L = Math.hypot(dx, dz) || 1; return !floor.march(c.pos.x, c.pos.z, dx / L, dz / L, L, D.ref).k; };
  c.footing = (F, to, s, dt) => { const C = Math.cos(c.head), S = Math.sin(c.head); if (F.nudge === undefined || s < (F.sw || 0)) { F.nudge = 0; F.spot = 0; } F.sw = s;
    const good = rim ? o => flat(to.x + C * o, to.z - S * o) : c.speed > 150 ? () => true : o => firm(to.x + C * (o + 3), to.z - S * (o + 3)) && firm(to.x + C * o, to.z - S * o);
    if (s < .85 && !good(F.spot)) for (const o of rim ? [0, 3, -3, 5, -5, 7, -7, 9, -9, 11, -11, 13, -13, 15, 17] : [0, -3, -6, -9, -12, -15, -18, 3, 6]) if (good(o)) { F.spot = o; break; }
    F.nudge += (F.spot - F.nudge) * Math.min(1, dt * (6 + 40 * s)); to.x += C * F.nudge; to.z -= S * F.nudge; if (!rim) { F.aim = undefined; return; } const g = over(to.x, to.z), was = F.from.y - F.home.y; F.gap = g - was; F.aim = g > was - 5 ? g : was + (g - was) * ss((s - .3) / .6); };
  c.dip = () => { if (!rim || !rim.off) { sag = [0, 0]; return; } [['LF', 'RF'], ['LH', 'RH']].forEach((L, i) => { const m = Math.max(...L.map(l => c.foot[l].mode === 'plant' ? c.foot[l].miss : 0)); sag[i] = Math.min(9, Math.max(0, sag[i] * .9 + (m > .1 ? m * .15 : 0))); }); c.gc -= sag[0]; c.gh -= sag[1]; };   // a paw that is down but can't quite reach pulls that end of him down with it
  c.over = (F, to, s) => { if (!rim) return; const a = F.from, dx = to.x - a.x, dz = to.z - a.z, L = Math.hypot(dx, dz) || 1; let y = -1e9; for (let i = 0; i <= 14; i++) { const u = i / 14, x = a.x + dx * u, z = a.z + dz * u, far = Math.abs(((F.pos.x - x) * dx + (F.pos.z - z) * dz) / L); y = Math.max(y, Math.max(H(x, z), H(x - dz / L * 3, z + dx / L * 3), H(x + dz / L * 3, z - dx / L * 3)) + F.home.y + 2 - 1.3 * Math.max(0, far - 5)); } const k = ss(s / .2) * ss((1 - s) / .14); F.pos.y = Math.max(F.pos.y, F.pos.y + (y - F.pos.y) * k); };   // and lifts it over the edge

  /* ---------- one frame ---------- */
  X.step = (dt, want) => {
    if (wish) wished(dt, want);
    if (clip && clip.free) { if ((clip.t += dt) >= clip.tf + FADE) clip = null; } else if (clip && play(dt)) return true; if (go && lineUp(dt, want)) return true; if (rim && cross(dt, want)) return true;
    // Near a ledge he could use, work the movement out ahead of time so it is ready when jump is pressed.
    if (!c.air && !c.act && !want.rail && !want.hold && (look -= dt) < 0) { look = .12; const m = floor.march(c.pos.x, c.pos.z, Math.cos(c.head), -Math.sin(c.head), 62, D.ref); if (m.k && c.speed < 150) { if (!near || !reachable(near) || Math.abs(wrap(near.head - c.head)) > .8 || Math.hypot(near.x - c.pos.x, near.z - c.pos.z) > 70) near = find(75, [[0], [.25], [-.25]][glance = (glance + 1) % 3]); } else near = null; if (near && !(E && same(E.l, near))) start(near); else if (near) near = E.l; }
    if (near) work(want.rail ? 6 : 3.5); return false;
  };
  // The skin for this frame, evened out so bends stay soft. Poses held at rest keep their own shape.
  X.show = () => { const deep = c.act && c.act.k !== 'meow'; soft += ((deep ? 0 : 1) - soft) * .12; if (soft < .01) soft = 0; if (soft > .99) soft = 1; const V = X.v, real = c.ground; if (!deep) c.ground = () => -1e4; const s = c.skin(); c.ground = real; V.set(s); if (soft) { even(V, c.R); if (soft < 1) for (let k = 0; k < V.length; k++) V[k] = s[k] + (V[k] - s[k]) * soft; }
    if (!deep) { const hi = rim ? rim.hi : D.ref + 1, low = D.ref + 12; for (let k = 0; k < V.length; k += 3) { if (V[k + 1] > low && !rim) continue; const q = floor.at(V[k], V[k + 2], hi), g = q.y - .25; if (V[k + 1] < g && V[k + 1] > g - 1.6) V[k + 1] = g; } }   // every point rests on what is really under it, not on the level under his middle
    for (let b = 0; b < bones.p.length; b++) { bones.p[b].copy(c.P[b]); bones.r[b].copy(c.R[b]); }
    if (clip && clip.free) { const K = clip, l = K.l, x = Math.max(0, Math.min(K.T.at(K.t) * K.fps, K.out.ready - 1.001)), i = Math.floor(x), u = x - i, A = K.out[i], B = K.out[i + 1] || A, C = Math.cos(l.head), S = Math.sin(l.head), a = 1 - ss((K.t - K.tf) / FADE);   // the end of a jump or climb, fading into the walk
      for (let k = 0; k < V.length; k += 3) { const px = A.v[k] + (B.v[k] - A.v[k]) * u, py = A.v[k + 1] + (B.v[k + 1] - A.v[k + 1]) * u, pz = A.v[k + 2] + (B.v[k + 2] - A.v[k + 2]) * u; V[k] += (l.x + C * px + S * pz - V[k]) * a; V[k + 1] += (l.y + py - V[k + 1]) * a; V[k + 2] += (l.z - S * px + C * pz - V[k + 2]) * a; }
      for (let b = 0; b < bones.p.length; b++) { P.lerpVectors(A.p[b], B.p[b], u); P.set(l.x + C * P.x + S * P.z, l.y + P.y, l.z - S * P.x + C * P.z); bones.p[b].lerp(P, a); bones.r[b].slerp(Q.slerpQuaternions(A.r[b], B.r[b], u).premultiply(K.q), a); } } };
  c.tailGround = beside((x, z) => c.ground(x, z)); c.tailBend = J.TAIL; c.stepTime = .16; c.midX = 0; X.find = find; X.fit = fit; X.ways = ways; X.low = low; X.rim = () => rim; X.clip = () => clip && !clip.free ? clip : null; X.contacts = J.contacts;
  X.ready = () => { c.midX = Math.cos(c.head) * (c.P[c.I.Spine_3].x - c.pos.x) - Math.sin(c.head) * (c.P[c.I.Spine_3].z - c.pos.z); };
  return X;
}
