import {expect,it} from 'vitest';
import {coastConfig} from '../content/load';
import {jointKind,key,roadRoute,same} from './tilemap';
import {QuadGrid,gap} from './quadGrid';
import {entrances,fitBanks} from './quadFit';

const grid=new QuadGrid(1,coastConfig.coast.grid);
it('recognizes all 16 face-local road masks without assuming cardinal direction',()=>{
  const kinds='single end end bend end line bend tee end bend line tee bend tee tee cross'.split(' ');
  expect(Array.from({length:16},(_,n)=>jointKind(n))).toEqual(kinds);
});
it('rasterizes long drags into a contiguous route and never uses a vertex-only connection',()=>{
  const target=grid.survey[0],shape=grid.trace([target]);
  if(!shape.ok)throw Error(shape.error);
  const gate=entrances(grid,shape.value)[0];
  const path=grid.stroke(grid.station,gate.dry,t=>!same(t,target));
  const roads=new Set(path.map(key));
  const route=()=>roadRoute(grid.station,roads,[gate],p=>grid.adjacent(p));
  expect(route()?.path).toEqual(path);
  for(let i=1;i<path.length-1;i++){
    const bridge=key(path[i]);
    roads.delete(bridge);expect(route()).toBeUndefined();roads.add(bridge);
  }
  const q=grid.cell(target),other=grid.cells.find(o=>!same(o.id,target)&&o.indices.some(n=>q.indices.includes(n))&&
    !grid.adjacent(q.id).some(a=>same(a,o.id)))!;
  expect(grid.trace([q.id,other.id])).toEqual({ok:false,error:'DISCONNECTED'});
});
it('covers every non-empty subset of the nine survey cells and every legal door of each valid pool',()=>{
  let plans=0;
  for(let m=1;m<512;m++) {
    const cells=grid.survey.filter((_,n)=>m&(1<<n)),shape=grid.trace(cells);
    if(!shape.ok){expect(['DISCONNECTED','PINCH']).toContain(shape.error);continue;}
    const s=shape.value;
    expect(grid.trace(cells.reverse())).toEqual(shape);
    expect(s.outer.signedArea+s.islands.reduce((total,h)=>total+h.signedArea,0)).toBeCloseTo(s.areaM2,7);
    for(const door of entrances(grid,s)){
      const pieces=fitBanks(s,door);
      expect(pieces.filter(p=>p.part==='ladder')).toHaveLength(1);
      expect(pieces.reduce((n,p)=>n+(p.corner?gap(p.a.at,p.corner.at)+gap(p.corner.at,p.b.at):gap(p.a.at,p.b.at)),0))
        .toBeCloseTo(s.perimeterM,8);
      plans++;
    }
  }
  expect(plans).toBeGreaterThan(500);
});
it('unchanged edge identities and variation survive a local expansion',()=>{
  const tile=grid.survey[0],before=grid.trace([tile]),after=grid.trace([tile,grid.adjacent(tile)[0]]);
  if(!before.ok||!after.ok)throw Error('池形无效');
  let count=0;
  for(const a of before.value.outer.edges){
    const b=after.value.outer.edges.find(e=>e.id===a.id);
    if(b){expect(b.variant).toEqual(a.variant);count++;}
  }
  expect(count).toBe(3);
});
