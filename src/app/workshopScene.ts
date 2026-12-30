import {cameraScene} from './coastCameraScene'
import {coastConfig} from '../content/load'
import type {DecorationId} from '../domain/decorations'
import type {Place} from '../application/workshopFloor'

// 试玩只在地图 1 摆这一套。朝向为绕 Y 轴转过的弧度，局部 +Z 对着操作者。
export const trialStartPoint={x:13.25,z:1.4}
export const trialPlaces: readonly Place[] = [
  {id: 'garden', x: 17.53, z: 8.35, yaw: -2.65},
  {id: 'tea', x: 12.9, z: 9.4, yaw: 2.96},
  {id: 'dango', x: 10.6, z: 9.4, yaw: 2.63},
  {id: 'herbs', x: 9.05, z: 6.5, yaw: 1.55},
];

export function workshopScene() {
  const island=cameraScene(coastConfig)
  const garden:[number,number,DecorationId,number?][]=[
    [41,1,'hydrangea'],[41,3,'bamboo'],[65,1,'pine'],[32,3,'bamboo'],[41,0,'fence',2],
    [32,0,'hydrangea'],[18,0,'pine'],[10,1,'bamboo'],[64,1,'parasol'],[10,0,'pine'],
    [10,3,'hydrangea'],[64,0,'fence',1],[7,1,'bamboo'],[11,1,'hydrangea'],[15,3,'lamp'],[7,2,'pine'],
  ]
  for(const [i,j,decoration,turn=0] of garden){
    const result=island.perform({tool:'lamp',tile:{i,j},decoration,turn})
    if(!result.ok) throw Error(result.error)
  }
  // 从原有的入浴路引出两条短支路，给药圃和摊位留出通道。
  for(const [i,j] of [[26,2],[26,3],[2,3],[36,0],[49,3],[36,1]]){
    const result=island.perform({tool:'road',tile:{i,j}})
    if(!result.ok) throw Error(result.error)
  }
  if(!island.move(trialStartPoint.x,trialStartPoint.z)) throw Error('手作试玩缺少起点')
  return island
}
