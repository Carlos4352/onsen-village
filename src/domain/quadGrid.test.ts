import {expect,it} from 'vitest';
import {coastConfig} from '../content/load';
import {QuadGrid,sub,gap,cross,offset,dot} from './quadGrid';
import {bindSquare,mapSquare,mapHeight} from './quadCage';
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
it('hexagonal lattice has deterministic pairings and welded, convex cells without gaps',()=>{
  expect(map(1).vertices).toEqual(map(1).vertices);
  expect(map(2).vertices).not.toEqual(map(1).vertices);
  const {pitch,radius}=coastConfig.coast.grid;
  for(let seed=0;seed<32;seed++) {
    const g=map(seed), {pairs,triangles,unpaired,quads}=g.stats;
    expect(triangles).toBe(radius*radius*6);
    expect(pairs*2+unpaired).toBe(triangles);
    expect(4*pairs+3*unpaired).toBe(quads);
    let border=0,area=0;
    for(const q of g.cells) {
      if(key(g.at(q.center)!)!==key(q.id))throw Error('格心拾取失败');
      area+=q.area;
      for(let i=0;i<4;i++){
        const [a,b,c]=[q.points[i],q.points[(i+1)%4],q.points[(i+2)%4]];
        if(cross(sub(b,a),sub(c,b))<=0)throw Error('松弛产生翻面');
        const other=q.sides[i];if(!other){border++;continue;}
        const peer=g.cell(other);
        const j=peer.sides.findIndex(t=>t&&same(t,q.id));
        if(peer.points[j]!==b||peer.points[(j+1)%4]!==a)throw Error('没有复用同一对反向顶点');
      }
    }
    expect(border).toBe(12*radius);
    expect(area).toBeCloseTo(1.5*Math.sqrt(3)*(radius*pitch)**2,7);
    const all=shape(g,g.cells.map(q=>q.id));
    expect(all.outer.signedArea).toBeCloseTo(area,7);
    expect(all.perimeterM).toBeCloseTo(6*radius*pitch,7);
    expect(all.islands).toHaveLength(0);
  }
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
        for(const [depth,width] of [[-.345,.302],[.533,.4],[.621,.352]]){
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
  expect(accepted).toBeGreaterThan(10000);expect(skipped).toBeGreaterThan(0);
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
