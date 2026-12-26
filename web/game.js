// Sniper in the forest: builds the glade, then point and click, follow camera and loop. There is no keyboard walking here.
{
const $ = s => document.querySelector(s), canvas = $('#c'), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), ease = (rate, dt) => 1 - Math.exp(-dt * rate), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const say = async t => { $('#msg').textContent = t; await new Promise(f => setTimeout(f, 15)); };
const start = async () => {
let r; try { r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch (e) {}
if (!r || !r.capabilities.isWebGL2) { $('#msg').textContent = 'This browser has 3D graphics (WebGL 2) turned off, so the forest cannot be drawn.'; return; }
const full = () => Math.min(devicePixelRatio, innerWidth < 700 ? 1.5 : 2); let sharp = full(), ratio = sharp;   // sharp: this screen's own resolution; ratio: what is drawn
 r.setPixelRatio(ratio); r.outputEncoding = THREE.LinearEncoding;
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;

/* ---------- the glade ---------- */
await say('Raising the stones…');
const K = makeKit(THREE), land = makeLand(THREE, K), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(47, 1, .06, 700), shade = makeShade(THREE, K, land), grade = makeGrade(THREE, r), U = shade.U, stones = makeStones(THREE, K, land);
const add = (g, m, c = true) => { const x = new THREE.Mesh(g, m); x.castShadow = c; x.receiveShadow = true; scene.add(x); return x; };
const ground = add(land.near(), shade.mat('ground', { baked: 1, normal: 'vec3 fn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))); vec3 normal=normalize(mix(normalize(vNormal),fn,.5)); vec3 geometryNormal=normal;' }));
const far = add(land.far(), shade.mat('ground', { flat: 1, double: 1 }), false), rocks = add(K.geo(stones.rocks), shade.mat('rock', { flat: 1, baked: 1 })), stone = add(K.geo(stones.masonry), shade.mat('stone', { flat: 1, baked: 1 })), wood = add(K.geo(stones.wood), shade.mat('wood', { flat: 1, double: 1, baked: 1 }));
await say('Growing the forest…');
const wild = makeWild(THREE, K, land, shade, stones); scene.add(wild.group);
const moss = makeMoss(THREE, K, land, shade, wild); scene.add(moss.group);
await say('Filling the stream…');
const air = makeAir(THREE, K, land, shade, stones, wild); scene.add(air.group);
const solid = [ground, rocks, stone, wood, wild.bark], lightOk = shade.useLight(window.FOREST_LIGHT ? Uint8Array.from(atob(window.FOREST_LIGHT), c => c.charCodeAt(0)) : null, solid); if (!lightOk) console.warn('light.js does not match the scene: plain sky light is used. Run bake/run.js.');
const sun = new THREE.DirectionalLight(shade.SUN.color, shade.SUN.power); sun.target.position.set(0, 0, -1); sun.position.copy(shade.SUN.dir).multiplyScalar(50).add(sun.target.position); sun.castShadow = true; sun.shadow.mapSize.setScalar(innerWidth < 700 || r.capabilities.maxTextureSize < 8192 ? 2048 : 4096); Object.assign(sun.shadow, { normalBias: .025, bias: -.0006, radius: 1.8 }); Object.assign(sun.shadow.camera, { left: -21, right: 21, top: 19, bottom: -19, near: 8, far: 90 }); scene.add(sun, sun.target);

/* ---------- Sniper ---------- */
await say('Waking Sniper…');
const coat = await new Promise(f => new THREE.TextureLoader().load(window.COAT_PNG, f, undefined, () => f(null))); if (coat && innerWidth < 700) { const c = document.createElement('canvas'); c.width = c.height = 2048; c.getContext('2d').drawImage(coat.image, 0, 0, 2048, 2048); coat.image = c; }   // a quarter of the memory on phones
if (coat) { coat.flipY = false; coat.encoding = THREE.sRGBEncoding; coat.anisotropy = 8; }
{ const w = window.MODEL.ww, k = w.length / window.MODEL.V.length; for (let i = 0; i < w.length; i += k) { let s = 0; for (let j = 0; j < k; j++) s += w[i + j]; for (let j = 0; j < k; j++) w[i + j] /= s; } for (const q of (window.MODEL.reach || { w: [] }).w) { const s = q.reduce((a, b) => a + b[1], 0); for (const b of q) b[1] /= s; } }   // rounded weights that miss 1 by .001 pull corners out by centimetres far from the origin
const floor = makeFloor(K, land), drive = makeDrive(THREE, SniperCat, SniperJumpUp, window.MODEL, floor, { up: 110, down: 150 }), cat = drive.cat, look = makeCatLook(THREE, r, shade, cat, coat, () => drive.moves.v); scene.add(look.group);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches; U.uAmp.value = +!still;
const C = { yaw: 0, pitch: .21, dist: 235, now: 235, hand: 0, lift: 0, t: new THREE.Vector3(), snap: true, yawV: 0, lead: new THREE.Vector2(), run: 0, sneak: 0, rest: 0 };

/* ---------- point and click: path.js finds the way, the ring shows where he is going ---------- */
const path = makePath(THREE, floor, drive, window.FOREST_LINKS || [], { ...floor.area, ground: window.FOREST_GROUND });
const ring = (() => { const N = 48, g = new THREE.BufferGeometry(), P = new Float32Array(N * 9), ix = []; for (let i = 0; i < N; i++) { const a = i * 3, b = (i + 1) % N * 3; ix.push(a, a + 1, b, b, a + 1, b + 1, a + 1, a + 2, b + 1, b + 1, a + 2, b + 2); }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); const A = new Float32Array(N * 12); for (let i = 0; i < N * 3; i++) { A.fill(1, i * 4, i * 4 + 3); A[i * 4 + 3] = i % 3 === 1 ? 1 : 0; } g.setAttribute('color', new THREE.BufferAttribute(A, 4)); g.setIndex(ix);
  const mat = (o, depthTest) => new THREE.MeshBasicMaterial({ transparent: true, opacity: o, depthTest, depthWrite: false, side: THREE.DoubleSide, vertexColors: true, fog: false }), solid = new THREE.Mesh(g, mat(1, true)), ghost = new THREE.Mesh(g, mat(.35, false)), group = new THREE.Group(); group.add(solid, ghost); group.visible = false; for (const m of group.children) { m.frustumCulled = false; m.renderOrder = 9; } scene.add(group);
  const at = { x: 0, y: 0, z: 0, on: 0, born: -9, t: 0, run: false };
  // Laid over the ground: every point takes the height under it, where that is near the height he will stand at.
  const lay = R => { const w = at.run ? 3.8 : 2.9; for (let i = 0; i < N; i++) { const c = Math.cos(i / N * 2 * Math.PI), q = Math.sin(i / N * 2 * Math.PI); for (let k = 0; k < 3; k++) { const d = R + (k - 1) * w, x = at.x + c * d, z = at.z + q * d, f = floor.at(x, z, at.y), y = f.wall || Math.abs(f.y - at.y) > 14 ? at.y : f.y; P.set([x * .01, (y + 1.4) * .01, z * .01], (i * 3 + k) * 3); } } g.attributes.position.needsUpdate = true; };
  return { at, meshes: [solid, ghost], show(p, run) { Object.assign(at, { x: p.x, y: p.y, z: p.z, run, born: at.t }); }, tick(dt, on) { at.t += dt; at.on += ((on ? 1 : 0) - at.on) * ease(on ? 14 : 5, dt); group.visible = at.on > .02; if (!group.visible) return; const a = Math.min(1, (at.t - at.born) / .35), pop = 1 - (1 - a) ** 3; lay((still ? 11 : 20 - 9 * pop + .7 * Math.sin(at.t * 4)) * (.6 + .4 * at.on)); for (const m of group.children) { m.material.color.setRGB(...(at.run ? [1, .72, .3] : [1, .97, .86])); m.material.opacity = (m === solid ? .95 : .3) * at.on; } } }; })();
for (const m of ring.meshes) m.material.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', shade.PACK); };
const ACTS = [['sit', 'Sit'], ['loaf', 'Lie down'], ['stretch', 'Stretch'], ['groom', 'Groom'], ['swipe', 'Paw swipe'], ['pounce', 'Pounce'], ['roll', 'Belly roll'], ['sleep', 'Curl up'], ['meow', 'Meow']], TURN = ['sit', 'groom', 'stretch', 'meow', 'roll', 'loaf', 'swipe', 'sleep', 'pounce'];
let idle = 0, turn = 0; const act = k => { if (['pounce', 'swipe'].includes(drive.moves.now)) return; path.stop(); if (cat.air || drive.moves.busy) return; idle = 0; if (cat.act && cat.act.k === k) drive.rise(); else if (k === 'pounce' || k === 'swipe') drive.moves[k](); else cat.play(k); };
const ray = new THREE.Raycaster(), spot = new THREE.Vector2(), P0 = new THREE.Vector3(), P1 = new THREE.Vector3(); let last1 = null;
const onCat = () => { P0.copy(cat.P[0]).multiplyScalar(.01); P1.copy(cat.P[cat.I.Head]).multiplyScalar(.01); return ray.ray.distanceSqToSegment(P0, P1) < .115 ** 2; };
const click = (cx, cy, when) => { const b = canvas.getBoundingClientRect(); idle = 0;
  if (last1 && when - last1.t < 380 && Math.hypot(cx - last1.x, cy - last1.y) < 30) { last1 = null; if (path.goal) { path.run = true; ring.at.run = true; } return; } // second click: run there
  spot.set((cx - b.left) / b.width * 2 - 1, 1 - (cy - b.top) / b.height * 2); ray.setFromCamera(spot, cam);
  if (onCat()) { last1 = null; if (path.goal) path.stop(); else act(TURN[turn++ % TURN.length]); return; }
  last1 = { x: cx, y: cy, t: when }; const p = path.pick(ray.ray); if (!p) return; if (path.go(p.x, p.y, p.z)) ring.show(path.end || p, false); };
const home = () => { path.stop(); drive.place(-10, 400, 1.62, land.H(-.1, 4) * 100 + 4); C.yaw = 1.4; C.pitch = .24; C.hand = 0; C.snap = true; };

/* ---------- settings and pause menu ---------- */
const on = { fine: true, motion: !still, lite: false, cap: false, showfps: false, invert: false, orbit: false }, SPEEDS = [['Slow', .6], ['Normal', 1], ['Fast', 1.6]]; let speed = 1, paused = false;
for (const k in on) try { const v = localStorage.getItem('forest-' + k); if (v !== null) on[k] = v === '1'; } catch (e) {}
try { const v = localStorage.getItem('forest-look'); if (v !== null && SPEEDS[+v]) speed = +v; } catch (e) {}
// Resolution: lines drawn along the shorter side of the window. 0 = Auto, the screen's own, which `pace` may lower.
const SIZES = [0, 480, 720, 1080]; let res = 0;
try { const v = +localStorage.getItem('forest-res'); if (SIZES.includes(v)) res = v; } catch (e) {}
// Extra smooth settles edges over several frames (grade.js) and draws the picture larger where the machine can afford it.
// When frames come too slowly, `ease off` goes down STEPS one at a time. Edges stay settled on every step, and nothing is ever drawn below one dot per screen pixel.
const STEPS = (innerWidth < 700 || ratio >= 1.5 ? [{ k: 1.2 }, { k: 1 }] : [{ k: 1.25 }, { k: 1 }]).concat({ k: 1, grass: .7 }, { k: 1, grass: .5 }, { k: 1, grass: .5, ao: false }, { k: 1, grass: .5, ao: false, low: .8 }, { k: 1, grass: .5, ao: false, low: .6 }), PLAIN = STEPS.findIndex(s => s.k === 1);
const Q = { at: 0, bad: 0, good: 0, rest: 3, from: 0, aim: 0, wait: 10, tried: false };
// Called once a second with the frame rate. Slow for 2 seconds: one step down. Smooth for `wait` seconds: one step back up, and if that turns out too much, the next try waits three times as long.
// If drawing far fewer dots did not help at all, the graphics card is not what holds the frames back (a 30 fps screen, battery saver): then go back to full quality and accept that rate.
// With a resolution picked by hand, only the steps that leave it alone are used: fewer plants and no ambient shading.
const first = () => res ? PLAIN : 0, final = () => res ? STEPS.findIndex(s => s.low) - 1 : STEPS.length - 1;
const pace = f => { if (Q.rest > 0) { Q.rest--; return; } const aim = Q.aim || (on.cap ? 27 : 45), go = n => { Q.at = n; Q.bad = Q.good = 0; Q.rest = 1; apply(); };
  if (f < aim) { Q.good = 0; if (++Q.bad < 2) return; if (!Q.from) Q.from = f; if (Q.tried) { Q.tried = false; Q.wait = Math.min(600, Q.wait * 3); } else if (Q.at === (res ? final() : PLAIN) && f < Q.from * 1.1) { Q.aim = f * .85; Q.from = 0; go(first()); return; } if (Q.at < final()) go(Q.at + 1); }
  else { Q.bad = 0; if (++Q.good < Q.wait) return; Q.tried = false; Q.from = 0; if (Q.at > first()) { Q.tried = true; go(Q.at - 1); } else Q.good = 0; } };
const apply = () => { if (res) Q.at = clamp(Q.at, PLAIN, final()); const q = STEPS[on.lite ? Math.max(Q.at, PLAIN) : Q.at]; wild.density = on.lite ? .4 : q.grass || 1; grade.ao = !on.lite && q.ao !== false; grade.steady = on.fine; ratio = res ? (res + .5) / Math.max(1, Math.min(innerWidth, innerHeight)) : Math.min(sharp, Math.max(1, sharp * (q.low || 1))); if (r.getPixelRatio() !== ratio) r.setPixelRatio(ratio); grade.motion = on.motion && !on.lite; grade.scale = on.fine && !on.lite && !res ? q.k : 1; size(); $('#fps').hidden = !on.showfps; $('#speed').textContent = SPEEDS[speed][0]; $('#res').textContent = res ? res + 'p' : 'Auto'; for (const k in on) $(`[data-t=${k}]`).setAttribute('aria-pressed', on[k]); };
// Pause menu: Tab (or the reminder, for touch screens) opens it. The cat and the forest hold still behind it.
const menu = $('#menu'), hint = $('#hint'), HINT = matchMedia('(pointer: coarse)').matches ? 'Options' : 'Tab for options';
const buttons = () => [...menu.querySelectorAll('button')].filter(b => !b.closest('[hidden]'));
const tab = name => { for (const t of ['general', 'controls']) { $('#' + t).hidden = t !== name; $(`[data-t=${t}]`).setAttribute('aria-selected', t === name); } };
const step = d => { const b = buttons(), i = b.indexOf(document.activeElement); b[i < 0 ? 0 : (i + d + b.length) % b.length].focus(); };
const back = () => { if ($('#settings').hidden) pause(false); else page('main', 'settings'); };
const page = (name, from) => { $('#main').hidden = name !== 'main'; $('#settings').hidden = name !== 'settings'; $('#menuh').textContent = name === 'main' ? 'Paused' : 'Settings'; $('#note').textContent = ''; tab('general'); (from ? $(`[data-t=${from}]`) : buttons()[0]).focus(); };
const pause = open => { paused = open; menu.hidden = !open; $('#hud').style.visibility = open ? 'hidden' : ''; hint.setAttribute('aria-expanded', open); if (open) page('main'); else canvas.focus(); };
const save = (k, v) => { try { localStorage.setItem('forest-' + k, v); } catch (e) {} };
hint.onclick = () => pause(true);
menu.onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; const t = b.dataset.t;
  if (t === 'resume') pause(false);
  else if (t === 'settings') page('settings');
  else if (t === 'general' || t === 'controls') tab(t);
  else if (t === 'main') page('main', 'settings');
  else if (t === 'save' || t === 'load') $('#note').textContent = `${t === 'save' ? 'Saving' : 'Loading'} isn't ready yet.`; // placeholders for now
  else if (t === 'home') { home(); pause(false); }
  else if (t === 'res') { res = SIZES[(SIZES.indexOf(res) + 1) % SIZES.length]; save('res', res); Object.assign(Q, { at: 0, bad: 0, good: 0, rest: 1, from: 0, aim: 0, wait: 10, tried: false }); apply(); }
  else if (t === 'look') { speed = (speed + 1) % SPEEDS.length; save('look', speed); apply(); }
  else { on[t] = !on[t]; if (t === 'fine' || t === 'lite' || t === 'cap') Object.assign(Q, { at: 0, bad: 0, good: 0, rest: 1, from: 0, aim: 0, wait: 10, tried: false }); save(t, on[t] ? '1' : '0'); apply(); } };
addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Tab' || e.code === 'Escape' && paused) { e.preventDefault(); if (e.repeat) return; hint.textContent = HINT; if (e.code === 'Escape') back(); else pause(!paused); return; }
  if (paused) { // arrows move between the buttons
    const d = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0; if (d) { e.preventDefault(); step(d); }
    else if (!$('#settings').hidden && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { e.preventDefault(); const t = e.code === 'ArrowLeft' ? 'general' : 'controls'; tab(t); $(`[data-t=${t}]`).focus(); } return; }
  if (/^Digit[1-9]$/.test(e.code) && !e.repeat) act(ACTS[e.code[5] - 1][0]); });

/* ---------- mouse and touch ---------- */
const pts = new Map(); let pinch = 0, tap = null; const zoom = k => { C.dist = clamp(C.dist * k, 60, 420); };   // a press that stays put is a click; one that moves is a drag
canvas.addEventListener('pointerdown', e => { canvas.focus(); tap = e.button === 0 && !pts.size ? [e.clientX, e.clientY] : null; pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; try { canvas.setPointerCapture(e.pointerId); } catch (_) {} });
canvas.addEventListener('pointermove', e => { const o = pts.get(e.pointerId); if (!o) return; if (tap) { if (Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) < 8) return; tap = null; } pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; return; } const k = SPEEDS[speed][1]; C.yaw -= (e.clientX - o[0]) * .006 * k; C.pitch = clamp(C.pitch + (e.clientY - o[1]) * .005 * k * (on.invert ? -1 : 1), -.12, 1.35); C.hand = 1.6; C.yawV = 0; });
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, e => { pts.delete(e.pointerId); pinch = 0; if (tap && t === 'pointerup' && !paused) click(e.clientX, e.clientY, e.timeStamp); tap = null; });
canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -120, 120) * .0014)); }, { passive: false }); canvas.addEventListener('contextmenu', e => e.preventDefault());

/* ---------- controller (gamepad.js) ---------- */
const pad = makePad({
  paused: () => paused, pause, step, back, side: h => { if ($('#settings').hidden) return; const t = h < 0 ? 'general' : 'controls'; tab(t); $(`[data-t=${t}]`).focus(); },
  touched: () => { idle = 0; }, zoom, act, next: () => act(TURN[turn++ % TURN.length]),
  look: (x, y, dt) => { const k = SPEEDS[speed][1] * dt; C.yaw -= x * 2.6 * k; C.pitch = clamp(C.pitch + y * 1.7 * k * (on.invert ? -1 : 1), -.12, 1.35); C.hand = 1.6; C.yawV = 0; },
  behind: () => { C.yaw = cat.head; C.pitch = .21; C.hand = 0; C.yawV = 0; },
  jump: () => { path.stop(); if (false) return; if (cat.act) drive.rise(); else drive.jump(); },
});

/* ---------- one step ---------- */
const want = { x: 0, z: 0, run: false, sneak: false };
const tick = dt => {
  want.x = want.z = 0; want.run = want.sneak = false; if (pad.move && path.goal) path.stop(); const led = !!path.goal; if (led) path.steer(want, dt); else { want.rail = null; want.hold = false; } const walked = pad.move; if (walked) pad.steer(want, C.yaw);
  if (path.end && path.goal && (path.end.x !== ring.at.x || path.end.z !== ring.at.z)) Object.assign(ring.at, { x: path.end.x, y: path.end.y, z: path.end.z }); ring.tick(dt, !!path.goal);
  drive.step(dt, want);
  const go = (led || walked) && (cat.speed > 8 || drive.moves.busy); idle = led || walked || cat.act || cat.air || drive.moves.busy ? 0 : idle + dt; if (idle > 14 && !drive.inp.peer) act('sit');
  // The camera eases round behind him as he moves. After a drag it holds the player's angle a moment first, or for good with "Keep my camera angle".
  if (!pts.size) C.hand = Math.max(0, C.hand - dt); if (on.orbit || C.hand || pts.size) C.yawV = 0; else {
    const off = wrap(cat.head - C.yaw), to = go && Math.abs(off) < 2.2 ? off * .7 * (.25 + .9 * Math.min(1, cat.speed / 120)) * (walked ? .4 : 1) : 0;
    C.yawV += (to - C.yawV) * ease(5, dt); C.yaw += C.yawV * dt; // the turn speeds up and dies away, never jerks
    if (go) C.pitch += ((.21 - .03 * C.run) - C.pitch) * ease(1.5, dt);
  }
};
const T = new THREE.Vector3(), dir = new THREE.Vector3(), F = new THREE.Vector3(), RESTS = ['sit', 'lay', 'loaf', 'sleep', 'groom', 'roll'];
const follow = dt => {
  const hy = (cat.P[0].y + cat.P[cat.I.Spine_6].y) / 2; T.set(cat.pos.x, hy + 9, cat.pos.z); if (C.snap) { C.t.copy(T); C.now = C.dist; C.yawV = C.run = C.sneak = C.rest = 0; C.lead.set(0, 0); }
  const e = ease(9, dt); C.t.x += (T.x - C.t.x) * e; C.t.z += (T.z - C.t.z) * e; C.t.y += (T.y - C.t.y) * ease(cat.air || drive.moves.clip() ? 4 : 6, dt); // a looser hold in the air lets a jump read
  // How he is moving shapes the shot: a run pulls back and widens, sneaking and resting draw in.
  C.run += ((still ? 0 : clamp((cat.speed - 105) / 145, 0, 1)) - C.run) * ease(2.5, dt);
  C.sneak += (+!!(drive.inp && drive.inp.stalk && cat.speed > 3) - C.sneak) * ease(2, dt);
  C.rest += (+!!(cat.act && RESTS.includes(cat.act.k)) - C.rest) * ease(.8, dt);
  // Look a little ahead of him, so there is more room in the direction he is going (never into rock).
  const reach = still ? 0 : Math.min(30, cat.speed * .12); let lx = Math.cos(cat.head) * reach, lz = -Math.sin(cat.head) * reach; if (floor.solid(C.t.x + lx, C.t.y, C.t.z + lz)) lx = lz = 0;
  C.lead.x += (lx - C.lead.x) * ease(2.5, dt); C.lead.y += (lz - C.lead.y) * ease(2.5, dt); F.set(C.t.x + C.lead.x, C.t.y, C.t.z + C.lead.y);
  const fov = (cam.aspect < 1 ? 56 : 47) + 6 * C.run; if (Math.abs(cam.fov - fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  // Pull in when rock or a crown is in the way; if that is too close, look from higher up instead.
  const far = C.dist * Math.max(1, 1.05 / Math.sqrt(cam.aspect)) * (1 + .08 * C.run - .08 * C.sneak - .1 * C.rest), sy = Math.sin(C.yaw), cy = Math.cos(C.yaw);
  const clear = pitch => { const cp = Math.cos(pitch); dir.set(-cy * cp, Math.sin(pitch), sy * cp); for (let d = 12; d < far; d += 4) for (const [u, v] of [[0, 0], [6, 0], [-6, 0], [0, -6]]) if (floor.solid(F.x + dir.x * d + sy * u, F.y + dir.y * d + v, F.z + dir.z * d + cy * u) || !u && wild.leafy((F.x + dir.x * d) * .01, (F.y + dir.y * d + v) * .01, (F.z + dir.z * d) * .01)) return Math.max(30, d - 6); return far; };
  let up = 0, best = -1; for (let u = 0; C.pitch + u < 1.4; u += .2) { const d = clear(C.pitch + u); if (d > best + 8) { best = d; up = u; } if (d >= Math.min(95, far)) break; }
  C.lift = C.snap ? up : C.lift + (up - C.lift) * (1 - Math.exp(-dt * (up > C.lift ? 6 : 2))); const d = clear(C.pitch + C.lift);
  C.now += (d - C.now) * (d < C.now ? 1 - Math.exp(-dt * 18) : 1 - Math.exp(-dt * 3)); C.snap = false;
  cam.position.copy(F).addScaledVector(dir, C.now).multiplyScalar(.01); T.copy(F).multiplyScalar(.01); T.y += .12 * clamp(C.now / 150, .2, 2); cam.lookAt(T); // he sits low in the frame, so the view ahead stays open
  cam.updateMatrixWorld();
};
let clock = 0;
const draw = (dt = 0) => { const t = still ? 5 : clock; U.uT.value = t % 3600; look.update(cam); wild.update(cam, r.shadowMap.needsUpdate); air.update(t, cam); grade.render(scene, cam, dt); };
const size = () => { r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); U.uPx.value = innerHeight * ratio * grade.scale / (2 * Math.tan(cam.fov * Math.PI / 360)); }; addEventListener('resize', () => { sharp = full(); apply(); });   // the window may have moved to a screen with other dots

let last = 0, due = 0, count = 0, since = 0;
const loop = ms => {
  if (on.cap) { if (ms < due - 4) return; due = ms - due > 33 ? ms + 1000 / 30 : due + 1000 / 30; }
  const dt = clamp((ms - last) / 1000, 0, .05); last = ms; pad.frame(dt); if (!paused) { clock += dt; tick(dt); } follow(paused ? 0 : dt); draw(paused ? 0 : dt); count++;
  if (ms - since >= 1000) { const f = Math.round(count * 1000 / (ms - since)), ok = ms - since < 2000; if (since && ok) { $('#fps').textContent = `${f} frames per second` + `, ${canvas.width} × ${canvas.height}` + (grade.scale > 1 ? `, drawn at ${grade.scale}×` : ''); if (!paused) pace(f); } count = 0; since = ms; }
};
await say('Letting the light in…');
size(); apply(); home(); path.warm(); drive.moves.warm(); // set up the jumps while the page loads, not on the first press
tick(.016); follow(.016); r.shadowMap.needsUpdate = true; draw();
$('#msg').hidden = true; hint.textContent = HINT; canvas.focus();
window.GAME = { pad, THREE, K, land, stones, moss, cat, drive, floor, C, tick, follow, draw, loop, cam, r, look, wild, air, grade, scene, shade, sun, Q, solid, far, lightOk, on, path, ring, click, apply, size, home, pause, setClock: t => { clock = t; } };
if (!window.HOLD) r.setAnimationLoop(loop);
};
start().catch(e => { console.error(e); $('#msg').hidden = false; $('#msg').textContent = 'The forest could not be built: ' + e.message; });
}
