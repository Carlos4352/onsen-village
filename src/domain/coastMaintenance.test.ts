import {describe,expect,it} from 'vitest';
import {maintenanceConfig as config} from '../content/load';
import type {BathState} from './bath';
import {Coast} from './coast';
import {BathCare,type BathConditions,type CareOp} from './coastMaintenance';
import {planBathAccess} from './coastWashFloor';
import {entrances} from './quadFit';

const rules=config.maintenance;

function setup(load=25,volume=751,temperature=41){
  const {grid}=new Coast(config,1),trace=grid.trace([grid.cells[66].id]);
  if(!trace.ok)throw Error('样池轮廓无效');
  const shape=trace.value;
  const access=entrances(grid,shape).map(d=>planBathAccess(shape,d,rules)).find(Boolean)!;
  const bath:BathState={id:'bath-1',vertices:shape.outer.vertices,islands:[],areaM2:shape.areaM2,
    capacityL:867,volumeL:volume,dirtyLoad:load,solidWaste:0,quality:100,lined:true,guestIds:[]};
  const care=new BathCare({...rules,springTemperatureC:temperature});
  const state:Omit<BathConditions,'actual'|'reserved'>={busy:false,route:true,access,minimum:521};
  const conditions=():BathConditions=>({...state,actual:bath.dirtyLoad,reserved:bath.dirtyLoad});
  const act=(op:CareOp,patch?:number)=>care.act(op,bath,conditions(),patch);
  const view=()=>care.view(bath,conditions());
  const tick=()=>care.step(bath,access,.8);
  return {act,bath,state,tick,view,care};
}

describe('检修栓、污量和重新接客',()=>{
  it('剩最后一升也不能进池，末步恰好排掉一升，下一步不重复生成污片',()=>{
    const {act,bath,state,tick,view}=setup(100);
    expect(act('open').ok).toBe(false);
    expect(act('close').ok).toBe(true);
    state.busy=true;
    expect(act('drain').ok).toBe(false);
    state.busy=false;
    expect(act('drain').ok).toBe(true);
    let removed=0;
    for(let step=1;step<=10;step++)removed+=tick();
    expect(removed).toBe(750);
    expect(bath.volumeL).toBe(1);
    expect(view()).toMatchObject({stage:'draining',remaining:0,actual:100,plate:'red'});
    expect(act('enter')).toMatchObject({ok:false,error:expect.stringContaining('1 升')});
    expect(tick()).toBe(1);
    const patches=view().patches;
    expect(patches).toHaveLength(3);
    expect(tick()).toBe(0);
    expect(view()).toMatchObject({round:1,remaining:3,actual:100,plate:'red',next:'enter'});
    expect(view().patches).toBe(patches);
    expect(act('enter').ok).toBe(true);
    for(let i=0;i<3;i++){
      expect(act('scrub',i).ok).toBe(true);
      expect(view().plate).toBe('red');
      expect(view().actual).toBeCloseTo(100*(3-i)/3);
      expect(act('scrub',i).ok).toBe(true);
    }
    expect(view()).toMatchObject({remaining:0,actual:0,plate:'closed',next:'exit'});
    expect(act('seal').ok).toBe(false);
    expect(act('exit').ok).toBe(true);
    expect(view().fillError).toContain('排栓');
    expect(act('seal').ok).toBe(true);
    expect(view().fillError).toBeUndefined();
    expect(act('open').ok).toBe(false);
  });
  it('黄牌池可以部分换水，排水和补水均不消污，清池轮次只在排尽时增加',()=>{
    const {act,bath,tick,view}=setup(75);
    expect(act('open').ok).toBe(true);
    expect(view().plate).toBe('yellow');
    expect(act('close').ok).toBe(true);
    expect(act('drain').ok).toBe(true);
    expect(tick()).toBe(75);
    expect(act('seal').ok).toBe(false);
    expect(act('pause').ok).toBe(true);
    expect(tick()).toBe(0);
    expect(view()).toMatchObject({inletOpen:false,drainOpen:false,alternative:'seal',round:0,actual:75});
    expect(act('seal').ok).toBe(true);
    expect(bath.volumeL).toBe(676);
    bath.volumeL+=75;
    expect(act('open').ok).toBe(true);
    expect(view()).toMatchObject({plate:'yellow',actual:75,remaining:0,round:0});
  });
  it('无污空池直接关栓，第二次排空只生成新轮次需要的污片',()=>{
    const {act,bath,tick,view}=setup(0,75);
    for(let round=1;round<=2;round++){
      expect(act('close').ok).toBe(true);
      expect(act('drain').ok).toBe(true);
      expect(tick()).toBe(75);
      if(round===1){
        expect(view()).toMatchObject({round,next:'seal',remaining:0});
        expect(act('enter').ok).toBe(false);
        expect(act('seal').ok).toBe(true);
        bath.volumeL=75;bath.dirtyLoad=120;
      }else expect(view()).toMatchObject({round,next:'enter',remaining:4,actual:120});
    }
  });
  it('验证温度含边界、最低水量、梯口、车站路和同一池重复翻牌',()=>{
    for(const t of [37.9,38,43,43.1]){
      const {act,state,view}=setup(0,521,t);
      if(t<38||t>43){expect(view().reason).toContain('水温');continue;}
      state.route=false;
      expect(view().reason).toContain('铺路');
      state.route=true;
      const access=state.access;
      state.access=undefined;
      expect(view().reason).toContain('木梯');
      state.access=access;
      expect(act('open').ok).toBe(true);
      expect(act('open').ok).toBe(false);
    }
  });
});
