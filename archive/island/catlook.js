// How Sniper looks inside the island: his mesh, matching light, his own moving shadow, and grass that parts around him.
// The island's sun shadows are drawn once and never again, so Sniper gets a small shadow map of his own.
// makeCatLook(THREE, renderer, isle, cat, sun, floor) -> { group, update(cam), shadow() }
function makeCatLook(THREE, r, isle, cat, sun, floor) {
  const M = cat.M, U = { uCatA: { value: new THREE.Vector3() }, uCatB: { value: new THREE.Vector3() }, uEye: { value: new THREE.Vector3() }, uCatMap: { value: null }, uCatMat: { value: new THREE.Matrix4() } };
  const SH = `
    uniform sampler2D uCatMap; uniform mat4 uCatMat; uniform vec3 uCatA, uCatB; varying vec3 vCatW;
    float catLit(vec3 w, float bias){ vec4 q=uCatMat*vec4(w,1.); vec3 p=q.xyz*.5+.5; if(p.x<.01||p.y<.01||p.x>.99||p.y>.99||p.z>1.) return 1.;
      float s=0.; for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) s+=step(p.z-bias, dot(texture2D(uCatMap,p.xy+vec2(float(i),float(j))*.0013),vec4(1.,1./255.,1./65025.,1./16581375.))); return s/9.; }
    float catNear(vec3 w){ vec3 d=uCatB-uCatA; float t=clamp(dot(w-uCatA,d)/dot(d,d),0.,1.); return distance(w,uCatA+d*t); }`;
  const VW = 'vec4 cw = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\ncw = instanceMatrix * cw;\n#endif\nvCatW = (modelMatrix * cw).xyz;';
  // Grass, ferns and flowers lean away from his body, and blades right at the lens lie down.
  const PART = `{ vec3 w=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz, base=(modelMatrix*instanceMatrix[3]).xyz, dv=uCatB-uCatA; float t=clamp(dot(base-uCatA,dv)/dot(dv,dv),0.,1.); vec2 a=base.xz-(uCatA+dv*t).xz; float up=max(w.y-base.y,0.);
      float f=(1.-smoothstep(.08,.34,length(a)))*(1.-smoothstep(.25,.6,abs(uCatA.y-.16-base.y))), g=1.-smoothstep(.25,.7,distance(base.xz,uEye.xz)); vec3 o=vec3(normalize(a+vec2(1e-4)).x*up*.55*f,-up*max(.72*f,.8*g),normalize(a+vec2(1e-4)).y*up*.55*f);
      for(int i=0;i<3;i++){ vec3 c=instanceMatrix[i].xyz; transformed[i]+=dot(c,o)/dot(c,c); } }`;
  const seen = new Set();
  const patch = m => { if (seen.has(m) || !m.isMeshLambertMaterial) return; seen.add(m); const old = m.onBeforeCompile, key = m.customProgramCacheKey(), sway = key.startsWith('litsway') && key !== 'litsway.02';
    m.onBeforeCompile = (s, q) => { old.call(m, s, q); Object.assign(s.uniforms, U);
      s.vertexShader = 'varying vec3 vCatW; uniform vec3 uCatA, uCatB, uEye;\n' + s.vertexShader.replace('#include <project_vertex>', (sway ? PART : '') + VW + '\n#include <project_vertex>');
      s.fragmentShader = SH + s.fragmentShader.replace('vec3 outgoingLight', 'reflectedLight.directDiffuse *= catLit(vCatW, .004); reflectedLight.indirectDiffuse *= 1. - .5 * (1. - smoothstep(.04, .26, catNear(vCatW)));\nvec3 outgoingLight'); };
    m.customProgramCacheKey = () => key + 'cat'; };
  isle.group.traverse(o => o.material && [].concat(o.material).forEach(patch));

  /* ---------- light around him: the island's baked light, averaged on a coarse floor grid ---------- */
  const PX = 64, probe = new Float32Array(PX * PX * 4), S = .25, P0 = -8, soak = (x, z, c) => { const i = Math.round((x - P0) / S), j = Math.round((z - P0 - .8) / S); if (i < 0 || j < 0 || i >= PX || j >= PX) return; const k = (j * PX + i) * 4; for (let q = 0; q < 3; q++) probe[k + q] += c[q]; probe[k + 3]++; };
  { const g = isle.targets[0].mesh.geometry, p = g.attributes.position, n = g.attributes.normal, a = g.attributes.aIrr; for (let i = 0; i < p.count; i++) if (n.getY(i) > .6 && Math.abs(p.getY(i) - isle.height(p.getX(i), p.getZ(i))) < .15) soak(p.getX(i), p.getZ(i), [a.getX(i), a.getY(i), a.getZ(i)].map(v => v * v * isle.RANGE)); }
  const amb = { value: new THREE.Color(.2, .24, .3) }, want = new THREE.Color();
  const sample = (x, z, k) => { let R = 0, G = 0, B = 0, W = 0; const i0 = Math.round((x - P0) / S), j0 = Math.round((z - P0 - .8) / S); for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) { const q = (j * PX + i) * 4; if (i < 0 || j < 0 || i >= PX || j >= PX || !probe[q + 3]) continue; const w = 1 / probe[q + 3]; R += probe[q] * w; G += probe[q + 1] * w; B += probe[q + 2] * w; W++; } if (W) amb.value.lerp(want.setRGB(R / W, G / W, B / W), k); };

  /* ---------- body ---------- */
  const lin = c => new THREE.Color(c).convertSRGBToLinear(), group = new THREE.Group(); group.scale.setScalar(.01);
  const coat = new THREE.TextureLoader().load(window.TEX); coat.flipY = false; coat.encoding = THREE.sRGBEncoding; coat.anisotropy = 8;
  // His matte coat (coat.js): geometry with contact shading, and shade that changes hue.
  const co = SniperCoat(THREE, cat, { world: true, map: coat }), geo = co.geo; co.uniforms.uTint.value = .32;
  const glow = (m, bias) => { m.onBeforeCompile = s => { Object.assign(s.uniforms, U, co.uniforms, { uAmbC: amb, uAmb: isle.uAmb });
      s.vertexShader = 'attribute float aAo; attribute vec3 aRest; varying float vAo; varying vec3 vRest, vCatW;\n' + s.vertexShader.replace('#include <project_vertex>', 'vAo = aAo; vRest = aRest;\n' + VW + '\n#include <project_vertex>');
      s.fragmentShader = SH + co.glsl + '\nuniform vec3 uAmbC, uAmb;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= coatGrain();').replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', 'vec3 outgoingLight = coatWorld(diffuseColor.rgb, reflectedLight.directDiffuse, reflectedLight.indirectDiffuse, inverseTransformDirection(normal, viewMatrix), inverseTransformDirection(normalize(vViewPosition), viewMatrix)) + totalEmissiveRadiance;').replace('vec3 outgoingLight', `reflectedLight.directDiffuse *= catLit(vCatW, ${bias}); { float ny = dot(normal, normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz)); reflectedLight.indirectDiffuse += diffuseColor.rgb * uAmb * uAmbC * mix(vec3(.38, .34, .27), vec3(.82), ny * .5 + .5); }\nvec3 outgoingLight`); }; m.customProgramCacheKey = () => 'sniper' + bias; return m; };
  const fur = glow(new THREE.MeshLambertMaterial({ color: new THREE.Color(.7, .74, 1.3), map: coat, flatShading: true, side: THREE.DoubleSide }), '.02');
  const skin = new THREE.Mesh(geo, fur); skin.frustumCulled = false; skin.receiveShadow = true; group.add(skin);
  /* ---------- his shadow map ---------- */
  const map = new THREE.WebGLRenderTarget(1024, 1024, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); U.uCatMap.value = map.texture;
  const DEPTH = 2.4, sc = new THREE.Scene(), oc = new THREE.OrthographicCamera(-.62, .62, .62, -.62, 0, DEPTH), dm = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'void main(){vec4 e=fract(vec4(1.,255.,65025.,16581375.)*min(gl_FragCoord.z,.99999)); e-=e.yzww*vec4(1./255.,1./255.,1./255.,0.); gl_FragColor=e;}' });
  const sm = new THREE.Mesh(geo, dm); sm.frustumCulled = false; sm.scale.setScalar(.01); sc.add(sm);
  const old = new THREE.Color(), mid = new THREE.Vector3();
  const H = cat.I.Head, chest = cat.I.Spine_6; let first = true;
  return {
    group, skin,
    update(cam) {
      co.update();
      U.uCatA.value.copy(cat.P[0]).multiplyScalar(.01); U.uCatB.value.copy(cat.P[chest]).lerp(cat.P[H], .35).multiplyScalar(.01); U.uEye.value.copy(cam.position);
      sample(cat.pos.x / 100, cat.pos.z / 100, first ? 1 : .08); first = false;
      mid.copy(cat.P[0]).lerp(cat.P[chest], .4).multiplyScalar(.01); oc.position.copy(mid).addScaledVector(sun, DEPTH * .3); oc.up.set(0, 1, 0); oc.lookAt(mid); oc.updateMatrixWorld(); U.uCatMat.value.multiplyMatrices(oc.projectionMatrix, oc.matrixWorldInverse);
      r.getClearColor(old); const al = r.getClearAlpha(); r.setClearColor('#fff', 1); r.setRenderTarget(map); r.clear(); r.render(sc, oc); r.setRenderTarget(null); r.setClearColor(old, al);
    }
  };
}
