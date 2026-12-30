import {readFileSync} from 'node:fs';
import {BufferAttribute,BufferGeometry} from 'three/webgpu';

export function cornerSource(){
  const file=readFileSync('public/assets/coast/duo_corner-lod1.glb');
  const end=20+file.readUInt32LE(12),doc=JSON.parse(file.toString('utf8',20,end));
  const primitive=doc.meshes[0].primitives[0];
  const read=(id:number)=>{
    const accessor=doc.accessors[id],view=doc.bufferViews[accessor.bufferView];
    const offset=file.byteOffset+end+8+(view.byteOffset??0)+(accessor.byteOffset??0);
    const size=({SCALAR:1,VEC2:2,VEC3:3,VEC4:4} as Record<string,number>)[accessor.type];
    const Numeric=accessor.componentType===5123?Uint16Array:Float32Array;
    return new BufferAttribute(new Numeric(file.buffer,offset,accessor.count*size),size);
  };
  const source=new BufferGeometry();
  for(const [k,name] of Object.entries({position:'POSITION',normal:'NORMAL',color:'COLOR_0',tangent:'TANGENT',skinIndex:'JOINTS_0',uv:'TEXCOORD_0'}))
    source.setAttribute(k,read(primitive.attributes[name]));
  source.setIndex(read(primitive.indices));
  return source;
}
