import {OrthographicCamera} from 'three/webgpu';
import type {Vec2} from '../../domain/types';

export function frameMap(camera:OrthographicCamera,aspect:number,width:number,depth:number,zoom:number,pan:Vec2) {
  const half=Math.max((depth+4.9)*.39+1.25,(width+1.1)/(aspect*2))/zoom;
  camera.top=half;camera.bottom=-half;camera.right=half*aspect;camera.left=-half*aspect;
  const x=width*.5+pan.x,z=depth*.512+pan.z;
  camera.position.set(x,23.4,z+18.77);
  camera.lookAt(x,0,z);
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
}
