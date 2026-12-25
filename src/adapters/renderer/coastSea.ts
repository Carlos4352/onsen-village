import * as T from 'three/webgpu';
import {Batch,CoastAssets,clearInstances} from './coastAssets';
import {mid,offset,sub,normal,unit,gap,type QuadGrid} from '../../domain/quadGrid';
import {variation} from '../../domain/tilemap';
import type {Vec2} from '../../domain/types';

export const railZ=-2.05;

function coastLine(grid:QuadGrid){
  const sides:{a:Vec2;b:Vec2}[]=[];
  for(const q of grid.cells)q.sides.forEach((s,i)=>{
    if(!s)sides.push({a:q.points[i],b:q.points[(i+1)%4]});
  });
  return sides;
}
// Water ends at the outer cliff, so even a three-metre dry test pit stays dry.
function ocean(grid:QuadGrid) {
  const pos:number[]=[],colors:number[]=[],indices:number[]=[];
  const center={x:grid.width/2,z:grid.depth/2};
  const bands=[1,1.055,1.16,1.34,1.65,2.2,3,7,17];
  const palette=[0x60b7ae,0x4da6a3,0x468d94,0x377986,0x336979,0x345d73,0x426979,0x709094,0x9eaead];
  for(const {a,b} of coastLine(grid)) {
    for(let i=0;i<bands.length;i++){
      for(const p of [a,b]){
        const q=offset(center,sub(p,center),bands[i]);
        pos.push(q.x,-.37,q.z);colors.push(...new T.Color(palette[i]).toArray());
      }
      if(i){
        const n=pos.length/3;
        indices.push(n-4,n-3,n-1,n-4,n-1,n-2);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);
  return new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
}
export class Scenery {
  readonly root=new T.Group();
  private readonly instances=new T.Group();
  private readonly water:ReturnType<typeof ocean>;
  readonly train:T.Mesh;
  readonly stationX:number;
  constructor(kit:CoastAssets,grid:QuadGrid,low:boolean){
    const base=new Batch(kit),w=grid.width,d=grid.depth;
    const at=grid.cell(grid.station),k=at.sides.findIndex((n,i)=>!n&&at.points[i].z===0&&at.points[(i+1)%4].z===0);
    const pier=this.stationX=mid(at.points[k],at.points[(k+1)%4]).x;
    const random=(n:number)=>variation(2119,'island'+n)/4294967296;
    this.water=ocean(grid);
    this.root.add(this.water,this.instances);
    for(let i=0;i<(low?430:850);i++){
      const x=-8+random(i*5)*31,z=-7+random(i*5+1)*27;
      if(!grid.at({x,z})){
        const col=[0x5faca8,0x8cd7c9,0x93d2c1,0x426f7b][i%4];
        base.box(col,x,-.365,z,.06+random(i*5+2)*.55,.006,.014+random(i*5+3)*.025);
      }
    }
    const shrub=(x:number,y:number,z:number,s:number,plum=false)=>{
      const colors=plum?[0xbd535d,0xe78b89,0xfeaf94,0xfac5a7]:[0x264d43,0x426951,0x7d944c,0x95b856];
      base.draw(kit.bar,0x613a29,x,y+.5*s,z,.128*s,1.05*s,.13*s);
      for(let n=0;n<7;n++){
        const a=n*2.4,ox=Math.cos(a)*.28*s,oz=Math.sin(a)*.29*s;
        const rad=s*(.72-n*.028);
        base.draw(kit.rock,colors[n%4],x+ox,y+s*(.86+.077*n),z+oz,rad,rad*.89,rad*1.18,a,.27);
        if(n%2)base.draw(kit.bar,0x70412a,x+ox*.45,y+.82*s,z+oz*.45,s*.065,s*.62,s*.065,a,-.63);
      }
    };
    const pine=(x:number,y:number,z:number,s:number)=>{
      base.draw(kit.bar,0x564239,x,y+s*.38,z,s*.065,s*.8,s*.065);
      [0x1d4b45,0x2e6053,0x48785a,0x6b8a59].forEach((color,j)=>{
        const r=s*(.63-.092*j);
        base.draw(kit.cone,color,x+.02*j,y+s*(.4+j*.166),z,r,s*.53,r,j,.05);
      });
    };
    for(const [i,{a,b}] of coastLine(grid).entries()) {
      const n=normal(unit(sub(b,a)));
      const angle=Math.atan2(a.z-b.z,b.x-a.x);
      const center=offset(mid(a,b),n,-.13);
      base.box(0x5d6758,center.x,-.3,center.z,gap(a,b)+.025,.45,.32,angle);
      for(let j=0;j<7;j++){
        const v=offset(offset(a,sub(b,a),j/7),n,-(.1+random(800+i*7+j)*.26));
        const size=.2+random(i*7+j+37)*.47;
        base.draw(kit.rock,[0x525c58,0x767b62,0x424e4d,0x848568][j%4],v.x,-.24,v.z,size,size*.72,size*1.08,j,.17);
        if(j%2===0)base.draw(kit.rock,0x678340,v.x,-.13,v.z,size*.85,size*.5,size*.88,j,.19);
      }
    }
    // Low shoreline islets and an outdoor service eave; no playable building interior.
    const islets=[[-.27,3.7,1.3],[1,1.1,1.25],[w-.48,2,1.5],[w+.37,8.3,1.25],
      [2.05,d-.81,1.2],[w-1.6,d-1.1,1.6],[-2,9.8,1.8],[w+2,5.3,1.25]];
    for(const [i,[x,z,r]] of islets.entries()){
      base.draw(kit.rock,0x4a6251,x,-.23,z,r*2.1,.93,r*1.58,i);
      base.draw(kit.rock,0x738747,x,-.13,z,r*1.83,.98,r*1.55,i);
      if(i===2)shrub(x+1.03,.1,z-.56,.94,true);
      else if(i%3===1)pine(x,.18,z,1.9);
      else shrub(x,.18,z,r*.97,i%2===0);
      for(let j=0;j<6;j++){
        const a=2.4*j;
        base.draw(kit.rock,0x667069,x+r*.9*Math.cos(a),-.23,z+r*.7*Math.sin(a),.65,.63,.68,j);
      }
    }
    for(let i=0;i<23;i++) {
      const a=i*.856,r=17+random(46+i)*12;
      const x=w/2+Math.cos(a)*r,z=d/2+Math.sin(a)*r,h=1+random(210+i)*5.6;
      if(z<-.2&&z>-4)continue;
      base.draw(kit.rock,0x3f6560,x,-1.4,z,6,h*1.55,5.4,i);
      base.draw(kit.rock,0x50786a,x,h*.33-1.3,z,4.5,h*.86,4.4,i*.7);
      if(!low||i%2===0)pine(x,h*.57-1.33,z,1.55);
    }
    // Timber arrival pier and paired rails. The train is intentionally a single box.
    for(const z of [railZ-.31,railZ+.31]){
      base.box(0x43454b,w*.5,-.12,z,52,.155,.16);
      base.box(0xe7c788,w*.5,-.019,z,52,.038,.08);
    }
    for(let i=0;i<98;i++){
      const x=-16+i*.5;
      base.box(0x54372c,x,-.24,railZ,.22,.12,1.14);
      if(i%3===0)base.draw(kit.bar,0x533b2a,x,-.375,railZ,.26,.45,.26);
    }
    const timber=[0x965e38,0xab724f,0xbc8051];
    for(let j=0;j<8;j++)base.box(timber[j%3],pier,.014,-.094-j*.174,1.46,.1,.159);
    for(const x of [pier-.655,pier+.655])for(const z of [-.09,-1.32]){
      base.draw(kit.bar,0x815338,x,-.069,z,.163,1,.163);
      base.draw(kit.bar,0xe8b465,x,.424,z,.17,.075,.17);
    }
    base.model('lamp',pier-.64,.08,-.34,Math.PI,.68,.68,.68);
    base.model('lamp',pier+.64,.08,-.34,0,.68,.68,.68);
    const px=w-1.06,pz=1.53;
    base.box(0x51392e,px,-.1,pz,2.85,.23,2.2,-.35);
    base.model('desk',px,.01,pz,-.35,.66,.66,.66);
    base.build(this.instances);
    const metal=kit.material(0x783a2e),lacquer=kit.material(0xc8462a),roof=kit.material(0x31424c);
    this.train=new T.Mesh(new T.BoxGeometry(4.1,1.02,.94),[metal,metal,roof,roof,lacquer,lacquer]);
    this.train.position.set(pier,.514,railZ);this.root.add(this.train);
  }
  setTrain(offset:number) {
    this.train.visible=Math.abs(offset)<1;
    this.train.position.x=this.stationX+offset*19;
  }
  dispose(){
    this.water.material.dispose();this.water.geometry.dispose();this.train.geometry.dispose();clearInstances(this.instances);
  }
}
