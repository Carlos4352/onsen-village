import {expect,it,vi} from 'vitest';
import * as T from 'three/webgpu';
import {maintenanceConfig} from '../../content/load';
import {Coast} from '../../domain/coast';
import {groundY} from '../../domain/coastElevation';
import {pointInPolygon} from '../../domain/geometry';
import {crossing,mid,sideStarts,standingPoint,sub,unit} from '../../domain/quadGrid';
import {bridgeGate} from '../../domain/tileBridge';
import {StreetRenderer,type StreetView} from './coastStreet';
import {stallPose} from './coastStreetParts';
import {turfDrop} from './duoSurface';

const v=new Coast(maintenanceConfig,1).snapshot();
const q=v.grid.cells[66],front=q.sides.find(t=>t)!;
type Mesh=T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
const meshes=(obj:T.Object3D)=>{
  const all:Mesh[]=[];
  obj.traverse(o=>{if(o instanceof T.Mesh)all.push(o as Mesh);});
  return all;
};
const faces=(o:T.Object3D)=>meshes(o).reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.getAttribute('position').count)/3,0);
const positions=(o:T.Object3D)=>meshes(o).flatMap(m=>{
  const pos=m.geometry.getAttribute('position');
  return Array.from({length:pos.count},(_,i)=>new T.Vector3().fromBufferAttribute(pos,i));
});

it('狭窄海岸和异形格的各朝向都把柜面和顶棚保留在占地内',()=>{
  const street=new StreetRenderer();
  let small=1,lot=q.id.i,frontId:number|undefined;
  for(const parcel of v.grid.cells){
    for(const side of sideStarts(parcel)){
      const pose=stallPose(parcel,0,parcel.sides[side]?.i,.425,.295);
      const corners=[-.425,.425].flatMap(x=>[-.295,.295].map(z=>new T.Vector3(x,0,z).applyMatrix4(pose)));
      expect(corners.every(p=>pointInPolygon(p,parcel.points))).toBe(true);
      if(parcel.sides[side]&&pose.elements[5]<small){
        small=pose.elements[5];lot=parcel.id.i;frontId=parcel.sides[side]!.i;
      }
    }
  }
  const smallest=v.grid.cells[lot],floor=groundY(v,smallest.id,standingPoint(smallest))-turfDrop;
  street.update({...v,market:{places:[{id:lot,kind:'dango',front:frontId}]}},false);
  expect(positions(street.root).every(p=>pointInPolygon(p,smallest.points))).toBe(true);
  const bounds=new T.Box3().setFromObject(street.root);
  expect(bounds.min.y-floor).toBeLessThan(.001);
  expect(bounds.max.y-floor).toBeGreaterThan(1.11);
  street.dispose();
});

it('独立亭、单格廊檐都在庭园单件预算内',()=>{
  const street=new StreetRenderer();
  for(const streetView of [{covered:[],rest:66},{covered:[66]}]){
    street.update({...v,roads:[q.id],street:streetView},false);
    expect(faces(street.root)).toBeGreaterThan(0);
    expect(faces(street.root)).toBeLessThan(1000);
  }
  street.dispose();
});

it('未解锁时不生成摊位，连廊未盖在路上则不描边',()=>{
  const street=new StreetRenderer();
  const scene=new T.Scene().add(street.root);
  street.update(v,false);
  expect(faces(scene)).toBe(0);
  street.update({...v,roads:[],street:{covered:[q.id.i]}},true);
  expect(faces(scene)).toBe(0);
  street.dispose();
});

it('茶摊和团子车正面朝实际接客口，落在真实地格内，轮脚贴地，两车造型有别',()=>{
  const street=new StreetRenderer(),totals:number[]=[];
  const lot=standingPoint(q),y=groundY(v,q.id,lot)-turfDrop;
  for(const kind of ['tea','dango'] as const){
    street.update({...v,market:{places:[{id:q.id.i,kind,front:front.i}]}},false);
    const points=positions(street.root);
    expect(points.every(p=>pointInPolygon(p,q.points))).toBe(true);
    expect(Math.abs(Math.min(...points.map(p=>p.y))-y)).toBeLessThan(.013);
    expect(Math.max(...points.map(p=>p.y))-y).toBeGreaterThan(.65);
    const pose=stallPose(q,y,front.i,.425,.295);
    const facing=new T.Vector3(0,0,1).transformDirection(pose);
    const goal=unit(sub(crossing(q,q.sides.indexOf(front)),lot));
    expect(facing.x*goal.x+facing.z*goal.z).toBeCloseTo(1);
    totals.push(faces(street.root));
    expect(totals.at(-1)).toBeLessThan(1000);
    expect(meshes(street.root).length).toBeLessThanOrEqual(4);
    const local=points.map(p=>p.applyMatrix4(pose.clone().invert()));
    expect(local.some(p=>Math.abs(p.z-.276)<.0001&&p.y>1.1)).toBe(true);
  }
  expect(totals[0]).not.toEqual(totals[1]);
  street.dispose();
});

it('成熟和采收只更新田畦，不重建摊车、切换镜头不重建几何',()=>{
  const street=new StreetRenderer();
  const view=(ripe:boolean):StreetView=>({...v,market:{places:[{id:66,kind:'bed',ripe},{id:67,kind:'tea'}]}});
  street.update(view(false),false);
  const plots=street.root.getObjectByName('田畦')!,high=street.root.getObjectByName('廊檐与幌子')!;
  const old=vi.spyOn(meshes(plots)[0].geometry,'dispose'),idle=faces(plots);
  const booth=meshes(high)[0],release=vi.spyOn(booth.geometry,'dispose');
  street.update(view(false),true);
  expect(high.visible).toBe(false);
  expect(old).not.toHaveBeenCalled();
  street.update(view(true),false);
  expect(high.visible).toBe(true);
  expect(old).toHaveBeenCalledOnce();
  expect(faces(plots)).toBeGreaterThan(idle);
  expect(faces(plots)).toBeLessThan(1000);
  street.update(view(false),false);
  expect(faces(plots)).toBe(idle);
  expect(release).not.toHaveBeenCalled();
  street.dispose();
  expect(release).toHaveBeenCalledOnce();
});

it('坡路高低口两侧屋脊、瓦檐共享三个接口，廊下通道净高充足',()=>{
  const ramp=v.ramps.find(t=>t)!;
  const street=new StreetRenderer(),roads=[ramp.low,ramp.tile,ramp.high];
  const view={...v,roads,street:{covered:roads.map(r=>r.i)}};
  street.update(view,false);
  const high=street.root.getObjectByName('廊檐与幌子')!,outline=street.root.getObjectByName('连廊俯视标线')!;
  const panels=positions(meshes(high)[0]);
  const parcel=v.grid.cell(ramp.tile);
  for(const end of [ramp.low,ramp.high]){
    const side=sideStarts(parcel).find(i=>parcel.sides[i]?.i===end.i)!;
    const contact=crossing(parcel,side);
    for(const p of [...bridgeGate(parcel,side),contact]){
      const y=groundY(v,end,p)+(p===contact?2.385:2.169);
      const p3=new T.Vector3(p.x,y,p.z);
      expect(panels.filter(vertex=>vertex.distanceTo(p3)<1e-5).length,p3.toArray().join(',')).toBeGreaterThanOrEqual(2);
    }
    const passage=positions(high).filter(p=>Math.hypot(p.x-contact.x,p.z-contact.z)<.14);
    expect(Math.min(...passage.map(p=>p.y))-groundY(v,end,contact)).toBeGreaterThan(1.9);
  }
  expect(outline.visible).toBe(false);
  const mesh=meshes(high)[0];
  street.update(view,true);
  expect(outline.visible).toBe(true);
  expect(high.visible).toBe(false);
  expect(meshes(high)[0]).toBe(mesh);
  expect(faces(outline)).toBeGreaterThan(0);
  street.dispose();
});

it('候车檐沿既有栈桥中心摆放并避开车身，关掉升级后全部清理',()=>{
  const street=new StreetRenderer();
  street.update({...v,tech:{tools:[{id:'station',owned:true}]}},false);
  const station=v.grid.cell(v.station),n=station.points.length;
  const i=station.sides.findIndex((t,k)=>!t&&station.points[k].z===0&&station.points[(k+1)%n].z===0);
  const x=mid(station.points[i],station.points[(i+1)%n]).x;
  const box=new T.Box3().setFromObject(street.root);
  expect(box.getCenter(new T.Vector3()).x).toBeCloseTo(x);
  expect(box.min.z).toBeGreaterThan(-1.58);
  expect(box.max.z).toBeLessThan(.11);
  expect(box.max.y).toBeGreaterThan(2.4);
  expect(faces(street.root)).toBeLessThan(1000);
  const material=meshes(street.root).find(m=>m.material.map)!.material;
  const released=[material,material.map!,material.normalMap!,material.roughnessMap!].map(m=>vi.spyOn(m,'dispose'));
  street.update(v,false);
  expect(faces(street.root)).toBe(0);
  street.dispose();
  for(const release of released)expect(release).toHaveBeenCalledOnce();
});

it('多向路口经形状变更后仍然合批，旧廊檐与标线全部释放',()=>{
  const street=new StreetRenderer();
  const tile=v.grid.cells.reduce((a,b)=>sideStarts(a).length>sideStarts(b).length?a:b);
  const roads=[tile.id,...v.grid.adjacent(tile.id)];
  street.update({...v,roads,street:{covered:roads.map(t=>t.i)}},false);
  const old=meshes(street.root);
  expect(old.length).toBeLessThanOrEqual(5);
  const releases=old.map(m=>vi.spyOn(m.geometry,'dispose'));
  for(const mesh of old){
    expect(mesh.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
  }
  street.update({...v,roads,street:{covered:[tile.id.i]}},true);
  for(const release of releases)expect(release).toHaveBeenCalledOnce();
  street.dispose();
});

it('廊边歇脚亭换地块后保持净高、几何和材质属性有限',()=>{
  const street=new StreetRenderer();
  for(const rest of [66,67,123]){
    street.update({...v,roads:[front],street:{covered:[front.i],rest}},false);
    const parcel=v.grid.cells[rest],base=groundY(v,parcel.id,standingPoint(parcel));
    const shelter=positions(street.root).filter(p=>pointInPolygon(p,parcel.points));
    expect(Math.max(...shelter.map(p=>p.y))-base).toBeGreaterThan(2.2);
    for(const m of meshes(street.root)){
      for(const attr of Object.values(m.geometry.attributes))expect(attr.array.every(Number.isFinite)).toBe(true);
    }
  }
  street.dispose();
});
