import {describe,expect,it} from 'vitest';
import {approach,CoastSession} from '../application/coastSession';
import {proposeRoad,type CoastAction} from '../domain/coast';
import {gap} from '../domain/quadGrid';
import {CoastSurvey,surveyDestination} from './coastSurvey';
import {waypoint} from './coastField';
import balance from '../../data/balance.json';
import coast from '../../data/coast.json';

const config={balance,coast:{...coast,grid:{...coast.grid,quality:'pole-aware-v1'}},surveyMode:true} as const;
const requested=Number(process.env.INN_SURVEY_SEEDS);
const seeds=Number.isSafeInteger(requested)&&requested>0?Array.from({length:requested},(_,i)=>i):[1,8,43];

function travel(session:CoastSession,id:number,range=session.reach){
  const tile=session.view.grid.cells[id].id;
  const path=approach(session.view,session.position,tile,range);
  if(!path)throw Error('到不了 '+id);
  for(const point of path){
    const from=session.position,n=Math.ceil(gap(from,point)/.08);
    for(let step=1;step<=n;step++){
      const x=from.x+(point.x-from.x)*step/n,z=from.z+(point.z-from.z)*step/n;
      if(!session.move(x,z,false))throw Error('前往 '+id+' 时被挡住了');
    }
  }
  expect(session.tooFar(tile)).toBe(false);
}
function accept(session:CoastSession,op:CoastAction){
  const result=session.perform(op);
  if(!result.ok)throw Error(result.error);
}
function shallow(seed:number){
  const app=new CoastSession(config,seed);
  const {grid}=app.view;
  const field=()=>app.view.field!,site=()=>field().shallow;
  const guide=new CoastSurvey(app);
  const hot=grid.cells[site().hotStone].id;
  app.setView('first');
  expect(app.tooFar(hot)).toBe(true);
  expect(waypoint(app.view,'dig',app.position)).toBeUndefined();
  expect(guide.guide()).toBeUndefined();
  expect(app.perform(app.dig(hot)).ok).toBe(false);
  travel(app,hot.i);
  app.setView('map');
  expect(app.perform(app.dig(hot)).ok).toBe(false);
  expect(app.save().actions).toEqual([]);
  app.setView('first');
  accept(app,app.dig(hot));
  for(let i=1;i<site().total;i++){
    const target=surveyDestination(field(),undefined,id=>gap(app.position,grid.cells[id].center));
    if(target===undefined)throw Error('未露全时丢失碎石边缘');
    expect(site().frontier).toContain(target);
    travel(app,target);
    accept(app,app.dig(grid.cells[target].id));
  }
  const rock=site().rocks.find(r=>r.cap&&r.warm&&r.connection==='joined')!;
  expect(site().stage).toBe('choose');
  expect(guide.select(rock.id)).toBe(true);
  travel(app,rock.id);
  const tile=grid.cells[rock.id].id;
  accept(app,app.dig(tile));
  accept(app,guide.order('confirm')!);
  for(let i=0;i<3;i++)accept(app,app.dig(tile));
  expect(app.view.source).toEqual(tile);
  expect(field().points).toBe(1);
  return app;
}

describe('前台出发的探泉经营',()=>{
  it.each(seeds)('地图 %i 能徒步发现首泉、砌池并为站台留出铺路路线',seed=>{
    const app=shallow(seed);
    const tile=app.view.source!,{grid}=app.view;
    if(grid.at(app.position)?.i===tile.i){
      const next=grid.adjacent(tile).find(t=>!app.view.ramps[t.i]&&app.view.elevations[t.i]===app.view.elevations[tile.i])!;
      travel(app,next.i,0);
    }
    app.setView('map');
    accept(app,{tool:'build',tile});
    const pool=app.view.pools[0];
    expect(pool.door).toBeDefined();
    expect(proposeRoad(app.view,pool)!.length).toBeGreaterThan(0);
  });

  it('开泉后研究须手动点亮，俯视和伪造位置不能探定深泉',()=>{
    const app=shallow(1),guide=new CoastSurvey(app);
    expect(app.signal(0)?.locked).toBe(false);
    app.setView('map');
    expect(app.perform(guide.order('research')!).ok).toBe(false);
    app.setView('first');
    accept(app,guide.order('research')!);
    guide.equipRod();
    expect(guide.rod).toBe(true);
    expect(app.view.field?.points).toBe(0);
    const {grid}=app.view,from=app.position;
    const tile=grid.at(from)!;
    expect(app.perform({tool:'dig',tile,survey:{type:'probe',id:tile.i,
      position:{x:from.x+.01,z:from.z}}})).toEqual({ok:false,error:'请带寻龙尺走到泉脉附近'});
    const restored=CoastSession.restore({...config,surveyMode:false},app.save());
    expect(restored.view.field).toEqual(app.view.field);
    expect(restored.signal(0)).toEqual(app.signal(0));
    expect(restored.view.source).toEqual(app.view.source);
  });

  it('存档中的玩法决定重放规则。老单泉不生成岩床，新局也不能冒用老规则',()=>{
    const old=new CoastSession({...config,surveyMode:false},1);
    const tile=old.view.grid.cells[268].id;
    for(let i=0;i<4;i++)accept(old,{tool:'dig',tile});
    const replay=CoastSession.restore(config,old.save());
    expect(replay.view.field).toBeUndefined();
    expect(replay.view.source).toEqual(tile);
    const modern=shallow(1).save();
    expect(()=>CoastSession.restore(config,{...modern,surveyMode:undefined})).toThrow('无法重放');
  });
});
