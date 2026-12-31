import {expect,it,vi} from 'vitest';
import * as T from 'three/webgpu';
import {maintenanceConfig} from '../../content/load';
import {Coast} from '../../domain/coast';
import {groundY} from '../../domain/coastElevation';
import {entrances,fitBanks} from '../../domain/quadFit';
import {crossing,gap} from '../../domain/quadGrid';
import {tracePipe} from '../../domain/supplyRoute';
import {bridgePlan} from '../../domain/tileBridge';
import {SupplyRenderer} from './coastSupply';
import {pipeNodes,rimFitting,wellFitting,type Fitting,type SupplyLine,type SupplySite} from './coastSupplyLayout';

function scene(target=66){
  const c=new Coast(maintenanceConfig,1);
  const spring=c.grid.cells[268].id,tile=c.grid.cells[target].id;
  for(let i=0;i<4;i++)expect(c.act({tool:'dig',tile:spring}).ok).toBe(true);
  if(target!==spring.i)for(let i=0;i<2;i++)expect(c.act({tool:'dig',tile}).ok).toBe(true);
  expect(c.act({tool:'build',tile}).ok).toBe(true);
  const v=c.snapshot(),pool=v.pools[0];
  const path=tracePipe(v,spring.i,pool.id);
  const line:SupplyLine={source:spring.i,pool:pool.id,path,flow:0};
  return {v,pool,path,line};
}

function mesh(r:SupplyRenderer,name:string){
  return r.root.getObjectByName(name) as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
}

it('同高路口和草坡用真实共边衔接，两向采样重合，桥下走管',()=>{
  const {v,path}=scene(123);
  const nodes=pipeNodes(v,path),back=pipeNodes(v,[...path].reverse()).reverse();
  expect(nodes.length).toBeGreaterThan(5);
  expect(path.some(i=>v.ramps[i])).toBe(true);
  for(const [i,n] of nodes.entries()){
    expect(gap(n.at,back[i].at)).toBeLessThan(1e-6);
    expect(n.y).toBeCloseTo(back[i].y,7);
    const q=v.grid.cells[path[Math.floor(i/2)]];
    expect(n.top).toBeCloseTo(groundY(v,q.id,n.at),7);
    if(i%2)expect(n.at).toEqual(crossing(q,q.sides.findIndex(t=>t?.i===path[Math.ceil(i/2)])));
  }
  const [a,b,d]=path.slice(1,4);
  const bridges=bridgePlan(v.grid,[a,b,d],id=>({kind:id===b?'gap':'land',y:.8}));
  const run=pipeNodes({...v,bridges},[a,b,d]);
  expect(run[2]).toMatchObject({buried:true,broken:false});
  expect(run[2].top).toBeCloseTo(.89);
  expect(run[2].y+.046).toBeLessThan(run[2].top-.135);
  const cut=pipeNodes({...v,holes:[{...v.grid.cells[b].id,height:-1,hot:false,rumbling:false,hint:''}]},[a,b,d]);
  expect(cut[2].broken).toBe(true);
  expect(pipeNodes(v,[a,-1])).toEqual([]);
});

it('原地泉池在压顶装下泵、阀和净水器，不占梯口或池底',()=>{
  const {v,line,pool,path}=scene(268),r=new SupplyRenderer();
  expect(path).toEqual([line.source]);
  const fittings:Fitting[]=[];
  const motor=wellFitting(v,line.source,undefined,fittings)!;
  fittings.push(motor);
  for(let n=0;n<2;n++)fittings.push(rimFitting(v,pool,motor.at,fittings)!);
  for(const fit of fittings){
    expect(fit).toBeDefined();
    expect(gap(pool.door!.slot,fit.at)).toBeGreaterThan(.5);
    expect(fit.y).toEqual(pool.baseY);
    for(const other of fittings)if(other!==fit)expect(gap(fit.at,other.at)).toBeGreaterThan(.31);
  }
  const supply={lines:[line],filters:[pool.id],valve:true};
  try{
    r.update({...v,supply},0,false);
    const hardware=mesh(r,'泵阀 · 净水器与铜箍');
    hardware.geometry.computeBoundingBox();
    expect(hardware.geometry.boundingBox!.min.y).toBeGreaterThan(pool.baseY-.26);
    expect(mesh(r,'引泉竹管')).toBeUndefined();
    expect(mesh(r,'汤口 · 实测进水').visible).toBe(false);
  }finally{r.dispose();}
});

it('地图 1 各种单格池的窄岸和弯角都可错开泵、管口、滤筒与梯位',()=>{
  const {v,pool}=scene();
  let checked=0;
  for(const {id,center} of v.grid.cells){
    if(v.ramps[id.i])continue;
    const result=v.grid.trace([id]);
    if(!result.ok)continue;
    const shape=result.value;
    for(const door of entrances(v.grid,shape)){
      if(v.ramps[door.dry.i]||groundY(v,door.dry,door.slot)!==groundY(v,id,center))continue;
      const p={...pool,shape,door,parts:fitBanks(shape,door)};
      const fittings:Fitting[]=[],view={...v,pools:[p]};
      for(let n=0;n<3;n++){
        const fit=rimFitting(view,p,center,fittings);
        if(!fit)throw Error('地格 '+id.i+' 梯前 '+door.dry.i+' 装不下第 '+(n+1)+' 件');
        fittings.push(fit);
      }
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(100);
});

it('重复拆装净水器、换岛、回收管网后，释放旧几何并复用同一套杉木材质',()=>{
  const {v,line,pool}=scene(),r=new SupplyRenderer(),host=new T.Group();
  host.add(r.root);
  const supply={lines:[line],filters:[pool.id],valve:true};
  r.update({...v,supply},0,false);
  const wood=mesh(r,'引泉竹管'),kit=wood.material;
  const free=vi.spyOn(wood.geometry,'dispose');
  const textures=[kit.map!,kit.roughnessMap!,kit.normalMap!].map(t=>vi.spyOn(t,'dispose'));
  const material=vi.spyOn(kit,'dispose');
  r.update({...v,supply:{...supply,filters:[]}},1,false);
  expect(free).toHaveBeenCalledOnce();
  expect(mesh(r,wood.name).material).toBe(kit);
  const last=vi.spyOn(mesh(r,wood.name).geometry,'dispose');
  const next=scene(123);
  r.update({...next.v,supply:{...supply,lines:[next.line]}},2,false);
  expect(last).toHaveBeenCalledOnce();
  expect(mesh(r,wood.name).material).toBe(kit);
  const retire=vi.spyOn(mesh(r,wood.name).geometry,'dispose');
  r.update({...v,supply:{...supply,lines:[]}},3,false);
  expect(retire).toHaveBeenCalledOnce();
  expect(mesh(r,'引泉竹管')).toBeUndefined();
  expect(mesh(r,'泵阀 · 净水器与铜箍')).toBeDefined();
  expect(material).not.toHaveBeenCalled();
  r.dispose();
  expect(host.children).toHaveLength(0);
  expect(material).toHaveBeenCalledOnce();
  for(const texture of textures)expect(texture).toHaveBeenCalledOnce();
});

it('启泵后按当步送达量出水至真实水面，停送或断管不冒水，预览和读数不重烘',()=>{
  const {v,line,pool,path}=scene(),r=new SupplyRenderer();
  const supply={lines:[line],filters:[pool.id],valve:false};
  const wet={...v,supply};
  try{
    r.update(wet,0,false);
    const motor=mesh(r,'泵阀 · 净水器与铜箍'),wood=mesh(r,'引泉竹管');
    const jet=r.root.getObjectByName('汤口 · 实测进水') as T.InstancedMesh;
    expect(jet.visible).toBe(false);
    for(const part of [wood,motor]){
      for(const a of Object.values(part.geometry.attributes))expect(a.array.every(Number.isFinite)).toBe(true);
      expect(part.geometry.attributes.normal.count).toBeGreaterThan(10);
    }
    expect(wood.material.map?.colorSpace).toBe(T.SRGBColorSpace);
    expect(wood.material.normalMap).toBeTruthy();
    const delivered={...wet,supply:{...supply,lines:[{...line,flow:20}]}};
    r.update(delivered,1,true,path);
    expect(jet.visible).toBe(true);
    expect(jet.count).toBe(1);
    const matrix=new T.Matrix4();
    jet.getMatrixAt(0,matrix);
    expect(new T.Vector3(0,-1,0).applyMatrix4(matrix).y).toBeCloseTo(pool.surfaceY,6);
    const mark=r.root.getObjectByName('引泉管线预览')!.children[0] as T.Mesh;
    const removed=vi.spyOn(mark.geometry,'dispose');
    r.update({...delivered,pools:[{...pool,surfaceY:pool.surfaceY+.28}]},2,false);
    jet.getMatrixAt(0,matrix);
    expect(new T.Vector3(0,-1,0).applyMatrix4(matrix).y).toBeCloseTo(pool.surfaceY+.28,6);
    expect(mesh(r,motor.name)).toBe(motor);
    expect(mesh(r,wood.name)).toBe(wood);
    expect(removed).toHaveBeenCalledOnce();
    r.update(wet,3,false);
    expect(jet.visible).toBe(false);
    const free=vi.spyOn(wood.geometry,'dispose'),retire=vi.spyOn(jet,'dispose');
    r.update({...wet,supply:{...supply,lines:[{...line,flow:12,broken:'断开'}]}},4,true);
    expect(mesh(r,'汤口 · 实测进水').visible).toBe(false);
    expect(free).toHaveBeenCalledOnce();
    expect(retire).toHaveBeenCalledOnce();
    const empty:SupplySite=v;
    r.update(empty,5,false);
    expect(mesh(r,motor.name)).toBeUndefined();
  }finally{r.dispose();}
});
