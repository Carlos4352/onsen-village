import {expect,it} from 'vitest';
import {Box3,Group,InstancedMesh,Matrix4,OrthographicCamera,PerspectiveCamera,Plane,Raycaster,Vector2,Vector3} from 'three/webgpu';
import {aimAtGround,frameField,frameMap,sprayVisibility,stepEyeLevel} from './coastCamera';
import {gap,mid,QuadGrid} from '../../domain/quadGrid';
import {buildAttendant,springOutlet} from './coastMotion';
import {drawDecoration} from './garden';
import {Batch,clearInstances,CoastAssets} from './coastAssets';
import {aim} from '../../app/coastField';
import {defaultLens,sanitizeLens,handFraming,horizontalFov} from '../../ports/coastLens';
import {coastConfig} from '../../content/load';

function hit(camera:OrthographicCamera|PerspectiveCamera,x=0,y=0){
  const ray=new Raycaster();
  ray.setFromCamera(new Vector2(x,y),camera);
  return ray.ray.intersectPlane(new Plane(new Vector3(0,1,0),0),new Vector3());
}

it('攀登和下阶时眼高平滑收敛，不随帧率改变，也不累积偏移',()=>{
  for(const [a,b] of [[0,.25],[1.5,1.25],[-.5,.25]]){
    let y=a;
    for(let n=0;n<6;n++)y=stepEyeLevel(y,b,1/60);
    expect(y).toBeCloseTo(stepEyeLevel(a,b,.1),8);
    expect(y).toBeGreaterThan(Math.min(a,b));
    expect(y).toBeLessThan(Math.max(a,b));
    expect(stepEyeLevel(y,b,.25)).toBe(b);
  }
});

it('first person and shoulder use the same ground intersection from horizon to feet',()=>{
  const camera=new PerspectiveCamera(69,16/9,.045,150);
  const position={x:2,z:-1};
  for(const yaw of [-3.1,-.85,0,1.57,9.42]){
    for(const pitch of [-1.47,-.92,-.64,-.25,-.03]){
      const expected=aimAtGround({position,yaw,pitch})!;
      for(const shoulder of [false,true]){
        frameField(camera,{position,yaw,pitch,shoulder});
        const actual=hit(camera)!;
        expect(actual.x).toBeCloseTo(expected.x,7);
        expect(actual.z).toBeCloseTo(expected.z,7);
      }
    }
  }
});

it('keeps the player on the left, compresses the camera boom near a tree and restores the lens on return',()=>{
  const camera=new PerspectiveCamera(69,16/9,.045,150);
  const pose={position:{x:0,z:0},yaw:0,pitch:-.63,shoulder:true};
  frameField(camera,pose);
  const before=camera.position.clone(),target=hit(camera)!;
  expect(before.x).toBeGreaterThan(0);
  expect(before.z).toBeGreaterThan(0);
  expect(before.y).toBeLessThan(2);
  expect(new Vector3(0,1,0).project(camera).x).toBeLessThan(-.16);
  frameField(camera,pose,[before]);
  expect(camera.position.z).toBeLessThan(before.z);
  expect(camera.position.y).toBeGreaterThan(before.y);
  expect(hit(camera)!.distanceTo(target)).toBeLessThan(1e-8);
  frameField(camera,{...pose,shoulder:false});
  expect(camera.position.toArray()).toEqual([0,1.48,0]);
  expect(camera.near).toBe(.045);
  expect(hit(camera)!.distanceTo(target)).toBeLessThan(1e-8);
});

it('does not select ground behind the player while looking up',()=>{
  const camera=new PerspectiveCamera(69,16/9,.045,150);
  for(const shoulder of [true,false])for(const pitch of [0,.36,.81]){
    const pose={position:{x:0,z:0},yaw:.9,pitch,shoulder};
    frameField(camera,pose);
    expect(aimAtGround(pose)).toBeUndefined();
    expect(hit(camera)).toBeNull();
  }
});

it('map projection and both field sights pick the same irregular tile and landing edge',()=>{
  const grid=new QuadGrid(1,coastConfig.coast.grid);
  const position=grid.center(grid.station);
  const map=new OrthographicCamera(-1,1,1,-1,.06,150);
  frameMap(map,4/3,grid.width,grid.depth,1,{x:0,z:0});
  const camera=new PerspectiveCamera(69,4/3,.045,150);
  const cell=grid.cell({i:69,j:0});
  for(let side=0;side<4;side++){
    const a=cell.points[side],b=cell.points[(side+1)%4];
    const x=.4*(a.x+b.x)+.2*cell.center.x,z=.4*(a.z+b.z)+.2*cell.center.z;
    const onMap=new Vector3(x,0,z).project(map);
    const picked=hit(map,onMap.x,onMap.y)!;
    const expected=grid.at(picked)!;
    expect(expected).toEqual(cell.id);
    const dx=x-position.x,dz=z-position.z;
    for(const shoulder of [false,true]){
      frameField(camera,{position,yaw:Math.atan2(dx,-dz),pitch:-Math.atan2(1.48,Math.hypot(dx,dz)),shoulder});
      const point=hit(camera)!;
      expect(grid.at(point)).toEqual(expected);
      expect(grid.sideAt(expected,point)).toBe(grid.sideAt(expected,picked));
    }
  }
});

it('keeps the spout in its source cell clear of the bathing position and the landing',()=>{
  for(let seed=0;seed<12;seed++){
    const grid=new QuadGrid(seed,coastConfig.coast.grid);
    for(const cell of grid.cells){
      const landing=mid(cell.points[0],cell.points[1]);
      const spout=springOutlet(cell,landing);
      expect(grid.at(spout)).toEqual(cell.id);
      expect(gap(spout,cell.center)).toBeGreaterThan(.34);
      expect(gap(spout,landing)).toBeGreaterThan(gap(cell.center,landing));
    }
  }
});

it('keeps ground aim and projected hand framing at both extremes of every lens',()=>{
  const feet={x:3,z:-1},target={x:4.5,z:-2};
  for(const aspect of [4/3,16/10,16/9,3440/1440]){
    const camera=new PerspectiveCamera(69,aspect,.045,150);
    const grip=new Vector3(.258,-.241,-.521);
    const expected=grip.clone().project(camera);
    for(const lens of [defaultLens,
      sanitizeLens({fov:45,eye:1.1,distance:25,shoulder:.9}),
      sanitizeLens({fov:95,eye:1.9,distance:120,shoulder:2.6})]){
      const pose={position:feet,lens,...aim(feet,target,lens.eye)};
      for(const shoulder of [true,false]){
        frameField(camera,{...pose,shoulder});
        expect(camera.fov).toBe(lens.fov);
        expect(camera.far).toBe(lens.distance*1.5);
        expect(hit(camera)!.distanceTo(new Vector3(target.x,0,target.z))).toBeLessThan(1e-7);
        const scale=handFraming(lens.fov);
        const h=new Vector3(grip.x*scale,grip.y*scale,grip.z).applyMatrix4(camera.projectionMatrix);
        expect(h.x).toBeCloseTo(expected.x,8);
        expect(h.y).toBeCloseTo(expected.y,8);
      }
      expect(camera.position.y).toBeCloseTo(lens.eye,8);
    }
  }
  expect(horizontalFov(64,16/9)).toBeCloseTo(96,1);
  expect(horizontalFov(64,16/10)).toBeCloseTo(90,1);
});

it('fits the measured hat and matches the first-person eye line on the actual work coat mesh',()=>{
  const kit=new CoastAssets(),model=new Group();
  try{
    buildAttendant(kit,model);
    const box=new Box3().setFromObject(model);
    expect(box.min.y).toBeCloseTo(0,5);
    expect(box.max.y).toBeCloseTo(1.80,4);
    expect(box.max.x-box.min.x).toBeCloseTo(.80,1);
    const eyes:number[]=[];
    model.traverse(child=>{
      if(!(child instanceof InstancedMesh)||child.geometry!==kit.ball)return;
      const transform=new Matrix4();
      for(let i=0;i<child.count;i++){
        child.getMatrixAt(i,transform);
        const size=new Vector3().setFromMatrixScale(transform);
        if(size.x<.04)eyes.push(new Vector3().setFromMatrixPosition(transform).y);
      }
    });
    expect(eyes).toHaveLength(2);
    for(const y of eyes)expect(y).toBeCloseTo(defaultLens.eye,5);
  }finally{clearInstances(model);kit.dispose();}
});

it('fades the eruption between the player and the shoulder lens without hiding water in front',()=>{
  const player={x:0,z:0},camera={x:0,z:2};
  expect(sprayVisibility(player,camera,{x:0,z:1})).toBe(0);
  expect(sprayVisibility(player,camera,{x:0,z:-.4})).toBe(1);
  expect(sprayVisibility(player,camera,{x:1.35,z:1})).toBe(1);
  expect(sprayVisibility(player,camera,{x:0,z:3})).toBe(1);
  expect(sprayVisibility(player,camera,{x:.825,z:1})).toBeCloseTo(.5);
  expect(sprayVisibility(player,player,{x:0,z:0})).toBe(1);
});

it('shortens a long boom before the actual bath banner and preserves the first-person cell',()=>{
  const grid=new QuadGrid(1,coastConfig.coast.grid);
  const position=grid.center({i:45,j:3}),flag=grid.center({i:45,j:0});
  const camera=new PerspectiveCamera(64,16/9,.045,150),ray=new Raycaster(),origin=new Vector2();
  const kit=new CoastAssets(),batch=new Batch(kit),garden=new Group();
  // The opening view of the trial garden has a full-height banner one cell
  // behind this position. Check its cloth and pole, not only the centre point.
  drawDecoration(batch,kit,'banner',flag.x,flag.z,Math.PI);
  batch.build(garden);garden.updateMatrixWorld(true);
  const lens=sanitizeLens({eye:1.1,shoulder:2.6});
  const base=aim(position,grid.center({i:69,j:0})).yaw;
  try{
    for(const deg of [126,129,132,135,138,141,144]){
      const pose={position,yaw:base+deg*Math.PI/180,pitch:-.25,lens,shoulder:true};
      const target=aimAtGround(pose)!;
      frameField(camera,pose,[flag]);
      ray.setFromCamera(origin,camera);ray.near=camera.near;
      expect(ray.intersectObject(garden,true),String(deg)).toHaveLength(0);
      expect(hit(camera)!.distanceTo(new Vector3(target.x,0,target.z))).toBeLessThan(1e-7);
    }
  }finally{clearInstances(garden);kit.dispose();}
});
