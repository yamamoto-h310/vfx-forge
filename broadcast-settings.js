const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const BROADCAST_GROUPS = [
  {
    name: 'レイヤーの配分',
    hint: '0にするとその要素を消せます。',
    fields: [
      ['coreLevel', '主線・本体', 0, 150, 100, '%'],
      ['sparkLevel', '装飾粒子', 0, 150, 70, '%'],
      ['veilLevel', '柔らかい光', 0, 150, 35, '%'],
      ['flareLevel', 'フレア', 0, 150, 60, '%'],
    ],
  },
  {
    name: '線と光の質感',
    fields: [
      ['lineWeight', '線・帯の太さ', 25, 400, 150, '%'],
      ['bloomRadius', '光の広がり', 0, 50, 18, ''],
      ['flareStretch', 'フレアの横幅', 0, 240, 100, '%'],
      ['trailLength', '残光の長さ', 10, 100, 55, '%'],
    ],
  },
  {
    name: '粒子と奥行き',
    fields: [
      ['particleSize', '装飾粒子の大きさ', 20, 300, 100, '%'],
      ['particleSpread', '装飾粒子の広がり', 20, 180, 90, '%'],
      ['particleDrift', '粒子の揺らぎ', 0, 100, 25, '%'],
      ['depthBlur', '粒子のボケ', 0, 100, 35, '%'],
    ],
  },
  {
    name: '立体の形',
    reveal: true,
    fields: [
      ['ringTilt', 'リングの見下ろし角', 8, 65, 20, '°'],
      ['twist', '螺旋の巻き数', 10, 50, 22, '', 0.1],
    ],
  },
  {
    name: '時間の設計',
    fields: [
      ['startDelay', '開始の遅延', 0, 40, 0, '%'],
      ['fadeIn', '立ち上がり', 2, 40, 12, '%'],
      ['fadeOut', '消え際', 5, 60, 28, '%'],
      ['motionSpeed', '動作速度', 40, 180, 100, '%'],
    ],
  },
];
export const BROADCAST_FIELDS = BROADCAST_GROUPS.flatMap((g) => g.fields);
export const BROADCAST_DEFAULTS = Object.fromEntries(
  BROADCAST_FIELDS.map(([key, , , , value]) => [key, value]),
);
Object.assign(BROADCAST_DEFAULTS, { motionEase: 'smooth', motionDirection: 'forward' });
export function sanitizeBroadcastSettings(input = {}) {
  const out = {};
  for (const [key, , min, max, fallback] of BROADCAST_FIELDS) {
    const value = Number(input[key]);
    out[key] = clamp(Number.isFinite(value) ? value : fallback, min, max);
  }
  out.motionEase = ['smooth', 'linear', 'punch'].includes(input.motionEase)
    ? input.motionEase
    : 'smooth';
  out.motionDirection = input.motionDirection === 'reverse' ? 'reverse' : 'forward';
  return out;
}
export function broadcastTiming(config, time) {
  const c = sanitizeBroadcastSettings(config),
    local = (time - c.startDelay / 100) / (1 - c.startDelay / 100);
  const smooth = (x) => {
    x = clamp(x, 0, 1);
    return x * x * (3 - 2 * x);
  };
  const x = clamp(local, 0, 1),
    speed = c.motionSpeed / 100;
  const motion = (x * speed) / (1 + (speed - 1) * x);
  return {
    local,
    motion,
    opacity:
      time <= 0 || time >= 1 || local <= 0
        ? 0
        : smooth(local / (c.fadeIn / 100)) *
          (1 - smooth((local - (1 - c.fadeOut / 100)) / (c.fadeOut / 100))),
  };
}
export function motionEase(x, mode = 'smooth') {
  x = clamp(x, 0, 1);
  return mode === 'linear' ? x : mode === 'punch' ? 1 - Math.pow(1 - x, 4) : x * x * (3 - 2 * x);
}

export function createBroadcastEditor(container, onChange) {
  for (const group of BROADCAST_GROUPS) {
    const panel = document.createElement('details');
    panel.className = 'broadcast-detail';
    if (group === BROADCAST_GROUPS[0]) panel.open = true;
    if (group.reveal) panel.dataset.reveal = 'true';
    const title = document.createElement('summary');
    title.textContent = group.name;
    panel.append(title);
    if (group.hint) {
      const p = document.createElement('p');
      p.className = 'export-note';
      p.textContent = group.hint;
      panel.append(p);
    }
    for (const [key, label, min, max, , unit, multiplier = 1] of group.fields) {
      const field = document.createElement('div');
      field.className = 'slider-field';
      field.innerHTML = `<div><label for="bc-${key}"></label><output id="bc-${key}-value"></output></div><input id="bc-${key}" type="range" min="${min}" max="${max}" step="1">`;
      field.querySelector('label').textContent = label;
      field.querySelector('input').oninput = (event) => onChange({ [key]: Number(event.target.value) });
      panel.append(field);
    }
    container.append(panel);
  }
  const timing = container.lastElementChild;
  for (const [key, label, values] of [
    [
      'motionEase',
      '動きの緩急',
      [
        ['smooth', 'なめらかに加速・減速'],
        ['linear', '一定速度'],
        ['punch', '素早く出て収まる'],
      ],
    ],
    [
      'motionDirection',
      '左右の向き',
      [
        ['forward', '標準'],
        ['reverse', '左右反転'],
      ],
    ],
  ]) {
    const labelEl = document.createElement('label');
    labelEl.className = 'field-label';
    labelEl.htmlFor = 'bc-' + key;
    labelEl.textContent = label;
    const select = document.createElement('select');
    select.id = 'bc-' + key;
    select.className = 'category-filter';
    for (const [value, text] of values) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      select.append(option);
    }
    select.onchange = () => onChange({ [key]: select.value });
    timing.append(labelEl, select);
  }
  return {
    sync(c) {
      for (const [key, , , , , unit, multiplier = 1] of BROADCAST_FIELDS) {
        const input = document.getElementById('bc-' + key);
        input.value = c[key];
        document.getElementById('bc-' + key + '-value').textContent =
          (c[key] * multiplier).toFixed(multiplier === 1 ? 0 : 1) + unit;
        input.style.setProperty('--fill', (100 * (c[key] - input.min)) / (input.max - input.min) + '%');
      }
      for (const key of ['motionEase', 'motionDirection'])
        document.getElementById('bc-' + key).value = c[key];
      container.querySelector('[data-reveal]').hidden = c.type !== 'reveal';
      document.getElementById('bc-twist').closest('.slider-field').hidden =
        c.broadcastStyle !== 'spiral';
    },
  };
}
