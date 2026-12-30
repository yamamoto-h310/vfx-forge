import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createModel, frameCount, sanitizeConfig } from '../effects.js';
import { GAME_TEMPLATES as TEMPLATES, TEMPLATES as ALL_TEMPLATES } from '../templates.js';
import {BROADCAST_TEMPLATES} from '../broadcast-catalog.js';
import {frameDimensions,validateMovieSpec,fpsNumber,fpsFraction,sheetLayout} from '../export-model.js';
import {BROADCAST_FIELDS,BROADCAST_DEFAULTS,broadcastTiming,motionEase} from '../broadcast-settings.js';
import { auraFlow, frameProgress } from '../motion-model.js';
import { buildEmitterField, sampleEmitter, bindEmission, particlePosition, projectileCenter } from '../emitters.js';
import { analyzeProjectile } from '../projectile-model.js';
import { MASK_SIZE,encodeMask,decodeMask,makeFlowMask,sceneToMask,paintMask } from '../flow-mask.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('100 templates cover five families and have generated source images', () => {
  assert.equal(TEMPLATES.length, 100);
  assert.equal(new Set(TEMPLATES.map((item) => item.id)).size, 100);
  assert.equal(new Set(TEMPLATES.map((item) => item.image)).size, 100);
  for (const family of ['slash', 'magic', 'impact', 'projectile', 'aura']) {
    assert.equal(TEMPLATES.filter((item) => item.type === family).length, 20);
  }
  for (const image of new Set(TEMPLATES.map((item) => item.image))) {
    assert.ok(existsSync(path.join(root, image)), `${image} is missing`);
    assert.ok(existsSync(path.join(root, image.replace('generated/', 'thumbs/').replace('.png', '.webp'))), `${image} thumb is missing`);
  }
});

test('seed fixes particle placement while user controls remain bounded', () => {
  const first = createModel({ type: 'impact', seed: 1234, amount: 20 });
  const again = createModel({ type: 'impact', seed: 1234, amount: 20 });
  const changed = createModel({ type: 'impact', seed: 1235, amount: 20 });
  assert.deepEqual(first.particles, again.particles);
  assert.notDeepEqual(first.particles, changed.particles);
  assert.equal(first.particles.length, 40);
  assert.equal(sanitizeConfig({ scale: 99, amount: -3, duration: 99 }).scale, 1.5);
  assert.equal(sanitizeConfig({ scale: 99, amount: -3, duration: 99 }).amount, 10);
  assert.equal(sanitizeConfig({ attack: 999, linger: -50 }).attack, 100);
  assert.equal(sanitizeConfig({ attack: 999, linger: -50 }).linger, 0);
  assert.equal(frameCount(1.3), 39);
});

test('zero intensity survives project loading and export rates are bounded', () => {
  assert.equal(sanitizeConfig({ glow: 0, flow: 0 }).glow, 0);
  assert.equal(sanitizeConfig({ flow: 0 }).flow, 0);
  assert.equal(sanitizeConfig({ fps: 120 }).fps, 60);
  assert.equal(sanitizeConfig({ fps: 30 }).fps, 30);
  for (const fps of [30,60]) {
    const count=frameCount(3,fps);
    assert.equal(count,3*fps);
    assert.equal(frameProgress(0,count),0);
    assert.equal(frameProgress(count-1,count),1);
  }
});

test('aura remains continuous across the former strip-wrap boundary', () => {
  const boundary=1/(.07*22);
  for (const flow of [0,.65,1]) for (const x of [-1,0,1]) for (const y of [-1,0,1]) {
    const before=auraFlow(x,y,boundary-1e-5,flow),after=auraFlow(x,y,boundary+1e-5,flow);
    assert.ok(Math.hypot(after[0]-before[0],after[1]-before[1])<.0001);
  }
});

test('slash sparks originate on the visible blade, never its transparent center', () => {
  const size=64, pixels=new Uint8ClampedArray(size*size*4);
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const dx=x+.5-size/2,dy=y+.5-size/2,r=Math.hypot(dx,dy);
    if (r>20 && r<24 && dx>-9) pixels.set([180,235,255,255],(y*size+x)*4);
  }
  const field=buildEmitterField(pixels,size,'slash',.22);
  const model=createModel({type:'slash',seed:421,amount:150});
  for (const p of model.particles) {
    const source=sampleEmitter(field,p.kind);
    assert.ok(source);
    assert.equal(pixels[source.pixel*4+3],255);
    assert.ok(Math.hypot(source.x,source.y)>.30);
    const emission=bindEmission(p,source,model.config);
    assert.deepEqual(particlePosition(emission,0,model.config),[source.x,source.y]);
    const detached=particlePosition(emission,.12,model.config);
    assert.ok(Math.hypot(detached[0]-source.x,detached[1]-source.y)>.003);
  }
  const empty=buildEmitterField(new Uint8ClampedArray(size*size*4),size,'slash',.05);
  assert.equal(sampleEmitter(empty,.5),null);
});

test('projectile body anchor stays fixed while sparks travel backwards', () => {
  const config=sanitizeConfig({type:'projectile',scale:1.5});
  const p=createModel(config).particles[0], birth=.7,center=projectileCenter(birth);
  const point={x:center[0]-.08,y:center[1]+.02,birth};
  const emission=bindEmission(p,point,config);
  assert.ok(Math.abs(emission.x-(center[0]-.12))<1e-10);
  assert.ok(Math.abs(emission.y-(center[1]+.03))<1e-10);
  assert.ok(particlePosition(emission,.1,config)[0]<emission.x);
  for(const time of [0,.1,.5,.9,1]) assert.deepEqual(projectileCenter(time),[0,0]);
  const diagonal=bindEmission(p,point,config,{axis:[.6,-.8]});
  const moved=particlePosition(diagonal,.1,config);
  assert.ok(moved[0]<diagonal.x && moved[1]>diagonal.y);
});

test('projectile geometry follows diagonal artwork and handles empty sources', () => {
  const size=32,pixels=new Uint8ClampedArray(size*size*4);
  for(const [x,y] of [[4,26],[25,7],[26,6],[27,7]]) pixels.set([255,255,255,255],(y*size+x)*4);
  const geometry=analyzeProjectile(pixels,size);
  assert.ok(geometry.core[0]>.5 && geometry.core[1]<-.5);
  assert.ok(geometry.axis[0]>.5 && geometry.axis[1]<-.5);
  assert.deepEqual(analyzeProjectile(new Uint8ClampedArray(size*size*4),size),{core:[.55,0],axis:[1,0]});
});

test('painted flow area round-trips through settings and preserves the unpainted region', () => {
  const pixels=new Uint8Array(MASK_SIZE*MASK_SIZE);
  paintMask(pixels,[.15,.5],[.45,.5],.1,.7);
  const at=(x,y)=>pixels[Math.floor(y*MASK_SIZE)*MASK_SIZE+Math.floor(x*MASK_SIZE)];
  assert.equal(at(.3,.5),255);assert.equal(at(.8,.5),0);
  assert.ok(at(.3,.58)>0&&at(.3,.58)<255);
  const saved=sanitizeConfig({flowRegion:'custom',flowMask:encodeMask(pixels)});
  assert.deepEqual(decodeMask(saved.flowMask),pixels);
  assert.deepEqual(makeFlowMask(JSON.parse(JSON.stringify(saved))),pixels);
  paintMask(pixels,[.3,.5],[.3,.5],.08,.5,true);
  assert.equal(at(.3,.5),0);assert.equal(at(.17,.5),255);
  assert.equal(decodeMask('https://invalid.example/mask.png'),null);
  assert.ok(makeFlowMask({flowRegion:'custom',flowMask:'invalid'}).every(x=>x===0));
  assert.equal(sanitizeConfig({}).flowRegion,'all');
  assert.ok(makeFlowMask({}).every(x=>x===255));
});

test('painting coordinates track scale and rotation of the original', () => {
  for(const scale of [.45,1,1.5])for(const rotation of [-180,-55,0,70,180]){
    const a=rotation*Math.PI/180,x=.24,y=-.16,s=.79*scale;
    const scene=[.5+(x*Math.cos(a)-y*Math.sin(a))*s,.5+(x*Math.sin(a)+y*Math.cos(a))*s];
    const uv=sceneToMask(...scene,{scale,rotation});
    assert.ok(Math.abs(uv[0]-(x+.5))<1e-10&&Math.abs(uv[1]-(y+.5))<1e-10);
  }
  const tail=makeFlowMask({flowRegion:'tail'});
  assert.equal(tail[64*MASK_SIZE+110],0);assert.equal(tail[64*MASK_SIZE+15],255);
  assert.ok(TEMPLATES.filter(x=>x.type==='projectile').every(x=>x.defaults.flowRegion==='tail'));
});

test('broadcast library has distinct styles balanced by use and tone',()=>{
 assert.equal(ALL_TEMPLATES.length,124);assert.equal(BROADCAST_TEMPLATES.length,24);
 assert.equal(new Set(ALL_TEMPLATES.map(x=>x.id)).size,124);
 for(const type of ['telop','reveal'])for(const tone of ['clean','show'])assert.equal(BROADCAST_TEMPLATES.filter(x=>x.type===type&&x.tone===tone).length,6);
 for(const item of BROADCAST_TEMPLATES){const c=sanitizeConfig({...item.defaults,type:item.type});assert.equal(c.broadcastStyle,item.defaults.broadcastStyle);assert.equal(c.fps,59.94);}
 assert.equal(sanitizeConfig({type:'reveal',broadcastStyle:'unknown'}).broadcastStyle,'scan-rise');
});

test('broadcast rates and dimensions remain exact while game output stays square',()=>{
 assert.equal(fpsFraction(59.94),'60000/1001');assert.equal(fpsNumber(29.97),30000/1001);
 assert.equal(frameCount(6,59.94),360);
 assert.deepEqual(frameDimensions({type:'telop',videoSize:'fhd'},512,true),{width:1920,height:1080});
 assert.deepEqual(frameDimensions({type:'reveal',videoSize:'fhd'},512),{width:512,height:288});
 assert.deepEqual(frameDimensions({type:'slash',videoSize:'fhd'},256,true),{width:256,height:256});
 assert.ok(validateMovieSpec({width:1920,height:1080,frames:120,fps:59.94}));
 assert.equal(validateMovieSpec({width:3840,height:2160,frames:120,fps:59.94}),null);
 assert.equal(validateMovieSpec({width:1920,height:1080,frames:361,fps:60}),null);
 assert.equal(validateMovieSpec({width:1920,height:1080,frames:120,fps:120}),null);
 for(const count of [45,120,360]){const s=sheetLayout(count,512,288);assert.ok(s.columns*s.rows>=count);assert.ok(s.columns*512<=16384&&s.rows*288<=16384);}
});

test('broadcast controls preserve zero layers, clamp invalid values, and round trip',()=>{
 const c=sanitizeConfig({type:'reveal',coreLevel:0,sparkLevel:0,veilLevel:0,flareLevel:0,lineWeight:999,ringTilt:-10,motionEase:'linear',motionDirection:'reverse'});
 for(const key of ['coreLevel','sparkLevel','veilLevel','flareLevel'])assert.equal(c[key],0);
 assert.equal(c.lineWeight,400);assert.equal(c.ringTilt,8);
 assert.deepEqual(sanitizeConfig(JSON.parse(JSON.stringify(c))),c);
 for(const [key] of BROADCAST_FIELDS)assert.ok(Number.isFinite(BROADCAST_DEFAULTS[key]),key);
 assert.equal(sanitizeConfig({type:'reveal'}).motionDirection,'forward');
});

test('broadcast timing delays the effect and fades continuously to transparent',()=>{
 const c={startDelay:20,fadeIn:10,fadeOut:30,motionSpeed:120};
 assert.equal(broadcastTiming(c,.1).opacity,0);assert.equal(broadcastTiming(c,.2).opacity,0);
 assert.equal(broadcastTiming(c,.5).opacity,1);assert.equal(broadcastTiming(c,1).opacity,0);
 assert.ok(broadcastTiming(c,.98).opacity<.1);assert.ok(broadcastTiming(c,.995).opacity<.01);
 assert.equal(motionEase(.5,'linear'),.5);assert.ok(motionEase(.2,'smooth')<motionEase(.2,'punch'));
});
