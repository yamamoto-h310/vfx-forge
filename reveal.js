import { gradient, mix, pulse, ramp, turn } from './optics.js';
import { jewel } from './telop.js';

const floor = 157;

function orbit(f, y, radius, width, alpha, offset = 0, span = 1, color = f.a) {
  if (radius < 1 || alpha < 0.001) return;
  function point(u) {
    const a = turn * (offset + span * u);
    const z = Math.sin(a);
    return [radius * Math.cos(a), y + z * radius * f.tilt, z];
  }
  f.strip(point, width, [color, f.b, color], alpha, {
    steps: Math.ceil(130 * span),
    softness: 1.6,
    taper: span === 1 ? 0 : 0.62,
    edge: true,
  });
}

function platform(f, radius, intensity = 1) {
  const build = f.travel(0, 0.24),
    release = 1 - ramp(f.t, 0.58, 0.94);
  const r = radius * build,
    alpha = release * intensity;
  if (r < 1) return;
  orbit(f, floor, r, 1.3, alpha);
  orbit(f, floor, r * 0.94, 3, alpha * 0.87, f.t * 0.4, 0.47);
  orbit(f, floor, r * 1.07, 0.8, alpha * 0.9, 0.42 - f.t * 0.18, 0.43);
  if (f.visible(-1)) f.glow(0, floor, r * 1.7, r * f.tilt * 1.7, f.a, build * alpha);
  const angle = turn * (0.37 * f.t + 0.05);
  const z = Math.sin(angle);
  if (f.visible(z))
    f.flare(r * Math.cos(angle), floor + r * z * f.tilt, 11, pulse(f.t, 0.02, 0.66) * intensity);
}

function rise(f) {
  platform(f, 138, 0.8);
  const travel = f.travel(0.1, 0.81),
    y = floor - 336 * travel;
  const alpha = ramp(f.t, 0.07, 0.21) * (1 - ramp(f.t, 0.7, 0.89));
  orbit(f, y, 123, 2.2, alpha);
  for (let i = 1; i <= 8; i++) orbit(f, y + i * 5, 122 - i * 0.4, 0.82, alpha * (1 - i / 9) * 0.7);
  if (f.visible(-1)) {
    f.glow(0, y, 189, 54 * f.radius, f.a, alpha);
    const light = gradient(f.ctx, [0, y], [0, y + 95], [f.a + '75', f.a + '00']);
    f.box(-118, y, 236, Math.min(95, floor - y), light, alpha * 0.58);
  } else f.flare(0, y + 123 * f.tilt, 14, alpha);
  for (const p of f.particles) {
    if (!f.visible(p.drift)) continue;
    const x = Math.cos(p.angle) * 124;
    f.mote(p, x, y + 96 * p.radius * f.spread, alpha * p.life);
  }
}

function floorPulse(f) {
  platform(f, 93);
  for (let i = 0; i < 3; i++) {
    const delay = i * 0.105,
      travel = f.travel(delay, delay + 0.7);
    const r = 22 + 201 * travel;
    orbit(f, floor, r, 5 - 1.3 * i, pulse(travel, 0, 1) ** 0.54);
    orbit(f, floor, r + 9, 0.8, pulse(travel, 0, 1));
  }
  for (const p of f.particles) {
    const z = Math.sin(p.angle),
      r = 65 + f.t * 150 * p.speed;
    if (f.visible(z))
      f.mote(p, r * Math.cos(p.angle), floor + r * z * f.tilt, pulse(f.t, p.delay, 0.88));
  }
}

function columns(f) {
  const curtain = f.c.broadcastStyle === 'curtain';
  const n = f.c.amount;
  platform(f, curtain ? 164 : 115, 0.86);
  for (const p of f.particles) {
    const side = p.drift < 0 ? -1 : 1;
    const z = Math.sin(p.angle);
    if (!f.visible(z)) continue;
    const start = p.delay * 0.36;
    const high = f.travel(start, 0.48 + start),
      clear = f.travel(0.31 + start, 0.81 + start);
    const x = curtain ? p.drift * 126 + side * clear * 91 : Math.cos(p.angle) * 99;
    const base = floor + z * 85 * f.tilt;
    const top = base - (284 + p.radius * 116) * high;
    const y = curtain ? -197 : top,
      end = curtain ? mix(y, base, high) : base;
    const v = ramp(f.t, start, 0.18 + start) * (1 - ramp(f.t, 0.57 + start, 0.91 + start));
    const w = (p.index % 5 ? 1.5 : 13) * p.size * f.weight;
    const offset = curtain ? side * clear * 44 : p.drift * -16;
    const paint = gradient(
      f.ctx,
      [x, y],
      [x, end + 0.01],
      [f.a + '00', f.a + '84', f.a, f.b, f.a + '00'],
    );
    const opacity = ((z < 0 ? 0.4 : 0.14) * v * 55) / n;
    f.polygon(
      [
        [x - w, y],
        [x + w * 0.65, y],
        [x + w * 0.3 + offset, end],
        [x - w * 0.5 + offset, end],
      ],
      paint,
      opacity,
      'coreLevel',
      'lighter',
    );
    const tip = curtain ? end : top + 19;
    f.mote(p, x + (curtain ? offset : 0), tip, v);
    if (p.index % 9 === 0) f.glow(x, (y + end) / 2, 29 * f.radius, (end - y) * 0.62, f.a, v * 0.4);
  }
}

function lattice(f) {
  const contour = f.c.broadcastStyle === 'contour';
  const sides = contour ? 16 : 6;
  const point = (i, u) => {
    const angle = (turn * i) / sides + (contour ? u * 1.82 + f.t * 0.7 : 0.3 + f.t * 0.3);
    const r = contour ? 87 + Math.sin(Math.PI * u) * 45 : 118;
    return [Math.cos(angle) * r, floor - 326 * u + Math.sin(angle) * r * f.tilt, Math.sin(angle)];
  };
  platform(f, 122, 0.62);
  for (let i = 0; i < sides; i++) {
    const delay = (i / sides) * 0.21,
      end = f.travel(0.03 + delay, 0.48 + delay),
      start = f.travel(0.5 + delay, 0.79 + delay);
    const alpha = ramp(f.t, delay, 0.19 + delay) * (1 - ramp(f.t, 0.59 + delay, 0.86 + delay));
    if (end <= start) continue;
    f.strip((u) => point(i, mix(start, end, u)), contour ? 2 : 1.2, [f.a, f.b, f.a], alpha, {
      softness: 1.2,
      taper: contour ? 0.7 : 0,
    });
    if (!contour) {
      for (let j = 0; j <= 5; j++) {
        const level = j / 5;
        const trace = ramp(end, level - 0.09, level + 0.01) * (1 - ramp(start, level, level + 0.1));
        if (trace <= 0) continue;
        const a = point(i, level),
          b = point(i + 1, level);
        f.strip(
          (u) => a.map((v, k) => mix(v, b[k], u * trace)),
          j % 5 === 0 ? 1.8 : 0.6,
          [f.a, f.b],
          alpha * 0.76 * trace,
          { steps: 4, taper: 0 },
        );
      }
    }
    const [x, y, z] = point(i, end);
    if (f.visible(z)) {
      f.flare(x, y, 6, alpha);
      f.mote(f.particles[i % f.particles.length], x, y, alpha, 1.8);
    }
  }
}

function pixels(f) {
  platform(f, 125, 0.6);
  for (const p of f.particles) {
    if (!f.visible(p.drift)) continue;
    const level = (p.index % 23) / 22;
    const age = (f.t - 0.06 - level * 0.31 - p.delay * 0.44) / 0.46;
    if (age < 0 || age > 1) continue;
    const x = Math.round((Math.cos(p.angle) * 115) / 12) * 12;
    const y = floor - level * 308 + Math.pow(1 - age, 3) * 82;
    const s = 3 + 6 * p.radius * f.weight,
      v = pulse(age, 0, 1) ** 0.55;
    const paint = gradient(f.ctx, [x, y], [x, y + 50], [f.a + '99', f.a + '00']);
    f.box(x, y, s, 50 * f.trail, paint, v * 0.46);
    f.box(x, y, s, s, p.index % 5 ? f.a : f.b, v);
    f.mote(p, x + s / 2, y, v);
    if (p.index % 7 === 0) f.glow(x, y, 27, 31, f.a, v * 0.52);
  }
}

function helix(f) {
  platform(f, 146, 0.85);
  const lead = f.travel(0.035, 0.84);
  const tail = Math.max(0, lead - f.c.trailLength / 100, f.travel(0.49, 1));
  if (lead <= tail) return;
  const alpha = ramp(f.t, 0.03, 0.19) * (1 - ramp(f.t, 0.68, 0.97));
  function point(arm, v, offset = 0) {
    const angle = arm * Math.PI + (v * turn * f.c.twist) / 10 + f.t * 2.5 + offset * 0.025;
    const z = Math.sin(angle),
      r = 135 - 39 * v + offset * 0.56;
    return [Math.cos(angle) * r, floor - 333 * v + z * r * f.tilt + offset * Math.cos(v * 7 + arm), z];
  }
  for (let arm = 0; arm < 2; arm++) {
    const color = arm === 0 ? f.a : f.b;
    for (const [offset, weight, strength] of [
      [0, 23, 0.19],
      [-10, 0.7, 0.7],
      [9, 1, 0.65],
      [0, 7, 0.96],
      [2, 1.3, 1],
    ]) {
      f.strip(
        (u) => point(arm, mix(tail, lead, u), offset),
        weight,
        [f.a, color, f.b, color],
        strength * alpha,
        { steps: 220, taper: 0.77, softness: weight === 7 ? 1.6 : 0, edge: weight === 7 },
      );
    }
    const [x, y, z] = point(arm, lead);
    if (f.visible(z)) {
      f.flare(x, y, 13, alpha);
      f.glow(x, y, 64 * f.radius, 44 * f.radius, color, alpha);
    }
  }
  for (const p of f.particles) {
    const [x, y, z] = point(p.index % 2, mix(tail, lead, p.kind), p.drift * 44 * f.spread);
    if (f.visible(z)) f.mote(p, x, y, alpha * pulse(f.life, p.delay * 0.38, 1), 1.25);
  }
}

function portal(f) {
  const open = f.travel(0, 0.38),
    release = f.travel(0.54, 1);
  const v = ramp(f.t, 0, 0.2) * (1 - release);
  function point(angle, r) {
    return [Math.cos(angle) * r * open, Math.sin(angle) * r * 1.21 - 8, Math.sin(angle)];
  }
  for (let i = 0; i < 14; i++) {
    const angle = (i * turn) / 14 + f.t * 1.15;
    const radius = 133 + release * 49 + (i % 2) * 6;
    f.strip((u) => point(angle + u * 0.417, radius), i % 2 ? 5 : 13, [f.a, f.b, f.a], v * 0.84, {
      edge: true,
      taper: 0.15,
      softness: 1,
    });
  }
  for (let i = 0; i < 3; i++) {
    f.strip((u) => point(u * turn, 118 + i * 4 + release * 54), i + 1, [f.a, f.b, f.a], v * 0.65, {
      taper: 0,
      steps: 168,
      softness: 1,
    });
  }
  for (const p of f.particles) {
    const [x, y, z] = point(p.angle - f.t * 0.6, 150 + (p.radius * 48 + release * 50) * f.spread);
    if (!f.visible(z)) continue;
    f.mote(p, x, y, v);
    if (p.index % 11 === 0) f.flare(x, y, 7, v * p.radius);
  }
  if (f.visible(-1)) f.glow(0, -6, 166 * open, 216, f.a, v);
}

function arrival(f) {
  const burst = f.c.broadcastStyle === 'burst-arrival';
  if (!burst) platform(f, 138);
  if (f.visible(-1)) {
    f.flare(0, burst ? 0 : 135, 41, pulse(f.t, 0, 0.38));
    f.glow(0, burst ? 0 : 105, 224, 158, f.a, pulse(f.t, 0, 0.58));
  }
  for (const p of f.particles) {
    if (!f.visible(p.drift)) continue;
    const delay = p.delay * (burst ? 0.42 : 0.9);
    const age = (f.t - delay) / (burst ? 0.72 : 0.83);
    if (age < 0 || age > 1) continue;
    const point = (u) => {
      const distance = 1 - (1 - Math.max(0, u)) ** 3;
      const r = distance * (88 + p.radius * 150);
      return burst
        ? [Math.cos(p.angle) * r, Math.sin(p.angle) * r * 0.88]
        : [p.drift * (49 + distance * 106), floor - distance * (118 + 229 * p.radius) + 48 * u * u];
    };
    const [x, y] = point(age),
      alpha = pulse(age, 0, 1) ** 0.56;
    f.strip(
      (u) => point(Math.max(0, age - u * 0.14 * f.trail)),
      burst ? p.size * 1.4 : 1,
      [f.b, f.a, f.a + '00'],
      alpha,
      { steps: 12, softness: 1 },
    );
    if (!burst) jewel(f, x, y, alpha * (3 + p.size ** 2), p.drift * 0.27 + age * 0.24, alpha);
    f.mote(p, x, y, alpha);
    if (p.index % 13 === 0) f.flare(x, y, 8, alpha);
  }
}

function ripple(f) {
  for (let i = 0; i < 6; i++) {
    const delay = i * 0.065,
      e = f.travel(delay, 0.65 + delay);
    const alpha = pulse(e, 0, 1) ** 0.47;
    const y = floor - 317 * e;
    const r = 53 + 95 * Math.sin(Math.PI * e);
    orbit(f, y, r, 4, alpha, f.t + i * 0.23, 0.92, i % 2 ? f.a : f.b);
    orbit(f, y + 6, r, 0.9, alpha * 0.72);
    if (f.visible(-1)) f.glow(0, y, r * 1.4, 46, f.a, alpha * 0.45);
    const p = f.particles[i],
      z = Math.sin(p.angle + f.t * 2);
    if (f.visible(z)) {
      const x = r * Math.cos(p.angle + f.t * 2);
      f.flare(x, y + r * z * f.tilt, 9, alpha);
      f.mote(p, x, y + r * z * f.tilt, alpha, 2);
    }
  }
}

export const reveals = {
  'scan-rise': rise,
  wireframe: lattice,
  'light-pillar': columns,
  'floor-ring': floorPulse,
  'pixel-build': pixels,
  contour: lattice,
  spiral: helix,
  portal,
  'star-arrival': arrival,
  'burst-arrival': arrival,
  curtain: columns,
  ripple,
};
