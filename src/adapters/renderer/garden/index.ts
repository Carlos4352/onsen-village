import type {DecorationId} from '../../../domain/decorations';
import type {Batch,CoastAssets,ModelId} from '../coastAssets';
import {GardenPainter} from './painter';
import {bamboo,pine,hydrangea,rockery,basin} from './nature';
import {bench,parasol,fence,banner,lantern} from './furniture';

// Changing the model behind an existing key must not affect saves or placement.
type Model={baked?:ModelId;draw:(d:GardenPainter)=>void;blocksCamera:boolean};
const models:Record<DecorationId,Model>={
  lamp:{draw:d=>d.model('lamp',-.04,.71,-Math.PI/2),blocksCamera:true},
  bamboo:{baked:'g03',draw:bamboo,blocksCamera:true},
  pine:{baked:'g01',draw:pine,blocksCamera:true},
  hydrangea:{baked:'g02',draw:hydrangea,blocksCamera:false},
  rockery:{baked:'g04',draw:rockery,blocksCamera:false},
  basin:{baked:'g05',draw:basin,blocksCamera:false},
  bench:{baked:'g06',draw:bench,blocksCamera:false},
  parasol:{baked:'g07',draw:parasol,blocksCamera:true},
  fence:{baked:'g08',draw:fence,blocksCamera:false},
  banner:{baked:'g09',draw:banner,blocksCamera:true},
  lantern:{baked:'g10',draw:lantern,blocksCamera:true},
};

export const blocksCamera=(id:DecorationId)=>models[id].blocksCamera;

export function drawDecoration(batch:Batch,kit:CoastAssets,id:DecorationId,x:number,z:number,yaw=0,groundY=0){
  const {draw,baked}=models[id];
  if(baked&&kit.has(baked))batch.model(baked,x,groundY,z,yaw);
  else draw(new GardenPainter(batch,kit,x,z,yaw,groundY));
}
