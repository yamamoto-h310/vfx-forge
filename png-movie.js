import { fpsFraction, validateMovieSpec } from './export-model.js';

// Big-endian QuickTime atoms. Each PNG Blob is one independently decodable sample.
const ascii = text => new TextEncoder().encode(text);
const bytes = size => new Uint8Array(size);
const u16 = n => Uint8Array.of(n >>> 8, n);
const u32 = n => Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n);
const fixed = n => u32(n * 65536);
function atom(type, ...parts) {
  const data = new Blob(parts);
  if (data.size > 0xffffffff - 8) throw new Error('動画が大きすぎます。解像度を下げてください。');
  return new Blob([u32(data.size + 8), ascii(type), data]);
}
const full = (type, ...parts) => atom(type, u32(0), ...parts);
const identity = new Blob([fixed(1), bytes(12), fixed(1), bytes(12), u32(0x40000000)]);

export function pngMovie({width, height, fps}, frames) {
  if (!validateMovieSpec({width, height, fps, frames: frames.length}) ||
      frames.some(frame => frame.type !== 'image/png' || !frame.size)) {
    throw new Error('動画のフレームまたは出力設定が不正です');
  }
  const [scale, delta = 1] = fpsFraction(fps).split('/').map(Number);
  const duration = frames.length * delta;
  const clock = new Blob([bytes(8), u32(scale), u32(duration)]);
  const ftyp = atom('ftyp', ascii('qt  '), u32(0), ascii('qt  '));
  const mdat = atom('mdat', ...frames);
  const mvhd = full('mvhd', clock, fixed(1), u16(256), bytes(10), identity, bytes(24), u32(2));
  const tkhd = atom('tkhd', u32(3), bytes(8), u32(1), u32(0), u32(duration), bytes(16),
    identity, fixed(width), fixed(height));
  const mdhd = full('mdhd', clock, bytes(4));
  const handler = full('hdlr', ascii('mhlrvide'), bytes(12), Uint8Array.of(5), ascii('Video'));
  const vmhd = atom('vmhd', u32(1), bytes(8));
  const mediaHandler = full('hdlr', ascii('dhlralis'), bytes(12), Uint8Array.of(0));
  const dinf = atom('dinf', full('dref', u32(1), atom('alis', u32(1))));
  const description = atom('png ', bytes(6), u16(1), bytes(16), u16(width), u16(height),
    fixed(72), fixed(72), u32(0), u16(1), Uint8Array.of(3), ascii('PNG'), bytes(28),
    u16(32), u16(0xffff));
  // One chunk begins immediately after the media-data header.
  const stbl = atom('stbl',
    full('stsd', u32(1), description),
    full('stts', u32(1), u32(frames.length), u32(delta)),
    full('stsc', u32(1), u32(1), u32(frames.length), u32(1)),
    full('stsz', u32(0), u32(frames.length), ...frames.map(frame => u32(frame.size))),
    full('stco', u32(1), u32(ftyp.size + 8)));
  const minf = atom('minf', vmhd, mediaHandler, dinf, stbl);
  const trak = atom('trak', tkhd, atom('mdia', mdhd, handler, minf));
  return new Blob([ftyp, mdat, atom('moov', mvhd, trak)], { type: 'video/quicktime' });
}
