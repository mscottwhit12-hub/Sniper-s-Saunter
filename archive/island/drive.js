// Turns the player's intent into safe movement: slides along walls, stops and peers at edges, picks landing spots. Units: cm.
// makeDrive(THREE, Cat, model, floor) -> { cat, step(dt, intent), jump(), level }
function makeDrive(THREE, Cat, model, floor) {
  const cat = new Cat(model), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = THREE.MathUtils.clamp, D = { cat, ref: 0, note: '' };
  const safe = new THREE.Vector3();
  // Height under a point near him. Anything he cannot step onto counts as the level he is on.
  cat.ground = (x, z) => { const ref = cat.air ? cat.air.y0 + (cat.jyNow || 0) : D.ref, f = floor.at(x, z, ref); return f.wall || f.y === floor.VOID ? (cat.air ? floor.VOID : D.ref) : f.y; };
  cat.level = (x, z) => { const dx = x - cat.pos.x, dz = z - cat.pos.z, L = Math.hypot(dx, dz); return L < .01 ? D.ref : floor.march(cat.pos.x, cat.pos.z, dx / L, dz / L, L, D.ref).y; };
  D.place = (x, z, head, ref) => { D.ref = floor.at(x, z, ref).y; cat.pos.set(x, 0, z); safe.copy(cat.pos); cat.head = head; cat.speed = 0; cat.air = cat.act = null; cat.tail = null; cat.gh = cat.gc = D.ref; for (const l of Cat.LEGS) { const f = cat.foot[l], t = cat.target(l); f.pos.set(t.x, cat.level(t.x, t.z) + f.home.y, t.z); f.yaw = head; f.gy = f.pos.y - f.home.y; f.mode = 'plant'; } cat.solve(0); };
  const ray = (h, L) => floor.march(cat.pos.x, cat.pos.z, Math.cos(h), -Math.sin(h), L, D.ref);
  // How far the way is open at a heading, for his whole width.
  const wide = (h, L) => { let b = ray(h, L); const c = Math.cos(h), s = -Math.sin(h); for (const w of [-7, 7]) { const x = cat.pos.x - s * w, z = cat.pos.z + c * w, f = floor.at(x, z, D.ref); if (f.wall || Math.abs(f.y - D.ref) > 12) continue; const q = floor.march(x, z, c, s, L, f.y); if (q.k === 1 && q.d < b.d) b = q; } return b; };

  const land = (d, h) => { // every place to stand at that distance: flat enough for four paws and with headroom
    const c = Math.cos(h), s = -Math.sin(h), x = cat.pos.x + c * d, z = cat.pos.z + s * d, r = [];
    for (const [y, top] of floor.spots(x, z)) { if (y > D.ref + 125 || y < D.ref - 170 || top - y < 36) continue; let ok = true;
      for (const [a, b, L] of [[c, s, 17], [-c, -s, 17], [-s, c, 7], [s, -c, 7]]) if (floor.march(x, z, a, b, L, y).k) ok = false;
      if (ok) { let ways = 0; for (let i = 0; i < 8; i++) if (!floor.march(x, z, Math.cos(i * .785), Math.sin(i * .785), 40, y).k) ways++; ok = ways > 1 || y - D.ref > 25; } // never into a crevice
      if (!ok) continue; const dy = y - D.ref, apex = Math.max(dy, 0) + 9 + d * .07 + Math.max(0, d - 100) * .22, vy = Math.sqrt(1962 * apex), tf = vy / 981 + Math.sqrt(2 * Math.max(apex - dy, 1) / 981);
      for (let i = 1; i < 18 && ok; i++) { const f = i / 18, t = f * tf, q = D.ref + vy * t - 490.5 * t * t, e = 9 + (d - 9) * f; for (const u of [12, 26]) if (floor.solid(cat.pos.x + c * e, q + u, cat.pos.z + s * e)) ok = false; }
      if (ok) r.push(y); }
    return r; };
  const leap = cat.jump.bind(cat);
  D.jump = () => { if (cat.air) return false; const v = cat.speed, xc = v > 30 ? v * .18 : v * .14 - 2.5, all = []; for (let d = Math.max(36, 4 * Math.ceil((xc + (v > 30 ? 9 + v * .045 : 26)) / 4)); d <= (v > 200 ? 240 : 170); d += 4) for (const y of land(d, cat.head)) all.push({ d, y, dy: y - D.ref });
    const near = wide(cat.head, 80), up = all.filter(q => q.dy > 11 && q.d <= 130), down = all.filter(q => q.dy < -14), flat = all.filter(q => Math.abs(q.dy) <= 14), hop = v > 200 ? 234 : v > 100 ? 110 : 66;
    const best = l => l.sort((a, b) => Math.abs(a.d - hop) - Math.abs(b.d - hop))[0]; let t;
    if (up.length && (near.k === 1 || up.some(q => q.d < 110))) t = up.sort((a, b) => a.d - b.d)[Math.min(1, up.length - 1)];
    else if (near.k === 2) t = best(flat.filter(q => q.d > near.d + 14)) || best(down);
    t = t || best(flat.filter(q => q.d < near.d - 8 || near.k === 0)) || (near.k === 1 ? null : best(down)); if (!t) return false;
    leap(t.d - xc, t.y); return true; };
  cat.jump = () => D.jump();

  // want: { x, z } direction on the ground (length 0 to 1), run, sneak
  D.step = (dt, want) => {
    const go = Math.hypot(want.x, want.z), inp = { speed: 0, turn: 0 }, p = cat.pos;
    if (!cat.air) {
      const here = ray(cat.head, 60), low = Math.min(here.low, floor.at(p.x, p.z, D.ref).ceil - D.ref) < 46; inp.stalk = !!want.sneak || low;
      if (go > .15) {
        if (cat.act) cat.act = null;
        const aim = Math.atan2(-want.z, want.x), L = 34 + cat.speed * .22; let best = 0, why = 0, first = wide(aim, L); why = first.k;
        if (first.k) { best = null; const g = D.side || 1; for (const o of [.3 * g, -.3 * g, .6 * g, -.6 * g, .95 * g, -.95 * g, 1.3 * g, -1.3 * g]) { if (first.k === 2 && Math.abs(o) > .7) break; if (!wide(aim + o, L).k) { best = o; D.side = Math.sign(o); break; } } }
        const e = wrap(aim + (best || 0) - cat.head), top = want.sneak ? 17 : low ? 42 : want.run ? 300 : 40 + 32 * Math.min(1, go);
        inp.turn = clamp(e * 2.6, -1, 1); let sp = top * clamp(1.35 - Math.abs(e) * .75, .12, 1);
        const D0 = wide(cat.head, 30 + cat.speed * .4), room = D0.k ? Math.max(0, D0.d - 21) : 1e3; sp = Math.min(sp, Math.sqrt(2 * 260 * room));
        if (best === null && Math.abs(e) < .5 || room < 1.5) sp = 0;
        if (sp < 12 && Math.abs(e) > .05) { const slow = cat.speed < 10; if (slow) cat.head += clamp(e * 3, -1, 1) * 1.9 * dt; }
        if (D0.k === 2 && D0.d < 32 && cat.speed < 12) inp.peer = 1;
        inp.speed = sp;
      } else { const D0 = ray(cat.head, 32); if (D0.k === 2) inp.peer = 1; }
      // Keep his outline out of walls, and his middle off edges.
      const f = cat.fwd(); let px = 0, pz = 0; for (const u of [-20, -10, 0, 10, 20]) for (const w of [-8, 8]) { const x = f.x * u - f.z * w, z = f.z * u + f.x * w, d = Math.hypot(x, z), m = floor.march(p.x, p.z, x / d, z / d, d, D.ref); if (m.k === 1 || m.k === 2 && Math.abs(u) < 15) { px -= x / d * (d - m.d) / d; pz -= z / d * (d - m.d) / d; } }
      const n = Math.hypot(px, pz); if (n > .05) { const m = Math.min(60, 20 + cat.speed) * Math.min(1, n) * dt; p.x += px / n * m; p.z += pz / n * m; }
    }
    const air = cat.air; cat.update(dt, inp);
    if (cat.air) { D.ref = cat.air.y0 + (cat.air.f > .5 ? cat.air.dy : 0); safe.copy(p); }
    else { if (air) D.ref = air.y0 + air.dy; const q = floor.at(p.x, p.z, D.ref); if (q.wall || D.ref - q.y > 14) { p.x = safe.x; p.z = safe.z; cat.speed = 0; } else { D.ref = q.y; safe.copy(p); } }
    D.inp = inp;
  };
  return D;
}
