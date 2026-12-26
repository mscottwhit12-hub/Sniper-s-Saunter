// One lighting recipe for the whole forest: morning sun through leaves, traced sky and bounce light (light.js, made by bake/), forest haze, Sniper's own shadow, surface variation.
// Stones, rocks, wood and ground carry their traced light per vertex. Whatever moves or grows reads it from a coarse grid that follows the ground.
// makeShade(THREE, K, land) -> { U (shared uniforms), mat(kind, options), SUN, SKY (glsl), useLight(bytes, meshes), skyLight, VOL, RANGE }
function makeShade(THREE, K, land) {
  const SUN = { dir: new THREE.Vector3(.50, .80, -.40).normalize(), color: new THREE.Color(1, .87, .62), power: 2.3 }, v = x => ({ value: x }), RANGE = 1.6;   // traced light is stored as sqrt(light / RANGE) in bytes
  // The grid: 1 m apart, six levels above the ground at .42 * 2^level - .3 metres.
  const VOL = { x: -20, z: -24, nx: 41, nz: 45, nl: 6, up: l => .42 * 2 ** l - .3 };
  const data = (d, w, h, f, t, lin) => { const x = new THREE.DataTexture(d, w, h, f, t); x.minFilter = x.magFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; x.needsUpdate = true; return x; };
  const hTex = data(land.G, land.NX, land.NZ, THREE.RedFormat, THREE.FloatType); hTex.internalFormat = 'R32F';
  const U = { uT: v(0), uAmp: v(1), uCatMap: v(null), uCatMat: v(new THREE.Matrix4()), uCatA: v(new THREE.Vector3(0, -50, 0)), uCatB: v(new THREE.Vector3(1, -50, 0)), uEye: v(new THREE.Vector3()), uSun: v(SUN.dir), uSunC: v(SUN.color.clone().multiplyScalar(SUN.power)), uH: v(hTex), uMask: v(null), uTint: v(null), uVolA: v(null), uVolB: v(null) };
  const SKY = `uniform vec3 uSun;
    vec3 skyCol(vec3 d){ float h=clamp(d.y,0.,1.), s=max(dot(d,uSun),0.); vec3 c=mix(vec3(.74,.86,.80),vec3(.30,.58,.86),smoothstep(.05,.75,h)); return c+vec3(1.,.84,.52)*(.42*pow(s,5.)+.7*pow(s,60.)); }`;
  const N3 = `float hh(vec3 p){ p=fract(p*.3183099+vec3(.71,.113,.419)); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
  // Colours reach the finishing step squeezed into 0..1, so the averaging along edges is even between bright and dark. grade.js undoes it.
  const PACK = 'gl_FragColor.rgb=sqrt(max(gl_FragColor.rgb,0.)/(1.+max(gl_FragColor.rgb,0.)));';
  const CAT = `uniform sampler2D uCatMap; uniform mat4 uCatMat; uniform vec3 uCatA, uCatB, uEye, uSunC; uniform float uT; varying vec3 vW;
    float catLit(vec3 w,float bias){ vec4 q=uCatMat*vec4(w,1.); vec3 p=q.xyz*.5+.5; if(p.x<.01||p.y<.01||p.x>.99||p.y>.99||p.z>1.) return 1.; float s=0.; for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) s+=step(p.z-bias,dot(texture2D(uCatMap,p.xy+vec2(float(i),float(j))*.0016),vec4(1.,1./255.,1./65025.,1./16581375.))); return s/9.; }
    float catNear(vec3 w){ vec3 d=uCatB-uCatA; float t=clamp(dot(w-uCatA,d)/dot(d,d),0.,1.); return distance(w,uCatA+d*t); }
    // Damp morning air: green-gold with distance, brighter toward the sun.
    vec3 haze(vec3 c,vec3 w){ vec3 d=w-cameraPosition; float L=length(d); vec3 n=d/L; float f=1.-exp(-pow(max(L-2.,0.)*.026,1.25)), s=max(dot(n,uSun),0.), g=smoothstep(4.5,0.,w.y); vec3 air=mix(vec3(.33,.44,.31),vec3(.47,.60,.50),smoothstep(-.05,.5,n.y))+vec3(1.,.80,.40)*(.30*pow(s,3.)+.22*pow(s,12.)); return mix(c,air,clamp(f*(.80+.2*g),0.,.94)); }`;
  const HEIGHT = `uniform highp sampler2D uH; uniform sampler2D uMask, uTint;
    float hAt(vec2 p){ vec2 g=(p-vec2(${land.X0.toFixed(1)},${land.Z0.toFixed(1)}))/${land.C.toFixed(2)}; ivec2 i=clamp(ivec2(floor(g)),ivec2(0),ivec2(${land.NX - 2},${land.NZ - 2})); vec2 f=g-vec2(i); float b=texelFetch(uH,i+ivec2(1,0),0).r, c=texelFetch(uH,i+ivec2(0,1),0).r; if(f.x+f.y<1.){ float a=texelFetch(uH,i,0).r; return a+(b-a)*f.x+(c-a)*f.y; } float d=texelFetch(uH,i+ivec2(1,1),0).r; return d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y); }
    vec2 mUv(vec2 p){ return (p-vec2(${land.mask.x.toFixed(1)},${land.mask.z.toFixed(1)}))/vec2(${(land.mask.s * land.mask.n).toFixed(1)},${(land.mask.sz * land.mask.n).toFixed(1)}); }`;
  // Traced light around a point: from above and from below. Past the grid it fades to open sky.
  const VOLUME = `uniform highp sampler3D uVolA, uVolB; varying vec3 vUp, vDn;
    void gather(vec3 w,float gy){ float l=clamp(log2(max(w.y-gy+.3,.05)/.42),0.,5.); vec2 g=(w.xz-vec2(${VOL.x}.,${VOL.z}.)); vec3 q=vec3((g+.5)/vec2(${VOL.nx}.,${VOL.nz}.),(l+.5)/${VOL.nl}.); vec3 a=texture(uVolA,q).rgb, b=texture(uVolB,q).rgb; vec2 e=min(g,vec2(${VOL.nx - 1}.,${VOL.nz - 1}.)-g); float k=smoothstep(0.,5.,min(e.x,e.y)); vUp=mix(vec3(.26,.36,.30),a*a*${RANGE},k); vDn=mix(vec3(.13,.17,.08),b*b*${RANGE},k); }`;
  // Plants lean away from his body; blades right at the lens lie down.
  const PART = `vec3 part(vec3 w,vec3 base){ vec3 dv=uCatB-uCatA; float t=clamp(dot(base-uCatA,dv)/dot(dv,dv),0.,1.); vec2 a=base.xz-(uCatA+dv*t).xz; float up=max(w.y-base.y,0.), f=(1.-smoothstep(.07,.30,length(a)))*(1.-smoothstep(.25,.6,abs(uCatA.y-.16-base.y))), g=1.-smoothstep(.22,.75,distance(base.xz,uEye.xz)); vec2 n=normalize(a+vec2(1e-4)); return vec3(n.x*up*.6*f,-up*max(.7*f,.86*g),n.y*up*.6*f); }`;
  const PAINT = { // how each surface varies
    stone: `{ float a=n3(vW*1.7), b=n3(vW*7.), c=mix(n3(vW*31.),.5,smoothstep(5.,16.,distance(vW,cameraPosition))); diffuseColor.rgb*=.76+.30*a+.20*b+.13*c; vec3 g=normalize(cross(dFdx(vW),dFdy(vW))); float m=smoothstep(.52,.78,n3(vW*2.3+9.)+.18*g.y-.12)*smoothstep(-.35,.7,g.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.155,.205,.045)*(.75+.6*b),m*.62); diffuseColor.rgb*=mix(vec3(1.05,1.,.93),vec3(.93,.97,1.),a); }`,
    rock: `{ float a=n3(vW*.6), b=n3(vW*vec3(3.,1.6,3.)), far=smoothstep(9.,28.,distance(vW,cameraPosition)), c=mix(n3(vW*17.),.5,far); diffuseColor.rgb*=.80+.24*a+.12*b+.07*c;
      vec3 w=vW+.11*vec3(n3(vW*6.),n3(vW*6.+5.),n3(vW*6.+9.)); float cr=1.-smoothstep(.006,.022,abs(n3(w*vec3(2.1,2.9,2.1)+3.)-.5)); cr*=smoothstep(.42,.66,n3(vW*1.3+21.))*(1.-smoothstep(6.,18.,distance(vW,cameraPosition))); diffuseColor.rgb*=1.-.42*cr;
      diffuseColor.rgb*=1.-.22*smoothstep(.72,.86,n3(vW*24.+2.))*(1.-far); diffuseColor.rgb*=.93+.14*smoothstep(.35,.65,n3(vec3(vW.x*.7,vW.y*5.5+n3(vW*1.5)*2.,vW.z*.7)));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.45,.32),.38*smoothstep(.68,.80,n3(vW*4.3+31.)*.7+n3(vW*13.)*.3)); }`,
    ground: `{ float fd=exp(-distance(vW,cameraPosition)*.03), a=n3(vW*2.1), b=n3(vW*9.), c=n3(vec3(vW.x*38.,vW.y*6.,vW.z*38.)); vec2 q=(vW.xz-vec2(${land.X0}.,${land.Z0}.))/${land.C}, i=floor(q), f=q-i; float k=hh(vec3(i,step(1.,f.x+f.y))+.37); diffuseColor.rgb*=(1.+fd*(.16*(a-.5)+.16*(b-.5)+.16*(c-.5)))*mix(1.,.86+.28*k,exp(-distance(vW,cameraPosition)*.05)); }`,
    bark: `{ vec3 g=normalize(cross(dFdx(vW),dFdy(vW))); float a=n3(g*2.3+4.), b=n3(vW*vec3(26.,4.,26.)); diffuseColor.rgb*=(.46+1.02*a)*(1.+.16*dot(g,vec3(.55,.35,.45)))*mix(1.,.90+.2*b,exp(-distance(vW,cameraPosition)*.25)); }`,   // each facet its own brown, faint grain up close
    leaf: `{ diffuseColor.rgb*=.92+.16*n3(vW*1.4); }`, wood: `{ diffuseColor.rgb*=.78+.42*n3(vW*vec3(9.,2.,9.)); }`, plain: '' };
  // Leaf cut-outs: three r147 writes alpha 1 for every material with normal blending, which switches alphaToCoverage off without a word and leaves cut edges as hard steps.
  // Custom blending keeps the alpha. Colour is still written as is; the alpha left behind adds up to 1, because 0 means Sniper to the motion blur.
  const SOFTCUT = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
  const kinds = {};
  // o: flat, baked (light per vertex in aIrr), mass (a crown: soft facets, no shadow from its own nearest leaves), leaf (how much sun glows through), vert (glsl that moves `transformed` in world space), head (extra vertex glsl), normal (glsl), bias, paint, params
  const mat = (kind, o = {}) => {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: !!o.flat, side: o.double ? THREE.DoubleSide : THREE.FrontSide, ...(o.card ? SOFTCUT : {}), ...o.params });
    m.onBeforeCompile = s => { Object.assign(s.uniforms, U, o.uniforms);
      s.vertexShader = 'varying vec3 vW; uniform vec3 uCatA, uCatB, uEye, uSun; uniform float uT, uAmp;\n' + (o.baked ? 'attribute vec3 aIrr; varying vec3 vIrr;\n' : HEIGHT + VOLUME) + PART + (o.head || '') + '\n' + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + (o.vnormal || '')).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.vert || '')).replace('#include <project_vertex>', 'vec4 cw=vec4(transformed,1.);\n#ifdef USE_INSTANCING\ncw=instanceMatrix*cw;\n#endif\nvW=(modelMatrix*cw).xyz;\n' + (o.baked ? `vIrr=aIrr*aIrr*${RANGE};` : o.mass ? 'vec3 mn=normal;\n#ifdef USE_INSTANCING\nmn=mat3(instanceMatrix)*mn;\n#endif\ngather(vW+normalize(mn)*.45,hAt(vW.xz));' : 'gather(vW,hAt(vW.xz));') + '\n#include <project_vertex>');
      if (o.mass) s.vertexShader = s.vertexShader.replace('#include <shadowmap_vertex>', '#ifdef USE_SHADOWMAP\nworldPosition.xyz+=uSun*.5;\n#endif\n#include <shadowmap_vertex>');
      let f = SKY + CAT + N3 + (o.baked ? 'varying vec3 vIrr;' : 'varying vec3 vUp, vDn;') + (o.fhead || '') + '\n' + s.fragmentShader; f = f.replace('#include <color_fragment>', '#include <color_fragment>\n' + (o.paint === undefined ? PAINT[kind] : o.paint)); if (o.card) f = f.replace('#include <alphatest_fragment>', 'diffuseColor.a=clamp((diffuseColor.a-.45)/max(fwidth(diffuseColor.a),.001)+.5,0.,1.); if(diffuseColor.a<.05) discard;');   // keeps leaf cover when seen small
      const nm = o.card ? 'vec3 normal=normalize(vNormal); vec3 geometryNormal=normal;' : o.mass ? 'vec3 fn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))); vec3 normal=normalize(mix(normalize(vNormal),fn,.40)); vec3 geometryNormal=normal;' : o.normal; if (nm) f = f.replace('#include <normal_fragment_begin>', nm);
      f = f.replace('vec3 outgoingLight', `
        { vec3 N=inverseTransformDirection(normal,viewMatrix); float lit=catLit(vW,${o.bias || '.004'}); reflectedLight.directDiffuse*=lit; ${kind === 'cat' ? '' : 'float near=1.-.5*(1.-smoothstep(.04,.26,catNear(vW)));'}
          vec3 amb=${o.baked ? 'vIrr' : 'mix(vDn,vUp,N.y*.5+.5)'}; reflectedLight.indirectDiffuse+=diffuseColor.rgb*amb${kind === 'cat' ? '' : '*near'};
          ${o.leaf ? `float bk=pow(clamp(dot(normalize(vW-cameraPosition),uSun)*.6+.4,0.,1.),2.5); reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.95,1.,.34)*directLight.color*RECIPROCAL_PI*lit*(.05+.60*bk)*${o.leaf};` : ''} }
        ${o.light || ''}
        vec3 outgoingLight`).replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb=haze(gl_FragColor.rgb,vW);\n#include <tonemapping_fragment>').replace('#include <dithering_fragment>', PACK + (kind === 'cat' ? ' gl_FragColor.a=0.;' : ''));
      s.fragmentShader = f; };
    const id = kind + JSON.stringify([o.card, o.baked, o.mass, o.flat, o.leaf, o.vert, o.normal, o.bias, o.paint, o.light, o.vnormal, o.head, o.fhead]); kinds[id] = kinds[id] || Object.keys(kinds).length + 1; m.customProgramCacheKey = () => 'v' + kinds[id]; return m; };
  const useMask = () => { const m = land.mask; U.uMask.value = data(m.d, m.n, m.n, THREE.RGBAFormat, THREE.UnsignedByteType, true); };
  const useTint = d => { U.uTint.value = data(d, land.NX, land.NZ, THREE.RGBAFormat, THREE.UnsignedByteType, true); };
  /* ---------- traced light ---------- */
  const S0 = new THREE.Color(.22, .30, .17), S1 = new THREE.Color(.74, 1.02, 1.12), S2 = new THREE.Color(.62, .80, .58), SW = new THREE.Color(1.3, 1.12, .66), sunFlat = SUN.dir.clone().setY(0).normalize();
  const skyLight = (d, o = new THREE.Color()) => { const l = Math.hypot(d.x, d.z) || 1, side = Math.max(0, (d.x * sunFlat.x + d.z * sunFlat.z) / l) ** 2; o.copy(S2).lerp(SW, side); return d.y > 0 ? o.lerp(S1, K.ss(0, .6, d.y)) : o.lerp(S0, K.ss(0, .4, -d.y)); };
  const useLight = (bytes, meshes) => {
    const nv = VOL.nx * VOL.nz * VOL.nl, need = meshes.reduce((s, m) => s + m.geometry.attributes.position.count * 3, 0) + nv * 6, ok = !!bytes && bytes.length === need, c = new THREE.Color(), n = new THREE.Vector3(); let at = 0;
    const put = (a, i, c) => { a[i] = Math.sqrt(c.r / RANGE) * 255; a[i + 1] = Math.sqrt(c.g / RANGE) * 255; a[i + 2] = Math.sqrt(c.b / RANGE) * 255; };
    for (const m of meshes) { const N = m.geometry.attributes.normal, a = new Uint8Array(N.count * 3); if (ok) { a.set(bytes.subarray(at, at + a.length)); at += a.length; } else for (let i = 0; i < N.count; i++) put(a, i * 3, skyLight(n.fromBufferAttribute(N, i).multiplyScalar(.6), c)); m.geometry.setAttribute('aIrr', new THREE.BufferAttribute(a, 3, true)); }
    for (const [k, y] of [['uVolA', .6], ['uVolB', -.6]]) { const a = new Uint8Array(nv * 4).fill(255); skyLight(n.set(0, y, 0), c); for (let i = 0; i < nv; i++) if (ok) { a[i * 4] = bytes[at++]; a[i * 4 + 1] = bytes[at++]; a[i * 4 + 2] = bytes[at++]; } else put(a, i * 4, c); const t = new THREE.Data3DTexture(a, VOL.nx, VOL.nz, VOL.nl); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; U[k].value = t; }
    return ok; };
  // Shadow of a crown: round holes that line up along the sun, so pools of light fall through.
  const dapple = map => { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, ...(map ? { map, alphaTest: .45 } : {}) }); d.onBeforeCompile = s => { Object.assign(s.uniforms, { uSun: U.uSun });
    s.vertexShader = 'attribute vec3 color; varying vec4 vq; uniform vec3 uSun;\n' + s.vertexShader.replace('#include <project_vertex>', 'vec4 cw=vec4(transformed,1.);\n#ifdef USE_INSTANCING\ncw=instanceMatrix*cw;\n#endif\nvq=vec4(cw.xyz-uSun*dot(cw.xyz,uSun),color.g-color.r);\n#include <project_vertex>');
    s.fragmentShader = 'varying vec4 vq; ' + N3 + '\n' + s.fragmentShader.replace('void main() {', 'void main() { if(vq.w>0.&&n3(vq.xyz*2.3)*.62+n3(vq.xyz*5.1+7.)*.38>.535) discard;'); }; return d; };
  return { U, mat, PACK, SUN, SKY, N3, useMask, useTint, useLight, skyLight, dapple, VOL, RANGE };
}
