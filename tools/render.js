// Headless preview renderer (Chromium + raw WebGL). Input dir written by tools/preview.py:
//   scene.json  {nv, ni, frames, views:[{eye,target,fov,x,y,w,h,label}], width, height, ground}
//   mesh.bin    uint32 indices, then float32 rgb colours
//   frames.bin  per frame: float32 pos(nv*3) + normal(nv*3)
//   bg_XXXX.png optional per-frame backdrop image (reference video), drawn under view with `bg:true`
// Output: dir/out_XXXX.png.   Usage: node tools/render.js <dir>
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
(async () => {
  const dir = process.argv[2];
  const scene = JSON.parse(fs.readFileSync(path.join(dir, 'scene.json')));
  const mesh = fs.readFileSync(path.join(dir, 'mesh.bin'));
  const frames = fs.readFileSync(path.join(dir, 'frames.bin'));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: scene.width, height: scene.height } });
  page.on('console', m => console.log('page:', m.text()));
  await page.setContent(`<html><body style="margin:0;background:#000"><canvas id=c width=${scene.width} height=${scene.height}></canvas></body></html>`);
  await page.evaluate(({ scene, meshB64 }) => {
    const b = Uint8Array.from(atob(meshB64), c => c.charCodeAt(0)).buffer;
    const idx = new Uint32Array(b, 0, scene.ni), col = new Float32Array(b, scene.ni * 4, scene.nv * 3);
    const gl = document.getElementById('c').getContext('webgl2', { preserveDrawingBuffer: true, antialias: true });
    const vs = `#version 300 es
    in vec3 p; in vec3 n; in vec3 c; uniform mat4 vp; uniform float shadow; uniform vec3 ldir;
    out vec3 vn; out vec3 vc; out vec3 wp;
    void main(){ vec3 q=p; if(shadow>0.5){ q = p - ldir*(p.y/ldir.y); q.y=0.0008; }
      vn=n; vc=c; wp=q; gl_Position=vp*vec4(q,1.0); }`;
    const fsrc = `#version 300 es
    precision highp float; in vec3 vn; in vec3 vc; in vec3 wp; uniform float shadow; uniform vec3 ldir; uniform vec3 eye;
    out vec4 o; void main(){
      if(shadow>0.5){ o=vec4(0.0,0.0,0.0,0.35); return; }
      vec3 N=normalize(vn); vec3 L=-normalize(ldir); float d=max(dot(N,L),0.0); float wrap=max((dot(N,L)+0.35)/1.35,0.0);
      vec3 V=normalize(eye-wp); float rim=pow(1.0-max(dot(N,V),0.0),3.0);
      vec3 amb=mix(vec3(0.42,0.38,0.33),vec3(0.55,0.62,0.75),N.y*0.5+0.5);
      vec3 c=vc*(amb*0.75+vec3(1.0,0.95,0.85)*wrap*0.85)+rim*0.12*vec3(1.0,0.97,0.9);
      o=vec4(pow(c,vec3(1.0/1.0)),1.0); }`;
    function sh(t, s) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.log(gl.getShaderInfoLog(o)); return o; }
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fsrc)); gl.linkProgram(pr);
    const gsrc = `#version 300 es
    in vec3 p; uniform mat4 vp; out vec3 wp; void main(){ wp=p; gl_Position=vp*vec4(p,1.0);} `;
    const gfs = `#version 300 es
    precision highp float; in vec3 wp; out vec4 o; void main(){ float g=mod(floor(wp.x*10.0)+floor(wp.z*10.0),2.0);
      float f=0.5+0.5*smoothstep(4.0,0.5,length(wp.xz)); o=vec4(mix(vec3(0.47,0.55,0.36),vec3(0.42,0.50,0.32),g)*f,1.0);} `;
    const gp = gl.createProgram(); gl.attachShader(gp, sh(gl.VERTEX_SHADER, gsrc)); gl.attachShader(gp, sh(gl.FRAGMENT_SHADER, gfs)); gl.linkProgram(gp);
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const pbuf = gl.createBuffer(), nbuf = gl.createBuffer(), cbuf = gl.createBuffer(), ibuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cbuf); gl.bufferData(gl.ARRAY_BUFFER, col, gl.STATIC_DRAW);
    gl.vertexAttribPointer(gl.getAttribLocation(pr, 'c'), 3, gl.FLOAT, false, 0, 0); gl.enableVertexAttribArray(gl.getAttribLocation(pr, 'c'));
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    const gvao = gl.createVertexArray(); gl.bindVertexArray(gvao);
    const gb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, gb);
    const G = 30; gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-G,0,-G, G,0,-G, G,0,G, -G,0,-G, G,0,G, -G,0,G]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(gl.getAttribLocation(gp, 'p'), 3, gl.FLOAT, false, 0, 0); gl.enableVertexAttribArray(gl.getAttribLocation(gp, 'p'));
    function persp(fov, a, n, f) { const t = 1 / Math.tan(fov * Math.PI / 360); return [t / a,0,0,0, 0,t,0,0, 0,0,(f+n)/(n-f),-1, 0,0,2*f*n/(n-f),0]; }
    function look(e, t) { // right-handed view of a left-handed (Unity) world: flip x so image matches Unity
      let z = [e[0]-t[0], e[1]-t[1], e[2]-t[2]]; let l = Math.hypot(...z); z = z.map(v => v / l);
      let x = [z[2], 0, -z[0]]; l = Math.hypot(...x); x = x.map(v => v / l); // up x z
      const y = [z[1]*x[2]-z[2]*x[1], z[2]*x[0]-z[0]*x[2], z[0]*x[1]-z[1]*x[0]];
      x = x.map(v => -v);
      return [x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0, -(x[0]*e[0]+x[1]*e[1]+x[2]*e[2]), -(y[0]*e[0]+y[1]*e[1]+y[2]*e[2]), -(z[0]*e[0]+z[1]*e[1]+z[2]*e[2]),1]; }
    function mul(a, b) { const o = new Array(16).fill(0); for (let i=0;i<4;i++) for (let j=0;j<4;j++) for (let k=0;k<4;k++) o[j*4+i]+=a[k*4+i]*b[j*4+k]; return o; }
    window.draw = (fb64, cams) => { if (cams) scene.views = cams;
      const fbuf = Uint8Array.from(atob(fb64), c => c.charCodeAt(0)).buffer;
      const P = new Float32Array(fbuf, 0, scene.nv * 3), N = new Float32Array(fbuf, scene.nv * 12, scene.nv * 3);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, pbuf); gl.bufferData(gl.ARRAY_BUFFER, P, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(gl.getAttribLocation(pr, 'p'), 3, gl.FLOAT, false, 0, 0); gl.enableVertexAttribArray(gl.getAttribLocation(pr, 'p'));
      gl.bindBuffer(gl.ARRAY_BUFFER, nbuf); gl.bufferData(gl.ARRAY_BUFFER, N, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(gl.getAttribLocation(pr, 'n'), 3, gl.FLOAT, false, 0, 0); gl.enableVertexAttribArray(gl.getAttribLocation(pr, 'n'));
      gl.clearColor(0.72, 0.80, 0.88, 1); gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CW);
      const ldir = [0.35, -0.85, 0.4];
      for (const v of scene.views) {
        const y0 = scene.height - v.y - v.h;
        gl.viewport(v.x, y0, v.w, v.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(v.x, y0, v.w, v.h);
        gl.clearColor(0.72, 0.80, 0.88, v.bg ? 0 : 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const vp = mul(persp(v.fov, v.w / v.h, 0.02, 60), look(v.eye, v.target));
        if (!v.bg) { gl.useProgram(gp); gl.bindVertexArray(gvao); gl.uniformMatrix4fv(gl.getUniformLocation(gp, 'vp'), false, vp); gl.disable(gl.CULL_FACE); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.enable(gl.CULL_FACE); }
        gl.useProgram(pr); gl.bindVertexArray(vao);
        gl.uniformMatrix4fv(gl.getUniformLocation(pr, 'vp'), false, vp); gl.uniform3fv(gl.getUniformLocation(pr, 'ldir'), ldir); gl.uniform3fv(gl.getUniformLocation(pr, 'eye'), v.eye);
        if (!v.bg) { gl.uniform1f(gl.getUniformLocation(pr, 'shadow'), 1); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE);
          gl.drawElements(gl.TRIANGLES, scene.ni, gl.UNSIGNED_INT, 0); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); }
        gl.uniform1f(gl.getUniformLocation(pr, 'shadow'), 0);
        gl.drawElements(gl.TRIANGLES, scene.ni, gl.UNSIGNED_INT, 0);
      }
      return true;
    };
  }, { scene, meshB64: mesh.toString('base64') });
  const fsz = scene.nv * 24;
  for (let f = 0; f < scene.frames; f++) {
    await page.evaluate(([b, c]) => window.draw(b, c), [frames.subarray(f * fsz, (f + 1) * fsz).toString("base64"), scene.camsPerFrame ? scene.camsPerFrame[f] : null]);
    await page.screenshot({ path: path.join(dir, `out_${String(f).padStart(4, '0')}.png`), omitBackground: true });
  }
  await browser.close();
})();
