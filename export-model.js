import {isBroadcast} from './broadcast-catalog.js';
export const fpsNumber=value=>Number(value)===59.94?60000/1001:Number(value)===29.97?30000/1001:Number(value);
export const fpsFraction=value=>Number(value)===59.94?'60000/1001':Number(value)===29.97?'30000/1001':String(value);
export function frameDimensions(config,sheetSize=512,video=false){
 if(!isBroadcast(config.type))return {width:sheetSize,height:sheetSize};
 const width=video&&config.videoSize==='fhd'?1920:video&&config.videoSize==='hd'?1280:sheetSize;
 return {width,height:width*9/16};
}
export function sheetLayout(count,width,height){
 const columns=Math.ceil(Math.sqrt(count*height/width));
 return {columns,rows:Math.ceil(count/columns)};
}
export function validateMovieSpec(input){
 const {width,height,frames,fps}=input;
 const sizes=[[256,256],[512,512],[256,144],[512,288],[1280,720],[1920,1080]];
 if(!sizes.some(([w,h])=>w===width&&h===height)||![30,60,29.97,59.94].includes(fps)||!Number.isInteger(frames)||frames<1||frames>Math.ceil(fpsNumber(fps)*6))return null;
 return {width,height,frames,fps,frameBytes:width*height*4};
}
