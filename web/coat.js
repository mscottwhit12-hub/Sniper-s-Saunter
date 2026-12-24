/* Sniper's matte coat: how his painted mesh answers to light. Works with any three.js scene (r144 or newer).
   const coat = SniperCoat(THREE, cat, { map });   scene.add(coat.mesh);   each frame, after cat.update(): coat.update();
   options: lamp = brightness of the sun (see uLamp), front = 0..1 soft light from the viewer's side, so his face is never lost in shade (0 = the sun alone), world = true: coatWorld below, lit by the scene's own lamps.
   What makes it matte, as in the pictures: no shine, only a faint pale bloom at grazing angles; shade that changes hue (orange to umber, white to lavender)
   instead of just going darker; soft contact darkening between legs, belly, chin and floor; a very fine grain. */
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.SniperCoat = make(); })(this, function () {
const GLSL = `
  uniform vec3 uShadeWarm, uShadeCool, uShadePink, uBloom; uniform float uKey, uFill, uGrain, uFront, uTint; varying float vAo; varying vec3 vRest;
  float cHash(vec3 p){ p=fract(p*.3183099+vec3(.71,.113,.419)); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float cNoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(cHash(i),cHash(i+vec3(1,0,0)),f.x),mix(cHash(i+vec3(0,1,0)),cHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(cHash(i+vec3(0,0,1)),cHash(i+vec3(1,0,1)),f.x),mix(cHash(i+vec3(0,1,1)),cHash(i+vec3(1,1,1)),f.x),f.y),f.z); }
  /* colour of a surface in shade, as a share of its colour in light: greys go lavender, saturated colours go deep and warm */
  vec3 coatShade(vec3 a){ float m=max(a.r,max(a.g,a.b)), s=(m-min(a.r,min(a.g,a.b)))/max(m,.001); vec3 t=mix(uShadeCool,uShadeWarm,smoothstep(.12,.62,s)); return mix(t,uShadePink,smoothstep(.0,.04,a.b-a.g)*smoothstep(.1,.3,s)*(1.-smoothstep(.7,.88,s))); }
  /* ---- inside the mouth. model.oral marks its faces; aRest there is (x + 1000 * part, place on the part 0..1, z) and aAo is the light that reaches the spot through the open lips ----
     parts: 1 lip, 2 gum, 3 palate and floor, 4 throat, 5 tongue, 6 underside of the tongue, 7 tooth */
  float oralPart(){ return floor((vRest.x+500.)*.001); }
  float cFade(float px,float s){ return 1.-smoothstep(.25*s,.7*s,px); }
  /* a: paint, key and amb: light of the sun and of the surroundings, n: normal, v: to the eye */
  vec3 oralLit(vec3 a,vec3 key,vec3 amb,vec3 n,vec3 v){ float c=oralPart(), s=clamp(vRest.y,0.,1.), z=vRest.z, x=vRest.x-1000.*c, px=length(fwidth(vec2(x,z))), e=vAo; vec3 p=vec3(x,s,z); float mot=cNoise(p*vec3(3.1,4.,3.1))-.5, fine=(cNoise(p*vec3(14.,9.,14.))-.5)*cFade(px,.07), wet=.55, sharp=34., thin=.16, h=fine*.5+mot*.6;
    if(c<1.5){ a*=mix(vec3(1.7,1.5,1.55),vec3(2.7,2.9,2.7),smoothstep(0.,.5,s))*(1.+.22*mot); wet=.16; sharp=20.; h*=.4; }
    else if(c<2.5){ float vein=smoothstep(.07,.0,abs(cNoise(vec3(x*2.6,s*2.,z*2.6))-.5))*cFade(px,.10); a*=mix(vec3(1.45,1.0,1.05),vec3(1.75,1.95,1.85),smoothstep(.25,1.,s))*(1.+.20*mot)*(1.-vein*vec3(.05,.22,.16)); wet=.2; sharp=30.; h*=.6; }
    else if(c<3.5){ a*=mix(vec3(2.3,2.0,2.1),vec3(3.6,4.4,4.2),s)*(1.+.25*mot); wet=.5; }
    else if(c<4.5){ a*=mix(vec3(3.4,2.8,2.9),vec3(.9,.45,.5),s)*(1.+.3*mot); wet=.35; thin=.10; }
    else if(c<5.5){ /* papillae: rows of small raised dots, thickest in the middle, combed back toward the throat */
      vec2 g=vec2(x*9.5,z*11.); g.y+=.5*mod(floor(g.x),2.); vec2 f=fract(g)-.5; f.x+=.10; float dotp=smoothstep(.40,.12,length(f*vec2(.85,1.15))), mid=1.-smoothstep(.30,.72,abs(z)), r=cFade(px,.075)*mid*smoothstep(.02,.16,s);
      float groove=exp(-z*z/.0045)*smoothstep(.0,.12,s); a*=mix(vec3(1.10,.92,.98),vec3(.92,.70,.74),smoothstep(.35,1.,s))*(1.+.16*mot); a=mix(a,a*vec3(1.05,1.16,1.12),mid*.6); a*=mix(vec3(1.),mix(vec3(.93,.88,.89),vec3(1.04,1.07,1.06),dotp),r); a*=1.-groove*vec3(.10,.22,.20); h+=(dotp-.4)*r*.5; wet=.42; sharp=24.; thin=.22; }
    else if(c<6.5){ float vein=smoothstep(.10,.0,abs(abs(z)-.24-.06*sin(x*5.)))*cFade(px,.12); a*=vec3(1.15,1.05,1.12)*(1.+.2*mot)*(1.-vein*vec3(.24,.16,.02)); wet=.7; thin=.22; }
    else { a*=mix(vec3(1.12,.98,.80),vec3(1.32,1.32,1.34),smoothstep(.05,.5,s)); a*=1.-.10*(1.-smoothstep(.0,.35,s))*(1.+mot); wet=.75; sharp=70.; thin=.05; h*=.15; }
    /* light: sun with shadow, sky through the lips, red light bounced round the walls, a little glow through thin flesh */
    vec3 all=key+amb, bounce=vec3(1.,.40,.42)*dot(all,vec3(.3333)); vec3 L=key*mix(e,1.,.35)+amb*e*(.86+.42*dot(n,normalize(vec3(v.x,abs(v.y)*.4+.75,v.z))))+bounce*(.045+.20*sqrt(e))*(c>6.5?.8:1.);
    vec3 o=a*L+a*vec3(1.,.28,.26)*dot(all,vec3(.3333))*thin*(.25+.75*e);
    /* wet: a soft window light from above the viewer, broken up by the surface */
    vec3 w=p*vec3(3.6,3.,3.6); vec3 b=normalize(n+vec3(cNoise(w+3.)-.5+h*.3,cNoise(w+17.)-.5,cNoise(w+31.)-.5+h*.3)*(c>6.5?.12:.36)); vec3 H=normalize(v+normalize(v+vec3(0.,.9,0.))); float gl=pow(max(dot(b,H),0.),sharp), fr=.35+.65*pow(1.-clamp(dot(n,v),0.,1.),3.);
    return o+vec3(1.,.96,.97)*dot(all,vec3(.3333))*wet*(gl*.75+.07*fr)*smoothstep(.02,.5,e); }
  /* a: paint, k: key light 0..1 with shadow, n: world normal, v: to the eye */
  vec3 coatStudio(vec3 a,float k,vec3 n,vec3 v){ if(oralPart()>.5) return oralLit(a,vec3(k*uKey*.55),vec3(.62,.60,.64)*uFill,n,v); float ao=vAo, up=n.y*.5+.5; k+=uFront*max(0.,1.-k)*smoothstep(-.1,1.,dot(n,normalize(v+vec3(0.,.8,0.))))*ao; vec3 T=coatShade(a); float amb=mix(.62,1.30,smoothstep(0.,1.,up))*uFill*ao*(.35+.65*ao);
    float q=pow(clamp(k*uKey,0.,1.),.80); vec3 w=mix(vec3(1.),vec3(.74,1.04,1.28),smoothstep(.0,.10,T.r-T.b)*step(T.b,T.r)), qq=pow(vec3(q),w); vec3 c=a*(mix(T*amb,vec3(1.),qq)+max(k*uKey-1.,0.))*mix(1.,ao,.25*q); float g=pow(1.-clamp(dot(n,v),0.,1.),3.); return c+uBloom*(g*.8+.62*max(n.y,0.)*max(n.y,0.))*(.25+k)*ao*smoothstep(.02,.3,a.r); }
  /* for a scene with its own light bake: direct = sun on him with shadow, indirect = sky and bounce on him (both already times the paint a).
     Keeps the scene's own light colours and adds what makes the coat matte: hue change in shade, contact darkening, faint bloom. */
  vec3 coatWorld(vec3 a,vec3 direct,vec3 indirect,vec3 n,vec3 v){ if(oralPart()>.5){ vec3 q=max(a,vec3(.003)); return oralLit(a,direct/q,indirect/q,n,v); } float ao=vAo; vec3 T=coatShade(a); T/=dot(T,vec3(.3,.59,.11)); vec3 L=direct*mix(1.,ao,.25)+indirect*mix(vec3(1.),T,uTint)*mix(1.,ao,.85);
    float g=pow(1.-clamp(dot(n,v),0.,1.),3.); return L+uBloom*(g*.8+.62*max(n.y,0.)*max(n.y,0.))*dot(L,vec3(.3333))*1.2; }
  float coatGrain(){ if(oralPart()>.5) return 1.; float px=length(fwidth(vRest)); float a=cNoise(vRest*9.)-.5, b=cNoise(vRest*23.)-.5; return 1.+uGrain*(a*(1.-smoothstep(.04,.12,px))+b*(1.-smoothstep(.016,.05,px))+.7*(cNoise(vRest*.9)-.5)); }`;
/* soft contact shadow: his own body stands in as spheres along the bones */
function occluders(cat) {
  const M = cat.M, K = 6, V = cat.rest, by = {}; for (let i = 0; i < cat.n; i++) { let b = 0, w = 0; for (let k = 0; k < K; k++) if (M.ww[i * K + k] > w) { w = M.ww[i * K + k]; b = M.wi[i * K + k]; } (by[b] = by[b] || []).push(i); }
  const o = [], add = (n, t, r) => { const b = cat.I[n]; if (b === undefined) return; const p = cat.h0[b].clone().lerp(cat.t0[b], t); o.push([b, p, r]); };
  for (const n of ['Hips', 'Spine_1', 'Spine_2', 'Spine_3', 'Spine_4', 'Spine_5', 'Spine_6']) { const b = cat.I[n], p = cat.h0[b].clone().lerp(cat.t0[b], .5); let lo = 99, hi = -99; for (let i = 0; i < cat.n; i++) if (Math.abs(V[i * 3] - p.x) < 2.6 && Math.abs(V[i * 3 + 2]) < 3 && V[i * 3 + 1] > 9) { lo = Math.min(lo, V[i * 3 + 1]); hi = Math.max(hi, V[i * 3 + 1]); } if (hi > lo) { p.y = (lo + hi) / 2; o.push([b, p, (hi - lo) * .43]); } }
  o.push([cat.I.Head, cat.h0[0].clone().set(-7.6, 31.8, 0), 4.6]); o.push([cat.I.Head, cat.h0[0].clone().set(-3.4, 30, 0), 2.1]); add('Neck_2', .5, 3.4);
  for (const s of ['L', 'R']) { add('Humerus_' + s, .5, 2.4); add('Forearm_' + s, .25, 1.7); add('Forearm_' + s, .75, 1.4); add('Carpus_' + s, .6, 1.4); add('PawF_' + s, .5, 1.4); add('Femur_' + s, .4, 3.4); add('Tibia_' + s, .2, 2.2); add('Tibia_' + s, .75, 1.5); add('Metatarsus_' + s, .5, 1.3); add('PawH_' + s, .5, 1.4); }
  for (const i of ['02', '04', '06', '08', '10', '12']) add('Tail_' + i, .5, 1.5);
  return o;
}
return function SniperCoat(THREE, cat, opt = {}) {
  const M = cat.M, C = M.T.flat(), n = C.length, geo = new THREE.BufferGeometry(), buf = (k, d) => { const a = new THREE.BufferAttribute(new Float32Array(n * k), k); if (d) a.setUsage(THREE.DynamicDrawUsage); return a; };
  const pos = buf(3, 1), nor = buf(3, 1), ao = buf(1, 1), rest = buf(3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) rest.array[i * 3 + k] = cat.rest[C[i] * 3 + k]; ao.array.fill(1);
  geo.setAttribute('position', pos); geo.setAttribute('normal', nor); geo.setAttribute('aAo', ao); geo.setAttribute('aRest', rest); geo.setAttribute('uv', new THREE.Float32BufferAttribute(M.uv.flat(2), 2));
  /* mouth: which corners, and how each one is marked for the shader */
  const OR = M.oral, inMouth = OR && new Uint8Array(n / 3); if (OR) OR.t.forEach((t, j) => { inMouth[t] = 1; for (let c = 0; c < 3; c++) { const i = t * 3 + c; rest.array[i * 3] += 1000 * OR.c[j]; rest.array[i * 3 + 1] = OR.s[j * 3 + c]; } });
  /* how much daylight gets in: every corner looks at the gap between the lips, taken as five small windows, times what gums, teeth and tongue close by leave free */
  const win = OR && OR.open.map(() => ({ x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, a: 0 })), HF = new THREE.Vector3();
  function mouthLight(P, N, O, S) {
    const H = cat.R[cat.I.Head]; OR.open.forEach(([u, l, w, turn], i) => { const q = win[i], s = M.V[u][2] < -.01 ? -1 : 1, t = turn * Math.PI / 180, a = u * 3, b = l * 3; q.x = (S[a] + S[b]) / 2; q.y = (S[a + 1] + S[b + 1]) / 2; q.z = (S[a + 2] + S[b + 2]) / 2; HF.set(Math.cos(t), -.12, s * Math.sin(t)).normalize().applyQuaternion(H); q.fx = HF.x; q.fy = HF.y; q.fz = HF.z; q.a = Math.hypot(S[a] - S[b], S[a + 1] - S[b + 1], S[a + 2] - S[b + 2]) * w; });
    for (let j = 0; j < OR.t.length; j++) for (let c = 0; c < 3; c++) { const i = OR.t[j] * 3 + c, k = i * 3; let e = 0, out = 9; for (const q of win) { const dx = q.x - P[k], dy = q.y - P[k + 1], dz = q.z - P[k + 2], d2 = dx * dx + dy * dy + dz * dz + .05, side = dx * q.fx + dy * q.fy + dz * q.fz, d = Math.sqrt(d2); if (side < out) out = side; if (side <= 0) continue; const f = (dx * N[k] + dy * N[k + 1] + dz * N[k + 2]) / d * .75 + .25; if (f > 0) e += q.a * f * side / d / (Math.PI * d2 + q.a); }
      const o = Math.min(1, Math.max(0, .3 - out * 1.2)); e = Math.min(1, e * 1.9); O[i] = OR.ao[j * 3 + c] * (.03 + .97 * (e + (1 - e) * o)); }
  }
  const U = { uShadeWarm: { value: new THREE.Vector3(.345, .215, .30) }, uShadePink: { value: new THREE.Vector3(.84, .57, .66) }, uShadeCool: { value: new THREE.Vector3(.31, .325, .50) }, uBloom: { value: new THREE.Vector3(.12, .125, .12) }, uKey: { value: 1 }, uFill: { value: 1 }, uFront: { value: opt.front || 0 }, uTint: { value: .5 }, uGrain: { value: .055 } };
  const patch = s => { Object.assign(s.uniforms, U); s.vertexShader = 'attribute float aAo; attribute vec3 aRest; varying float vAo; varying vec3 vRest;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAo=aAo; vRest=aRest;');
    s.fragmentShader = GLSL + '\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=coatGrain();').replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', `
      vec3 cN=inverseTransformDirection(normal,viewMatrix), cV=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
      float cK=clamp(dot(reflectedLight.directDiffuse,vec3(.3333))/max(dot(diffuseColor.rgb,vec3(.3333)),.001)/uLamp,0.,1.15);
      vec3 outgoingLight = ${opt.world ? 'coatWorld(diffuseColor.rgb,reflectedLight.directDiffuse,reflectedLight.indirectDiffuse,cN,cV)' : 'coatStudio(diffuseColor.rgb,cK,cN,cV)'} + totalEmissiveRadiance;`); s.fragmentShader = 'uniform float uLamp;\n' + s.fragmentShader; s.uniforms.uLamp = U.uLamp; };
  U.uLamp = { value: opt.lamp || 1 };   // brightness of the scene's sun: (r+g+b)/3 * intensity, so that a surface square to it counts as fully lit; divide by PI if the renderer uses physicallyCorrectLights
  const mat = new THREE.MeshLambertMaterial({ map: opt.map, flatShading: true, side: THREE.DoubleSide }); mat.onBeforeCompile = patch; mat.customProgramCacheKey = () => 'sniper-coat' + (opt.world ? 'w' : '');
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
  const occ = occluders(cat), q = new Float32Array(occ.length * 4), A = new THREE.Vector3();
  /* ownSkin: a stand-in sphere that pokes through the skin in a strong bend is not something casting shade. Without this the rump turned nearly black under the tail whenever he crouched */
  const trunk = occ.map(o => /^(Hips|Spine_)/.test(cat.names[o[0]])), rump = Uint8Array.from({ length: n }, (_, i) => cat.rest[C[i] * 3] < -40 && cat.rest[C[i] * 3 + 1] > 15);
  function update(S = cat.skin(), floor = true) {
    const P = pos.array, N = nor.array, O = ao.array; for (let i = 0; i < n; i++) { const a = C[i] * 3; P[i * 3] = S[a]; P[i * 3 + 1] = S[a + 1]; P[i * 3 + 2] = S[a + 2]; }
    for (let i = 0; i < occ.length; i++) { const [b, p, r] = occ[i]; A.copy(p).sub(cat.h0[b]).applyQuaternion(cat.R[b]).add(cat.P[b]); q[i * 4] = A.x; q[i * 4 + 1] = A.y; q[i * 4 + 2] = A.z; q[i * 4 + 3] = r * r; }
    const g0 = floor ? cat.ground(cat.pos.x, cat.pos.z) || 0 : -1e6;
    for (let t = 0; t < n; t += 3) { const a = t * 3, x1 = P[a + 3] - P[a], y1 = P[a + 4] - P[a + 1], z1 = P[a + 5] - P[a + 2], x2 = P[a + 6] - P[a], y2 = P[a + 7] - P[a + 1], z2 = P[a + 8] - P[a + 2]; let nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2; const l = 1 / (Math.hypot(nx, ny, nz) || 1); nx *= l; ny *= l; nz *= l;
      for (let c = 0; c < 3; c++) { const i = t + c, j = i * 3, x = P[j], y = P[j + 1], z = P[j + 2]; N[j] = nx; N[j + 1] = ny; N[j + 2] = nz; if (OR && inMouth[t / 3]) continue; let v = 1;
        for (let k = 0; k < q.length; k += 4) { const dx = q[k] - x, dy = q[k + 1] - y, dz = q[k + 2] - z, d2 = dx * dx + dy * dy + dz * dz, r2 = q[k + 3]; if (d2 > r2 * 30) continue; const dn = (dx * nx + dy * ny + dz * nz); if (dn <= 0) continue; let f = dn / Math.sqrt(d2) * r2 / Math.max(d2, r2); if (opt.ownSkin) { if (d2 < r2 * 2.6) f *= Math.max(0, (Math.sqrt(d2 / r2) - 1) / .61); if (rump[i] && trunk[k / 4]) f *= .15; } v *= 1 - Math.min(.85, f); }
        const h = Math.max(0, y - g0), near = Math.max(0, -ny) * .75 + .22; v *= 1 - near * Math.exp(-h / 5.5) * .8; O[i] = v; } }
    if (OR) mouthLight(P, N, O, S);
    pos.needsUpdate = nor.needsUpdate = ao.needsUpdate = true;
  }
  return { mesh, geo, mat, update, uniforms: U, glsl: GLSL, patch };
};
});
