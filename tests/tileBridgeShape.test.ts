import {expect,it,vi} from 'vitest';
import * as T from 'three/webgpu';
import {TileBridgeRenderer} from '../src/adapters/renderer/tileBridge';
import {bridgeFooting,bridgeOutline} from '../src/domain/tileBridgeShape';
import {terraceConfig} from '../src/content/load';
import {coastGrid} from '../src/domain/dualIsland';
import {pointInPolygon} from '../src/domain/geometry';
import {cross,crossing,gap,mid,normal,offset,sideStarts,sub,unit} from '../src/domain/quadGrid';
import {bridgeGate,bridgePlace,bridgePlan,type BridgeSiteAt} from '../src/domain/tileBridge';

it('五张岛逐个检查直线、转角、多岔口和海岸裁切格，门柱合缝，板面不翻转、不超界',()=>{
  let sockets=0,shapes=0,worst=0;
  for(const seed of [1,2,7,42,183]){
    const grid=coastGrid(seed,terraceConfig.coast.grid);
    for(const q of grid.cells){
      const around=sideStarts(q).filter(i=>q.sides[i]);
      for(const side of around){
        const other=grid.cell(q.sides[side]!);
        const back=sideStarts(other).find(j=>other.sides[j]===q.id)!;
        const [a,b]=bridgeGate(q,side),[c,d]=bridgeGate(other,back);
        worst=Math.max(worst,gap(a,d),gap(b,c));sockets++;
      }
      for(let mask=0;mask<1<<around.length;mask++){
        const links=around.filter((_,i)=>mask&(1<<i)).map(i=>q.sides[i]!.i);
        const {center,corners}=bridgeOutline(q,{id:q.id.i,y:.09,kind:'span',links,roads:[],walkable:true});
        if(corners.filter(t=>t.open).length!==links.length)throw Error('连接口数量不符');
        for(const [i,v] of corners.entries()){
          const a=v.p,b=corners[(i+1)%corners.length].p;
          if(cross(sub(a,center),sub(b,center))<1e-6)throw Error('板面翻转或退化');
          if(!v.open&&!pointInPolygon(mid(a,b),q.points))throw Error('护栏超出地格');
        }
        shapes++;
      }
    }
  }
  expect(worst).toBeLessThan(1e-6);
  expect(shapes).toBeGreaterThan(10000);
  expect(sockets).toBeGreaterThan(4000);
});

it('桥面、桥头和栏杆单批绘制。预览与换件释放原几何，并保留可复用的木纹和切线',()=>{
  const grid=coastGrid(1,terraceConfig.coast.grid),renderer=new TileBridgeRenderer(grid);
  const q=grid.cells.find(q=>!q.fan!.boundary&&grid.adjacent(q.id).length===4)!;
  const [a,b,c,d]=grid.adjacent(q.id).map(t=>t.i),id=q.id.i;
  const site:BridgeSiteAt=i=>({kind:i===id?'gap':'land',y:.8});
  const before=bridgePlan(grid,[a,id,c],site),next=bridgePlace(grid,before.ids,[b,d],site);
  const mesh=()=>renderer.root.children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
  renderer.update(before);
  const first=mesh(),disposed=vi.spyOn(first.geometry,'dispose');
  renderer.update(bridgePlan(grid,[c,id,a],site));
  expect(mesh()).toBe(first);
  renderer.update(before,next);
  expect(disposed).toHaveBeenCalledOnce();
  expect(renderer.root.children).toHaveLength(1);
  const {geometry,material}=mesh();
  expect(material.side).toBe(T.FrontSide);
  expect(material.map?.colorSpace).toBe(T.SRGBColorSpace);
  expect(material.normalMap?.colorSpace).toBe(T.NoColorSpace);
  expect(material.roughnessMap).toBe(material.aoMap);
  for(const attr of ['position','normal','tangent','uv','color']){
    expect(geometry.getAttribute(attr).array.every(Number.isFinite)).toBe(true);
  }
  const pos=geometry.getAttribute('position'),normal=geometry.getAttribute('normal'),index=geometry.index!;
  let faces=0,underside=0;
  for(let i=0;i<index.count;i+=3){
    const at=(k:number)=>new T.Vector3().fromBufferAttribute(pos,index.getX(i+k));
    if(new T.Triangle(at(0),at(1),at(2)).getArea()<1e-9)throw Error('退化面');
    const heights=[at(0).y,at(1).y,at(2).y];
    if(heights.every(y=>Math.abs(y-.755)<1e-6)){
      if(normal.getY(index.getX(i))>-.999)throw Error('桥底绕序错误');
      underside++;
    }
    if(heights.every(y=>Math.abs(y-.89)<1e-6)){
      if(normal.getY(index.getX(i))<.999)throw Error('板面绕序错误');
      faces++;
    }
  }
  expect(faces).toBeGreaterThan(12);
  expect(underside).toBe(faces); // No post end caps coplanar with the deck.
  expect(index.count/3).toBeLessThan(1500);
  const texture=vi.spyOn(material.map!,'dispose'),mat=vi.spyOn(material,'dispose');
  renderer.update(next);
  expect(mesh().material).toBe(material);
  renderer.update(bridgePlan(grid,[],site));
  expect(renderer.root.children).toHaveLength(0);
  renderer.dispose();
  expect(texture).toHaveBeenCalledOnce();
  expect(mat).toHaveBeenCalledOnce();
});

it('玩家脚下按实际桥面限位，栏杆外仍属本格也不能走，真实接缝允许一毫米误差',()=>{
  const grid=coastGrid(1,terraceConfig.coast.grid);
  const q=grid.cells[89],site:BridgeSiteAt=id=>({kind:id===89?'gap':'land',y:0});
  const plan=bridgePlan(grid,[244,89,87],site);
  const check=(point:typeof q.center)=>bridgeFooting(grid,plan,q.id,point);
  expect(check(q.center)).toBe(true);
  expect(bridgeFooting(grid,bridgePlan(grid,[89,87],site),q.id,q.center)).toBe(false);
  for(const side of sideStarts(q)){
    const at=crossing(q,side),other=q.sides[side]!;
    const near=offset(q.center,sub(at,q.center),.9);
    expect(grid.at(near)).toEqual(q.id);
    const open=other.i===244||other.i===87;
    expect(check(near)).toBe(open);
    if(!open)continue;
    const [a,b]=bridgeGate(q,side),out=normal(unit(sub(a,b)));
    expect(check(at)).toBe(true);
    expect(check(offset(at,out,.0009))).toBe(true);
    expect(check(offset(at,out,.002))).toBe(false);
    expect(bridgeFooting(grid,plan,other,grid.center(other))).toBe(true);
  }
});
