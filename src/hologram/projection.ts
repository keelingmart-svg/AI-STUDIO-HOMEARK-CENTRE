// Enhanced 1.3 cinematic holographic projector WebGL2 engine.
// Transparent background (alpha-composited directly onto the HUD with zero black box),
// theme-matched brushed pedestal, conical projection beam, 3D wireframe sphere, orbital
// telemetry rings, ascending data particle columns, paired A.R.K. hexagons / N.O.V.A. diamond,
// and logical speech-reactive kinematics for both user mic capture and AI metered speech output.
export const header = `#version 300 es
precision highp float;
precision highp int;
uniform vec4 clockState; // time, activation age, listening (0..1), thinking (0..1)
uniform vec4 signalState; // microphone (0..1), speech (0..1), unavailable (0|1), identity (0=ark,1=nova)
uniform vec3 tint,accent;
uniform float pixels, speaking;
#define T clockState.x
#define age clockState.y
#define listen clockState.z
#define focus clockState.w
#define mic signalState.x
#define speech signalState.y
#define dim signalState.z
#define nova signalState.w
#define power (1.-.84*dim)
#define trace smoothstep(.36,1.36,age)
const float tau=6.2831853;
mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
float hash(float n){return fract(sin(n*73.17+3.8)*4191.23);}
float sq(float x){return x*x;}
`;

export const screen = header + `
out vec2 pos;
void main(){
 vec2 v=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
 pos=v; gl_Position=vec4(v,0,1);
}`;

export const material = header + `
in vec2 pos;
out vec4 color;
float glow(float x,float w){return exp(-abs(x)/w);}
void main(){
 vec2 p=pos-vec2(0.,.14);
 float r=length(p),px=2./max(pixels,128.);
 float lamp=power*smoothstep(0.,.26,age);
 float y=pos.y+.705;
 float a=atan(y*5.2,pos.x);
 float d=length(vec2(pos.x,y*5.6));
 float b=length(vec2(pos.x,min(0.,y+.098)*5.6));

 // Smooth vignette near canvas borders so holographic bloom never clips into a square box
 float edgeX=smoothstep(1.0,.86,abs(pos.x));
 float edgeY=smoothstep(1.0,.88,abs(pos.y));
 float edgeFade=edgeX*edgeY;

 // Neutral brushed alloy subtly harmonised with the active Datapad colourway
 vec3 alloy=mix(vec3(.58,.62,.68),tint,.24);
 vec3 brightTint=mix(tint,vec3(1.),.18);
 vec3 brightAccent=mix(accent,vec3(1.),.14);

 // Solid machined circular projector pedestal (anti-aliased alpha silhouette)
 float sideMask=smoothstep(.895,.872,b)*step(y,0.0);
 float deckMask=smoothstep(.895,.872,d);
 float pedMask=max(sideMask,deckMask);
 vec3 pedRgb=vec3(0.);

 if(sideMask>.001){
  float sheen=.08+.13*pow(abs(cos(pos.x*8.)),12.)+.065*sin(y*245.);
  vec3 sideCol=alloy*sheen*(.65+.35*sin(125.*pos.x));
  sideCol+=lamp*tint*glow(b-.845,.007)*step(.2,cos(42.*pos.x))*1.05;
  sideCol+=lamp*accent*glow(b-.81,.0055)*step(.78,cos(18.*pos.x))*.6;
  pedRgb=sideCol;
 }
 if(deckMask>.001){
  float h=.11+.08*cos(8.*a)+.028*sin(185.*d);
  vec3 deckCol=alloy*h*(.44+.56*smoothstep(0.,.08,abs(sin(12.*a))));
  deckCol+=mix(vec3(.24),tint,.35)*glow(d-.855,.009)+mix(vec3(.18),tint,.30)*glow(d-.44,.012);
  float pulseBase=1.+.35*mic+.45*speech;
  deckCol+=lamp*pulseBase*tint*(
   glow(d-.75,.009)*step(-.82,sin(12.*a))+
   .65*glow(d-.62,.0045)+
   glow(d-.34,.011)+
   .45*glow(d-.79,.065)*step(.90,cos(64.*a))
  );
  deckCol+=lamp*accent*glow(d-.50,.006)*step(.55,cos(24.*a+T*.4))*.5;
  deckCol+=lamp*brightTint*(glow(d,.19)+.82*glow(d-.16,.016));
  pedRgb=mix(pedRgb,deckCol,deckMask);
 }

 // Pure holographic light layer (transparent wherever zero — no black background)
 vec3 lightCol=vec3(0.);

 // Conical holographic projection beam rising from emitter socket into sphere
 float beam=smoothstep(.10,.62,age);
 float w=.048+.41*max(y,0.);
 float q=abs(pos.x)/w;
 float beamBoost=1.+.45*mic+.55*speech+.25*focus;
 if(y>0.){
  float fadeY=1.-smoothstep(.64*beam,.64*beam+.24,y);
  lightCol+=lamp*beamBoost*tint*fadeY*beam*(
   .32*glow(q,.62)+
   .16*glow(q-1.,.046)+
   .14*glow(q,.072)+
   .052*glow(sin(24.*q+T*(.45+1.2*speech+.8*mic)),.22)
  );
 }

 // Pedestal status indicator bar (amber when offline/isolated, theme tint when active)
 lightCol+=(dim>.5?vec3(1.,.44,.038):tint*lamp)*glow(length((pos-vec2(0.,-.905))*vec2(.27,1.)),.012);

 // Translucent spherical limb scattering & luminous AI nucleus
 float sphereR=.615*(1.+.028*listen-.045*focus+.035*speech);
 float rim=abs(r-sphereR);
 lightCol+=power*trace*tint*(.17*glow(rim,.072)+.62*glow(rim,max(.003,px*.55))+.032*glow(rim,.28));
 float l=power*smoothstep(.60,1.50,age);
 vec3 coreHue=mix(brightTint,brightAccent,.28+nova*.25);
 lightCol+=l*coreHue*(.58*glow(r,.114+speech*.035+mic*.022)+1.15*glow(r,.042)+.32*glow(p.y,.006)*glow(p.x,.28));

 // Restrained steady halo when speaking without metered levels (amplitude sync pending)
 lightCol+=l*speaking*glow(r-.195,.017)*tint*.32;

 // Genuine speech-reactive outward acoustic waves (immediately vanish on silence when speech==0)
 if(speech>.001){
  float wave1=glow(r-.11-.47*fract(T*1.65),.022);
  float wave2=glow(r-.11-.47*fract(T*1.65+.5),.020);
  lightCol+=l*speech*mix(brightTint,brightAccent,.24)*(.84*glow(r,.24)+.74*wave1+.48*wave2);
 }

 // Genuine microphone-reactive inward listening ripple (responds strictly to user mic dBFS)
 if(mic>.001){
  float inWave=glow(r-.60+.46*fract(T*1.35),.020);
  lightCol+=l*mic*brightAccent*(.58*inWave+.40*glow(abs(r-.54),.024));
 }

 // Emitter core flare at pedestal center
 lightCol+=lamp*brightTint*glow(length(vec2(pos.x,y*2.6)),.076);

 // Premultiplied transparent composite: solid pedestal + floating additive holographic light
 vec3 premulRgb=pedRgb*pedMask+lightCol*edgeFade;
 float lightPeak=max(lightCol.r,max(lightCol.g,lightCol.b))*edgeFade;
 float outAlpha=clamp(max(pedMask,lightPeak*.78),0.,1.);
 color=vec4(premulRgb,outAlpha);
}`;

export const geometry = header + `
uniform int points;
out vec3 light;
void main(){
 int id=gl_VertexID;
 int band=id/384;
 float u=float(id%384/2+id%2)/192.;
 float k=float(band),a=tau*u;
 float f=float(id),seed=hash(f),z=2.*hash(f+19.)-1.;
 vec3 v=vec3(cos(a),sin(a),0.);
 vec3 hue=tint;
 float amp=.25,vis=power*smoothstep(u-.025,u+.01,trace);
 float size=1.;
 // Logical kinetic velocity: calm idle, attentive listen, accelerated coherent focus, expressive speech
 float spin=T*(1.+.45*listen+1.15*focus+.65*speech);
 if(points==1){
  float join=smoothstep(.60,1.78,age);
  vis=power*join;
  float az=tau*seed+spin*(.082+.072*hash(f+9.));
  v=vec3(cos(az)*sqrt(1.-z*z),z,sin(az)*sqrt(1.-z*z));
  float radius=mix(.28,1.02,pow(hash(f+2.),.44));
  if(id%4==0)radius=1.0;
  v*=radius*(1.+.08*listen-.38*focus+.11*speech)*(1.+(1.-join)*.64);
  v.y+=.014*sin(T*1.4+f);
  amp=(.28+.68*hash(f+7.))*(.84+.16*cos(f+T*2.0))*(1.+.35*speech+.25*mic);
  size=.95+2.4*pow(hash(f+13.),5.5);
  if(id%9==0)hue=accent;
  // Ascending vertical holographic data columns
  if(id%4==0){
   float col=floor(f/56.);
   float speedCol=.055+.072*hash(col)+.04*focus+.05*speech;
   float h=fract(float(id%56)/56.+T*speedCol);
   v=vec3((hash(col+2.)-.5)*1.48,(h*2.72-1.38),hash(col)-.5);
   v.x*=smoothstep(-1.42,-.45,v.y);
   amp*=smoothstep(0.,.14,h)*(1.-smoothstep(.88,1.,h))*(.24+1.34*abs(v.y));
   size*=1.08;
  }
 }else if(band<32){
  // Translucent 3D globe meridians and parallels
  if(band<16){v.xz=rot(k*tau/32.+spin*.086)*v.xz;}
  else{float lat=(k-23.5)*.176;v=vec3(cos(a)*cos(lat),sin(lat),sin(a)*cos(lat));}
  v.yz=rot(.24+.06*sin(T*.35))*v.yz;
  v.xy=rot(.20*sin(T*.14)+nova*.44)*v.xy;
  v*=1.+.025*listen-.05*focus+.032*speech*sin(6.*v.y+T*7.);
  amp=.22+.08*speech+.06*mic;
 }else if(band<39){
  // Precision orbital telemetry rings
  float j=k-32.;
  float ringScale=(j<4.?1.12+j*.048:.48+(j-4.)*.145)*(1.+.075*listen-.18*focus+.065*speech);
  v*=ringScale;
  v.yz=rot(1.34+.32*sin(j+spin*.28))*v.yz;
  v.xy=rot(j==0.?.04:j*.84+spin*(.060+j*.021)*cos(j*3.14))*v.xy;
  amp=(j<4.?.60:.40)*(.55+.45*cos(a*2.+T+j))*(1.+.3*speech+.25*mic);
  if(band==34||band==37)hue=accent;
  if(id%384/2%8==0)amp+=.28;
 }else{
  // Original paired A.R.K. hexagons and N.O.V.A. diamond
  float sides=mix(6.,4.,nova),m=u*sides;
  float angle=floor(m)*tau/sides+tau*.25;
  v.xy=mix(vec2(cos(angle),sin(angle)),vec2(cos(angle+tau/sides),sin(angle+tau/sides)),fract(m));
  v.xy=rot((k==39.?1.:-1.)*spin*.22*(1.-nova*.4))*v.xy;
  float coreBreath=1.+.16*speech+.10*mic-.08*focus;
  v*=(k==39.?.34:.245)*coreBreath;
  hue=k==39.?mix(tint,vec3(1.),.20):mix(accent,vec3(1.),.12);
  amp=1.15+.35*speech+.20*mic;
  vis=power*smoothstep(.82,1.45,age);
 }
 // Genuine microphone & speech waveform displacement on shell/rings
 v*=1.+.055*mic*sin(14.*v.y-8.*T)+.048*speech*cos(10.*v.x+11.*T);
 float depth=5./(5.-v.z);
 vec2 xy=.605*v.xy*depth;
 gl_Position=vec4(xy+vec2(0.,.14),0,1);
 float transmission=mix(.22,1.,smoothstep(-.44,.15,v.z));
 if(length(xy)>.62)transmission=max(.74,transmission);
 light=hue*amp*vis*transmission;
 gl_PointSize=max(1.5,size*depth*pixels/184.);
}`;

export const fragment = header + `
in vec3 light;
uniform int points;
out vec4 color;
void main(){
 float drop=1.;
 if(points==1){vec2 v=gl_PointCoord-.5;drop=exp(-dot(v,v)*14.);}
 vec3 outLight=light*drop;
 float outAlpha=clamp(max(outLight.r,max(outLight.g,outLight.b))*.85,0.,1.);
 color=vec4(outLight,outAlpha);
}`;

export function renderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    depth: false,
  });
  if (!gl) throw Error('WebGL 2 unavailable');

  function compile(type: number, source: string) {
    const s = gl!.createShader(type);
    if (!s) throw Error('Shader allocation failed');
    gl!.shaderSource(s, source);
    gl!.compileShader(s);
    if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) {
      throw Error(gl!.getShaderInfoLog(s) || 'Shader compile error');
    }
    return s;
  }

  function link(v: string, f: string) {
    const program = gl!.createProgram();
    if (!program) throw Error('Program allocation failed');
    for (const s of [compile(gl!.VERTEX_SHADER, v), compile(gl!.FRAGMENT_SHADER, f)]) {
      gl!.attachShader(program, s);
      gl!.deleteShader(s);
    }
    gl!.linkProgram(program);
    if (!gl!.getProgramParameter(program, gl!.LINK_STATUS)) {
      throw Error(gl!.getProgramInfoLog(program) || 'Program link error');
    }
    const loc = Object.fromEntries(
      ['clockState', 'signalState', 'tint', 'accent', 'pixels', 'points', 'speaking'].map((n) => [
        n,
        gl!.getUniformLocation(program, n),
      ])
    ) as Record<string, WebGLUniformLocation | null>;
    return {program, loc};
  }

  const surface = link(screen, material);
  const orb = link(geometry, fragment);

  return {
    draw(
      clock: number[],
      signal: number[],
      tint: number[],
      accent: number[],
      small: boolean,
      speaking: boolean
    ) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      for (const {program, loc} of [surface, orb]) {
        gl.useProgram(program);
        gl.uniform4fv(loc.clockState, clock);
        gl.uniform4fv(loc.signalState, signal);
        gl.uniform3fv(loc.tint, tint);
        gl.uniform3fv(loc.accent, accent);
        gl.uniform1f(loc.pixels, canvas.width);
        gl.uniform1f(loc.speaking, speaking ? 1 : 0);
        if (program === surface.program) {
          gl.disable(gl.BLEND);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        } else {
          gl.enable(gl.BLEND);
          gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.uniform1i(loc.points, 0);
          gl.drawArrays(gl.LINES, 0, 41 * 384);
          gl.uniform1i(loc.points, 1);
          gl.drawArrays(gl.POINTS, 0, small ? 2200 : 6200);
        }
      }
    },
    close() {
      gl.deleteProgram(surface.program);
      gl.deleteProgram(orb.program);
    },
  };
}
