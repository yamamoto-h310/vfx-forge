import { gradient, mix, pulse, ramp, turn } from './optics.js';

function bevel(f, left, right, y, height, sheen, opacity = 1) {
  if (right - left < 1) return;
  const h = height * f.weight,
    cut = Math.min(h * 0.64, (right - left) / 3);
  const face = gradient(f.ctx, [left, y], [right, y], [f.a, f.b, f.a, f.a]);
  f.polygon(
    [
      [left, y],
      [right, y],
      [right - cut, y + h],
      [left - cut, y + h],
    ],
    face,
    0.88 * opacity,
  );
  f.box(left, y, right - left, 0.9, f.b, opacity);
  if (sheen > left && sheen < right) {
    const span = Math.min(90, sheen - left, right - sheen);
    const reflection = gradient(
      f.ctx,
      [sheen - span, y],
      [sheen + span, y],
      [f.b + '00', f.b, f.b + '00'],
    );
    f.box(sheen - span, y, span * 2, h, reflection, 0.97 * opacity);
  }
}

function glint(f) {
  const x = mix(-342, 342, f.travel(0.04, 0.78));
  const strength = ramp(f.t, 0, 0.14) * (1 - ramp(f.t, 0.72, 0.92));
  const tail = 230 * f.trail;
  f.strip((u) => [x - tail * (1 - u), 40], 2.8, [f.a + '00', f.a, f.b], strength, {
    softness: 2,
    edge: true,
  });
  f.strip((u) => [x - 86 + u * 105, 43 + 3 * u], 0.85, f.b, strength * 0.76);
  f.glow(x, 40, 175, 23, f.a, strength);
  f.flare(x, 40, 15, strength);
  for (const p of f.particles) {
    const age = (f.t - 0.04 - p.kind * 0.68) / 0.26;
    if (age < 0 || age > 1) continue;
    const birth = mix(-342, 342, f.travel(0.04, 0.78)) - age * tail * p.radius;
    f.mote(p, birth, 41 + age ** 2 * p.size * 8 * f.spread, pulse(age, 0, 1));
  }
}

function underline(f) {
  const x = mix(-350, 350, f.travel(0.1, 0.68));
  for (let i = 0; i < 2; i++) {
    const length = 346 - i * 30;
    const left = mix(-length, length, f.travel(0.66 + i * 0.06, 0.96));
    const right = mix(-length, length, f.travel(0.04 + i * 0.08, 0.39 + i * 0.07));
    bevel(f, left, right, 45 + i * 10, i ? 2 : 6, x, i ? 0.7 : 1);
  }
  f.flare(x, 45, 9, pulse(f.t, 0.06, 0.75));
  f.glow(x, 47, 142, 22, f.a, 0.78);
  for (const p of f.particles) f.mote(p, x - p.kind * 95, 51 + p.radius * 8, pulse(f.t, 0.08, 0.69));
}

function brackets(f) {
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const delay = (sx * sy + 1) * 0.047;
      const e = f.travel(delay, 0.33 + delay) - f.travel(0.63 + delay, 0.89 + delay);
      const x = sx * (342 + 52 * (1 - e)),
        y = sy * 46;
      const s = f.weight * 4;
      f.polygon(
        [
          [x, y],
          [x - sx * 64 * e, y],
          [x - sx * (64 * e - s), y - sy * s],
          [x - sx * s, y - sy * s],
          [x - sx * s, y - sy * 21 * e],
          [x, y - sy * (21 * e + s)],
        ],
        f.a,
        e,
      );
      f.box(x + sx * 6, y - sy * 12, 1.3, sy * 12, f.b, e);
      f.flare(x, y, 7, pulse(f.t, delay, 0.5 + delay));
      f.glow(x, y, 40, 28, f.a, e);
      for (const p of f.particles.slice(0, 8))
        f.mote(p, x + sx * p.radius * 22, y + sy * p.kind * 18, pulse(f.t, delay, 0.58 + delay));
    }
}

function telemetry(f) {
  const scan = f.c.broadcastStyle === 'scan';
  const head = f.travel(0.03, 0.84);
  const n = Math.round(f.c.amount * (scan ? 1.9 : 1.15));
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1),
      x = 680 * (u - 0.5),
      energy = Math.exp(-(((u - head) * 10) ** 2));
    const gate =
      ramp(f.t, u * 0.24, u * 0.24 + 0.13) * (1 - ramp(f.t, 0.58 + u * 0.24, 0.75 + u * 0.24));
    if (scan) {
      const h = (i % 5 === 0 ? 8 : 3) + energy * 9;
      f.box(
        x,
        47,
        Math.min(340 / n, 1.4 * f.weight),
        h,
        energy > 0.6 ? f.b : f.a,
        gate * (0.34 + 0.66 * energy),
      );
    } else {
      const r = Math.min(290 / n, (2.3 + energy * 4.5) * f.weight);
      const y = 51 + energy * 9;
      f.polygon(
        [
          [x, y - r],
          [x + r, y],
          [x, y + r],
          [x - r, y],
        ],
        energy > 0.65 ? f.b : f.a,
        gate * (0.68 + 0.32 * energy),
      );
      if (energy > 0.03) f.glow(x, y, 18, 18, f.a, energy * gate);
    }
    if (i % 3 === 0) f.mote(f.particles[i % f.particles.length], x, 60, energy);
  }
  const x = head * 680 - 340;
  if (scan) {
    f.strip((u) => [x + 12 * (u - 0.5), -41 + 82 * u], 1.4, f.b, 0.36);
    for (const y of [-43, 43]) bevel(f, x - 27, x + 10, y, 2, x);
  }
  f.glow(x, 47, 95, 18, f.a, 0.92);
  f.flare(x, 46, 8, pulse(f.t, 0.03, 0.84));
}

function silk(f) {
  for (const side of [-1, 1]) {
    const e = f.travel(side > 0 ? 0.06 : 0, 0.56),
      leave = f.travel(0.49, 0.99);
    const curve = (u, j) => {
      const v = mix(leave, e, u);
      return [
        730 * v - 365,
        side * (51 + Math.sin(v * Math.PI) * (16 + 10 * Math.sin(v * turn + f.t * 6 + j * 0.22))),
      ];
    };
    for (let i = 0; i < 10; i++) {
      f.strip((u) => curve(u, i), i === 4 ? 9 : 0.9, [f.a, f.b, f.a, f.b], i === 4 ? 0.8 : 0.42, {
        edge: i === 4,
      });
    }
    const [x, y] = curve(1, 4);
    f.flare(x, y, 10, pulse(f.t, 0.03, 0.74));
    f.glow(...curve(0.54, 4), 144, 26, f.a, 0.85);
    for (const p of f.particles) f.mote(p, ...curve(p.kind, p.index % 10), pulse(f.t, p.delay, 0.92));
  }
}

export function jewel(f, x, y, r, angle, alpha, prism = false) {
  if (r < 0.1 || alpha < 0.01) return;
  const ctx = f.ctx;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (prism) {
    const edges = [
      [0, -r],
      [r * 0.68, 0],
      [0, r],
      [-r * 0.68, 0],
    ];
    const pivot = [Math.cos(angle * 5) * r * 0.31, -r * 0.17];
    for (let i = 0; i < 4; i++) {
      const a = edges[i],
        b = edges[(i + 1) % 4];
      const face = gradient(ctx, pivot, a, i % 2 ? [f.a, f.b] : ['#ffffff', f.a]);
      f.polygon([pivot, a, b], face, alpha * (0.77 + 0.23 * Math.cos(angle * 5 + i)));
    }
    f.glow(...pivot, r * 1.25, r * 0.7, f.b, 0.48 * alpha * f.light);
    ctx.restore();
    return;
  }
  const cut = 0.14;
  const corners = [
    [0, -r],
    [r * cut, -r * cut],
    [r * 0.84, 0],
    [r * cut, r * cut],
    [0, r],
    [-r * cut, r * cut],
    [-r * 0.84, 0],
    [-r * cut, -r * cut],
  ];
  for (let i = 0; i < 8; i++) {
    const spec = 0.6 + 0.4 * Math.sin(angle * 4 + i * 2);
    f.polygon([[0, 0], corners[i], corners[(i + 1) % 8]], i % 2 ? f.a : f.b, alpha * spec);
  }
  f.glow(0, 0, r * 1.5 * f.radius, r * 1.5 * f.radius, f.a, alpha * 0.54 * f.light);
  ctx.restore();
}

function gems(f) {
  const prism = f.c.broadcastStyle === 'prism';
  for (const p of f.particles) {
    const start = p.kind * 0.53,
      age = (f.t - start) / (0.23 + p.life * 0.34);
    if (age < 0 || age > 1) continue;
    const x = (p.index % 2 ? 1 : -1) * (343 - 315 * p.radius ** 2);
    const sy = p.index % 4 < 2 ? -1 : 1;
    const y = sy * (49 + p.delay * 107 * f.spread + age * 12);
    const v = pulse(age, 0, 1);
    const hero = p.index % 5 === 0;
    const r = (hero ? 16 + p.size * 3 : 3 + p.size) * v ** 0.45 * f.weight;
    jewel(f, x, y, r, p.drift * 0.24 + (prism ? (age - 0.5) * 0.84 : age * 0.23), v, prism);
    if (hero) f.flare(x, y, r * 0.6, v);
    f.mote(p, x + p.drift * 16, y + sy * 9, v);
  }
}

function foil(f) {
  for (const p of f.particles) {
    const age = (f.t - p.delay * 0.7) / (0.66 + p.life * 0.29);
    if (age <= 0 || age >= 1) continue;
    const side = p.index % 2 ? 1 : -1;
    const distance = (1 - (1 - age) ** 2) * (p.kind * 495 - 123) * f.spread;
    const x = side * (341 - distance) + Math.sin(p.angle + age * 9) * 16 * age;
    const y =
      -32 -
      4 * age * (1 - age) * (32 + p.radius * 148) +
      age ** 2 * 45 +
      Math.cos(p.phase + age * 7) * 9;
    const spin = p.phase + age * (5 + p.speed * 7);
    const v = ramp(age, 0, 0.06) * (1 - ramp(age, 0.57, 0.97)) * (1 - ramp(y, -54, -35));
    const w = (2.6 + p.size) * f.weight,
      h = w * (0.65 + p.radius);
    const ctx = f.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p.angle + age * p.drift * 6);
    ctx.scale(Math.cos(spin), 1);
    const color = p.index % 3 ? f.a : f.b;
    const face = gradient(ctx, [-w, -h], [w, h], [color, '#ffffff', color]);
    f.polygon(
      [
        [-w, -h],
        [w, -h * 0.8],
        [w, h],
        [-w, h * 0.75],
      ],
      face,
      v * (0.64 + 0.36 * Math.cos(spin)),
    );
    f.polygon(
      [
        [-w, -h],
        [w, h],
        [-w, h * 0.75],
      ],
      color,
      v * 0.7,
    );
    ctx.restore();
    f.mote(p, x, y - 6, v * 0.56);
    if (p.index % 14 === 0) f.flare(x, y, 5, v * Math.sin(spin) ** 8);
  }
  for (const side of [-1, 1]) f.glow(side * 350, -45, 60, 42, f.a, pulse(f.t, 0, 0.45));
}

function reaction(f) {
  for (const side of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.43,
        delay = Math.abs(i) * 0.024;
      const start = 10 + f.travel(0.21 + delay, 0.76 + delay) * 83;
      const end = 10 + f.travel(delay, 0.25 + delay) * (i % 2 ? 59 : 93);
      if (end <= start) continue;
      const point = (u) => [
        side * (341 + Math.cos(a) * mix(start, end, u)),
        Math.sin(a) * mix(start, end, u),
      ];
      f.strip(point, i % 2 ? 4 : 12, [f.a, f.b], 1, { steps: 8, taper: 0.35 });
      f.mote(f.particles[i + 3], ...point(1), 0.98, 2);
    }
    f.flare(side * 355, 0, 10, pulse(f.t, 0, 0.42));
    f.glow(side * 366, 0, 78, 90, f.a, pulse(f.t, 0.01, 0.62));
  }
}

function sports(f) {
  for (let i = 0; i < 10; i++) {
    const side = i % 2 ? 1 : -1,
      delay = i * 0.019;
    const enter = f.travel(delay, 0.36 + delay),
      leave = f.travel(0.46 + delay, 0.8 + delay);
    const x = mix(-490, 361 - i * 8, enter) + 425 * leave;
    const y = side * (43 + Math.floor(i / 2) * 10);
    const h = side * (i < 2 ? 10 : 4) * f.weight;
    const width = (145 + 210 * (i % 3 === 0)) * f.trail;
    const opacity = enter * (1 - leave);
    const paint = gradient(f.ctx, [x - width, y], [x, y], [f.a + '00', f.a, i % 3 ? f.a : f.b]);
    f.polygon(
      [
        [x - width, y],
        [x, y],
        [x - 14, y + h],
        [x - width - 14, y + h],
      ],
      paint,
      opacity,
    );
    for (let j = 0; j < 3; j++) {
      const offset = x + 6 + j * 10;
      f.polygon(
        [
          [offset, y],
          [offset + 5, y],
          [offset - 9, y + h],
          [offset - 14, y + h],
        ],
        f.b,
        opacity * (1 - j * 0.28),
      );
    }
    if (i < 2) {
      f.flare(x, y, 9, pulse(f.t, delay, 0.5 + delay));
      f.glow(x - 80, y, 180, 20, f.a, opacity);
    }
    f.mote(f.particles[i], x, y + h, opacity);
  }
}

function arch(f) {
  for (const p of f.particles) {
    const side = p.index % 2 ? 1 : -1;
    const age = (f.t - p.delay * 0.72) / 0.77;
    if (age <= 0 || age >= 1) continue;
    const point = (u) => {
      const v = age - u * 0.12 * f.trail;
      return [side * (350 - v * (240 + p.radius * 160)), -31 - (95 + 120 * p.kind) * 4 * v * (1 - v)];
    };
    const intensity = pulse(age, 0, 1) ** 0.55;
    f.strip(point, p.size * 0.8, [f.b, f.a, f.a + '00'], intensity, { steps: 12, softness: 1.7 });
    const [x, y] = point(0);
    f.mote(p, x, y, intensity, 1.6);
    if (p.index % 7 === 0) f.flare(x, y, 6, intensity);
    if (p.index % 5 === 0) f.glow(x, y, 27, 23, f.a, intensity * 0.45);
  }
}

export const telops = {
  glint,
  underline,
  brackets,
  scan: telemetry,
  dots: telemetry,
  ribbon: silk,
  twinkle: gems,
  confetti: foil,
  pop: reaction,
  speed: sports,
  celebrate: arch,
  prism: gems,
};
