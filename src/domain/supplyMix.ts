/** Volumes are kept per spring, never inferred from the displayed temperature. */
export const waters = {
  mist: {name:'暖雾', temperature:41, rate:32},
  wind: {name:'风铃', temperature:35, rate:52},
  ember:{name:'赤晶', temperature:47, rate:18},
  moss: {name:'苔灯', temperature:39, rate:14},
} as const;
export type WaterKind=keyof typeof waters;
export const waterKinds=Object.keys(waters) as WaterKind[];
export type Blend=Record<WaterKind,number>;
export function pure(liters=0,kind:WaterKind='mist'):Blend {
  const mix={mist:0,wind:0,ember:0,moss:0};
  mix[kind]=liters;
  return mix;
}
export function measure(mix:Blend) {
  let liters=0,heat=0;
  for(const k of waterKinds){liters+=mix[k];heat+=mix[k]*waters[k].temperature;}
  const temperature=liters?heat/liters:undefined;
  const marks=liters?waterKinds.filter(k=>mix[k]*3>=liters-1e-8):[];
  return {liters,temperature,marks,parts:{...mix}};
}
export type Mixture=ReturnType<typeof measure>;
export function portion(mix:Blend,liters:number):Blend {
  const ratio=liters/(measure(mix).liters||1);
  const next=pure();
  for(const k of waterKinds)next[k]=mix[k]*ratio;
  return next;
}
export function combine(a:Blend,b:Blend):Blend {
  const mix=pure();
  for(const k of waterKinds)mix[k]=a[k]+b[k];
  return mix;
}
/** Only the two original field springs can be present before commissioning. */
export function fieldBlend(liters:number,temperature:number=waters.mist.temperature){
  const hot=liters*Math.min(1,Math.max(0,(temperature-waters.mist.temperature)/(waters.ember.temperature-waters.mist.temperature)));
  return combine(pure(liters-hot),pure(hot,'ember'));
}
export function comfortable(t?:number){return t!==undefined&&t>=38-1e-9&&t<=43+1e-9;}

/** One affinity per guest. Filter applies to the base before time and mineral modifiers. */
export function bathEffect(mix:Mixture,filtered:boolean,preference:WaterKind,base=25,duration=8){
  let bonus=0,extra=0,effect='';
  const t=mix.temperature;
  if(t!==undefined&&comfortable(t)){
    if(preference==='mist'&&mix.marks.includes('mist')){bonus=3;effect='安眠';}
    else if(preference==='ember'&&t>=42-1e-9&&mix.marks.includes('ember')){bonus=6;extra=10;effect='驱寒';}
    else if(preference==='wind'&&t<=40+1e-9&&mix.marks.includes('wind')){duration=6;effect='赶车';}
    else if(mix.marks.includes('moss')){extra=-10;effect='护石';}
  }
  return {duration,dirt:base*(filtered?.8:1)*duration/8+extra,bonus,effect,filtered};
}
