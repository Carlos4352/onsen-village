/** Local proof renderer, bundled only into the ignored QA folder. */
import * as T from 'three/webgpu';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

let renderer,backend;
const W=720,H=588;
const loader=new GLTFLoader();
window.setup=async forceWebGL=>{
  renderer=new T.WebGPURenderer({antialias:true,forceWebGL});
  renderer.setSize(W,H);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  document.body.appendChild(renderer.domElement);
  await renderer.init();
  renderer.render(new T.Scene(),new T.OrthographicCamera());
  const c=renderer.domElement;
  backend=c.getContext('webgl2')?'webgl2':c.getContext('webgpu')?.getConfiguration()?.device?'webgpu':'unknown';
  return backend;
};

// Both sides use the source model's frame. Match the camera angles and lighting
// used in archive/capture.mjs, then rotate around the crown for a second check.
function rig(model,azimuth,elevation){
  const az=azimuth*Math.PI/180,el=elevation*Math.PI/180;
  const direction=new T.Vector3(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el));
  const right=new T.Vector3(Math.cos(az),0,-Math.sin(az));
  const up=new T.Vector3().crossVectors(direction,right);
  const bounds=new T.Box3().setFromObject(model,true),center=bounds.getCenter(new T.Vector3());
  const ext=new T.Box2(),p=new T.Vector3();
  model.traverse(o=>{
    if(!o.isMesh)return;
    const pos=o.geometry.getAttribute('position');
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld).sub(center);
      ext.expandByPoint(new T.Vector2(p.dot(right),p.dot(up)));
    }
  });
  const size=ext.getSize(new T.Vector2()),at=ext.getCenter(new T.Vector2()),aspect=W/H;
  const h=1.25*Math.max(size.x/aspect,size.y);
  center.addScaledVector(right,at.x).addScaledVector(up,at.y);
  const camera=new T.OrthographicCamera(-aspect*h/2,aspect*h/2,h/2,-h/2,.001,h*12);
  camera.position.copy(center).addScaledVector(direction,h*4);
  camera.lookAt(center);
  const scene=new T.Scene(),sun=new T.DirectionalLight(0xffefd6,2.51);
  scene.background=new T.Color(0xf5f2ea);
  sun.castShadow=true;
  sun.target.position.copy(center);sun.position.set(-1.8,3.1,1.35).multiplyScalar(h).add(center);
  const shadow=sun.shadow,span=h*1.08;
  shadow.mapSize.setScalar(1536);
  shadow.radius=2;
  shadow.bias=-.00016;
  shadow.normalBias=h*.00145;
  Object.assign(shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.001,far:h*8});
  shadow.camera.updateProjectionMatrix();
  scene.add(sun,sun.target,new T.HemisphereLight(0xf0fbff,0xc4b5a1,1.72));
  return {scene,camera,shadow};
}

function comparePixels(a,b){
  let overlap=0,total=0,rgb=0,ha=0,hb=0;
  for(let i=0;i<a.length;i+=4){
    const differs=frame=>Math.max(Math.abs(frame[i]-245),Math.abs(frame[i+1]-242),Math.abs(frame[i+2]-234))>15;
    const source=differs(a),low=differs(b);
    if(source)ha++;
    if(low)hb++;
    if(source||low)total++;
    if(source&&low){
      overlap++;
      for(let j=0;j<3;j++)rgb+=Math.abs(a[i+j]-b[i+j]);
    }
  }
  if(!overlap||total>a.length/4*.95)throw Error('渲染为空或底色不一致');
  return {silhouetteIoU:overlap/total,areaRatio:hb/ha,meanRGBError:rgb/(overlap*3)};
}

window.compare=async ({id,label,high,low,srcFaces,lowFaces})=>{
  const models=await Promise.all([high,low].map(async data=>(await loader.parseAsync(
    Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer,'')).scene));
  models.forEach((m,i)=>m.traverse(o=>{
    if(!o.isMesh)return;
    o.castShadow=true;o.receiveShadow=true;
    if(i&&(!o.material.normalMap||!o.material.map||!o.geometry.attributes.tangent))throw Error('缺少贴图或切线');
  }));
  const canvas=document.createElement('canvas'),header=80;
  canvas.width=W*2;canvas.height=header+H*2;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='#f5f2ea';ctx.fillRect(0,0,canvas.width,canvas.height);
  const [yaw,tilt]=({C07:[34,22],G01:[21,16],G02:[29,24]})[id]??[27,20];
  const metrics=[];
  for(const [row,[az,el]] of [[yaw,tilt],[yaw+137,49]].entries()){
    const {scene,camera,shadow}=rig(models[0],az,el);
    const frames=[];
    for(const [i,m] of models.entries()){
      scene.add(m);
      renderer.render(scene,camera);
      ctx.drawImage(renderer.domElement,i*W,header+row*H);
      frames.push(ctx.getImageData(i*W,header+row*H,W,H).data);
      scene.remove(m);
    }
    metrics.push(comparePixels(...frames));
    shadow.dispose();
  }
  ctx.fillStyle='#153c36';ctx.fillRect(0,0,canvas.width,header);
  ctx.fillStyle='#fbfaed';ctx.font='bold 24px "Microsoft YaHei",sans-serif';
  ctx.fillText(id+'  '+label+'     原件   '+srcFaces+' 三角面',32,49);
  ctx.fillText('低模烘焙   '+lowFaces+' 三角面',W+32,49);
  ctx.textAlign='right';ctx.font='18px "Microsoft YaHei",sans-serif';ctx.fillStyle='#c4dbce';
  ctx.fillText(backend==='webgpu'?'WebGPU':'WebGL 2',canvas.width-32,49);
  ctx.fillStyle='#dcd8cd';ctx.fillRect(W,header,1,H*2);ctx.fillRect(0,header+H,2*W,1);
  for(const m of models)m.traverse(o=>{
    if(!o.isMesh)return;
    o.geometry.dispose();o.material.map?.dispose();o.material.normalMap?.dispose();o.material.dispose();
  });
  return {metrics,image:canvas.toDataURL('image/png').split(',')[1]};
};
