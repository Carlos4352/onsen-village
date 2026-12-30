import { Vector3 } from 'three/webgpu'
import { CoastAssets } from '../../src/adapters/renderer/coastAssets.ts'
import { coastModelUrl } from '../../src/adapters/renderer/coastModelUrl.ts'
import { CoastTerrain } from '../../src/adapters/renderer/coastTerrain.ts'
import { coastConfig } from '../../src/content/load.ts'
import { Coast, proposeRoad } from '../../src/domain/coast.ts'
import { gap, mid } from '../../src/domain/quadGrid.ts'
import { same, tangent } from '../../src/domain/tilemap.ts'

// A disposable, deterministic playthrough. Use the game's actual fitter,
// terrain, water volume and GLB loader. No player session or local storage.
export async function createAssembly(read) {
  const kit = new CoastAssets()
  const ids = ['ground', 'bank_straight', 'bank_concave', 'bank_convex', 'bank_ladder', 'bank_steps', 'c01', 'c02', 'c03', 'c14']
  await kit.load(ids, id => read(coastModelUrl(id, '../../')))
  return mode => {
    const game = new Coast(coastConfig, 1), tile = { i: 69, j: 0 }
    const act = (tool, at = tile, side) => {
      const result = game.act({tool, tile: at, side})
      if (!result.ok) throw Error(result.error)
    }
    const dig = (at, count) => {
      for (let i = 0; i < count; i++) act('dig', at)
    }
    const grass = mode === 'grass', tier = mode === 'tier', trench = mode === 'trench'
    const soil = mode === 'soil' || tier || trench, expanded = mode === 'pool'
    if (!grass) dig(tile, 4)
    let focus = game.grid.center(tile), direction = {x:1, z:0}, label = '四铲 · 深 1 米'
    if (grass) {
      focus = game.grid.center({ i: 25, j: 2 })
      label = '同高草地 · 无格线'
    } else if (trench || tier) {
      const [a, b, c, d] = game.grid.cell(tile).sides
      dig(a, 4)
      dig(d, 4)
      focus = mid(game.grid.center(a), game.grid.center(d))
      label = '三格连挖 · 深 1 米'
      if (tier) {
        dig(b, 1)
        dig(c, 2)
        focus = game.grid.center(tile)
        label = '五格 · 三档深度'
      }
    } else if (!soil) {
      act('build')
      act('entry', tile, 3)
      if (mode === 'steps') act('entry', tile, 3)
      const initial = game.snapshot().pools[0].door
      if (expanded) for (const near of game.grid.adjacent(tile)) {
        if (same(near, initial.dry)) continue
        act('dig', near)
        act('dig', near)
        act('build', near)
      }
      const view = game.snapshot()
      for (const next of proposeRoad(view, view.pools[0]).slice(1)) act('road', next)
      if (expanded) for (let i = 0; i < 65; i++) game.step()
      const { door, shape } = game.snapshot().pools[0]
      direction = tangent(door)
      focus = door.slot
      label = expanded ? shape.cells.length + ' 格连池' : '岸长 ' + gap(door.start, door.end).toFixed(3) + ' 米'
    }
    const terrain = new CoastTerrain(kit)
    terrain.update(game.snapshot())
    const along = new Vector3(direction.x, 0, direction.z)
    const wet = new Vector3(-direction.z, 0, direction.x)
    const center = new Vector3(focus.x, soil ? -.17 : -.04, focus.z)
    if (!soil && !grass) center.addScaledVector(wet, expanded ? .87 : .33)
    const offset = wet.clone().multiplyScalar(2.26).addScaledVector(along, -.91)
    offset.y = soil ? 2.8 : 2.02
    if (grass) offset.set(.8, 2.1, 3.35)
    if (mode === 'soil') offset.set(.45, 2.29, 1.62)
    if (trench) offset.set(1.87, 4.68, 2.23)
    if (tier) offset.set(-2.95, 4.6, -2.29)
    if (expanded) offset.multiplyScalar(2)
    return {root: terrain.root, focus: center, offset, label, dispose: () => terrain.dispose()}
  }
}
