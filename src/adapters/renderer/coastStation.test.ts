import {expect,it} from 'vitest';
import {InstancedMesh,Matrix4,Vector3} from 'three/webgpu';
import {supplyScene} from '../../app/coastSupplyScene';
import type {Visit} from '../../domain/coastGuests';
import {gap,mid} from '../../domain/quadGrid';
import {CoastAssets} from './coastAssets';
import {traveler} from './coastMotion';
import {GuestPlatform,railZ} from './coastSea';

it('普通和扩建站台的两列灵客在栈道上候车，另留剧情客位，上下车只经过停靠车厢',()=>{
  const app=supplyScene(),kit=new CoastAssets(),platform=new GuestPlatform(kit);
  const dock=app.view.grid.cell(app.view.station),n=dock.points.length;
  const k=dock.sides.findIndex((t,i)=>!t&&dock.points[i].z===0&&dock.points[(i+1)%n].z===0);
  const pier=mid(dock.points[k],dock.points[(k+1)%n]).x;
  try{
    for(const capacity of [4,6]){
      if(capacity===6){
        expect(app.perform({tool:'project',order:{kind:'buy',id:'station'}}).ok).toBe(true);
        expect(app.perform({tool:'project',order:{kind:'train',count:3}}).ok).toBe(true);
        for(let i=0;i<10;i++)app.step();
      }
      const v=app.view,queue=v.guests.filter(g=>g.stage==='waiting');
      expect(queue).toHaveLength(capacity);
      const guest:Visit={...queue[0],id:'letter',visitor:'折笺',age:3};
      const guests=[...queue,guest];
      const view={...v,guests,train:{...v.train,phase:'stopped' as const,toDeparture:2}};
      platform.update(pier,view);
      platform.root.updateMatrixWorld();
      const planks:{x:number;z:number;half:number}[]=[];
      platform.root.traverse(o=>{
        if(!(o instanceof InstancedMesh)||o.geometry!==kit.cube)return;
        const m=new Matrix4(),p=new Vector3(),s=new Vector3();
        for(let i=0;i<o.count;i++){
          o.getMatrixAt(i,m);m.premultiply(o.matrixWorld);
          p.setFromMatrixPosition(m);s.setFromMatrixScale(m);
          if(p.y<0)continue;
          expect(p.x+s.x/2).toBeLessThan(pier-.73);
          expect(p.z-s.z/2).toBeGreaterThan(railZ+.47);
          expect(p.z+s.z/2).toBeLessThan(0);
          planks.push({x:p.x,z:p.z,half:s.x/2});
        }
      });
      const occupied:{x:number;z:number}[]=[],seats:{x:number;z:number}[]=[];
      for(const stage of ['waiting','boarding'] as const)for(const [slot,g] of guests.entries()){
        const visitor={...g,stage,age:4};
        const {position:p,y}=traveler(view,visitor,0,.5,pier,slot);
        expect(planks.some(b=>Math.abs(p.x-b.x)+.36<b.half&&Math.abs(p.z-b.z)<.079)).toBe(true);
        expect(p.x).toBeLessThan(pier-1.4);
        expect(y).toBeGreaterThan(.064);
        for(const other of occupied)expect(gap(other,p)).toBeGreaterThan(.72);
        occupied.push(p);
        const embark=stage==='boarding',transfer={...visitor,age:embark?4:1};
        const motion={...view,train:{...view.train,toDeparture:embark?1:8}};
        const at=(alpha:number)=>traveler(motion,transfer,0,alpha,pier,slot);
        expect(at(embark?0:1).position).toEqual(p);
        const aboard=at(embark?1:0).position;
        expect(aboard.z).toBeCloseTo(railZ);
        expect(aboard.x).toBeGreaterThan(pier-(capacity===6?4.155:2.05));
        expect(aboard.x).toBeLessThan(pier+2.05);
        if(!embark){
          for(const other of seats)expect(gap(other,aboard)).toBeGreaterThan(.72);
          seats.push(aboard);
        }
        expect(at(.5).y).toBeGreaterThan(y);
      }
      const retained=platform.root.children.slice();
      platform.update(pier,view);
      expect(platform.root.children[0]).toBe(retained[0]);
    }
  }finally{platform.dispose();kit.dispose();}
});

it('前一刻的队首出发、后排补位、折返入队与返站登车都没有横跳或穿过栈桥立柱',()=>{
  const app=supplyScene(),v=app.view,grid=v.grid;
  const q=grid.cell(v.station),n=q.points.length;
  const k=q.sides.findIndex((t,i)=>!t&&q.points[i].z===0&&q.points[(i+1)%n].z===0);
  const pier=mid(q.points[k],q.points[(k+1)%n]).x;
  const waited={...v.guests.find(g=>g.stage==='waiting')!,age:4};
  const path=v.pools[0].route!;
  expect(path[0]).toEqual(v.station);
  const walking:Visit={...waited,steps:[...path],stage:'walking'};
  const returning:Visit={...walking,stage:'returning',index:1};
  const boarding:Visit={...waited,stage:'boarding'};
  const normal={...v,train:{...v.train,phase:'away' as const}};
  const check=(from:Visit,to:Visit,oldSlot:number,slot:number,depart=false)=>{
    const view=depart?{...v,train:{...v.train,phase:'stopped' as const,toDeparture:1}}:normal;
    const previous={stage:from.stage,column:oldSlot};
    let p=traveler(normal,from,0,1,pier,oldSlot).position;
    for(let i=0;i<=100;i++){
      const next=traveler(view,to,0,i/100,pier,slot,previous).position;
      expect(gap(p,next)).toBeLessThan(i===0?1e-6:.18);
      for(const z of [-.09,-1.32])for(const x of [pier-.655,pier+.655])
        expect(gap(next,{x,z})).toBeGreaterThan(.39);
      p=next;
    }
    expect(gap(p,traveler(view,to,0,1,pier,slot).position)).toBeLessThan(1e-6);
  };
  check(waited,walking,0,0);
  check({...waited,visitor:'折笺'},walking,4,0);
  check(waited,waited,3,2);
  check(returning,waited,0,1);
  check(returning,boarding,0,2);
  check(returning,boarding,0,1,true);
  check(waited,boarding,3,0);
});
