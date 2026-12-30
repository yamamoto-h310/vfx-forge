import { drawAnimatedTexture } from './motion.js';
import { clamp01, smooth01, onset } from './motion-model.js';
import { projectileGeometry } from './projectile-model.js';

const FIELD_SIZE = 160;
const FRAME_SAMPLES = 24;
const profileCache = [];
let probeCanvas, probeCtx;

export function projectileCenter() { return [0, 0]; }

export function emissionSchedule(config) {
  const hit = onset(config);
  const ranges = { slash: [hit + .065, hit + .285], impact: [hit + .055, hit + .23],
    magic: [.14, .70], projectile: [.12, .76], aura: [.10, .70] };
  const [start, end] = ranges[config.type];
  return Array.from({ length: FRAME_SAMPLES }, (_, i) => start + (end - start) * i / (FRAME_SAMPLES - 1));
}

// Analyze the actual animated body at the particle's birth time. Transparent
// holes and image padding never become emitters, including cross/slanted slashes.
export function buildEmitterField(rgba, size, type, time, previous = null) {
  const energy = new Float32Array(size * size);
  let totalEnergy = 0, cx = 0, cy = 0, minX = 1, minY = 1, maxX = -1, maxY = -1;
  for (let i = 0; i < energy.length; i++) {
    const a = rgba[i * 4 + 3] / 255, light = Math.max(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) / 255;
    if (a < .22 || light < .35) continue;
    const x = (i % size + .5) / size - .5, y = (Math.floor(i / size) + .5) / size - .5;
    const value = a ** 1.5 * light ** 2.5;
    energy[i] = value; totalEnergy += value; cx += x * value; cy += y * value;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  cx /= totalEnergy || 1; cy /= totalEnergy || 1;
  const spanX = maxX - minX, spanY = maxY - minY;
  const indices = [], cumulative = [];
  let total = 0;
  for (let i = 0; i < energy.length; i++) {
    let weight = energy[i];
    if (!weight) continue;
    const x = (i % size + .5) / size - .5, y = (Math.floor(i / size) + .5) / size - .5;
    const radius = Math.hypot(x, y);
    if (type === 'slash' || type === 'impact') {
      const newlyVisible = Math.max(0, weight - (previous?.[i] || 0)) / weight;
      weight *= .18 + newlyVisible * 4;
      if (type === 'impact') weight *= .25 + radius * 4;
    }
    if (type === 'magic') weight *= smooth01((radius - .17) / .06);
    if (type === 'projectile') {
      if (x > cx + spanX * .04 || x < minX + spanX * .24) continue;
      weight *= .5 + (cx - x) / Math.max(spanX, .01);
    }
    if (type === 'aura') {
      if (y < minY + spanY * .56) continue;
      weight *= .3 + .7 * smooth01((y - cy) / Math.max(spanY * .5, .01));
    }
    if (weight <= .00001) continue;
    total += weight; indices.push(i); cumulative.push(total);
  }
  return { size, time, indices: new Uint16Array(indices), cumulative: new Float32Array(cumulative), total, energy };
}

export function sampleEmitter(field, quantile) {
  if (!field.indices.length) return null;
  const target = clamp01(quantile) * field.total;
  let low = 0, high = field.indices.length - 1;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (field.cumulative[mid] < target) low = mid + 1; else high = mid;
  }
  const pixel = field.indices[low];
  return { x: (pixel % field.size + .5) / field.size - .5,
    y: (Math.floor(pixel / field.size) + .5) / field.size - .5, pixel, birth: field.time };
}

function profileFor(image, config) {
  // Scale, rotation, particle count, duration and halo strength do not change
  // the body's emitting surface. Apply scale/rotation after selecting a point.
  const key = [config.type, config.flow, config.flowRegion, config.flowMask, config.attack, config.linger, config.seed].join(':');
  const index = profileCache.findIndex(item => item.image === image && item.key === key);
  if (index >= 0) {
    const [entry] = profileCache.splice(index, 1); profileCache.push(entry); return entry.frames;
  }
  if (!probeCanvas) {
    probeCanvas = document.createElement('canvas'); probeCanvas.width = probeCanvas.height = FIELD_SIZE;
    probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });
  }
  const normalized = { ...config, scale: 1, rotation: 0, glow: 0 };
  let previous = null;
  const frames = emissionSchedule(config).map(time => {
    probeCtx.clearRect(0, 0, FIELD_SIZE, FIELD_SIZE);
    drawAnimatedTexture(probeCtx, FIELD_SIZE, FIELD_SIZE, image, normalized, time);
    const field = buildEmitterField(probeCtx.getImageData(0, 0, FIELD_SIZE, FIELD_SIZE).data, FIELD_SIZE, config.type, time, previous);
    previous = field.energy;
    const { energy, ...compact } = field; return compact;
  });
  profileCache.push({ image, key, frames });
  if (profileCache.length > 6) profileCache.shift();
  return frames;
}

export function bindEmission(particle, point, config, geometry = { axis: [1,0] }) {
  const { x, y, birth } = point, angle = Math.atan2(y, x), speed = particle.speed;
  let vx, vy, gravity = 0;
  if (config.type === 'slash') {
    // Clockwise along the blade, then slightly outward from its surface.
    vx = (-Math.sin(angle) * .20 + Math.cos(angle) * .17) * speed;
    vy = (Math.cos(angle) * .20 + Math.sin(angle) * .17) * speed;
    gravity = .10;
  } else if (config.type === 'impact') {
    vx = Math.cos(angle) * (.19 + .14 * speed); vy = Math.sin(angle) * (.19 + .14 * speed); gravity = .12;
  } else if (config.type === 'magic') {
    vx = -Math.sin(angle) * .055 + Math.cos(angle) * .02;
    vy = Math.cos(angle) * .055 + Math.sin(angle) * .02;
  } else if (config.type === 'projectile') {
    // Eject along the original's tail while the body stays fixed in the frame.
    const [ax,ay]=geometry.axis, back=.25+particle.radius*.24, spread=particle.drift*.07;
    vx=-ax*back-ay*spread; vy=-ay*back+ax*spread;
  } else { vx = particle.drift * .025; vy = -.16 - .09 * speed; }
  const center = config.type === 'projectile' ? projectileCenter(birth) : [0, 0];
  const life = Math.min(.96 - birth, .17 + particle.life * (.19 + config.linger * .0014));
  return { particle, birth, life, source: point,
    x: center[0] + (x - center[0]) * config.scale, y: center[1] + (y - center[1]) * config.scale,
    vx: vx * config.scale, vy: vy * config.scale, gravity: gravity * config.scale };
}

export function createEmissions(model, image) {
  if (!image) return [];
  if (model.emitterImage === image && model.emissions) return model.emissions;
  const { config } = model, fields = profileFor(image, config);
  const geometry=config.type==='projectile' ? projectileGeometry(image) : undefined;
  model.emissions = model.particles.slice(0, config.amount).flatMap(particle => {
    const field = fields[Math.min(fields.length - 1, Math.floor(particle.delay / .33 * fields.length))];
    const point = sampleEmitter(field, particle.kind);
    // A dark/invisible frame has no emitter. Never substitute the canvas center.
    return point ? [bindEmission(particle, point, config, geometry)] : [];
  });
  model.emitterImage = image;
  return model.emissions;
}

export function particlePosition(emission, age, config) {
  const travel = (1 - Math.exp(-age * 2.2)) / 2.2;
  const sway = config.type === 'aura'
    ? (Math.sin(age * 8 + emission.particle.phase) - Math.sin(emission.particle.phase)) * age * .045 * config.flow / 100 * config.scale : 0;
  return [emission.x + emission.vx * travel + sway,
    emission.y + emission.vy * travel + emission.gravity * age * age];
}
