import * as T from 'three/webgpu';
import {expect,it} from 'vitest';
import {Water} from '../src/adapters/renderer/spring3d/water';
import {clear} from '../src/adapters/renderer/spring3d/shapes';

function fixture(){
  const root=new T.Group();
  const wet=new T.MeshStandardMaterial({vertexColors:true});
  const water=new Water(root,wet);
  const collect=()=>{
    const drops:T.InstancedMesh[]=[],ripples:T.Mesh[]=[],mist:T.Sprite[]=[];
    root.traverseVisible(o=>{
      if(o instanceof T.InstancedMesh)drops.push(o);
      else if(o instanceof T.Mesh)ripples.push(o);
      else if(o instanceof T.Sprite)mist.push(o);
    });
    return {drops,ripples,mist};
  };
  return {root,wet,water,collect};
}

const point=(mesh:T.InstancedMesh,i:number)=>{
  const m=new T.Matrix4();
  mesh.getMatrixAt(i,m);
  return new T.Vector3().setFromMatrixPosition(m);
};

function crest(mesh:T.InstancedMesh){
  let peak=0;
  for(let i=0;i<mesh.count;i++)peak=Math.max(peak,point(mesh,i).y);
  return peak;
}

it('真实水位升降只平移泉花，流量决定水势，零流量停喷并收起热汽',()=>{
  const {root,wet,water,collect}=fixture();
  const bottom=new T.Vector3(13,-.5,7);
  try{
    water.spring(13,bottom,-.5,18);
    water.tick(0);
    const [beads]=collect().drops;
    expect(collect().ripples).toHaveLength(0);
    expect(crest(beads)).toBeCloseTo(.45,1);
    const air=beads.count;
    const sample=()=>beads.instanceMatrix.array.slice(0,air*16);
    const still=sample();
    water.level(13,-.12,18);water.tick(0);
    expect(collect().ripples).toHaveLength(1);
    expect(beads.count).toBeGreaterThan(air);
    expect(sample()).toEqual(still);
    for(const mesh of [beads,...collect().ripples]){
      expect(mesh.getWorldPosition(new T.Vector3()).toArray()).toEqual([13,-.12,7]);
    }
    water.spring(13,bottom,-.34,32);water.tick(0);
    expect(collect().drops).toHaveLength(1);
    expect(collect().drops[0]).toBe(beads);
    expect(crest(beads)).toBeCloseTo(.6,1);
    expect(collect().mist.length).toBeGreaterThan(0);
    water.level(13,-.7,0);water.tick(4);
    expect(collect()).toEqual({drops:[],ripples:[],mist:[]});
    water.level(13,-.5,18);water.tick(0);
    expect(sample()).toEqual(still);
    expect(bottom.toArray()).toEqual([13,-.5,7]);
  }finally{water.dispose();wet.dispose();}
  expect(root.children).toHaveLength(0);
});

it('岩盖只用水珠作证，高涌与低涌从静止帧到回落都分得开',()=>{
  const {water,wet,collect}=fixture();
  try{
    water.jet(new T.Vector3(),.42,.054);
    water.jet(new T.Vector3(1,0,0),.093,.054);
    for(const time of [0,.016,.15,.21,1,17.8,119.64]){
      water.tick(time);
      const {drops:[high,low],ripples,mist}=collect();
      expect(crest(high)).toBeGreaterThan(.4);
      expect(crest(low)).toBeLessThan(.1);
      expect(crest(low)).toBeGreaterThan(.085);
      expect(ripples).toHaveLength(0);
      expect(mist).toHaveLength(0);
    }
  }finally{water.dispose();wet.dispose();}
});

it('每粒水滴在空中沿重力抛物线飞行，横向速度不受帧率影响',()=>{
  const {water,wet,collect}=fixture();
  try{
    water.spring(0,new T.Vector3(),.25,32);
    const [beads]=collect().drops;
    const sample=(time:number)=>{water.tick(time);return point(beads,0);};
    const dt=.04;
    const points=[sample(.12),sample(.12+dt),sample(.12+2*dt)];
    const accel=points[0].clone().add(points[2]).addScaledVector(points[1],-2).divideScalar(dt*dt);
    expect(accel.x).toBeCloseTo(0,3);
    expect(accel.z).toBeCloseTo(0,3);
    expect(accel.y).toBeCloseTo(-9.81,3);
    sample(61);
    expect(sample(.12)).toEqual(points[0]);
  }finally{water.dispose();wet.dispose();}
});

it('落水处的波纹向外扩展，中心与飞行结束前的水滴对齐',()=>{
  const {water,wet,collect}=fixture();
  try{
    water.spring(0,new T.Vector3(),.25,32);
    water.tick(0);
    const {drops:[beads],ripples:[mesh]}=collect();
    // Opposite vertices along the first ripple's inner edge.
    const pos=mesh.geometry.getAttribute('position');
    const p=(i:number)=>new T.Vector3().fromBufferAttribute(pos,i);
    const center=()=>p(0).lerp(p(18),.5).setY(0);
    const before=center();
    let hit=0;
    for(let frame=1;frame<=120;frame++){
      water.tick(frame/120);
      if(before.distanceTo(center())>.01){hit=frame/120;break;}
    }
    expect(hit).toBeGreaterThan(0);
    const at=center(),r=at.distanceTo(p(0));
    water.tick(hit+.05);
    expect(center().distanceTo(at)).toBeLessThan(1e-6);
    expect(at.distanceTo(p(0))).toBeGreaterThan(r);
    water.tick(hit-1/120);
    const last=Array.from({length:beads.count},(_,i)=>point(beads,i));
    expect(Math.min(...last.map(p=>p.distanceTo(at)))).toBeLessThan(.03);
  }finally{water.dispose();wet.dispose();}
});

it('窄格水珠和波纹都留在坑沿内，重建不泄漏实例或重复释放材质',()=>{
  const {root,wet,water,collect}=fixture();
  let released=0,materials=0;
  wet.addEventListener('dispose',()=>materials++);
  try{
    const radius=.15;
    for(let j=0;j<2;j++){
      water.spring(5,new T.Vector3(11,0,8),.12,32,radius);
      const {drops:[beads],ripples:[rings]}=collect();
      beads.addEventListener('dispose',()=>released++);
      for(const geo of [beads.geometry,rings.geometry])geo.addEventListener('dispose',()=>released++);
      let furthest=0,overshoot=0;
      const point=new T.Vector3(),matrix=new T.Matrix4();
      const drop=beads.geometry.getAttribute('position');
      for(let i=0;i<40;i++){
        water.tick(i*.035);
        const positions=rings.geometry.getAttribute('position');
        for(let k=0;k<positions.count;k++)furthest=Math.max(furthest,Math.hypot(positions.getX(k),positions.getZ(k)));
        for(let k=0;k<beads.count;k++){
          beads.getMatrixAt(k,matrix);
          for(let v=0;v<drop.count;v++){
            point.fromBufferAttribute(drop,v).applyMatrix4(matrix);
            furthest=Math.max(furthest,Math.hypot(point.x,point.z));
            overshoot=Math.max(overshoot,beads.boundingSphere!.distanceToPoint(point));
          }
        }
      }
      expect(overshoot).toBe(0);
      expect(furthest).toBeGreaterThan(.6*radius);
      expect(furthest).toBeLessThan(radius);
      if(j===0)clear(root);
      water.reset();
      expect(released).toBe((j+1)*3);expect(materials).toBe(0);
    }
  }finally{water.dispose();wet.dispose();}
  expect(materials).toBe(1);
});
