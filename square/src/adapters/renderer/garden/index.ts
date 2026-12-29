import type {DecorationId} from '../../../domain/decorations';
import type {Batch,CoastAssets} from '../coastAssets';
import {GardenPainter} from './painter';
import {bamboo,pine,hydrangea,rockery,basin} from './nature';
import {bench,parasol,fence,banner,lantern} from './furniture';

// Changing the model behind an existing key must not affect saves or placement.
type Model={draw:(d:GardenPainter)=>void;blocksCamera:boolean};
const models:Record<DecorationId,Model>={
  lamp:{draw:d=>d.model('lamp',-.04,.71,-Math.PI/2),blocksCamera:true},
  bamboo:{draw:bamboo,blocksCamera:true},
  pine:{draw:pine,blocksCamera:true},
  hydrangea:{draw:hydrangea,blocksCamera:false},
  rockery:{draw:rockery,blocksCamera:false},
  basin:{draw:basin,blocksCamera:false},
  bench:{draw:bench,blocksCamera:false},
  parasol:{draw:parasol,blocksCamera:true},
  fence:{draw:fence,blocksCamera:false},
  banner:{draw:banner,blocksCamera:true},
  lantern:{draw:lantern,blocksCamera:true},
};

export const blocksCamera=(id:DecorationId)=>models[id].blocksCamera;

export function drawDecoration(batch:Batch,kit:CoastAssets,id:DecorationId,x:number,z:number,yaw=0){
  models[id].draw(new GardenPainter(batch,kit,x,z,yaw));
}
