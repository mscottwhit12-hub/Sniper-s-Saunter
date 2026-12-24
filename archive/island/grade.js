// Finishing grade: draws the scene to a linear HDR buffer, adds a soft glow, then curve, split tone and vignette.
// makeGrade(THREE, renderer) -> { render(scene, camera, mb) }
// mb is null, or { mid, moved, floor } for Sniper: his centre, how far he moved since the last frame, and the
// height of his feet (metres). Motion blur smears each pixel along the path it took since the last frame.
function makeGrade(THREE, r) {
  const opt = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  const main = new THREE.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: true, stencilBuffer: true, samples: 4 }), a = new THREE.WebGLRenderTarget(4, 4, opt), b = new THREE.WebGLRenderTarget(4, 4, opt);
  // stencilBuffer is on only because three then allocates 24-bit depth; 16-bit shows stair-steps at this scale.
  main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedInt248Type); main.depthTexture.format = THREE.DepthStencilFormat;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const pass = (frag, u) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, d: { value: new THREE.Vector2() }, ...u }, vertexShader: 'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 v; uniform sampler2D t; uniform vec2 d;' + frag });
  const bright = pass('void main(){vec3 c=vec3(0.); for(int i=0;i<4;i++) c+=min(texture2D(t,v+d*vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.)).rgb,vec3(4.)); c*=.25; float l=dot(c,vec3(.3,.6,.1)); gl_FragColor=vec4(c*smoothstep(.8,1.7,l),1.);}');
  const blur = pass('void main(){vec3 c=texture2D(t,v).rgb*.227; c+=(texture2D(t,v+d*1.385).rgb+texture2D(t,v-d*1.385).rgb)*.316; c+=(texture2D(t,v+d*3.231).rgb+texture2D(t,v-d*3.231).rgb)*.0703; gl_FragColor=vec4(c,1.);}');
  const final = pass(`uniform sampler2D g, z; uniform float amt, low; uniform mat4 inv, prev; uniform vec3 mid, moved;
    vec3 image(){ vec3 c=texture2D(t,v).rgb; if(amt==0.) return c;
      vec4 w=inv*vec4(vec3(v,texture2D(z,v).x)*2.-1.,1.); w/=w.w;
      if(w.y>low && distance(w.xyz,mid)<.38) w.xyz-=moved;               // Sniper moves with the camera
      vec4 q=prev*w; if(q.w<=0.) return c;
      vec2 s=(v-(q.xy/q.w*.5+.5))*amt; float l=length(s); if(l>.045) s*=.045/l;
      for(int i=1;i<12;i++) c+=texture2D(t,v+s*(float(i)/11.-.5)).rgb; return c/12.; }
    void main(){ vec3 c=image()+texture2D(g,v).rgb*.34;
      c=c*(1.+c*.10)/(1.+c*.42);                                   // roll off the brightest light
      c=pow(max(c,0.),vec3(1./2.2)); float l=dot(c,vec3(.3,.59,.11));
      c=mix(c,c*c*(3.-2.*c),.42);                                   // contrast curve
      c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.08);                  // saturation
      c+=mix(vec3(-.012,.0,.030),vec3(.022,.008,-.022),smoothstep(.12,.75,l)); // cool shade, warm light
      vec2 q=v-.5; c*=1.-.42*smoothstep(.18,.62,dot(q,q)*1.15);
      gl_FragColor=vec4(c,1.); }`, { g: { value: null }, z: { value: main.depthTexture }, amt: { value: 0 }, low: { value: 0 }, inv: { value: new THREE.Matrix4() }, prev: { value: new THREE.Matrix4() }, mid: { value: new THREE.Vector3() }, moved: { value: new THREE.Vector3() } });
  const run = (m, src, dst, x, y) => { quad.material = m; m.uniforms.t.value = src; m.uniforms.d.value.set(x, y); r.setRenderTarget(dst); r.render(scene, cam); };
  const S = new THREE.Vector2(), now = new THREE.Matrix4(), last = new THREE.Matrix4(); let seen = false;
  return { render(sc, c, mb) {
    r.getDrawingBufferSize(S); const w = Math.max(4, S.x >> 2), h = Math.max(4, S.y >> 2); if (main.width !== S.x || main.height !== S.y) { main.setSize(S.x, S.y); a.setSize(w, h); b.setSize(w, h); }
    r.setRenderTarget(main); r.render(sc, c);
    run(bright, main.texture, a, 1 / S.x, 1 / S.y);
    for (const k of [1, 2.2]) { run(blur, a.texture, b, k / w, 0); run(blur, b.texture, a, 0, k / h); }
    const u = final.uniforms; c.updateMatrixWorld(); now.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    u.amt.value = mb && seen ? .8 : 0; if (mb) { u.inv.value.copy(now).invert(); u.prev.value.copy(last); u.mid.value.copy(mb.mid); u.moved.value.copy(mb.moved); u.low.value = mb.floor; }
    last.copy(now); seen = true;
    final.uniforms.g.value = a.texture; run(final, main.texture, null, 0, 0);
  } };
}
