import * as T from 'three/webgpu';
import {crossing,standingPoint,type IslandGrid} from '../../../domain/quadGrid';
import type {SpringView} from '../../../domain/springDiscovery/types';
import {tideY} from '../duoShore';
import {Shapes,point,radial,shift} from './shapes';

type V=T.Vector3;
const foam=0xd4fcf4;

// Only the exposed vent and a releasing spring emit vapour. The softened
// density field is shared by every wisp and contains no light or shadow.
function vapor(){
  const n=64,rgba=new Uint8Array(n*n*4).fill(255);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=(x+.5)/n*2-1,v=(y+.5)/n*2-1;
    const bend=u+.12*Math.sin(4*v+1.1)+.04*Math.cos(11*v+3*u);
    const radius=1.32*bend*bend+v*v;
    const lobe=.87+.08*Math.sin(8*u-6*v)+.05*Math.cos(13*v+3*u);
    rgba[(y*n+x)*4+3]=Math.round(255*Math.max(0,1-radius)**2*lobe);
  }
  const map=new T.DataTexture(rgba,n,n);
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;
  return new T.SpriteMaterial({map,color:0xfffaec,transparent:true,depthWrite:false,opacity:.32});
}

export class Water {
  private readonly motion:((t:number)=>void)[]=[];

  private mist?:T.SpriteMaterial;

  constructor(private root:T.Group,private water:T.Material){}

  steam(at:V,scale:number){
    const mist=this.mist??=vapor();
    const wisps=Array.from({length:6},()=>new T.Sprite(mist));
    this.root.add(...wisps);
    this.motion.push(t=>{
      for(const [i,wisp] of wisps.entries()){
        const f=(t*.67+i/wisps.length)%1;
        const a=at.x*3+at.z+i*2.4+f*2.5;
        const spread=scale*(.022+.115*f);
        wisp.position.set(at.x+spread*Math.cos(a)+.106*scale*f*f,
          at.y+scale*(.035+.79*f),at.z+spread*Math.sin(a));
        const size=scale*(.14+.31*f)*Math.sin(f*Math.PI)**.62;
        wisp.scale.set(size,size*1.63,1);
      }
    });
  }

  /** Weak vents remain short at every point in the pulse, including still mode. */
  jet(at:V,height:number,width:number){
    const shape=new Shapes();
    const p=new T.Vector3();
    shape.stack(p,[[0,1.18,0x8be3d5],[.046,.94,foam],[.13,.52,0x77ddd3],[.42,.35,0x48bac6],
      [.62,.39,0x5bd2d0],[.76,.68,0x7ae1db],[.84,.73,0xa3eede],[.902,.54,foam],[.95,.23,foam]],11,
      (v,i)=>{
        const h=v.y;
        v.y+=h*.084*Math.cos(i*2.89);
        v.x+=.073*Math.sin(h*7)+h*.084*Math.sin(i*4.1);
        v.z+=h*.086*Math.cos(i*5.3);
      });
    for(let i=0;i<30;i++)if(i%8<6){
      const a=i*Math.PI/15,b=a+Math.PI/15;
      const r=1.26+.12*Math.sin(i*.64),q=1.26+.12*Math.sin((i+1)*.64);
      shape.quad(radial(p,r,.019,a),radial(p,q,.019,b),radial(p,q+.098,.019,b),radial(p,r+.098,.019,a),foam);
    }
    const flow=shape.mesh(this.water);
    const drops=new T.InstancedMesh(new T.IcosahedronGeometry(1),this.water,width>.1?20:10);
    const matrix=new T.Matrix4();
    drops.frustumCulled=false;
    drops.position.copy(at);flow.position.copy(at);this.root.add(flow,drops);
    const period=Math.sqrt(height/4.9)*1.46;
    this.motion.push(t=>{
      const h=height*(1+.064*Math.sin(t*5+at.x));
      flow.scale.set(width,h,width);
      flow.rotation.y=.33*Math.sin(t*3.2);
      // Each bead rises from the crown, then falls to the exposed surface.
      for(let i=0;i<drops.count;i++){
        const u=(t/period+i*.618)%1,angle=i*2.41;
        const reach=(.29+u*(1.21+.49*Math.cos(i*3)))*width;
        const size=width*(.097+.034*Math.cos(i*1.72));
        matrix.makeScale(size,size*(1+u*.77),size).setPosition(
          reach*Math.cos(angle),h*(.73+2.11*u)*(1-u),reach*Math.sin(angle));
        drops.setMatrixAt(i,matrix);
      }
      drops.instanceMatrix.needsUpdate=true;
    });
  }

  /** One broad ribbon through each shared crossing. The final run follows
   * the clipped shore, dropping below the sea only outside the bank. */
  creek(s:Shapes,grid:IslandGrid,view:SpringView,level:(id:number)=>number){
    if(!view.outlet||view.source===undefined||!view.stream.length)return;
    let route:V[]=[];
    const flowing=view.stage==='flowing';
    for(const [n,id] of view.stream.entries()){
      const q=grid.cells[id],next=view.stream[n+1];
      const y=level(id)+.036;
      route.push(point(standingPoint(q),y));
      if(next!==undefined){
        const at=point(crossing(q,q.sides.findIndex(t=>t?.i===next)),y);
        route.push(at);
        if(level(next)<level(id)){
          const drop=point(standingPoint(grid.cells[next]),level(next)+.036);
          route.push(at.clone().lerp(drop,.18).setY(drop.y));
        }
      }
    }
    const end=point(view.outlet,route.at(-1)!.y);
    const out=end.clone().sub(route.at(-1)!).normalize();
    route.push(end,end.clone().addScaledVector(out,.22).setY(tideY-.02));
    if(!flowing){
      // Preview studs sit on the actual ground. Nothing blue runs before the third stroke.
      const holes=new Set(view.rocks.map(r=>r.id));
      for(let i=1;i<route.length-1;i++){
        const a=route[i-1],b=route[i];
        const count=Math.ceil(a.distanceTo(b)/.29);
        for(let j=1;j<=count;j++){
          const center=a.clone().lerp(b,j/count);
          const id=grid.at(center)?.i;
          if(id===undefined)continue;
          center.y=level(id)-(holes.has(id)?view.depthM-.073:0);
          const dir=b.clone().sub(a).setY(0).normalize();
          const left=new T.Vector3(-dir.z,0,dir.x);
          const tip=shift(center,0,.032,0).addScaledVector(dir,.039);
          for(const d of [-1,1]){
            const tail=tip.clone().addScaledVector(dir,-.082).addScaledVector(left,.068*d);
            s.bar(tail,tip,.024,0xffdf89,.029,5);
          }
        }
      }
      return;
    }

    // Round only the level bends. Leave the crossing and height on each ledge intact.
    const widths:number[]=[];
    route=route.flatMap((p,i,list)=>{
      const a=list[i-1],b=list[i+1],w=i===0 ? .235 : .188+.017*Math.sin(i*1.79);
      if(!a||!b||a.y!==p.y||p.y!==b.y){widths.push(w);return [p];}
      const u=p.clone().sub(a).normalize(),v=b.clone().sub(p).normalize(),cos=u.dot(v);
      if(cos>.97){widths.push(w);return [p];}
      const cut=Math.min(.43,.74*p.distanceTo(a),.74*p.distanceTo(b));
      const bend=new T.QuadraticBezierCurve3(p.clone().addScaledVector(u,-cut),p,p.clone().addScaledVector(v,cut));
      const radius=cut*(1+cos)/Math.sqrt(2*(1-cos));
      const points=bend.getPoints(5);
      for(const _ of points)widths.push(Math.min(w,Math.max(.1,radius*.61)));
      return points;
    });
    const water=new Shapes();
    const rows=route.map((v,i)=>{
      const before=route[Math.max(0,i-1)],after=route[Math.min(route.length-1,i+1)];
      const side=new T.Vector3(before.z-after.z,0,after.x-before.x).normalize();
      const width=widths[i];
      return (x:number,y:number)=>shift(v,0,y,0).addScaledVector(side,x*width);
    });
    for(let n=1;n<rows.length;n++){
      const a=rows[n-1],b=rows[n];
      water.quad(a(1,0),b(1,0),b(-1,0),a(-1,0),n%4?0x38a8b1:0x3cadb1);
      for(const k of [-1,1]){
        water.quad(a(.84*k,.001),b(.84*k,.001),b(k,.004),a(k,.004),0x96e3d2);
        if(n<rows.length-1){
          s.quad(a(k,0),a(1.21*k,.018),b(1.21*k,.018),b(k,0),0xc6b085);
          s.quad(a(1.21*k,.018),a(1.43*k,-.047),b(1.43*k,-.047),b(1.21*k,.018),0xa38c69);
        }
      }
    }
    water.attach(this.root,this.water);

    // A single instanced pass for the small ripples travelling towards the sea.
    const path=new T.CurvePath<V>();
    for(let i=1;i<route.length;i++)path.add(new T.LineCurve3(route[i-1],route[i]));
    const count=Math.ceil(path.getLength()/.61);
    const foamChip=new Shapes();
    foamChip.strip(new T.Vector3(-.044,0,0),new T.Vector3(.04,0,-.01),.021,foam,.006);
    foamChip.strip(new T.Vector3(-.012,0,.033),new T.Vector3(.028,0,.026),.008,foam,.012);
    const ripples=new T.InstancedMesh(foamChip.mesh(this.water).geometry,this.water,count);
    ripples.frustumCulled=false;
    this.root.add(ripples);
    const matrix=new T.Matrix4();
    const length=path.getLength(),v=new T.Vector3();
    this.motion.push(t=>{
      for(let i=0;i<count;i++){
        path.getPoint(((i+.26*Math.sin(i*5))/count+t*.7/length)%1,v);
        matrix.makeScale(1.18+.35*Math.sin(i*2),1,.74).setPosition(v.x+Math.sin(i*5.4)*.045,v.y+.009,v.z);
        ripples.setMatrixAt(i,matrix);
      }
      ripples.instanceMatrix.needsUpdate=true;
    });
  }

  tick(time:number){
    for(const apply of this.motion)apply(time);
  }

  reset(){this.motion.length=0;}

  dispose(){
    this.reset();this.mist?.map?.dispose();this.mist?.dispose();this.mist=undefined;
  }
}
