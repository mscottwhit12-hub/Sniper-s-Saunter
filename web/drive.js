// Turns the player's intent into safe movement: slides along walls, stops and peers at edges, picks landing spots. Units: cm.
// Getting up onto things and down again is in moves.js; the leap in here is the hop on the flat, the running leap, and anything moves.js finds no room for.
// makeDrive(THREE, Cat, J, model, floor, limits) -> { cat, step(dt, intent), jump(), moves, level }
function makeDrive(THREE, Cat, J, model, floor, { up: UP = 125, down: DOWN = 170 } = {}) {
  const cat = new Cat(model), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = THREE.MathUtils.clamp, D = { cat, ref: 0, note: '' };
  const safe = new THREE.Vector3();
  // Height under a point near him. Anything he cannot step onto counts as the level he is on.
  cat.ground = (x, z) => { const ref = cat.air ? cat.air.y0 + (cat.jyNow || 0) : D.ref, f = floor.at(x, z, ref); return f.wall || f.y === floor.VOID ? (cat.air ? floor.VOID : D.ref) : f.y; };
  cat.level = (x, z) => { const dx = x - cat.pos.x, dz = z - cat.pos.z, L = Math.hypot(dx, dz); return L < .01 ? D.ref : floor.march(cat.pos.x, cat.pos.z, dx / L, dz / L, L, D.ref).y; };
  /* The roll carries him 62 cm to his right. He first turns on the spot to where the floor there is free and even; if it is nowhere, he only lies down.
     Once he is over, he cannot stop half way: whatever comes next waits until he is down on the other side, and he hurries. */
  const even = h => { const c = Math.cos(h), s = Math.sin(h), n = [0, 0, 0, 0, 0], pts = []; for (let u = -27; u <= 27; u += 9) { let y = D.ref; for (let w = -14; w <= 85; w += 9) { const f = floor.at(cat.pos.x + c * u + s * w, cat.pos.z - s * u + c * w, y); if (f.wall || Math.abs(f.y - y) > (w > -14 ? 6 : 14)) return false; y = f.y; pts.push([u, w - 35.5, y]); } }
    for (const [u, w, y] of pts) { n[0] += y; n[1] += u * y; n[2] += w * y; n[3] += u * u; n[4] += w * w; } const m = n[0] / pts.length, a = n[1] / n[3], b = n[2] / n[4]; return Math.hypot(a, b) < .4 && pts.every(([u, w, y]) => Math.abs(y - m - a * u - b * w) < 5); };
  const play = cat.play.bind(cat); let then;
  D.rolling = () => !!(cat.act && cat.act.def.clip && cat.clip && cat.clip.act === cat.act && cat.clip.t > .25);
  cat.play = k => { if (D.rolling()) { then = k; cat.clip.quick = true; return; } if (then !== undefined) { k = then; then = undefined; if (k === null) { cat.act = null; return; } }
    if (!(Cat.ACTS[k] || {}).clip) return play(k); let aim; for (let i = 0; i < 19 && aim === undefined; i++) { const h = cat.head + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 9; if (even(h)) aim = h; }
    if (aim === undefined) return play('lay'); play(k); cat.act.aim = aim; };
  // Leaves a pose. Out of the loaf his front paws come out from under him first (0.45 s), then he stands.
  D.rise = () => { if (D.rolling()) { then = null; cat.clip.quick = true; return; } if (cat.act && cat.act.k === 'getup') return; if (cat.act && cat.p.fH > .5 && Cat.ACTS.getup) cat.play('getup'); else cat.act = null; };
  let G = null; D.place = (x, z, head, ref) => { D.ref = floor.at(x, z, ref).y; cat.pos.set(x, 0, z); safe.copy(cat.pos); cat.head = head; cat.speed = 0; cat.air = cat.act = cat.clip = null; then = undefined; cat.tail = null; cat.gh = cat.gc = D.ref; for (const l of Cat.LEGS) { const f = cat.foot[l], t = cat.target(l); f.pos.set(t.x, cat.level(t.x, t.z) + f.home.y, t.z); f.yaw = head; f.gy = f.pos.y - f.home.y; f.mode = 'plant'; } cat.solve(0); if (G) { G.stop(); G.ready(); G.show(); } };
  const ray = (h, L) => floor.march(cat.pos.x, cat.pos.z, Math.cos(h), -Math.sin(h), L, D.ref);
  // How far the way is open at a heading, for his whole width.
  const wide = (h, L) => { let b = ray(h, L); const c = Math.cos(h), s = -Math.sin(h); for (const w of [-7, 7]) { const x = cat.pos.x - s * w, z = cat.pos.z + c * w, f = floor.at(x, z, D.ref); if (f.wall || Math.abs(f.y - D.ref) > 12) continue; const q = floor.march(x, z, c, s, L, f.y); if (q.k === 1 && q.d < b.d) b = q; } return b; };

  const land = (d, h) => { // every place to stand at that distance: flat enough for four paws and with headroom
    const c = Math.cos(h), s = -Math.sin(h), x = cat.pos.x + c * d, z = cat.pos.z + s * d, r = [];
    for (const [y, top] of floor.spots(x, z)) { if (y > D.ref + UP || y < D.ref - DOWN || top - y < 36) continue; let ok = true;
      for (const [a, b, L] of [[c, s, 17], [-c, -s, 17], [-s, c, 7], [s, -c, 7]]) if (floor.march(x, z, a, b, L, y).k) ok = false;
      if (ok) { let ways = 0; for (let i = 0; i < 8; i++) if (!floor.march(x, z, Math.cos(i * .785), Math.sin(i * .785), 40, y).k) ways++; ok = ways > 1 || y - D.ref > 25; } // never into a crevice
      if (!ok) continue; const dy = y - D.ref, apex = Math.max(dy, 0) + 9 + d * .07 + Math.max(0, d - 100) * .22, vy = Math.sqrt(1962 * apex), tf = vy / 981 + Math.sqrt(2 * Math.max(apex - dy, 1) / 981);
      for (let i = 1; i < 18 && ok; i++) { const f = i / 18, t = f * tf, q = D.ref + vy * t - 490.5 * t * t, e = 9 + (d - 9) * f; for (const u of [12, 26]) if (floor.solid(cat.pos.x + c * e, q + u, cat.pos.z + s * e)) ok = false; }
      if (ok) r.push(y); }
    return r; };
  // On a planned way, a sliver of rock or a crack under his middle is stepped over if there is floor again just past it.
  const over = want => { if (!want.rail) return false; for (const u of [4, 7, 10]) { const f = floor.at(cat.pos.x + want.x * u, cat.pos.z + want.z * u, D.ref); if (!f.wall && Math.abs(f.y - D.ref) < 6) return true; } return false; };
  D.nudge = (x, z, y) => { const p = cat.pos; let b = D.ref, m = 1e9; for (const [h] of floor.spots(x, z)) if (Math.abs(h - y) < m) { m = Math.abs(h - y); b = h; } p.x = x; p.z = z; D.ref += Math.max(-1.2, Math.min(1.2, b - D.ref)); safe.copy(p); };
  const leap = cat.jump.bind(cat);
  D.jump = () => { if (cat.air) return false; if (D.rolling()) { D.rise(); return false; } if (G.hop()) return true; const v = cat.speed, xc = v > 30 ? v * .18 : v * .14 - 2.5, all = []; for (let d = Math.max(36, 4 * Math.ceil((xc + (v > 30 ? 9 + v * .045 : 26)) / 4)); d <= (v > 200 ? 240 : 170); d += 4) for (const y of land(d, cat.head)) all.push({ d, y, dy: y - D.ref });
    const near = wide(cat.head, 80), up = all.filter(q => q.dy > 11 && q.d <= 130), down = all.filter(q => q.dy < -14), flat = all.filter(q => Math.abs(q.dy) <= 14), hop = v > 200 ? 234 : v > 100 ? 110 : 66;
    const best = l => l.sort((a, b) => Math.abs(a.d - hop) - Math.abs(b.d - hop))[0]; let t;
    if (up.length && (near.k === 1 || up.some(q => q.d < 110))) t = up.sort((a, b) => a.d - b.d)[Math.min(1, up.length - 1)];
    else if (near.k === 2) t = best(flat.filter(q => q.d > near.d + 14)) || best(down);
    t = t || best(flat.filter(q => q.d < near.d - 8 || near.k === 0)) || (near.k === 1 ? null : best(down)); if (!t) return false;
    leap(t.d - xc, t.y); return true; };
  cat.jump = () => D.jump();
  // Jump or climb to a chosen landing spot from where he is now. True = he is on his way; G.busy turns false when he has landed.
  D.jumpTo = (x, y, z) => { if (cat.air || G.busy) return false; const p = cat.pos, h = Math.atan2(p.z - z, x - p.x); let best = null, m = 30; for (const dh of [0, .2, -.2, .4, -.4]) for (const l of G.ways(p.x, p.z, D.ref, h + dh, 105)) { const d = Math.hypot(l.tx - x, l.tz - z); if (Math.abs(l.yb - y) < 12 && d < m) { m = d; best = l; } } if (best && G.take(best)) return true;
    return D.leap(x, y, z); };
  // The plain leap to a spot, for gaps and places with no room for the others. He has to be standing still and facing it.
  D.fits = (x, y, z) => { const p = cat.pos, L = Math.hypot(x - p.x, z - p.z); if (L < 36 || L > 170) return undefined; return land(4 * Math.round(L / 4), Math.atan2(p.z - z, x - p.x)).find(q => Math.abs(q - y) < 12); };
  // Can the plain leap carry him from standing at (ox, oy, oz) to (x, y, z)? Room to land along the line of flight, headroom, and nothing in the way of the arc.
  D.clear = (ox, oy, oz, x, y, z) => { const L = Math.hypot(x - ox, z - oz), dy = y - oy; if (L < 36 || L > 160 || dy > UP || dy < -DOWN) return false; const c = (x - ox) / L, s = (z - oz) / L; let ok = false; for (const [h, top] of floor.spots(x, z)) if (Math.abs(h - y) < 6 && top - h >= 36) ok = true; if (!ok) return false;
    for (const [a, b, l] of [[c, s, 17], [-c, -s, 17], [-s, c, 7], [s, -c, 7]]) if (floor.march(x, z, a, b, l, y).k) return false; if (floor.march(ox, oz, -c, -s, 9, oy).k) return false;
    const apex = Math.max(dy, 0) + 9 + L * .07 + Math.max(0, L - 100) * .22, vy = Math.sqrt(1962 * apex), tf = vy / 981 + Math.sqrt(2 * Math.max(apex - dy, 1) / 981);
    for (let i = 1; i < 18; i++) { const f = i / 18, t = f * tf, q = oy + vy * t - 490.5 * t * t, e = 9 + (L - 9) * f; for (const u of [12, 26]) if (floor.solid(ox + c * e, q + u, oz + s * e)) return false; } return true; };
  // The same with a margin: it still works from a few centimetres to any side, so he can take it in his stride.
  D.sure = (ox, oy, oz, x, y, z) => { const L = Math.hypot(x - ox, z - oz), c = (x - ox) / L, s = (z - oz) / L; for (const [a, b] of [[0, 0], [7, 0], [-6, 0], [0, 5], [0, -5]]) { const X = ox + c * a - s * b, Z = oz + s * a + c * b, f = floor.at(X, Z, oy); if (f.wall || Math.abs(f.y - oy) > 7 || !D.clear(X, Math.min(f.y, oy) - 1.5, Z, x, y, z)) return false; } return true; };
  // How far he still travels on the ground between the call and the push-off.
  D.runup = v => v > 30 ? v * .18 : v * .14 - 2.5;
  // The leap on the move: from any stride, and up to `most` radians away from where he faces. He comes round to the line of flight as he gathers and pushes off.
  // In the air he already comes round to where he goes next, by up to 40 degrees, and his paws land turned with him.
  const swing = (a, to) => { const e = to === null ? 0 : clamp(wrap(to - a.h0 - a.he), -.7, .7); a.ha = Math.abs(e) > .05 ? e : 0; if (!a.ha) return; const X = a.from.x + a.dir.x * (a.xc + a.dist), Z = a.from.z + a.dir.z * (a.xc + a.dist), c = Math.cos(a.ha), s = Math.sin(a.ha); for (const l in a.feet) { const p = a.feet[l].land, u = p.x - X, w = p.z - Z; p.x = X + c * u + s * w; p.z = Z - s * u + c * w; } };
  // vo = how fast he goes on after landing, to = the heading he goes on in (null = straight on).
  D.launch = (x, y, z, vo = 0, to = null) => { const p = cat.pos; if (cat.air || G.busy) return false; const L = Math.hypot(x - p.x, z - p.z), aim = Math.atan2(p.z - z, x - p.x), e = wrap(aim - cat.head), v = cat.speed, most = v > 30 ? .5 : .75; if (Math.abs(e) > most) return false;
    const xc = D.runup(v), c = Math.cos(aim), s = -Math.sin(aim); if (xc > 0) { const m = floor.march(p.x, p.z, c, s, xc + 5, D.ref); if (m.k) return false; } if (!D.clear(p.x + c * Math.max(0, xc), D.ref, p.z + s * Math.max(0, xc), x, y, z)) return false;
    const h = cat.head; cat.head = aim; leap(L - xc, y, { vo }); cat.head = h; const a = cat.air; if (!a) return false; a.h0 = h; a.he = e; a.ht = a.t1 + a.tf * .45; swing(a, to); return true; };
  // The next leap straight out of the landing of this one: once all four paws are down he pushes off again without standing up. False = not down yet, or it does not fit from here.
  D.chain = (x, y, z, vo = 0, to = null) => { const a = cat.air, p = cat.pos; if (!a || a.t < a.t2 + .14) return false; const s = clamp((a.t - a.t2) * (a.vx - a.vo) / (3 * a.D), 0, 1), v = clamp((a.vx - a.vo) * (1 - s) ** 2 + a.vo, 35, 150), oy = a.y0 + a.dy, L = Math.hypot(x - p.x, z - p.z), aim = Math.atan2(p.z - z, x - p.x), e = wrap(aim - cat.head); if (Math.abs(e) > .9) return false;
    const xc = v * .126, c = Math.cos(aim), q = -Math.sin(aim), m = floor.march(p.x, p.z, c, q, xc + 5, oy); if (m.k || !D.clear(p.x + c * xc, m.y, p.z + q * xc, x, y, z)) return false;
    const h = cat.head; cat.head = aim; leap(L - xc, y, { chain: true, v0: v, vo }); cat.head = h; const b = cat.air; b.h0 = h; b.he = e; b.ht = b.t1 + b.tf * .45; swing(b, to); D.ref = oy; return true; };
  D.leap = (x, y, z) => { const p = cat.pos; if (cat.air || G.busy || Math.abs(wrap(Math.atan2(p.z - z, x - p.x) - cat.head)) > .1 || cat.speed > 5) return false; const q = D.fits(x, y, z); if (q === undefined) return false; leap(Math.hypot(x - p.x, z - p.z) + 2.5, q); return true; };
  G = D.moves = makeMoves(THREE, Cat, J, model, floor, D);

  // want: { x, z } direction on the ground (length 0 to 1), run, sneak, rail (path.js: the line he has to keep to and how fast he may go), hold (stand exactly here)
  D.step = (dt, want) => {
    if (D.rolling() && Math.hypot(want.x, want.z) > .15) { D.rise(); want = { x: 0, z: 0 }; }
    if (G.step(dt, want)) { safe.copy(cat.pos); return; }
    const go = Math.hypot(want.x, want.z), inp = { speed: 0, turn: 0 }, p = cat.pos;
    if (cat.act && cat.act.aim !== undefined) { const e = wrap(cat.act.aim - cat.head); if (Math.abs(e) < .03) delete cat.act.aim; else if (cat.speed < 14) cat.head += clamp(e * 3, -1, 1) * 3 * dt; }
    if (!cat.air) {
      const here = ray(cat.head, 60), low = Math.min(here.low, floor.at(p.x, p.z, D.ref).ceil - D.ref) < 46; inp.stalk = !!want.sneak || low;
      if (want.rail) { // a planned way: the line is known to be open, so just keep to it
        if (cat.act) D.rise(); const e = wrap(Math.atan2(-want.z, want.x) - cat.head), loose = want.rail.slack > 5 && Math.abs(e) < 2.4 && !wide(cat.head, 34).k, k = clamp(1.25 - Math.abs(e) * 1.1, loose ? .3 : 0, 1);   // with room around him he walks round in a curve, otherwise he turns on the spot
        inp.turn = clamp(e * 3.2, -1, 1); inp.speed = Math.min(low ? 42 : want.run ? 260 : 95, want.rail.max) * k; if (cat.speed < 14 && Math.abs(e) > .05) cat.head += clamp(e * 3, -1, 1) * 3 * dt;
      } else if (go > .15) {
        if (cat.act) D.rise();
        const aim = Math.atan2(-want.z, want.x), L = 44 + cat.speed * .22; let best = 0, why = 0, first = wide(aim, L); why = first.k;
        if (first.k && !want.sneak && G.rimFor(aim, first.d)) { G.step(dt, want); safe.copy(cat.pos); return; }   // low enough to walk over
        if (first.k) { best = null; const g = D.side || 1; for (const o of [.3 * g, -.3 * g, .6 * g, -.6 * g, .95 * g, -.95 * g, 1.3 * g, -1.3 * g]) { if (first.k === 2 && Math.abs(o) > .7) break; if (!wide(aim + o, L).k) { best = o; D.side = Math.sign(o); break; } } }
        const e = wrap(aim + (best || 0) - cat.head), top = want.sneak ? 17 : low ? 42 : want.run ? 300 : 45 + 50 * Math.min(1, go);
        inp.turn = clamp(e * 2.6, -1, 1); let sp = top * clamp(1.35 - Math.abs(e) * .75, .12, 1);
        const D0 = wide(cat.head, 30 + cat.speed * .4), room = D0.k ? Math.max(0, D0.d - 21) : 1e3; sp = Math.min(sp, Math.sqrt(2 * 260 * room));
        if (best === null && Math.abs(e) < .5 || room < 1.5) sp = 0;
        if (sp < 12 && Math.abs(e) > .05) { const slow = cat.speed < 10; if (slow) cat.head += clamp(e * 3, -1, 1) * 3 * dt; }
        if (D0.k === 2 && D0.d < 32 && cat.speed < 12) inp.peer = 1;
        inp.speed = sp;
      } else { const D0 = ray(cat.head, 32); if (D0.k === 2) inp.peer = 1; }
      // Keep his outline out of walls, and his middle off edges.
      if (!want.rail && !want.hold) { const f = cat.fwd(); let px = 0, pz = 0; for (const u of [-20, -10, 0, 10, 20]) for (const w of [-8, 8]) { const x = f.x * u - f.z * w, z = f.z * u + f.x * w, d = Math.hypot(x, z), m = floor.march(p.x, p.z, x / d, z / d, d, D.ref); if (m.k === 1 || m.k === 2 && Math.abs(u) < 15) { px -= x / d * (d - m.d) / d; pz -= z / d * (d - m.d) / d; } }
      const n = Math.hypot(px, pz); if (n > .05) { const m = Math.min(60, 20 + cat.speed) * Math.min(1, n) * dt; p.x += px / n * m; p.z += pz / n * m; } }
    }
    const air = cat.air; if (air && (air.he || air.ha)) { const u = clamp((air.t + dt) / air.ht, 0, 1), w = clamp((air.t + dt - air.t1 - air.tf * .3) / (air.tf * .7 + .06), 0, 1); cat.head = air.h0 + air.he * u * u * (3 - 2 * u) + (air.ha || 0) * w * w * (3 - 2 * w); } cat.update(dt, inp);
    if (cat.air) { D.ref = cat.air.y0 + (cat.air.f > .5 ? cat.air.dy : 0); safe.copy(p); }
    else { if (air) D.ref = air.y0 + air.dy; const q = floor.at(p.x, p.z, D.ref); if ((q.wall || D.ref - q.y > 6) && over(want)) safe.copy(p); else if (q.wall || D.ref - q.y > 14) { p.x = safe.x; p.z = safe.z; cat.speed = 0; } else { D.ref = q.y; safe.copy(p); } }
    if (want.rail && !cat.air) { const x = want.rail.x - p.x, z = want.rail.z - p.z, L = Math.hypot(x, z), m = Math.min(L - want.rail.slack, 45 * dt); if (m > 0) { const X = p.x + x / L * m, Z = p.z + z / L * m, q = floor.at(X, Z, D.ref); if (!q.wall && Math.abs(q.y - D.ref) < 5) { p.x = X; p.z = Z; D.ref = q.y; safe.copy(p); } } }
    D.inp = inp; G.show();
  };
  return D;
}
