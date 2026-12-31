import * as T from 'three/webgpu';
import type {Vec2} from '../../../domain/types';

export const point=(p:Vec2,y:number)=>new T.Vector3(p.x,y,p.z);
export const shift=(p:T.Vector3,x:number,y:number,z:number)=>new T.Vector3(p.x+x,p.y+y,p.z+z);
export const radial=(p:T.Vector3,r:number,y:number,angle:number)=>shift(p,r*Math.cos(angle),y,r*Math.sin(angle));
const up=new T.Vector3(0,1,0);
type V=T.Vector3;
type Layer=[height:number,radius:number,tint:number];

// A handful of colour batches per site for the untextured mineral faces and props.
// Each ring runs in increasing angle from +X towards +Z.
export class Shapes {
  private readonly position:number[]=[];
  private readonly color:number[]=[];
  private readonly pigment=new T.Color();

  private vertexColor(tint:number){
    const {r,g,b}=this.pigment.setHex(tint);
    this.color.push(r,g,b);
  }

  tri(a:V,b:V,c:V,tint:number,tintB=tint,tintC=tint){
    this.position.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);
    this.vertexColor(tint);
    if(tintB===tint&&tintC===tint){
      const {r,g,b:blue}=this.pigment;
      this.color.push(r,g,blue,r,g,blue);
    }else{this.vertexColor(tintB);this.vertexColor(tintC);}
  }

  quad(a:V,b:V,c:V,d:V,tint:number){
    this.tri(a,b,c,tint);this.tri(a,c,d,tint);
  }

  join(low:V[],high:V[],tint:number){
    low.forEach((v,i)=>{
      const j=(i+1)%low.length;
      this.quad(v,high[i],high[j],low[j],tint);
    });
  }

  top(rim:V[],tint:number){
    for(let i=2;i<rim.length;i++)this.tri(rim[0],rim[i],rim[i-1],tint);
  }

  /** Last layer supplies the face colour. Optional deformation keeps seams on the same facets. */
  stack(at:V,layers:Layer[],sides=10,deform?:(v:V,index:number)=>void){
    let last:V[]|undefined;
    for(const [y,r,tint] of layers){
      const ring=Array.from({length:sides},(_,i)=>{
        const v=radial(at,r,y,2*Math.PI*i/sides);
        deform?.(v,i);
        return v;
      });
      if(last)this.join(last,ring,tint);
      else this.top([...ring].reverse(),tint);
      last=ring;
    }
    this.top(last!,layers.at(-1)![2]);
  }

  bar(a:V,b:V,r:number,tint:number,end=r,n=8){
    const rotation=new T.Quaternion().setFromUnitVectors(up,b.clone().sub(a).normalize());
    const ring=(p:V,size:number)=>Array.from({length:n},(_,i)=>
      radial(new T.Vector3(),size,0,i*2*Math.PI/n).applyQuaternion(rotation).add(p));
    const lo=ring(a,r),hi=ring(b,end);
    this.join(lo,hi,tint);
    this.top(hi,tint);this.top(lo.reverse(),tint);
  }

  /** A broad horizontal stroke, also works as a sloping ribbon. */
  strip(a:V,b:V,width:number,tint:number,to=width){
    const v=new T.Vector3(a.z-b.z,0,b.x-a.x).normalize();
    this.quad(a.clone().addScaledVector(v,width/2),b.clone().addScaledVector(v,to/2),
      b.clone().addScaledVector(v,-to/2),a.clone().addScaledVector(v,-width/2),tint);
  }

  /** Place one group of newly drawn parts in the shared world-space batch. */
  transform(pose:T.Matrix4,draw:()=>void){
    const start=this.position.length;
    draw();
    const v=new T.Vector3();
    for(let i=start;i<this.position.length;i+=3){
      v.fromArray(this.position,i).applyMatrix4(pose).toArray(this.position,i);
    }
  }

  mesh(material:T.Material){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.position,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.color,3));
    g.computeVertexNormals();
    return new T.Mesh(g,material);
  }

  attach(root:T.Group,material:T.Material){
    if(!this.position.length)return;
    const mesh=this.mesh(material);
    mesh.receiveShadow=true;
    root.add(mesh);
  }
}

export function clear(root:T.Group){
  root.traverse(o=>{
    if(o instanceof T.InstancedMesh)o.dispose();
    if(o instanceof T.Mesh)o.geometry.dispose();
  });
  root.clear();
}
