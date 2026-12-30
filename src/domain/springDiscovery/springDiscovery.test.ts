import {expect,it} from 'vitest';
import {coastConfig} from '../../content/load';
import {islandElevations} from '../coastElevation';
import {coastGrid} from '../dualIsland';
import {crossing,gap} from '../quadGrid';
import {SpringDiscovery,type SpringAction,type SpringView} from './index';

const terrain=(seed:number)=>coastGrid(seed,{...coastConfig.coast.grid,quality:'pole-aware-v1'});
const map=terrain(1);
const example=[183,181,182,46,91,311,184,268,45];
function play(game:SpringDiscovery,type:SpringAction['type'],...ids:number[]){
  for(const id of ids){
    const result=game.act({type,id});
    if(!result.ok)throw Error(type+' '+id+' '+result.message);
  }
  return game.snapshot();
}

it('uses the actual shared edges of the nine-cell example and does not spoil the last break',()=>{
  const game=new SpringDiscovery(map);
  expect(game.snapshot()).toMatchObject({stage:'dig',rocks:[],frontier:[183],digs:0,strokes:0,reward:0});
  // A hidden rock and an unrelated meadow provide exactly the same feedback.
  expect(game.act({type:'reveal',id:91})).toEqual(game.act({type:'reveal',id:map.station.i}));
  const start=play(game,'reveal',183);
  expect(start.rocks).toHaveLength(1);
  expect(start.rocks[0]).toMatchObject({cap:'竹',connection:'unknown',warm:true,grooves:[45]});
  expect(new Set(start.frontier)).toEqual(new Set([45,181]));
  expect(game.act({type:'reveal',id:183}).ok).toBe(false);
  expect(game.snapshot()).toEqual(start);
  const three=play(game,'reveal',181,182,46,91);
  expect(three.rocks.filter(r=>r.cap)).toHaveLength(3);
  expect(game.act({type:'mark',id:91}).ok).toBe(false);
  expect(game.act({type:'confirm',id:91}).ok).toBe(false);
  const last=play(game,'reveal',311,184,268);
  expect(last).toMatchObject({stage:'dig',frontier:[45],attempts:0,source:undefined,stream:[]});
  expect(last.rocks.some(r=>r.broken)).toBe(false);
  expect(last.rocks.find(r=>r.id===183)?.connection).toBe('unknown');
  expect(last.rocks.find(r=>r.id===91)?.connection).toBe('joined');
  const choice=play(game,'reveal',45);
  expect(choice).toMatchObject({stage:'choose',digs:9,marked:undefined,attempts:0,strokes:0,source:undefined});
  expect(choice.rocks.find(r=>r.id===45)?.broken).toBe(true);
  expect(choice.rocks.find(r=>r.id===183)?.connection).toBe('broken');
  expect(choice.rocks.find(r=>r.id===182)).toMatchObject({cap:'石',warm:false,connection:'joined'});
  expect(choice.rocks.find(r=>r.id===91)).toMatchObject({cap:'松',warm:true,connection:'joined'});
  expect(game.act({type:'confirm',id:91}).ok).toBe(false);
  expect(game.act({type:'open',id:91}).ok).toBe(false);
  expect(game.snapshot()).toEqual(choice);
});

it('requires the centre too, handles disconnected work after filling, and replays the same evidence',()=>{
  const game=new SpringDiscovery(map);
  const ring=play(game,'reveal',183,45,181,182,46,91,311,268);
  expect(ring.frontier).toEqual([184]);
  expect(ring.rocks.some(r=>r.vent)).toBe(false);
  expect(ring.rocks.filter(r=>r.cap).every(r=>r.connection==='unknown')).toBe(true);
  const all=play(game,'reveal',184);
  play(game,'mark',91);
  const partial=play(game,'fill',183,45,181,311,46);
  expect(partial.stage).toBe('dig');
  expect(partial.frontier).toContain(183);
  expect(partial.marked).toBeUndefined();
  expect(game.act({type:'confirm',id:91}).ok).toBe(false);
  const again=play(game,'reveal',183,45,181,311,46);
  expect(again).toEqual({...all,digs:14});
  const replay=new SpringDiscovery(map);
  expect(play(replay,'reveal',...example)).toEqual(all);
  // The caller may not mutate the next frame through a previously issued snapshot.
  (again.rocks[0].grooves as number[]).length=0;
  expect(game.snapshot().rocks).toEqual(all.rocks);
});

it('keeps every exposed subset playable, including disconnected islands left by refilling',()=>{
  const game=new SpringDiscovery(map);
  const zone=new Set(example);
  play(game,'reveal',...example);
  for(let mask=0;mask<1<<example.length;mask++){
    const covered=example.filter((_,i)=>!(mask&(1<<i)));
    const view=play(game,'fill',...covered);
    const exposed=new Set(view.rocks.map(r=>r.id));
    const frontier=new Set<number>();
    if(!exposed.has(view.hotStone))frontier.add(view.hotStone);
    for(const rock of view.rocks){
      const edges=map.adjacent(map.cells[rock.id].id).map(t=>t.i).filter(id=>zone.has(id)&&!exposed.has(id));
      expect(new Set(rock.edges)).toEqual(new Set(edges));
      edges.forEach(id=>frontier.add(id));
    }
    expect(view.frontier.length).toBe(frontier.size);
    expect(new Set(view.frontier)).toEqual(frontier);
    expect(view.stage==='choose').toBe(covered.length===0);
    for(let n=0;n<covered.length;n++)play(game,'reveal',game.snapshot().frontier[0]);
  }
});

it('only counts an explicit judgement and lets the learner recover without losing the practice reward',()=>{
  const game=new SpringDiscovery(map);
  const {practiceReward}=play(game,'reveal',...example);
  expect(play(game,'exclude',183).excluded).toEqual([183]);
  expect(play(game,'exclude',183).excluded).toEqual([]);
  expect(play(game,'mark',91,183,183).marked).toBeUndefined();
  expect(play(game,'mark',182,183).attempts).toBe(0);
  expect(game.act({type:'confirm',id:91}).ok).toBe(false);
  expect(game.act({type:'confirm',id:183})).toMatchObject({ok:true,message:expect.stringContaining('槽')});
  expect(game.act({type:'confirm',id:183}).ok).toBe(false);
  expect(game.snapshot()).toMatchObject({stage:'choose',marked:undefined,attempts:1,firstTry:false,source:undefined,contradiction:45});
  expect(play(game,'mark',182).contradiction).toBeUndefined();
  expect(game.act({type:'confirm',id:182}).message).toContain('暖砂外');
  expect(game.snapshot().contradiction).toBe(182);
  expect(play(game,'mark',91).contradiction).toBeUndefined();
  const solved=play(game,'confirm',91);
  expect(solved).toMatchObject({stage:'opening',firstTry:false,attempts:3,strokes:0,digs:9,reward:0,source:91});
  for(const type of ['confirm','fill','mark','reveal','exclude'] as const)
    expect(game.act({type,id:91}).ok).toBe(false);
  expect(game.act({type:'open',id:183}).ok).toBe(false);
  expect(game.snapshot()).toEqual(solved);
  expect(play(game,'open',91)).toMatchObject({strokes:1,stream:[],reward:0});
  const preview=play(game,'open',91);
  expect(preview.stream[0]).toBe(91);
  expect(preview.reward).toBe(0);
  const result=play(game,'open',91);
  expect(result).toMatchObject({stage:'flowing',strokes:3,stream:preview.stream,reward:practiceReward,temperatureC:41,flowLPerTick:32});
  expect(game.act({type:'open',id:91}).ok).toBe(false);
  expect(game.snapshot()).toEqual(result);
});

it('rechecks the dry bank, obstacles and uphill edges before committing the last stroke',()=>{
  let obstructed=false,raised=false,closed=false;
  const game=new SpringDiscovery(map,{
    heightM:id=>raised&&id!==91?1:0,
    blocked:id=>obstructed&&id!==91,
    canWalk:()=>!closed,
  });
  play(game,'reveal',...example);
  play(game,'mark',91);
  play(game,'confirm',91);
  const preview=play(game,'open',91,91);
  expect(preview.stream.length).toBeGreaterThan(1);
  const stalled=()=>{
    expect(game.act({type:'open',id:91}).ok).toBe(false);
    expect(game.snapshot()).toMatchObject({stage:'opening',strokes:2,stream:[],bank:undefined,reward:0,firstTry:true});
  };
  raised=true;stalled();raised=false;
  obstructed=true;stalled();obstructed=false;
  closed=true;stalled();closed=false;
  const opened=play(game,'open',91);
  expect(opened.stream).toEqual(preview.stream);
  expect(opened.reward).toBe(opened.practiceReward);
  raised=true;
  expect(game.snapshot()).toEqual(opened);
});

// Trace only the visible, unbroken grooves. Never ask the generator for its answer.
function readClues(view:SpringView) {
  const vent=view.rocks.find(r=>r.vent)!;
  const seen=new Set([vent.id]);
  for(const id of seen){
    const r=view.rocks.find(x=>x.id===id)!;
    for(const next of r.grooves){
      const n=view.rocks.find(x=>x.id===next)!;
      expect(n.grooves).toContain(id);
      if(!n.broken)seen.add(next);
    }
  }
  const caps=view.rocks.filter(r=>r.cap);
  expect(new Set(caps.map(r=>r.cap)).size).toBe(3);
  expect(caps.filter(r=>r.warm)).toHaveLength(2);
  expect(caps.filter(r=>seen.has(r.id))).toHaveLength(2);
  const matches=caps.filter(r=>r.warm&&seen.has(r.id));
  expect(matches).toHaveLength(1);
  return matches[0];
}

it('produces one independently solvable answer and an accessible, downhill sea outlet on real islands',()=>{
  const names=new Set<string>();
  const count=Number(process.env.SPRING_SEEDS??16);
  let underStone=false,plainStone=false;
  for(let seed=0;seed<count;seed++){
    const grid=terrain(seed),elevation=islandElevations(grid);
    const game=new SpringDiscovery(grid,{heightM:id=>elevation[id]});
    const adjacent=(id:number)=>grid.adjacent(grid.cells[id].id).map(t=>t.i);
    const area=new Set(grid.survey.map(t=>t.i));
    let view=game.snapshot();
    for(let turn=0;turn<area.size;turn++){
      const seen=new Set(view.rocks.map(r=>r.id));
      const expected=new Set(turn===0?[view.hotStone]:[...seen].flatMap(adjacent).filter(i=>area.has(i)&&!seen.has(i)));
      expect(new Set(view.frontier)).toEqual(expected);
      expect(view.frontier.length).toBe(expected.size);
      expect(view.stage).toBe('dig');
      const next=view.frontier[turn%view.frontier.length];
      view=play(game,'reveal',next);
    }
    expect(view.stage).toBe('choose');
    const answer=readClues(view);
    names.add(answer.cap!);
    underStone||=answer.id===view.hotStone;
    plainStone||=!view.rocks.find(r=>r.id===view.hotStone)!.cap;
    play(game,'mark',answer.id);
    expect(play(game,'confirm',answer.id).firstTry).toBe(true);
    const result=play(game,'open',answer.id,answer.id,answer.id);
    const {stream,outlet,bank}=result;
    expect(stream[0]).toBe(answer.id);
    expect(new Set(stream).size).toBe(stream.length);
    expect(stream).not.toContain(grid.station.i);
    expect(stream).not.toContain(bank);
    expect(adjacent(answer.id)).toContain(bank);
    expect(grid.stroke(grid.station,grid.cells[bank!].id,t=>!stream.includes(t.i)).length).toBeGreaterThan(0);
    const end=grid.cells[stream.at(-1)!];
    expect(end.sides.some((t,i)=>!t&&gap(crossing(end,i),outlet!)<1e-9)).toBe(true);
    const mm=(n:number)=>Math.round(n*1000);
    let length=mm(gap(end.center,outlet!));
    for(let i=1;i<stream.length;i++){
      const q=grid.cells[stream[i-1]],next=grid.cells[stream[i]];
      const side=q.sides.findIndex(t=>t?.i===next.id.i);
      expect(side).toBeGreaterThanOrEqual(0);
      expect(elevation[next.id.i]).toBeLessThanOrEqual(elevation[q.id.i]);
      const p=crossing(q,side);
      length+=mm(gap(q.center,p))+mm(gap(next.center,p));
    }
    expect(result.streamLengthM).toBe(length/1000);
  }
  if(count>=16)expect(names.size).toBe(3);
  if(count>=100)expect(underStone&&plainStone).toBe(true);
},120000);
