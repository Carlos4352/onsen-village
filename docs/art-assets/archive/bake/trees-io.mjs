/** Round trip the six static, vertex-coloured garden masters. Coordinates remain glTF Y-up. */
import {strict as assert} from 'node:assert';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {crc32,deflateSync} from 'node:zlib';
import {Vector3 as V} from 'three';

const root=fileURLToPath(new URL('../../../../',import.meta.url));
export const source=join(root,'本地交付','庭园源件');
export const output=join(root,'本地交付','低模烘焙');
export const evidence=join(output,'trees');
export const ids=['C04','C05','C06','C07','G01','G02'];
mkdirSync(evidence,{recursive:true});

export function read(path){
  const blob=readFileSync(path);
  assert.equal(blob.toString('ascii',0,4),'glTF');
  assert.equal(blob.readUInt32LE(4),2);
  assert.equal(blob.readUInt32LE(8),blob.length);
  const end=20+blob.readUInt32LE(12);
  const glb=JSON.parse(blob.toString('utf8',20,end));
  const block=i=>{
    const v=glb.bufferViews[i],start=end+8+(v.byteOffset??0);
    return blob.subarray(start,start+v.byteLength);
  };
  const attribute=id=>{
    const a=glb.accessors[id],bytes=block(a.bufferView);
    const ArrayType=({5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[a.componentType];
    const length=a.count*({SCALAR:1,VEC2:2,VEC3:3,VEC4:4})[a.type];
    const stride=glb.bufferViews[a.bufferView].byteStride;
    assert(!stride||stride===length/a.count*ArrayType.BYTES_PER_ELEMENT);
    return new ArrayType(bytes.buffer,bytes.byteOffset+(a.byteOffset||0),length);
  };
  const p=glb.meshes[0].primitives[0];
  return {glb,block,attribute,attributes:p.attributes,index:attribute(p.indices)};
}

export function master(id){
  const {glb,attribute,attributes,index}=read(join(source,id+'.glb'));
  assert(glb.nodes.every(n=>!n.translation&&!n.matrix&&!n.rotation&&!n.scale));
  assert.equal(glb.meshes.length,1);
  assert.equal(glb.meshes[0].primitives.length,1);
  assert.equal(glb.nodes[0].extras.id,id);
  const [p,n,c]=['POSITION','NORMAL','COLOR_0'].map(name=>attribute(attributes[name]));
  const points=Array.from({length:p.length/3},(_,k)=>({
    p:new V().fromArray(p,3*k),n:new V().fromArray(n,3*k),c:new V().fromArray(c,3*k)
  }));
  // Each branch, profile and spray in the authored source is a connected component.
  const owner=points.map((_,i)=>i);
  const find=i=>owner[i]===i?i:owner[i]=find(owner[i]);
  for(let i=0;i<index.length;i+=3){
    const a=find(index[i]);
    owner[find(index[i+1])]=a;
    owner[find(index[i+2])]=a;
  }
  const components=new Map();
  points.forEach((v,i)=>{
    const k=find(i);
    if(!components.has(k))components.set(k,{points:[],faces:[]});
    components.get(k).points.push(v);
  });
  for(let i=0;i<index.length;i+=3){
    components.get(find(index[i])).faces.push([points[index[i]],points[index[i+1]],points[index[i+2]]]);
  }
  return {id,glb,parts:[...components.values()],triangles:index.length/3,
    min:new V().fromArray(glb.accessors[attributes.POSITION].min),
    max:new V().fromArray(glb.accessors[attributes.POSITION].max)};
}

function uint(n,be=false){
  const b=Buffer.alloc(4);
  if(be)b.writeUInt32BE(n);else b.writeUInt32LE(n);
  return b;
}

export function png(pixels,res,channels){
  const chunk=(name,b)=>{
    const data=Buffer.concat([Buffer.from(name),b]);
    return Buffer.concat([uint(b.length,true),data,uint(crc32(data),true)]);
  };
  const header=Buffer.concat([uint(res,true),uint(res,true),Buffer.from([8,channels===4?6:2,0,0,0])]);
  const pitch=res*channels;
  const scan=Buffer.alloc((pitch+1)*res);
  // PNG Sub filter compresses the transferred colour ramps without quantising normals.
  for(let y=0;y<res;y++){
    const start=y*(pitch+1);
    scan[start]=1;
    for(let x=0;x<pitch;x++){
      const i=y*pitch+x;
      scan[start+1+x]=pixels[i]-(x>=channels?pixels[i-channels]:0);
    }
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),
    chunk('IDAT',deflateSync(scan,{level:8})),chunk('IEND',Buffer.alloc(0))]);
}

export function write(master,patches,textures,stats){
  const {glb:original,id}=master;
  const glb={asset:{version:'2.0',generator:'BOR / trees.mjs · CPU cage transfer'},
    scene:original.scene||0,scenes:original.scenes,nodes:original.nodes,buffers:[],bufferViews:[],accessors:[],
    samplers:[{magFilter:9729,minFilter:9987,wrapS:33071,wrapT:33071}],images:[],textures:[]};
  const chunks=[];
  let offset=0;
  function add(bytes,target){
    const id=glb.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length,target})-1;
    const pad=Buffer.alloc((4-bytes.length%4)%4);
    chunks.push(bytes,pad);
    offset+=bytes.length+pad.length;
    return id;
  }
  function attr(data,type,bounds=false){
    const n=({SCALAR:1,VEC2:2,VEC3:3,VEC4:4})[type];
    assert(data.every(Number.isFinite)&&data.length%n===0);
    const index=type==='SCALAR';
    const a=index?new Uint16Array(data):new Float32Array(data);
    const acc={bufferView:add(Buffer.from(a.buffer),index?34963:34962),
      componentType:index?5123:5126,count:data.length/n,type};
    if(bounds){
      const col=k=>a.filter((_,i)=>i%n===k);
      acc.min=[0,1,2].map(k=>Math.min(...col(k)));
      acc.max=[0,1,2].map(k=>Math.max(...col(k)));
    }
    return glb.accessors.push(acc)-1;
  }
  const p=[],n=[],uv=[],t=[],index=[];
  for(const patch of patches){
    const start=p.length/3;
    for(const v of patch.verts){
      p.push(...v.p);n.push(...v.n);t.push(...v.t,v.sign);uv.push(v.u,v.v);
    }
    for(const f of patch.faces)index.push(...f.map(i=>start+i));
  }
  const attributes={POSITION:attr(p,'VEC3',true),NORMAL:attr(n,'VEC3'),TANGENT:attr(t,'VEC4'),TEXCOORD_0:attr(uv,'VEC2')};
  glb.meshes=[{name:original.nodes[0].name,primitives:[{attributes,indices:attr(index,'SCALAR'),material:0,mode:4}],
    extras:{source:id,sourceTriangles:master.triangles,bakedTriangles:index.length/3}}];
  for(const [name,bytes] of Object.entries(textures)){
    glb.images.push({mimeType:'image/png',name:id+'_'+name,bufferView:add(bytes)});
    glb.textures.push({source:glb.images.length-1,sampler:0});
    writeFileSync(join(evidence,id+'-'+name+'.png'),bytes);
  }
  const masked=patches.some(p=>p.mask);
  glb.materials=[{name:id+' · '+original.nodes[0].extras.label,
    pbrMetallicRoughness:{...original.materials[0].pbrMetallicRoughness,baseColorTexture:{index:0}},
    normalTexture:{index:1},...(masked?{alphaMode:'MASK',alphaCutoff:.44,doubleSided:true}:{})}];
  glb.buffers=[{byteLength:offset}];
  const json=Buffer.from(JSON.stringify(glb));
  const padded=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
  const bytes=Buffer.concat([Buffer.from('glTF'),uint(2),uint(28+padded.length+offset),uint(padded.length),
    Buffer.from('JSON'),padded,uint(offset),Buffer.from('BIN\0'),...chunks]);
  const result={id,sourceTriangles:master.triangles,triangles:index.length/3,vertices:p.length/3,
    material:masked?'MASK':'OPAQUE',bytes:bytes.length,...stats};
  assert(result.triangles<1000&&result.triangles<master.triangles);
  if(id==='C07')assert(result.triangles<540);
  writeFileSync(join(output,id+'.glb'),bytes);
  writeFileSync(join(evidence,id+'.json'),JSON.stringify(result,null,2)+'\n');
  return result;
}
