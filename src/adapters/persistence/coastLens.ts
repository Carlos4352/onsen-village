import {defaultLens,sanitizeLens,type CoastLens} from '../../ports/coastLens';

// This preference belongs to the display, never to an island or its simulation journal.
const key='bor-onsen-field-camera-v1';
export function loadLens():CoastLens {
  try{return sanitizeLens(JSON.parse(localStorage.getItem(key)??'null'));}
  catch{return defaultLens;}
}
export function storeLens(values:CoastLens){
  try{localStorage.setItem(key,JSON.stringify(values));return true;}
  catch{return false;}
}
