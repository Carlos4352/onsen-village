import {readFileSync,readdirSync} from 'node:fs';
import {expect,it} from 'vitest';
import {BufferGeometry,Float32BufferAttribute,Quaternion,Vector3} from 'three';
import {mapSquare,type Weights} from '../src/domain/quadCage';
import {QuadGrid,gap} from '../src/domain/quadGrid';
import {DualGrid} from '../src/domain/dualGrid';
import {key,same} from '../src/domain/tilemap';
import {DualGroundTemplate} from '../src/adapters/renderer/coastDual';
import coast from '../data/coast.json';
const folder='public/assets/coast/';
const section=[[-.32,-.5],[0,-.5],[0,-.12],[.025,-.065],[.015,0],[-.30,0],[-.33,-.045],[-.32,-.12]];
const required=['ground','bank_concave','bank_convex','bank_straight','bank_ladder','bank_steps','moss','pail','lamp','desk'];
it('ships the complete set of original game assets',()=>{
 expect(readdirSync(folder)).toEqual(expect.arrayContaining(required.map(n=>n+'-lod1.glb')));
});
for(const id of required) it(id+' is self-contained and meets the connector contract',()=>{
 const buf=readFileSync(folder+id+'-lod1.glb');
 expect(buf.readUInt32LE(4)).toBe(2);
 expect(buf.readUInt32LE(8)).toBe(buf.length);
 const end=20+buf.readUInt32LE(12),doc=JSON.parse(buf.toString('utf8',20,end));
 expect(doc.extensionsRequired??[]).toEqual([]);
 for (const ref of [...doc.images,...doc.buffers])expect(ref.uri).toBeUndefined();
 for(const mesh of doc.meshes)for(const primitive of mesh.primitives){
   const material=doc.materials[primitive.material];
   if(material.normalTexture)expect(primitive.attributes.TANGENT).toBeDefined();
 }
 if(!id.startsWith('bank_'))return;
 expect(doc.meshes).toHaveLength(1);
 expect(doc.materials).toHaveLength(1);
 const primitive=doc.meshes[0].primitives[0];
 const a=doc.accessors[primitive.attributes.POSITION],v=doc.bufferViews[a.bufferView];
 expect(a.componentType).toBe(5126);
 const positions=Array.from({length:a.count},(_,i)=>{
   const offset=end+8+(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??12);
   return new Vector3(...[0,4,8].map(k=>buf.readFloatLE(offset+k)));
 });
 const z=id==='bank_convex'?-1:id==='bank_concave'?1:0;
 for(const side of ['A','B']){
   const node=doc.nodes.find((n:{name:string})=>n.name===id+'__CONNECT_'+side);
   const anchor=side==='A'?new Vector3(-.5,0,0):new Vector3(z?0:.5,0,.5*z);
   expect(anchor.distanceTo(new Vector3().fromArray(node.translation))).toBeLessThan(.001);
   const outward=new Vector3(1,0,0).applyQuaternion(new Quaternion().fromArray(node.rotation??[0,0,0,1]));
   expect(outward.angleTo(anchor)).toBeLessThan(.5*Math.PI/180);
   const normal=new Vector3(-outward.z,0,outward.x).multiplyScalar(side==='A'?-1:1);
   for(const [depth,height] of section) {
     const p=anchor.clone().addScaledVector(normal,depth);p.y=height;
     expect(positions.some(q=>q.distanceTo(p)<.001),side+' 端面缺少 '+p.toArray()).toBe(true);
   }
 }
});

function readGround(){
 const buf=readFileSync(folder+'ground-lod1.glb');
 const end=20+buf.readUInt32LE(12),glb=JSON.parse(buf.toString('utf8',20,end));
 const attributes=glb.meshes[0].primitives[0].attributes;
 const read=(id:number,stride:number)=>{
   const a=glb.accessors[id],v=glb.bufferViews[a.bufferView];
   const offset=end+8+(v.byteOffset??0)+(a.byteOffset??0);
   return Array.from({length:a.count},(_,i)=>Array.from({length:stride},(_,j)=>
     buf.readFloatLE(offset+i*(v.byteStride??stride*4)+j*4)));
 };
 const indices=glb.accessors[glb.meshes[0].primitives[0].indices];
 const view=glb.bufferViews[indices.bufferView];
 const start=end+8+(view.byteOffset??0)+(indices.byteOffset??0);
 expect(indices.componentType).toBe(5125);
 return {weights:read(attributes._CAGE_WEIGHT,4),rest:read(attributes.POSITION,3),uv:read(attributes.TEXCOORD_0,2),
   indices:Array.from({length:indices.count},(_,i)=>buf.readUInt32LE(start+i*4))};
}

it('reads actual Blender weight groups and matches all 13 samples of every shared seam',()=>{
 const {weights,rest}=readGround();
 const edges:Weights[][]=[[],[],[],[]];
 weights.forEach((w,i)=>{
   expect(Math.min(...w)).toBeGreaterThanOrEqual(0);
   expect(w.reduce((a,x)=>a+x,0)).toBeCloseTo(1,6);
   const [x,y,z]=rest[i];
   expect(w[1]+w[2]).toBeCloseTo(.5+x,6);
   expect(w[2]+w[3]).toBeCloseTo(.5+z,6);
   for(let side=0;side<4;side++)if(w[side]+w[(side+1)%4]>.999999){
     edges[side].push(w as unknown as Weights);
     expect(Math.abs(y)).toBeLessThan(.0001);
   }
 });
 edges.forEach((e,s)=>{expect(e).toHaveLength(13);e.sort((a,b)=>b[s]-a[s]);});
 const g=new QuadGrid(1,coast.grid);
 let worst=0;
 for(const q of g.cells)q.sides.forEach((peer,s)=>{
   if(!peer)return;
   const other=g.cell(peer),j=other.sides.indexOf(q.id);
   for(let i=0;i<edges[s].length;i++){
     worst=Math.max(worst,gap(mapSquare(edges[s][i],q.points),mapSquare(edges[j][12-i],other.points)));
   }
 });
 expect(worst).toBeLessThan(.001);
});

it('reassembles the GLB from dual sectors, sharing cut vertices without covering pools or flipping faces',()=>{
 const {weights,rest,uv,indices}=readGround();
 const source=new BufferGeometry();
 source.setAttribute('position',new Float32BufferAttribute(rest.flat(),3));
 source.setAttribute('_cage_weight',new Float32BufferAttribute(weights.flat(),4));
 source.setAttribute('uv',new Float32BufferAttribute(uv.flat(),2));
 source.setIndex(indices);
 const kit=new DualGroundTemplate(source);
 const grid=new QuadGrid(1,coast.grid),dual=new DualGrid(grid);
 const wet=grid.survey[0],cells=grid.cells.filter(q=>!same(q.id,wet));
 const paint=new Map(cells.map(c=>[key(c.id),{height:-.04,color:0x829f57,tint:1}]));
 const patches=dual.resolve(t=>same(t,wet)?'pool':'land');
 const mesh=kit.build(patches,paint);
 const pos=mesh.getAttribute('position'),index=mesh.index!;
 expect(pos.count).toBe(cells.length*weights.length);
 expect(index.count).toBe(cells.length*indices.length);
 let area=0,minCross=Infinity;
 for(let i=0;i<index.count;i+=3){
   const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
   const cross=(pos.getZ(b)-pos.getZ(a))*(pos.getX(c)-pos.getX(a))-
     (pos.getX(b)-pos.getX(a))*(pos.getZ(c)-pos.getZ(a));
   minCross=Math.min(minCross,cross);area+=cross*.5;
 }
 expect(minCross).toBeGreaterThan(0);
 expect(area).toBeCloseTo(cells.reduce((a,c)=>a+c.area,0),4);
 // The same authored sample on the shared centre loops must map to a
 // single position, independent of the order in which dual cells arrive.
 const face=cells.find(c=>c.indices.some(i=>patches[i].kind==='tip'))!;
 const only=patches.map(d=>({...d,sectors:d.sectors.filter(s=>same(s.tile,face.id)),
   states:d.sectors.flatMap((s,i)=>same(s.tile,face.id)?[d.states[i]]:[])}));
 const expected=new Map(uv.map(([u,v],i)=>[u+','+v,i]));
 for(const order of [only,[...only].reverse()]){
   const one=kit.build(order,paint),coords=one.getAttribute('position'),tex=one.getAttribute('uv');
   expect(coords.count).toBe(169);
   for(let i=0;i<coords.count;i++){
     const id=expected.get(tex.getX(i)+','+tex.getY(i))!;
     const p=mapSquare(weights[id] as unknown as Weights,face.points);
     expect(gap(p,{x:coords.getX(i),z:coords.getZ(i)})).toBeLessThan(1e-5);
     expect(coords.getY(i)).toBeCloseTo(rest[id][1]-.04,6);
   }
   one.dispose();
 }
 // Invalid replacement art must fail early instead of producing overlapping sectors.
 const far=weights.findIndex(w=>w[2]===1),near=weights.findIndex(w=>w[0]===1);
 source.setIndex([near,far,1,...indices]);
 expect(()=>new DualGroundTemplate(source)).toThrow('跨越对偶分割线');
 source.dispose();mesh.dispose();
});
