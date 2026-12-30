import { expect, it } from 'vitest';
import { coastConfig } from '../../content/load';
import { islandElevations } from '../../domain/coastElevation';
import { coastGrid } from '../../domain/dualIsland';
import { SpringDiscovery } from '../../domain/springDiscovery';
import { drawing } from './field';
import { FieldMap } from './geometry';
import { actions, notes } from './journal';

const grid = coastGrid(1,{...coastConfig.coast.grid,quality:'pole-aware-v1'});
const frame = grid.survey.map(t=>t.i);
const heights = islandElevations(grid);
const options = {filling:false,tracing:false,helping:false};

it('拼接只消去真正共边的坑壁，回填的草岛和对角坑各自收口',()=>{
  const map = new FieldMap(grid,968,695,frame,false);
  const count = (ids:number[]) => map.region(ids).match(/Z/g)?.length;
  expect(count([183,181])).toBe(1);
  expect(count([183,184])).toBe(2);
  expect(count(frame.filter(id=>id!==184))).toBe(2);
  expect(count(frame)).toBe(1);
});

it.each([[968,695],[390,370],[320,310]])('探泉图 %d × %d 只绘制已揭线索，触点跟随本局共边', (w,h)=>{
  const game = new SpringDiscovery(grid,{heightM:id=>heights[id]});
  const map = new FieldMap(grid,w,h,frame,false);
  const start = new FieldMap(grid,w,h,[game.snapshot().hotStone],false);
  const initial = drawing(start,game.snapshot(),options);
  expect(initial).not.toMatch(/插签|松盖|竹盖|石盖/);
  expect(initial.match(/data-id="\d+"/g)).toEqual(['data-id="183"']);
  expect(start.site(183).x).toBeCloseTo(w/2);

  for (const id of [183,181,182,46,91,311,184,268,45]) {
    const p = map.site(id);
    expect(map.pick(p)?.i).toBe(id);
    expect(p.x).toBeGreaterThan(0);
    expect(p.x).toBeLessThan(w);
    expect(p.y).toBeGreaterThan(0);
    expect(p.y).toBeLessThan(h-58);
    expect(game.act({type:'reveal',id}).ok).toBe(true);
    const v = game.snapshot();
    const field = drawing(map,v,options);
    expect(field).not.toMatch(/NaN|Infinity|undefined/);
    if (id===183) {
      expect(field).toContain('#map-stone');
      expect(field).not.toContain('>松<');
    }
    for (const rock of v.rocks) for (const other of rock.grooves)
      expect(map.joint(rock.id,other)).toEqual(map.joint(other,rock.id));
    const targets = [...field.matchAll(/data-action="reveal" data-id="(\d+)"/g)].map(m=>Number(m[1]));
    expect(targets).toEqual(v.frontier);
    if (v.stage==='dig') {
      expect(field).not.toContain('data-action="mark"');
      expect(actions(v,options,false)).not.toContain('data-action="confirm"');
    }
  }

  expect(actions(game.snapshot(),options,false)).toMatch(/data-action="confirm"[^>]*disabled/);
  for (const type of ['mark','confirm','open','open','open'] as const)
    expect(game.act({type,id:91}).ok).toBe(true);
  const flow = game.snapshot();
  const wide = new FieldMap(grid,w,h,[...frame,...flow.stream,flow.bank!],true);
  const route = drawing(wide,flow,options);
  expect(route).toContain('取水岸');
  expect(route).toContain('入海口');
  expect(route).not.toMatch(/NaN|Infinity|undefined|竹盖|石盖/);
  const trace = {...options,tracing:true};
  expect(notes(flow,trace)).toContain('竹盖');
  expect(drawing(map,flow,trace)).not.toContain('data-action');
});
