import { broadcastTiming } from './broadcast-settings.js';
import { createModel } from './effects.js';
import { Optics, gradient, ramp } from './optics.js';
import { telops } from './telop.js';
import { reveals } from './reveal.js';

export function broadcastTransform(ctx, width, height, c) {
  ctx.translate(width * (0.5 + c.posX / 100), height * (0.5 + c.posY / 100));
  ctx.scale(width / 1000, height / 562.5);
  ctx.rotate((c.rotation * Math.PI) / 180);
  ctx.scale((c.scale * c.spreadX) / 100, (c.scale * c.spreadY) / 100);
}

export function renderBroadcast(ctx, width, height, model, time, layer = model.config.layerMode) {
  const c = model.config;
  const timing = broadcastTiming(c, time);
  if (!timing.opacity) return;
  const isTitle = c.type === 'telop';
  const passes = isTitle ? ['all'] : layer === 'all' ? ['back', 'front'] : [layer];
  const draw = (isTitle ? telops : reveals)[c.broadcastStyle];
  ctx.save();
  try {
    broadcastTransform(ctx, width, height, c);
    if (c.motionDirection === 'reverse') ctx.scale(-1, 1);
    for (const pass of passes) draw(new Optics(ctx, c, timing, pass, model.particles));
  } finally {
    ctx.restore();
  }
}

function titleGuide(ctx, c, text) {
  const plate = gradient(ctx, [-335, -36], [335, 36], ['#09203c', '#18365a', '#101e39']);
  ctx.fillStyle = plate;
  ctx.fillRect(-334, -36, 668, 72);
  ctx.fillStyle = c.primary;
  ctx.fillRect(-334, -36, 4, 72);
  ctx.fillStyle = '#ffffff42';
  ctx.fillRect(-330, -36, 664, 1);
  ctx.fillStyle = '#fff';
  ctx.font = '700 34px "Yu Gothic UI", "Meiryo", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 40), 0, -1, 607);
}

// A faceted glass stand-in with an opaque silhouette for checking occlusion.
function crystalGuide(ctx) {
  function face(vertices, colors) {
    ctx.fillStyle = gradient(ctx, vertices[0], vertices[2], colors);
    ctx.beginPath();
    for (const p of vertices) ctx.lineTo(...p);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#c5edff75';
    ctx.lineWidth = 0.65;
    ctx.stroke();
  }
  const top = [-13, -148],
    base = [13, 127],
    l = [-92, -18],
    r = [91, -35],
    m = [-9, 2],
    k = [29, -74];
  face([top, l, base, r], ['#244775', '#162954']);
  face([top, l, m], ['#c3eeff', '#577fca', '#0e2154']);
  face([top, k, m], ['#fcffff', '#86c3ff', '#5d71bf']);
  face([top, r, k], ['#a1baff', '#487ebb', '#1a275d']);
  face([k, r, m], ['#e2fbff', '#689ede', '#acb7ff']);
  face([m, r, base], ['#19316b', '#293e83', '#83cbff']);
  face([l, m, base], ['#3d65b7', '#16285b', '#6283cd']);
  face([l, [-46, 8], base], ['#baf8ff', '#325888', '#e6f5ff']);
  face([m, [24, 23], base], ['#92deff', '#5478ce', '#a5f2ff']);
}

export function drawBroadcastGuide(ctx, width, height, c, time, text = '番組タイトル', image = null) {
  const title = c.type === 'telop';
  const timing = broadcastTiming(c, time);
  ctx.save();
  broadcastTransform(ctx, width, height, c);
  ctx.globalAlpha = title ? 1 : ramp(timing.motion, 0.16, 0.39);
  if (image) {
    const scale = Math.min(
      (title ? 668 : 205) / image.naturalWidth,
      (title ? 74 : 294) / image.naturalHeight,
    );
    const w = image.naturalWidth * scale,
      h = image.naturalHeight * scale;
    ctx.drawImage(image, -w / 2, title ? -h / 2 : 145 - h, w, h);
  } else if (title) titleGuide(ctx, c, text);
  else crystalGuide(ctx);
  ctx.restore();
}

export function broadcastThumbnail(template) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const model = createModel({
    ...template.defaults,
    type: template.type,
    posY: 0,
    scale: template.type === 'telop' ? 1.17 : 1.25,
  });
  const ctx = canvas.getContext('2d');
  const t = template.defaults.broadcastStyle === 'pop' ? 0.28 : 0.43;
  if (template.type === 'telop') {
    ctx.fillStyle = '#243853';
    ctx.fillRect(28, 65, 200, 14);
  }
  renderBroadcast(ctx, 256, 144, model, t);
  return canvas.toDataURL();
}
