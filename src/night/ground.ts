import { reducedMotion, subscribeSettings } from '../settings';

/**
 * The ground under every screen (2026-12-28, the user: "czarne tło można by zastąpić jakąś animacją w stylu takiego backgroundu, tylko
 * jakiś koszykarski ton", then "myślałem bardziej coś subtelnego"): black folds with a thin lit edge that move very slowly. The only
 * basketball in them: the leather of a ball, seen where the light falls, and one edge in its orange ("delikatną pomarańczową linię").
 *
 * One WebGL triangle, 24 pictures a second, nothing at all while the tab is hidden, a still picture with reduced motion, and the plain
 * black it was before wherever the browser would have to draw it without the graphics chip.
 */
const VERT = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
const FRAG = `#version 300 es
precision highp float;uniform vec2 r;uniform float t,px;out vec4 o;
const vec3 BASE=vec3(.028,.031,.040),WARM=vec3(1.,.965,.89),SEAM=vec3(.96,.46,.16);
float pebble(vec2 p){vec2 i=floor(p),f=fract(p);float m=1.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),h=fract(sin(vec2(dot(i+g,vec2(127.1,311.7)),dot(i+g,vec2(269.5,183.3))))*43758.5453);m=min(m,length(g+.5+.55*(h-.5)-f));}
  return smoothstep(.62,.18,m);}
float field(vec2 u){
  u-=vec2(-.10,.50);
  u+=vec2(.085*sin(u.y*3.1+t*.050),.045*sin(u.x*4.3-t*.041));
  u.x+=.20*smoothstep(.15,-.75,u.y)*smoothstep(-.1,.5,u.x+.25);
  float d=length(u*vec2(1.18,.80));
  return d*11.5+1.15*sin(d*9.-t*.045+1.2*u.y)+.42*sin(d*21.+u.x*2.1+t*.032);}
void main(){
  float m=max(r.x*1.55,r.y*.80);vec2 u=gl_FragCoord.xy/m;u.y+=(1.12-r.y/m)*.5;
  /* the field is cut into steps: each has a lit edge, and the light dies away behind it */
  float f=field(u);vec2 g=vec2(dFdx(f),dFdy(f)),L=normalize(vec2(.62+.2*sin(t*.06),.55));
  float w=max(length(g),1e-5),fr=fract(f),facing=.5+.5*dot(g/w,L),thin=smoothstep(.55,.12,w);
  float line=(1.-smoothstep(0.,1.4,min(fr,1.-fr)/w))*(.12+.88*facing*facing)*thin,shade=exp(-fr*2.1)*facing*thin;
  float glow=.30+.70*smoothstep(1.05,.15,length((u-vec2(.42+.08*sin(t*.05),.62))*vec2(1.1,.85)));
  float seam=1.-step(.5,abs(floor(f+.5)-6.));
  vec3 c=BASE*.78+WARM*glow*shade*(.062+.034*(pebble(gl_FragCoord.xy/(px*4.6))-.5))+mix(WARM*.19,SEAM*.52,seam)*line*mix(glow,.55+.45*glow,seam);
  float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
  o=vec4(c+grain*.006,1.);}`;
const FPS = 24;

export function layGround(): void {
  const canvas = document.createElement('canvas');
  // `alpha: true` though every pixel is solid: the page's own black is then painted under it. With `false` a browser that got the part
  // under a bar wrong (the software-drawn test one does) left a hole there.
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });
  if (!gl) return;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const [R, T, PX] = ['r', 't', 'px'].map((name) => gl.getUniformLocation(program, name));

  canvas.className = 'ground';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  let frame = 0, drawn = -1e9, clock = 40_000;
  const draw = () => {
    const scale = Math.min(window.devicePixelRatio || 1, 1.5), w = Math.round(canvas.clientWidth * scale), h = Math.round(canvas.clientHeight * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    gl.uniform2f(R, w, h);
    gl.uniform1f(T, clock / 1000);
    gl.uniform1f(PX, scale);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    const since = now - drawn;
    if (since < 1000 / FPS - 2) return;
    // after a pause it goes on from where it stopped
    clock += Math.min(since, 100);
    drawn = now;
    draw();
  };
  const go = () => {
    cancelAnimationFrame(frame);
    if (document.hidden) return;
    draw();
    if (!reducedMotion()) frame = requestAnimationFrame(tick);
  };
  canvas.addEventListener('webglcontextlost', () => (cancelAnimationFrame(frame), canvas.remove()));
  document.addEventListener('visibilitychange', go);
  window.addEventListener('resize', () => reducedMotion() && draw());
  subscribeSettings(go);
  go();
}
