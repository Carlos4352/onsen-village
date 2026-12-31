import {aimAtGround} from '../adapters/renderer/coastCamera';
import type {CoastCameraState,CoastRenderer} from '../adapters/renderer/coastRenderer';
import type {CoastSession} from '../application/coastSession';
import type {CoastAction,CoastTool} from '../domain/coast';
import {surfaceY} from '../domain/coastElevation';
import {gap} from '../domain/quadGrid';
import type {FieldView,RodSignal,SpringView} from '../domain/springDiscovery/field';
import type {Tile} from '../domain/types';
import type {SurveyState} from '../ui/coastSurvey';
import type {Waypoint} from './coastField';

type Hit=NonNullable<ReturnType<CoastRenderer['pick']>>;

/** Only an exposed edge, a pin or a mark the player has actually made can
 * give R/E a destination. The first discovery is entirely on foot. */
export function surveyDestination(field:FieldView,selected:number|undefined,distance:(id:number)=>number){
  const site=field.deep??field.shallow;
  if(site.stage==='opening')return site.source;
  if(site.stage==='choose')return selected??site.marked;
  if(site.stage!=='dig'||!field.deep&&!site.rocks.length)return;
  return site.frontier.slice().sort((a,b)=>distance(a)-distance(b))[0];
}

/** Input and guidance for a single playing session. The journal and both
 * spring beds live in Coast. Changing tools never performs work. */
export class CoastSurvey {
  private picked?:number;
  private rods=false;
  private follow=false;
  constructor(private readonly app:CoastSession){}
  private get view(){return this.app.view;}
  get field(){return this.view.field!;}
  get site():SpringView{return this.field.deep??this.field.shallow;}
  get rod(){return this.rods&&this.field.unlocked&&!this.field.deep;}
  get selected(){return this.site.stage==='choose'?this.picked??this.site.marked:undefined;}
  get searching(){return this.field.unlocked&&!this.field.deep;}
  get lookingForStone(){return !this.field.deep&&this.site.stage==='dig'&&!this.site.rocks.length;}
  canGuide(){return this.rod||this.site.stage!=='flowing';}
  channel(next?:number){return next!==undefined&&(this.follow||!this.canGuide());}
  followChannel(){this.rods=false;this.follow=true;}
  resume(){this.follow=false;this.rods=false;}
  swapGuide(){
    if(this.follow)this.resume();
    else this.followChannel();
    return this.follow;
  }
  equipRod(){
    this.follow=false;
    this.rods=this.searching;
  }
  private at(id:number){return this.view.grid.cells[id];}
  private anchor(id:number){
    const rock=this.site.rocks.find(r=>r.id===id);
    const lift=rock?.cap ? .025 : this.lookingForStone&&this.site.hotStone===id ? .03 : 0;
    return surfaceY(this.view,this.at(id).id)+lift;
  }
  /** Ordinary construction picks the rim. Only the visible survey clues
   * are selectable at the exposed depth, matching the relief on the slate. */
  resolve(hit:Hit|undefined,camera:CoastCameraState,tool:CoastTool):Hit|undefined{
    if(!camera.first||!hit||this.rod||tool!=='dig'&&tool!=='erase'||this.site.stage==='flowing')return hit;
    let best=.24,match:Hit|undefined;
    const consider=(id:number)=>{
      const y=this.anchor(id),at=aimAtGround(camera,y);
      if(!at)return;
      const q=this.at(id),d=gap(at,q.center);
      if(d>=best)return;
      best=d;
      match={tile:q.id,side:this.view.grid.sideAt(q.id,at),point:{...at,y}};
    };
    for(const id of this.site.frontier)consider(id);
    for(const r of this.site.rocks)consider(r.id);
    return match??hit;
  }
  state(dig:boolean,channel:boolean,hover:Tile|undefined,signal:RodSignal|undefined):SurveyState{
    const active=dig&&!channel&&this.canGuide();
    const nearStone=active&&this.lookingForStone&&hover?.i===this.site.hotStone&&!this.app.tooFar(hover);
    return {active,rod:active&&this.rod,channel,selected:this.selected,signal,nearStone};
  }
  guide():Waypoint|undefined{
    if(this.rod)return;
    const id=surveyDestination(this.field,this.selected,i=>gap(this.app.position,this.at(i).center));
    if(id===undefined)return;
    const cap=this.site.rocks.find(r=>r.id===id)?.cap;
    const label=this.site.stage==='opening'?'已定泉眼':cap?cap+'纹岩盖':
      this.field.deep&&!this.site.rocks.length?'尺印':'碎石边缘';
    return {point:this.at(id).center,y:this.anchor(id),label};
  }
  select(id?:number,back=false){
    if(this.site.stage!=='choose')return false;
    const caps=this.site.rocks.filter(r=>r.cap).sort((a,b)=>'松竹石'.indexOf(a.cap!)-'松竹石'.indexOf(b.cap!));
    if(!caps.length)return false;
    const i=caps.findIndex(r=>r.id===this.selected);
    const next=id??caps[(i<0?back?caps.length-1:0:(i+(back?-1:1)+caps.length)%caps.length)].id;
    if(!caps.some(r=>r.id===next))return false;
    this.picked=next;
    this.resume();
    return true;
  }
  order(type:'research'|'confirm'|'exclude'|'probe',hover?:Tile):CoastAction|undefined{
    const v=this.view;
    if(type==='research'){
      const tile=v.grid.at(this.app.position);
      return tile&&{tool:'dig',tile,survey:{type}};
    }
    if(type==='probe'){
      const id=this.app.signal(0)?.id;
      if(id===undefined||!this.rod)return;
      return {tool:'dig',tile:this.at(id).id,survey:{type,id,position:{...this.app.position}}};
    }
    if(this.site.stage!=='choose')return;
    const id=type==='confirm'?this.site.marked:this.selected??hover?.i;
    return id===undefined?undefined:{tool:'dig',tile:this.at(id).id,survey:{type,id}};
  }
  completed(action:CoastAction){
    if(action.tool==='erase'&&this.site.stage!=='choose')this.picked=undefined;
    if(action.tool!=='dig'||!action.survey)return;
    const s=action.survey;
    if(s.type==='research')this.equipRod();
    if(s.type==='mark'||s.type==='exclude')this.picked=s.id;
    if(s.type==='probe'||s.type==='confirm'||s.type==='fill'){
      this.picked=undefined;
      this.resume();
    }
  }

  /** Public on-screen state only. Neither a hidden answer nor an unseen
   * deposit is exposed to the page. */
  status(ui:HTMLElement,walking:boolean,guide?:Waypoint){
    const data=ui.dataset,f=this.field;
    data.surveyStage=this.searching?'search':this.site.stage;
    data.surveyCount=String(this.site.rocks.length);
    data.surveyPoints=String(f.points);
    data.surveyUnlocked=String(f.unlocked);
    data.surveySource=String(Number(f.shallow.stage==='flowing')+Number(f.deep?.stage==='flowing'));
    data.surveyMoving=String(walking);
    const tile=guide&&this.view.grid.at(guide.point);
    data.surveyReach=String(!!tile&&!this.app.tooFar(tile));
  }
  sight(ui:HTMLElement,camera:CoastCameraState,hover:Tile|undefined,signal:RodSignal|undefined){
    const d=ui.dataset;
    const put=(key:string,s:string)=>{if(d[key]!==s)d[key]=s;};
    put('sight',String(hover?.i??''));
    put('yaw',camera.yaw.toFixed(5));put('pitch',camera.pitch.toFixed(5));
    put('x',camera.position.x.toFixed(4));put('z',camera.position.z.toFixed(4));
    put('surveyLocked',String(!!signal?.locked));put('surveyBearing',signal?signal.bearing.toFixed(5):'');
  }
}
