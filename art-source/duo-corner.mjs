// Rebuild the one rigged corner shared by every valence. The runtime
// fits the controls in duoCorner.ts. This file exports only the rest pose.
import {readFileSync,writeFileSync} from 'node:fs';
import {deflateSync} from 'node:zlib';
import assert from 'node:assert/strict';

const profile=[[-0.08,0.8],[0.009,0.795],[0.065,0.749],[0.055,0.691],[0,0.65]];
const rockFaces=[[0,1,6],[1,7,6],[1,2,12],[1,12,7],[12,8,7],[2,3,12],[3,13,12],[12,13,8],[13,9,8],[3,4,13],[4,10,13],[13,10,9],[4,5,10],[5,11,10]];
const shared=(function sharedCorner(profile,rockFaces){
 const {sin,cos,hypot}=Math;
 const add=([x,z],[u,v])=>[x+u,z+v], mul=([x,z],k)=>[x*k,z*k];
 const norm=v=>mul(v,1/hypot(...v)),rot=([x,z],a)=>[x*cos(a)-z*sin(a),x*sin(a)+z*cos(a)],basis=([x,z],v=0)=>[x,v,z];
 // One authored corner, one tessellation. The flat cap and the grass strip meet at the same six vertices.
 const stations=6,ang=Math.PI/2,rad=.32,half=.75;
 const bind=[[[half,0],[1,0]]];
 for(let j=0;j<4;j++){
   const normal=rot([1,0],ang*j/3);
   bind.push([add([half-rad,half-rad],mul(normal,rad)),normal]);
 }
 bind.push([[0,half],[0,1]],[[0,0],[1,0]]);
 for(let i=2;i<=3;i++)bind.push([add(bind[i][0],mul(bind[i][1],i===2?.032:.015)),bind[i][1]]);
 const slopes=profile.slice(1).map(([d,y],k)=>norm([profile[k][1]-y,d-profile[k][0]]));
 const N=profile.map((p,j)=>j===0?[0,1]:j===4?[1,0]:norm(add(slopes[j-1],slopes[j])));
 const vertex=[],triangles=[],u=[0,.31,.437,.563,.69,1],v=[.125,.177,.229,.275,.3125];
 const put=(id,d,y,ny,uv,color)=>{
   vertex.push({id,d,y,ny,uv,color});
 };
 const green=[[147,188,78],[143,185,72],[126,173,62],[103,145,53],[80,110,46]];
 for(let j=0;j<5;j++)for(let i=0;i<stations;i++){
   put(i,profile[j][0],profile[j][1],N[j],[u[i],v[j]],green[j]);
   const k=j*stations+i;
   if(i<5&&j<4)triangles.push([k,k+1,k+6],[k+1,k+7,k+6]);
 }
 const rock=vertex.length;
 for(let i=0;i<6;i++)put(i,0,.65,[1,0],[u[i],.3125],[144,111,84]);
 for(let i=0;i<6;i++)put(i,0,0,[1,0],[u[i],1],[122,98,82]);
 for(let i=0;i<2;i++)put(7+i,0,.325,[1,0],[u[2+i],.65625],[170,143,118]);
 for(const f of rockFaces)triangles.push(f.map(i=>i+rock));
 const center=vertex.length;
 put(6,0,.80,[0,1],[.5,.012],[147,188,78]);
 for(let j=0;j<5;j++)triangles.push([center,j+1,j]);
 const template={name:'Duo_Corner_01',bind,vertex,triangles};
 function deform([p,d],row){
   const {y,ny,uv}=row;
   return {v:basis(add(p,mul(d,row.d)),y),n:basis(mul(d,ny[0]),ny[1]),t:[-d[1],0,d[0],1],uv};
 }
 function sample(controls){return vertex.map(q=>deform(controls[q.id],q))}
 return {template,sample};
})(profile,rockFaces);

// The profile and both vertical seams have neutral tangent-space normals.
const {cos,sin,hypot,round,min,max,abs,fround}=Math;
function png(size){
 const N=size,f=new Float32Array(N*N);
 let state=91;
 const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
 const clamp=x=>Math.min(1,Math.max(0,x)),sm=x=>clamp(x)**2*(3-2*clamp(x));
 const fall=(u,v)=>sm((min(u,1-u)-.026)/.078)*sm((min(v-.125,1-v,abs(v-.3125))-.020)/.055);
 const zones=[[[10,5,.58],[24,16,.25],[67,32,.11],[118,76,.054],[171,130,.039]],[[7,10,.76],[20,27,.27],[46,54,.12],[108,123,.05],[174,180,.024]]];
 for(const [zone,o] of zones.entries())for(const [nx,ny,gain] of o){
   const vals=Float32Array.from({length:nx*ny},()=>random()*2-1);
   const at=(u,v)=>vals[(v%ny)*nx+(u%nx)];
   for(let y=zone?0:N*5/16;y<(zone?N*5/16:N);y++)for(let x=0;x<N;x++){
    const u=(x+.5)/N*nx,v=(y+.5)/N*ny,i=u|0,j=v|0,k=sm(u-i),q=sm(v-j);
    f[y*N+x]+=gain*((at(i,j)*(1-k)+at(i+1,j)*k)*(1-q)+(at(i,j+1)*(1-k)+at(i+1,j+1)*k)*q)
   }
 }
 const w=N*3+1,raw=Buffer.alloc(w*N);
 const at=(x,y)=>f[((y+N)%N)*N+((x+N)%N)];
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
   const u=(x+.5)/N,v=(y+.5)/N,i=w*y+x*3+1,mask=fall(u,v);
   const dx=-mask*(at(x+1,y)-at(x-1,y))*(v<.3125?1.35:1.17),dy=mask*(at(x,y+1)-at(x,y-1))*(v<.3125?1.35:1.17);
   const m=hypot(dx,dy,1);
   const b=mask===0?((x^y)&1):0;
   raw[i]=mask===0?127+b:round(127.5*(1+dx/m));raw[i+1]=mask===0?128-b:round(127.5*(1+dy/m));raw[i+2]=round(127.5*(1+1/m))
 }
 const table=Array.from({length:256},(_,v)=>{for(let i=0;i<8;i++)v=v&1?0xedb88320^(v>>>1):v>>>1;return v>>>0});
 function chunk(tag,data){
  const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length);b.write(tag,4,'ascii');data.copy(b,8);let c=0xffffffff;
  for(const x of b.subarray(4,8+data.length))c=(c>>>8)^table[(c^x)&255];b.writeUInt32BE((c^0xffffffff)>>>0,data.length+8);return b
 }
 const h=Buffer.alloc(13);h.writeUInt32BE(N,0);h.writeUInt32BE(N,4);h[8]=8;h[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',h),chunk('IDAT',deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}
const normalImg=png(512);

function exportGLB(normalImg) {
 const {template,sample}=shared, {vertex,triangles,bind}=template;
 const out={
   asset:{version:'2.0',generator:'Onsen Village | shared corner study',extras:{seed:1,revision:'35e39ad',unit:'metre',profile,renderOnly:true}},
   scene:0,scenes:[{name:'Duo Grid',nodes:[]}],nodes:[],meshes:[],skins:[],buffers:[],bufferViews:[],accessors:[],
   materials:[{name:'Grass and Rock',pbrMetallicRoughness:{roughnessFactor:.94,metallicFactor:0},normalTexture:{index:0,scale:.32}}],
   images:[],textures:[{sampler:0,source:0}],samplers:[{magFilter:9729,minFilter:9987,wrapS:10497,wrapT:10497}]
 };
 const bytes=[];let total=0;
 function view(block,target) {
   const padded=(block.byteLength+3)&~3,off=total;
   bytes.push(Buffer.from(block.buffer,block.byteOffset,block.byteLength));total+=padded;
   if(padded>block.byteLength)bytes.push(Buffer.alloc(padded-block.byteLength));
   return out.bufferViews.push({buffer:0,byteOffset:off,byteLength:block.byteLength,...(target?{target}:{})})-1;
 }
 out.images.push({name:'Duo Corner Normal OpenGL',mimeType:'image/png',bufferView:view(normalImg)});
 function attr(type,data,componentType=5126,limits=false) {
   const ArrayType=componentType===5126?Float32Array:Uint16Array;
   const buffer=ArrayType.from(data.flat());
   assert(buffer.every(Number.isFinite));
   const target=type==='MAT4'?null:type==='SCALAR'?34963:34962;
   const info={bufferView:view(buffer,target),componentType,type,count:data.length};
   if(limits){info.min=[0,1,2].map(i=>min(...data.map(p=>fround(p[i])))); info.max=[0,1,2].map(i=>max(...data.map(p=>fround(p[i]))))}
   return out.accessors.push(info)-1;
 }
 const geometry=sample(bind);
 const attributes={
   POSITION:attr('VEC3',geometry.map(p=>p.v),5126,true),
   NORMAL:attr('VEC3',geometry.map(p=>p.n)),
   TANGENT:attr('VEC4',geometry.map(p=>p.t)),
   TEXCOORD_0:attr('VEC2',geometry.map(p=>p.uv)),
   COLOR_0:attr('VEC3',vertex.map(p=>p.color.map(x=>(x/255)**2.2))),
   JOINTS_0:attr('VEC4',vertex.map(q=>[q.id,0,0,0]),5123),
   WEIGHTS_0:attr('VEC4',vertex.map(()=>[1,0,0,0]))
 };
 out.meshes.push({name:template.name,primitives:[{attributes,indices:attr('SCALAR',triangles.flat(),5123),mode:4,material:0}],
   extras:{rig:'6 x vertical sections, 1 x centre, 2 x rock offsets',profile,faces:{top:5,grass:40,stone:14},units:'m'}});
 const invBind=attr('MAT4',bind.map(([[x,z],[a,b]])=>[
   a,0,-b,0, 0,1,0,0, b,0,a,0, -a*x-b*z,0,b*x-a*z,1
 ]));
 const labels=['Start','TangentIn','ArcA','ArcB','TangentOut','End','Centre','RockA','RockB'];
 const put=n=>out.nodes.push(n)-1;
 const root=n=>{const id=put(n);out.scenes[0].nodes.push(id);return id};
 const names=bind.map(([[x,z],[u,v]],i)=>{
   const radians=-Math.atan2(v,u);
   return put({name:labels[i],translation:[x,0,z],rotation:[0,sin(radians/2),0,cos(radians/2)],extras:{axis:'Y',bindPort:i}});
 });
 const arm=root({name:'CornerRig',children:names});
 out.skins.push({name:'Duo_Bind',joints:names,inverseBindMatrices:invBind,skeleton:arm});
 root({name:'Corner',mesh:0,skin:0,extras:{master:true,restAngleDegrees:90,exposedSurface:true,metric:true,portOrder:labels}});
 out.buffers.push({byteLength:total});
 let json=Buffer.from(JSON.stringify(out));if(json.length%4)json=Buffer.concat([json,Buffer.alloc(4-json.length%4,32)]);
 const head=Buffer.alloc(20),bin=Buffer.alloc(8);
 [0x46546c67,2,28+json.length+total,json.length,0x4e4f534a].forEach((v,i)=>head.writeUInt32LE(v,4*i));
 bin.writeUInt32LE(total);bin.writeUInt32LE(0x004e4942,4);
 const glb=Buffer.concat([head,json,bin,...bytes]);assert.equal(glb.length,head.readUInt32LE(8));
 console.log({bytes:glb.length,mesh:out.meshes.length,primitives:out.meshes[0].primitives.length,perMesh:triangles.length,vertices:vertex.length,instances:out.skins.length});
 return glb;
}

const file=new URL('../public/assets/coast/duo_corner-lod1.glb',import.meta.url);
const bytes=exportGLB(normalImg);
if(process.argv.includes('--write'))writeFileSync(file,bytes);
else assert(readFileSync(file).equals(bytes),'共用角件与制作源不一致，请核对后用 --write 重导');
