import {expect,it} from 'vitest';
import {QuadGrid,cross,sub,gap,offset,normal,standingPoint} from './quadGrid';
import {dualQuality,quadQuality} from './quadQuality';
import {DualGrid} from './dualGrid';
import {pointInPolygon,polygonArea} from './geometry';
import {constructionPreview,roadWork} from './coast';
import {coastConfig as config} from '../content/load';
import {CoastSession,approach} from '../application/coastSession';
import {entrances} from './quadFit';
import {key,same,tangent} from './tilemap';
const improved={...config,coast:{...config.coast,grid:{...config.coast.grid,quality:'pole-aware-v1' as const}}};
const grid=(seed:number,quality=true)=>new QuadGrid(seed,quality?improved.coast.grid:config.coast.grid);

function discover(app:CoastSession){
  for(const tile of app.view.survey){
    for(let i=0;i<4;i++)if(!app.perform({tool:'dig',tile}).ok)throw Error('探泉区无法挖掘');
    if(app.view.source)return app.view.source;
    if(!app.perform({tool:'erase',tile}).ok)throw Error('探泉坑无法回填');
  }
  throw Error('探泉区未能出水');
}
function openPool(app:CoastSession){
  const source=discover(app);
  expect(app.perform({tool:'build',tile:source}).ok).toBe(true);
  const path=roadWork(app.view)?.remaining??[];
  expect(path.length).toBeGreaterThan(0);
  for(const tile of path)expect(app.perform({tool:'road',tile}).ok).toBe(true);
  return path;
}

it('reduces shear and dual side bends without folds, gaps or disconnected parcels across 100 seeds',()=>{
  let oldSix=0,newSix=0,oldFive=0,newFive=0,oldDiamonds=0,newDiamonds=0,total=0,error=0;
  let rooms=0,doors=0,narrow=0,dualDiamonds=0;
  for(let seed=0;seed<100;seed++){
    const app=new CoastSession(improved,seed),g=app.view.grid,primary=g.primal!;
    const a=quadQuality(grid(seed,false)),b=quadQuality(primary);
    oldSix+=a.six;newSix+=b.six;oldFive+=a.five;newFive+=b.five;
    oldDiamonds+=a.diamonds;newDiamonds+=b.diamonds;total+=b.cells;error+=b.meanAngleError*b.cells;
    expect(primary.stats.dualIterations).toBeGreaterThan(0);
    expect(b.maxAspect).toBeLessThan(2.53);
    expect(b.minAngle).toBeGreaterThan(35);expect(b.maxAngle).toBeLessThan(145);
    const m=dualQuality(app.view.dualTiles);
    dualDiamonds+=m.diamonds;
    expect(m.overDegree).toBe(0);expect(m.maxBend).toBeLessThan(.05);
    expect(m.maxDepth).toBeLessThan(.0005);expect(m.maxShore).toBeLessThan(30);
    expect(m.reflexCentres).toBe(0);
    const queue=[g.station],seen=new Set(queue.map(key));
    for(const t of queue)for(const n of g.adjacent(t))if(!seen.has(key(n))){seen.add(key(n));queue.push(n);}
    expect(seen.size).toBe(g.cells.length);expect(g.trace(g.survey).ok).toBe(true);
    const area=primary.cells.reduce((sum,q)=>sum+q.area,0);
    const shape=g.trace(g.cells.map(q=>q.id));if(!shape.ok)throw Error('不连续的外环 '+seed);
    expect(shape.value.outer.signedArea).toBeCloseTo(area,7);
    expect(shape.value.areaM2).toBeCloseTo(area,7);expect(shape.value.islands).toHaveLength(0);
    expect(area).toBeGreaterThan(304);
    let sources=0;
    for(const q of g.cells){
      const {sectors,boundary}=q.fan!;
      if(q.center!==primary.vertices[q.id.i]||!pointInPolygon(standingPoint(q),q.points))throw Error('中心或落脚点偏出地块');
      let sum=0;
      for(const {points} of sectors){
        sum+=polygonArea(points);
        for(let i=0;i<4;i++){
          const a=points[i],b=points[(i+1)%4],c=points[(i+2)%4];
          if(!(cross(sub(b,a),sub(c,b))>0))throw Error('角区翻面 '+seed);
        }
      }
      if(Math.abs(sum-q.area)>1e-8)throw Error('角区并集与地块面积不符');
      const neighbors=g.adjacent(q.id).map(key);
      if(new Set(neighbors).size!==neighbors.length)throw Error('重复邻接');
      for(const [i,t] of q.sides.entries()){
        if(!t)continue;
        const peer=g.cell(t),a=q.points[i],b=q.points[(i+1)%q.points.length],j=peer.points.indexOf(b);
        if(j<0||peer.points[(j+1)%peer.points.length]!==a||peer.sides[j]!==q.id)throw Error('共边没有反向焊接');
      }
      const s=g.trace([q.id]);if(!s.ok)throw Error('单格岸环异常');
      const choices=entrances(g,s.value);
      if(!boundary&&sectors.length>=4){rooms++;doors+=Number(choices.length>0);}
      if(!choices.length)narrow++;
      if(g.survey.includes(q.id)&&choices.length)sources++;
      for(const d of choices){
        if(gap(d.start,d.end)<1)throw Error('压缩了木梯');
        const t=tangent(d);
        for(const [depth,width] of [[-.345,.32],[-.26,.395],[.533,.4],[.621,.352]]){
          const poly=depth<0?g.cell(d.dry):q;
          for(const sign of [-1,1]){
            const p=offset(offset(d.slot,t,sign*width),normal(t),depth);
            if(!pointInPolygon(p,poly.points))throw Error('刚性件与相邻地块冲突');
          }
        }
      }
    }
    expect(sources).toBeGreaterThan(0);
    openPool(app);
    for(let i=0;i<180&&!app.view.paid;i++)app.step();
    expect(app.view.paid).toBeGreaterThan(0);
  }
  expect(newSix).toBe(0);expect(oldSix).toBeGreaterThan(100);
  expect(newFive).toBeGreaterThan(0);expect(newFive).toBeLessThan(oldFive);
  expect(oldDiamonds).toBeGreaterThan(400);
  expect(newDiamonds).toBe(0);expect(dualDiamonds).toBe(0);
  expect(error/total).toBeLessThan(9);
  expect(doors/rooms).toBeGreaterThan(.95);expect(narrow).toBeGreaterThan(0);
},45000);
it('is deterministic, keeps the pier level, and replays the current build deterministically',()=>{
  expect(grid(1).vertices).toEqual(grid(1).vertices);
  expect(grid(1).vertices).not.toEqual(grid(2).vertices);
  const old=new CoastSession(config,1),next=new CoastSession(improved,1);
  expect(old.view.grid.cells).toHaveLength(284);
  expect(next.view.grid.cells).toHaveLength(321);
  expect(()=>CoastSession.restore(improved,old.save())).toThrow('地块编号');
  expect(()=>CoastSession.restore(config,next.save())).toThrow('地块编号');
  const t=next.view.grid.adjacent(next.view.station)[0];
  expect(next.perform({tool:'dig',tile:t}).ok).toBe(true);
  for(let n=0;n<15;n++)next.step();
  const restored=CoastSession.restore(improved,structuredClone(next.save()));
  expect(restored.save()).toEqual(next.save());expect(restored.view).toEqual(next.view);
  const station=next.view.grid.cell(next.view.station);
  expect(station.points.some((p,i)=>!station.sides[i]&&p.z===0&&station.points[(i+1)%station.points.length].z===0)).toBe(true);
});
it('rejects unknown algorithm versions instead of reinterpreting them',()=>{
  expect(()=>new QuadGrid(1,{...config.coast.grid,quality:'other' as 'pole-aware-v1'})).toThrow();
});

it('ends an automatic approach in reach even when a shore parcel has its centre on the waterline',()=>{
  const app=new CoastSession(improved,1),g=app.view.grid;
  for(const q of g.cells.filter(c=>c.fan!.boundary)){
    const path=approach(app.view,app.position,q.id,app.reach);
    expect(path).toBeDefined();
    const last=path!.at(-1)??app.position;
    expect(gap(last,q.center)).toBeLessThanOrEqual(app.reach);
    expect(g.at(last)).toBeDefined();
  }
});

it('joins adjacent quad centres through one shared edge midpoint around a five-way pole',()=>{
  const g=grid(1),dual=new DualGrid(g);
  const cell=dual.cells.find(c=>!c.boundary&&c.sectors.length===5)!;
  expect(cell.center).toBe(g.vertices[cell.vertex]);
  expect(cell.points).toHaveLength(10);
  let area=0;
  cell.sectors.forEach(({tile,corner,points},i)=>{
    const q=g.cell(tile),[p,m,c,end]=points,b=q.points[(corner+1)%4];
    expect(p).toBe(cell.center);
    expect(m).toEqual({x:(p.x+b.x)/2,z:(p.z+b.z)/2});
    expect(c).toBe(q.center);
    expect(end).toBe(cell.sectors[(i+1)%5].points[1]);
    expect(cell.points[i*2]).toBe(m);
    expect(cell.points[i*2+1]).toBe(c);
    const sectors=dual.around(tile).map(d=>d.sectors.find(s=>same(s.tile,tile))!);
    expect(sectors).toHaveLength(4);
    expect(sectors.reduce((n,s)=>n+polygonArea(s.points),0)).toBeCloseTo(q.area,10);
    area+=polygonArea(points);
  });
  expect(area).toBeCloseTo(polygonArea(cell.points),10);
});

it('uses either half of a shared shore for a single entry, and conserves water through expansion and replay',()=>{
  const app=new CoastSession(improved,1),g=app.view.grid,source=discover(app),q=g.cells[43];
  const build=(tile:typeof source)=>{
    for(let i=0;i<2;i++)expect(app.perform({tool:'dig',tile}).ok).toBe(true);
    expect(app.perform({tool:'build',tile}).ok).toBe(true);
  };
  const bucket=(tile:typeof source)=>{
    const steps=approach(app.view,app.position,tile,app.reach)!;
    for(const p of steps)expect(app.move(p.x,p.z)).toBe(true);
    expect(app.perform({tool:'bucket',tile}).ok).toBe(true);
  };
  build(q.id);
  const first=app.view.pools[0],door=first.door!;
  const sides=q.sides.flatMap((t,i)=>t&&same(t,door.dry)?[i]:[]);
  expect(sides).toHaveLength(2);
  expect(first.capacity).toBe(Math.floor(q.area*500));
  expect(app.perform({tool:'entry',tile:q.id,side:sides[0]}).ok).toBe(true);
  expect(app.view.pools[0]).toMatchObject({pinned:door.id,entry:'steps'});
  expect(app.perform({tool:'entry',tile:q.id,side:sides[1]}).ok).toBe(true);
  expect(app.view.pools[0]).toMatchObject({manual:false,entry:'ladder'});
  bucket(source);bucket(q.id);
  const water=app.view.pools[0].volume;
  expect(water).toBe(app.view.bucketCapacity);
  const neighbor=g.adjacent(q.id).find(t=>!same(t,door.dry))!;
  const plan=constructionPreview(app.view,neighbor)!;
  build(neighbor);
  expect(app.view.pools).toHaveLength(1);
  expect(app.view.pools[0]).toMatchObject({volume:water,seats:plan.seats,capacity:Math.floor((q.area+g.cell(neighbor).area)*500)});
  expect(CoastSession.restore(improved,structuredClone(app.save())).view).toEqual(app.view);
});

it('keeps a guest route intact from discovery through payment and return on the new island',()=>{
  const app=new CoastSession(improved,1),path=openPool(app);
  expect(app.view.pools[0].route).toEqual([app.view.station,...path]);
  const stages=new Set<string>();
  for(let i=0;i<180&&app.view.departed===0;i++){
    app.step();
    const guest=app.view.guests.find(g=>g.number===1);
    if(!guest||stages.has(guest.stage))continue;
    stages.add(guest.stage);
    if(guest.stage==='walking'||guest.stage==='returning'){
      const saved=app.save();
      expect(app.perform({tool:'erase',tile:path.at(-1)!})).toMatchObject({ok:false,error:expect.stringContaining('回站')});
      expect(app.save()).toEqual(saved);
      if(guest.stage==='returning')expect(app.view.money.cashMon).toBe(261);
    }
  }
  expect([...stages]).toEqual(['waiting','walking','bathing','returning','boarding']);
  expect(app.view.departed).toBeGreaterThan(0);
  expect(CoastSession.restore(improved,structuredClone(app.save())).view).toEqual(app.view);
});
