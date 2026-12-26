// Xbox / PS4 controller support (browser Gamepad API, "standard" button layout). Shared by the forest and the ruins.
// game.js calls makePad(game), then pad.frame(dt) every frame (also while paused) and pad.steer(want) inside tick.
// Left stick walks (relative to the camera), right stick looks. The browser only reports a controller after a button is pressed on it.
function makePad(g) {
  const A = 0, B = 1, X = 2, Y = 3, LB = 4, RB = 5, LT = 6, RT = 7, BACK = 8, START = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15, DEAD = .18;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const P = { move: false, using: false, state: 'none', id: '' };
  let was = [], x = 0, y = 0, run = false, sneak = false, navAt = 0, shown = 0, holding = null;

  // A line on screen when a controller turns up (or the page may not read one), and a list of buttons in the Controls tab.
  const tag = document.createElement('p'); tag.id = 'pad'; tag.setAttribute('role', 'status'); tag.hidden = true; tag.style.cssText = 'padding:4px 12px;font-size:15px;pointer-events:none'; document.getElementById('hud').appendChild(tag);
  const help = document.createElement('section');
  help.innerHTML = '<h3>Controller</h3><p class="padstate" style="margin:0 0 10px"></p><dl>' + [['Left stick', 'walk'], ['Right stick', 'look around'], ['RT / R2', 'run'], ['LT / L2', 'sneak'], ['A / ✕', 'jump'], ['X / □', g.use ? 'push a stone or turn the sundial in front of him, else paw swipe; hold to keep pushing' : 'paw swipe'], ['Y / △', 'pounce'], ['B / ○', 'sit, again to stand'], ['LB / L1', 'meow'], ['RB / R1', 'next pose'], ['D-pad ◀ ▶', 'curl up, belly roll'], ['D-pad ▲ ▼', 'zoom'], ['View / Share', 'camera behind him'], ['Menu / Options', 'pause']].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('') + '</dl>';
  document.getElementById('controls').appendChild(help);
  const say = (state, text) => { help.querySelector('.padstate').textContent = text; if (state !== P.state) { P.state = state; tag.textContent = text; tag.hidden = state === 'none'; shown = state === 'ready' ? 6 : 1e9; } };
  say('none', 'No controller found yet. Plug it in, click the game once, then press a button on it.');

  const read = () => {
    let list; try { list = navigator.getGamepads ? [...navigator.getGamepads()] : null; } catch (e) { say('blocked', 'This page is not allowed to read controllers.'); return null; }
    if (!list) { say('blocked', 'This browser cannot read controllers.'); return null; }
    list = list.filter(q => q && q.connected); const pad = list.find(q => q.mapping === 'standard') || list[0];
    if (!pad) { if (P.state === 'ready') say('none', 'Controller disconnected.'); return null; }
    if (P.id !== pad.id || P.state !== 'ready') { P.id = pad.id; const kind = /054c|dualshock|dualsense|playstation|wireless controller/i.test(pad.id) ? 'PlayStation' : /045e|xbox|xinput/i.test(pad.id) ? 'Xbox' : 'Game'; P.state = ''; say('ready', `${kind} controller connected` + (pad.mapping === 'standard' ? '' : ' (unknown button layout)')); }
    return pad;
  };
  const stick = (a, b) => { const m = Math.hypot(a || 0, b || 0); if (m < DEAD) return [0, 0]; const k = Math.min(1, (m - DEAD) / (.95 - DEAD)) / m; return [a * k, b * k]; };
  const letGo = () => { if (holding) { g.release(); holding = null; } };
  const idle = () => { x = y = 0; run = sneak = P.move = false; letGo(); };

  P.frame = dt => {
    if (shown < 1e8 && (shown -= dt) <= 0) tag.hidden = true;
    const pad = read(); if (!pad) { idle(); was = []; return; }
    const down = pad.buttons.map(b => b.pressed || b.value > .5), hit = i => down[i] && !was[i], value = i => pad.buttons[i] ? pad.buttons[i].value : 0;
    const [lx, ly] = stick(pad.axes[0], pad.axes[1]), [rx, ry] = stick(pad.axes[2], pad.axes[3]);
    if (down.some(Boolean) || lx || ly || rx || ry) { P.using = true; g.touched(); }
    if (hit(START)) { g.pause(!g.paused()); idle(); was = down; return; }
    if (g.paused()) { // the menu: D-pad or left stick moves, A picks, B goes back
      idle(); const v = down[UP] || ly < -.6 ? -1 : down[DOWN] || ly > .6 ? 1 : 0, h = down[LEFT] || lx < -.6 ? -1 : down[RIGHT] || lx > .6 ? 1 : 0;
      navAt -= dt; if (!v && !h) navAt = 0; else if (navAt <= 0) { navAt = .25; if (v) g.step(v); else g.side(h); }
      if (hit(A)) { const e = document.activeElement; if (e && e.tagName === 'BUTTON') e.click(); else g.step(1); }
      if (hit(B)) g.back();
      if (ry) document.getElementById('menu').scrollTop += ry * 700 * dt; // right stick scrolls a long page
      was = down; return;
    }
    x = lx; y = ly; P.move = Math.hypot(x, y) > .15; run = value(RT) > .3; sneak = value(LT) > .3;
    if (rx || ry) g.look(rx, ry, dt);
    if (down[UP]) g.zoom(Math.exp(-1.2 * dt)); if (down[DOWN]) g.zoom(Math.exp(1.2 * dt));
    if (hit(BACK)) g.behind();
    if (hit(A)) g.jump();
    if (hit(X)) { holding = g.use && g.use() ? { t: 0 } : null; if (!holding) g.act('swipe'); }
    if (holding) { if (!down[X]) letGo(); else if ((holding.t += dt) > .22) g.hold(dt); }
    if (hit(Y)) g.act('pounce');
    if (hit(B)) g.act('sit');
    if (hit(LB)) g.act('meow');
    if (hit(RB)) g.next();
    if (hit(LEFT)) g.act('sleep');
    if (hit(RIGHT)) g.act('roll');
    was = down;
  };
  // The stick as a direction on the ground: up is away from the camera.
  P.steer = (want, yaw) => {
    const fx = Math.cos(yaw), fz = -Math.sin(yaw); let wx = -y * fx - x * fz, wz = -y * fz + x * fx; const m = Math.hypot(wx, wz); if (m > 1) { wx /= m; wz /= m; }
    want.x = wx; want.z = wz; want.run = run; want.sneak = sneak; want.rail = null; want.hold = false;
  };
  return P;
}
