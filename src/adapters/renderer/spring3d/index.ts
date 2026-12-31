import * as T from 'three/webgpu';
import type {IslandGrid} from '../../../domain/quadGrid';
import type {FieldView,RodSignal,SpringView} from '../../../domain/springDiscovery/field';
import type {Vec2} from '../../../domain/types';
import {turfDrop} from '../duoSurface';
import {clearance,hotStone,pin} from './rock';
import {cover} from './slate';
import {SlateRelief} from './slateRelief';
import {Rod} from './rod';
import {clear,point,Shapes,shift} from './shapes';
import {Water} from './water';

/** Local props for the field trial. The coast owns both cameras, terrain and picking.
 * Rebuild after terrain.update so the exposed rock uses the actual rounded pit floor. */
export class SpringScenery {
  readonly root=new T.Group();
  private readonly stone=new T.MeshStandardMaterial({vertexColors:true,roughness:.87,side:T.DoubleSide});
  private readonly brass=new T.MeshStandardMaterial({vertexColors:true,roughness:.46,metalness:.19});
  private readonly wet=new T.MeshStandardMaterial({vertexColors:true,roughness:.33,emissive:0x134854,side:T.DoubleSide});
  private readonly relief=new SlateRelief();
  private readonly rod=new Rod(this.brass);
  private readonly water=new Water(this.root,this.wet);
  readonly hand=this.rod.hand;

  constructor(private grid:IslandGrid,private elevations:readonly number[],
    private outline?:(id:number)=>readonly Vec2[],private seed=0){}

  private level=(id:number,depth=0)=>(this.elevations[id]??0)-depth-(this.elevations.length||!depth?turfDrop:0);

  private rim(id:number){
    const fitted=this.outline?.(id);
    return fitted?.length?fitted:this.grid.cells[id].points;
  }

  update(view:FieldView){
    clear(this.root);this.water.reset();
    const shapes=new Shapes();
    this.site(shapes,view.shallow,false);
    if(view.deep)this.site(shapes,view.deep,true,view.partial);
    shapes.attach(this.root,this.stone);
    this.water.tick(0);
  }

  private site(s:Shapes,view:SpringView,deep:boolean,partial?:number){
    const {cells}=this.grid;
    const center=(id:number,depth=0)=>point(cells[id].center,this.level(id,depth));
    if(view.bank!==undefined){
      const at=center(view.bank);
      for(const d of [-1,1])s.bar(shift(at,d*.2,.008,-.185),shift(at,d*.2,.008,.185),.032,0x634730);
      for(const n of [-1,0,1]){
        s.bar(shift(at,-.26,.019,n*.119),shift(at,.26,.019,n*.119),.068,n?0xb57846:0xca8e54,.068,6);
        for(const d of [-1,1])s.bar(shift(at,d*.206,.07,n*.119),shift(at,d*.206,.084,n*.119),.014,0x73432d);
      }
      const drop=shift(at,0,.087,.031);
      s.tri(shift(drop,0,0,-.151),shift(drop,-.073,0,0),shift(drop,.073,0,0),0x20676c);
      s.stack(drop,[[0,.072,0x20676c],[.003,.072,0x20676c],[.006,.05,0xa5ebe1]],10);
    }
    this.water.creek(s,this.grid,view,this.level);
    if(view.stage==='flowing'&&view.source!==undefined){
      // The turf has been put back. Only the new spring, bank and creek survive above it.
      const p=center(view.source);
      const pool=new Shapes();
      const downstream=view.stream[1]!==undefined?cells[view.stream[1]].center:view.outlet!;
      const run=point(downstream,p.y).sub(p).normalize();
      pool.stack(p,[[-.02,.525,0x6c7061],[.044,.5,deep?0xb0684c:0xb8a577],[.046,.45,0xb5ece2],
        [.051,.413,0x52c4be],[.056,.228,0x3babb5]],14,
        (v,i)=>{
          v.x+=.052*Math.sin(i*2);v.z+=.024*Math.cos(i*4.1);
          // Lower the mineral rim at the actual stream mouth, leaving the crest elsewhere.
          const d=v.clone().sub(p);
          if(d.dot(run)>.33&&Math.abs(d.x*run.z-d.z*run.x)<.28)v.y-=.033;
        });
      pool.attach(this.root,this.wet);
      this.water.jet(shift(p,0,.053,0),deep ? .94 : .69,.18);
      this.water.steam(shift(p,-.144,.21,.028),1.22);
      return;
    }
    if(!view.rocks.some(r=>r.id===view.hotStone)){
      const p=center(view.hotStone,partial===view.hotStone ? .25 : 0);
      if(deep){
        pin(s,shift(p,-.126,-.014,0),true);
      }else hotStone(s,p,this.rim(view.hotStone),this.seed,view.hotStone);
    }
    for(const rock of view.rocks){
      const {id}=rock,p=center(id,view.depthM);
      if(rock.vent)this.water.steam(p,.48);
      if(!rock.cap)continue;
      // 邻格开挖会改变坑底的圆角。用原格定尺，给边上的碎屑和圆角留出余量。
      // 碎屑最远 1.116 倍半径。异常窄的自定义轮廓仍以实际坑壁为限。
      const radius=Math.min(.474,clearance(p,cells[id].points)*.83,clearance(p,this.rim(id))*.89);
      const strokes=id===view.source?view.strokes:0;
      const {spout,gap}=cover(s,this.root,this.relief,this.seed,rock,p,radius,strokes,
        id===view.marked,view.excluded.includes(id));
      if(strokes===2)this.water.steam(gap,.48);
      if(rock.highJet!==undefined)this.water.jet(spout,rock.highJet ? .42 : .093,.054);
    }
  }

  tick(timeSeconds:number,signal:RodSignal|undefined,reduced:boolean){
    this.rod.tick(timeSeconds,signal,reduced);
    this.water.tick(reduced?0:timeSeconds);
  }

  dispose(){
    clear(this.root);clear(this.hand);this.water.dispose();
    this.root.removeFromParent();this.hand.removeFromParent();this.relief.dispose();
    this.stone.dispose();this.brass.dispose();this.wet.dispose();
  }
}
