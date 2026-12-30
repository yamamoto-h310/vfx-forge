import { auraFlow, lifeEnvelope } from './motion-model.js';
import { projectileGeometry } from './projectile-model.js';
import { makeFlowMask, MASK_SIZE } from './flow-mask.js';

const vertexSource = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_position.x * .5 + .5, .5 - a_position.y * .5);
  gl_Position = vec4(a_position, 0., 1.);
}`;

const fragmentSource = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_image, u_halo, u_flowMask;
uniform float u_time, u_type, u_scale, u_angle, u_flow, u_masked, u_glow, u_attack, u_linger, u_seed;
uniform vec3 u_hot;
uniform vec2 u_core, u_axis;
float sat(float x) { return clamp(x, 0., 1.); }
float sm(float x) { x = sat(x); return x*x*(3.-2.*x); }
float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7))+u_seed)*43758.5453); }
float noise(vec2 p) {
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
float fbm(vec2 p) { return noise(p)*.57+noise(p*2.03+17.)*.28+noise(p*4.09+31.)*.15; }
vec2 field(vec2 p,float t) { return vec2(fbm(p*3.+vec2(t,-t*.7)),fbm(p*3.+vec2(12.-t*.6,t)))-.5; }
mat2 rot(float a) { return mat2(cos(a),-sin(a),sin(a),cos(a)); }
float envelope(float t,float rise,float end) { return sm(t/rise)*(1.-sm((t-end)/(1.-end))); }
vec4 source(vec2 uv) {
  if (min(uv.x,uv.y)<0. || max(uv.x,uv.y)>1.) return vec4(0);
  vec4 body=texture2D(u_image,uv);
  return body+texture2D(u_halo,uv)*u_glow*.78*(1.-body.a);
}
void main() {
  float t=u_time;
  if (t<=0. || t>=1.) { gl_FragColor=vec4(0); return; }
  vec2 p=rot(u_angle)*(v_uv-.5)*2./(.79*u_scale), src=p;
  float flow=u_flow*(u_masked<.5 ? 1. : texture2D(u_flowMask,clamp(p*.5+.5,0.,1.)).r);
  float hit=.055+(1.-u_attack)*.065, mask=1., gain=1.;
  vec4 extra=vec4(0);
  if (u_type<.5) {
    float r=length(p), a=atan(p.y,p.x);
    float along=sat(.5+.38*p.y+.12*sin(a+.5));
    float age=t-hit-(.19-.055*u_attack)*along;
    float bend=flow*(.48*(1.-sm((t-hit)/.35))*(r-.2)+.16*sin(a*2.-t*5.)*sm(t/.25));
    src=rot(bend)*p/(.82+.19*sm((age+.035)/.20));
    src+=field(src,t*2.7)*flow*(.025+.10*sm(age/.6));
    float erosion=sm((age-(.12+.16*u_linger))/(.25+.13*u_linger));
    float grain=fbm(src*9.+vec2(-t*3.,t*4.));
    mask=sm(age/.075)*(1.-smoothstep(grain-.15,grain+.15,erosion))*(1.-sm((t-.82)/.18));
    gain=1.+.15*exp(-pow((age-.09)/.055,2.));
  } else if (u_type<1.5) {
    float r=length(p);
    float rings=mix(-.22,.18,sm((r-.38)/.16))+mix(0.,-.27,sm((r-.72)/.1));
    src=rot(t*rings)*p/(.88+.12*sm(t/.28));
    src+=field(src,t*1.2)*flow*.045*sm((r-.62)/.3);
    mask=envelope(t,.2,.70+.10*u_linger); gain=.88+.12*sin(t*13.);
  } else if (u_type<2.5) {
    float e=sat((t-hit)/(1.-hit)), a=atan(p.y,p.x);
    float lobe=sin(a*5.+e*3.)*.09+sin(a*9.-e*5.)*.045;
    float expansion=.30+.79*(1.-pow(1.-sat(e/.68),3.));
    src=p/(expansion*(1.+flow*lobe*sm(e/.2)));
    src=rot(flow*.12*sin(a*3.+e*4.)*e)*src;
    src+=field(src*1.5,e*3.)*flow*(.05+.25*e);
    float grain=fbm(src*6.+vec2(0,-e*3.));
    float erosion=sm((e-(.22+.12*u_linger))/(.61-.08*u_linger));
    mask=sm((t-hit)/.095)*(1.-smoothstep(grain-.20,grain+.20,erosion))*(1.-sm((t-.86)/.14));
    gain=1.08-.26*e;
    float flash=sm((t-hit)/.035)*(1.-sm((t-hit-.045)/.11));
    float light=exp(-dot(p,p)*100.)*flash*.60;
    extra=vec4(mix(u_hot,vec3(1),.75)*light,light);
  } else if (u_type<3.5) {
    // Fixed image-space anchor. Motion happens inside the core and along the tail.
    vec2 d=p-u_core, side=vec2(-u_axis.y,u_axis.x);
    float along=dot(d,u_axis), across=dot(d,side), radius=length(d);
    float tail=sm(-along/.9), core=exp(-dot(d,d)*9.);
    float phase=t*24.;
    float curl=flow*core*(.85*sin(t*10.-radius*7.)+.3*sin(t*17.+radius*11.));
    src=u_core+rot(curl)*d;
    src+=side*flow*tail*(sin(along*8.+phase)*.075+sin(along*17.+phase*1.6)*.032);
    src+=u_axis*flow*tail*sin(along*11.+phase*1.25)*.05;
    src+=field(p+u_axis*t*2.5,t*2.)*flow*tail*.10;
    float stream=fbm(vec2(along*6.+t*9.,across*13.-t*.7));
    float life=envelope(t,.08+(1.-u_attack)*.1,.73+.13*u_linger);
    mask=life*(1.-flow*tail*.46*(1.-sm((stream-.2)/.55)));
    gain=1.+flow*(.14*core*sin(t*18.-radius*16.)+.20*tail*sm((stream-.38)/.28));
    float light=exp(-dot(d,d)*95.)*life*u_glow*(.22+.065*sin(t*19.));
    extra=vec4(mix(u_hot,vec3(1),.7)*light,light);
  } else {
    src=vec2(p.x+flow*(sin(p.y*5.5+t*8.)*.075+sin(p.y*11.-t*5.+p.x*2.)*.025),
      p.y+flow*sin(p.x*5.+p.y*3.-t*6.)*.055);
    src+=field(p*1.2+vec2(0,t*2.5),t)*flow*.12;
    float grain=fbm(src*5.+vec2(0,t*4.));
    mask=envelope(t,.19,.72+.10*u_linger)*(.65+.35*sm(grain));
    gain=.95+.06*sin(t*10.+p.y*3.);
  }
  vec4 body=source(src*.5+.5)*sat(mask);
  body.rgb=min(body.rgb*gain,vec3(body.a));
  gl_FragColor=extra+body*(1.-extra.a);
}`;

class FlowRenderer {
  constructor() {
    this.canvas = document.createElement('canvas');
    const gl = this.gl = this.canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGLを利用できません');
    const shader = (type, source) => {
      const item = gl.createShader(type); gl.shaderSource(item, source); gl.compileShader(item);
      if (!gl.getShaderParameter(item, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(item));
      return item;
    };
    const program = this.program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragmentSource)); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]), gl.STATIC_DRAW);
    const pos = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(pos); gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    this.uniforms = Object.fromEntries(['time','type','scale','angle','flow','masked','glow','attack','linger','seed','hot','core','axis'].map(name => [name,gl.getUniformLocation(program, 'u_'+name)]));
    this.textures = [gl.createTexture(), gl.createTexture(), gl.createTexture()];
    gl.uniform1i(gl.getUniformLocation(program,'u_image'),0); gl.uniform1i(gl.getUniformLocation(program,'u_halo'),1);
    gl.uniform1i(gl.getUniformLocation(program,'u_flowMask'),2);
  }
  upload(image) {
    if (this.image === image) return;
    const gl = this.gl, halo = document.createElement('canvas'); halo.width=halo.height=256;
    const ctx=halo.getContext('2d'); ctx.filter='blur(4px)'; ctx.drawImage(image,0,0,256,256);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    [image,halo].forEach((source,index)=>{
      gl.activeTexture(gl.TEXTURE0+index); gl.bindTexture(gl.TEXTURE_2D,this.textures[index]);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
    });
    this.image=image;
  }
  draw(ctx,width,height,image,config,t) {
    const gl=this.gl;
    if (gl.isContextLost()) throw new Error('描画コンテキストが失われました。ページを再読み込みしてください');
    if (this.canvas.width!==width || this.canvas.height!==height) { this.canvas.width=width; this.canvas.height=height; }
    this.upload(image); gl.viewport(0,0,width,height);
    const maskKey=(config.flowRegion||'all')+':'+(config.flowMask||'');
    if(this.maskKey!==maskKey||this.maskImage!==image){
      gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,this.textures[2]);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,MASK_SIZE,MASK_SIZE,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,makeFlowMask(config,image));
      this.maskKey=maskKey;this.maskImage=image;
    }
    const values={time:t,type:['slash','magic','impact','projectile','aura'].indexOf(config.type),scale:config.scale,
      angle:config.rotation*Math.PI/180,flow:config.flow/100,masked:config.flowRegion&&config.flowRegion!=='all'?1:0,glow:config.glow/100,attack:config.attack/100,linger:config.linger/100,seed:(config.seed%997)/17};
    for (const [name,value] of Object.entries(values)) gl.uniform1f(this.uniforms[name],value);
    if (config.type==='projectile') {
      const {core,axis}=projectileGeometry(image);
      gl.uniform2fv(this.uniforms.core,core);gl.uniform2fv(this.uniforms.axis,axis);
    }
    const color=parseInt(config.secondary.slice(1),16); gl.uniform3f(this.uniforms.hot,(color>>16)/255,((color>>8)&255)/255,(color&255)/255);
    gl.drawArrays(gl.TRIANGLES,0,6); ctx.drawImage(this.canvas,0,0,width,height);
  }
}

const renderers = new WeakMap();
export function drawAnimatedTexture(ctx,width,height,image,config,t) {
  if (!image || t<=0 || t>=1) return;
  let renderer=renderers.get(ctx);
  if (!renderer) {
    try { renderer=new FlowRenderer(); ctx.canvas.dataset.renderer='webgl-flow'; }
    catch(error) { renderer={fallback:true}; ctx.canvas.dataset.renderer='canvas-fallback'; ctx.canvas.dataset.rendererError=error.message; }
    renderers.set(ctx,renderer);
  }
  if (!renderer.fallback) return renderer.draw(ctx,width,height,image,config,t);
  const size=Math.min(width,height)*.79*config.scale, offset=config.type==='projectile'||(config.flowRegion&&config.flowRegion!=='all') ? [0,0] : auraFlow(0,0,t,config.flow/100);
  ctx.save(); ctx.translate(width/2+offset[0]*size*.2,height/2+offset[1]*size*.2); ctx.rotate(config.rotation*Math.PI/180);
  ctx.globalAlpha=lifeEnvelope(t); ctx.drawImage(image,-size/2,-size/2,size,size); ctx.restore();
}
