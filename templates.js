import {BROADCAST_TEMPLATES} from './broadcast-catalog.js';
// 100 independently generated transparent source images in five game families.
const sources = [
  ['slash', '01', ['氷河の弧','氷牙の一閃','蒼霜の連撃','凍刃の残光'], '#33caff', '#e3fcff', '氷 青 斬撃 刀'],
  ['slash', '02', ['紅蓮の弧','炎刃の一閃','灼熱の連撃','火花の残光'], '#ff6635', '#ffe6a6', '炎 赤 斬撃 刀'],
  ['slash', '03', ['雷光の十字','稲妻の交差','紫電の連撃','轟雷の残光'], '#8b8aff', '#ecf5ff', '雷 電気 斬撃 十字'],
  ['slash', '04', ['風牙の旋回','翠風の一閃','旋風の連撃','疾風の残光'], '#65e6bd', '#ecfff6', '風 緑 斬撃'],
  ['slash', '05', ['影月の弧','闇刃の一閃','幽影の連撃','深淵の残光'], '#a456de', '#ffd3fb', '闇 紫 斬撃'],
  ['magic', '01', ['秘術の陣','星読の術式','紫紋の召喚','賢者の結界'], '#a078ff', '#f4e8ff', '魔法陣 紫 召喚'],
  ['magic', '02', ['水環の陣','深海の術式','潮流の召喚','蒼海の結界'], '#36c9df', '#d5fbff', '魔法陣 水 青'],
  ['magic', '03', ['聖陽の陣','祝福の術式','光輪の召喚','守護の結界'], '#f3d376', '#fff8d9', '魔法陣 光 金 聖'],
  ['magic', '04', ['火紋の陣','紅炎の術式','焔の召喚','炎壁の結界'], '#f5674b', '#ffe6a6', '魔法陣 火 赤'],
  ['magic', '05', ['森羅の陣','花葉の術式','翠芽の召喚','樹精の結界'], '#6ad49b', '#e7ffce', '魔法陣 緑 草'],
  ['impact', '01', ['爆炎の衝撃','轟火の爆発','火柱の炸裂','紅蓮の余波'], '#ff773d', '#ffefb5', '爆発 炎 衝撃'],
  ['impact', '02', ['氷晶の衝撃','凍結の爆発','霜刃の炸裂','白銀の余波'], '#64c9ff', '#edfcff', '爆発 氷 衝撃'],
  ['impact', '03', ['雷鳴の衝撃','閃光の爆発','電撃の炸裂','黄金の余波'], '#f6cd54', '#fffbe2', '爆発 雷 衝撃'],
  ['impact', '04', ['星屑の衝撃','秘術の爆発','魔力の炸裂','紫光の余波'], '#a170ef', '#f5dfff', '爆発 魔法 衝撃'],
  ['impact', '05', ['虚空の衝撃','深淵の爆発','暗黒の炸裂','影煙の余波'], '#a44bd0', '#ffb5f5', '爆発 闇 衝撃'],
  ['projectile', '01', ['翠光の魔法弾','森霊の飛弾','若葉の彗星','翡翠の尾光'], '#62e5ae', '#e7ffd4', '魔法弾 緑 飛び道具'],
  ['projectile', '02', ['蒼天の魔法弾','氷霊の飛弾','青氷の彗星','群青の尾光'], '#55bbff', '#e7faff', '魔法弾 青 氷'],
  ['projectile', '03', ['紅炎の魔法弾','火霊の飛弾','灼熱の彗星','朱の尾光'], '#ff683b', '#fff0b9', '魔法弾 炎 赤'],
  ['projectile', '04', ['金雷の魔法弾','雷霊の飛弾','稲光の彗星','黄金の尾光'], '#f4c646', '#fffade', '魔法弾 雷 黄'],
  ['projectile', '05', ['幽紫の魔法弾','夜霊の飛弾','虚空の彗星','紫紺の尾光'], '#aa78ed', '#f9dfff', '魔法弾 闇 紫'],
  ['aura', '01', ['深淵のオーラ','夜影の魔力','幽暗の炎','紫紺の覚醒'], '#9160e7', '#edcfff', 'オーラ 闇 紫'],
  ['aura', '02', ['聖光のオーラ','黄金の魔力','祝福の炎','光輪の覚醒'], '#efcc65', '#fff9d5', 'オーラ 光 金'],
  ['aura', '03', ['蒼炎のオーラ','氷界の魔力','青白の炎','蒼天の覚醒'], '#4bc6ff', '#dffbff', 'オーラ 氷 青'],
  ['aura', '04', ['紅焔のオーラ','烈火の魔力','朱色の炎','灼熱の覚醒'], '#ff6651', '#fff0c2', 'オーラ 炎 赤'],
  ['aura', '05', ['生命のオーラ','翠緑の魔力','回復の光','新緑の覚醒'], '#58df9b', '#edffca', 'オーラ 回復 緑'],
];

const variants = [
  { scale: 0.94, amount: 65, glow: 64, rotation: 0, duration: 1.3, attack: 75, linger: 55 },
  { scale: 1.14, amount: 108, glow: 86, rotation: -18, duration: 1.05, attack: 90, linger: 40 },
  { scale: 0.78, amount: 82, glow: 72, rotation: 21, duration: 0.85, attack: 85, linger: 50 },
  { scale: 1.03, amount: 46, glow: 55, rotation: 35, duration: 1.8, attack: 55, linger: 85 },
];
const baseDuration = { slash: 0.75, magic: 1.5, impact: 0.8, projectile: 1.1, aura: 1.8 };
const durationFactor = [1, 0.8, 0.68, 1.38];

export const GAME_TEMPLATES = sources.flatMap(([type, number, names, primary, secondary, keywords], sourceIndex) =>
  names.map((name, variantIndex) => {
    const base = `${type}-${number}`;
    return {
      id: `${base}-${variantIndex + 1}`,
      name, type, keywords,
      image: `./assets/generated/${variantIndex ? `${base}-${variantIndex + 1}` : base}.png`,
      thumb: `./assets/thumbs/${variantIndex ? `${base}-${variantIndex + 1}` : base}.webp`,
      defaults: { ...variants[variantIndex], flowRegion: type==='projectile'?'tail':'all', flowMask:null, duration: Number((baseDuration[type] * durationFactor[variantIndex]).toFixed(2)), primary, secondary, seed: (sourceIndex + 1) * 2107 + variantIndex * 971 },
    };
  })
);

export const TEMPLATES=[...GAME_TEMPLATES,...BROADCAST_TEMPLATES];

