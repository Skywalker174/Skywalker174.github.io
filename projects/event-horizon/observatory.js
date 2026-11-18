const canvas = document.querySelector('#view');
const status = document.querySelector('#status');
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false });
const portrait = () => canvas.clientWidth / canvas.clientHeight < .9;
const control = id => document.getElementById(id);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const initial = { azimuth: .22, tilt: 16, zoom: 1, lens: 1 };
let { azimuth, tilt, zoom, lens } = initial;
let paused = reduceMotion.matches, cool = false, dirty = true, elapsed = 0, last = 0, frame = 0;

const vertex = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const fragment = `#version 300 es
precision highp float;
out vec4 pixel;
uniform vec2 resolution;
uniform float azimuth, tilt, zoom, lens, clockTime, cool;
uniform vec2 composition;

float hash(vec2 p) {
  return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);
}
float noise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
vec3 stars(vec3 d) {
  vec2 uv=vec2(atan(d.z,d.x),asin(clamp(d.y,-1.,1.)));
  vec2 p=uv*vec2(290.,390.);
  vec2 f=fract(p)-.5, id=floor(p);
  float seed=hash(id);
  vec2 offset=(vec2(hash(id+2.1),hash(id+5.2))-.5)*.58;
  float glow=exp(-dot(f-offset,f-offset)*92.)*step(.971,seed)*(.21+3.*pow(seed,35.));
  float mist=pow(noise(uv*6.)*.65+noise(uv*19.)*.35,4.);
  float band=exp(-abs(uv.y+.18*sin(uv.x*2.))*3.5);
  return vec3(.013,.009,.02)+mist*band*vec3(.17,.075,.14)+glow*mix(vec3(.65,.72,1.),vec3(1.,.82,.63),hash(id+8.));
}
vec4 disk(vec3 p, vec3 ray) {
  float r=length(p.xz);
  float taper=smoothstep(1.49,1.89,r)*(1.-smoothstep(5.1,7.,r));
  float a=atan(p.z,p.x), t=clockTime;
  float spiral=a*3.+r*2.85-t*.64;
  float filament=.52+.48*sin(r*40.+sin(spiral)*2.6+sin(a*7.+r*12.-t*.6)*.8);
  float streak=.42+.58*sin(r*9.1+sin(spiral)*1.7);
  float grain=noise(vec2(r*8.+sin(a*5.-t*.3),sin(a-t*.16)*7.));
  float heat=exp(-(r-1.8)*.45);
  vec3 ember=mix(vec3(.45,.036,.009),vec3(1.,.33,.052),heat);
  vec3 ice=mix(vec3(.063,.12,.75),vec3(.23,.75,1.),heat);
  vec3 hot=mix(vec3(1.,.84,.54),vec3(.75,.96,1.),cool);
  vec3 color=mix(mix(ember,ice,cool),hot,pow(heat,2.2)*(.68+.32*filament));
  vec3 orbit=normalize(vec3(-p.z,0.,p.x)+vec3(.0001));
  float boost=pow(1.+.44*dot(ray,orbit),3.);
  float alpha=taper*(.12+.51*heat+.14*filament);
  return vec4(color*(1.05+3.4*heat)*(.32+.38*filament+.27*streak+.29*grain)*boost,alpha);
}
void main() {
  float aspect=resolution.x/resolution.y;
  vec2 xy=(gl_FragCoord.xy-.5*resolution)/min(resolution.x,resolution.y);
  xy-=composition;
  vec3 eye=vec3(cos(tilt)*sin(azimuth),sin(tilt),cos(tilt)*cos(azimuth))*15.;
  vec3 forward=normalize(-eye), right=normalize(cross(forward,vec3(0,1,0)));
  vec3 up=cross(right,forward);
  vec3 d=normalize(forward+(xy.x*right+xy.y*up)*(.87/zoom));
  vec3 p=eye, color=vec3(0.);
  float transmission=1., closest=15., captured=0.;
  for(int i=0;i<116;i++){
    float radius=length(p);
    closest=min(closest,radius);
    if(radius<1.02){captured=1.;break;}
    if(radius>21. || transmission<.025)break;
    float h=clamp(radius*.127,.12,1.7);
    vec3 gravity=-p/max(radius*radius*radius,.2);
    d=normalize(d+(gravity-d*dot(gravity,d))*h*lens*1.82);
    vec3 next=p+h*d;
    if((p.y>=0. && next.y<0.) || (p.y<0. && next.y>=0.)){
      vec3 hit=mix(p,next,p.y/(p.y-next.y));
      vec4 layer=disk(hit,d);
      color+=transmission*layer.rgb*layer.a;
      transmission*=1.-layer.a;
    }
    p=next;
  }
  color+=transmission*(1.-captured)*stars(d);
  float halo=exp(-pow((closest-1.65)*2.7,2.))*(1.-captured);
  color+=mix(vec3(.19,.042,.013),vec3(.026,.083,.24),cool)*halo*lens;
  color*=1.-.2*min(1.,dot(xy,xy)/max(aspect,.75));
  color=1.-exp(-color*1.13);
  pixel=vec4(pow(max(color,0.),vec3(.86)),1.);
}`;

function shader(type, source) {
  const s = gl.createShader(type);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
  return s;
}

function refresh() {
  control('tilt').value = tilt;
  control('angle').value = Math.round(tilt) + '°';
  control('lens').value = lens * 100;
  control('strength').value = Math.round(lens * 100) + '%';
  control('motion').setAttribute('aria-pressed', String(paused));
  control('motion').textContent = paused ? 'Resume motion' : 'Pause motion';
  control('palette').setAttribute('aria-pressed', String(cool));
  control('palette').textContent = cool ? 'Warm spectrum' : 'Cool spectrum';
  dirty = true;
  if (!frame && !document.hidden) frame = requestAnimationFrame(render);
}

let uniforms;
function render(now) {
  frame = 0;
  if (!uniforms || document.hidden) return;
  if (!paused && last) elapsed += Math.min(.05, (now - last) / 1000);
  last = now;
  if (!paused || dirty) {
    // Bound fragment work independently of device pixel ratio.
    const budget = matchMedia('(pointer: coarse)').matches ? 300000 : 620000;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(devicePixelRatio || 1, Math.sqrt(budget / (w * h)));
    const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.uniform2f(uniforms.resolution, width, height);
    gl.uniform2f(uniforms.composition, portrait() ? 0 : .19, portrait() ? .08 : .025);
    for (const [key, value] of Object.entries({
      azimuth, tilt: tilt * Math.PI / 180, zoom: zoom * (portrait() ? .77 : 1),
      lens, clockTime: elapsed, cool: Number(cool)
    })) gl.uniform1f(uniforms[key], value);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    dirty = false;
    const label = paused ? 'STILL / WEBGL 2' : 'LIVE / WEBGL 2';
    if (status.textContent !== label) status.textContent = label;
  }
  if (!paused) frame = requestAnimationFrame(render);
}

function start() {
  if (!gl) throw Error('WebGL 2 unavailable');
  const program = gl.createProgram();
  for (const s of [shader(gl.VERTEX_SHADER, vertex), shader(gl.FRAGMENT_SHADER, fragment)]) {
    gl.attachShader(program, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  uniforms = Object.fromEntries(['resolution','composition','azimuth','tilt','zoom','lens','clockTime','cool']
    .map(key => [key, gl.getUniformLocation(program, key)]));
  refresh();
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
let drag;
canvas.addEventListener('pointerdown', e => {
  if (e.button !== 0 || drag) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (drag?.id !== e.pointerId) return;
  azimuth -= (e.clientX - drag.x) * .008;
  tilt = clamp(tilt + (e.clientY - drag.y) * .16, 6, 58);
  Object.assign(drag, { x: e.clientX, y: e.clientY });
  refresh();
});
canvas.addEventListener('lostpointercapture', e => { if (drag?.id === e.pointerId) drag = null; });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  zoom = clamp(zoom * Math.exp(-e.deltaY * .001), .62, 1.9);
  refresh();
}, { passive: false });
canvas.addEventListener('keydown', e => {
  switch (e.key) {
    case 'ArrowLeft': azimuth -= .15; break;
    case 'ArrowRight': azimuth += .15; break;
    case 'ArrowUp': tilt = clamp(tilt + 2, 6, 58); break;
    case 'ArrowDown': tilt = clamp(tilt - 2, 6, 58); break;
    case '+': case '=': zoom = clamp(zoom * 1.1, .62, 1.9); break;
    case '-': zoom = clamp(zoom / 1.1, .62, 1.9); break;
    default: return;
  }
  e.preventDefault();
  refresh();
});
control('tilt').addEventListener('input', e => { tilt = Number(e.target.value); refresh(); });
control('lens').addEventListener('input', e => { lens = Number(e.target.value) / 100; refresh(); });
control('motion').addEventListener('click', () => { paused = !paused; last = 0; refresh(); });
control('palette').addEventListener('click', () => { cool = !cool; refresh(); });
control('reset').addEventListener('click', () => {
  ({ azimuth, tilt, zoom, lens } = initial);
  cool = false;
  refresh();
});
new ResizeObserver(refresh).observe(canvas);
document.addEventListener('visibilitychange', () => { last = 0; refresh(); });
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  uniforms = null;
  status.textContent = 'RENDERER PAUSED';
});
function initialize() {
  try { start(); } catch (error) {
    console.error(error);
    status.textContent = 'LIVE RENDERER UNAVAILABLE';
    canvas.classList.add('still');
  }
}
canvas.addEventListener('webglcontextrestored', initialize);
initialize();
