import {expect,it} from 'vitest';
import {Mesh,MeshBasicMaterial,Raycaster,Vector3,type BufferGeometry} from 'three/webgpu';
import {cornerSource} from '../../../tests/duoKit';
import {terraceConfig} from '../../content/load';
import {Coast} from '../../domain/coast';
import {baseY,groundY,islandRelief,rampAt,type Ramp} from '../../domain/coastElevation';
import {DualGrid} from '../../domain/dualGrid';
import {coastGrid} from '../../domain/dualIsland';
import {cross,crossing,mid,sideStarts,sub} from '../../domain/quadGrid';
import {key} from '../../domain/tilemap';
import {Batch,CoastAssets} from './coastAssets';
import {pavedPath,Surface} from './coastMasonry';
import {LawnDetail} from './coastVerge';
import {DuoCorner} from './duoCorner';
import {DuoSurface,turfDrop} from './duoSurface';

const source=new DuoCorner(cornerSource());
const seeds=process.env.RAMP_SEEDS?Array.from({length:Number(process.env.RAMP_SEEDS)},(_,i)=>i):[1,7,42];

// Every uploaded seam has exactly one mate in the opposite winding.
// This includes the point where a horizontal cut runs into an incline.
function inspect(parts:BufferGeometry[],closed:boolean){
  const ids=new Map<string,number>(),edges=new Set<number>();
  const colors=new Map<number,Vector3>();
  const stride=parts.reduce((count,mesh)=>count+mesh.getAttribute('position').count,0);
  for(const mesh of parts){
    const pos=mesh.getAttribute('position'),n=mesh.getAttribute('normal'),t=mesh.getAttribute('tangent');
    const v=Array.from({length:pos.count},(_,i)=>new Vector3().fromBufferAttribute(pos,i));
    const index=v.map(p=>{
      const key=p.toArray().join(' ');
      if(!ids.has(key))ids.set(key,ids.size);
      return ids.get(key)!;
    });
    const normal=v.map((_,i)=>new Vector3().fromBufferAttribute(n,i));
    const rgb=mesh.getAttribute('color');
    for(let i=0;i<pos.count;i++)if(normal[i].y===1){
      const color=new Vector3().fromBufferAttribute(rgb,i),previous=colors.get(index[i]);
      if(previous&&!previous.equals(color))throw Error('草岩接缝色差 '+v[i].toArray());
      colors.set(index[i],color);
    }
    const ab=new Vector3(),ac=new Vector3(),tan=new Vector3(),idx=mesh.index!.array;
    for(let i=0;i<idx.length;i+=3){
      const [a,b,c]=[idx[i],idx[i+1],idx[i+2]];
      const face=ab.subVectors(v[b],v[a]).cross(ac.subVectors(v[c],v[a]));
      for(let j=0;j<3;j++){
        const x=idx[i+j],y=idx[i+(j+1)%3];
        tan.fromBufferAttribute(t,x);
        if(!(face.dot(normal[x])>0&&Math.abs(normal[x].dot(tan))<1e-5&&Math.abs(tan.length()-1)<1e-5))
          throw Error('坡口翻面或切线异常 '+i/3+' '+[v[a],v[b],v[c]].map(p=>p.toArray()).join(' / '));
        if(!closed||v[x].y===-3.25&&v[y].y===-3.25)continue;
        const k=index[x]*stride+index[y];
        if(edges.has(k))throw Error('重叠边 '+v[x].toArray()+' — '+v[y].toArray());
        edges.add(k);
      }
    }
  }
  for(const k of edges)if(!edges.has(k%stride*stride+Math.floor(k/stride))){
    const points=[...ids.keys()];
    throw Error('坡口未封闭 '+points[Math.floor(k/stride)]+' — '+points[k%stride]);
  }
}

function checkPaving(road:Surface){
  const point=(i:number)=>({x:road.pos[3*i],z:road.pos[3*i+2]});
  for(let i=0;i<road.indices.length;i+=3){
    const a=point(road.indices[i]),b=point(road.indices[i+1]),c=point(road.indices[i+2]);
    if(!(cross(sub(c,a),sub(b,a))>0))throw Error('坡面石板翻转 '+JSON.stringify({a,b,c}));
  }
}

it('同深度连续开挖时只分流选中的坑底，兼容全部和不分流',()=>{
  const seed=1,grid=coastGrid(seed,terraceConfig.coast.grid),dual=new DualGrid(grid,'junctions');
  const tile=grid.cells[24].id,other=grid.adjacent(tile)[0];
  const dug=new Set([tile.i,other.i]);
  const states=dual.resolve(t=>dug.has(t.i)?'dug':'land');
  const paint=new Map(grid.cells.map(({id})=>[key(id),{
    height:(dug.has(id.i)?-.25:0)-turfDrop,color:0x956041,tint:1}]));
  for(const split of [false,true,new Set<number>(),new Set([tile.i,grid.station.i])]){
    const {deck,edge}=new DuoSurface(source,grid,states,paint,seed,false,[],split).build();
    try{
      inspect([deck,edge],true);
      const group=deck.groups.find(g=>g.materialIndex===1),index=deck.index!.array;
      if(!split||typeof split!=='boolean'&&!split.size){expect(group).toBeUndefined();continue;}
      const p=deck.getAttribute('position'),owners=new Set<number>();
      for(let i=0;i<index.length;i+=3){
        const a=index[i],b=index[i+1],c=index[i+2];
        if(p.getY(a)>-.2)continue;
        const id=grid.at({x:(p.getX(a)+p.getX(b)+p.getX(c))/3,z:(p.getZ(a)+p.getZ(b)+p.getZ(c))/3})!.i;
        const selected=i>=group!.start&&i<group!.start+group!.count;
        expect(selected).toBe(split===true||split.has(id));
        if(selected)owners.add(id);
      }
      expect(owners).toEqual(split===true?dug:new Set([tile.i]));
    }finally{deck.dispose();edge.dispose();}
  }
});

it('一至四铲穿过坡侧的折点，圆角封闭并保持土色和草色分开',()=>{
  const grid=coastGrid(1,terraceConfig.coast.grid),dual=new DualGrid(grid,'junctions');
  const relief=islandRelief(grid),ramp=relief.ramps[130]!;
  const bank=grid.cells[133].id;
  for(let depth=0;depth<=4;depth++){
    const tiles=dual.resolve(t=>t===bank&&depth?'dug':'land');
    const paint=new Map(grid.cells.map(({id})=>[key(id),{
      height:baseY(relief,id)-(id===bank?depth*.25:0)-turfDrop,
      color:id===bank&&depth?0x956041:0x5db247,tint:1}]));
    const {deck,edge}=new DuoSurface(source,grid,tiles,paint,1,false,relief.ramps,new Set([133])).build();
    try{
      inspect([deck,edge],true);
      // P133's original lower corner was a bare, vertical knife edge.
      // It must not survive the convex turn above the downhill landing.
      if(depth<2){
        const v=ramp.points[3],p=edge.getAttribute('position');
        let nearest=Infinity;
        for(let i=0;i<p.count;i++)nearest=Math.min(nearest,Math.hypot(p.getX(i)-v.x,p.getZ(i)-v.z));
        expect(nearest).toBeGreaterThan(.015);
      }
      if(!depth)continue;
      const soil=deck.groups.find(g=>g.materialIndex===1)!;
      const rgb=deck.getAttribute('color'),index=deck.index!.array;
      for(let i=soil.start;i<soil.start+soil.count;i++){
        const id=index[i];
        expect(rgb.getX(id)).toBeGreaterThan(rgb.getY(id));
      }
    }finally{deck.dispose();edge.dispose();}
  }
});

it('坡侧碰到水池，断面只封到坡高与池沿相交的位置',()=>{
  const a={x:0,z:0},b={x:1,z:0},wall=new Surface();
  wall.taper(a,b,.2,.2,0,.8);
  wall.taper(b,a,.8,0,.1,.1);
  expect(wall.indices).toHaveLength(6);
  expect(wall.pos[0]).toBeCloseTo(.25,6);
  expect(wall.pos[9]).toBeCloseTo(.125,6);
  const mesh=wall.geom();
  try{inspect([mesh],false);}finally{mesh.dispose();}
});

it('坡口铺路后石板旁的草色在平台和角件之间连续',()=>{
  const view=new Coast(terraceConfig,1).snapshot(),{grid}=view;
  const paint=new Map(grid.cells.map(({id})=>
    [key(id),{height:baseY(view,id)-turfDrop,color:0x5db247,tint:1}]));
  const {deck,edge}=new DuoSurface(source,grid,view.groundTiles,paint,1,false,view.ramps).build();
  const kit=new CoastAssets(),road=new Surface();
  try{
    for(const ramp of view.ramps)if(ramp)for(const tile of [ramp.low,ramp.tile,ramp.high]){
      const q=grid.cell(tile),mask=sideStarts(q).reduce((bits,i)=>
        bits|([ramp.low,ramp.tile,ramp.high].some(t=>t===q.sides[i])?1<<i:0),0);
      pavedPath(road,q,view,mask,123);
    }
    expect(road.pos.length).toBeGreaterThan(0);
    new LawnDetail().apply(deck,view,road.footprints,new Batch(kit),edge);
    inspect([deck,edge],true);
    const top=new Map<string,number>();
    const at=(mesh:BufferGeometry,i:number)=>new Vector3().fromBufferAttribute(mesh.getAttribute('position'),i).toArray().join();
    for(let i=0;i<deck.getAttribute('position').count;i++)top.set(at(deck,i),i);
    let slopes=0;
    for(let i=0;i<edge.getAttribute('position').count;i++){
      if(edge.getAttribute('tangent').getW(i)>=0||edge.getAttribute('normal').getY(i)===1)continue;
      const j=top.get(at(edge,i));
      expect(j).toBeDefined();
      for(const name of ['normal','tangent','uv1','color']){
        const a=edge.getAttribute(name),b=deck.getAttribute(name);
        for(let k=0;k<a.itemSize;k++)expect(a.getComponent(i,k)).toBe(b.getComponent(j!,k));
      }
      slopes++;
    }
    expect(slopes).toBeGreaterThan(20);
    // Follow a rock course through its changing height. Closing a loop
    // may add a whole number of UV repeats but never a fractional step.
    const joints=new Set(view.ramps.flatMap(r=>r?r.points.map(p=>Math.fround(p.x)+'/'+Math.fround(p.z)):[]));
    const p=edge.getAttribute('position'),uv=edge.getAttribute('uv1'),n=edge.getAttribute('normal');
    const runs=new Map<string,number>();
    let joins=0;
    for(let i=0;i<p.count;i++){
      const xz=p.getX(i)+'/'+p.getZ(i);
      if(!joints.has(xz)||n.getY(i)!==0||Math.abs(uv.getY(i)+p.getY(i)/1.3)>1e-5)continue;
      const id=xz+'/'+p.getY(i)+'/'+n.getX(i)+'/'+n.getZ(i);
      const u=runs.get(id);
      if(u!==undefined){
        const repeat=uv.getX(i)-u;
        expect(repeat).toBeCloseTo(Math.round(repeat),4);joins++;
      }
      runs.set(id,uv.getX(i));
    }
    expect(joins).toBeGreaterThan(20);
  }finally{kit.dispose();deck.dispose();edge.dispose();}
});

for(const seed of seeds)it('地图 '+seed+' 的草坡、路板和开挖断面使用同一组扇面高度',()=>{
  const grid=coastGrid(seed,terraceConfig.coast.grid),dual=new DualGrid(grid,'junctions');
  const relief=islandRelief(grid),ramps=relief.ramps.filter((r):r is Ramp=>!!r);
  expect(ramps.length).toBeGreaterThan(0);
  const view={...relief,pools:[],station:grid.station};
  for(const ramp of ramps){
    const q=grid.cell(ramp.tile),road=new Surface();
    const mouths=sideStarts(q).filter(i=>q.sides[i]===ramp.high||q.sides[i]===ramp.low);
    expect(mouths.length).toBe(2);
    pavedPath(road,q,view,mouths.reduce((mask,i)=>mask|1<<i,0),123);
    checkPaving(road);
    expect(road.footprints.length).toBe(5);
    for(let i=0;i<road.pos.length;i+=3){
      const p={x:road.pos[i],z:road.pos[i+2]},dy=road.pos[i+1]-groundY(view,q.id,p);
      if(!(dy>=-.044&&dy<=.023))throw Error('石板离开坡面 '+q.id.i);
    }
    for(const i of mouths){
      const p=crossing(q,i);
      expect(groundY(view,q.id,p)).toBeCloseTo(baseY(view,q.sides[i]),6);
      expect(road.footprints.some(f=>f.points.includes(p))).toBe(true);
      const landing=grid.cell(q.sides[i]!),approach=new Surface();
      const side=sideStarts(landing).find(j=>landing.sides[j]===q.id)!;
      pavedPath(approach,landing,view,1<<side,321);
      checkPaving(approach);
      expect(approach.footprints.some(f=>f.points.includes(p))).toBe(true);
    }
  }
  const sides=new Set(ramps.flatMap(r=>grid.adjacent(r.tile).filter(t=>t!==r.low&&t!==r.high)));
  for(const mode of ['草坡','侧挖','浅挖','深挖','池岸']){
    const holes=grid.cells.map(({id})=>rampAt(view,id)||mode==='草坡'?0:mode==='侧挖'?(sides.has(id)?-.25:0):
      -.25*(mode==='浅挖'?3*(relief.elevations[id.i]>0?1:0):(id.i*7+seed)%13));
    const pool=(i:number)=>mode==='池岸'&&!view.ramps[i]&&i%4===0;
    const junctions=dual.resolve(t=>pool(t.i)?'pool':holes[t.i]?'dug':'land');
    const paint=new Map(grid.cells.filter(q=>!pool(q.id.i)).map(({id})=>
      [key(id),{height:baseY(view,id)+holes[id.i]-turfDrop,
        color:holes[id.i]?0x956041:0x5db247,tint:.8+.2*baseY(view,id)}]));
    const {deck,edge}=new DuoSurface(source,grid,junctions,paint,seed,false,relief.ramps).build();
    const ground=new Mesh(deck,new MeshBasicMaterial()),ray=new Raycaster();
    try{
      inspect([deck,edge],mode!=='池岸');
      for(const r of ramps)for(const v of r.points){
        const p=mid(r.center,v);
        ray.set(new Vector3(p.x,5,p.z),new Vector3(0,-1,0));
        expect(ray.intersectObject(ground)[0]?.point.y).toBeCloseTo(groundY(view,r.tile,p)-turfDrop,5);
      }
    }catch(cause){throw Error('种子 '+seed+' '+mode,{cause});}
    finally{ground.material.dispose();deck.dispose();edge.dispose();}
  }
},30_000);
