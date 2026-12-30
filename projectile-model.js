// Derive a fixed core and tail axis from each original, including diagonal bolts.
// Coordinates match the shader's [-1, 1] image space; no time or scale is involved.
export function analyzeProjectile(rgba, size) {
  let headX=0, headY=0, headWeight=0, tailX=0, tailY=0, tailWeight=0;
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const i=(y*size+x)*4, a=rgba[i+3]/255;
    const light=(rgba[i]+rgba[i+1]+rgba[i+2])/765;
    const nx=(x+.5)/size, ny=(y+.5)/size;
    const energy=a*a*light*light;
    if (nx>.6) {
      const weight=energy*Math.pow(light,4)*Math.pow((nx-.6)/.4,1.5);
      headX+=nx*weight; headY+=ny*weight; headWeight+=weight;
    }
    if (nx<.4) { tailX+=nx*energy; tailY+=ny*energy; tailWeight+=energy; }
  }
  const core=headWeight ? [headX/headWeight*2-1,headY/headWeight*2-1] : [.55,0];
  const tail=tailWeight ? [tailX/tailWeight*2-1,tailY/tailWeight*2-1] : [-.6,0];
  const dx=core[0]-tail[0],dy=core[1]-tail[1],length=Math.hypot(dx,dy)||1;
  return { core, axis:[dx/length,dy/length] };
}

const cache=new WeakMap();
export function projectileGeometry(image) {
  if (cache.has(image)) return cache.get(image);
  const canvas=document.createElement('canvas'); canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,128,128);
  const geometry=analyzeProjectile(ctx.getImageData(0,0,128,128).data,128);
  cache.set(image,geometry);return geometry;
}
