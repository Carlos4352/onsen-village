import {readFileSync} from 'node:fs';
import {BufferGeometry,Float32BufferAttribute} from 'three';
import {expect} from 'vitest';

export function readTile(name='ground'){
 const buf=readFileSync('public/assets/coast/'+name+'-lod1.glb');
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
 const material=glb.materials[0];
 const image=(index:number)=>{
   const source=glb.bufferViews[glb.images[glb.textures[index].source].bufferView];
   const start=end+8+source.byteOffset;
   return buf.subarray(start,start+source.byteLength);
 };
 const png=image(material.normalTexture.index),orm=image(material.occlusionTexture.index);
 return {material,png,orm,weights:name==='ground'?read(attributes._CAGE_WEIGHT,4):[],
   rest:read(attributes.POSITION,3),uv:read(attributes.TEXCOORD_0,2),paint:read(attributes.TEXCOORD_1,2),
   normal:read(attributes.NORMAL,3),tangent:read(attributes.TANGENT,4),color:read(attributes.COLOR_0,3),
   sweep:attributes._SWEEP===undefined?[]:read(attributes._SWEEP,3),
   indices:Array.from({length:indices.count},(_,i)=>buf.readUInt32LE(start+i*4))};
}

export function groundSource(tile=readTile()){
 const source=new BufferGeometry();
 for(const [attr,data] of Object.entries({position:tile.rest,_cage_weight:tile.weights,uv:tile.uv,color:tile.color}))
   source.setAttribute(attr,new Float32BufferAttribute(data.flat(),data[0].length));
 source.setIndex(tile.indices);
 return source;
}

export function bankSource(name:string){
 const tile=readTile(name),source=new BufferGeometry();
 for(const [attr,data] of Object.entries({position:tile.rest,uv:tile.uv,_sweep:tile.sweep,color:tile.color}))
   if(data.length)source.setAttribute(attr,new Float32BufferAttribute(data.flat(),data[0].length));
 source.setIndex(tile.indices);
 return source;
}
