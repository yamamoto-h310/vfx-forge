import { clamp01, smooth01 } from './motion-model.js';
import { motionEase } from './broadcast-settings.js';

export const turn = 2 * Math.PI;
export const ramp = (t, a, b) => smooth01((t - a) / (b - a));
export const pulse = (t, start, end) => Math.sin(Math.PI * clamp01((t - start) / (end - start))) ** 2;
export const mix = (a, b, t) => a + (b - a) * t;

export function gradient(ctx, from, to, colors) {
  const g = ctx.createLinearGradient(...from, ...to);
  colors.forEach((color, index) => g.addColorStop(index / (colors.length - 1), color));
  return g;
}

export class Optics {
  constructor(ctx, config, timing, layer, particles) {
    this.ctx = ctx;
    this.c = config;
    this.a = config.primary;
    this.b = config.secondary;
    this.layer = layer;
    this.particles = particles.slice(0, config.amount);
    this.opacity = timing.opacity;
    this.t = timing.motion;
    this.life = timing.local;
    this.weight = config.lineWeight / 150;
    this.trail = config.trailLength / 55;
    this.spread = config.particleSpread / 100;
    this.tilt = Math.sin((config.ringTilt * Math.PI) / 180);
    this.radius = config.bloomRadius / 18;
    this.light = config.glow / 70;
  }

  travel(begin, end) {
    return motionEase((this.t - begin) / (end - begin), this.c.motionEase);
  }

  visible(z) {
    return this.layer === 'all' || this.layer === (z >= 0 ? 'front' : 'back');
  }

  ink(color, alpha, channel = 'coreLevel', blend = 'source-over') {
    const value = (this.opacity * alpha * this.c[channel]) / 100;
    if (!(value > 0.001)) return false;
    this.ctx.globalAlpha = clamp01(value);
    this.ctx.globalCompositeOperation = blend;
    this.ctx.fillStyle = color;
    return true;
  }

  polygon(points, color, alpha = 1, channel, blend) {
    if (points.length < 3 || !this.ink(color, alpha, channel, blend)) return;
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
    ctx.closePath();
    ctx.fill();
  }

  box(x, y, width, height, color, alpha = 1, channel) {
    if (this.ink(color, alpha, channel)) this.ctx.fillRect(x, y, width, height);
  }

  glow(x, y, rx, ry, color, alpha, channel = 'veilLevel') {
    if (rx <= 0 || ry <= 0 || !this.ink(color, alpha, channel, 'lighter')) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(0.16, color + 'ad');
    g.addColorStop(0.42, color + '46');
    g.addColorStop(0.72, color + '0d');
    g.addColorStop(1, color + '00');
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  flare(x, y, size, alpha = 1) {
    if (alpha <= 0) return;
    const stretch = this.c.flareStretch / 100;
    const ray = size * stretch;
    this.glow(
      x,
      y,
      size * 4 * this.radius,
      size * 2 * this.radius,
      this.a,
      alpha * this.light,
      'flareLevel',
    );
    this.glow(x, y, ray * 9, size * 0.19, this.a, alpha, 'flareLevel');
    this.glow(x, y, ray * 4, size * 0.064, '#ffffff', alpha * 1.4, 'flareLevel');
    this.glow(x, y, size * 0.09, size * 1.3, this.b, alpha * 0.84, 'flareLevel');
    this.glow(x, y, size * 0.65, size * 0.38, '#ffffff', alpha * 1.2, 'flareLevel');
  }

  mote(p, x, y, alpha, scale = 1, color = this.b) {
    if (alpha <= 0 || !this.c.sparkLevel) return;
    const blur = (this.c.depthBlur / 100) * p.kind ** 4;
    const r = (((0.36 + p.size * 0.32) * this.c.particleSize) / 100) * scale;
    const drift = this.c.particleDrift * 0.16;
    x += drift * Math.sin(p.phase + this.life * 5);
    y += drift * Math.cos(p.angle + this.life * 3);
    if (blur > 0.15) {
      const radius = r * (2 + blur * 9);
      this.glow(x, y, radius, radius, color, alpha * 0.48, 'sparkLevel');
      return;
    }
    this.glow(
      x,
      y,
      r * 5 * this.radius,
      r * 5 * this.radius,
      this.a,
      alpha * 0.55 * this.light,
      'sparkLevel',
    );
    if (this.ink(color, alpha, 'sparkLevel', 'lighter')) {
      this.ctx.beginPath();
      this.ctx.arc(x, y, r, 0, turn);
      this.ctx.fill();
    }
  }

  // Sample the two boundaries of a tapered strip and fill the whole face in one pass.
  // Split at the projected depth crossing so both passes share the same edge.
  strip(sample, thickness, colors, alpha = 1, options = {}) {
    if (alpha <= 0 || !this.c.coreLevel) return;
    const { steps = 80, softness = 0, taper = 0.55, channel = 'coreLevel' } = options;
    const points = Array.from({ length: steps + 1 }, (_, i) => sample(i / steps));
    const pairs = points.map(([x, y, z], i) => {
      const prev = points[Math.max(0, i - 1)],
        next = points[Math.min(steps, i + 1)];
      const dx = next[0] - prev[0],
        dy = next[1] - prev[1];
      const radius =
        (thickness * this.weight * 0.5 * Math.sin((i / steps) * Math.PI) ** taper) /
        (Math.hypot(dx, dy) || 1);
      return { x, y, z, nx: -dy * radius, ny: dx * radius };
    });
    const visible = (pair) => pair.z == null || this.visible(pair.z);
    const edge = (p, k) => [p.x + p.nx * k, p.y + p.ny * k];
    const ctx = this.ctx;
    const paint = (group) => {
      if (group.length < 2) return;
      const start = group[0],
        end = group.at(-1);
      const fill =
        typeof colors === 'string'
          ? colors
          : gradient(ctx, [start.x, start.y], [end.x + 0.001, end.y], colors);
      const band = (lo, hi, color, opacity, blend) => {
        const top = group.map((p) => edge(p, lo));
        const bottom = group.map((p) => edge(p, hi)).reverse();
        this.polygon(top.concat(bottom), color, opacity, channel, blend);
      };
      if (softness && this.radius && this.light) {
        for (let i = 1; i <= 7; i++) {
          const spread = 1 + i * i * 0.096 * this.radius;
          band(
            -spread,
            spread,
            this.a,
            (alpha * softness * this.light * 0.063) / (1 + i * 0.35),
            'lighter',
          );
        }
      }
      band(-1, 1, fill, alpha);
      if (options.edge) band(-1, -0.75, this.b, alpha * 0.86, 'lighter');
    };
    let group = visible(pairs[0]) ? [pairs[0]] : [];
    for (let i = 1; i <= steps; i++) {
      const before = pairs[i - 1],
        now = pairs[i];
      if (visible(before) !== visible(now)) {
        const f = before.z / (before.z - now.z),
          cut = {};
        for (const key of ['x', 'y', 'nx', 'ny']) cut[key] = mix(before[key], now[key], f);
        if (visible(before)) {
          group.push(cut);
          paint(group);
          group = [];
        } else group.push(cut);
      }
      if (visible(now)) group.push(now);
    }
    paint(group);
  }
}
