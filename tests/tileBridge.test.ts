import {expect,it} from 'vitest';
import {terraceConfig} from '../src/content/load';
import {coastGrid} from '../src/domain/dualIsland';
import {gap,sideStarts} from '../src/domain/quadGrid';
import {bridgeDeck,bridgeGate,bridgePlace,bridgePlan,bridgeRemove,type BridgeSiteAt} from '../src/domain/tileBridge';

const grid=coastGrid(7,terraceConfig.coast.grid);
const middle=grid.cells.find(q=>!q.fan!.boundary&&grid.adjacent(q.id).length>=4)!;
const [a,b,c,d]=grid.adjacent(middle.id).map(t=>t.i),m=middle.id.i;
const holes=new Set([m]);
const site:BridgeSiteAt=id=>({kind:holes.has(id)?'gap':'land',y:.8});

it('从任意格逐段铺桥，两侧着岸后开通。拐角和多支共边各只留一个出口',()=>{
  const first=bridgePlace(grid,[],[m],site);
  expect(first.ok).toBe(true);
  expect(first.complete).toBe(false);
  expect(bridgeDeck(first,m)).toBeUndefined();
  const second=bridgePlace(grid,first.ids,[a],site);
  expect(second.tiles.find(t=>t.id===a)).toMatchObject({kind:'end',links:[m],walkable:true});
  expect(second.complete).toBe(false);
  const turn=bridgePlace(grid,second.ids,[b],site);
  expect(turn.complete).toBe(true);
  expect(bridgeDeck(turn,m)).toBeCloseTo(.89);
  const crossing=bridgePlace(grid,turn.ids,[m,c,d,c],site);
  const center=crossing.tiles.find(t=>t.id===m)!;
  expect(center.kind).toBe('span');
  expect(center.links.slice().sort()).toEqual([a,b,c,d].sort());
  expect(crossing.ids).toHaveLength(5);
  expect(first.ids).toEqual([m]);
});

it('重放铺路笔画和读档恢复同一桥面，拆断后重新铺设可逆',()=>{
  const path=grid.stroke(grid.station,grid.cells.at(-1)!.id).map(t=>t.i);
  expect(path.length).toBeGreaterThan(4);
  const site:BridgeSiteAt=id=>({kind:path.slice(1,-1).includes(id)?'gap':'land',y:0});
  const first=bridgePlace(grid,[],path,site);
  expect(first.complete).toBe(true);
  expect(bridgePlan(grid,JSON.parse(JSON.stringify(first.ids)),site)).toEqual(first);
  expect(bridgePlace(grid,[],path.slice().reverse(),site)).toEqual(first);
  const mid=path[Math.floor(path.length/2)];
  const broken=bridgeRemove(grid,first.ids,mid,site);
  expect(broken.complete).toBe(false);
  expect(bridgeDeck(broken,path[1])).toBeUndefined();
  expect(broken.tiles.some(t=>t.links.includes(mid))).toBe(false);
  expect(bridgePlace(grid,broken.ids,[mid],site)).toEqual(first);
  expect(bridgeRemove(grid,broken.ids,mid,site).ok).toBe(false);
});

it('先填土再挖空只需重算，岸上自动接同层石路，临水一侧不接路',()=>{
  const ids=[a,m,c];
  const filled:BridgeSiteAt=id=>({kind:'land',y:id===d?1.6:.8,road:id===b||id===d});
  const dry=bridgePlan(grid,ids,filled);
  expect(dry.tiles.find(t=>t.id===m)).toMatchObject({kind:'end',roads:[b]});
  expect(dry.complete).toBe(false);
  const dug=bridgePlan(grid,dry.ids,id=>id===m?site(id):filled(id));
  expect(dug.tiles.find(t=>t.id===m)).toMatchObject({kind:'span',roads:[],walkable:true});
  expect(bridgePlan(grid,dug.ids,filled)).toEqual(dry);
});

it('未完成的支线不能借另一岸已有的桥越过缺口',()=>{
  const n=grid.adjacent(grid.cells[a].id).find(t=>t.i!==m&&!grid.adjacent(t).some(q=>q.i===m||q.i===c))!.i;
  const plan=bridgePlan(grid,[a,m,c,n],id=>id===n?{y:.8,kind:'gap'}:site(id));
  expect(plan.complete).toBe(false);
  expect(bridgeDeck(plan,m)).toBeCloseTo(.89);
  expect(bridgeDeck(plan,n)).toBeUndefined();
});

it('失败的整笔和预览不改变旧桥，可单独提示越界、受阻和不同高度',()=>{
  const ids=Object.freeze([m]);
  const blocked:BridgeSiteAt=id=>id===b?{kind:'blocked',reason:'泉眼上不能架桥。',y:.8}:site(id);
  const plan=bridgePlace(grid,ids,[a,b,c],blocked);
  expect(plan).toMatchObject({ok:false,ids:[m],message:'泉眼上不能架桥。',invalid:[b]});
  expect(bridgePlace(grid,ids,[-1],site)).toMatchObject({ok:false,ids:[m],invalid:[-1]});
  expect(bridgePlace(grid,ids,[],site).ok).toBe(false);
  const stepped:BridgeSiteAt=id=>id===a?{kind:'land',y:1.6}:site(id);
  expect(bridgePlace(grid,ids,[a,m],stepped)).toMatchObject({ok:false,ids:[m]});
  const different=bridgePlan(grid,[m,a],stepped);
  expect(different.tiles.every(t=>!t.links.length)).toBe(true);
  expect(bridgePlan(grid,[m],()=>({kind:'land',y:NaN})).ok).toBe(false);
  expect(plan.rejected?.[0].y).toBeCloseTo(.89);
});

it('只拦截海岸过窄的那条共边，同一格仍能从宽边接桥',()=>{
  const coast=grid.cells.filter(q=>q.fan?.boundary).map(q=>{
    const edges=sideStarts(q).filter(i=>q.sides[i]).map(i=>({id:q.sides[i]!.i,width:gap(...bridgeGate(q,i))}));
    return {id:q.id.i,narrow:edges.find(t=>t.width<.5),wide:edges.find(t=>t.width>.5)};
  }).find(t=>t.narrow&&t.wide)!;
  const site:BridgeSiteAt=id=>({kind:id===coast.id?'gap':'land',y:0});
  const blocked=bridgePlace(grid,[],[coast.id,coast.narrow!.id],site);
  expect(blocked.ok).toBe(false);
  expect(blocked.message).toContain('太窄');
  expect(bridgePlace(grid,[],[coast.id,coast.wide!.id],site).ok).toBe(true);
  expect(bridgePlan(grid,[coast.id,coast.narrow!.id],site).tiles.every(t=>!t.links.length)).toBe(true);
});

it('成片铺桥可以绕过局部窄缝，补远处新桥头时不误报完工',()=>{
  const detour=[1,248,246,247];
  const site:BridgeSiteAt=id=>({kind:id===1||id===248?'gap':'land',y:0});
  expect(bridgePlace(grid,[],[1,247],site).ok).toBe(false);
  const patch=bridgePlace(grid,[],detour,site);
  expect(patch.ok).toBe(true);
  expect(bridgePlace(grid,[],[247,1,246,248],site)).toEqual(patch);
  const far=grid.cells.find(q=>grid.stroke(q.id,middle.id).length>6)!.id.i;
  const current=bridgePlan(grid,[a,m,c],id=>({kind:id===m?'gap':'land',y:0}));
  const extended=bridgePlace(grid,current.ids,[far],id=>({kind:id===m?'gap':'land',y:0}));
  expect(current.complete).toBe(true);
  expect(extended.complete).toBe(false);
  expect(bridgeDeck(extended,m)).toBeCloseTo(.09);
});
