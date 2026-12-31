import type {BathState} from './bath';
import {patchCount,type DirtPatch,type MaintenanceRules} from './coastStains';
export {patchCount,type DirtPatch,type MaintenanceRules} from './coastStains';
import {err,ok} from './types';
import type {BathAccess} from './coastWashFloor';

export type CareOp='open'|'close'|'drain'|'pause'|'enter'|'walkIn'|'scrub'|'exit'|'seal';
export type CareStage='filling'|'serving'|'closed'|'draining'|'paused'|'dry';
export interface BathConditions {
  busy:boolean;
  route:boolean;
  minimum:number;
  access?:BathAccess;
  actual:number;
  reserved:number;
  temperature?:number;
  doubleBrush?:boolean;
  longBrush?:boolean;
  inbound?:boolean;
  pumping?:boolean;
}

/** The drain never changes dirt. A completed patch removes exactly its
 * original share, even after leaving and returning to the same dry bath. */
export class BathCare {
  stage:CareStage='filling';
  inside=false;
  private round=0;
  private load=0;
  private stains:readonly DirtPatch[]=[];
  constructor(private readonly rules:MaintenanceRules){}
  get serving(){return this.stage==='serving';}
  get working(){return this.stage==='draining'||this.stage==='paused'||this.stage==='dry';}
  get drainOpen(){return this.stage==='draining'||this.stage==='dry';}
  get unwashed(){return this.stains.some(p=>p.layers>0);}
  get inletOpen(){return this.stage==='filling'||this.serving;}
  get fillError(){
    if(this.inside)return '店主还在池中，先走上岸';
    if(this.unwashed)return '污迹还没刷净，不能补水';
    if(this.drainOpen)return '排栓还开着，不能补水';
    if(!this.inletOpen)return '进水已关，按 8 到梯前继续检修';
  }
  red(actual:number){return actual>=this.rules.stopDirt;}
  private openError(bath:BathState,c:BathConditions){
    if(this.serving)return '本池已开门';
    if(!this.inletOpen)return '先结束检修，关栓开进水';
    if(this.red(c.actual)||this.unwashed)return '红牌未解除，请排空后下池刷洗';
    if(!c.access)return '需要可下池的木梯或石阶';
    if(bath.volumeL<c.minimum)return '还差 '+Math.ceil(c.minimum-bath.volumeL)+' 升，'+(c.pumping?'管道补水中':'按 3 提水');
    const t=c.temperature??this.rules.springTemperatureC;
    if(t<this.rules.minTemperatureC-1e-9||t>this.rules.maxTemperatureC+1e-9)return '水温需在 '+this.rules.minTemperatureC+'–'+this.rules.maxTemperatureC+' ℃';
    if(!c.route)return '请从站台铺路到本池梯口';
  }
  view(bath:BathState,c:BathConditions){
    const red=this.red(c.actual)||(this.unwashed&&this.red(this.load));
    const plate=red?'red':!this.serving?'closed':c.actual>=this.rules.warnDirt?'yellow':'open';
    const next:CareOp=this.inside?(this.unwashed?'scrub':'exit'):
      this.serving?'close':this.stage==='filling'?'open':
      this.stage==='draining'?'pause':this.stage==='dry'?(this.unwashed?'enter':'seal'):'drain';
    const alternative:CareOp|undefined=this.inside&&this.unwashed?'exit':
      this.stage==='filling'&&bath.volumeL?'close':
      (this.stage==='closed'||this.stage==='paused')&&!red&&!c.busy?'seal':undefined;
    return {
      stage:this.stage,round:this.round,plate,actual:c.actual,reserved:c.reserved,
      stopDirt:this.rules.stopDirt,full:c.reserved>=this.rules.stopDirt,
      temperature:bath.volumeL?c.temperature??this.rules.springTemperatureC:undefined,
      drainOpen:this.drainOpen,inletOpen:this.inletOpen,inside:this.inside,
      fillError:this.fillError??(c.inbound?'有灵客已动身或在浴，不能补水':undefined),
      patches:this.stains,remaining:this.stains.filter(p=>p.layers>0).length,
      doubleBrush:!!c.doubleBrush,foot:c.access?.foot,
      floor:this.inside&&c.access?c.longBrush?{...c.access.floor,reach:2.2}:c.access.floor:undefined,
      next,alternative,reason:next==='scrub'?undefined:this.check(next,bath,c),
    } as const;
  }
  check(op:CareOp|undefined,b:BathState,c:BathConditions,patch?:number):string|undefined {
    if(op!=='scrub'&&patch!==undefined)return '只有刷洗可指定污迹';
    if(this.inside&&op!=='scrub'&&op!=='exit')return '请先走上岸';
    switch(op){
      case 'open':return this.openError(b,c);
      case 'close':
        if(!this.serving&&this.stage!=='filling')return '本池已谢客';
        if(!this.serving&&!b.volumeL)return '池里没有水';
        return;
      case 'drain':
        if(this.stage!=='closed'&&this.stage!=='paused')return '先给这口池谢客、关进水';
        if(c.busy)return '等这口池的灵客全部回站再开栓';
        if(!c.access)return '请先留出梯口和检修站位';
        if(!b.volumeL)return '池水已经排空';
        return;
      case 'pause':return this.stage==='draining'?undefined:'排栓未在排水';
      case 'walkIn':
        if(!c.access)return '本池缺少安全的上岸位置';
        if(this.stage==='draining'||this.stage==='paused')return '排水尚未结束，等池水排空再下池';
        return;
      case 'enter':
        if(b.volumeL>0)return '还剩 '+b.volumeL+' 升，排到 0 升才能下池';
        if(this.stage!=='dry'||!c.access||c.busy)return '请在排空后从本池梯口下池';
        if(!this.unwashed)return '没有污迹，直接关栓补水';
        return;
      case 'scrub':
        if(!this.inside||b.volumeL||this.stage!=='dry')return '不能在岸上刷，排空后从梯口下池';
        if(!this.stains.some(s=>s.id===patch&&s.layers>0))return '请对准还没刷净的污迹';
        return;
      case 'exit':return this.inside?undefined:'你已在岸上';
      case 'seal':
        if(this.unwashed)return '还有污迹没刷净，不能开进水';
        if(this.red(c.actual))return '红牌池必须排空刷净';
        if(this.stage==='draining')return '先暂停排水';
        if(this.inletOpen||c.busy)return '检修尚未结束';
        return;
      default:return '请对准本池梯口操作';
    }
  }
  act(op:CareOp|undefined,b:BathState,c:BathConditions,patch?:number){
    const reason=this.check(op,b,c,patch);
    if(reason||!op)return err(reason??'未选择检修操作');
    switch(op){
      case 'open':this.stage='serving';return ok('已翻牌开门 · 本池可接客');
      case 'close':this.stage='closed';return ok(c.busy?'已谢客、关进水 · 等灵客回站':'已谢客、关进水 · 可开栓排水');
      case 'drain':this.stage='draining';return ok('排栓已开 · 每步排 '+this.rules.drainLPerTick+' 升');
      case 'pause':this.stage='paused';return ok('暂停排水 · 还剩 '+b.volumeL+' 升');
      case 'walkIn':this.inside=true;return ok(b.volumeL?'走进温泉 · 沿平岸走出':'走入池底 · 沿平岸走出');
      case 'enter':this.inside=true;return ok('已下池 · R 对准污迹，左键拖刷或 F 辅助一笔');
      case 'exit':this.inside=false;return ok(this.unwashed?'已上岸 · 保留刷洗进度':
        this.drainOpen?'已上岸 · 关栓后再提水':'已上岸');
      case 'seal':
        this.stage='filling';this.stains=[];this.load=0;
        return ok('排栓已关、进水已开 · 按 3 提水，达线后用 8 翻牌');
      case 'scrub':{
        this.stains=this.stains.map(s=>s.id===patch?{...s,layers:c.doubleBrush?0:s.layers-1}:s);
        const spot=this.stains.find(s=>s.id===patch)!;
        if(spot.layers)return ok(spot.label+' · 还要刷 '+spot.layers+' 笔');
        const left=this.stains.filter(s=>s.layers>0);
        b.dirtyLoad=this.load*left.length/this.stains.length;
        return ok(!left.length?'全池已刷净 · 回到梯边，按 F 上岸':
          left.length===1?'最后一片 · '+left[0].label:spot.label+'已刷净 · 还剩 '+left.length+' 片');
      }
    }
  }
  stop(){this.stage='closed';}
  step(b:BathState,access:BathAccess|undefined,baseY:number){
    if(this.stage!=='draining')return 0;
    if(!access)throw Error('排水时缺少检修梯');
    const amount=Math.min(b.volumeL,this.rules.drainLPerTick);
    b.volumeL-=amount;
    if(!b.volumeL){
      this.stage='dry';this.round++;
      this.load=b.dirtyLoad;
      const count=patchCount(b.areaM2,this.load,this.rules);
      this.stains=access.spots.slice(0,count).map((s,id)=>({...s,id,y:s.y+baseY,layers:this.rules.strokesPerPatch}));
    }
    return amount;
  }
}
export type MaintenanceView=ReturnType<BathCare['view']>;
