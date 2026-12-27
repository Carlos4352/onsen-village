import {expect,it} from 'vitest';
import {coastConfig} from '../content/load';
import {QuadGrid,sub,gap,cross,offset,dot} from './quadGrid';
import {bindSquare,mapSquare,mapHeight,mapSweep,turnSegments} from './quadCage';
import {tangent,key,same} from './tilemap';
import {entrances,fitBanks,fitPoint} from './quadFit';
import {pointInPolygon} from './geometry';
import type {Tile} from './types';

function map(seed:number){return new QuadGrid(seed,coastConfig.coast.grid);}
function shape(g:QuadGrid,tiles:Tile[]){
 const s=g.trace(tiles);
 if(!s.ok)throw Error(s.error);
 return s.value;
}
it('larger irregular island has deterministic pairings and welded, convex cells without gaps',()=>{
  expect(map(1).vertices).toEqual(map(1).vertices);
  expect(map(2).vertices).not.toEqual(map(1).vertices);
  let diamonds=0,count=0,angleError=0;
  for(let seed=0;seed<32;seed++) {
    const g=map(seed), {pairs,triangles,unpaired,quads}=g.stats;
    expect(triangles).toBeGreaterThan(108);
    expect(pairs*2+unpaired).toBe(triangles);
    expect(4*pairs+3*unpaired).toBe(quads);
    let border=0,area=0;
    for(const q of g.cells) {
      if(key(g.at(q.center)!)!==key(q.id))throw Error('格心拾取失败');
      area+=q.area;count++;
      let smallestDeviation=90;
      for(let i=0;i<4;i++){
        const [a,b,c]=[q.points[i],q.points[(i+1)%4],q.points[(i+2)%4]];
        if(cross(sub(b,a),sub(c,b))<=0)throw Error('松弛产生翻面');
        const deviation=Math.abs(Math.asin(dot(sub(b,a),sub(c,b))/(gap(a,b)*gap(b,c))))*180/Math.PI;
        angleError+=deviation;
        smallestDeviation=Math.min(smallestDeviation,deviation);
        const other=q.sides[i];if(!other){border++;continue;}
        const peer=g.cell(other);
        const j=peer.sides.findIndex(t=>t&&same(t,q.id));
        if(peer.points[j]!==b||peer.points[(j+1)%4]!==a)throw Error('没有复用同一对反向顶点');
      }
      if(smallestDeviation>14)diamonds++;
    }
    expect(area).toBeGreaterThan(304);
    const station=g.cell(g.station);
    expect(station.points.some((p,i)=>!station.sides[i]&&p.z===0&&station.points[(i+1)%4].z===0)).toBe(true);
    expect(Math.max(...g.vertices.map(p=>p.x))).toBe(g.width);
    expect(Math.max(...g.vertices.map(p=>p.z))).toBe(g.depth);
    const all=shape(g,g.cells.map(q=>q.id));
    expect(all.outer.signedArea).toBeCloseTo(area,7);
    expect(all.outer.edges).toHaveLength(border);
    expect(all.outer.edges.filter(e=>e.corner==='convex').length).toBeGreaterThan(2);
    expect(all.perimeterM).toBeCloseTo(all.outer.edges.reduce((n,e)=>n+gap(e.start,e.end),0),7);
    expect(all.islands).toHaveLength(0);
  }
  // Original locked boundary: 19.35 degrees mean error, 44% diamond-like faces.
  expect(angleError/(4*count)).toBeLessThan(12);
  expect(diamonds/count).toBeLessThan(.04);
});
it('cage weights map a square template and match all intermediate samples in reverse order',()=>{
  const g=map(7);
  expect(mapHeight(bindSquare(.5,.5),[0,0,0,0],[1,2,3,4],.25)).toEqual(.625);
  for(const q of g.cells) {
    expect(mapSquare(bindSquare(.5,.5),q.points)).toEqual(q.center);
    const next=q.sides[0];if(!next)continue;
    const other=g.cell(next),j=other.sides.findIndex(t=>t&&same(t,q.id));
    const oriented=[...other.points.slice(j),...other.points.slice(0,j)];
    for(const t of [0,.125,.25,.5,.625,.75,1]){
      expect(gap(mapSquare(bindSquare(t,0),q.points),mapSquare(bindSquare(1-t,0),oriented))).toBeLessThan(1e-10);
    }
  }
});
it('checks every cell in 100 seeds for doorway reach, slope and dry-side clearance',()=>{
  let accepted=0, skipped=0;
  for(let seed=0;seed<100;seed++){
    const g=map(seed);let sources=0;
    for(const q of g.cells) {
      const s=shape(g,[q.id]),choices=entrances(g,s);
      if(!choices.length){skipped++;continue;}
      accepted++;
      if(g.survey.some(t=>same(t,q.id)))sources++;
      for(const gate of choices) {
        const t=tangent(gate),across={x:-t.z,z:t.x};
        for(const [depth,width] of [[-.345,.32],[-.26,.395],[.533,.4],[.621,.352]]){
          const poly=depth<0?g.cell(gate.dry):q;
          for(const sign of [-1,1]){
            const p=offset(offset(gate.slot,t,sign*width),across,depth);
            if(!pointInPolygon(p,poly.points))throw Error('刚性件与相邻面冲突');
          }
        }
      }
    }
    expect(sources).toBeGreaterThan(0);
  }
  expect(accepted/(accepted+skipped)).toBeGreaterThan(.95);expect(skipped).toBeGreaterThan(0);
});
it('preserves a positive profile width at tight fillets, island returns and pinned entrances',()=>{
  const grid=map(1),samples=[-.33,-.30,-.16,-.025,0,.015,.025];
  const shapes=grid.survey.flatMap(tile=>[
    shape(grid,[tile]),shape(grid,grid.cells.map(q=>q.id).filter(t=>!same(t,tile))),
  ]);
  for(let mask=1;mask<1<<grid.survey.length;mask++){
    const option=grid.trace(grid.survey.filter((_,i)=>mask&1<<i));
    if(option.ok)shapes.push(option.value);
  }
  const checked=new Set<string>();
  let smallest=Infinity;
  for(const s of shapes)for(const gate of [undefined,...entrances(grid,s)]){
    if(gate)smallest=Math.min(smallest,gap(gate.start,gate.end));
    for(const p of fitBanks(s,gate)){
      if(!p.corner)continue;
      const id=JSON.stringify(p);
      if(checked.has(id))continue;
      checked.add(id);
      let prior=samples.map(z=>mapSweep(p,0,z));
      for(let i=1;i<=turnSegments;i++){
        const ring=samples.map(z=>mapSweep(p,i/turnSegments,z));
        for(let j=1;j<ring.length;j++){
          const a=prior[j-1],b=prior[j],c=ring[j-1],d=ring[j];
          if(cross(sub(c,a),sub(b,a))<=0||cross(sub(d,b),sub(d,c))<=0)
            throw Error('转角处的截面相交 '+id);
        }
        prior=ring;
      }
    }
  }
  expect(checked.size).toBeGreaterThan(100);
  expect(smallest).toBeLessThan(1.1);
});
it('keeps the lowest stair and rail posts inside the rounded wet contour on shallow cells',()=>{
  for(const [seed,i] of [[38,36],[42,20],[86,41]]){
    const g=map(seed),s=shape(g,[{i,j:2}]);
    const door=entrances(g,s).find(e=>same(e.dry,{i,j:1}))!;
    const t=tangent(door),n={x:-t.z,z:t.x},parts=fitBanks(s,door,'steps');
    for(const [depth,width,reach] of [[0,.3195,.615],[.025,.384,.47]]){
      const contour=parts.flatMap(piece=>{
        const count=piece.corner?turnSegments:1;
        return Array.from({length:count},(_,j)=>mapSweep(piece,j/count,depth));
      });
      for(const sign of [-1,1]){
        const p=offset(offset(door.slot,t,sign*width),n,reach);
        expect(pointInPolygon(p,contour)).toBe(true);
      }
    }
  }
});
it('matches all eight section samples through oblique turns, islands and rigid doors',()=>{
  let sections=0;
  for(const seed of [1,3,5,19,27,101]) {
    const g=map(seed);
    const shapes=g.cells.map(q=>shape(g,[q.id]));
    shapes.push(shape(g,g.cells.filter(q=>!same(q.id,g.survey[0])).map(q=>q.id)));
    for(const s of shapes) {
      const door=entrances(g,s)[0],pieces=fitBanks(s,door,seed%3?'ladder':'steps');
      const rigid=pieces.filter(p=>p.part==='ladder'||p.part==='steps');
      expect(rigid.length).toBe(door?1:0);
      for(const piece of rigid) {
        expect(gap(piece.a.at,piece.b.at)).toBeCloseTo(1,10);
        expect(dot(sub(piece.b.at,piece.a.at),piece.a.across)).toBeCloseTo(0,10);
        expect(gap(fitPoint(piece,.4,.53),fitPoint(piece,-.4,-.345))).toBeCloseTo(Math.hypot(.8,.875),10);
      }
      for(const p of pieces) {
        const next=pieces.find(other=>gap(other.a.at,p.b.at)<1e-8);
        if(!next)throw Error('岸线未闭合');
        for(const z of [-.32,0,0,.025,.015,-.3,-.33,-.32]){
          const sign=p.part==='concave'?1:-1;
          const end=p.corner?fitPoint(p,-sign*z,.5*sign):fitPoint(p,.5,z);
          if(gap(end,fitPoint(next,-.5,z))>.000001)throw Error('接口未对齐');
          sections++;
        }
      }
    }
  }
  expect(sections).toBeGreaterThan(20_000);
});
