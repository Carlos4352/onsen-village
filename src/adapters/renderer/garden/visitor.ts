import {Group,IcosahedronGeometry} from 'three/webgpu';
import {Batch,type CoastAssets} from '../coastAssets';
import {GardenPainter} from './painter';

// Robe, shadow, sash, skin, hair. The caller selects a swatch from the guest view.
const swatches=[
  [0x397b65,0x26594f,0xe5ae4b,0xd7f1d9,0x293f41],
  [0xbe4b3e,0x7b3239,0xefa83c,0xffe2ce,0x493039],
  [0x365f98,0x253c65,0x65c4b7,0xd4eef4,0x26364d],
] as const;
const ivory=0xfff1cf,ink=0x302832,gold=0xffca68;

// The face and hair need a smoother silhouette than the small costume details.
const portraits=new WeakMap<CoastAssets,IcosahedronGeometry>();
function portrait(kit:CoastAssets){
  const cached=portraits.get(kit);
  if(cached)return cached;
  const shape=new IcosahedronGeometry(.5,4);
  portraits.set(kit,shape);
  const release=()=>{
    portraits.delete(kit);
    shape.dispose();
    kit.shade.removeEventListener('dispose',release);
  };
  kit.shade.addEventListener('dispose',release);
  return shape;
}

/** A horned island guest. Origin at the sandals, +Z forward, waterline at 0.53 m. */
export function createVisitor(kit:CoastAssets,number:number):Group {
  const root=new Group(),batch=new Batch(kit);
  const d=new GardenPainter(batch,kit,0,0,0);
  const [robe,shadow,sash,skin,hair]=swatches[number%swatches.length];
  const {ball,bar,cone}=kit,face=portrait(kit);
  const flip=number%6>=3?-1:1;
  // Lacquered clogs, ankles, flared robe and a woven obi.
  for(const side of [-1,1]){
    d.draw(ball,0x623d2d,side*.074,.034,.027,.126,.068,.201);
    d.draw(bar,skin,side*.074,.111,0,.088,.128,.096);
  }
  d.draw(bar,shadow,0,.146,0,.348,.044,.296);
  d.draw(cone,robe,0,.467,0,.338,.648,.271);
  d.draw(bar,robe,0,.476,0,.307,.331,.235);
  d.draw(ball,robe,0,.611,0,.397,.173,.261);
  d.draw(bar,shadow,0,.411,0,.326,.102,.251);
  d.draw(bar,sash,0,.418,0,.332,.065,.259);
  d.draw(ball,sash,0,.411,-.145,.189,.104,.094);
  d.draw(bar,skin,0,.689,0,.119,.114,.129);
  for(const side of [-1,1]){
    // Sleeves slope towards the towel. The long folded hem hangs below each elbow.
    d.draw(ball,robe,side*.17,.596,.01,.13,.148,.146);
    d.beam(robe,[side*.162,.605,.013],[side*.204,.488,.044],.114);
    d.draw(ball,shadow,side*.182,.466,.058,.136,.178,.139,0,-side*.15);
    d.beam(robe,[side*.202,.49,.043],[side*.127,.559,.164],.117);
    d.beam(ivory,[side*.14,.547,.145],[side*.127,.559,.164],.119);
    d.beam(ivory,[side*.076,.678,.077],[-side*.033,.566,.157],.041);
    d.beam(shadow,[side*.102,.669,.077],[-side*.009,.555,.154],.033);
  }
  // Two hands curl around a folded bath towel. One panel falls over the sash.
  d.box(ivory,.026*flip,.522,.189,.157,.182,.048,0,-flip*.076);
  d.box(robe,.033*flip,.454,.215,.157,.012,.006,0,-flip*.076);
  d.box(sash,.034*flip,.469,.215,.157,.007,.006,0,-flip*.076);
  d.box(ivory,0,.585,.182,.292,.071,.098);
  for(const side of [-1,1]){
    d.draw(ball,skin,side*.128,.555,.199,.09,.089,.086);
    d.draw(ball,skin,side*.105,.579,.22,.047,.056,.044);
    d.box(shadow,side*.088,.587,.181,.01,.073,.102);
  }
  // A high hairline leaves the face legible from the tilted build camera.
  d.draw(face,hair,0,.858,-.043,.387,.358,.337);
  d.draw(face,skin,0,.842,.042,.358,.328,.32);
  d.draw(face,hair,0,.974,-.02,.331,.151,.267);
  d.draw(face,hair,-.062*flip,.97,.094,.186,.072,.113,0,flip*.26);
  for(const side of [-1,1]){
    d.draw(ball,skin,side*.178,.831,.026,.066,.089,.05);
    d.draw(ball,hair,side*.152,.915,.061,.06,.159,.113,0,side*.21);
    d.draw(ball,ink,side*.066,.862,.188,.04,.061,.031);
    d.draw(ball,ivory,side*.066-.005,.877,.201,.013,.014,.01);
    d.draw(ball,hair,side*.071,.914,.173,.059,.012,.012,0,side*-.16);
    d.draw(ball,0xe89980,side*.101,.819,.171,.061,.023,.018);
    d.draw(cone,gold,side*.12,1.035,.043,.088,.144,.088,0,-side*.265);
    d.draw(bar,0xb86b30,side*.106,.988,.043,.081,.022,.081,0,-side*.265);
    d.beam(ink,[0,.8,.196],[side*.018,.807,.195],.008);
  }
  d.draw(ball,sash,.191*flip,.778,.047,.033,.05,.032);
  batch.build(root);
  return root;
}
