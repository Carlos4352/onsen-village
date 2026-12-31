import {expect,it} from 'vitest';
import {approach,CoastSession,walkable} from '../src/application/coastSession';
import {terraceConfig} from '../src/content/load';
import {roadNetwork,roadStroke,type CoastAction} from '../src/domain/coast';
import {baseY,canCross} from '../src/domain/coastElevation';
import {crossing,gap,offset,standingPoint,sub} from '../src/domain/quadGrid';
import {passageKey} from '../src/domain/sluice';
import {bridgeDeck} from '../src/domain/tileBridge';
import {key} from '../src/domain/tilemap';
import type {Tile} from '../src/domain/types';

function walk(s:CoastSession,tile:Tile,range=0){
  const path=approach(s.view,s.position,tile,range);
  if(!path)throw Error('无法到达 '+tile.i);
  for(const p of path){
    const start=s.position,n=Math.ceil(gap(start,p)/.075);
    for(let i=1;i<=n;i++){
      const at=offset(start,sub(p,start),i/n);
      if(!s.move(at.x,at.z))throw Error('去往 '+tile.i+' 时被拦在 '+s.view.grid.at(s.position)?.i);
    }
  }
}

function reload(s:CoastSession){
  const save=JSON.parse(JSON.stringify(s.save()));
  const loaded=CoastSession.restore(terraceConfig,save);
  expect(loaded.position).toEqual(s.position);
  expect(loaded.view.bridges).toEqual(s.view.bridges);
  expect(loaded.view.waterway).toEqual(s.view.waterway);
  expect(loaded.view.guests).toEqual(s.view.guests);
  expect(loaded.view.pools[0]?.route).toEqual(s.view.pools[0]?.route);
  expect(loaded.view.bucket).toBe(s.view.bucket);
  return loaded;
}

it('经营局从探泉到营业，桥上接客、桥下泄水，拆桥后保留原沟与闸门',()=>{
  const s=new CoastSession(terraceConfig,1),{grid,station}=s.view;
  function act(action:CoastAction){
    const result=s.perform(action);
    if(!result.ok)throw Error(action.tool+' '+result.error);
  }
  s.setView('first');
  // Follow the public survey cues. Each rejected candidate is backfilled by hand.
  for(const tile of s.view.survey){
    walk(s,tile,s.reach);
    act({tool:'dig',tile});
    if(s.view.holes.some(h=>h.rumbling)){
      for(let i=0;i<3;i++)act({tool:'dig',tile});
      break;
    }
    act({tool:'erase',tile});
  }
  const source=s.view.source!;
  const level=(t:Tile)=>baseY(s.view,t)===baseY(s.view,source)&&!s.view.ramps[t.i]&&t.i!==station.i;
  const channel=grid.cells.filter(q=>q.fan?.boundary&&level(q.id))
    .map(q=>grid.stroke(source,q.id,level)).filter(path=>path.length>3)
    .sort((a,b)=>a.length-b.length)[0];
  for(const tile of channel.slice(1)){
    walk(s,tile,s.reach);
    act({tool:'dig',tile});
  }
  expect(s.view.waterway!.connected).toEqual([source.i]);

  // Choose the first crossing with a dry bank on each side of the channel.
  const shores=(t:Tile)=>grid.adjacent(t).filter(n=>level(n)&&!channel.includes(n));
  const span=channel.slice(1,-1).find(t=>grid.adjacent(t).length===4&&shores(t).length===2)!;
  const banks=shores(span);
  const path=(bank:Tile)=>grid.stroke(station,bank,(t,from)=>canCross(s.view,from,t)&&
    !channel.includes(t)&&(!banks.includes(t)||bank===t));
  const [near,far]=banks.sort((a,b)=>path(a).length-path(b).length);
  const ids=[near.i,span.i,far.i];
  const add={tool:'bridge',tile:near,span:ids} as const;
  const remove={tool:'bridge',tile:span,remove:true} as const;
  expect(s.perform(add).ok).toBe(false);
  s.setView('map');
  expect(s.bridgePreview(ids)?.complete).toBe(true);
  expect(s.view.bridges!.ids).toEqual([]);
  act(add);
  expect(s.perform(remove).ok).toBe(false);
  const roads=path(near).slice(1,-1);
  for(const tile of roads)act({tool:'road',tile});
  const last=roads.at(-1)!;
  const side=grid.cell(last).sides.indexOf(near);
  expect(s.view.roads.find(t=>t.i===last.i)!.mask&(1<<side)).toBeTruthy();
  expect(s.view.bridges!.tiles.find(t=>t.id===near.i)!.roads).toContain(last.i);
  expect(roadStroke(s.view,near,far)).toEqual([near,span,far]);
  expect(bridgeDeck(s.view.bridges!,span.i)).toBeCloseTo(baseY(s.view,span)+.09);

  s.setView('first');
  walk(s,near);
  walk(s,span);
  const before=s.save();
  for(const tile of [near,span,far]){
    expect(s.perform({tool:'bridge',tile,remove:true})).toMatchObject({ok:false,error:expect.stringContaining('先走到岸上')});
  }
  expect(s.save()).toEqual(before);
  const q=grid.cell(span),center=standingPoint(q);
  for(const next of grid.adjacent(span).filter(t=>channel.includes(t))){
    // The shallow cut is walkable. The rail must stop the player before
    // they reach the tile edge, even though both points pick the same tile.
    expect(walkable(s.view)(next)).toBe(true);
    const seam=crossing(q,q.sides.indexOf(next));
    const outside=offset(center,sub(seam,center),.9);
    expect(grid.at(outside)).toEqual(span);
    expect(s.move(outside.x,outside.z)).toBe(false);
    expect(()=>CoastSession.restore(terraceConfig,{...s.save(),position:outside})).toThrow('存档位置异常');
    expect(s.move(grid.center(next).x,grid.center(next).z)).toBe(false);
    expect(s.position).toEqual(center);
  }
  walk(s,far);

  // Real one-cell bath on map 1. The entrance is on the far bridge landing.
  const bath=grid.cells[90].id;
  walk(s,bath,s.reach);
  act({tool:'dig',tile:bath});act({tool:'dig',tile:bath});
  s.setView('map');act({tool:'build',tile:bath});
  expect(s.view.pools[0].route?.slice(-3)).toEqual([near,span,far]);
  s.setView('first');
  walk(s,source,s.reach);act({tool:'bucket',tile:source});
  walk(s,bath,s.reach);act({tool:'bucket',tile:bath});
  walk(s,span);
  const downstream=channel[channel.indexOf(span)+1];
  const edge=passageKey(span.i,downstream.i);
  act({tool:'gate',tile:span,edge});
  const crossingGuest=()=>s.view.guests.find(g=>g.stage==='walking'&&g.steps[g.index]?.i===span.i);
  while(s.view.tick<90&&!crossingGuest())s.step();
  expect(crossingGuest()).toBeDefined();
  const loaded=reload(s);
  expect(loaded.view.grid.at(loaded.position)).toEqual(span);
  walk(s,near);
  expect(s.perform(remove)).toMatchObject({ok:false,error:expect.stringContaining('灵客')});
  act({tool:'service'});
  while(s.view.tick<450)s.step();
  expect(s.view.paid).toBeGreaterThan(0);
  expect(s.view.pools[0].busy).toBe(false);

  const water=s.view.waterway!;
  expect(water.sea).toBeGreaterThan(0);
  expect(water.currents.some(c=>c.from===span.i&&c.to===downstream.i&&c.liters>0)).toBe(true);
  expect(water.edges.find(e=>e.key===edge)?.setting).toBe('half');
  expect(water.cells.find(c=>c.id===span.i)?.temperatureC).toBe(terraceConfig.balance.spring.temperatureC);
  // A separate replay makes a dry landing under the same bridge, then
  // reopens the original channel without spawning or deleting any water.
  const filled=CoastSession.restore(terraceConfig,s.save());
  filled.setView('first');
  const piece=()=>filled.view.bridges!.tiles.find(t=>t.id===span.i);
  expect(filled.perform({tool:'erase',tile:span}).ok).toBe(true);
  expect(piece()?.kind).toBe('end');
  expect(filled.view.waterway!.connected).toEqual([]);
  expect(filled.perform({tool:'dig',tile:span}).ok).toBe(true);
  expect(piece()).toMatchObject({kind:'span',walkable:true});
  expect(filled.view.waterway!.connected).toEqual([source.i]);
  expect(filled.view.waterway!.stored).toBeCloseTo(water.stored,6);

  act({tool:'bucket',tile:span});
  expect(s.view.bucket).toBeGreaterThan(0);
  const afterScoop=s.view.waterway!;
  expect(water.stored-afterScoop.stored).toBeCloseTo(s.view.bucket,6);
  act(remove);
  expect(s.view.bridges!.ids).not.toContain(span.i);
  expect(roadNetwork(s.view)).not.toContain(key(span));
  expect(s.view.pools[0].route).toBeUndefined();
  expect(s.view.waterway).toEqual(afterScoop);
  const rebuilt=reload(s);
  rebuilt.step();s.step();
  expect(rebuilt.view.waterway).toEqual(s.view.waterway);
  expect(rebuilt.view.waterway!.sea).toBeGreaterThan(afterScoop.sea);
});
