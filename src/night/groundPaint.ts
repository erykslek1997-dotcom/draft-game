/**
 * The ground under every screen (2026-12-28, the user: "czarne tło można by zastąpić jakąś animacją w stylu takiego backgroundu, tylko
 * jakiś koszykarski ton", then "coś subtelnego"; after a look at the first one: calmer greys, an orange that stands out, the leather of a
 * ball you can see, more movement). Black folds with a thin lit edge travel slowly outwards, over the pebbled leather of a basketball;
 * every eighth edge is the ball's orange, or what the game makes of it
 * (`groundMood.ts`), and a glint runs along it.
 *
 * While the game loads (2026-12-29, "Linia ogień", out of four ideas) the line is the bar: it draws itself from the bottom of the screen
 * to the top, and a glint runs up it when the game is there.
 *
 * One WebGL triangle, 30 pictures a second (as many as the screen shows while a glint or the loading runs), nothing at all while the tab is hidden, a still picture with reduced motion, and the plain
 * black it was before wherever the browser would have to draw it without the graphics chip. It runs in a worker of its own
 * (`ground.worker.ts`) where the browser can: building the player pool holds the page up for a second or two, and the line keeps moving.
 */
/** What the page tells the one who paints. */
export interface Word {
  /** The canvas in pixels, and how many of them make one of the page's. */
  size?: { w: number; h: number; scale: number };
  mood?: GroundMood;
  glint?: number;
  /** Nothing is painted while the tab is hidden; one picture for each word with reduced motion. */
  run?: 'on' | 'off' | 'still';
}
export interface GroundMood {
  seam?: string;
  light: number;
  pace: number;
  /** The game is loading, and this much of the line is drawn; more than 1: done. */
  load?: number;
}
const VERT = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
const FRAG = `#version 300 es
precision highp float;uniform vec2 r;uniform float t,light,glint,sweep,drawn;uniform vec3 seamed;uniform sampler2D skin;out vec4 o;
const vec3 BASE=vec3(.026,.029,.036),WARM=vec3(1.,.96,.88);
void main(){
  float m=max(r.x*1.55,r.y*.80);vec2 u=gl_FragCoord.xy/m;u.y+=(1.12-r.y/m)*.5;
  vec2 q=u-vec2(-.10,.50);
  q+=vec2(.100*sin(q.y*3.1+t*.23),.055*sin(q.x*4.3-t*.19));
  q.x+=.20*smoothstep(.15,-.75,q.y)*smoothstep(-.1,.5,q.x+.25);
  float d=length(q*vec2(1.18,.80));
  /* the field is cut into steps, and it runs outwards: each step has a lit edge, and the light dies away behind it */
  float f=d*11.5+.85*sin(d*9.-t*.17+1.2*q.y)+.12*sin(d*21.+q.x*2.1+t*.13)-t*.11;
  vec2 g=vec2(dFdx(f),dFdy(f)),L=normalize(vec2(.62+.35*sin(t*.21),.55));
  float w=max(length(g),1e-5),fr=fract(f),facing=.5+.5*dot(g/w,L),thin=smoothstep(.55,.12,w);
  float edge=min(fr,1.-fr)/w,shade=exp(-fr*2.1)*facing*thin;
  float ball=1.-step(.5,abs(mod(floor(f+.5),8.)-3.)),after=1.-step(.5,abs(mod(floor(f),8.)-3.));
  float glow=.30+.70*smoothstep(1.05,.15,length((u-vec2(.42+.16*sin(t*.16),.62+.10*sin(t*.11)))*vec2(1.1,.85)));
  /* how much of the line is there: the rest is a plain fold */
  float v=gl_FragCoord.y/r.y,there=1.-smoothstep(drawn-.012,drawn+.004,v),tip=exp(-pow((v-drawn)*r.y/m*13.,2.))*step(v,drawn+.004);
  /* a glint is a light that runs down the line, and the leather beside it catches some */
  float flare=glint*exp(-pow((u.y-sweep)*3.2,2.));
  /* the leather: the light on each pebble's side */
  vec2 n=texture(skin,gl_FragCoord.xy/256.).rg*2.-1.;float bump=dot(n,L);
  vec3 c=mix(WARM*.050,seamed*(.085+.10*flare),after*(1.-smoothstep(drawn-.12,drawn+.05,v)))*shade*glow+(WARM*.9+seamed*after*.6)*bump*(.036+.185*shade)*glow;
  float line=(1.-smoothstep(0.,1.4,edge))*(.12+.88*facing*facing)*thin*glow*(1.-ball);
  float run=pow(.5+.5*sin(atan(q.y,q.x)*1.5+t*.55),6.);
  float seam=(1.-smoothstep(.5,2.1,edge))*(.54+.46*run)+exp(-edge*(.16-.11*flare))*(.07+.13*run+.26*flare)*pow(1.-2.*min(fr,1.-fr),1.5);
  c+=WARM*(.145+.10*flare)*line+seamed*(.80+.45*flare)*seam*ball*mix(.55+.45*glow,1.,flare)*smoothstep(.6,.2,w)*there+seamed*seam*ball*2.2*tip;
  c=BASE*.72+c*mix(light,min(1.,light*2.),flare);
  float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
  o=vec4(c+grain*.006,1.);}`;
const FPS = 30, TILE = 256, GLINT_MS = 1500, UP_MS = 900;
/** All of the line, and the moment of the folds (in ms) that loading starts from: the line is on the right then, clear of the name. */
const WHOLE = 2, POSE = 40_000;
const ORANGE = [1, 0.44, 0.1];

/** A team's colour as light on a black ground: as bright as it gets, and a dark blue turned up until it can be seen. */
function lit(hex: string): number[] {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), top = Math.max(...c);
  if (!(top > 0.12)) return [0.72, 0.75, 0.8];
  const full = c.map((v) => v / top), seen = 0.3 * full[0] + 0.59 * full[1] + 0.11 * full[2], white = Math.max(0, (0.38 - seen) / (1 - seen));
  return full.map((v) => v + (1 - v) * white);
}

/** A tile of the leather, once: round pebbles packed tightly, as the slope of their sides (x in red, y in green). */
function leather(scale: number): Uint8Array {
  const cells = Math.max(8, Math.round(TILE / (6.2 * scale))), size = TILE / cells, at: [number, number, number][] = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < cells * cells; i++) at.push([0.5 + 0.42 * (rnd() - 0.5) + (Math.floor(i / cells) % 2) * 0.5, 0.5 + 0.42 * (rnd() - 0.5), 0.44 + 0.13 * rnd()]);
  const height = (x: number, y: number) => {
    const cx = Math.floor(x / size), cy = Math.floor(y / size);
    let best = 0;
    for (let j = -1; j <= 1; j++) for (let i = -2; i <= 1; i++) {
      const [px, py, r] = at[((cy + j + cells) % cells) * cells + ((cx + i + 2 * cells) % cells)];
      const off = Math.hypot(cx + i + px - x / size, cy + j + py - y / size) / r;
      if (off < 1) best = Math.max(best, Math.sqrt(1 - off * off));
    }
    return best;
  };
  const out = new Uint8Array(TILE * TILE * 2), h = new Float32Array(TILE * TILE);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) h[y * TILE + x] = height(x, y);
  const slope = (a: number, b: number) => Math.max(0, Math.min(255, Math.round(127.5 + 105 * (h[a] - h[b]))));
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const row = y * TILE, i = row + x;
    out[2 * i] = slope(row + ((x + 1) % TILE), row + ((x + TILE - 1) % TILE));
    out[2 * i + 1] = slope(((y + 1) % TILE) * TILE + x, ((y + TILE - 1) % TILE) * TILE + x);
  }
  return out;
}

/** Paints until the page is gone. Null: this browser would have to do it without the graphics chip, or not at all. */
export function paintGround(canvas: HTMLCanvasElement | OffscreenCanvas, lost: () => void, there: () => void): ((word: Word) => void) | null {
  // `alpha: true` though every pixel is solid: the page's own black is then painted under it. With `false` a browser that got the part
  // under a bar wrong (the software-drawn test one does) left a hole there.
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true }) as WebGL2RenderingContext | null;
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const [R, T, LIGHT, GLINT, SWEEP, SEAM, DRAWN] = ['r', 't', 'light', 'glint', 'sweep', 'seamed', 'drawn'].map((n) => gl.getUniformLocation(program, n));
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  let mood: GroundMood = { light: 1, pace: 1 }, run: Word['run'] = 'off', turn = 0, skinned = 0;
  let last = -1e9, clock = POSE, glint = 0, ran = 1, up = false, seam = ORANGE, light = 1, pace = 1;
  let loading = false, drawn = WHOLE, veil = 1;
  /** Over to what the game says by now, in about a second; at once where nothing moves. */
  const ease = (ms: number) => {
    const k = 1 - Math.exp(-ms / 700), colour = mood.seam ? lit(mood.seam) : ORANGE;
    // the ground goes dark for a blink, and comes back in its place with no line on it yet
    if (mood.load !== undefined && mood.load <= 1 && !loading) {
      veil -= ms / 160;
      if (veil <= 0) [loading, veil, drawn, clock, light, seam] = [true, 0, 0, POSE, 1, ORANGE];
    } else veil = Math.min(1, veil + ms / 300);
    if (loading) {
      // it follows the download; how long the rest takes nobody knows, so it only gets slower and never stops; then it shoots to the top
      const to = mood.load ?? WHOLE, done = to > 1, left = (done ? 1.3 : to) - drawn;
      drawn += left * (done || to < 0.9 ? 1 - Math.exp(-ms / (done ? 160 : 400)) : Math.min(1, (left * ms) / 900));
      if (done && drawn > 1.1) [loading, drawn, glint, ran, up] = [false, WHOLE, 1, 0, true];
    }
    seam = seam.map((v, i) => v + (colour[i] - v) * k);
    light += ((mood.load === undefined ? mood.light : 1) - light) * k;
    pace += ((loading ? 0.35 : mood.pace) - pace) * k;
    ran = Math.min(1, ran + ms / (up ? UP_MS : GLINT_MS));
    if (ran === 1) glint = 0;
  };
  let shown = false;
  const draw = () => {
    gl.uniform2f(R, canvas.width, canvas.height);
    gl.uniform1f(T, clock / 1000);
    gl.uniform1f(LIGHT, light * Math.max(0, veil));
    gl.uniform1f(GLINT, glint);
    gl.uniform1f(SWEEP, up ? 2.2 * ran - 0.5 : 1.7 - 2.2 * ran);
    gl.uniform1f(DRAWN, drawn);
    gl.uniform3f(SEAM, seam[0], seam[1], seam[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!shown) there();
    shown = true;
  };
  const next: (f: (now: number) => void) => void = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f) => setTimeout(() => f(performance.now()), 1000 / FPS);
  const go = () => {
    const mine = ++turn;
    if (run === 'off' || !skinned) return;
    if (run === 'still') {
      ease(1e9);
      if (mood.load !== undefined) ease(1e9);
      glint = 0;
      return draw();
    }
    const tick = (now: number) => {
      if (mine !== turn) return;
      next(tick);
      const since = now - last;
      // the folds are slow; a glint and the line of the loading are not, and show every picture the screen can
      if (since < 1000 / FPS - 2 && !loading && ran === 1) return;
      // after a pause it goes on from where it stopped
      ease(Math.min(since, 2000));
      clock += Math.min(since, 100) * pace;
      last = now;
      draw();
    };
    draw();
    next(tick);
  };
  canvas.addEventListener('webglcontextlost', () => (turn++, lost()));
  return (word) => {
    if (word.mood) mood = word.mood;
    if (word.glint) [glint, ran, up] = [word.glint, 0, false];
    if (word.size) {
      const { w, h, scale } = word.size;
      if (scale !== skinned) {
        skinned = scale;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, TILE, TILE, 0, gl.RG, gl.UNSIGNED_BYTE, leather(scale));
      }
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
        if (run === 'on') draw();
      }
    }
    if (word.run) run = word.run;
    if (word.run || run === 'still') go();
  };
}
