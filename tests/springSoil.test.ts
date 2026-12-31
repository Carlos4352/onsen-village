import * as T from 'three/webgpu';
import {expect,it} from 'vitest';
import {SpringSoil} from '../src/adapters/renderer/spring3d/soil';
import {extent,SoilMarks} from '../src/adapters/renderer/spring3d/soilClues';
import {terraceConfig} from '../src/content/load';
import {coastGrid} from '../src/domain/dualIsland';
import {crossing,offset,sub,unit,type IslandGrid} from '../src/domain/quadGrid';
import {SpringField,type FieldAction,type FieldView,type SpringView} from '../src/domain/springDiscovery/field';
import type {Vec2} from '../src/domain/types';

const terrain=(seed:number)=>coastGrid(seed,terraceConfig.coast.grid);
const grid=terrain(1);
const dry=(v:FieldView)=>v.deep??v.shallow;
function act(game:SpringField,action:FieldAction){
  const result=game.act(action);
  if(!result.ok)throw Error(result.message);
  return game.snapshot();
}
function open(game:SpringField,id:number){
  for(const type of ['mark','confirm','open','open','open'] as const)act(game,{type,id});
}
function uncover(game:SpringField){
  const frames:FieldView[]=[];
  let s=dry(game.snapshot());
  while(s.stage==='dig'&&frames.length<=s.total){
    const next=act(game,{type:'reveal',id:s.frontier[0]});
    frames.push(next);s=dry(next);
  }
  return frames;
}
function enterDeep(map:IslandGrid,game:SpringField){
  const s=game.snapshot().shallow;
  open(game,s.rocks.find(r=>r.warm&&r.connection==='joined')!.id);
  act(game,{type:'research'});
  const q=map.cells.find(c=>game.signal(c.center,0).id===c.id.i)!;
  return act(game,{type:'probe',position:q.center,id:q.id.i});
}
function coverage(map:IslandGrid,s:SpringView){
  const marks=s.rocks.map(r=>new SoilMarks(map.cells[r.id],r,map.seed));
  return extent(marks);
}

if(process.env.SPRING_SOIL_SEEDS){
  it('checks the padded page extents on generated terraces',()=>{
    let maxX=0,maxZ=0,large=0;
    const count=Number(process.env.SPRING_SOIL_SEEDS);
    for(let seed=0;seed<count;seed++){
      const map=terrain(seed),game=new SpringField(map);
      const shallow=uncover(game);
      enterDeep(map,game);
      const deep=uncover(game);
      for(const frames of [shallow,deep]){
        let cols=0,rows=0;
        for(const v of frames){
          if(!dry(v).rocks.length)continue;
          const size=coverage(map,dry(v));
          cols=Math.max(cols,size.columns);
          rows=Math.max(rows,size.rows);
        }
        maxX=Math.max(maxX,cols);maxZ=Math.max(maxZ,rows);
        if(cols>16||rows>16){large++;console.info({seed,layer:frames===shallow?'shallow':'deep',cols,rows});}
      }
    }
    console.info({count,maxX,maxZ,large});
    if(count===512)expect({maxX,maxZ,large}).toEqual({maxX:16,maxZ:17,large:1});
  },180000);
}

type Ground=T.MeshStandardMaterial;
const maps=(m:Ground)=>[m.map,m.normalMap,m.roughnessMap] as T.DataTexture[];
const bytes=(tex:T.DataTexture)=>tex.image.data as Uint8Array;
function sample(map:T.DataTexture,point:Vec2){
  const uv=map.transformUv(new T.Vector2(point.x/1.35,point.z/1.35));
  const {width,height}=map.image;
  const i=(Math.floor(uv.x*width)%width+width*(Math.floor(uv.y*height)%height))*4;
  return Array.from(bytes(map).subarray(i,i+4));
}
// Trace actual wet texels, including a turn that misses a dry grid centre.
function wetPath(map:T.DataTexture,a:Vec2,b:Vec2){
  const {width,height}=map.image,data=bytes(map);
  const index=(p:Vec2)=>{
    const uv=map.transformUv(new T.Vector2(p.x/1.35,p.z/1.35));
    return Math.floor(uv.x*width)%width+width*(Math.floor(uv.y*height)%height);
  };
  const start=index(a),end=index(b),seen=new Set([start]);
  for(const p of seen){
    if(p===end)return true;
    const x=p%width,z=Math.floor(p/width);
    for(const n of [(x+1)%width+z*width,(x+width-1)%width+z*width,
      x+((z+1)%height)*width,x+((z+height-1)%height)*width]){
      if(data[4*n+1]<165)seen.add(n);
    }
  }
  return false;
}
const copy=(m:Ground)=>maps(m).map(t=>Buffer.from(bytes(t)));
function same(m:Ground,reference:Buffer[]){
  maps(m).forEach((t,i)=>expect(reference[i].equals(bytes(t))).toBe(true));
}

it('uses metric UV1, linear normals and packed roughness, and reuses the material until disposal',()=>{
  const f=new SpringField(grid),floor=new SpringSoil(grid,1);
  expect(floor.update(f.snapshot())).toBeUndefined();
  const frames=uncover(f);
  const m=floor.update(frames[0])!,textures=maps(m);
  expect(m.vertexColors).toBe(false);
  expect(textures.map(t=>t.colorSpace)).toEqual([T.SRGBColorSpace,T.NoColorSpace,T.NoColorSpace]);
  const center=grid.cells[frames[0].shallow.hotStone].center;
  for(const tex of textures){
    expect(tex.channel).toBe(1);
    expect(tex.flipY).toBe(false);
    expect(tex.repeat.x*tex.image.width/1.35).toBeCloseTo(128);
    expect(tex.repeat.y*tex.image.height/1.35).toBeCloseTo(128);
    expect(sample(tex,center)[3]).toBe(255);
  }
  expect(sample(textures[2],center)).toEqual([255,expect.any(Number),0,255]);
  const normal=sample(textures[1],center).slice(0,3).map(n=>n/127.5-1);
  expect(normal[2]).toBeGreaterThan(.8);
  expect(Math.hypot(...normal)).toBeCloseTo(1,1);
  expect(floor.update(f.snapshot())).toBe(m);
  const versions=textures.map(t=>t.version);
  for(const action of ['mark','exclude','mark','confirm'] as const){
    expect(floor.update(act(f,{type:action,id:91}))).toBe(m);
    expect(textures.map(t=>t.version)).toEqual(versions);
  }
  let disposals=0;
  m.addEventListener('dispose',()=>disposals++);
  for(const tex of textures)tex.addEventListener('dispose',()=>disposals++);
  floor.dispose();floor.dispose();
  expect(disposals).toBe(4);
});

it('adds pale fragments only towards the next bank and a soft golden tint to warm ground',()=>{
  const game=new SpringField(grid),floor=new SpringSoil(grid,1);
  const v=act(game,{type:'reveal',id:183}),first=v.shallow.rocks[0],q=grid.cells[183];
  const m=floor.update(v)!,rgb=maps(m)[0];
  const edge=first.edges.find(id=>!first.grooves.includes(id))!;
  const seam=crossing(q,q.sides.findIndex(t=>t?.i===edge));
  const before=bytes(rgb).slice();
  const covered={...first,edges:first.edges.filter(id=>id!==edge)};
  floor.update({...v,shallow:{...v.shallow,rocks:[covered]}});
  const after=bytes(rgb),{width,height}=rgb.image;
  const uv=rgb.transformUv(new T.Vector2(seam.x/1.35,seam.z/1.35));
  let changed=0,pale=0,farthest=0;
  for(let i=0;i<after.length;i+=4)if(before[i+1]!==after[i+1]&&before[i+3]&&after[i+3]){
    const dx=i/4%width+.5-uv.x*width,dz=Math.floor(i/4/width)+.5-uv.y*height;
    farthest=Math.max(farthest,Math.hypot(dx,dz)/128);
    if(before[i+1]>after[i+1]+22)pale++;
    changed++;
  }
  expect(changed).toBeGreaterThan(180);
  expect(pale).toBeGreaterThan(75);
  expect(farthest).toBeLessThan(.52);
  const warm=sample(rgb,q.center);
  floor.update({...v,shallow:{...v.shallow,rocks:[{...covered,warm:false}]}});
  const cold=sample(rgb,q.center);
  expect(warm[0]-cold[0]).toBeGreaterThan(8);
  expect(warm[1]-cold[1]).toBeGreaterThan(8);
  floor.dispose();
});

it('keeps both halves wet across the exact crossing and leaves the broken centre dry',()=>{
  const f=new SpringField(grid),floor=new SpringSoil(grid,1);
  const v=uncover(f).at(-1)!,m=floor.update(v)!;
  const [rgb,,rough]=maps(m);
  for(const r of v.shallow.rocks){
    const q=grid.cells[r.id];
    for(const id of r.grooves){
      const seam=crossing(q,q.sides.findIndex(t=>t?.i===id));
      const dir=unit(sub(q.center,seam));
      for(const p of [seam,offset(seam,dir,.027)]){
        expect(sample(rough,p)[1]).toBeLessThan(165);
        expect(sample(rgb,p)[0]).toBeLessThan(163);
      }
    }
    const ends=r.grooves.map(id=>crossing(q,q.sides.findIndex(t=>t?.i===id)));
    if(ends.length===2)expect(wetPath(rough,ends[0],ends[1])).toBe(!r.broken);
    if(r.broken){
      for(const dx of [-.09,0,.09])expect(sample(rough,offset(q.center,{x:1,z:0},dx))[1]).toBeGreaterThan(165);
    }else if(r.vent||r.cap)expect(sample(rough,q.center)[1]).toBeLessThan(165);
  }
  floor.dispose();
});

it('keeps stable grain through a reveal, a refill, a different order and a fresh replay',()=>{
  const f=new SpringField(grid),floor=new SpringSoil(grid,1);
  const one=act(f,{type:'reveal',id:183}),m=floor.update(one)!;
  const before=copy(m),center=grid.cells[183].center,initial=maps(m).map(t=>sample(t,center));
  const two=act(f,{type:'reveal',id:181});
  expect(floor.update(two)).toBe(m);
  expect(maps(m).map(t=>sample(t,center))).toEqual(initial);
  expect(before[0].equals(bytes(maps(m)[0]))).toBe(false);
  floor.update(act(f,{type:'fill',id:181}));
  same(m,before);
  expect(floor.update(act(f,{type:'fill',id:183}))).toBeUndefined();
  same(floor.update(act(f,{type:'reveal',id:183}))!,before);
  const replay=new SpringSoil(grid,1);
  const reversed={...two,shallow:{...two.shallow,rocks:[...two.shallow.rocks].reverse()}};
  same(replay.update(reversed)!,copy(floor.update(two)!));
  const alternative=new SpringSoil(grid,2);
  expect(before[0].equals(bytes(maps(alternative.update(one)!)[0]))).toBe(false);
  floor.dispose();replay.dispose();alternative.dispose();
});

it('changes only active earth and does not retain moisture after switching to the deeper bed',()=>{
  const f=new SpringField(grid),floor=new SpringSoil(grid,1);
  const shallow=uncover(f).at(-1)!,m=floor.update(shallow)!;
  expect(floor.update(enterDeep(grid,f))).toBeUndefined();
  const frames=uncover(f);
  expect(floor.update(frames[0])).toBeUndefined();
  const last=frames.at(-1)!;
  expect(floor.update(last)).toBe(m);
  for(const {id} of last.deep!.rocks)expect(sample(maps(m)[2],grid.cells[id].center)[1]).toBeGreaterThan(165);
  open(f,last.deep!.rocks.find(r=>r.crystal&&r.highJet)!.id);
  expect(floor.update(f.snapshot())).toBeUndefined();
  // A new stratum can also start at the old coordinates on a custom layout.
  const layer={...last.deep!,hotStone:183,rocks:[{...shallow.shallow.rocks.find(r=>r.id===183)!,warm:false,grooves:[]}]};
  floor.update(shallow);
  expect(sample(maps(m)[2],grid.cells[183].center)[1]).toBeLessThan(165);
  floor.update({...last,deep:layer});
  expect(sample(maps(m)[2],grid.cells[183].center)[1]).toBeGreaterThan(165);
  floor.dispose();
});

it('expands for a wide exposed area without painting the opposite edge',()=>{
  const f=new SpringField(grid),floor=new SpringSoil(grid,1);
  const one=act(f,{type:'reveal',id:183}),center=grid.cells[183].center;
  const first=floor.update(one)!,old=maps(first).map(t=>sample(t,center));
  const remote=grid.cells.find(q=>Math.abs(q.center.x-center.x)>9&&Math.abs(q.center.z-center.z)<1)!;
  const far={...one.shallow.rocks[0],id:remote.id.i,grooves:[],edges:[],warm:false};
  const both=floor.update({...one,shallow:{...one.shallow,rocks:[...one.shallow.rocks,far]}})!;
  expect(maps(both)[0].image.width).toBeGreaterThan(1024);
  expect(maps(both)[0].image.height).toBe(1024);
  expect(maps(both).map(t=>sample(t,center))).toEqual(old);
  expect(sample(maps(both)[2],remote.center)[1]).toBeGreaterThan(165);
  floor.dispose();
});

it('holds the full 17-block deep bed on seed 274 without overwriting its other rim',()=>{
  const map=terrain(274),f=new SpringField(map),floor=new SpringSoil(map,274);
  uncover(f);enterDeep(map,f);
  const frames=uncover(f).slice(1);
  const deepest=frames.find(v=>coverage(map,v.deep!).rows===17)!;
  const m=floor.update(deepest)!;
  for(const tex of maps(m)){
    expect(tex.image.width).toBe(1024);
    expect(tex.image.height).toBe(1088);
    expect(tex.repeat.y*tex.image.height/1.35).toBeCloseTo(128);
  }
  for(const r of deepest.deep!.rocks){
    const q=map.cells[r.id];
    for(const p of [q.center,...q.points])expect(sample(maps(m)[0],p)[3]).toBe(255);
  }
  floor.dispose();
});

it('帧间只准备普通土纹，揭土之前不交付贴图，提前或中途下铲得到相同像素',()=>{
  const field=new SpringField(grid),warm=new SpringSoil(grid,1),direct=new SpringSoil(grid,1);
  try{
    const start=field.snapshot();
    expect([...warm.prepare(start)].length).toBeGreaterThan(1);
    expect([...warm.prepare(start)]).toHaveLength(0);
    expect(warm.update(start)).toBeUndefined();
    const frames=uncover(field);
    const first=warm.update(frames[0])!,before=copy(direct.update(frames[0])!);
    same(first,before);
    const versions=maps(first).map(t=>t.version);
    const partial=warm.prepare(frames[0]);
    expect(partial.next().done).toBe(false);
    expect(maps(first).map(t=>t.version)).toEqual(versions);
    same(first,before);
    for(const v of [frames[1],frames.at(-1)!]){
      const active=warm.update(v)!;
      for(const _ of warm.prepare(v)){ /* simulate spare frames */ }
      same(active,copy(direct.update(v)!));
    }
    const marked=enterDeep(grid,field);
    expect([...warm.prepare(marked)].length).toBeGreaterThan(1);
    expect(warm.update(marked)).toBeUndefined();
    const deep=uncover(field);
    expect(warm.update(deep[0])).toBeUndefined();
    same(warm.update(deep[1])!,copy(direct.update(deep[1])!));
  }finally{warm.dispose();direct.dispose();}
});

if(process.env.SPRING_SOIL_TIMING){
  it('measures CPU baking separately from gameplay and rendering',()=>{
    const first:number[]=[],dig:number[]=[],idle:number[]=[];
    for(let seed=0;seed<Number(process.env.SPRING_SOIL_TIMING);seed++){
      const map=terrain(seed),game=new SpringField(map),floor=new SpringSoil(map,seed);
      const shallow=uncover(game);
      enterDeep(map,game);
      const deep=uncover(game).slice(1);
      for(const frames of [shallow,deep])for(const [i,v] of frames.entries()){
        const t=performance.now();
        const m=floor.update(v)!;
        (i?dig:first).push(performance.now()-t);
        const start=performance.now();
        for(let n=0;n<100;n++)floor.update(v);
        idle.push((performance.now()-start)/100);
        expect(m).toBeDefined();
      }
      floor.dispose();
    }
    const stats=(a:number[])=>{
      a.sort((x,y)=>x-y);
      return {median:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],max:a.at(-1)};
    };
    console.info({first:stats(first),dig:stats(dig),idle:stats(idle)});
  },120000);
}
