import {canCross,islandRelief} from '../coastElevation';
import {gap,type IslandGrid} from '../quadGrid';
import type {Vec2} from '../types';
import {soilClues} from './clues';
import {SpringDiscovery} from './index';
import {deepDeposit} from './deep';
import {makePuzzle} from './puzzle';
import type {SpringAction,SpringResult,SpringSite,SpringView} from './types';
export type {Cap,RockView,SpringAction,SpringResult,SpringSite,SpringView} from './types';

export type FieldAction=SpringAction|{type:'research'}|{type:'probe';id:number;position:Vec2};
export interface FieldView {
  readonly shallow:SpringView;
  readonly points:number;
  readonly unlocked:boolean;
  /** 探定之前不公开深泉和入口。探定后 deep.hotStone 只是首挖点，不画热石。 */
  readonly probed?:number;
  readonly deep?:SpringView;
  /** 深泉第一格只挖了一层表土时的格号，坑深 0.25 米，第二铲才露岩。 */
  readonly partial?:number;
}
export interface RodSignal {
  readonly bearing:number; // [-π, π] 弧度，正数向右
  readonly strength:number; // [0, 1]，未解锁或已探定为 0
  readonly locked:boolean;
  readonly id?:number; // 仅锁定时可交给 probe
}

const reject=(message:string):SpringResult=>({ok:false,message});
const lockRange=1.8;

/**
 * 两眼共享本岛地形，先开暖雾，再研究寻龙尺。操作者位置由现场会话传入。
 * const field = new SpringField(grid);
 * field.act({type:'reveal',id:field.snapshot().shallow.hotStone});
 */
export class SpringField {
  readonly #shallow:SpringDiscovery;
  readonly #site:SpringSite;
  #buried?:{game:SpringDiscovery;entry:number;source:number;ids:readonly number[];canProbe:(position:Vec2)=>boolean};
  #probed=false;
  #researched=false;

  constructor(private readonly grid:IslandGrid,site:SpringSite={}){
    const relief=islandRelief(grid);
    this.#site={
      heightM:id=>relief.elevations[id],
      ramp:id=>!!relief.ramps[id],
      // 站台不能开挖，但取水路线以站台为起点。
      canWalk:id=>id===grid.station.i||!site.blocked?.(id),
      canCross:(a,b)=>canCross(relief,grid.cells[a].id,grid.cells[b].id),
      ...site,
    };
    this.#shallow=new SpringDiscovery(grid,this.#site,makePuzzle(grid,site.canHost),soilClues);
  }

  /** 只用来裁决铲子落点，寻龙尺定位之前不查询深层矿床。 */
  inDeposit(id:number){
    return (this.#probed?this.#buried!.game:this.#shallow).contains(id);
  }

  /** Blueprint changes may cover an undetected deposit. Never reject
   * ordinary work for a hidden reason, and never move a located deposit. */
  refreshSite(){
    if(!this.#researched||this.#probed)return;
    const bed=this.#buried;
    if(bed&&!bed.ids.some(i=>this.#site.blocked?.(i)||this.#site.excavated?.(i))&&
        this.#site.canHost?.(bed.source,bed.ids)!==false)return;
    this.locate(this.#shallow.snapshot());
  }

  private locate(shallow:SpringView){
    const found=deepDeposit(this.grid,this.#site,shallow);
    if(!found){this.#buried=undefined;return;}
    const {puzzle,site,canProbe}=found;
    this.#buried={game:new SpringDiscovery(this.grid,site,puzzle,soilClues),entry:puzzle.hotStone,source:puzzle.source,ids:puzzle.ids,canProbe};
  }

  snapshot():FieldView {
    const shallow=this.#shallow.snapshot();
    const unlocked=this.#researched;
    const next=this.#probed?this.#buried:undefined;
    return {
      shallow,unlocked,points:!unlocked&&shallow.stage==='flowing'?1:0,
      probed:next?.entry,deep:next?.game.snapshot(),partial:next?.game.partial,
    };
  }

  /** 给植被留出已知操作区，未探定时不能从草木分布读出第二片岩床。 */
  reserved():readonly number[]{
    const {shallow,deep}=this.snapshot();
    const open=(v:SpringView)=>v.stage==='flowing'?(this.#site.manualDrainage?[v.source!]:[...v.stream,v.bank!]):
      [...new Set([v.hotStone,...v.rocks.map(r=>r.id)])];
    return [...open(shallow),...(deep?open(deep):[])];
  }

  /** 只提示到深层入口的相对方向。对准哪块盖由出土的晶簇和涌水决定。 */
  signal(position:Vec2,yaw:number):RodSignal {
    if(!this.#buried||this.#probed||!Number.isFinite(position?.x)||!Number.isFinite(position?.z)||!Number.isFinite(yaw))
      return {bearing:0,strength:0,locked:false};
    const {entry}=this.#buried,target=this.grid.cells[entry].center;
    const distance=gap(target,position);
    const turn=Math.atan2(target.x-position.x,position.z-target.z)-yaw;
    const bearing=distance<1e-6?0:Math.atan2(Math.sin(turn),Math.cos(turn));
    const strength=1/(1+distance/3);
    return distance<=lockRange&&this.#buried.canProbe(position)?
      {bearing,strength:1,locked:true,id:entry}:{bearing,strength,locked:false};
  }

  act(action:FieldAction):SpringResult {
    if(action.type==='research'){
      if(this.#researched)return reject('寻龙尺已解锁');
      const shallow=this.#shallow.snapshot();
      if(shallow.stage!=='flowing')return reject('先打开暖雾泉，获得 1 点研究点');
      this.locate(shallow);
      if(!this.#buried)return reject(this.#site.manualDrainage?'没有足够的平地探测深泉，请先清出一片空地':'没有能同时留出取水岸和溪道的深层岩床');
      this.#researched=true;
      return {ok:true,message:'寻龙尺已解锁，顺着尺尖寻找深层泉脉'};
    }
    if(action.type==='probe'){
      if(!this.#buried)return reject(this.#researched?'没有足够的平地探测深泉，请先清出一片空地':'请先解锁寻龙尺');
      if(this.#probed)return reject('已定下尺印，换铲揭土');
      const {id,locked}=this.signal(action.position,0);
      if(!locked||action.id!==id)return reject('还没探到，顺着尺尖再走近些');
      this.#probed=true;
      return {ok:true,message:'深层泉脉已定位，换铲在尺印处连挖两铲'};
    }
    if(this.#buried)return this.#probed?this.#buried.game.act(action):reject('拿起寻龙尺，先探定深层泉脉');
    const result=this.#shallow.act(action);
    if(result.ok&&action.type==='open'&&this.#shallow.snapshot().stage==='flowing')
      return {ok:true,message:this.#site.manualDrainage?'暖雾泉开了！研究点 +1 · 原坑会蓄水，回填多余处，自己挖沟通海':'暖雾泉开了！获得 1 点研究点，去解锁寻龙尺'};
    return result;
  }
}
