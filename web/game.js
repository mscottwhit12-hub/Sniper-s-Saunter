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
const keys = {}, stick = { x: 0, y: 0 }, C = { yaw: 0, pitch: .27, dist: 135, now: 135, hand: 0, lift: 0, t: new THREE.Vector3(), snap: true }, on = { keys: true, blue: false, cap: false, blur: false };
const SAVED = { cap: 'island-cap30', blur: 'island-blur' };
for (const k in SAVED) try { on[k] = localStorage.getItem(SAVED[k]) === '1'; } catch (e) {}
const ACTS = [['sit', 'Sit'], ['loaf', 'Lie down'], ['stretch', 'Stretch'], ['groom', 'Groom'], ['swipe', 'Paw swipe'], ['pounce', 'Pounce'], ['roll', 'Belly roll'], ['sleep', 'Curl up'], ['meow', 'Meow']];
$('#acts').innerHTML = ACTS.map(([k, t], i) => `<button type="button" data-a="${k}" aria-pressed="false"><kbd>${i + 1}</kbd>${t}</button>`).join('');
let idle = 0;
const act = k => { if (cat.air) return; idle = 0; cat.play(cat.act && cat.act.k === k ? null : k); }, hop = () => { idle = 0; drive.jump(); };
$('#acts').onclick = e => { const b = e.target.closest('[data-a]'); if (b) { act(b.dataset.a); canvas.focus(); } };
const apply = () => {
  isle.uBlue.value = +on.blue; isle.uAmb.value.setRGB(...(on.blue ? [.88, 1, 1.12] : [1, 1, 1])); isle.uRefl.value.setRGB(...(on.blue ? [.16, .40, .68] : [.33, .42, .62])); scene.fog.color.setRGB(...(on.blue ? [.24, .46, .68] : [.42, .40, .52]));
  $('#keys').hidden = !on.keys; $('#keys').style.display = on.keys ? '' : 'none'; for (const k in on) $(`[data-t=${k}]`).setAttribute('aria-pressed', on[k]); };
// Video settings menu: Tab (or its button) opens and closes it. The island keeps running behind it.
const menu = $('#menu'), menuBtn = $('[data-t=menu]');
const showMenu = open => { menu.hidden = !open; menuBtn.setAttribute('aria-expanded', open); for (const k in keys) delete keys[k]; if (open) menu.querySelector('button').focus(); else canvas.focus(); };
$('#togs').onclick = menu.onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; const t = b.dataset.t;
  if (t === 'menu' || t === 'close') return showMenu(t === 'menu' && menu.hidden);
  if (t === 'back') home(); else { on[t] = !on[t]; apply(); if (SAVED[t]) try { localStorage.setItem(SAVED[t], on[t] ? '1' : '0'); } catch (e) {} }
  if (menu.hidden) canvas.focus(); };
const USED = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Tab' || e.code === 'Escape' && !menu.hidden) { e.preventDefault(); if (!e.repeat) showMenu(menu.hidden); return; }
  if (!menu.hidden) { // the cat holds still; arrows move between the settings
    const d = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0; if (d) { e.preventDefault(); const b = [...menu.querySelectorAll('button')]; b[(b.indexOf(document.activeElement) + d + b.length) % b.length].focus(); } return; }
  const btn = document.activeElement && document.activeElement.tagName === 'BUTTON';
  if (USED.includes(e.code)) { keys[e.code] = true; e.preventDefault(); } else if (e.code === 'Space' && !btn) { e.preventDefault(); if (!e.repeat) hop(); } else if (/^Digit[1-9]$/.test(e.code) && !e.repeat) act(ACTS[e.code[5] - 1][0]); });
addEventListener('keyup', e => { delete keys[e.code]; }); addEventListener('blur', () => { for (const k in keys) delete keys[k]; });
const pts = new Map(); let pinch = 0; const zoom = k => { C.dist = clamp(C.dist * k, 55, 420); };
canvas.addEventListener('pointerdown', e => { canvas.focus(); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; try { canvas.setPointerCapture(e.pointerId); } catch (_) {} });
canvas.addEventListener('pointermove', e => { const o = pts.get(e.pointerId); if (!o) return; pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; return; } C.yaw -= (e.clientX - o[0]) * .006; C.pitch = clamp(C.pitch + (e.clientY - o[1]) * .005, -.12, 1.35); C.hand = 2.5; });
for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, e => { pts.delete(e.pointerId); pinch = 0; });
canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -120, 120) * .0014)); }, { passive: false });
{ const pad = $('#pad'), nub = $('#nub'); const set = (x, y) => { const d = Math.hypot(x, y), k = d > 1 ? 1 / d : 1; stick.x = x * k; stick.y = y * k; nub.style.transform = `translate(${stick.x * 37}px,${stick.y * 37}px)`; }, mv = e => { const b = pad.getBoundingClientRect(); set((e.clientX - b.left - b.width / 2) / 46, (e.clientY - b.top - b.height / 2) / 46); };
  pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); mv(e); }); pad.addEventListener('pointermove', e => { if (pad.hasPointerCapture(e.pointerId)) mv(e); }); for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, () => set(0, 0)); $('#hop').addEventListener('pointerdown', e => { e.preventDefault(); hop(); }); $('#hop').addEventListener('click', e => { if (!e.detail) hop(); }); }

/* ---------- one step ---------- */
const want = { x: 0, z: 0, run: false, sneak: false }; let shown = '';
const tick = dt => {
  const K = c => +!!keys[c]; let a = K('KeyD') + K('ArrowRight') - K('KeyA') - K('ArrowLeft') + stick.x, b = K('KeyW') + K('ArrowUp') - K('KeyS') - K('ArrowDown') - stick.y; const n = Math.hypot(a, b); if (n > 1) { a /= n; b /= n; }
  const c = Math.cos(C.yaw), s = Math.sin(C.yaw); want.x = c * b + s * a; want.z = -s * b + c * a; want.run = !!(keys.ShiftLeft || keys.ShiftRight || Math.hypot(stick.x, stick.y) > .97); want.sneak = !!keys.KeyC;
  drive.step(dt, want);
  const go = Math.hypot(a, b) > .15; idle = go || cat.act || cat.air ? 0 : idle + dt; if (idle > 14 && !drive.inp.peer) act('sit');
  // The camera swings back behind him while he walks, unless the player has just turned it.
  C.hand = Math.max(0, C.hand - dt); if (go && !C.hand && !pts.size && b > -.3) { const e = wrap(cat.head - C.yaw); C.yaw += e * Math.min(1, dt * (.25 + .9 * Math.min(1, cat.speed / 120))); }
  const k = cat.act ? cat.act.k : ''; if (k !== shown) { shown = k; for (const x of $('#acts').children) x.setAttribute('aria-pressed', x.dataset.a === k); }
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
  const dt = clamp((ms - last) / 1000, 0, .05); last = ms; tick(dt); follow(dt); draw(); count++;
  if (ms - since >= 1000) { const f = Math.round(count * 1000 / (ms - since)), ok = ms - since < 2000; if (since && ok) { $('#fps').textContent = `${f} frames per second`; slow = f < (on.cap ? 24 : 40) ? slow + 1 : 0; if (slow > 3 && ratio > .8) { ratio = Math.max(.75, ratio * .75); r.setPixelRatio(ratio); size(); slow = 0; } } count = 0; since = ms; } // drops the resolution a notch when a machine cannot keep up
};
size(); apply(); home(); $('#msg').textContent = matchMedia('(pointer: coarse)').matches ? 'Use the round pad to walk. Push it all the way to run.' : 'Click the island, then walk.'; canvas.addEventListener('focus', () => { $('#msg').hidden = true; }); 
window.GAME = { cat, drive, floor, C, keys, tick, follow, draw, loop, isle, cam, r, look, on, apply, home };
if (!window.HOLD) r.setAnimationLoop(loop);
}
}
