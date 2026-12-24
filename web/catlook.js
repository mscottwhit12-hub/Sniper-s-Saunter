// How Sniper looks in the forest: his matte coat (coat.js) in the forest's light, and a small shadow map of his own (the sun's big one is drawn once).
// To swap the cat, replace model.js, cat.js, coat.js and coat.png together.
// His colours are matched to the reference pictures ON SCREEN. coatStudio gives the picture's colour for this much sun and shade; ungrade then
// undoes the forest's finishing curve (grade.js, `final`), so that colour is what arrives. If that curve changes, change ungrade too.
// makeCatLook(THREE, renderer, shade, cat, coat, points) -> { group, update(cam) }
function makeCatLook(THREE, r, shade, cat, coat, points) {
  const U = shade.U, group = new THREE.Group(); group.scale.setScalar(.01);
  const co = SniperCoat(THREE, cat, { map: coat, front: .1, ownSkin: true }), geo = co.geo, { uTint, ...cu } = co.uniforms; cu.uHue = uTint;   // the forest already has a uTint
  cu.uBloom.value.set(.07, .098, .05); cu.uKey.value = 1.06; cu.uShadeWarm.value.set(.345, .205, .17);   // the forest's glow and sky already pale him, so his own coat adds less
  const look = `
    vec3 ungrade(vec3 c){ vec3 y=pow(clamp(c,0.,1.),vec3(1./2.2)), w=vec3(.3,.59,.11); float l=dot(y,w), S=.44; y-=mix(vec3(-.008,0.,.022),vec3(.018,.007,-.018),smoothstep(.12,.75,l))*1.3; l=dot(y,w); y=clamp(mix(vec3(l),y,1./.98),0.,.985); vec3 x=y;
      for(int i=0;i<4;i++) x-=(x+S*(x*x*(3.-2.*x)-x)-y)/(1.+S*(6.*x*(1.-x)-1.)); vec3 p=pow(clamp(x,0.,1.),vec3(2.2)), b=1.-.42*p; return (sqrt(b*b+.4*p)-b)/.2/1.16; }`;
  const light = `{ vec3 a=diffuseColor.rgb, N=inverseTransformDirection(normal,viewMatrix), V=normalize(cameraPosition-vW), w=vec3(.3,.59,.11); float up=N.y*.5+.5, k=dot(reflectedLight.directDiffuse,w)/max(dot(a*uSunC,w),1e-4);
      vec3 irr=mix(vDn,vUp,up), sky=mix(vec3(.13,.17,.08),vec3(.26,.36,.30),up); float open=clamp(pow(dot(irr,w)/dot(sky,w),.85),.45,1.35);   // how open the spot is: less under an arch
      vec3 tint=irr/dot(irr,w)/(sky/dot(sky,w)), sun=uSunC/dot(uSunC,w), c=coatStudio(a,k,N,V); float s=smoothstep(0.,.5,k);
      c*=mix(open*mix(vec3(1.),tint,.15),mix(vec3(1.),sun,.07),s);   // a little of the forest's own light colours, so he belongs in it
      reflectedLight.directDiffuse=ungrade(c); reflectedLight.indirectDiffuse=vec3(0.); }`;
  const skin = new THREE.Mesh(geo, shade.mat('cat', { flat: 1, double: 1, bias: '.018', params: { map: coat, vertexColors: false }, uniforms: cu, head: 'attribute float aAo; attribute vec3 aRest; varying float vAo; varying vec3 vRest;', vert: 'vAo=aAo; vRest=aRest;', fhead: co.glsl.replace(/uTint/g, 'uHue') + look, paint: 'diffuseColor.rgb*=coatGrain();', light })); skin.frustumCulled = false; skin.receiveShadow = true; group.add(skin);
  const map = new THREE.WebGLRenderTarget(1024, 1024, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); U.uCatMap.value = map.texture;
  const DEPTH = 2.6, sc = new THREE.Scene(), oc = new THREE.OrthographicCamera(-.62, .62, .62, -.62, 0, DEPTH), dm = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'void main(){vec4 e=fract(vec4(1.,255.,65025.,16581375.)*min(gl_FragCoord.z,.99999)); e-=e.yzww*vec4(1./255.,1./255.,1./255.,0.); gl_FragColor=e;}' });
  const sm = new THREE.Mesh(geo, dm); sm.frustumCulled = false; sm.scale.setScalar(.01); sc.add(sm); const old = new THREE.Color(), mid = new THREE.Vector3(), H = cat.I.Head, chest = cat.I.Spine_6;
  return { group, skin, co, update(cam) {
    co.update(points()); // the skin as moves.js left it
    U.uCatA.value.copy(cat.P[0]).multiplyScalar(.01); U.uCatB.value.copy(cat.P[chest]).lerp(cat.P[H], .35).multiplyScalar(.01); U.uEye.value.copy(cam.position);
    mid.copy(cat.P[0]).lerp(cat.P[chest], .4).multiplyScalar(.01); oc.position.copy(mid).addScaledVector(U.uSun.value, DEPTH * .3); oc.up.set(0, 1, 0); oc.lookAt(mid); oc.updateMatrixWorld(); U.uCatMat.value.multiplyMatrices(oc.projectionMatrix, oc.matrixWorldInverse);
    r.getClearColor(old); const al = r.getClearAlpha(), au = r.shadowMap.autoUpdate; r.setClearColor('#fff', 1); r.setRenderTarget(map); r.clear(); r.render(sc, oc); r.setRenderTarget(null); r.setClearColor(old, al);
  } };
}
