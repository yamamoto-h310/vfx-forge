import { TYPES, DEFAULT_CONFIG, createModel, renderEffect, sanitizeConfig, frameCount } from './effects.js';
import { TEMPLATES } from './templates.js';
import { drawAnimatedTexture } from './motion.js';
import { frameProgress } from './motion-model.js';
import { createFlowEditor } from './flow-editor.js';
import {isBroadcast} from './broadcast-catalog.js';
import {renderBroadcast,drawBroadcastGuide,broadcastThumbnail} from './broadcast.js';
import {frameDimensions,sheetLayout,fpsNumber,fpsFraction} from './export-model.js';
import {pngMovie} from './png-movie.js';
import {createBroadcastEditor,BROADCAST_FIELDS,BROADCAST_DEFAULTS} from './broadcast-settings.js';

const $ = (id) => document.getElementById(id);
const preview = $('preview');
const previewCtx = preview.getContext('2d');
const exportCanvas = document.createElement('canvas');
const exportCtx = exportCanvas.getContext('2d', { willReadFrequently: true });
const defaultTemplate = TEMPLATES.find(item=>item.id==='reveal-spiral');
let config = sanitizeConfig({ ...DEFAULT_CONFIG, ...defaultTemplate.defaults, type: defaultTemplate.type, templateId: defaultTemplate.id, name: defaultTemplate.name });
let model = createModel(config);
let activeImage = null;
let tintedImage = null;
let playing = true;
let progress = 0;
let lastTick = performance.now();
let backgroundMode = 0;
function stageClass(wide) {
  const modes = wide ? ['backdrop','checker','dark','light'] : ['checker','dark','light'];
  return 'stage ' + modes[backgroundMode % modes.length] + (wide ? ' broadcast' : '');
}
let exporting = false;
let lastSheetMetadata = null;
let imageReady = Promise.resolve();
let dirty = true;
let sampleStart = performance.now(), sampleFrames = 0, renderCost = 0;
const cachedImages = new Map();
const localServer = location.hostname === '127.0.0.1';
let flowEditor;
let broadcastEditor,guideImage=null;
let libraryScope='broadcast';
const thumbnails=new Map();

function setStatus(message, kind = '') { const el = $('status'); el.textContent = message; el.className = `status ${kind}`; }
function colorParts(hex) { const n = Number.parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function hueOf(hex) {
  const [r, g, b] = colorParts(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d < 0.001) return 0;
  return ((max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4) + 6) % 6;
}
function shadeImage(image) {
  if (!image) return null;
  const template = TEMPLATES.find((entry) => entry.id === config.templateId);
  const baseline = template?.defaults || TEMPLATES[0].defaults;
  if (config.primary === baseline.primary && config.secondary === baseline.secondary) return image;
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const bitmap = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = bitmap.data, secondary = colorParts(config.secondary);
  const hueShift = hueOf(config.primary) - hueOf(baseline.primary);
  const tintHighlights = config.secondary !== baseline.secondary;
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const r = pixels[i] / 255, g = pixels[i + 1] / 255, b = pixels[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
    if (delta > 0.015 && Math.abs(hueShift) > 0.001) {
      let hue = max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
      hue = (hue + hueShift + 12) % 6;
      const x = delta * (1 - Math.abs(hue % 2 - 1)), m = max - delta;
      const rgb = hue < 1 ? [delta, x, 0] : hue < 2 ? [x, delta, 0] : hue < 3 ? [0, delta, x] : hue < 4 ? [0, x, delta] : hue < 5 ? [x, 0, delta] : [delta, 0, x];
      pixels[i] = (rgb[0] + m) * 255; pixels[i + 1] = (rgb[1] + m) * 255; pixels[i + 2] = (rgb[2] + m) * 255;
    }
    if (tintHighlights && max > 0.7) {
      const blend = Math.pow((max - 0.7) / 0.3, 2) * 0.22;
      for (let channel = 0; channel < 3; channel++) pixels[i + channel] = pixels[i + channel] * (1 - blend) + secondary[channel] * blend;
    }
  }
  ctx.putImageData(bitmap, 0, 0);
  return canvas;
}

async function loadTemplateImage(templateId) {
  activeImage = null; tintedImage = null;
  const template = TEMPLATES.find((entry) => entry.id === templateId);
  if(template?.procedural){dirty=true;setStatus('放送用テンプレートを読み込みました','success');return;}
  if (!template || !template.image) return;
  try {
    let imagePromise = cachedImages.get(template.image);
    if (!imagePromise) {
      imagePromise = new Promise((resolve, reject) => {
        const image = new Image(); image.onload = () => resolve(image); image.onerror = reject;
        image.src = template.image;
      });
      cachedImages.set(template.image, imagePromise);
      if (cachedImages.size > 8) cachedImages.delete(cachedImages.keys().next().value);
    }
    const image = await imagePromise;
    if (config.templateId !== templateId) return;
    activeImage = image; tintedImage = shadeImage(image);
    flowEditor?.sync();
    dirty = true;
    setStatus('画像生成テンプレートを読み込みました', 'success');
  } catch {
    cachedImages.delete(template.image);
    if (config.templateId !== templateId) return;
    setStatus('テンプレート画像を読み込めませんでした。別の素材を選ぶか、再読み込みしてください。', 'error');
  }
}

function render(ctx, width, height, t) {
  ctx.clearRect(0, 0, width, height);
  if(isBroadcast(config.type)){renderBroadcast(ctx,width,height,model,t);return;}
  drawAnimatedTexture(ctx, width, height, tintedImage, config, t);
  renderEffect(ctx, width, height, model, t, tintedImage, false);
}

function previewGuide() {
  const {width, height} = preview;
  if (guideImage && $('fixedGuide').checked) {
    const scale = Math.min(width / guideImage.naturalWidth, height / guideImage.naturalHeight);
    const w = guideImage.naturalWidth * scale, h = guideImage.naturalHeight * scale;
    previewCtx.drawImage(guideImage, (width-w)/2, (height-h)/2, w, h);
    return;
  }
  drawBroadcastGuide(previewCtx,width,height,config,progress,$('guideText').value,guideImage);
}

function renderPreview(){
 if(!isBroadcast(config.type)){if(!flowEditor?.draw())render(previewCtx,preview.width,preview.height,progress);return;}
 preview.dataset.renderer='canvas-broadcast';previewCtx.clearRect(0,0,preview.width,preview.height);
 const guide=$('compositeGuide').checked;
 if(guide && config.type==='reveal'){
  if(config.layerMode!=='front') renderBroadcast(previewCtx,preview.width,preview.height,model,progress,'back');
  previewGuide();
  if(config.layerMode!=='back') renderBroadcast(previewCtx,preview.width,preview.height,model,progress,'front');
 }else{
  if(guide)previewGuide();
  renderBroadcast(previewCtx,preview.width,preview.height,model,progress);
 }
}

function filenameBase() {
  return `${config.type}-${String(config.seed).slice(-6)}${isBroadcast(config.type)?'-'+config.layerMode:''}-${Date.now()}`;
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = name;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function toBlob(canvas, type = 'image/png') { return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('画像の生成に失敗しました')), type)); }
function nextPaint() { return new Promise((resolve) => setTimeout(resolve, 0)); }
function setBusy(value) {
  exporting = value; dirty = true;
  for (const element of document.querySelectorAll('input,select,button')) {
    if (value) { element.dataset.wasDisabled = String(element.disabled); element.disabled = true; }
    else element.disabled = element.dataset.wasDisabled === 'true';
  }
  $('exportMetadata').disabled = value || !lastSheetMetadata;
}

async function exportSheet() {
  if (exporting) return;
  setBusy(true);
  try {
    await imageReady;
    if (!tintedImage&&!isBroadcast(config.type)) throw new Error('テンプレート画像の読み込みが完了していません');
    const size = Number($('exportSize').value), count = frameCount(config.duration, config.fps);
    const {width,height}=frameDimensions(config,size),{columns:cols,rows}=sheetLayout(count,width,height);
    const sheet = document.createElement('canvas'); sheet.width = cols * width; sheet.height = rows * height;
    const sheetCtx = sheet.getContext('2d');
    exportCanvas.width = width; exportCanvas.height = height;
    for (let i = 0; i < count; i++) {
      render(exportCtx, width, height, frameProgress(i, count));
      sheetCtx.drawImage(exportCanvas, (i % cols) * width, Math.floor(i / cols) * height);
      if (i % 8 === 0) { setStatus(`スプライトシートを生成中 ${i + 1} / ${count}`); await nextPaint(); }
    }
    const base = filenameBase();
    download(await toBlob(sheet), `${base}-sheet.png`);
    const metadata = { format: 'VFX FORGE sprite sheet v1', image: `${base}-sheet.png`, frameWidth: width, frameHeight: height, columns: cols, rows, frameCount: count, fps: fpsNumber(config.fps), frameRate:fpsFraction(config.fps), duration: count / fpsNumber(config.fps), alpha: true, origin: 'top-left', order: 'left-to-right, top-to-bottom', config };
    lastSheetMetadata = metadata;
    $('exportMetadata').disabled = false;
    setStatus(`保存しました：${cols}列 × ${rows}行、${count}コマ、透過PNG`, 'success');
  } catch (error) { setStatus(`書き出しに失敗しました：${error.message}`, 'error'); }
  finally { setBusy(false); }
}

async function exportVideo() {
  if (exporting) return;
  setBusy(true);
  let sessionId;
  try {
    await imageReady;
    if (!tintedImage&&!isBroadcast(config.type)) throw new Error('テンプレート画像の読み込みが完了していません');
    const size = Number($('exportSize').value), count = frameCount(config.duration, config.fps);
    const {width,height}=frameDimensions(config,size,true);
    exportCanvas.width = width; exportCanvas.height = height;
    if (!localServer) {
      const frames = [];
      let total = 0;
      for (let i = 0; i < count; i++) {
        render(exportCtx, width, height, frameProgress(i, count));
        const png = await toBlob(exportCanvas, 'image/png');
        total += png.size;
        if (total > 512 * 1024 * 1024) throw new Error('512MBを超えます。解像度や秒数を下げてください。');
        frames.push(png);
        setStatus(`透過MOVを作成中 ${i + 1} / ${count}（PNG）`);
      }
      const video = pngMovie({width, height, fps:config.fps}, frames);
      download(video, `${filenameBase()}-png-alpha.mov`);
      setStatus(`透過MOVを保存しました（PNG・${(video.size / 1048576).toFixed(1)} MB）`, 'success');
      return;
    }
    const start=await fetch('/api/movie/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({width,height,frames:count,fps:config.fps})});
    if(!start.ok)throw new Error((await start.text()).slice(0,180));
    sessionId=(await start.json()).id;
    for (let i = 0; i < count; i++) {
      render(exportCtx, width, height, frameProgress(i, count));
      const pixels = exportCtx.getImageData(0, 0, width, height).data;
      const frame=await fetch(`/api/movie/${sessionId}/frame?index=${i}`,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:pixels});
      if(!frame.ok)throw new Error((await frame.text()).slice(0,180));
      if (i % 4 === 0) { setStatus(`透過動画を生成中 ${i + 1} / ${count}（${width} × ${height}）`); await nextPaint(); }
    }
    setStatus('ProRes 4444に変換中…');
    const response = await fetch(`/api/movie/${sessionId}/finish`, { method: 'POST' });
    if (!response.ok) throw new Error((await response.text()).slice(0, 180));
    const video = await response.blob();
    if (video.size < 1024) throw new Error('動画ファイルが空です');
    download(video, `${filenameBase()}-alpha.mov`);
    sessionId=null;
    setStatus(`透過MOVを保存しました（${(video.size / 1048576).toFixed(1)} MB）`, 'success');
  } catch (error) { setStatus(`動画の書き出しに失敗しました：${error.message}`, 'error'); }
  finally { if(sessionId)await fetch(`/api/movie/${sessionId}`,{method:'DELETE'}).catch(()=>{});setBusy(false); }
}

const finishFactors = {
  quiet: [0.56, 0.42, 0.50, 0.35, 0.76],
  base: [1, 1, 1, 1, 1],
  gala: [1.43, 1.50, 1.50, 1.38, 1.22],
};
function finishSettings(name) {
  const item = TEMPLATES.find(item => item.id === config.templateId && item.type === config.type) ||
    TEMPLATES.find(item => item.defaults.broadcastStyle === config.broadcastStyle);
  const defaults = item.defaults;
  const factors = finishFactors[name];
  const settings = {};
  ['amount','sparkLevel','veilLevel','flareLevel','glow'].forEach((key, i) => {
    const min = name === 'gala' && key === 'sparkLevel' ? 32 : 0;
    const max = key === 'glow' ? 100 : 150;
    settings[key] = Math.max(min, Math.min(max, Math.round(defaults[key] * factors[i])));
  });
  return settings;
}

function updateUI() {
  const broadcast=isBroadcast(config.type),wide=broadcast;
  $('broadcastControls').hidden=!broadcast;$('broadcastVideo').hidden=!broadcast;
  $('flow').closest('.slider-field').hidden=broadcast;document.querySelector('.flow-area').hidden=broadcast;
  $('amount').closest('.slider-field').hidden=false;$('reroll').hidden=false;
  for(const key of ['attack','linger'])$(key).closest('.slider-field').hidden=broadcast;
  broadcastEditor?.sync(config);
  $('layerMode').closest('.broadcast-layer').hidden=config.type!=='reveal';
  $('guideText').hidden=config.type!=='telop'||!!guideImage;$('duration').max=broadcast?'600':'300';
  $('fixedGuideLabel').hidden=!guideImage;
  if (broadcast) for (const button of document.querySelectorAll('[data-finish]')) {
    const values = finishSettings(button.dataset.finish);
    button.setAttribute('aria-pressed',String(Object.keys(values).every(key => config[key]===values[key])));
  }
  const pw=wide?960:720,ph=wide?540:720;
  if(preview.width!==pw||preview.height!==ph){preview.width=pw;preview.height=ph;$('flowOverlay').width=pw;$('flowOverlay').height=ph;}
  $('stage').className = stageClass(wide);
  document.querySelector('.stage-corner.bl').textContent=broadcast?`X ${config.posX}%  Y ${config.posY}%`:'X 0.00  Y 0.00';
  const currentTemplate=TEMPLATES.find(item=>item.id===config.templateId);
  $('broadcastDescription').textContent=currentTemplate?.description||'';
  $('broadcastGuideNote').hidden=!broadcast||!$('compositeGuide').checked;
  $('videoSize').value=config.videoSize;$('layerMode').value=config.layerMode;
  $('effectType').value = config.type; $('primary').value = config.primary; $('secondary').value = config.secondary;
  $('primaryHex').textContent = config.primary; $('secondaryHex').textContent = config.secondary;
  for (const [id, value, label] of [
    ['scale', Math.round(config.scale * 100), `${Math.round(config.scale * 100)}%`],
    ['amount', config.amount, `${config.amount}`],
    ['glow', config.glow, `${config.glow}%`],
    ['flow', config.flow, `${config.flow}%`],
    ['rotation', config.rotation, `${config.rotation}°`],
    ['attack', config.attack, `${config.attack}%`],
    ['linger', config.linger, `${config.linger}%`],
    ['duration', Math.round(config.duration * 100), `${config.duration.toFixed(2)}s`],
    ['posX',config.posX,`${config.posX}%`],['posY',config.posY,`${config.posY}%`],
    ['spreadX',config.spreadX,`${config.spreadX}%`],['spreadY',config.spreadY,`${config.spreadY}%`],
  ]) {
    const input = $(id); input.value = value; $(id + 'Value').textContent = label;
    input.style.setProperty('--fill', `${100 * (value - Number(input.min)) / (Number(input.max) - Number(input.min))}%`);
  }
  $('effectTitle').textContent = config.name;
  $('projectileHint').hidden = config.type !== 'projectile';
  flowEditor?.sync();
  $('totalTime').textContent = `${config.duration.toFixed(2)}s`;
  $('frameInfo').textContent = `${frameCount(config.duration, config.fps)} 枚`;
  $('exportFps').value = config.fps;
  $('exportFormat').textContent = `RGBA / ${config.fps} FPS`;
  const dims=frameDimensions(config,Number($('exportSize').value),true);
  $('stageResolution').textContent = `${dims.width} × ${dims.height} PX`;
  for(const option of $('exportSize').options){const d=frameDimensions(config,Number(option.value));option.textContent=`${d.width} × ${d.height} px`;}
  for (const button of document.querySelectorAll('.preset-card')) button.classList.toggle('active', button.dataset.id === config.templateId);
}

function applyConfig(next, reloadImage = false) {
  if(reloadImage&&flowEditor?.editing)flowEditor.close();
  const previousId = config.templateId, previousPrimary = config.primary, previousSecondary = config.secondary;
  config = sanitizeConfig(next); model = createModel(config); dirty = true;
  if (reloadImage || previousId !== config.templateId) progress = playing ? 0 : .43;
  updateUI();
  if (reloadImage || previousId !== config.templateId) imageReady = loadTemplateImage(config.templateId);
  else if (activeImage && (previousPrimary !== config.primary || previousSecondary !== config.secondary)) tintedImage = shadeImage(activeImage);
}

function makePresetCards() {
  const library = $('presets');
  const search = document.createElement('input'); search.id = 'templateSearch'; search.placeholder = '名前やキーワードで検索'; search.setAttribute('aria-label', 'テンプレート検索'); search.className = 'template-search';
  library.before(search);
  const category = document.createElement('select'); category.id = 'categoryFilter'; category.className = 'category-filter';
  category.innerHTML = '<option value="all">すべての種類</option>' + TYPES.map((type) => `<option value="${type.id}">${type.name}</option>`).join('');
  library.before(category);
  const counter = document.querySelector('.tiny-count'); counter.textContent = String(TEMPLATES.length).padStart(2, '0');
  function drawList() {
    for(const option of category.options)option.hidden=option.value!=='all'&&isBroadcast(option.value)!==(libraryScope==='broadcast');
    const query = search.value.trim().toLowerCase(), kind = category.value;
    const matches = TEMPLATES.filter((item) => (libraryScope==='broadcast'?isBroadcast(item.type):!isBroadcast(item.type))&&(kind === 'all' || item.type === kind) && (!query || item.name.toLowerCase().includes(query) || item.keywords?.toLowerCase().includes(query)));
    $('scopeGame').setAttribute('aria-pressed',String(libraryScope==='game'));$('scopeBroadcast').setAttribute('aria-pressed',String(libraryScope==='broadcast'));
    library.replaceChildren(...matches.map((item) => {
      const button = document.createElement('button'); button.className = 'preset-card'; button.dataset.id = item.id;
      const icon = TYPES.find((type) => type.id === item.type)?.icon || '✧';
      button.innerHTML = `<span class="preset-art" style="--tone:${item.defaults.primary}">${icon}</span><span><b></b><small></small></span>`;
      button.querySelector('b').textContent = item.name;
      button.querySelector('small').textContent = item.procedural?`${item.type==='telop'?'テロップ':'出現'} · ${item.tone==='clean'?'ニュース・情報':'バラエティ・スポーツ'}`:TYPES.find((type) => type.id === item.type)?.name || 'エフェクト';
      if (item.thumb) { const art = button.querySelector('.preset-art'); art.style.backgroundImage = `url("${item.thumb}")`; art.classList.add('has-image'); art.textContent = ''; }
      if(item.procedural){if(!thumbnails.has(item.id))thumbnails.set(item.id,broadcastThumbnail(item));const art=button.querySelector('.preset-art');art.style.backgroundImage=`url("${thumbnails.get(item.id)}")`;art.classList.add('broadcast-thumb');art.textContent='';}
      button.addEventListener('click', () => chooseTemplate(item));
      return button;
    }));
    updateUI();
  }
  search.addEventListener('input', drawList); category.addEventListener('change', drawList); drawList();
  $('scopeGame').onclick=()=>{libraryScope='game';category.value='all';search.value='';drawList();};
  $('scopeBroadcast').onclick=()=>{libraryScope='broadcast';category.value='all';search.value='';drawList();};
}

function chooseTemplate(item){
 const crossed=isBroadcast(config.type)!==isBroadcast(item.type);
 applyConfig({...config,...(crossed?{flow:isBroadcast(item.type)?0:65,fps:isBroadcast(item.type)?59.94:60}:{}),...item.defaults,type:item.type,templateId:item.id,name:item.name},true);
}

function randomColor() {
  const hue = Math.floor(Math.random() * 360);
  const toHex = (h, s, l) => { const x = (1 - Math.abs(2 * l - 1)) * s, m = l - x / 2; const value = (n) => { const k = (n + h / 30) % 12; return Math.round((m + x * Math.max(0, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0'); }; return `#${value(0)}${value(8)}${value(4)}`; };
  return [toHex(hue, 0.86, 0.62), toHex(hue, 0.54, 0.88)];
}

function init() {
  if (!localServer) {
    $('runtimeLabel').textContent = 'Web版';
    $('movieNote').textContent = 'Web版は透過PNGをMOVにまとめます。PNG形式のMOVに対応した編集ソフトで開いてください。ProRes 4444はローカル版で保存できます。';
    $('localLink').hidden = false;
  }
  broadcastEditor=createBroadcastEditor($('broadcastAdvanced'),patch=>applyConfig({...config,...patch}));
  $('resetBroadcastDetails').onclick=()=>{const preset=TEMPLATES.find(x=>x.id===config.templateId)?.defaults||{};const patch=Object.fromEntries([...BROADCAST_FIELDS.map(x=>x[0]),'motionEase','motionDirection'].map(key=>[key,preset[key]??BROADCAST_DEFAULTS[key]]));applyConfig({...config,...patch});};
  $('loadGuideImage').onchange=async event=>{const file=event.target.files?.[0];if(!file)return;let url;try{if(file.size>20*1024*1024)throw new Error('画像は20MB以下にしてください');url=URL.createObjectURL(file);const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('画像を読めません'));img.src=url;});guideImage=img;$('guideImageName').textContent=file.name;$('clearGuideImage').hidden=false;$('compositeGuide').checked=true;dirty=true;updateUI();}catch(error){setStatus(error.message,'error');}finally{if(url)URL.revokeObjectURL(url);event.target.value='';}};
  $('clearGuideImage').onclick=()=>{guideImage=null;$('guideImageName').textContent='透過PNGのテロップやCGを合成確認できます';$('clearGuideImage').hidden=true;dirty=true;updateUI();};
  $('fixedGuide').onchange=()=>{dirty=true;};
  for (const button of document.querySelectorAll('[data-finish]')) {
    button.onclick=()=>applyConfig({...config,...finishSettings(button.dataset.finish)});
  }
  flowEditor=createFlowEditor({preview,getConfig:()=>config,getImage:()=>tintedImage,
    onChange:patch=>applyConfig({...config,...patch}),onDirty:()=>{dirty=true;},isBusy:()=>exporting,
    onEditChange:editing=>{playing=!editing;dirty=true;$('playToggle').disabled=editing;$('restart').disabled=editing;$('scrub').disabled=editing;$('playToggle').textContent=editing?'▶':'Ⅱ';$('playToggle').setAttribute('aria-label',editing?'再生':'一時停止');}});
  for (const type of TYPES) { const option = document.createElement('option'); option.value = type.id; option.textContent = type.name; $('effectType').append(option); }
  makePresetCards(); imageReady = loadTemplateImage(config.templateId);
  $('effectType').addEventListener('change', (event) => {
    const item = TEMPLATES.find((template) => template.type === event.target.value);
    chooseTemplate(item);libraryScope=isBroadcast(item.type)?'broadcast':'game';
    $('templateSearch').value = ''; $('categoryFilter').value = item.type; $('categoryFilter').dispatchEvent(new Event('change'));
  });
  for (const id of ['primary', 'secondary']) $(id).addEventListener('input', (event) => applyConfig({ ...config, [id]: event.target.value }));
  for (const [id, transform] of [['scale', (v) => v / 100], ['amount', Number], ['glow', Number], ['flow', Number], ['rotation', Number], ['attack', Number], ['linger', Number], ['duration', (v) => v / 100],['posX',Number],['posY',Number],['spreadX',Number],['spreadY',Number]]) {
    $(id).addEventListener('input', (event) => applyConfig({ ...config, [id]: transform(event.target.value) }));
  }
  $('exportSize').addEventListener('change', updateUI);
  $('exportFps').addEventListener('change', event => applyConfig({ ...config, fps: Number(event.target.value) }));
  for(const id of ['videoSize','layerMode'])$(id).addEventListener('change',event=>applyConfig({...config,[id]:event.target.value}));
  $('compositeGuide').addEventListener('change',()=>{dirty=true;updateUI();});$('guideText').addEventListener('input',()=>{dirty=true;});
  $('reroll').addEventListener('click', () => applyConfig({ ...config, seed: Math.floor(Math.random() * 0xffffffff) }));
  $('randomize').addEventListener('click', () => {
    const pool=TEMPLATES.filter(item=>libraryScope==='broadcast'?isBroadcast(item.type):!isBroadcast(item.type));
    const item = pool[Math.floor(Math.random() * pool.length)]; const [primary, secondary] = randomColor();
    $('templateSearch').value = ''; $('categoryFilter').value = 'all'; $('categoryFilter').dispatchEvent(new Event('change'));
    applyConfig({ ...item.defaults, type: item.type, templateId: item.id, name: `${item.name}・アレンジ`, primary, secondary, scale: 0.75 + Math.random() * 0.5, amount: 45 + Math.floor(Math.random() * 80), seed: Math.floor(Math.random() * 0xffffffff) }, true);
  });
  $('backgroundToggle').addEventListener('click', () => {
    const wide = isBroadcast(config.type);
    backgroundMode = (backgroundMode + 1) % (wide ? 4 : 3);
    $('stage').className = stageClass(wide);
  });
  $('playToggle').addEventListener('click', () => { playing = !playing; dirty = true; $('playToggle').textContent = playing ? 'Ⅱ' : '▶'; $('playToggle').setAttribute('aria-label', playing ? '一時停止' : '再生'); });
  $('restart').addEventListener('click', () => { progress = 0; playing = true; dirty = true; $('playToggle').textContent = 'Ⅱ'; $('playToggle').setAttribute('aria-label', '一時停止'); });
  $('scrub').addEventListener('input', (event) => { progress = Number(event.target.value) / 1000; playing = false; dirty = true; $('playToggle').textContent = '▶'; $('playToggle').setAttribute('aria-label', '再生'); });
  $('exportSheet').addEventListener('click', exportSheet); $('exportVideo').addEventListener('click', exportVideo);
  $('exportMetadata').addEventListener('click', () => { if (!lastSheetMetadata) return; download(new Blob([JSON.stringify(lastSheetMetadata, null, 2)], { type: 'application/json' }), lastSheetMetadata.image.replace('.png', '.json')); });
  $('saveProject').addEventListener('click', () => download(new Blob([JSON.stringify({ format: 'VFX FORGE project v1', config, exportSize: Number($('exportSize').value) }, null, 2)], { type: 'application/json' }), `${filenameBase()}-project.json`));
  $('loadProject').addEventListener('change', async (event) => { try { const data = JSON.parse(await event.target.files[0].text()); if (!data.config || typeof data.config !== 'object') throw new Error('設定が含まれていません'); $('exportSize').value = [256, 512].includes(data.exportSize) ? data.exportSize : 512; applyConfig(data.config, true);libraryScope=isBroadcast(config.type)?'broadcast':'game';$('templateSearch').value='';$('categoryFilter').value='all';$('categoryFilter').dispatchEvent(new Event('change')); setStatus('設定を読み込みました', 'success'); } catch (error) { setStatus(`設定を開けません：${error.message}`, 'error'); } event.target.value = ''; });
  document.addEventListener('keydown', (event) => { if (['INPUT', 'SELECT'].includes(document.activeElement.tagName)) return; if (event.code === 'Space') { event.preventDefault(); $('playToggle').click(); } if (event.key.toLowerCase() === 'r') $('restart').click(); });
  tick(performance.now());
}

function tick(now) {
  const elapsed = Math.min(0.1, (now - lastTick) / 1000); lastTick = now;
  if (!exporting && !document.hidden && (playing || dirty)) {
    if (playing) progress = (progress + elapsed / config.duration) % 1;
    const start = performance.now();
    try { renderPreview(); }
    catch(error) { setStatus(error.message, 'error'); playing = false; }
    renderCost += performance.now() - start; sampleFrames++; dirty = false;
    $('scrub').value = Math.round(progress * 1000);
    $('scrub').style.setProperty('--fill', `${progress * 100}%`);
    $('currentTime').textContent = (progress * config.duration).toFixed(2);
  }
  if (now - sampleStart >= 1000) {
    const fallback = preview.dataset.renderer === 'canvas-fallback';
    $('previewFps').textContent = fallback ? '簡易描画' : !playing ? 'PAUSED' : exporting ? 'EXPORT' : `${Math.round(sampleFrames * 1000 / (now - sampleStart))} FPS`;
    $('previewFps').title = fallback ? 'WebGLを利用できないため、形の変形を省略しています' : `実測プレビュー / 描画平均 ${(renderCost / Math.max(1, sampleFrames)).toFixed(1)} ms`;
    sampleStart = now; sampleFrames = 0; renderCost = 0;
  }
  requestAnimationFrame(tick);
}

init();
