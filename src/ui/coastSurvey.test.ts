import {expect,it} from 'vitest';
import {CoastSession} from '../application/coastSession';
import {terraceConfig} from '../content/load';
import type {CoastView} from '../domain/coast';
import {coastGrid} from '../domain/dualIsland';
import {SpringField,type FieldAction} from '../domain/springDiscovery/field';
import {Watercourse} from '../domain/watercourse';
import {poolSprings,rodReading,springInspection,surveyNote,type SurveyState} from './coastSurvey';

const grid=coastGrid(1,terraceConfig.coast.grid);
const shovel:SurveyState={active:true,channel:false,rod:false};
const business={...shovel,active:false};

function journey(){
  const field=new SpringField(grid,{manualDrainage:true,settlement:true});
  const view=()=>field.snapshot();
  const site=()=>view().deep??view().shallow;
  const act=(action:FieldAction)=>{
    const result=field.act(action);
    if(!result.ok)throw new Error(result.message);
    return view();
  };
  const dig=()=>act({type:'reveal',id:site().frontier[0]});
  const uncover=()=>{
    const steps=site().total+1;
    for(let n=0;n<steps&&site().stage==='dig';n++)dig();
    expect(site().stage).toBe('choose');
    return site().rocks.find(r=>r.cap&&(view().deep?r.crystal&&r.highJet:r.warm&&r.connection==='joined'))!.id;
  };
  const open=()=>{
    const id=uncover();
    act({type:'mark',id});
    act({type:'confirm',id});
    for(let n=0;n<3;n++)act({type:'open',id});
    return id;
  };
  const probe=()=>{
    const {id,center}=grid.cells.find(q=>field.signal(q.center,0).id===q.id.i)!;
    return act({type:'probe',id:id.i,position:center});
  };
  return {act,dig,view,uncover,open,probe};
}

it('开局和完全回填后只描述草间小热石，走近对准才出现下铲提示',()=>{
  const {act,dig,view}=journey();
  const id=view().shallow.hotStone;
  for(const note of [surveyNote(view(),shovel,true),surveyNote(view(),business,true),surveyNote(view(),shovel,false)]){
    expect(note.hideGuide).toBe(true);
    expect(note.task?.help).toContain('小热石');
    expect(note.action).toBeUndefined();
    expect(JSON.stringify(note)).not.toMatch(/R 对准|E 走近|金色|survey-cap/);
  }
  expect(surveyNote(view(),{...shovel,nearStone:true},true,id).action).toBe('F 揭土');
  const found=surveyNote(dig(),shovel,true);
  expect(found.task?.count).toBe('1 / '+view().shallow.total);
  expect(found.hint).toContain('E 走近');
  expect(found.controls).toBeUndefined();
  const back=act({type:'fill',id});
  expect(surveyNote(back,shovel,true).hideGuide).toBe(true);
});

it('三盖全部出土才显示线索。划掉、换签、错误确认和开泉各有独立反馈',()=>{
  const {act,view,uncover}=journey();
  const id=uncover();
  const wrong=view().shallow.rocks.find(r=>r.cap&&r.warm&&r.connection==='broken')!;
  const note=()=>surveyNote(view(),{...shovel,selected:id},true,wrong.id);
  expect(note().controls?.match(/data-act="survey-cap-/g)).toHaveLength(3);
  expect(note().controls).toContain('暖土内 · 水痕中断');
  expect(note().controls).toContain('暖土外 · 水痕连通');
  expect(note().controls).toMatch(new RegExp('survey-cap-'+id+'"[^>]+aria-pressed="true"'));
  expect(surveyNote(view(),shovel,false).controls).toBeUndefined();
  expect(surveyNote(view(),business,true).controls).toContain('survey-resume');
  act({type:'exclude',id:wrong.id});
  expect(note().controls).toContain('data-excluded="true"');
  act({type:'mark',id:wrong.id});
  expect(note().controls).not.toContain('data-excluded="true"');
  expect(note().hint).toContain('Enter');
  act({type:'confirm',id:wrong.id});
  expect(note().task?.help).toContain('水痕中断');
  act({type:'mark',id});
  expect(note().action).toContain('换签');
  act({type:'confirm',id});
  for(let i=0;i<3;i++){
    expect(note().task?.count).toBe(i+' / 3');
    expect(note().controls).toBeUndefined();
    act({type:'open',id});
  }
  expect(note().task).toBeUndefined();
  expect(note().controls).toContain('survey-research');
  expect(view().unlocked).toBe(false);
});

it('研究、持尺、探定、挖穿硬泥和辨赤晶有独立阶段，经营工具及沟线可暂时收起探泉',()=>{
  const {act,view,open,probe,dig,uncover}=journey();
  open();
  expect(surveyNote(view(),business,true).controls).toContain('survey-research');
  expect(surveyNote(view(),{...business,channel:true},true,undefined,2).resumeFromChannel).toBeFalsy();
  expect(surveyNote(view(),shovel,false)).toEqual({});
  act({type:'research'});
  expect(surveyNote(view(),business,true).controls).toContain('survey-rod');
  const reading=surveyNote(view(),{...shovel,rod:true},true);
  expect(reading.reading).toBe(true);
  expect(reading.hideGuide).toBe(true);
  expect(surveyNote(probe(),shovel,true).task?.title).toContain('尺印');
  expect(surveyNote(dig(),shovel,true).task?.title).toContain('硬泥');
  expect(surveyNote(dig(),shovel,true).task?.count).toContain('1 /');
  uncover();
  const active=surveyNote(view(),shovel,true,undefined,2);
  expect(active.controls).toContain('赤晶 · 高涌');
  expect(active.controls).toContain('赤晶 · 低涌');
  expect(active.controls).toContain('灰岩 · 高涌');
  expect(active.controls).not.toContain('暖土');
  expect(active.hint).toContain('N 跟沟线');
  const id=view().deep!.rocks.find(r=>r.crystal&&!r.highJet)!.id;
  act({type:'mark',id});
  act({type:'confirm',id});
  expect(surveyNote(view(),shovel,true).task?.help).toContain('涌水太低');
  for(const state of [business,{...business,channel:true}]){
    const note=surveyNote(view(),state,true);
    expect(note.task).toBeUndefined();
    expect(note.controls).toContain('survey-resume');
    expect(note.controls).not.toContain('survey-cap');
    expect(note.resumeFromChannel).toBe(state.channel);
  }
  open();
  expect(surveyNote(view(),shovel,true)).toEqual({});
});

it('尺尖以玩家朝向为准，只有合拢才提示探定',()=>{
  const read=(bearing:number)=>rodReading({bearing,strength:.247,locked:false});
  expect(read(-.2).hint).toContain('左');
  expect(read(.2).hint).toContain('右');
  expect(read(0)).toMatchObject({action:'',count:'25%'});
  expect(rodReading({bearing:0,strength:0,locked:false})).toMatchObject({action:'',count:'无感应'});
  expect(rodReading({bearing:0,strength:1,locked:true})).toMatchObject({action:'F 探定泉脉',count:'已合拢'});
});

it('查看泉眼按实际落点分开显示源温、流量、坑中水温与可取水量，旧局仍用储水',()=>{
  const {act,view,open,probe}=journey();
  const a=open();
  act({type:'research'});
  probe();
  const b=open();
  const legacy=new CoastSession(terraceConfig,1).view;
  expect(springInspection({...legacy,field:undefined,reserve:21,bucket:1}).text).toBe('可取 21 升 · 桶中 1 升');
  const v:CoastView={...legacy,field:view(),source:{i:a,j:0},bucket:0,reserve:0,
    waterway:{...new Watercourse(grid,[]).snapshot(),
      sources:[{id:a,temperatureC:41,flowLPerTick:32},{id:b,temperatureC:47,flowLPerTick:18}],
      cells:[{id:b,temperatureC:42.64,liters:4.2,capacity:100,floorY:-.5,levelY:-.47}]}};
  expect(springInspection(v)).toMatchObject({name:'暖雾泉',text:expect.stringContaining('41 ℃ · 流量 32 升 / 分钟')});
  const deep=springInspection(v,{i:b,j:0});
  expect(deep.name).toBe('赤晶泉');
  expect(deep.text).toContain('47 ℃ · 流量 18 升 / 分钟');
  expect(deep.text).toContain('坑中 4.2 升 · 42.6 ℃');
  expect(deep.text).toContain('可取 4.2 升');
  expect(poolSprings(v,[{i:b,j:0}])).not.toContain('暖雾泉');
  const joined=poolSprings(v,[{i:a,j:0},{i:b,j:0}]);
  expect(joined).toContain('暖雾泉 · 源温 41 ℃');
  expect(joined).toContain('赤晶泉 · 源温 47 ℃');
  expect(poolSprings(legacy,[{i:a,j:0}])).toBe('');
});
