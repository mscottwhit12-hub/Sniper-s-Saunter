// Sniper on the island: scene, input, follow camera and loop.
{
const $ = s => document.querySelector(s), canvas = $('#c');
let r;
try { r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch (e) { $('#msg').textContent = 'This browser has 3D graphics (WebGL) turned off, so the island cannot be drawn.'; }
if (r) {
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = THREE.MathUtils.clamp;
let ratio = Math.min(devicePixelRatio, 2);
r.setPixelRatio(ratio); r.outputEncoding = THREE.sRGBEncoding; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true;

/* ---------- island ---------- */
const isle = makeIsland2(THREE, window.ISLAND_BAKE ? Uint8Array.from(atob(window.ISLAND_BAKE), c => c.charCodeAt(0)) : null), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(46, 1, .05, 200), grade = makeGrade(THREE, r);
scene.add(isle.group); scene.fog = new THREE.Fog('#000', 2, 78);
const sun = new THREE.DirectionalLight(SUN2.color, SUN2.power); sun.target.position.set(0, 0, -1.6); sun.position.copy(SUN2.dir).multiplyScalar(21).add(sun.target.position); sun.castShadow = true; sun.shadow.mapSize.setScalar(innerWidth < 600 ? 2048 : 4096);
Object.assign(sun.shadow, { normalBias: .05, bias: -.0005, radius: 2.5 }); Object.assign(sun.shadow.camera, { left: -9.8, right: 9.8, top: 9.5, bottom: -9.5, near: 1, far: 44 }); scene.add(sun, sun.target);
const [ground, bigBark, bigCores, bark, cores] = isle.occluders;
const floor = makeFloor(THREE, [ground, bigBark, bark], [bigCores, cores], (x, z, y) => y < -36 || y < -8 && Math.hypot((x - 245) / 162, (z + 255) / 125) < 1.2);

/* ---------- Sniper ---------- */
const drive = makeDrive(THREE, SniperCat, window.MODEL, floor), cat = drive.cat, look = makeCatLook(THREE, r, isle, cat, SUN2.dir, floor); scene.add(look.group);
const home = () => { drive.place(-85, 210, 1.15, 20); C.yaw = cat.head; C.pitch = .27; C.snap = true; };

/* ---------- input ---------- */
const keys = {}, stick = { x: 0, y: 0 }, C = { yaw: 0, pitch: .27, dist: 135, now: 135, hand: 0, lift: 0, t: new THREE.Vector3(), snap: true }, on = { blue: false, cap: false, blur: false, showfps: false, invert: false };
const SPEEDS = [['Slow', .6], ['Normal', 1], ['Fast', 1.6]]; let speed = 1, paused = false;
const SAVED = { cap: 'island-cap30', blur: 'island-blur', blue: 'island-blue', showfps: 'island-showfps', invert: 'island-invert' };
for (const k in SAVED) try { on[k] = localStorage.getItem(SAVED[k]) === '1'; } catch (e) {}
try { const v = localStorage.getItem('island-look'); if (v !== null && SPEEDS[+v]) speed = +v; } catch (e) {}
const ACTS = [['sit', 'Sit'], ['loaf', 'Lie down'], ['stretch', 'Stretch'], ['groom', 'Groom'], ['swipe', 'Paw swipe'], ['pounce', 'Pounce'], ['roll', 'Belly roll'], ['sleep', 'Curl up'], ['meow', 'Meow']];
let idle = 0;
const act = k => { if (cat.air) return; idle = 0; cat.play(cat.act && cat.act.k === k ? null : k); }, hop = () => { idle = 0; drive.jump(); };
const apply = () => {
  isle.uBlue.value = +on.blue; isle.uAmb.value.setRGB(...(on.blue ? [.88, 1, 1.12] : [1, 1, 1])); isle.uRefl.value.setRGB(...(on.blue ? [.16, .40, .68] : [.33, .42, .62])); scene.fog.color.setRGB(...(on.blue ? [.24, .46, .68] : [.42, .40, .52]));
  $('#fps').hidden = !on.showfps; $('#speed').textContent = SPEEDS[speed][0]; for (const k in on) $(`[data-t=${k}]`).setAttribute('aria-pressed', on[k]); };
// Pause menu: Tab (or the reminder, for touch screens) opens it. The cat and the island hold still behind it.
const menu = $('#menu'), hint = $('#hint'), HINT = matchMedia('(pointer: coarse)').matches ? 'Options' : 'Tab for options';
const buttons = () => [...menu.querySelectorAll('button')].filter(b => !b.closest('[hidden]'));
const tab = name => { for (const t of ['general', 'controls']) { $('#' + t).hidden = t !== name; $(`[data-t=${t}]`).setAttribute('aria-selected', t === name); } };
const step = d => { const b = buttons(), i = b.indexOf(document.activeElement); b[i < 0 ? 0 : (i + d + b.length) % b.length].focus(); };
const back = () => { if ($('#settings').hidden) pause(false); else page('main', 'settings'); };
const page = (name, from) => { $('#main').hidden = name !== 'main'; $('#settings').hidden = name !== 'settings'; $('#menuh').textContent = name === 'main' ? 'Paused' : 'Settings'; $('#note').textContent = ''; tab('general'); (from ? $(`[data-t=${from}]`) : buttons()[0]).focus(); };
const pause = open => { paused = open; menu.hidden = !open; $('#hud').style.visibility = open ? 'hidden' : ''; hint.setAttribute('aria-expanded', open); for (const k in keys) delete keys[k]; stick.x = stick.y = 0; $('#nub').style.transform = ''; if (open) page('main'); else canvas.focus(); };
const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
hint.onclick = () => pause(true);
menu.onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; const t = b.dataset.t;
  if (t === 'resume') pause(false);
  else if (t === 'settings') page('settings');
  else if (t === 'general' || t === 'controls') tab(t);
  else if (t === 'main') page('main', 'settings');
  else if (t === 'save' || t === 'load') $('#note').textContent = `${t === 'save' ? 'Saving' : 'Loading'} isn't ready yet.`; // placeholders for now
  else if (t === 'home') { home(); pause(false); }
  else if (t === 'look') { speed = (speed + 1) % SPEEDS.length; save('island-look', speed); apply(); }
  else { on[t] = !on[t]; save(SAVED[t], on[t] ? '1' : '0'); apply(); } };
const USED = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Tab' || e.code === 'Escape' && paused) { e.preventDefault(); if (e.repeat) return; hint.textContent = HINT; if (e.code === 'Escape') back(); else pause(!paused); return; }
  if (paused) { // arrows move between the buttons
    const d = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0; if (d) { e.preventDefault(); step(d); }
    else if (!$('#settings').hidden && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { e.preventDefault(); const t = e.code === 'ArrowLeft' ? 'general' : 'controls'; tab(t); $(`[data-t=${t}]`).focus(); } return; }
  const btn = document.activeElement && document.activeElement.tagName === 'BUTTON';
  if (USED.includes(e.code)) { keys[e.code] = true; e.preventDefault(); } else if (e.code === 'Space' && !btn) { e.preventDefault(); if (!e.repeat) hop(); } else if (/^Digit[1-9]$/.test(e.code) && !e.repeat) act(ACTS[e.code[5] - 1][0]); });
addEventListener('keyup', e => { delete keys[e.code]; }); addEventListener('blur', () => { for (const k in keys) delete keys[k]; });
const pts = new Map(); let pinch = 0; const zoom = k => { C.dist = clamp(C.dist * k, 55, 420); };
canvas.addEventListener('pointerdown', e => { canvas.focus(); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; try { canvas.setPointerCapture(e.pointerId); } catch (_) {} });
canvas.addEventListener('pointermove', e => { const o = pts.get(e.pointerId); if (!o) return; pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; return; } const k = SPEEDS[speed][1]; C.yaw -= (e.clientX - o[0]) * .006 * k; C.pitch = clamp(C.pitch + (e.clientY - o[1]) * .005 * k * (on.invert ? -1 : 1), -.12, 1.35); C.hand = 2.5; });
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, e => { pts.delete(e.pointerId); pinch = 0; });
canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -120, 120) * .0014)); }, { passive: false });
{ const pad = $('#pad'), nub = $('#nub'); const set = (x, y) => { const d = Math.hypot(x, y), k = d > 1 ? 1 / d : 1; stick.x = x * k; stick.y = y * k; nub.style.transform = `translate(${stick.x * 37}px,${stick.y * 37}px)`; }, mv = e => { const b = pad.getBoundingClientRect(); set((e.clientX - b.left - b.width / 2) / 46, (e.clientY - b.top - b.height / 2) / 46); };
  pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); mv(e); }); pad.addEventListener('pointermove', e => { if (pad.hasPointerCapture(e.pointerId)) mv(e); }); for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, () => set(0, 0)); $('#hop').addEventListener('pointerdown', e => { e.preventDefault(); hop(); }); $('#hop').addEventListener('click', e => { if (!e.detail) hop(); }); }

/* ---------- controller ---------- */
// Standard mapping. Buttons: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 Back, 9 Start, 10 L3, 12-15 D-pad up, down, left, right.
const joy = { x: 0, y: 0, run: false, sneak: false }, PADACT = { 1: 'pounce', 2: 'swipe', 3: 'sit', 4: 'roll', 5: 'stretch', 8: 'sleep', 10: 'loaf', 14: 'groom', 15: 'meow' }; let held = [];
const gamepad = dt => {
  let p; try { p = [...navigator.getGamepads()].find(q => q && q.connected && q.mapping === 'standard') || [...navigator.getGamepads()].find(q => q && q.connected); } catch (e) {} // an embedding page may forbid it
  if (!p) { joy.x = joy.y = 0; joy.run = joy.sneak = false; held = []; return; }
  const down = p.buttons.map(b => b.pressed || b.value > .5), was = held, hit = i => down[i] && !was[i]; held = down;
  const axis = i => { const x = p.axes[i] || 0, y = p.axes[i + 1] || 0, d = Math.hypot(x, y), k = d < .18 ? 0 : Math.min(1, (d - .18) / .8) / d; return [x * k, y * k]; };
  const [x, y] = axis(0), [lx, ly] = axis(2);
  if (down.some((v, i) => v && !was[i])) hint.textContent = 'Start for options';
  if (paused) { joy.x = joy.y = 0; joy.run = joy.sneak = false;
    const up = y < -.6, dn = y > .6, tilt = dn ? 1 : up ? -1 : 0;
    if (hit(12)) step(-1); else if (hit(13)) step(1); else if (tilt && tilt !== joy.tilt) step(tilt); joy.tilt = tilt;
    if (!$('#settings').hidden) { const t = hit(4) || hit(14) ? 'general' : hit(5) || hit(15) ? 'controls' : null; if (t) { tab(t); $(`[data-t=${t}]`).focus(); } }
    menu.scrollTop += ly * 600 * dt; // right stick scrolls the long Controls list
    if (hit(9)) pause(false); else if (hit(1)) back(); else if (hit(0)) { const b = document.activeElement; if (buttons().includes(b)) b.click(); else step(1); }
    return; }
  if (hit(9)) return pause(true);
  joy.x = x; joy.y = y; joy.run = !!down[7]; joy.sneak = !!down[6]; joy.tilt = 0;
  if (lx || ly) { const k = SPEEDS[speed][1] * dt; C.yaw -= lx * 2.6 * k; C.pitch = clamp(C.pitch + ly * 1.7 * k * (on.invert ? -1 : 1), -.12, 1.35); C.hand = 2.5; }
  if (down[12] || down[13]) zoom(Math.exp((down[13] ? 1.2 : -1.2) * dt));
  if (hit(0)) hop(); for (const i in PADACT) if (hit(+i)) act(PADACT[i]);
};

/* ---------- one step ---------- */
const want = { x: 0, z: 0, run: false, sneak: false };
const tick = dt => {
  const K = c => +!!keys[c]; let a = K('KeyD') + K('ArrowRight') - K('KeyA') - K('ArrowLeft') + stick.x + joy.x, b = K('KeyW') + K('ArrowUp') - K('KeyS') - K('ArrowDown') - stick.y - joy.y; const n = Math.hypot(a, b); if (n > 1) { a /= n; b /= n; }
  const c = Math.cos(C.yaw), s = Math.sin(C.yaw); want.x = c * b + s * a; want.z = -s * b + c * a; want.run = !!(keys.ShiftLeft || keys.ShiftRight || joy.run || Math.hypot(stick.x, stick.y) > .97 || Math.hypot(joy.x, joy.y) > .97); want.sneak = !!keys.KeyC || joy.sneak;
  drive.step(dt, want);
  const go = Math.hypot(a, b) > .15; idle = go || cat.act || cat.air ? 0 : idle + dt; if (idle > 14 && !drive.inp.peer) act('sit');
  // The camera swings back behind him while he walks, unless the player has just turned it.
  C.hand = Math.max(0, C.hand - dt); if (go && !C.hand && !pts.size && b > -.3) { const e = wrap(cat.head - C.yaw); C.yaw += e * Math.min(1, dt * (.25 + .9 * Math.min(1, cat.speed / 120))); }
};
const T = new THREE.Vector3(), dir = new THREE.Vector3();
const follow = dt => {
  const hy = (cat.P[0].y + cat.P[cat.I.Spine_6].y) / 2; T.set(cat.pos.x, hy + 5, cat.pos.z); if (C.snap) { C.t.copy(T); C.now = C.dist; } const e = 1 - Math.exp(-dt * 9); C.t.x += (T.x - C.t.x) * e; C.t.z += (T.z - C.t.z) * e; C.t.y += (T.y - C.t.y) * (1 - Math.exp(-dt * 6));
  // Pull in when rock is in the way; if that is too close, look from higher up instead.
  const far = C.dist * Math.max(1, 1.05 / Math.sqrt(cam.aspect)), sy = Math.sin(C.yaw), cy = Math.cos(C.yaw);
  const clear = pitch => { const cp = Math.cos(pitch); dir.set(-cy * cp, Math.sin(pitch), sy * cp); for (let d = 12; d < far; d += 4) for (const [u, v] of [[0, 0], [6, 0], [-6, 0], [0, -6]]) if (floor.solid(C.t.x + dir.x * d + sy * u, C.t.y + dir.y * d + v, C.t.z + dir.z * d + cy * u)) return Math.max(30, d - 6); return far; };
  let up = 0, best = -1; for (let u = 0; C.pitch + u < 1.4; u += .2) { const d = clear(C.pitch + u); if (d > best + 8) { best = d; up = u; } if (d >= Math.min(95, far)) break; }
  C.lift = C.snap ? up : C.lift + (up - C.lift) * (1 - Math.exp(-dt * (up > C.lift ? 6 : 2))); const d = clear(C.pitch + C.lift);
  C.now += (d - C.now) * (d < C.now ? 1 - Math.exp(-dt * 18) : 1 - Math.exp(-dt * 3)); C.snap = false;
  cam.position.copy(C.t).addScaledVector(dir, C.now).multiplyScalar(.01); cam.lookAt(T.copy(C.t).multiplyScalar(.01)); cam.updateMatrixWorld();
};
const still = matchMedia('(prefers-reduced-motion: reduce)').matches; isle.uAmp.value = +!still;
const was = new THREE.Vector3(), is = new THREE.Vector3(), mid = new THREE.Vector3(), moved = new THREE.Vector3(); let fresh = true;
const draw = () => { isle.uT.value = still ? 0 : cat.time; look.update(cam);
  // Motion blur needs to know how far Sniper moved, or he would smear while the camera follows him.
  is.copy(cat.pos).multiplyScalar(.01); mid.set(is.x, (cat.P[0].y + cat.P[cat.I.Spine_6].y) * .005, is.z); moved.subVectors(is, was); if (fresh || moved.length() > .5) moved.set(0, 0, 0); was.copy(is); fresh = false;
  grade.render(scene, cam, on.blur ? { mid, moved, floor: is.y + .008 } : null); };
const size = () => { r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }; addEventListener('resize', size);

let last = 0, due = 0, count = 0, since = 0, slow = 0;
const loop = ms => {
  if (on.cap) { if (ms < due - 4) return; due = ms - due > 33 ? ms + 1000 / 30 : due + 1000 / 30; }
  const dt = clamp((ms - last) / 1000, 0, .05); last = ms; gamepad(dt); if (!paused) tick(dt); follow(paused ? 0 : dt); draw(); count++;
  if (ms - since >= 1000) { const f = Math.round(count * 1000 / (ms - since)), ok = ms - since < 2000; if (since && ok) { $('#fps').textContent = `${f} frames per second`; slow = f < (on.cap ? 24 : 40) ? slow + 1 : 0; if (slow > 3 && ratio > .8) { ratio = Math.max(.75, ratio * .75); r.setPixelRatio(ratio); size(); slow = 0; } } count = 0; since = ms; } // drops the resolution a notch when a machine cannot keep up
};
size(); apply(); home(); $('#msg').hidden = true; hint.textContent = HINT; canvas.focus();
window.GAME = { cat, drive, floor, C, keys, tick, follow, draw, loop, isle, cam, r, look, on, apply, home, pause };
if (!window.HOLD) r.setAnimationLoop(loop);
}
}
