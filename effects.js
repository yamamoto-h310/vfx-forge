import { smooth01 } from './motion-model.js';
import { createEmissions, particlePosition } from './emitters.js';
import { sanitizeMask } from './flow-mask.js';
import {isBroadcast,validBroadcastStyle} from './broadcast-catalog.js';
import {fpsNumber} from './export-model.js';
import {sanitizeBroadcastSettings} from './broadcast-settings.js';
export const TYPES = [
  { id: 'slash', name: '斬撃', subtitle: '刃の軌跡と火花', icon: '╱' },
  { id: 'magic', name: '魔法陣', subtitle: '紋様と魔力粒子', icon: '✧' },
  { id: 'impact', name: '衝撃', subtitle: '爆発と破片', icon: '✳' },
  { id: 'projectile', name: '魔法弾', subtitle: '光球と尾', icon: '◉' },
  { id: 'aura', name: 'オーラ', subtitle: '上昇するエネルギー', icon: '♨' },
  { id: 'telop', name: 'テロップ装飾', subtitle: '放送用の光とアクセント', icon: '━' },
  { id: 'reveal', name: 'バーチャル出現', subtitle: '光柱・リング・スキャン', icon: '◎' },
];

export const PRESETS = [
  { name: '蒼炎の斬撃', type: 'slash', primary: '#33caff', secondary: '#c9f8ff', scale: 1, amount: 72, glow: 72, rotation: -18, duration: 1.2, seed: 1829 },
  { name: '紅蓮の斬撃', type: 'slash', primary: '#ff6937', secondary: '#ffe39b', scale: 1.1, amount: 95, glow: 83, rotation: 12, duration: 1.05, seed: 4281 },
  { name: '秘術の魔法陣', type: 'magic', primary: '#9c76ff', secondary: '#e8dbff', scale: 0.95, amount: 80, glow: 64, rotation: 0, duration: 1.8, seed: 7321 },
  { name: '雷撃の衝撃', type: 'impact', primary: '#f8c94c', secondary: '#fff1b4', scale: 1, amount: 88, glow: 75, rotation: 0, duration: 1.1, seed: 9182 },
  { name: '翠の魔法弾', type: 'projectile', primary: '#65edab', secondary: '#e4ffb4', scale: 1, amount: 70, glow: 68, rotation: -15, duration: 1.4, seed: 5418 },
  { name: '深淵のオーラ', type: 'aura', primary: '#8e5dff', secondary: '#e5bbff', scale: 1.05, amount: 82, glow: 72, rotation: 0, duration: 2.1, seed: 3014 },
];

export const DEFAULT_CONFIG = { ...PRESETS[0], flow: 65, fps: 60 };

export function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
export function frameCount(duration, fps = 30) { return Math.max(1, Math.round(clamp(Number(duration) || 1, 0.4, 6) * fpsNumber(fps))); }

export function sanitizeConfig(input = {}) {
  const base = { ...DEFAULT_CONFIG, ...input };
  return {
    ...sanitizeBroadcastSettings(base),
    name: String(base.name || 'カスタムエフェクト').slice(0, 60),
    type: TYPES.some((item) => item.id === base.type) ? base.type : DEFAULT_CONFIG.type,
    primary: /^#[0-9a-f]{6}$/i.test(base.primary) ? base.primary : DEFAULT_CONFIG.primary,
    secondary: /^#[0-9a-f]{6}$/i.test(base.secondary) ? base.secondary : DEFAULT_CONFIG.secondary,
    scale: clamp(Number(base.scale) || 1, 0.45, 1.5),
    amount: clamp(Math.round(Number(base.amount) || 72), 10, 150),
    glow: clamp(Math.round(Number.isFinite(Number(base.glow)) ? Number(base.glow) : 72), 0, 100),
    rotation: clamp(Math.round(Number(base.rotation) || 0), -180, 180),
    duration: clamp(Number(base.duration) || 1.2, 0.4, isBroadcast(base.type)?6:3),
    attack: clamp(Number.isFinite(Number(base.attack)) ? Math.round(Number(base.attack)) : 75, 0, 100),
    linger: clamp(Number.isFinite(Number(base.linger)) ? Math.round(Number(base.linger)) : 55, 0, 100),
    flow: clamp(Number.isFinite(Number(base.flow)) ? Number(base.flow) : 65, 0, 100),
    flowRegion: ['all','outer','tail','custom'].includes(base.flowRegion) ? (base.flowRegion==='tail'&&base.type!=='projectile'?'outer':base.flowRegion) : 'all',
    flowMask: sanitizeMask(base.flowMask),
    fps: [30,60,29.97,59.94].includes(Number(base.fps)) ? Number(base.fps) : 60,
    broadcastStyle:validBroadcastStyle(base.type,base.broadcastStyle),
    posX:clamp(Number(base.posX)||0,-45,45),posY:clamp(Number(base.posY)||0,-45,45),
    spreadX:clamp(Number(base.spreadX)||100,40,160),spreadY:clamp(Number(base.spreadY)||100,40,160),
    layerMode:['all','front','back'].includes(base.layerMode)?base.layerMode:'all',
    videoSize:['sheet','hd','fhd'].includes(base.videoSize)?base.videoSize:'sheet',
    seed: (Math.round(Number(base.seed) || 1) >>> 0),
    templateId: typeof base.templateId === 'string' ? base.templateId.slice(0, 40) : '',
  };
}

function randomFactory(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let n = value;
    n = Math.imul(n ^ (n >>> 15), n | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

export function createModel(input) {
  const config = sanitizeConfig(input);
  const random = randomFactory(config.seed);
  const particles = Array.from({ length: config.amount * 2 }, (_, index) => ({
    index, angle: random() * Math.PI * 2, radius: 0.12 + random() * 0.88,
    speed: 0.45 + random() * 0.95, size: 0.7 + random() * 2.9,
    delay: random() * 0.33, life: 0.3 + random() * 0.65,
    drift: random() * 2 - 1, kind: random(), phase: random() * Math.PI * 2,
  }));
  return { config, particles };
}

const stamps = new Map();
function stamp(color) {
  if (stamps.has(color)) return stamps.get(color);
  const canvas=document.createElement('canvas'); canvas.width=canvas.height=48;
  const ctx=canvas.getContext('2d'), gradient=ctx.createRadialGradient(24,24,0,24,24,24);
  gradient.addColorStop(0,'#ffffff'); gradient.addColorStop(.13,color);
  gradient.addColorStop(.4,color+'78'); gradient.addColorStop(1,color+'00');
  ctx.fillStyle=gradient; ctx.fillRect(0,0,48,48);
  if (stamps.size>16) stamps.delete(stamps.keys().next().value);
  stamps.set(color,canvas); return canvas;
}

export function renderEffect(ctx,width,height,model,progress,image=null,clear=true) {
  if (!ctx || !model) return;
  const {config}=model, t=clamp(progress,0,1);
  if (clear) ctx.clearRect(0,0,width,height);
  if (t<=0 || t>=1 || !image) return;
  ctx.save(); ctx.translate(width/2,height/2); ctx.rotate(config.rotation*Math.PI/180);
  ctx.globalCompositeOperation='lighter';
  const size=Math.min(width,height), globalFade=1-smooth01((t-.82)/.18);
  for (const emission of createEmissions(model,image)) {
    const p=emission.particle, age=t-emission.birth, unit=age/emission.life;
    if (unit<=0 || unit>=1) continue;
    const fade=smooth01(unit/.10)*(1-smooth01((unit-.22)/.78))*globalFade;
    const [nx,ny]=particlePosition(emission,age,config);
    const [npx,npy]=particlePosition(emission,Math.max(0,age-(config.type==='projectile' ? .045 : .025)),config);
    const x=nx*size,y=ny*size,px=npx*size,py=npy*size;
    const color=p.index%5 ? config.primary : config.secondary;
    const r=(.32+p.size*.25)*(size/512)*config.scale*(.75+.25*fade);
    ctx.globalAlpha=fade*.52;
    ctx.strokeStyle=color; ctx.lineWidth=r*.62; ctx.lineCap='round';
    ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(x,y); ctx.stroke();
    const halo=r*(2+config.glow*.03);
    ctx.globalAlpha=fade*(.45+config.glow*.003);
    ctx.drawImage(stamp(color),x-halo,y-halo,halo*2,halo*2);
  }
  ctx.restore();
}
