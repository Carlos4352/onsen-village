// All field lenses use vertical degrees. Distances are metres, sensitivity is a percent.
export const lensRanges={
  fov:      {min:45, max:95, step:1,   initial:64},
  eye:      {min:1.1,max:1.9,step:.01, initial:1.48},
  distance: {min:25, max:120,step:1,   initial:60},
  shoulder: {min:.9, max:2.6,step:.01, initial:1.45},
  look:     {min:20, max:200,step:5,   initial:100},
} as const;
export type LensKey=keyof typeof lensRanges;
export type CoastLens=Readonly<Record<LensKey,number>>;
export const lensKeys=Object.keys(lensRanges) as LensKey[];

export function sanitizeLens(values:unknown):CoastLens{
  const result={} as Record<LensKey,number>;
  for(const key of lensKeys){
    const {min,max,step,initial}=lensRanges[key];
    const v=values&&typeof values==='object'?(values as Record<string,unknown>)[key]:undefined;
    result[key]=typeof v==='number'&&Number.isFinite(v)?
      Number((Math.round(Math.min(max,Math.max(min,v))/step)*step).toFixed(2)):initial;
  }
  return result;
}

export const defaultLens=sanitizeLens(null);
export const horizontalFov=(vertical:number,aspect:number)=>
  360/Math.PI*Math.atan(Math.tan(vertical*Math.PI/360)*aspect);
// Compensate the camera-mounted hand's projected size without moving world objects.
export const handFraming=(vertical:number)=>Math.tan(vertical*Math.PI/360)/Math.tan(69*Math.PI/360);
export const lookRate=(sensitivity:number)=>.003*sensitivity/100;
