import * as T from 'three/webgpu';
import {expect,it} from 'vitest';
import {SpringScenery} from '../src/adapters/renderer/spring3d';
import {terraceConfig} from '../src/content/load';
import {islandRelief} from '../src/domain/coastElevation';
import {coastGrid} from '../src/domain/dualIsland';
import {SpringField,type FieldAction} from '../src/domain/springDiscovery/field';
import {defaultLens} from '../src/ports/coastLens';

const grid=coastGrid(1,terraceConfig.coast.grid);
const {elevations}=islandRelief(grid);

it('双尺随相对方位转动，在普通第一人称视野和减少动态模式下都能看见夹紧的尺尖',()=>{
  const scene=new SpringScenery(grid,elevations);
  const camera=new T.PerspectiveCamera(defaultLens.fov,16/9,.045,150);
  camera.add(scene.hand);
  const tips=()=>{
    camera.updateMatrixWorld();
    const arms=scene.hand.children.filter(o=>o.position.x!==0) as T.Mesh[];
    return arms.map(arm=>{
      arm.geometry.computeBoundingBox();
      const end=arm.geometry.boundingBox!.min.z;
      return new T.Vector3(0,0,end).applyMatrix4(arm.matrixWorld).project(camera);
    });
  };
  try{
    scene.tick(0,undefined,false);
    expect(scene.hand.visible).toBe(false);
    scene.tick(1,{bearing:0,strength:.1,locked:false},false);
    expect(scene.hand.visible).toBe(true);
    const open=tips();
    expect(open.length).toBe(2);
    expect(open[1].x-open[0].x).toBeGreaterThan(.4);
    scene.tick(2,{bearing:.5,strength:.1,locked:false},false);
    tips().forEach((v,i)=>expect(v.x).toBeGreaterThan(open[i].x));
    for(const reduced of [false,true]){
      scene.tick(3,{bearing:0,strength:1,locked:true},reduced);
      const held=tips();
      expect(Math.abs(held[1].x-held[0].x)).toBeLessThan(.04);
      for(const v of held){
        expect(v.y).toBeGreaterThan(-.55);
        expect(v.y).toBeLessThan(-.13);
      }
    }
  }finally{scene.dispose();}
  expect(camera.children).toHaveLength(0);
});

it('从热石到双泉，仅绘制已公开的状态，两次开泉都释放上一阶段的网格与实例',()=>{
  const field=new SpringField(grid);
  const scene=new SpringScenery(grid,elevations);
  const live=new Set<T.BufferGeometry|T.InstancedMesh>();
  const refresh=()=>{
    scene.update(field.snapshot());
    expect(live.size).toBe(0);
    scene.tick(17,undefined,false);
    scene.root.traverse(o=>{
      if(!(o instanceof T.Mesh))return;
      const g=o.geometry;
      expect(g.attributes.position.array.every(Number.isFinite)).toBe(true);
      live.add(g);g.addEventListener('dispose',()=>live.delete(g));
      if(o instanceof T.InstancedMesh){
        expect(o.instanceMatrix.array.every(Number.isFinite)).toBe(true);
        live.add(o);o.addEventListener('dispose',()=>live.delete(o));
      }
    });
    expect(live.size).toBeGreaterThan(0);
  };
  const act=(action:FieldAction)=>{
    const result=field.act(action);
    expect(result.ok,result.message).toBe(true);
    refresh();
  };
  try{
    refresh();
    const hot=grid.cells[field.snapshot().shallow.hotStone].center;
    const bounds=new T.Box3().setFromObject(scene.root);
    expect(bounds.min.x).toBeGreaterThan(hot.x-1);
    expect(bounds.max.x).toBeLessThan(hot.x+1);
    for(const key of ['shallow','deep'] as const){
      if(key==='deep'){
        act({type:'research'});
        const q=grid.cells.find(q=>field.signal(q.center,0).id===q.id.i)!;
        act({type:'probe',id:q.id.i,position:q.center});
      }
      const read=()=>field.snapshot()[key]!;
      act({type:'reveal',id:read().hotStone});
      act({type:'fill',id:read().hotStone});
      for(let n=0;n<=read().total&&read().stage==='dig';n++)act({type:'reveal',id:read().frontier[0]});
      const choice=read().rocks.find(r=>r.cap&&(key==='shallow'?r.warm&&r.connection==='joined':r.crystal&&r.highJet))!;
      for(const type of ['mark','confirm','open','open','open'] as const)act({type,id:choice.id});
      expect(read().stage).toBe('flowing');
    }
  }finally{scene.dispose();}
  expect(live.size).toBe(0);
});
