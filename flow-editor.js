import {MASK_SIZE,makeFlowMask,encodeMask,sceneToMask,paintMask} from './flow-mask.js';

export function createFlowEditor({preview,getConfig,getImage,onChange,onEditChange,onDirty,isBusy}) {
  const $=id=>document.getElementById(id),overlay=$('flowOverlay'),ctx=overlay.getContext('2d');
  const maskCanvas=document.createElement('canvas');maskCanvas.width=maskCanvas.height=MASK_SIZE;
  const maskCtx=maskCanvas.getContext('2d');
  let editing=false,data,history=[],drawing=false,previous,cursor=null,erase=false,maskDirty=true,imageKey;
  function commit(){onChange({flowRegion:'custom',flowMask:encodeMask(data)});onDirty();}
  function remember(){history.push(data.slice());if(history.length>20)history.shift();}
  function finishStroke(){if(!drawing)return;drawing=false;commit();sync();}
  function setEditing(value){
    finishStroke();editing=value;cursor=null;
    if(value){
      const c=getConfig();data=c.flowRegion==='all'?new Uint8Array(MASK_SIZE*MASK_SIZE):makeFlowMask(c,getImage());
      history=[];maskDirty=true;imageKey=getImage();commit();
    }
    onEditChange(value);sync();onDirty();
  }
  function sync(){
    const c=getConfig();
    $('flowRegion').value=c.flowRegion;$('flowTailOption').disabled=c.type!=='projectile';
    $('flowEdit').textContent=editing?'編集を終了して動きを確認':'範囲を塗って指定';
    $('flowEdit').setAttribute('aria-pressed',String(editing));
    $('flowTools').hidden=!editing;overlay.hidden=!editing;$('flowEditNote').hidden=!editing;
    $('flowUndo').disabled=!history.length;$('flowPaint').setAttribute('aria-pressed',String(!erase));$('flowErase').setAttribute('aria-pressed',String(erase));
    if(editing&&getImage()!==imageKey){imageKey=getImage();data=makeFlowMask(c,imageKey);history=[];maskDirty=true;}
    onDirty();
  }
  $('flowEdit').onclick=()=>setEditing(!editing);
  $('flowRegion').onchange=e=>{const value=e.target.value;if(editing)setEditing(false);onChange({flowRegion:value,flowMask:value==='custom'?getConfig().flowMask:null});};
  $('flowPaint').onclick=()=>{erase=false;sync();};$('flowErase').onclick=()=>{erase=true;sync();};
  $('flowClear').onclick=()=>{remember();data.fill(0);maskDirty=true;commit();sync();};
  $('flowUndo').onclick=()=>{if(history.length){data=history.pop();maskDirty=true;commit();sync();}};
  for(const id of ['flowBrush','flowSoftness'])$(id).oninput=()=>{ $(id+'Value').textContent=$(id).value+'%';onDirty();};
  function point(event){const r=overlay.getBoundingClientRect();return sceneToMask((event.clientX-r.left)/r.width,(event.clientY-r.top)/r.height,getConfig());}
  function dab(next){paintMask(data,previous,next,$('flowBrush').value/200,$('flowSoftness').value/100,erase);previous=next;maskDirty=true;onDirty();}
  overlay.onpointerdown=event=>{if(!editing||isBusy()||event.button!==0||!getImage())return;event.preventDefault();overlay.setPointerCapture(event.pointerId);remember();drawing=true;previous=point(event);cursor=previous;dab(previous);};
  overlay.onpointermove=event=>{if(!editing||isBusy())return;cursor=point(event);if(drawing)dab(cursor);else onDirty();};
  overlay.onpointerup=overlay.onpointercancel=()=>finishStroke();
  overlay.onpointerleave=()=>{if(!drawing){cursor=null;onDirty();}};
  function draw(){
    if(!editing)return false;
    const image=getImage(),c=getConfig(),w=preview.width,h=preview.height,size=Math.min(w,h)*.79*c.scale;
    const base=preview.getContext('2d');base.clearRect(0,0,w,h);ctx.clearRect(0,0,w,h);
    if(!image)return true;
    if(maskDirty){const bitmap=maskCtx.createImageData(MASK_SIZE,MASK_SIZE);for(let i=0;i<data.length;i++)bitmap.data.set([73,220,255,Math.round(data[i]*.48)],i*4);maskCtx.putImageData(bitmap,0,0);maskDirty=false;}
    for(const target of [base,ctx]){target.save();target.translate(w/2,h/2);target.rotate(c.rotation*Math.PI/180);}
    base.drawImage(image,-size/2,-size/2,size,size);base.restore();
    ctx.drawImage(maskCanvas,-size/2,-size/2,size,size);ctx.globalCompositeOperation='destination-in';ctx.drawImage(image,-size/2,-size/2,size,size);ctx.globalCompositeOperation='source-over';
    if(cursor){ctx.beginPath();ctx.arc((cursor[0]-.5)*size,(cursor[1]-.5)*size,$('flowBrush').value/200*size,0,Math.PI*2);ctx.lineWidth=2;ctx.strokeStyle=erase?'#ffbeac':'#b9f5ff';ctx.stroke();}
    ctx.restore();return true;
  }
  return {sync,draw,get editing(){return editing;},close(){if(editing)setEditing(false);}};
}
