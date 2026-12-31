import * as T from 'three/webgpu';
import {pumpRate} from '../../domain/coastSupply';
import {gap,offset} from '../../domain/quadGrid';
import {Surface} from './coastMasonry';
import {pipeNodes,rimFitting,spoutReach,wellFitting,type Fitting,type SupplyLine,type SupplySite} from './coastSupplyLayout';
import {coupling,inlet,pipe,plate,pump,purifier,spoutHeight,trace} from './coastSupplyParts';
import {clear,point,Shapes} from './spring3d/shapes';
import {cedarMaterial} from './tileBridgeWood';

type Fittings=Readonly<{lines:readonly SupplyLine[];filters:readonly string[];valve:boolean}>;

/** One short fluted column per measured delivery. Its bottom stays at the
 * live water level even while a bucket and pump feed the same bath. */
function waterJets(count:number,material:T.Material){
  const s=new Shapes();
  s.stack(new T.Vector3(),[[-1,.043,0xfff9dc],[-.967,.032,0xc1faf3],
    [-.79,.024,0x7ce0dc],[-.31,.028,0x94eae5],[0,.034,0xa5f5f0]],8,
    (p,i)=>{p.x+=.004*Math.sin(i*3.5+p.y*4);});
  const mesh=new T.InstancedMesh(s.mesh(material).geometry,material,count);
  mesh.name='汤口 · 实测进水';
  mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  return mesh;
}

/** One mounted instance per CoastRenderer. Changes to money, stored water,
 * valves in use or camera mode never rebuild the pipe or ceramic meshes. */
export class SupplyRenderer {
  readonly root=new T.Group();
  private readonly built=new T.Group();
  private readonly sketch=new T.Group();
  private readonly marks=new T.Group();
  private readonly fittings=new T.MeshStandardMaterial({vertexColors:true,roughness:.57,metalness:.18});
  private readonly guide=new T.MeshBasicMaterial({vertexColors:true});
  private readonly water=new T.MeshStandardMaterial({vertexColors:true,roughness:.22,emissive:0x135455});
  private readonly spouts=new Map<string,Fitting>();
  private wood?:T.MeshStandardMaterial;
  private jets?:T.InstancedMesh;
  private grid?:SupplySite['grid'];
  private installed='';
  private preview='';
  private readonly pose=new T.Matrix4();

  constructor(){
    this.root.name='引泉水工';
    this.marks.name='地下管线';
    this.sketch.name='引泉管线预览';
    this.root.add(this.built,this.sketch,this.marks);
  }

  private assemble(v:SupplySite,parts?:Fittings){
    clear(this.built);
    this.jets=undefined;
    clear(this.marks);
    this.spouts.clear();
    if(!parts||!parts.lines.length&&!parts.filters.length)return;
    const metal=new Shapes(),wood=new Surface(),map=new Shapes();
    const seats:Fitting[]=[],motors=new Map<number,Fitting>();
    const joints=new Set<string>(),segments=new Set<string>();
    for(const line of parts.lines){
      const {path,source}=line,nodes=pipeNodes(v,path);
      const pool=v.pools.find(p=>p.id===line.pool);
      if(!pool||!nodes.length)continue;
      let motor=motors.get(source);
      if(!motor){
        motor=wellFitting(v,source,path[1],seats);
        if(motor){
          pump(metal,motor,parts.valve);
          motors.set(source,motor);
          seats.push(motor);
        }
      }
      const out=rimFitting(v,pool,nodes.at(-2)?.at??nodes[0].at,seats);
      if(out){
        inlet(metal,out,!!line.broken);
        this.spouts.set(line.pool,out);
        seats.push(out);
      }
      // A capped spring can be its own destination. It has no dry run.
      if(nodes.length<=3)continue;
      const start=nodes[1],end=nodes[nodes.length-2];
      // Both ends hook into a concealed socket, not through the bath floor.
      if(motor&&gap(motor.at,start.at)<.4){
        start.at=motor.at;start.y=motor.y+.059;
      }else start.y=start.top-.11;
      end.y=end.top-.11;
      for(let i=2;i<nodes.length-1;i++){
        const a=nodes[i-1],b=nodes[i];
        if(b.hub!==undefined&&!joints.has(b.key)){
          joints.add(b.key);
          plate(metal,v,b);
        }
        if(i<nodes.length-2&&!joints.has('joint/'+b.key)){
          joints.add('joint/'+b.key);
          coupling(metal,b);
        }
        const key=a.key<b.key?a.key+'-'+b.key:b.key+'-'+a.key;
        if(segments.has(key))continue;
        segments.add(key);
        pipe(metal,wood,a,b);
        trace(map,[a,b],false,!!line.broken);
      }
    }
    for(const id of parts.filters){
      const pool=v.pools.find(p=>p.id===id);
      if(!pool)continue;
      const target=this.spouts.get(id)?.at??pool.door?.slot??pool.shape.outer.vertices[0];
      const fit=rimFitting(v,pool,target,seats);
      if(fit){purifier(metal,fit);seats.push(fit);}
    }
    metal.attach(this.built,this.fittings);
    for(const m of this.built.children){m.name='泵阀 · 净水器与铜箍';m.castShadow=true;}
    if(wood.indices.length){
      const mesh=new T.Mesh(wood.geom(),this.wood??=cedarMaterial());
      mesh.name='引泉竹管';
      mesh.castShadow=mesh.receiveShadow=true;
      this.built.add(mesh);
    }
    if(this.spouts.size){
      this.jets=waterJets(this.spouts.size,this.water);
      this.built.add(this.jets);
    }
    map.attach(this.marks,this.guide);
  }

  update(v:SupplySite&{supply?:Fittings},time:number,map:boolean,preview?:readonly number[]){
    const {supply}=v;
    const changed=v.grid!==this.grid;
    this.grid=v.grid;
    const key=supply&&(supply.lines.length||supply.filters.length)?
      JSON.stringify([v.revision,supply.valve,supply.filters,supply.lines.map(l=>[l.pool,l.path,!!l.broken])]):'';
    if(changed||this.installed!==key){
      this.installed=key;
      this.assemble(v,supply);
    }
    const plan=preview?.length?v.revision+':'+preview.join(','):'';
    if(changed||this.preview!==plan){
      this.preview=plan;
      clear(this.sketch);
      if(preview?.length){
        const s=new Shapes();
        trace(s,pipeNodes(v,preview),true);
        s.attach(this.sketch,this.guide);
      }
    }
    this.marks.visible=map;
    if(!this.jets||!supply)return;
    let count=0;
    for(const line of supply.lines){
      // Auto-stop closes the valve on the last delivery tick. Show those
      // final litres too, then disappear on the next zero-flow snapshot.
      if(line.broken||!(line.flow>0))continue;
      const spout=this.spouts.get(line.pool),pool=v.pools.find(p=>p.id===line.pool);
      if(!spout||!pool)continue;
      const mouth=point(offset(spout.at,spout.into,spoutReach),spout.y+spoutHeight);
      const radius=Math.min(1,Math.sqrt(line.flow/pumpRate));
      this.pose.makeRotationY(time*5).scale(new T.Vector3(radius,Math.max(0,mouth.y-pool.surfaceY),radius));
      this.jets.setMatrixAt(count++,this.pose.setPosition(mouth));
    }
    this.jets.count=count;
    this.jets.visible=count>0;
    if(count)this.jets.instanceMatrix.needsUpdate=true;
  }

  dispose(){
    this.root.removeFromParent();
    clear(this.built);
    clear(this.sketch);
    clear(this.marks);
    this.root.clear();
    this.spouts.clear();
    this.water.dispose();
    this.fittings.dispose();
    this.guide.dispose();
    this.wood?.map?.dispose();
    this.wood?.normalMap?.dispose();
    this.wood?.roughnessMap?.dispose();
    this.wood?.dispose();
  }
}
