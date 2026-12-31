import * as T from 'three/webgpu';
import type {Cap} from '../../../domain/springDiscovery/types';

// Coordinates are in units of the slab radius. +U follows local X, +V follows
// local -Z. The same basis is used for the height differences and mesh tangents.
const size=224,faceSpan=2.32,span=faceSpan/.78,step=span/size;
export const imprintUV=(x:number,z:number)=>[.5+x/faceSpan,.5-z/faceSpan];

function impression(name:Cap,includeCracks:boolean){
  const field=new Float32Array(size*size);
  const lower=(v:number)=>Math.max(0,Math.floor((v+span/2)/step));
  const upper=(v:number)=>Math.min(size-1,Math.ceil((v+span/2)/step));
  // Positive values are depth below the face. A tapered stem cuts a rounded
  // trough. A leaf has a broader hollow and narrows to a point at either end.
  function stroke(x:number,y:number,u:number,v:number,r:number,leaf=false){
    const dx=u-x,dy=v-y,length=dx*dx+dy*dy;
    const endX=upper(Math.max(x,u)+r),endY=upper(Math.max(y,v)+r);
    for(let j=lower(Math.min(y,v)-r);j<=endY;j++)for(let i=lower(Math.min(x,u)-r);i<=endX;i++){
      const a=(i+.5)*step-span/2-x,b=(j+.5)*step-span/2-y;
      const t=T.MathUtils.clamp((a*dx+b*dy)/length,0,1);
      const width=r*(leaf ? .035+.965*Math.sin(t*Math.PI)**.72 : 1-.61*t);
      const q=1-((a-t*dx)**2+(b-t*dy)**2)/(width*width);
      const k=j*size+i;
      if(q>0)field[k]=Math.max(field[k],Math.min(.059,width*.72)*q**1.26);
    }
  }
  if(name==='松'){
    stroke(-.57,-.37,.032,.077,.059);
    stroke(-.14,-.062,.47,.29,.046);
    // Fans of paired needles, branching from the woody stem.
    for(const [x,y,angle,radius] of [[-.32,-.18,1.65,.48],[.004,.047,1.04,.42],
      [.252,.2,.11,.39],[-.035,.014,-.77,.488]]){
      for(let n=-2;n<=2;n++){
        const a=angle+n*.388,l=radius*(1-.068*n*n);
        stroke(x,y,x+l*Math.cos(a),y+l*Math.sin(a),.044);
      }
    }
  }else if(name==='竹'){
    stroke(-.566,-.31,.042,.026,.043);
    stroke(-.07,-.033,.421,.32,.028);
    stroke(-.29,-.151,-.235,.445,.103,true);
    stroke(-.118,-.071,.278,-.423,.115,true);
    stroke(.06,.085,.638,-.08,.103,true);
    stroke(.084,.107,.283,.487,.084,true);
    stroke(-.291,-.139,-.597,.161,.075,true);
  }else{
    // Unequal pebble sockets, with a steep shoulder and a dished floor.
    const pits=[[-.318,.198,.251,.145,-.45],[.185,.18,.196,.245,.54],
      [-.17,-.209,.29,.176,.19],[.395,-.183,.126,.089,-.7]];
    for(const [x,y,a,b,angle] of pits){
      const cos=Math.cos(angle),sin=Math.sin(angle);
      for(let j=0;j<size;j++)for(let i=0;i<size;i++){
        const dx=(i+.5)*step-span/2-x,dy=(j+.5)*step-span/2-y;
        const u=(dx*cos+dy*sin)/a,v=(dy*cos-dx*sin)/b;
        const q=1-u*u-v*v+.037*Math.sin(7*u+v);
        if(q>0)field[j*size+i]=Math.max(field[j*size+i],Math.min(.092,b*.61)*q**.85);
      }
    }
  }
  if(!includeCracks)return field;
  // Hairline splitting of the upper lamina at the broken edge.
  stroke(1.014,-.235,.749,-.214,.017);
  stroke(.749,-.214,.58,-.299,.01);
  stroke(-.458,.756,-.403,.604,.018);
  stroke(-.403,.604,-.295,.51,.01);
  return field;
}

/** Positive depths only, without bedding, chips or light. Row zero is the bottom (+V up). */
export function slatePrint(name:Cap):{size:number;depth:Float32Array}{
  return {size,depth:impression(name,false)};
}

function texture(bytes:Uint8Array,srgb:boolean){
  const tex=new T.DataTexture(bytes,size,size);
  tex.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.anisotropy=4;
  tex.needsUpdate=true;
  return tex;
}

// Smoothly interpolate independent lattice samples. A product of two
// periodic waves aliases into concentric rings when seen close to the face.
function stoneGrain(seed:number){
  const samples=new Float32Array(256*256);
  for(let i=0;i<samples.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    samples[i]=seed/2147483648-1;
  }
  const read=(x:number,y:number)=>samples[(x&255)+((y&255)<<8)];
  return (x:number,y:number)=>{
    const i=Math.floor(x),j=Math.floor(y);
    const u=x-i,v=y-j,a=u*u*(3-2*u),b=v*v*(3-2*v);
    return (1-b)*((1-a)*read(i,j)+a*read(i+1,j))+b*((1-a)*read(i,j+1)+a*read(i+1,j+1));
  };
}

/** A small tangent-space relief map plus subtle pore darkening. The material
 * carries no directional shadow, so turning or levering the plate changes the light. */
function bake(name:Cap){
  const depth=impression(name,true),noise=stoneGrain(name.charCodeAt(0));
  const tint=new Uint8Array(4*depth.length),normal=new Uint8Array(4*depth.length);
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const k=j*size+i;
    const bedding=noise(i*.029,j*.029);
    const cross=j+i*.396+5*bedding,along=i-j*.36;
    const strata=noise(along*.015,cross*.139);
    const grain=noise(along*.053,cross*.464);
    const flake=Math.max(0,1-8*Math.abs(noise(along*.018,cross*.061)))*(.61+.37*bedding);
    const pore=noise(i,j);
    const occlusion=Math.min(24,depth[k]*585);
    const tone=bedding*10+strata*5+grain*3+flake*9+pore*3-occlusion;
    tint.set([128+tone,143+tone,148+tone-bedding*3,255],4*k);
    depth[k]+=.00054*pore+.0026*strata+.006*bedding+.0012*grain-.0019*flake;
  }
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const k=j*size+i;
    const u=i&&i<size-1?(depth[k+1]-depth[k-1])/(2*step):0;
    const v=j&&j<size-1?(depth[k+size]-depth[k-size])/(2*step):0;
    const f=127.5/Math.hypot(u,v,1);
    normal.set([Math.round(127.5+u*f),Math.round(127.5+v*f),Math.round(127.5+f),255],4*k);
  }
  return new T.MeshStandardMaterial({map:texture(tint,true),normalMap:texture(normal,false),
    vertexColors:true,metalness:0,roughness:.95,normalMapType:T.TangentSpaceNormalMap});
}

// While the coast loads, prepare the three generic reliefs once. Nothing is
// attached to the site or uploaded to the GPU until its actual rock is exposed.
export class SlateRelief {
  private readonly faces=new Map<Cap,T.MeshStandardMaterial>(
    (['松','竹','石'] as const).map(name=>[name,bake(name)]));

  get(name:Cap){return this.faces.get(name)!;}

  dispose(){
    for(const m of this.faces.values()){
      m.map!.dispose();m.normalMap!.dispose();m.dispose();
    }
    this.faces.clear();
  }
}
