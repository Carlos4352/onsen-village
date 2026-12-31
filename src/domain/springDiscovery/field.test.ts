import {expect,it} from 'vitest';
import {terraceConfig} from '../../content/load';
import {canCross,islandRelief} from '../coastElevation';
import {coastGrid} from '../dualIsland';
import {crossing,gap,type IslandGrid} from '../quadGrid';
import {SpringField,type FieldAction,type RockView,type SpringView} from './field';

const terrain=(seed:number)=>coastGrid(seed,terraceConfig.coast.grid);
const map=terrain(1);
const idle={bearing:0,strength:0,locked:false};

function act(field:SpringField,action:FieldAction){
  const result=field.act(action);
  if(!result.ok)throw Error(JSON.stringify(action)+' '+result.message);
  return result;
}

function uncover(field:SpringField,key:'shallow'|'deep'){
  let view=field.snapshot()[key]!;
  for(let i=0;view.stage==='dig'&&i<=view.total;i++){
    act(field,{type:'reveal',id:view.frontier[0]});
    view=field.snapshot()[key]!;
  }
  expect(view.stage).toBe('choose');
  return view;
}

function open(field:SpringField,id:number){
  for(const type of ['mark','confirm','open','open','open'] as const)act(field,{type,id});
}

function first(field:SpringField){
  const rocks=uncover(field,'shallow').rocks;
  open(field,rocks.find(r=>r.cap&&r.warm&&r.connection==='joined')!.id);
  return field.snapshot().shallow;
}

// 只读寻龙尺和已露出的岩面，测试也不向出题器取入口或答案。
function locate(field:SpringField,grid:IslandGrid){
  act(field,{type:'research'});
  return grid.cells.find(c=>field.signal(c.center,0).id===c.id.i)!;
}

function probe(field:SpringField,grid:IslandGrid){
  const {id,center}=locate(field,grid);
  act(field,{type:'probe',position:center,id:id.i});
  return id.i;
}

function readDeep(view:SpringView){
  const lids=view.rocks.filter(r=>r.cap);
  expect(new Set(lids.map(r=>r.cap)).size).toBe(3);
  expect(lids.filter(r=>r.crystal)).toHaveLength(2);
  expect(lids.filter(r=>r.highJet)).toHaveLength(2);
  expect(view.rocks.every(r=>!r.warm&&!r.grooves.length&&!r.broken&&!r.vent&&!r.connection)).toBe(true);
  const answer=lids.filter(r=>r.crystal&&r.highJet);
  expect(answer).toHaveLength(1);
  return answer[0];
}

it('earns one research point on the third stroke and reveals no second site before a close probe',()=>{
  let blocked=false;
  const f=new SpringField(map,{blocked:()=>blocked});
  const here=map.center(map.station);
  expect(f.snapshot()).toMatchObject({points:0,unlocked:false,deep:undefined});
  expect(f.signal(here,0)).toEqual(idle);
  expect(f.act({type:'research'}).ok).toBe(false);
  expect(f.act({type:'probe',position:here,id:map.station.i}).ok).toBe(false);
  const answer=uncover(f,'shallow').rocks.find(r=>r.cap&&r.warm&&r.connection==='joined')!;
  for(const type of ['mark','confirm','open','open'] as const)act(f,{type,id:answer.id});
  expect(f.snapshot().points).toBe(0);
  expect(f.act({type:'research'}).ok).toBe(false);
  expect(act(f,{type:'open',id:answer.id}).message).toContain('1 点研究点');
  expect(f.act({type:'open',id:answer.id}).ok).toBe(false);
  const before=f.snapshot(),reserved=f.reserved();
  expect(before).toMatchObject({points:1,unlocked:false,probed:undefined});
  blocked=true;
  expect(f.act({type:'research'}).ok).toBe(false);
  expect(f.snapshot()).toEqual(before);
  blocked=false;
  const {id,center}=locate(f,map);
  const searching=f.snapshot();
  expect(searching).toMatchObject({points:0,unlocked:true,deep:undefined,probed:undefined});
  expect(f.reserved()).toEqual(reserved);
  expect(f.act({type:'research'}).ok).toBe(false);
  expect(f.act({type:'reveal',id:id.i})).toEqual(f.act({type:'reveal',id:map.station.i}));
  const far=map.cells[before.shallow.bank!].center;
  expect(f.signal(far,0)).not.toHaveProperty('id');
  expect(f.signal(far,0).strength).toBeGreaterThan(0);
  expect(f.signal({x:NaN,z:1},0)).toEqual(idle);
  expect(f.signal({x:center.x-4,z:center.z},0).bearing).toBeCloseTo(Math.PI/2);
  expect(f.signal({x:center.x+4,z:center.z},Math.PI*2).bearing).toBeCloseTo(-Math.PI/2);
  expect(f.signal({x:center.x,z:center.z+4},0).bearing).toBeCloseTo(0);
  expect(f.signal(center,0)).toEqual({bearing:0,strength:1,locked:true,id:id.i});
  expect(f.act({type:'probe',id:id.i,position:far}).ok).toBe(false);
  expect(f.act({type:'probe',id:map.station.i,position:center}).ok).toBe(false);
  expect(f.snapshot()).toEqual(searching);
  act(f,{type:'probe',id:id.i,position:center});
  expect(f.act({type:'probe',id:id.i,position:center}).ok).toBe(false);
  expect(f.signal(center,0)).toEqual(idle);
  expect(f.snapshot()).toMatchObject({probed:id.i,deep:{stage:'dig',frontier:[id.i],rocks:[],source:undefined}});
});

it('cuts through two layers at the rod mark, then follows the white edges and judges two independent clues',()=>{
  const f=new SpringField(map);
  const shallow=first(f),entry=probe(f,map);
  expect(f.act({type:'reveal',id:shallow.hotStone}).ok).toBe(false);
  act(f,{type:'reveal',id:entry});
  expect(f.snapshot()).toMatchObject({partial:entry,deep:{frontier:[entry],digs:1,rocks:[]}});
  expect(f.act({type:'reveal',id:map.station.i}).ok).toBe(false);
  act(f,{type:'fill',id:entry});
  expect(f.snapshot().partial).toBeUndefined();
  act(f,{type:'reveal',id:entry});
  act(f,{type:'reveal',id:entry});
  expect(f.snapshot()).toMatchObject({partial:undefined,deep:{digs:3,depthM:.5,rocks:[{id:entry}]}});
  const view=uncover(f,'deep'),answer=readDeep(view);
  expect(view).toMatchObject({digs:11,attempts:0,strokes:0,source:undefined,stream:[]});
  expect(f.act({type:'confirm',id:answer.id}).ok).toBe(false);
  expect(f.act({type:'open',id:answer.id}).ok).toBe(false);
  for(const r of view.rocks.filter(r=>r.cap&&r!==answer)){
    act(f,{type:'mark',id:r.id});
    expect(act(f,{type:'confirm',id:r.id}).message).toContain(r.crystal?'涌水却太低':'没有赤晶');
    expect(f.snapshot().deep).toMatchObject({contradiction:r.id,firstTry:false,source:undefined,marked:undefined});
  }
  open(f,answer.id);
  const done=f.snapshot();
  expect(done.shallow).toEqual(shallow);
  expect(done.deep).toMatchObject({attempts:3,firstTry:false,stage:'flowing',strokes:3,source:answer.id});
  expect(f.act({type:'open',id:answer.id}).ok).toBe(false);
  (done.deep!.rocks as RockView[]).length=0;
  (done.shallow.stream as number[]).length=0;
  expect(f.snapshot().deep!.rocks).toEqual(view.rocks);
  expect(f.snapshot().shallow).toEqual(shallow);
});

it('rechecks both banks when the second lid lifts and keeps the opening progress on failure',()=>{
  let closed:number|undefined;
  const f=new SpringField(map,{canWalk:id=>id!==closed});
  const shallow=first(f);
  probe(f,map);
  const {id}=readDeep(uncover(f,'deep'));
  for(const type of ['mark','confirm','open','open'] as const)act(f,{type,id});
  const preview=f.snapshot().deep!;
  expect(preview.stream[0]).toBe(id);
  closed=shallow.bank;
  expect(f.act({type:'open',id}).ok).toBe(false);
  expect(f.snapshot().deep).toMatchObject({strokes:2,stage:'opening',stream:[],reward:0});
  closed=undefined;
  act(f,{type:'open',id});
  expect(f.snapshot().deep).toMatchObject({strokes:3,stage:'flowing',stream:preview.stream,bank:preview.bank});
});

it('points straight across the lawn from beside the lids, even with a ramp near the old sightline',()=>{
  for(const seed of [1,183]){
    const grid=terrain(seed),f=new SpringField(grid),relief=islandRelief(grid);
    const shallow=first(f),entry=locate(f,grid);
    const starts=new Set(shallow.rocks.map(r=>r.id));
    for(const {id,cap} of shallow.rocks){
      if(cap&&(seed===1||id===shallow.source))for(const t of grid.adjacent(grid.cells[id].id))starts.add(t.i);
    }
    for(const id of starts){
      if(shallow.stream.includes(id))continue;
      const start=grid.cells[id].center,heading=f.signal(start,0).bearing;
      let locked=false;
      for(let step=0;step<=gap(start,entry.center);step+=.03){
        const p={x:start.x+step*Math.sin(heading),z:start.z-step*Math.cos(heading)};
        const t=grid.at(p)!;
        if(relief.ramps[t.i]||relief.elevations[t.i]||(id===shallow.bank&&shallow.stream.includes(t.i)))
          throw Error('路径被挡 '+seed+' '+id+'→'+t.i);
        const s=f.signal(p,heading);
        if(s.locked){expect(s.id).toBe(entry.id.i);locked=true;break;}
      }
      expect(locked).toBe(true);
    }
  }
});

it('replays the same two spring layouts on the same island',()=>{
  const play=(blockStation:boolean)=>{
    const f=new SpringField(map,{blocked:id=>blockStation&&id===map.station.i});
    first(f);
    probe(f,map);
    open(f,readDeep(uncover(f,'deep')).id);
    return f.snapshot();
  };
  expect(play(true)).toEqual(play(false));
});

it('keeps both rock beds on accessible level ground and both real creeks apart on the terrace map',()=>{
  const count=Number(process.env.SPRING_FIELD_SEEDS??16);
  const names=new Set<string>();
  for(let seed=0;seed<count;seed++){
    const grid=terrain(seed),relief=islandRelief(grid),f=new SpringField(grid);
    const shallow=first(f),entry=probe(f,grid);
    const chosen=uncover(f,'deep'),answer=readDeep(chosen);
    names.add(answer.cap!);
    expect(chosen).toMatchObject({digs:10,total:9,depthM:.5,source:undefined});
    expect(new Set(f.reserved())).toEqual(new Set([...shallow.stream,shallow.bank,...chosen.rocks.map(r=>r.id)]));
    open(f,answer.id);
    const deep=f.snapshot().deep!;
    expect(deep).toMatchObject({stage:'flowing',attempts:1,firstTry:true,temperatureC:47,flowLPerTick:18});
    expect(gap(grid.cells[shallow.source!].center,grid.cells[entry].center)).toBeGreaterThan(4);
    const occupied=new Set([...shallow.rocks.map(r=>r.id),...shallow.stream,shallow.bank,grid.station.i]);
    expect([...deep.stream,...deep.rocks.map(r=>r.id),deep.bank].some(id=>occupied.has(id))).toBe(false);
    const water=new Set([...shallow.stream,...deep.stream]);
    expect(water.size).toBe(shallow.stream.length+deep.stream.length);
    const level=relief.elevations[shallow.bank!];
    const ground=(i:number)=>!relief.ramps[i]&&relief.elevations[i]===level;
    for(const view of [shallow,deep]){
      expect(view.rocks.every(r=>ground(r.id))).toBe(true);
      expect(grid.trace(view.rocks.map(r=>grid.cells[r.id].id)).ok).toBe(true);
      expect(view.stream[0]).toBe(view.source);
      expect(view.stream.every(id=>ground(id)&&id!==grid.station.i)).toBe(true);
      const last=grid.cells[view.stream.at(-1)!];
      expect(last.sides.some((n,i)=>!n&&gap(crossing(last,i),view.outlet!)<1e-8)).toBe(true);
      expect(water.has(view.bank!)).toBe(false);
      const bank=grid.cells[view.bank!].id;
      expect(grid.adjacent(grid.cells[view.source!].id)).toContainEqual(bank);
      expect(grid.stroke(grid.station,bank,(to,from)=>!water.has(to.i)&&canCross(relief,from,to)).length).toBeGreaterThan(0);
    }
  }
  if(count>=16)expect(names.size).toBe(3);
},180000);
