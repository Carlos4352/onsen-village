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
import {SpringSoil} from './soil';
import type {CoastRenderer} from '../coastRenderer';
import type {CoastView} from '../../../domain/coast';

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
    if(view.stage==='flowing')return;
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

/** Share the soil, evidence and rod with a live inn. The coast keeps sole
 * ownership of its ground, lighting, water, visitors and time. */
export class InnSurveyScenery {
  private readonly scene:SpringScenery;
  private readonly soil:SpringSoil;
  private readonly reduced=matchMedia('(prefers-reduced-motion: reduce)');
  private revision=-1;
  private pending?:Generator<void>;
  constructor(private renderer:CoastRenderer,view:CoastView){
    const {grid,elevations,seed}=view;
    this.scene=new SpringScenery(grid,elevations,id=>renderer.rim(grid.cells[id].id),seed);
    this.soil=new SpringSoil(grid,seed);
    renderer.props.add(this.scene.root);
    renderer.attachHand(this.scene.hand);
  }
  prepare(view:CoastView){
    if(!view.field||this.revision===view.revision)return;
    this.revision=view.revision;
    const cuts=new Set(view.holes.map(t=>t.i));
    const minerals=new Set<number>();
    const clear=new Set(cuts);
    for(const site of [view.field.shallow,view.field.deep])if(site){
      if(site.stage!=='flowing')clear.add(site.hotStone);
      for(const rock of site.rocks)if(cuts.has(rock.id))minerals.add(rock.id);
    }
    this.renderer.prepareGround(view,clear,this.soil.update(view.field,minerals),minerals);
    this.scene.update(view.field);
    this.pending=this.soil.prepare(view.field);
  }
  frame(seconds:number,show:boolean,signal:RodSignal|undefined){
    this.scene.root.visible=show;
    this.scene.tick(seconds,signal,this.reduced.matches);
  }
  idle(start:number){
    if(this.pending&&performance.now()-start<10&&this.pending.next().done)this.pending=undefined;
  }
  dispose(){this.scene.dispose();this.soil.dispose();}
}
