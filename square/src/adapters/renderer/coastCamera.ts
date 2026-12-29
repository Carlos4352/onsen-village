import type {OrthographicCamera,PerspectiveCamera} from 'three/webgpu';
import {defaultLens,type CoastLens} from '../../ports/coastLens';
import type {Vec2} from '../../domain/types';

export function frameMap(camera:OrthographicCamera,aspect:number,width:number,depth:number,zoom:number,pan:Vec2) {
  const half=Math.max(depth*.555, (width+1.1)/(aspect*1.74))/zoom;
  camera.top=half;camera.bottom=-half;camera.right=half*aspect;camera.left=-half*aspect;
  const x=width*.5+pan.x,z=depth*.512+pan.z;
  camera.position.set(x,23.4,z+18.77);
  camera.lookAt(x,0,z);
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
}

export interface FieldPose {
  position:Vec2;
  yaw:number;
  pitch:number;
  shoulder?:boolean;
  lens?:CoastLens;
}

/** The interaction plane is shared by the two perspectives, including tile boundaries. */
export function aimAtGround({position,yaw,pitch,lens=defaultLens}:FieldPose):Vec2|undefined {
  if(pitch>=0)return;
  const run=lens.eye/Math.tan(-pitch);
  return {x:position.x+Math.sin(yaw)*run,z:position.z-Math.cos(yaw)*run};
}

/** Spray behind the player can fill the whole shoulder camera when a spring
 * first erupts. Fade only the jet and vapour between the lens and the player. */
export function sprayVisibility(player:Vec2,camera:Vec2,outlet:Vec2){
  const dx=camera.x-player.x,dz=camera.z-player.z;
  const length=Math.hypot(dx,dz);
  if(length<.001)return 1;
  const x=outlet.x-player.x,z=outlet.z-player.z;
  const along=(x*dx+z*dz)/length;
  const across=Math.abs(x*dz-z*dx)/length;
  const clamp=(t:number)=>Math.min(1,Math.max(0,t));
  return 1-clamp(along/.4)*clamp((length+.5-along)/.5)*clamp((1.05-across)/.45);
}

/** Shorten the boom when it would sweep into a tree, shade or lamp. */
function shoulderReach(p:Vec2,dx:number,dz:number,obstacles:readonly Vec2[]){
  const length=Math.hypot(dx,dz);
  // Large boom settings must still let the lens move in front of a banner
  // one tile behind the player. Keep a little extra space for the near plane.
  const minimum=Math.min(.9,length*.62),radius=.70;
  let reach=length;
  for(const o of obstacles){
    const x=o.x-p.x,z=o.z-p.z;
    const along=(x*dx+z*dz)/length;
    if(along<=0||along>length+radius)continue;
    const lateral=(x*dz-z*dx)/length;
    const gap=Math.abs(lateral);
    if(gap>=radius)continue;
    // Blend at the silhouette instead of snapping as a branch brushes the view.
    const near=Math.max(minimum,along-Math.sqrt(radius*radius-gap*gap));
    const weight=Math.min(1,(radius-gap)/.2)*Math.min(1,along/.3);
    reach=Math.min(reach,length+(near-length)*weight);
  }
  // Leave room for the hat and keep the camera behind the character.
  return reach/length;
}

export interface FieldSurface {
  floor:number;
  target?:Vec2 & {y:number};
  elevationAt:(point:Vec2)=>number;
}

export function frameField(camera:PerspectiveCamera,pose:FieldPose,obstacles:readonly Vec2[]=[],surface?:FieldSurface){
  const {position,yaw,pitch,shoulder,lens=defaultLens}=pose;
  const s=Math.sin(yaw),c=Math.cos(yaw);
  if(shoulder){
    // Tighten the angle toward the right arm as the player looks at nearby ground.
    const closer=Math.max(0,Math.min(1,(-pitch-.25)*2));
    const back=lens.shoulder*(1-closer*.29),side=.78+closer*.22;
    const dx=c*side-s*back,dz=s*side+c*back;
    const reach=shoulderReach(position,dx,dz,obstacles);
    let height=(surface?.floor??0)+lens.eye+.36+(1-reach)*.46;
    // On a stepped island the shoulder may cross the crest of a cliff.
    // Keep the near plane clear while looking at the same point as the eye.
    if(surface)for(let k=1;k<=6;k++){
      const f=reach*k/6;
      height=Math.max(height,surface.elevationAt({x:position.x+dx*f,z:position.z+dz*f})+.5);
    }
    camera.position.set(position.x+dx*reach,height,position.z+dz*reach);
    const target=surface?surface.target:aimAtGround(pose);
    if(target)camera.lookAt(target.x,surface?.target?.y??0,target.z);
    else camera.rotation.set(pitch,-yaw,0,'YXZ');
  } else {
    camera.position.set(position.x,(surface?.floor??0)+lens.eye,position.z);
    camera.rotation.set(pitch,-yaw,0,'YXZ');
  }
  // At the chosen sight distance fog already obscures over 98% of a surface.
  // Leave extra room before clipping, so objects will not pop at the fog edge.
  const near=shoulder?.36:.045,far=lens.distance*1.5;
  if(camera.near!==near||camera.fov!==lens.fov||camera.far!==far){
    camera.near=near;camera.far=far;camera.fov=lens.fov;
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld();
}
