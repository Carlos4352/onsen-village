import {expect,it} from 'vitest'
import {Mesh,MeshStandardMaterial,type BufferGeometry} from 'three/webgpu'
import {CoastAssets,modelIds} from '../src/adapters/renderer/coastAssets'
import {CoastTerrain} from '../src/adapters/renderer/coastTerrain'
import {DuoCorner} from '../src/adapters/renderer/duoCorner'
import {DuoSurface,turfDrop} from '../src/adapters/renderer/duoSurface'
import {SpringScenery} from '../src/adapters/renderer/spring3d'
import {SpringSoil} from '../src/adapters/renderer/spring3d/soil'
import {SpringSession} from '../src/application/springSession'
import {terraceConfig} from '../src/content/load'
import {islandRelief} from '../src/domain/coastElevation'
import {DualGrid} from '../src/domain/dualGrid'
import {coastGrid} from '../src/domain/dualIsland'
import {pointInPolygon} from '../src/domain/geometry'
import {SpringField} from '../src/domain/springDiscovery/field'
import {key} from '../src/domain/tilemap'
import {bankSource,groundSource} from './coastTile'
import {cornerSource} from './duoKit'

function triangles(mesh:BufferGeometry){
  const index=mesh.index!.array,list:string[]=[]
  for(let i=0;i<index.length;i+=3)list.push(index[i]+'/'+index[i+1]+'/'+index[i+2])
  return list.sort().join(' ')
}

it('换土纹只重排同一批坑底三角形，保留真实角件、世界 UV、切线与坡面',()=>{
  const master=new DuoCorner(cornerSource())
  const fans=new Set<number>()
  for(const seed of [1,2,7,42,183]){
    const grid=coastGrid(seed,terraceConfig.coast.grid)
    const {ramps,elevations}=islandRelief(grid)
    const holes=new Set(grid.survey.map(t=>t.i))
    for(const id of holes)fans.add(grid.cells[id].fan!.sectors.length)
    const states=new DualGrid(grid,'junctions').resolve(t=>holes.has(t.i)?'dug':'land')
    const drop=seed%2?.25:.5
    const paint=new Map(grid.cells.map(({id})=>[key(id),{
      height:elevations[id.i]-turfDrop-(holes.has(id.i)?drop:0),color:0x956041,tint:1}]))
    const build=(split:boolean)=>new DuoSurface(master,grid,states,paint,seed,false,ramps,split).build()
    const plain=build(false),surface=build(true)
    try{
      expect(plain.deck.groups).toHaveLength(0)
      expect(surface.stats).toEqual(plain.stats)
      for(const part of ['deck','edge'] as const){
        const g=surface[part],base=plain[part]
        expect(triangles(g)).toBe(triangles(base))
        for(const name of ['position','normal','color','tangent','uv','uv1']){
          const src=base.getAttribute(name).array,actual=g.getAttribute(name).array
          expect(actual.length===src.length&&actual.every((x,i)=>x===src[i])).toBe(true)
        }
      }
      const {deck}=surface,[grass,soil]=deck.groups
      expect(deck.groups).toHaveLength(2)
      expect(grass).toMatchObject({start:0,materialIndex:0})
      expect(soil).toMatchObject({start:grass.count,materialIndex:1})
      expect(soil.count).toBeGreaterThan(0)
      expect(grass.count+soil.count).toBe(deck.index!.count)
      const vertex=deck.getAttribute('position'),uv=deck.getAttribute('uv1')
      const levels=new Set([...holes].map(id=>Math.fround(elevations[id]-turfDrop-drop)))
      for(let i=soil.start;i<deck.index!.count;i++){
        const v=deck.index!.getX(i)
        expect(levels.has(vertex.getY(v))).toBe(true)
        expect(uv.getX(v)).toBeCloseTo(vertex.getX(v)/1.35,5)
        expect(uv.getY(v)).toBeCloseTo(vertex.getZ(v)/1.35,5)
      }
      for(const tile of grid.survey)expect(surface.outline(tile)).toEqual(plain.outline(tile))
    }finally{
      for(const f of [plain,surface]){f.deck.dispose();f.edge.dispose()}
    }
  }
  expect([...fans]).toEqual(expect.arrayContaining([3,4,5]))
})

it('原草地只在揭土后多一个土面材质分组，回填还原，再揭土复用',async()=>{
  const kit=new CoastAssets()
  await kit.load(modelIds.filter(id=>id==='ground'||id==='duo_corner'||id.startsWith('bank_')),async id=>
    new Mesh(id==='ground'?groundSource():id==='duo_corner'?cornerSource():bankSource(id),new MeshStandardMaterial()))
  const game=new SpringSession(terraceConfig,1)
  const terrain=new CoastTerrain(kit),soil=new SpringSoil(game.view.grid,game.view.seed)
  const refresh=()=>terrain.update(game.view,game.clearance(),soil.update(game.survey))
  try{
    refresh()
    const turf=terrain.root.children.find(o=>o instanceof Mesh) as Mesh
    const grass=turf.material,count=terrain.root.children.length
    const materials=()=>Array.isArray(turf.material)?turf.material:[turf.material]
    expect(grass).toBeInstanceOf(MeshStandardMaterial)
    const id=game.goal!
    expect(game.act('reveal',id).ok).toBe(true)
    refresh()
    const mud=soil.update(game.survey)!
    expect(mud.map?.channel).toBe(1)
    expect(materials()[0]).toBe(grass)
    expect(materials()[1]).toBe(mud)
    expect(turf.geometry.groups).toHaveLength(2)
    expect(terrain.root.children).toHaveLength(count)
    expect(game.act('fill',id).ok).toBe(true)
    refresh()
    expect(turf.geometry.groups).toHaveLength(0)
    expect(turf.material).toBe(grass)
    expect(game.act('reveal',id).ok).toBe(true)
    refresh()
    expect(materials()[1]).toBe(mud)
  }finally{terrain.dispose();soil.dispose();kit.dispose()}
})

it.each([
  {seed:218,id:270,exposed:[],neighbour:309},
  {seed:462,id:119,exposed:[103,99,55],neighbour:120},
])('岩床 $seed 在窄格旁继续揭土，已露出的板岩和碎屑仍在原位',({seed,id,exposed,neighbour})=>{
  const grid=coastGrid(seed,terraceConfig.coast.grid)
  const {ramps,elevations}=islandRelief(grid),master=new DuoCorner(cornerSource())
  const dual=new DualGrid(grid,'junctions'),q=grid.cells[id]
  const original=new SpringField(grid).snapshot().shallow
  const base={warm:false,vent:false,edges:[],grooves:[],broken:false}
  const sample=(open:boolean)=>{
    const holes=new Set([id,...exposed])
    if(open)holes.add(neighbour)
    const rocks=[...holes].map(n=>({...base,id:n,cap:n===id?'石' as const:undefined}))
    const states=dual.resolve(t=>holes.has(t.i)?'dug':'land')
    const paint=new Map(grid.cells.map(({id:t})=>[key(t),{
      height:elevations[t.i]-turfDrop-(holes.has(t.i) ? .5 : 0),color:0x956041,tint:1}]))
    const surface=new DuoSurface(master,grid,states,paint,seed,false,ramps,true).build()
    const rim=surface.outline(q.id)!
    const scene=new SpringScenery(grid,elevations,n=>surface.outline(grid.cells[n].id)!,seed)
    try{
      scene.update({shallow:{...original,hotStone:id,depthM:.5,rocks},points:0,unlocked:false})
      const vertices:number[]=[]
      for(const item of scene.root.children){
        if(!(item instanceof Mesh))continue
        const p=item.geometry.getAttribute('position')
        for(let i=0;i<p.count;i++){
          if(!pointInPolygon({x:p.getX(i),z:p.getZ(i)},rim))throw Error('板岩或碎片超出开挖轮廓')
          vertices.push(p.getX(i),p.getY(i),p.getZ(i))
        }
      }
      expect(vertices.length).toBeGreaterThan(100)
      return {rim,vertices}
    }finally{scene.dispose();surface.deck.dispose();surface.edge.dispose()}
  }
  const before=sample(false),after=sample(true)
  expect(before.rim).not.toEqual(after.rim)
  expect(after.vertices).toEqual(before.vertices)
})
