import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import {handleMovieRequest} from './movie-export.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const host = '127.0.0.1';
const port = Number(process.env.VFX_PORT || 4187);
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json; charset=utf-8' };

function send(res, code, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}

async function exportMov(req, res, url) {
  const size = Number(url.searchParams.get('size'));
  const frames = Number(url.searchParams.get('frames'));
  const fps = Number(url.searchParams.get('fps'));
  if (![256, 512].includes(size) || ![30, 60].includes(fps) || !Number.isInteger(frames) || frames < 1 || frames > fps * 3) return send(res, 400, '書き出しの指定が不正です');
  const expected = size * size * 4 * frames;
  if (Number(req.headers['content-length']) !== expected) return send(res, 400, 'フレームデータの長さが不正です');
  const check = spawnSync('ffmpeg', ['-version'], { windowsHide: true });
  if (check.error || check.status !== 0) return send(res, 503, 'FFmpegが見つかりません。PATHに追加してください');
  const temp = await mkdtemp(path.join(tmpdir(), 'vfx-forge-'));
  const output = path.join(temp, 'effect-alpha.mov');
  let ffmpeg;
  try {
    ffmpeg = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${size}x${size}`, '-framerate', String(fps), '-i', 'pipe:0', '-an', '-c:v', 'prores_ks', '-profile:v', '4', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '16', '-threads', '2', '-y', output], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
    let errorText = '', received = 0;
    ffmpeg.stderr.on('data', (chunk) => { errorText = (errorText + chunk.toString()).slice(-2000); });
    const complete = once(ffmpeg, 'close');
    for await (const chunk of req) {
      received += chunk.length;
      if (received > expected) throw new Error('フレームデータが大きすぎます');
      if (!ffmpeg.stdin.write(chunk)) await once(ffmpeg.stdin, 'drain');
    }
    if (received !== expected) throw new Error('フレームデータが不足しています');
    ffmpeg.stdin.end();
    const [code] = await complete;
    if (code !== 0 || !existsSync(output)) throw new Error(`FFmpegの変換に失敗しました: ${errorText.slice(-300)}`);
    res.writeHead(200, { 'Content-Type': 'video/quicktime', 'Content-Length': statSync(output).size, 'Cache-Control': 'no-store', 'Content-Disposition': 'attachment; filename="effect-alpha.mov"' });
    await new Promise((resolve, reject) => { const stream = createReadStream(output); stream.on('error', reject); res.on('error', reject); res.on('finish', resolve); stream.pipe(res); });
  } catch (error) {
    ffmpeg?.kill();
    if (!res.headersSent) send(res, 500, error.message);
    else res.destroy(error);
  } finally { await rm(temp, { recursive: true, force: true }); }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${host}:${port}`);
    if(await handleMovieRequest(req,res,url))return;
    if (url.pathname === '/api/export/mov' && req.method === 'POST') return await exportMov(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    if (url.pathname === '/api/capabilities') {
      const check = spawnSync('ffmpeg', ['-version'], { windowsHide: true });
      return send(res, 200, JSON.stringify({ ffmpeg: !check.error && check.status === 0 }), 'application/json; charset=utf-8');
    }
    const requestPath = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    if (requestPath.includes('/.') || !/^\/[\w\-./]+$/.test(requestPath)) return send(res, 400, 'Invalid path');
    const file = path.resolve(root, `.${requestPath}`);
    if (!file.startsWith(root + path.sep) || !existsSync(file) || !statSync(file).isFile()) return send(res, 404, 'Not found');
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Content-Length': data.length, 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch (error) { if (!res.headersSent) send(res, 500, error.message); }
});

server.listen(port, host, () => {
  console.log(`VFX FORGE: http://${host}:${port}/`);
  if (process.argv.includes('--open') && process.platform === 'win32') spawn('cmd', ['/c', 'start', '', `http://${host}:${port}/`], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
});
