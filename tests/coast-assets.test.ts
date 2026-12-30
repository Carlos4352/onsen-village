import {createHash} from 'node:crypto';
import {coastModelUrl} from '../src/adapters/renderer/coastModelUrl';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {expect,it,vi} from 'vitest';
import {BufferGeometry,Quaternion,Vector3} from 'three';
import {Box3,Group,Mesh,MeshStandardMaterial,BoxGeometry,InstancedMesh} from 'three/webgpu';
import {CoastAssets,modelIds} from '../src/adapters/renderer/coastAssets';
import {Scenery} from '../src/adapters/renderer/coastSea';
import {createMoss} from '../src/adapters/renderer/coastMotion';
import {mapSquare,type Weights} from '../src/domain/quadCage';
import {QuadGrid,cross,dot,gap,normal,sub} from '../src/domain/quadGrid';
import {entrances,fitBanks} from '../src/domain/quadFit';
import {DualGrid} from '../src/domain/dualGrid';
import {key,same,tangent} from '../src/domain/tilemap';
import {DualGroundTemplate} from '../src/adapters/renderer/coastDual';
import {Surface,pavedPath,roundedCorner} from '../src/adapters/renderer/coastMasonry';
import coast from '../data/coast.json';
import budget from '../docs/art-assets/budget.json';
import {readTile,groundSource,bankSource} from './coastTile';
const folder='public/assets/coast/';
const section=[[-.32,-.5],[0,-.5],[0,-.12],[.025,-.065],[.015,0],[-.30,0],[-.33,-.045],[-.32,-.12]];
const baked=['lamp','desk','c01','c02','c03','c04','c05','c06','c07','c14',
 'g01','g02','g03','g04','g05','g06','g07','g08','g09','g10'];
const required=['ground','duo_corner','bank_concave','bank_convex','bank_straight','bank_ladder','bank_steps','moss','pail',...baked];
it('ships the complete set of original game assets',()=>{
 expect(readdirSync(folder).filter(n=>n.endsWith('.glb')).sort()).toEqual(required.map(n=>n+'-lod1.glb').sort());
 expect([...modelIds].sort()).toEqual([...required].sort());
 expect(budget.map(b=>b.key).sort()).toEqual([...baked].sort());
});

it('游戏、工坊与图鉴在子路径下按每件 GLB 的实际内容选择同一版本',()=>{
 const site='https://example.org/onsen-village/';
 for(const id of modelIds){
   const file=id+'-lod1.glb';
   const digest=createHash('sha256').update(readFileSync(folder+file)).digest('hex');
   const url=site+'assets/coast/'+file+'?v='+digest.slice(0,12);
   expect(new URL(coastModelUrl(id),site).href).toBe(url);
   expect(new URL(coastModelUrl(id,'../../'),site+'docs/art-assets/index.html').href).toBe(url);
 }
});

// Count the mounted scene. Each occurrence of a shared mesh costs another draw.
function readModel(path:string){
 const bytes=readFileSync(path),end=20+bytes.readUInt32LE(12),doc=JSON.parse(bytes.toString('utf8',20,end));
 const meshes:number[]=[];
 function visit(i:number){
   const node=doc.nodes[i];
   if(node.mesh!==undefined)meshes.push(node.mesh);
   node.children?.forEach(visit);
 }
 doc.scenes[doc.scene??0].nodes.forEach(visit);
 const primitives=meshes.flatMap(i=>doc.meshes[i].primitives);
 const vertices=primitives.reduce((sum,p)=>sum+doc.accessors[p.attributes.POSITION].count,0);
 const triangles=primitives.reduce((sum,p)=>sum+doc.accessors[p.indices??p.attributes.POSITION].count/3,0);
 return {doc,bytes,bin:bytes.subarray(end+8),primitives,vertices,triangles};
}

// Measure the shipped mesh, never an intermediate reduced authoring variant.
const trees=[['c04','plum'],['c05','laurel'],['c06','fir'],['g01','pine']] as const;
it.each(trees)('%s 保留高模树根位置与树冠范围', (key,plant)=>{
 const kit=new CoastAssets();
 try{
   const high=kit.foliage(plant),a=high.boundingBox!;
   const {doc,bin,primitives,triangles}=readModel(folder+key+'-lod1.glb');
   expect(triangles).toBeLessThan(high.index!.count/(plant==='fir'?3:6));
   const bounds=new Box3(),point=new Vector3();
   for(const node of doc.nodes)expect(node.matrix||node.scale||node.rotation||node.translation).toBeUndefined();
   for(const p of primitives){
     const pos=doc.accessors[p.attributes.POSITION],view=doc.bufferViews[pos.bufferView];
     const offset=(view.byteOffset??0)+(pos.byteOffset??0);
     for(let i=0;i<pos.count;i++){
       const start=offset+i*(view.byteStride??12);
       bounds.expandByPoint(point.set(bin.readFloatLE(start),bin.readFloatLE(start+4),bin.readFloatLE(start+8)));
     }
   }
   expect(bounds.min.y).toBeCloseTo(a.min.y,5);
   for(const axis of ['x','y','z'] as const){
     const span=a.max[axis]-a.min[axis];
     expect(Math.abs((bounds.max[axis]-bounds.min[axis])/span-1),axis).toBeLessThan(.1);
     expect(Math.abs(a.min[axis]-bounds.min[axis]),axis).toBeLessThan(span*.1);
   }
 }finally{kit.dispose();}
});

function checkBakedGeometry({doc,bin,primitives}:ReturnType<typeof readModel>){
 const data=(id:number,type:string,size:number)=>{
   const a=doc.accessors[id],v=doc.bufferViews[a.bufferView],index=type==='SCALAR';
   expect(a.type).toBe(type);
   expect(index?[5121,5123,5125]:[5126]).toContain(a.componentType);
   const bytes=a.componentType===5121?1:a.componentType===5123?2:4;
   const start=a.byteOffset??0,stride=v.byteStride??size*bytes;
   expect(a.count).toBeGreaterThan(0);
   expect(start+(a.count-1)*stride+size*bytes).toBeLessThanOrEqual(v.byteLength);
   return Array.from({length:a.count},(_,i)=>Array.from({length:size},(_,j)=>{
     const offset=(v.byteOffset??0)+start+i*stride+j*bytes;
     return index?bin.readUIntLE(offset,bytes):bin.readFloatLE(offset);
   }));
 };
 for(const p of primitives){
   expect(p.mode??4).toBe(4);
   expect(doc.materials[p.material]).toBeDefined();
   const a=p.attributes,points=data(a.POSITION,'VEC3',3),uv=data(a.TEXCOORD_0,'VEC2',2);
   const n=data(a.NORMAL,'VEC3',3),t=data(a.TANGENT,'VEC4',4),indices=data(p.indices,'SCALAR',1).flat();
   expect([n,t,uv].every(arr=>arr.length===points.length)).toBe(true);
   expect([...points,...uv,...n,...t].every(v=>v.every(Number.isFinite))).toBe(true);
   expect(uv.every(v=>v.every(x=>x>=0&&x<=1))).toBe(true);
   expect(indices.length%3).toBe(0);
   expect(indices.every(i=>i<points.length)).toBe(true);
   const normals=n.map(v=>new Vector3().fromArray(v)),pos=points.map(v=>new Vector3().fromArray(v));
   for(const [i,N] of normals.entries()){
     const T=new Vector3().fromArray(t[i]);
     if(Math.abs(N.length()-1)>1e-5||Math.abs(T.length()-1)>1e-5||Math.abs(T.dot(N))>1e-5||Math.abs(t[i][3])!==1)
       throw Error('切线框架异常，顶点 '+i);
   }
   for(let i=0;i<indices.length;i+=3){
     const [a,b,c]=indices.slice(i,i+3);
     const face=pos[b].clone().sub(pos[a]).cross(pos[c].clone().sub(pos[a]));
     if(face.lengthSq()<1e-20||face.dot(normals[a].clone().add(normals[b]).add(normals[c]))<=0)
       throw Error('三角面退化或翻转 '+i/3);
     const det=(uv[b][0]-uv[a][0])*(uv[c][1]-uv[a][1])-(uv[c][0]-uv[a][0])*(uv[b][1]-uv[a][1]);
     if(![a,b,c].every(k=>t[k][3]===Math.sign(det)))throw Error('UV 退化或切线手性不符 '+i/3);
   }
 }
}

// Decode non-interlaced RGB normal maps, including PNG's Sub filter on foliage.
function hasRelief(png:Buffer,width:number,height:number){
 expect([png[24],png[25],png[28]]).toEqual([8,2,0]);
 const chunks:Buffer[]=[];
 for(let i=8;i<png.length;i+=12+png.readUInt32BE(i)){
   if(png.toString('ascii',i+4,i+8)==='IDAT')chunks.push(png.subarray(i+8,i+8+png.readUInt32BE(i)));
 }
 const data=inflateSync(Buffer.concat(chunks)),stride=3*width+1;
 expect(data.length).toBe(stride*height);
 for(let row=0;row<data.length;row+=stride){
   const filter=data[row];
   if(filter>4)throw Error('法线 PNG 行过滤类型无效');
   for(let i=row+1;i<row+stride;i++){
     const left=i>row+3?data[i-3]:0,up=row?data[i-stride]:0,corner=row&&i>row+3?data[i-stride-3]:0;
     if(filter===1)data[i]+=left;
     if(filter===2)data[i]+=up;
     if(filter===3)data[i]+=(left+up)>>1;
     if(filter===4){
       const a=Math.abs(up-corner),b=Math.abs(left-corner),c=Math.abs(left+up-2*corner);
       data[i]+=a<=b&&a<=c?left:b<=c?up:corner;
     }
     if((i-row)%3===0&&data[i]>128&&Math.hypot(data[i-2]-128,data[i-1]-128)>2)return true;
   }
 }
 return false;
}

it.each(baked)('%s 的整件面数、顶点、UV0、切线及内嵌贴图与预算一致',key=>{
 const id=key==='lamp'?'B03':key==='desk'?'B04':key.toUpperCase();
 const model=readModel(folder+key+'-lod1.glb'),{doc,bin,bytes,triangles,vertices}=model;
 const record=budget.find(b=>b.key===key)!;
 expect(doc.asset.version).toBe('2.0');
 expect(triangles).toBeGreaterThan(0);
 expect(triangles).toBeLessThan(1000);
 expect(triangles).toBeLessThan(record.source);
 // Only the two original props are tracked. Check local garden captures when installed.
 if(id.startsWith('B'))expect(record.source).toBe(readModel('art-source/'+key+'-high.glb').triangles);
 else if(existsSync('本地交付/庭园源件/'+id+'.glb'))
   expect(record.source).toBe(readModel('本地交付/庭园源件/'+id+'.glb').triangles);
 checkBakedGeometry(model);
 const images=new Set<number>(),maps=[];
 for(const m of doc.materials){
   const p=m.pbrMetallicRoughness;
   expect(m.normalTexture?.scale??1).toBeGreaterThan(0);
   for(const [name,slot] of Object.entries({base:p.baseColorTexture,normal:m.normalTexture,
     orm:p.metallicRoughnessTexture,emissive:m.emissiveTexture})){
     if(!slot&&!['base','normal'].includes(name))continue;
     expect(slot?.texCoord??0).toBe(0);
     const image=doc.textures[slot.index].source;
     if(images.has(image))continue;
     images.add(image);
     const img=doc.images[image],view=doc.bufferViews[img.bufferView],offset=view.byteOffset??0;
     expect(img.mimeType).toBe('image/png');
     const png=bin.subarray(offset,offset+view.byteLength);
     expect(png.subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a');
     const width=png.readUInt32BE(16),height=png.readUInt32BE(20);
     if(name==='normal')expect(hasRelief(png,width,height)).toBe(true);
     maps.push({name,width,height});
   }
 }
 expect(images.size).toBe(doc.images.length);
 expect(maps.map(m=>m.name)).toEqual(expect.arrayContaining(['base','normal']));
 const version=createHash('sha256').update(bytes).digest('hex').slice(0,12);
 expect(record).toMatchObject({id,key,triangles,vertices,materials:doc.materials.length,bytes:bytes.length,version,maps});
});

it('离岛预算包括实景中的六块玄武岩',async()=>{
 const kit=new CoastAssets();
 await kit.load(['c04','c05','c06','c07','desk','lamp'],async()=>new Mesh(new BoxGeometry(),new MeshStandardMaterial()));
 const sea=new Scenery(kit,new QuadGrid(1,coast.grid),true);
 try{
   let islands=0,stones=0;
   sea.root.traverse(o=>{
     if(!(o instanceof InstancedMesh))return;
     if(o.geometry===kit.parts('c07')[0].geometry)islands+=o.count;
     if(o.geometry===kit.stone)stones+=o.count;
   });
   const base=readModel(folder+'c07-lod1.glb').triangles,rock=kit.stone.index!.count/3;
   expect(islands).toBeGreaterThan(0);
   expect(stones).toBe(6*islands);
   expect(rock).toBe(76);
   expect(base).toBeLessThan(540);
   expect(base+stones/islands*rock).toBeLessThan(1000);
 }finally{sea.dispose();kit.dispose();}
});

it('loads B01 once, shares the GLB across guests and keeps B12 independent above the leaves',async()=>{
 const file=readFileSync(folder+'moss-lod1.glb');
 const glb=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)));
 const kit=new CoastAssets(),source=new Group(),material=new MeshStandardMaterial();
 // Reconstruct each authored bounding box without needing a browser texture decoder.
 for(const mesh of glb.meshes){
   const p=glb.accessors[mesh.primitives[0].attributes.POSITION];
   const low=new Vector3().fromArray(p.min),high=new Vector3().fromArray(p.max);
   const size=high.clone().sub(low),center=low.add(high).multiplyScalar(.5);
   const part=new Mesh(new BoxGeometry(size.x,size.y,size.z),material);
   part.position.copy(center);
   source.add(part);
 }
 const read=vi.fn(async()=>source),release=vi.spyOn(material,'dispose');
 try{
   await kit.load(['moss'],read);
   await kit.load(['moss'],read);
   const a=createMoss(kit,1,'guest-1'),b=createMoss(kit,1,'guest-2');
   expect(read).toHaveBeenCalledTimes(1);
   expect(a.scale.toArray()).toEqual([1.41,1.41,1.41]);
   expect(a.children).toHaveLength(source.children.length+1);
   for(const [i,part] of a.children.entries()){
     expect(part).not.toBe(b.children[i]);
     expect((part as Mesh).geometry).toBe((b.children[i] as Mesh).geometry);
   }
   const halo=a.children.find(p=>(p as Mesh).geometry===kit.ring)!;
   expect(halo.getWorldPosition(new Vector3()).y).toBeCloseTo(.81216,5);
   expect(halo.rotation.x).toBeCloseTo(Math.PI/2,5);
   a.remove(halo);
   const bounds=new Box3().setFromObject(a);
   expect(bounds.min.y).toBeCloseTo(0,5);
   expect(bounds.max.y).toBeCloseTo(.7755,4);
   expect(release).not.toHaveBeenCalled();
 }finally{kit.dispose();}
 expect(release).toHaveBeenCalledTimes(1);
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

for(const id of required.filter(x=>x==='ground'||x.startsWith('bank_')))it(id+' has baked relief, correct texture channels and valid triangles',()=>{
 const tile=readTile(id),{material,png,rest,indices}=tile;
 expect(material.pbrMetallicRoughness.baseColorTexture.texCoord).toBe(1);
 const grass=id==='ground';
 for(const map of [material.normalTexture,material.occlusionTexture,material.pbrMetallicRoughness.metallicRoughnessTexture])
   expect(map.texCoord??0).toBe(grass?1:0);
 expect(tile.paint).toHaveLength(rest.length);
 // The kit's baker emits 8-bit RGB with one unfiltered IDAT. Confirm both
 // horizontal and vertical slopes are present in the actual packed PNG.
 const size=png.readUInt32BE(16),pixels=inflateSync(png.subarray(41,41+png.readUInt32BE(33)));
 expect(pixels.length).toBe(size*(3*size+1));
 const orm=inflateSync(tile.orm.subarray(41,41+tile.orm.readUInt32BE(33)));
 const threshold=grass?2:10;
 let bent=0,maxSlope=0;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const k=y*(3*size+1)+1+3*x;
   const u=Math.abs(pixels[k]-128),v=Math.abs(pixels[k+1]-128);
   if(u>threshold&&v>threshold&&pixels[k+2]>128)bent++;
   if(grass&&orm[k]!==255)throw Error('草地烘焙了地格遮蔽');
   maxSlope=Math.max(maxSlope,u*u+v*v);
 }
 expect(bent).toBeGreaterThan(size*size*.01);
 if(grass){
   expect(Math.sqrt(maxSlope)).toBeLessThan(13);
   expect(rest.every(p=>p[1]===0)).toBe(true);
   expect(tile.normal.every(n=>n[0]===0&&n[1]===1&&n[2]===0)).toBe(true);
   expect(tile.color.flat().every(c=>c===1)).toBe(true);
 }
 const points=rest.map(p=>new Vector3().fromArray(p)),faces=new Set<string>(),edges=new Map<string,number>();
 const vertex=points.map(p=>p.toArray().map(n=>Math.round(n*1e6)).join(','));
 for(let i=0;i<points.length;i++){
   const n=new Vector3().fromArray(tile.normal[i]),t=new Vector3().fromArray(tile.tangent[i]);
   if(!(Math.abs(n.length()-1)<1e-5&&Math.abs(t.length()-1)<1e-5&&Math.abs(n.dot(t))<1e-5))
     throw Error('切线空间无效 '+i);
 }
 for(let i=0;i<indices.length;i+=3){
   const tri=indices.slice(i,i+3),[a,b,c]=tri.map(j=>points[j]);
   if(b.clone().sub(a).cross(c.clone().sub(a)).length()<1e-9)throw Error('退化三角面 '+i);
   faces.add(tri.map(j=>vertex[j]).sort().join('/'));
   if(id==='bank_ladder'||id==='bank_steps'){
     if(tri.every(j=>Math.abs(points[j].y+.5)<.0001))throw Error('踏板与池底共面');
     for(let k=0;k<3;k++){
       const s=tri[k],e=tri[(k+1)%3];
       if(Math.max(points[s].y,points[e].y)<=.02)continue;
       const edge=[vertex[s],vertex[e]].sort().join('/');
       edges.set(edge,(edges.get(edge)??0)+1);
     }
   }
 }
 expect(faces.size).toBe(indices.length/3);
 if(id==='bank_ladder'){
   expect(edges.size).toBeGreaterThan(0);
   expect([...edges.values()].every(n=>n===2)).toBe(true);
 }
});

it('reads actual Blender weight groups and matches all 13 samples of every shared seam',()=>{
 const {weights,rest}=readTile();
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
 const tile=readTile(),{weights,rest,uv,indices}=tile,source=groundSource(tile);
 const kit=new DualGroundTemplate(source);
 const grid=new QuadGrid(1,coast.grid),dual=new DualGrid(grid);
 const wet=grid.survey[0],cells=grid.cells.filter(q=>!same(q.id,wet));
 const paint=new Map(cells.map(c=>[key(c.id),{height:-.04,color:0x829f57,tint:1}]));
 const patches=dual.resolve(t=>same(t,wet)?'pool':'land');
 const mesh=kit.build(patches,paint);
 const pos=mesh.getAttribute('position'),index=mesh.index!;
 expect(pos.count).toBe(cells.length*weights.length);
 expect(index.count).toBe(cells.length*indices.length);
 const pigment=mesh.getAttribute('uv1'),basis=mesh.getAttribute('tangent');
 for(let i=0;i<pos.count;i++){
   if(Math.abs(pigment.getX(i)*1.35-pos.getX(i))>1e-5||
      Math.abs(pigment.getY(i)*1.35-pos.getZ(i))>1e-5)throw Error('地表底色被权重拉伸');
   if(!(Math.hypot(basis.getX(i),basis.getY(i),basis.getZ(i))>.9999))throw Error('变形后切线无效');
 }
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
 // Compare the in-place fast path to a fresh bake. A second shovelful
 // changes height while leaving every dual state unchanged.
 const edit=face.id;
 const dug=dual.update(patches,[edit],t=>same(t,edit)?'dug':'land');
 for(const height of [-.25,-.5,-.04]){
   const next=new Map(paint),layout=height===-.04?patches:dug;
   if(height!==-.04)next.set(key(edit),{height,color:0x956041,tint:1.04});
   const basis=mesh.getAttribute('tangent');
   const reused=kit.build(layout,next,mesh),fresh=kit.build(layout,next);
   expect(reused).toBe(mesh);
   expect(reused.getAttribute('tangent')).toBe(basis);
   for(const name of ['position','color','uv1','normal','tangent']){
     const a=reused.getAttribute(name).array,b=fresh.getAttribute(name).array;
     let error=0;
     for(let i=0;i<a.length;i++)error=Math.max(error,Math.abs(a[i]-b[i]));
     expect(error,name).toBeLessThan(1e-6);
   }
   fresh.dispose();
 }
 const enlarged=dual.update(patches,[edit],()=> 'pool'),remaining=new Map(paint);
 remaining.delete(key(edit));
 const cut=kit.build(enlarged,remaining,mesh);
 expect(cut).not.toBe(mesh);
 expect(cut.index!.count).toBe(mesh.index!.count-indices.length);
 cut.dispose();
 // Invalid replacement art must fail early instead of producing overlapping sectors.
 const far=weights.findIndex(w=>w[2]===1),near=weights.findIndex(w=>w[0]===1);
 source.setIndex([near,far,1,...indices]);
 expect(()=>new DualGroundTemplate(source)).toThrow('跨越对偶分割线');
 source.dispose();mesh.dispose();
});

it('projects stone colour in metres after fitting each course, including short returns',()=>{
 const grid=new QuadGrid(1,coast.grid);
 const shapes=[[{i:54,j:0}],grid.cells.map(q=>q.id).filter(t=>!same(t,grid.survey[0]))];
 const buffers=new Map<string,BufferGeometry>();
 for(const part of ['straight','concave','convex'])buffers.set(part,bankSource('bank_'+part));
 const used=new Set<string>();
 for(const cells of shapes){
   const result=grid.trace(cells);
   if(!result.ok)throw Error(result.error);
   const shape=result.value;
   for(const door of [undefined,...entrances(grid,shape)]){
     const surface=new Surface(),parts=fitBanks(shape,door);
     const spans=[];
     for(const p of parts){
       const src=buffers.get(p.part);
       if(!src)continue;
       used.add(p.part);
       spans.push({base:surface.pos.length/3,attrs:src.getAttribute('_sweep')});
       surface.bank(src,p);
     }
     const mesh=surface.geom(),pos=mesh.getAttribute('position'),paint=mesh.getAttribute('uv1');
     for(const {base,attrs} of spans){
       let previous:number|undefined;
       for(let i=0;i<attrs.count;i++){
         const j=base+i,band=attrs.getZ(i);
         if(band===4||band===0){
           if(Math.hypot(1.3*paint.getX(j)-pos.getX(j),1.3*paint.getY(j)-pos.getZ(j))>1e-5)
             throw Error('压顶石贴图未按米投影');
         }else if(band===1&&attrs.getY(i)===0&&pos.getY(j)===-.5){
           if(previous!==undefined){
             const distance=Math.hypot(pos.getX(j)-pos.getX(previous),pos.getZ(j)-pos.getZ(previous));
             if(Math.abs(distance-1.3*(paint.getX(j)-paint.getX(previous)))>3e-5)throw Error('池壁弯道色纹变形');
           }
           previous=j;
         }
       }
       expect(previous).toBeDefined();
     }
     mesh.dispose();
   }
 }
 expect(used.size).toBe(3);
 for(const g of buffers.values())g.dispose();
});

it('leaves the entire one-metre gate clear when adjacent roads meet at an angle',()=>{
 const grid=new QuadGrid(0,coast.grid);
 let count=0;
 for(const q of grid.cells){
   const result=grid.trace([q.id]);
   if(!result.ok)throw Error(result.error);
   for(const door of entrances(grid,result.value)){
     const road=new Surface(),host=grid.cell(door.dry),n=normal(tangent(door));
     pavedPath(road,host,{station:grid.station,pools:[{door,shape:result.value}]},15,door.variant);
     const at=(i:number)=>({x:road.pos[i*3],z:road.pos[i*3+2]});
     if(!road.indices.length)throw Error('入口前缺少石板');
     for(let i=0;i<road.pos.length/3;i++)
       if(dot(sub(at(i),door.slot),n)>-.34)throw Error('路口石板侵入梯槽');
     for(let i=0;i<road.indices.length;i+=3){
       const a=at(road.indices[i]),b=at(road.indices[i+1]),c=at(road.indices[i+2]);
       if(cross(sub(c,a),sub(b,a))<=0)throw Error('路口石板翻面');
     }
     count++;
   }
 }
 expect(count).toBeGreaterThan(500);
});

it('trims each shared edge identically while keeping the hover contour convex',()=>{
 const grid=new QuadGrid(1,coast.grid);
 const corners=(p:typeof grid.cells[number]['points'])=>
   p.map((a,i)=>roundedCorner(p[(i+3)%4],a,p[(i+1)%4],.14));
 for(const q of grid.cells){
   const arcs=corners(q.points),outline=arcs.flat();
   for(let n=0;n<outline.length;n++){
     const a=outline[n],b=outline[(n+1)%outline.length],c=outline[(n+2)%outline.length];
     if(cross(sub(b,a),sub(c,b))<=0)throw Error('圆角选区翻面');
   }
   q.sides.forEach((s,i)=>{
     if(!s)return;
     const peer=grid.cell(s),j=peer.sides.indexOf(q.id);
     if(gap(arcs[i].at(-1)!,corners(peer.points)[(j+1)%4][0])>1e-8)throw Error('共边圆角错位');
   });
 }
});
