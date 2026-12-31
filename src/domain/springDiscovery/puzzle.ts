import type {IslandGrid} from '../quadGrid';
import {variation} from '../tilemap';
import type {Cap,RockView,SpringSite} from './types';

type Branch = readonly number[]; // 从气孔出发，省略公共起点
interface Layout {
  vent:number;
  broken:Branch;
  cold:Branch;
  spring:Branch;
}

// 《先修出整片围岩，再认泉眼》地图 1 原题。只对匹配的真实地块使用这张布置。
const workedExample:Layout={vent:184,broken:[45,183],cold:[181,182],spring:[311,91]};
const workedCells=[183,181,182,45,184,46,268,311,91];

function branches(adjacent:Map<number,number[]>,viable?:(id:number)=>boolean) {
  // 三条槽只在气孔相接。优先在每条槽中间各留一格，让断口能换位置。
  const layouts:{vent:number;arms:Branch[]}[]=[];
  let best=0;
  for(const [vent,near] of adjacent){
    if(near.length<3)continue;
    const used=new Set([vent]);
    const arms:Branch[]=[];
    function add(start:number){
      if(arms.length===3){
        const count=used.size;
        if(count<5||count<best)return; // 至少一条槽能在中间留断口
        // The broken clue needs an intermediate segment. Reserve a
        // different arm for the vent where a landing can actually fit.
        if(viable&&!arms.some(a=>viable(a.at(-1)!)&&arms.some(b=>a!==b&&b.length>1)))return;
        if(count>best){layouts.length=0;best=count;}
        layouts.push({vent,arms:[...arms]});
        return;
      }
      for(let n=start;n<near.length;n++){
        const id=near[n];
        if(used.has(id))continue;
        used.add(id);
        for(const end of adjacent.get(id)!){
          if(used.has(end))continue;
          used.add(end);arms.push([id,end]);
          add(n+1);
          arms.pop();used.delete(end);
        }
        arms.push([id]);add(n+1);arms.pop();
        used.delete(id);
      }
    }
    add(0);
  }
  return layouts;
}

function layout(adjacent:Map<number,number[]>,draw:(name:string,n:number)=>number,viable?:(id:number)=>boolean):Layout {
  const choices=branches(adjacent,viable);
  if(!choices.length&&viable)return layout(adjacent,draw);
  if(!choices.length)throw Error('探泉区需要一个能分出三条水槽的气孔');
  const {vent,arms}=choices[draw('layout',choices.length)];
  const long=arms.filter(a=>a.length>1&&(!viable||arms.some(b=>b!==a&&viable(b.at(-1)!))));
  const broken=long[draw('break',long.length)];
  const others=arms.filter(a=>a!==broken);
  let i=draw('spring',2);
  if(viable&&!viable(others[i].at(-1)!))i=1-i;
  return {vent,broken,cold:others[1-i],spring:others[i]};
}

export interface SpringPuzzle {
  readonly kind:'mist'|'ember';
  readonly ids:readonly number[];
  readonly hotStone:number;
  readonly source:number;
  rock(id:number,exposed:ReadonlySet<number>):RockView;
}

export function makePuzzle(grid:IslandGrid,canHost?:SpringSite['canHost']):SpringPuzzle {
  if(!grid.primal)throw Error('揭土探泉需要潮见岛对偶地块');
  const ids=grid.survey.map(t=>t.i);
  const adjacent=new Map(grid.survey.map(t=>[t.i,grid.adjacent(t).map(n=>n.i).filter(n=>ids.includes(n))]));
  // 独立命名的抽取避免盖位、开挖次序或其他随机表现影响热石。
  const draw=(name:string,n:number)=>Math.floor(variation(grid.seed,'mist/1/'+name)/0x100000000*n);
  const example=grid.seed===1&&ids.length===workedCells.length&&workedCells.every(id=>adjacent.has(id));
  let chosen=example?workedExample:layout(adjacent,draw);
  if(canHost&&!canHost(chosen.spring.at(-1)!,ids)){
    const dry=new Set(ids.filter(id=>canHost(id,ids)));
    chosen=layout(adjacent,draw,id=>dry.has(id));
  }
  const {vent,broken,cold,spring}=chosen;
  const names:Cap[]=['竹','石','松'];
  if(!example)for(let i=names.length-1;i>0;i--){
    const j=draw('name/'+i,i+1);
    [names[i],names[j]]=[names[j],names[i]];
  }
  const hotStone=example?183:ids[draw('stone',ids.length)];
  const grooves=new Map(ids.map(id=>[id,[] as number[]]));
  const covers=new Map<number,{name:Cap;path:Branch}>();
  [broken,cold,spring].forEach((path,index)=>{
    let from=vent;
    for(const to of path){
      if(!adjacent.get(from)?.includes(to))throw Error('槽路必须通过共边');
      grooves.get(from)!.push(to);
      grooves.get(to)!.push(from);
      from=to;
    }
    covers.set(from,{name:names[index],path});
  });

  const source=spring.at(-1)!;
  const warm=new Set(chosen===workedExample?[183,45,268,311,91]:grid.stroke(
    {i:source,j:0},{i:broken.at(-1)!,j:0},t=>adjacent.has(t.i)&&t.i!==cold.at(-1)
  ).map(t=>t.i));
  if(!warm.has(source)||!warm.has(broken.at(-1)!)||warm.has(cold.at(-1)!))throw Error('暖砂带布置错误');

  /** 只把已揭开的证据传给手记。未揭的槽段即使夹在两个已露端点之间也仍是未知。 */
  function rock(id:number,exposed:ReadonlySet<number>):RockView {
    const cap=covers.get(id);
    const complete=cap&&exposed.has(vent)&&cap.path.every(p=>exposed.has(p));
    return {
      id,cap:cap?.name,vent:id===vent,warm:warm.has(id),
      edges:adjacent.get(id)!.filter(n=>!exposed.has(n)),
      grooves:[...grooves.get(id)!],broken:id===broken[0],
      connection:!cap?undefined:!complete?'unknown':cap.path===broken?'broken':'joined',
    };
  }
  return {kind:'mist',ids,hotStone,source,rock};
}
