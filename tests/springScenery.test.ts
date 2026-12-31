import * as T from 'three/webgpu';
import {expect,it} from 'vitest';
import {SpringScenery} from '../src/adapters/renderer/spring3d';
import {cover} from '../src/adapters/renderer/spring3d/slate';
import {clear,Shapes} from '../src/adapters/renderer/spring3d/shapes';
import {SlateRelief,slatePrint} from '../src/adapters/renderer/spring3d/slateRelief';
import {turfDrop} from '../src/adapters/renderer/duoSurface';
import {pointInPolygon} from '../src/domain/geometry';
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
  const relief=new Set<T.Material|T.Texture>();
  const vapour=new Set<T.SpriteMaterial|T.Texture>();
  const refresh=()=>{
    scene.update(field.snapshot());
    expect(live.size).toBe(0);
    scene.tick(17,undefined,false);
    scene.root.traverse(o=>{
      if(o instanceof T.Sprite){
        expect(o.position.toArray().every(Number.isFinite)).toBe(true);
        expect(o.material.depthWrite).toBe(false);
        for(const part of [o.material,o.material.map!])if(!vapour.has(part)){
          vapour.add(part);part.addEventListener('dispose',()=>vapour.delete(part));
        }
      }
      if(!(o instanceof T.Mesh))return;
      const g=o.geometry;
      expect(g.attributes.position.array.every(Number.isFinite)).toBe(true);
      if(o.material.normalMap){
        for(const resource of [o.material,o.material.map,o.material.normalMap]){
          if(!relief.has(resource)){
            relief.add(resource);resource.addEventListener('dispose',()=>relief.delete(resource));
          }
        }
        const {normal,tangent,uv}=g.attributes;
        for(let i=0;i<normal.count;i++){
          const n=new T.Vector3().fromBufferAttribute(normal,i),t=new T.Vector3().fromBufferAttribute(tangent,i);
          expect(n.y).toBeGreaterThan(.65);
          expect(t.length()).toBeCloseTo(1,5);
          expect(n.dot(t)).toBeCloseTo(0,5);
          expect(tangent.getW(i)).toBe(1);
          expect(Math.min(uv.getX(i),uv.getY(i))).toBeGreaterThan(0);
          expect(Math.max(uv.getX(i),uv.getY(i))).toBeLessThan(1);
          if(!i)continue;
          const position=g.getAttribute('position');
          const metres=new T.Vector3().fromBufferAttribute(position,0)
            .distanceTo(new T.Vector3().fromBufferAttribute(position,i));
          const pixels=Math.hypot(uv.getX(i)-uv.getX(0),uv.getY(i)-uv.getY(0))*o.material.normalMap.image.width;
          expect(pixels/metres).toBeGreaterThan(128);
        }
      }
      live.add(g);g.addEventListener('dispose',()=>live.delete(g));
      if(o instanceof T.InstancedMesh){
        expect(o.instanceMatrix.array.every(Number.isFinite)).toBe(true);
        live.add(o);o.addEventListener('dispose',()=>live.delete(o));
      }
    });
    const {stage,hotStone,rocks}=field.snapshot().deep??field.snapshot().shallow;
    // Open springs are now owned by the same water renderer as the management game.
    if(stage==='flowing'||rocks.some(r=>r.id===hotStone)&&!rocks.some(r=>r.cap))expect(live.size).toBe(0);
    else expect(live.size).toBeGreaterThan(0);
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
      expect(vapour.size).toBe(2); // 气孔、开缝和流泉共用一个软边贴图与材质
      expect(relief.size).toBe(9); // 三盖各用一份材质、底色图和法线图，两眼复用
    }
  }finally{scene.dispose();}
  expect(live.size).toBe(0);
  expect(relief.size).toBe(0);
  expect(vapour.size).toBe(0);
});

it('地表只留半埋矿粒，压窄地块后仍在实际边界内，回填时矿簇复原',()=>{
  const field=new SpringField(grid);
  const id=field.snapshot().shallow.hotStone,q=grid.cells[id];
  const rim=q.points.map(v=>({x:q.center.x+(v.x-q.center.x)*.76,z:v.z}));
  const sample=(seed:number)=>{
    const scene=new SpringScenery(grid,elevations,()=>rim,seed);
    try{
      const read=()=>{
        scene.update(field.snapshot());
        expect(scene.root.children.length).toBe(1); // 没有热汽、指示牌或轮廓底盘
        const g=(scene.root.children[0] as T.Mesh).geometry;
        const pos=g.getAttribute('position');
        let top=-Infinity,bottom=Infinity;
        for(let i=0;i<pos.count;i++){
          const p=new T.Vector3().fromBufferAttribute(pos,i);
          if(!pointInPolygon(p,rim))throw Error('碎矿越过实际地块边界');
          const h=p.y+turfDrop-elevations[id];
          top=Math.max(top,h);bottom=Math.min(bottom,h);
        }
        expect(bottom).toBeLessThan(0);
        expect(top).toBeGreaterThan(.024);
        expect(top).toBeLessThan(.11);
        return pos.array.slice();
      };
      const before=read();
      field.act({type:'reveal',id});scene.update(field.snapshot());
      field.act({type:'fill',id});
      expect(read()).toEqual(before);
      return before;
    }finally{scene.dispose();}
  };
  expect(sample(1)).not.toEqual(sample(42));
});

it('板岩凹痕采用线性 OpenGL +Y 法线，卵石小窝两侧的高光方向相反',()=>{
  const relief=new SlateRelief();
  try{
    const stone=relief.get('石'),map=stone.normalMap!;
    expect(stone.map?.colorSpace).toBe(T.SRGBColorSpace);
    expect(stone.roughness).toBeGreaterThan(.9);
    expect(stone.normalMapType).toBe(T.TangentSpaceNormalMap);
    expect(map.colorSpace).toBe(T.NoColorSpace);
    expect(map.flipY).toBe(false);
    const {width,height,data}=(map as T.DataTexture).image;
    if(!data)throw Error('板岩法线贴图无像素');
    const green=(y:number)=>data[4*(Math.floor(height*y)*width+Math.floor(width*.443))+1];
    // 下缘法线朝上、上缘朝下，凹坑被反向光照成凸起时此项失败。
    expect(green(.39)).toBeGreaterThan(152);
    expect(green(.472)).toBeLessThan(105);
  }finally{relief.dispose();}
});

it('手记复用三种凹痕的正深度，外围没有裂隙、岩纹或光照残迹',()=>{
  const marks=new Set<number>();
  for(const cap of ['松','竹','石'] as const){
    const {size,depth}=slatePrint(cap);
    expect(depth.length).toBe(size*size);
    let area=0;
    for(let i=0;i<depth.length;i++){
      if(!Number.isFinite(depth[i])||depth[i]<0)throw Error('凹痕深度无效');
      if(!depth[i])continue;
      const x=i%size/size-.5,y=Math.floor(i/size)/size-.5;
      if(Math.abs(x)>.25||Math.abs(y)>.25)throw Error('外围不应包含裂缝');
      area++;
    }
    expect(area).toBeGreaterThan(size*size*.01);
    marks.add(area);
  }
  expect(marks.size).toBe(3);
});

it('不在原地形上叠画岩面、白边、连线或断口提示圈',()=>{
  const scene=new SpringScenery(grid,elevations);
  const view=new SpringField(grid).snapshot(),id=view.shallow.hotStone;
  const edges=grid.adjacent(grid.cells[id].id).map(n=>n.i);
  const rock={id,warm:true,broken:true,vent:false,edges,grooves:edges.slice(0,2)};
  try{
    scene.update({...view,shallow:{...view.shallow,rocks:[rock],contradiction:id}});
    expect(scene.root.children).toHaveLength(0);
  }finally{scene.dispose();}
});

it('各型板岩和碎片闭合，撬起时盖体依然有接地点，顶面与断面共边反向配对',()=>{
  const relief=new SlateRelief(),root=new T.Group(),stone=new T.MeshStandardMaterial();
  try{
    for(const seed of [1,11,42])for(const cap of ['松','竹','石'] as const)for(const stage of [0,1,2]){
      const shapes=new Shapes();
      const rock={id:183,cap,warm:true,vent:false,edges:[],grooves:[],broken:false};
      cover(shapes,root,relief,seed,rock,new T.Vector3(13.081,0,8.518),seed===11 ? .47 : .29,stage,false,false);
      shapes.attach(root,stone);
      const directed=new Set<string>(),adjacent=new Map<string,Set<string>>(),heights=new Map<string,number>();
      let centre='';
      for(const mesh of root.children as T.Mesh[]){
        const g=mesh.geometry,pos=g.getAttribute('position');
        const vertex=(n:number)=>{
          const v=new T.Vector3().fromBufferAttribute(pos,n);
          const key=v.toArray().join(',');
          heights.set(key,v.y);
          return key;
        };
        if(!centre)centre=vertex(0);
        for(let i=0;i<(g.index?.count??pos.count);i+=3){
          const [a,b,c]=[0,1,2].map(j=>vertex(g.index?.getX(i+j)??i+j));
          for(const [x,y] of [[a,b],[b,c],[c,a]]){
            if(x===y||directed.has(x+'>'+y))throw Error('板岩退化面或重叠边');
            directed.add(x+'>'+y);
            if(!adjacent.has(x))adjacent.set(x,new Set());
            adjacent.get(x)!.add(y);
          }
        }
      }
      for(const edge of directed){
        const [a,b]=edge.split('>');
        if(!directed.has(b+'>'+a))throw Error('板岩断面出现缺口 '+edge);
      }
      // Walk the lid itself, ignoring loose chips lying on the ground.
      const connected=new Set([centre]);
      for(const x of connected)for(const y of adjacent.get(x)!)connected.add(y);
      expect(Math.min(...[...connected].map(v=>heights.get(v)!))).toBeLessThan(0);
      expect(heights.get(centre)).toBeGreaterThan(stage===2 ? .15 : .04);
      clear(root);
    }
  }finally{clear(root);stone.dispose();relief.dispose();}
});
