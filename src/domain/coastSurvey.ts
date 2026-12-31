import type {IslandGrid} from './quadGrid';
import {SpringField,type FieldAction,type FieldView,type SpringSite} from './springDiscovery/field';
import type {Terrain} from './terrain';
import {err,ok,type Tile,type Vec2} from './types';
export type {FieldAction,RodSignal} from './springDiscovery/field';
import type {Inlet} from './watercourse';

/** Link the clue puzzle to the very same soil the guests and water use.
 * The puzzle owns evidence and the terrain owns the actual remaining depth.
 * Only accepted field actions can add an inlet. */
export class CoastSurvey {
  private readonly field:SpringField;
  view:FieldView;
  sources:readonly Inlet[]=[];

  constructor(grid:IslandGrid,private readonly land:Terrain,site:SpringSite){
    this.field=new SpringField(grid,{...site,manualDrainage:true,settlement:true});
    this.view=this.field.snapshot();
  }

  signal(position:Vec2,yaw:number){return this.field.signal(position,yaw);}
  refreshSite(){this.field.refreshSite();}

  inDeposit(id:number){
    const active=this.view.deep??this.view.shallow;
    return active.stage!=='flowing'&&this.field.inDeposit(id);
  }

  check(t:Tile,action:FieldAction){
    if(!action||typeof action!=='object')return '探泉动作无效';
    if(action.type==='research')return;
    if(action.id!==t.i)return '探泉位置不符';
    if(!['probe','reveal','fill','mark','exclude','confirm','open'].includes(action.type))
      return '探泉动作无效';
  }

  act(t:Tile,action:FieldAction){
    const invalid=this.check(t,action);
    if(invalid)return err(invalid);
    const result=this.field.act(action);
    if(!result.ok)return err(result.message);
    this.view=this.field.snapshot();
    const active=this.view.deep??this.view.shallow;
    const opened=action.type==='open'&&active.stage==='flowing';
    if(opened){
      this.sources=[...this.sources,{id:t.i,flowLPerTick:active.flowLPerTick,temperatureC:active.temperatureC}];
    }
    if(action.type==='fill')this.land.restore(t,-this.land.rules.bedrockHeightM);
    if(action.type==='reveal'||opened){
      // Deep soil takes two strokes at the rod mark. Once the layer is
      // exposed, one lateral cut uncovers a neighbouring slab. Open vents
      // sit at the half-metre bath floor, still shallow enough to walk on.
      const target=opened ? .5 : this.view.partial===t.i ? .25 : active.depthM;
      while(this.land.heightAt(t)!>-target+1e-9){
        const dug=this.land.dig(t,target+this.land.heightAt(t)!);
        if(!dug.ok)throw Error('探泉层深度超过地形范围');
      }
    }
    return ok({message:result.message,opened,terrain:opened||action.type==='fill'||action.type==='reveal'||action.type==='probe'});
  }
}
