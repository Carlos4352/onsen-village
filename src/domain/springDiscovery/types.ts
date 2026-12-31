import type {Vec2} from '../types';

/** 地块编号均为潮见岛对偶地块 {i:id, j:0} 中的 i。 */
export type Cap = '松' | '竹' | '石';
export type SpringAction = Readonly<{
  type: 'reveal' | 'fill' | 'mark' | 'exclude' | 'confirm' | 'open';
  id: number;
}>;
export type SpringResult = Readonly<{ok:boolean; message:string}>;

/** 仅含这格已露出的物证。沿槽未见全程时，不能断言槽断了。 */
export interface RockView {
  readonly id:number;
  readonly cap?:Cap;
  readonly warm:boolean;
  /** 仅深泉已揭开的盖有这两项。 */
  readonly crystal?:boolean;
  readonly highJet?:boolean;
  readonly vent:boolean;
  readonly edges:readonly number[];   // 坑底白岩伸入哪些尚有覆土的邻格
  readonly grooves:readonly number[]; // 本格中心至共边的槽，断口格在中心留白
  readonly broken:boolean;
  readonly connection?:'unknown' | 'broken' | 'joined';
}

export interface SpringView {
  readonly stage:'dig' | 'choose' | 'opening' | 'flowing';
  readonly hotStone:number;
  readonly total:number;
  readonly digs:number;
  readonly depthM:number;
  readonly rocks:readonly RockView[]; // 开泉后保留拓印
  readonly frontier:readonly number[];
  readonly marked?:number;
  readonly excluded:readonly number[];
  /** 定眼选错时指向已见的矛盾处。换签、划记或回填时清除。 */
  readonly contradiction?:number;
  readonly firstTry?:boolean;
  readonly attempts:number;
  readonly strokes:number;
  readonly source?:number;
  readonly stream:readonly number[]; // 含起点与临海陆格，第二铲后才公开
  readonly outlet?:Vec2;
  readonly streamLengthM:number;
  readonly bank?:number;
  readonly practiceReward:number;
  readonly reward:number;
  readonly temperatureC:number;
  readonly flowLPerTick:number;
}

/** 查询临时草皮恢复后的地面，未传时采用平坦、无设施的独立试题。 */
export interface SpringSite {
  /** 现场版保留原坑，水道由玩家挖掘。图解版仍可预演溪路。 */
  readonly manualDrainage?:boolean;
  /** 经营局有已砌的泉池和远池。可沿通路绕到深层入口。 */
  readonly settlement?:boolean;
  /** 经营局优先选在岩床揭完后仍有可接梯干岸的泉盖。 */
  readonly canHost?:(id:number,bed:readonly number[])=>boolean;
  readonly heightM?:(id:number)=>number;
  readonly blocked?:(id:number)=>boolean;
  /** 生成深层岩床时，绕开玩家已经挖出的沟。 */
  readonly excavated?:(id:number)=>boolean;
  readonly canWalk?:(id:number)=>boolean;
  readonly ramp?:(id:number)=>boolean;
  readonly canCross?:(from:number,to:number)=>boolean;
  /** 新溪路不得截断已开放取水岸到站台的步行路线。 */
  readonly protectedBank?:number;
}
