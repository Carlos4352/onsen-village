import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Mesh,Object3D,PerspectiveCamera,Raycaster,Vector2} from 'three/webgpu';
import {tools} from '../../domain/coast';
import {handFraming,sanitizeLens} from '../../ports/coastLens';
import {CoastAssets} from './coastAssets';
import {CoastAttendant} from './coastAttendant';
import {frameField} from './coastCamera';

// Load the real GLB transforms, bow and bucket geometry without a DOM image decoder.
async function pailGeometry(){
  const blob=readFileSync('public/assets/coast/pail-lod1.glb');
  const end=20+blob.readUInt32LE(12);
  const doc=JSON.parse(blob.toString('utf8',20,end));
  for(const mesh of doc.meshes)for(const prim of mesh.primitives)delete prim.material;
  delete doc.materials;delete doc.images;delete doc.textures;
  blob.fill(32,20,end);
  blob.write(JSON.stringify(doc),20,end-20,'utf8');
  return (await new GLTFLoader().parseAsync(Uint8Array.from(blob).buffer,'')).scene;
}

it('leaves the reticle clear across all eight tools and returns to opaque first-person hands',async()=>{
  const kit=new CoastAssets();
  await kit.load(['pail'],pailGeometry);
  const actor=new CoastAttendant(kit),position={x:0,z:0};
  const camera=new PerspectiveCamera(64,16/9,.045,150),ray=new Raycaster();
  camera.add(actor.firstHand);
  const samples=[[0,0],[.009,.015],[-.009,.015],[.009,-.015],[-.009,-.015]].map(a=>new Vector2(...a));
  const opacity=(mesh:Mesh)=>Array.isArray(mesh.material)?
    Math.max(...mesh.material.map(m=>m.opacity)):mesh.material.opacity;
  const opaque=(group:Object3D)=>{
    const parts:Mesh[]=[];
    group.updateMatrixWorld(true);
    group.traverseVisible(node=>{
      if(node instanceof Mesh&&opacity(node)>.15)parts.push(node);
    });
    return parts;
  };
  const blocked=(parts:Mesh[])=>samples.some(p=>{
    ray.setFromCamera(p,camera);
    ray.near=camera.near;ray.far=camera.far;
    return ray.intersectObjects(parts,false).length>0;
  });
  try{
    const hits:string[]=[];
    const water={bucket:500,bucketCapacity:500};
    for(const tool of tools){
      for(const shoulder of [.9,1.45,2,2.6])for(const eye of [1.1,1.48,1.9]){
        const lens=sanitizeLens({shoulder,eye});
        for(const angle of [0,.15,.23,.32,.41,.48,.55,.63,.7,.8,.9,1,1.05,1.1,1.15,1.25,1.3,1.4,1.47]){
          const pitch=-angle;
          frameField(camera,{position,pitch,lens,shoulder:true,yaw:0});
          actor.update(water,tool,{position,yaw:Math.PI,first:false,time:0,sinceAction:1,
            shoulderPitch:pitch,shoulderCamera:camera});
          const parts=opaque(actor.avatar);
          if(blocked(parts))hits.push([tool,shoulder,eye,pitch].join('/'));
          if(angle===.63&&eye===1.48&&shoulder===1.45){
            // A hidden actor or missing tool would also produce no intersections.
            expect(parts.length).toBeGreaterThan(6);
            expect(actor.avatar.visible).toBe(true);
          }
        }
      }
      for(const fov of [45,64,95]){
        frameField(camera,{position,pitch:-.64,yaw:0,lens:sanitizeLens({fov})});
        const scale=handFraming(fov);
        actor.firstHand.scale.set(scale,scale,1);
        actor.update(water,tool,{position,yaw:Math.PI,first:true,time:0,sinceAction:1});
        camera.updateMatrixWorld();
        const hand=opaque(actor.firstHand);
        expect(hand.length).toBeGreaterThan(2);
        expect(hand.every(m=>opacity(m)===1)).toBe(true);
        expect(blocked(hand)).toBe(false);
      }
    }
    expect(hits).toEqual([]);
  }finally{actor.dispose();kit.dispose();}
});
