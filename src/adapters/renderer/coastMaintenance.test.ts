import {expect,it} from 'vitest';
import * as T from 'three/webgpu';
import {groundSource,bankSource} from '../../../tests/coastTile';
import {cornerSource} from '../../../tests/duoKit';
import {maintenanceConfig} from '../../content/load';
import {Coast,proposeRoad,type CoastAction} from '../../domain/coast';
import {same} from '../../domain/tilemap';
import {CoastAssets,modelIds} from './coastAssets';
import {CoastAttendant} from './coastAttendant';
import {CoastMaintenance} from './coastMaintenance';
import {CoastTerrain} from './coastTerrain';

function summit(){
  const sim=new Coast(maintenanceConfig,1),{grid}=sim,spring=grid.cells[268].id,tile=grid.cells[123].id;
  const act=(a:CoastAction)=>{
    const result=sim.act(a);
    if(!result.ok)throw Error(result.error);
  };
  for(let i=0;i<4;i++)act({tool:'dig',tile:spring});
  for(let i=0;i<2;i++)act({tool:'dig',tile});
  act({tool:'build',tile});
  const v=sim.snapshot();
  for(const t of proposeRoad(v,v.pools[0]))if(!same(t,v.station))act({tool:'road',tile:t});
  const pool=sim.snapshot().pools[0];
  const side=grid.cell(tile).sides.findIndex(p=>p&&same(p,pool.door!.dry));
  act({tool:'entry',tile,side});
  for(let n=0;n<pool.minimum;n+=v.bucketCapacity){
    act({tool:'bucket',tile:spring});
    act({tool:'bucket',tile});
    sim.step();
  }
  act({tool:'brush',tile,care:'open'});
  return {sim,tile,act};
}

it('将清池牌、排水和污迹贴合高地石阶，刷到第一层露出浅纹，清空后释放贴花',()=>{
  const {sim,tile,act}=summit(),show=new CoastMaintenance();
  const mesh=(name:string)=>show.root.getObjectByName(name) as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
  try{
    const start=sim.snapshot().pools[0];
    expect(start.baseY).toBe(1.6);
    expect(start.entry).toBe('steps');
    show.update(sim.snapshot(),0);
    const green=mesh('bath_sign').geometry;
    const frame=mesh('bath_fittings');
    expect(frame.parent!.position.toArray()).toEqual([start.door!.slot.x,1.6,start.door!.slot.z]);
    for(let i=0;i<300;i++)sim.step();
    expect(sim.snapshot().pools[0].maintenance?.plate).toBe('red');
    show.update(sim.snapshot(),1);
    expect(mesh('bath_sign').geometry).not.toBe(green);
    act({tool:'brush',tile,care:'drain'});sim.step();
    const draining=sim.snapshot();
    show.update(draining,2);
    expect(mesh('bath_eddy').visible).toBe(true);
    expect(mesh('bath_eddy').position.y+1.6).toBeCloseTo(draining.pools[0].surfaceY+.009,6);
    expect(mesh('bath_stains')).toBeUndefined();
    const before=frame.geometry;
    for(let n=0;n<20;n++)sim.step();
    act({tool:'brush',tile,care:'enter'});
    const dry=sim.snapshot(),p=dry.pools[0],patches=p.maintenance!.patches;
    show.update(dry,4);
    expect(mesh('bath_eddy').visible).toBe(false);
    expect(frame.geometry).not.toBe(before);
    expect((frame.geometry.attributes.position.count+mesh('bath_sign').geometry.attributes.position.count)/3).toBeLessThan(1000);
    const stains=mesh('bath_stains'),uv=stains.geometry.attributes.uv;
    expect(patches.length).toBeGreaterThanOrEqual(3);
    expect(patches.some(p=>p.wall)).toBe(true);
    // The working side of every curved strip must face the assigned stand.
    for(const spot of patches){
      const from=new T.Vector3(spot.stand.x,p.baseY+.98,spot.stand.z);
      const target=new T.Vector3(spot.point.x,spot.y,spot.point.z);
      const hit=new T.Raycaster(from,target.clone().sub(from).normalize()).intersectObject(stains)[0];
      expect(hit?.point.distanceTo(target)).toBeLessThan(.001);
    }
    const u=uv.getX(0);
    show.update(dry,4.1,0);
    expect(uv.getX(0)-u).toBeCloseTo(1/3,5);
    show.update(dry,4.2,0,true);
    expect(uv.getX(0)-u).toBeCloseTo(2/3,5);
    const atlas=stains.material.map!;
    let disposed=false;
    stains.geometry.addEventListener('dispose',()=>{disposed=true;});
    for(const spot of patches)for(let stroke=0;stroke<2;stroke++){
      act({tool:'brush',tile,care:'scrub',patch:spot.id});
      show.update(sim.snapshot(),5+stroke);
      if(spot.id===0&&!stroke){
        expect(disposed).toBe(true);
        expect(mesh('bath_stains').material.map).toBe(atlas);
        expect(mesh('bath_stains').geometry.attributes.uv.getY(0)-uv.getY(0)).toBeCloseTo(.5,5);
      }
    }
    expect(mesh('bath_stains')).toBeUndefined();
    show.update({...dry,pools:[]},10);
    expect(show.root.children).toHaveLength(0);
  }finally{show.dispose();}
});

it('已派但未入水的客人不改变水色，实际积垢变浊，最后一步排尽后隐藏液面',async()=>{
  const {sim,act,tile}=summit();
  const kit=new CoastAssets();
  await kit.load(modelIds.filter(id=>id==='ground'||id==='duo_corner'||id.startsWith('bank_')),async id=>
    new T.Mesh(id==='ground'?groundSource():id==='duo_corner'?cornerSource():bankSource(id),new T.MeshStandardMaterial()));
  const terrain=new CoastTerrain(kit);
  const surface=()=>{
    terrain.update(sim.snapshot());
    const meshes:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]=[];
    terrain.root.traverse(o=>{
      if(o instanceof T.Mesh&&o.material.transparent&&o.material.emissiveIntensity===.28)meshes.push(o);
    });
    expect(meshes).toHaveLength(1);
    return meshes[0];
  };
  try{
    const clean=surface().material.color.clone();
    for(let i=0;i<10&&!sim.snapshot().pools[0].occupied;i++)sim.step();
    expect(sim.snapshot().pools[0].maintenance).toMatchObject({actual:0,reserved:25});
    expect(surface().material.color).toEqual(clean);
    for(let i=0;i<300;i++)sim.step();
    const dirty=surface().material.color.clone();
    expect(dirty.b).toBeLessThan(clean.b);
    act({tool:'brush',tile,care:'drain'});
    sim.step();
    expect(surface().material.color).toEqual(dirty);
    for(let i=0;i<20;i++)sim.step();
    expect(surface().visible).toBe(false);
  }finally{terrain.dispose();kit.dispose();}
});

it('涉水弧纹只在玩家脚下有水时出现，高度跟随本池，离开或拆池后移除',()=>{
  const {sim,tile,act}=summit(),show=new CoastMaintenance();
  try{
    const wake=()=>show.root.children.filter(c=>c.name==='bath_wake');
    const p=sim.snapshot().pools[0],foot=p.maintenance!.foot!;
    show.update(sim.snapshot(),.2,undefined,false,foot);
    expect(wake()).toHaveLength(0);
    act({tool:'brush',tile,care:'walkIn'});
    show.update(sim.snapshot(),.4,undefined,false,foot);
    expect(wake()).toHaveLength(2);
    for(const arc of wake())expect(arc.position.y).toBeCloseTo(p.surfaceY+.006);
    act({tool:'brush',tile,care:'exit'});
    show.update(sim.snapshot(),.5,undefined,false,foot);
    expect(wake()).toHaveLength(0);
    show.update({...sim.snapshot(),pools:[]},.6);
    expect(show.root.children).toHaveLength(0);
  }finally{show.dispose();}
});

it('刷毛受压并复位，切换工具后移除活动刷头，所有状态都让开准星',async()=>{
  const kit=new CoastAssets();
  await kit.load(['pail'],async()=>new T.Group().add(new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial())));
  const actor=new CoastAttendant(kit),view={bucket:0,bucketCapacity:250};
  const aim=new T.Raycaster(new T.Vector3(),new T.Vector3(0,0,-1));
  const pose={position:{x:0,z:0},yaw:0,first:true,time:1,sinceAction:1};
  try{
    for(const pressing of [false,true,false]){
      actor.update(view,'brush',{...pose,pressing});
      const tufts=actor.firstHand.getObjectByName('brush_tufts')!;
      expect(tufts.scale.y).toBe(pressing ? .8 : 1);
      if(pressing)expect(tufts.rotation.z).toBeGreaterThan(.25);
      else expect(tufts.rotation.z).toBeCloseTo(0);
      actor.firstHand.updateMatrixWorld(true);
      expect(aim.intersectObject(tufts)).toHaveLength(0);
    }
    actor.update(view,'bucket',pose);
    expect(actor.firstHand.getObjectByName('brush_tufts')).toBeUndefined();
  }finally{actor.dispose();kit.dispose();}
});
