import { projectileGeometry } from './projectile-model.js';
export const MASK_SIZE=128;
const length=MASK_SIZE*MASK_SIZE;
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};

export function encodeMask(pixels) {
  return btoa(String.fromCharCode(...pixels));
}
export function decodeMask(value) {
  if(typeof value!=='string'||value.length!==21848||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))return null;
  try {const raw=atob(value);return raw.length===length ? Uint8Array.from(raw,c=>c.charCodeAt(0)) : null;}catch{return null;}
}
export function sanitizeMask(value) {return decodeMask(value) ? value : null;}

export function makeFlowMask(config,image) {
  if(config.flowRegion==='custom')return decodeMask(config.flowMask)||new Uint8Array(length);
  const pixels=new Uint8Array(length);
  if(!config.flowRegion||config.flowRegion==='all'){pixels.fill(255);return pixels;}
  const geometry=config.flowRegion==='tail'&&image ? projectileGeometry(image) : {core:[.55,0],axis:[1,0]};
  for(let y=0;y<MASK_SIZE;y++)for(let x=0;x<MASK_SIZE;x++){
    const px=(x+.5)/MASK_SIZE*2-1,py=(y+.5)/MASK_SIZE*2-1;
    const along=(px-geometry.core[0])*geometry.axis[0]+(py-geometry.core[1])*geometry.axis[1];
    pixels[y*MASK_SIZE+x]=255*(config.flowRegion==='tail' ? smooth((-along-.3)/.65) : smooth((Math.hypot(px,py)-.36)/.4));
  }
  return pixels;
}

// Inverse of the preview's scale/rotation. Masks belong to the original image.
export function sceneToMask(x,y,config) {
  const a=config.rotation*Math.PI/180,co=Math.cos(a),si=Math.sin(a),size=.79*config.scale;
  return [.5+((x-.5)*co+(y-.5)*si)/size,.5+(-(x-.5)*si+(y-.5)*co)/size];
}
export function paintMask(pixels,from,to,radius,softness,erase=false) {
  const distance=Math.hypot(to[0]-from[0],to[1]-from[1]);
  const steps=Math.max(1,Math.ceil(distance/Math.max(radius*.2,1/MASK_SIZE)));
  for(let step=0;step<=steps;step++){
    const cx=(from[0]+(to[0]-from[0])*step/steps)*MASK_SIZE,cy=(from[1]+(to[1]-from[1])*step/steps)*MASK_SIZE,r=radius*MASK_SIZE;
    for(let y=Math.max(0,Math.floor(cy-r));y<Math.min(MASK_SIZE,Math.ceil(cy+r));y++)for(let x=Math.max(0,Math.floor(cx-r));x<Math.min(MASK_SIZE,Math.ceil(cx+r));x++){
      const d=Math.hypot(x+.5-cx,y+.5-cy)/r;
      const strength=1-smooth((d-(1-softness))/Math.max(.001,softness));
      const i=y*MASK_SIZE+x,target=Math.round(255*strength);
      pixels[i]=erase?Math.min(pixels[i],255-target):Math.max(pixels[i],target);
    }
  }
}
