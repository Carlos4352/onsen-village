import {diagramClues} from './clues';
import type {IslandGrid} from '../quadGrid';
import {makePuzzle,type SpringPuzzle} from './puzzle';
import {creek} from './stream';
import type {SpringAction,SpringResult,SpringSite,SpringView} from './types';
export type {Cap,RockView,SpringAction,SpringResult,SpringSite,SpringView} from './types';

// 独立首眼练习取《岩盖选择题》的练习赏与《探泉、开泉和第一次营业》的暖雾原水。
const mist={practiceReward:6,temperatureC:41,flowLPerTick:32,depthM:.25} as const;
const ember={practiceReward:6,temperatureC:47,flowLPerTick:18,depthM:.5} as const;
const accept=(message:string):SpringResult=>({ok:true,message});
const reject=(message:string):SpringResult=>({ok:false,message});

/**
 * 潮见岛首眼。只重放成功受理的命令即可重建手记与开泉进度。
 * const game=new SpringDiscovery(grid);
 * game.act({type:'reveal',id:game.snapshot().hotStone});
 */
export class SpringDiscovery {
  readonly #puzzle:SpringPuzzle;
  readonly #exposed=new Set<number>();
  readonly #excluded=new Set<number>();
  #marked?:number;
  #contradiction?:number;
  #firstTry?:boolean;
  #attempts=0;
  #digs=0;
  #confirmed=false;
  #strokes=0;
  #flow?:ReturnType<typeof creek>;

  #partial=false;
  get partial(){return this.#partial?this.#puzzle.hotStone:undefined;}

  constructor(private readonly grid:IslandGrid,private readonly site:SpringSite={},puzzle=makePuzzle(grid),
    private readonly clues=diagramClues) {
    this.#puzzle=puzzle;
  }

  contains(id:number){return this.#puzzle.ids.includes(id);}

  snapshot():SpringView {
    const {ids,hotStone,source,rock,kind}=this.#puzzle;
    const profile=kind==='ember'?ember:mist;
    const rocks=ids.filter(id=>this.#exposed.has(id)).map(id=>rock(id,this.#exposed));
    const frontier=new Set(rocks.flatMap(r=>r.edges));
    if(!this.#exposed.has(hotStone))frontier.add(hotStone);
    const route=this.#flow??(!this.site.manualDrainage&&this.#strokes===2?creek(this.grid,source,this.site):undefined);
    return {
      stage:this.#strokes===3?'flowing':this.#confirmed?'opening':rocks.length===ids.length?'choose':'dig',
      hotStone,total:ids.length,digs:this.#digs,rocks,frontier:[...frontier],
      marked:this.#marked,excluded:[...this.#excluded],contradiction:this.#contradiction,
      firstTry:this.#firstTry,attempts:this.#attempts,
      strokes:this.#strokes,source:this.#confirmed?source:undefined,
      stream:route?[...route.path]:[],outlet:route?{...route.outlet}:undefined,
      streamLengthM:(route?.mm??0)/1000,bank:route?.bank,
      ...profile,reward:this.#strokes===3?profile.practiceReward:0,
    };
  }

  /** ok 表示动作已受理。选错也是有效判断，首判仅结算一次。 */
  act({type,id}:SpringAction):SpringResult {
    if(!Number.isSafeInteger(id))return reject('请对准地块');
    const deep=this.#puzzle.kind==='ember';
    if(this.#strokes===3)return reject(deep?'赤晶泉已经开了':'暖雾泉已经开了');
    if(this.#confirmed)return type==='open'?this.open(id):reject('已经定眼，回到泉盖前继续开泉');
    const view=this.snapshot();
    const here=view.rocks.find(r=>r.id===id);
    if(type==='fill'){
      if(this.partial===id){
        this.#partial=false;
        return accept('已放回表土，尺印仍在');
      }
      if(!here)return reject('只能放回已经揭开的草皮');
      this.#exposed.delete(id);
      this.#marked=undefined;
      this.#contradiction=undefined;
      this.#excluded.delete(id);
      if(id===view.hotStone)return accept(deep?'草皮已放回，尺印仍在':'草皮已放回，热石回到原位');
      return accept(this.clues.restored);
    }
    if(type==='reveal'){
      if(here)return reject(this.clues.exposed);
      if(!view.frontier.includes(id)){
        if(view.rocks.length)return reject(this.clues.outside);
        return reject(deep?'从寻龙尺留下的印记下铲':this.clues.start);
      }
      // 深泉先在尺印下方挖穿两层，再贴着岩层侧边平铲相邻覆土。
      if(deep&&!view.rocks.length&&!this.#partial){
        this.#partial=true;
        this.#digs++;
        return accept('表土下还有一层硬泥，原地再挖一铲');
      }
      this.#partial=false;
      this.#exposed.add(id);
      this.#digs++;
      const next=this.snapshot();
      if(next.stage==='choose')return accept(deep?this.clues.deep:this.clues.compare);
      const found=next.rocks.find(r=>r.id===id)!;
      if(found.cap)return accept('露出'+found.cap+'盖，'+this.clues.next);
      if(found.vent)return accept(this.clues.vent);
      if(found.broken)return accept(this.clues.gap);
      return accept(found.grooves.length?this.clues.trail:this.clues.plain);
    }
    if(view.stage==='dig')return reject(this.clues.covered);
    if(!here?.cap)return reject('请选一块已露出的岩盖');
    if(type==='exclude'){
      this.#contradiction=undefined;
      if(this.#excluded.delete(id))return accept('已撤销划记');
      if(this.#marked===id)this.#marked=undefined;
      this.#excluded.add(id);
      return accept('已划掉'+here.cap+'盖，可随时撤销');
    }
    if(type==='mark'){
      this.#contradiction=undefined;
      if(this.#marked===id){this.#marked=undefined;return accept('已收回木签');}
      this.#excluded.delete(id);
      this.#marked=id;
      return accept('木签插在'+here.cap+'盖上，确认前可以换签');
    }
    if(type!=='confirm'||this.#marked!==id)return reject('请先插签，再单独确认这块盖');
    this.#attempts++;
    const hit=id===this.#puzzle.source;
    this.#firstTry??=hit;
    if(!hit){
      this.#marked=undefined;
      if(deep){
        this.#contradiction=id;
        return accept(here.cap+'盖'+(here.crystal?'有赤晶，涌水却太低':'水涌得高，却没有赤晶')+'，再看看另外两盖');
      }
      this.#contradiction=here.warm?view.rocks.find(r=>r.broken)!.id:id;
      return accept(here.cap+'盖'+(here.warm?this.clues.broken:this.clues.cold)+'。'+this.clues.retry);
    }
    this.#confirmed=true;
    return accept(here.cap+'盖定眼成功。第一铲挑土，露出盖缝');
  }

  private open(id:number):SpringResult {
    if(id!==this.#puzzle.source)return reject('铲尖偏了，回到已定眼的盖上');
    if(!this.#strokes){
      this.#strokes=1;
      return accept('挑开了盖缝里的泥，第二铲撬走卡石');
    }
    if(this.site.manualDrainage){
      this.#strokes++;
      if(this.#strokes===2)return accept('卡石已松，第三铲掀盖。原坑会蓄水，留好出水方向');
      const name=this.#puzzle.kind==='ember'?'赤晶泉':'暖雾泉';
      return accept(name+'开了！旧坑会蓄水，回填多余处，沿低地挖沟通海');
    }
    const route=creek(this.grid,id,this.site);
    if(this.#strokes===1){
      this.#strokes=2;
      return accept(route?'卡石已松，取水岸和入海溪路已标出。第三铲掀盖':'卡石已松，先给入海溪路和取水岸留出空地');
    }
    if(!route)return reject('水路或取水岸被挡住了，清出通路后可以继续掀盖');
    this.#strokes=3;
    this.#flow=route;
    return accept(this.#puzzle.kind==='ember'?'赤晶泉开了！深浅两眼泉都已出水':'暖雾泉开了！练习赏钱 '+mist.practiceReward+' 文');
  }
}
