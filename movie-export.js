import {randomUUID} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {validateMovieSpec,fpsFraction} from './export-model.js';

const jobs=new Map();
const reply=(res,status,body,type='text/plain; charset=utf-8')=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store'});res.end(body);};
async function removeJob(job){
 jobs.delete(job.id);job.encoder.kill();
 const dir=path.resolve(job.dir),base=path.resolve(tmpdir());
 if(path.dirname(dir)!==base||!path.basename(dir).startsWith('vfx-forge-'))throw new Error('一時フォルダの範囲が不正です');
 await job.done;await rm(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100});
}
const expiry=setInterval(()=>{for(const job of jobs.values())if(!job.busy&&Date.now()-job.updated>180000)removeJob(job).catch(()=>{});},60000);expiry.unref();

// One RGBA frame per request keeps FullHD export memory bounded on both sides.
export async function handleMovieRequest(req,res,url){
 if(!url.pathname.startsWith('/api/movie/'))return false;
 if(req.headers.origin&&req.headers.origin!==url.origin){reply(res,403,'別のサイトからの書き出し要求は受け付けません');return true;}
 if(url.pathname==='/api/movie/start'&&req.method==='POST'){
  let body='';for await(const chunk of req){body+=chunk;if(body.length>2048){reply(res,400,'指定が大きすぎます');return true;}}
  let spec;try{spec=validateMovieSpec(JSON.parse(body));}catch{}
  if(!spec){reply(res,400,'書き出しの指定が不正です');return true;}
  if(jobs.size>=2){reply(res,409,'他の動画を書き出し中です。完了後に再実行してください');return true;}
  const check=spawnSync('ffmpeg',['-version'],{windowsHide:true});
  if(check.error||check.status!==0){reply(res,503,'FFmpegが見つかりません。PATHに追加してください');return true;}
  const dir=await mkdtemp(path.join(tmpdir(),'vfx-forge-')),output=path.join(dir,'effect-alpha.mov');
  const encoder=spawn('ffmpeg',['-hide_banner','-loglevel','error','-f','rawvideo','-pixel_format','rgba','-video_size',`${spec.width}x${spec.height}`,'-framerate',fpsFraction(spec.fps),'-i','pipe:0','-an','-c:v','prores_ks','-profile:v','4','-pix_fmt','yuva444p10le','-alpha_bits','16','-threads','2','-y',output],{windowsHide:true,stdio:['pipe','ignore','pipe']});
  const job={id:randomUUID(),dir,output,encoder,spec,next:0,busy:false,updated:Date.now(),error:''};
  job.done=new Promise(resolve=>{encoder.once('error',error=>{job.error=error.message;resolve(-1);});encoder.once('close',resolve);});
  encoder.stderr.on('data',chunk=>{job.error=(job.error+chunk).slice(-1500);});encoder.stdin.on('error',error=>{job.error=error.message;});
  jobs.set(job.id,job);reply(res,200,JSON.stringify({id:job.id}),'application/json');return true;
 }
 const match=url.pathname.match(/^\/api\/movie\/([a-f0-9-]+)(?:\/(frame|finish))?$/);
 const job=match&&jobs.get(match[1]);
 if(!job){reply(res,req.method==='DELETE'?200:404,'書き出しセッションが見つかりません');return true;}
 if(req.method==='DELETE'){await removeJob(job);reply(res,200,'cancelled');return true;}
 if(req.method!=='POST'||job.busy){reply(res,409,'書き出し順序が不正です');return true;}
 job.busy=true;job.updated=Date.now();
 try{
  if(match[2]==='frame'){
   if(Number(url.searchParams.get('index'))!==job.next||job.next>=job.spec.frames||Number(req.headers['content-length'])!==job.spec.frameBytes)throw new Error('フレーム番号またはサイズが不正です');
   let received=0;
   for await(const chunk of req){
    received+=chunk.length;if(received>job.spec.frameBytes)throw new Error('フレームが大きすぎます');
    if(!job.encoder.stdin.write(chunk))await Promise.race([once(job.encoder.stdin,'drain'),job.done.then(()=>{throw new Error(job.error||'エンコーダーが終了しました');})]);
   }
   if(received!==job.spec.frameBytes)throw new Error('フレームが不足しています');
   job.next++;reply(res,200,String(job.next));
  }else if(match[2]==='finish'){
   if(job.next!==job.spec.frames)throw new Error('必要なフレームが揃っていません');
   job.encoder.stdin.end();const code=await job.done;if(code!==0)throw new Error('動画変換に失敗しました: '+job.error.slice(-240));
   const info=await stat(job.output);res.writeHead(200,{'Content-Type':'video/quicktime','Content-Length':info.size,'Cache-Control':'no-store'});
   await new Promise((resolve,reject)=>{const stream=createReadStream(job.output);res.once('finish',resolve);res.once('close',()=>{stream.destroy();resolve();});stream.once('error',reject);stream.pipe(res);});
   await removeJob(job);
  }else throw new Error('操作が不正です');
 }catch(error){if(!res.headersSent)reply(res,400,error.message);else res.destroy(error);await removeJob(job);}
 finally{job.busy=false;job.updated=Date.now();}
 return true;
}
