import * as T from 'three/webgpu';

// Six cedar boards per metre. Measure the same plank pitch along the deck,
// the rails and the attached end pieces, independent of parcel size.
const size=192;
const tau=Math.PI*2;
function repeat(pixels:Uint8Array) {
  const t=new T.DataTexture(pixels,size,size);
  t.wrapS=t.wrapT=T.RepeatWrapping;
  t.generateMipmaps=true;
  t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;
  t.anisotropy=4;t.needsUpdate=true;
  return t;
}

/** Small periodic wood cut. The joint is a height recess in tangent space
 * with rough exposed fibres. No directional light is painted into the grain. */
export function cedarMaterial(){
  const count=size*size,height=new Float32Array(count);
  const color=new Uint8Array(count*4),normal=color.slice(),orm=color.slice();
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=(x+.5)/size,v=(y+.5)/size,k=y*size+x;
    const board=Math.floor(v*6),phase=board*2.48;
    const split=Math.min((v*6)%1,1-(v*6)%1);
    const groove=Math.exp(-((split/.048)**2));
    const run=tau*(v*43+.21*Math.sin(tau*u+phase)+.09*Math.sin(2*tau*(u+v)));
    const grain=Math.sin(run)*.64+.36*Math.cos(2*run+tau*u);
    const knot=Math.sin(tau*(u+v*3)+phase);
    const tone=231+10*Math.cos(phase)+5*grain+4*knot;
    height[k]=grain*.00023-groove*.004;
    color.set([tone,tone-3,tone-7,255],k*4);
    orm.set([255-142*groove,182+12*grain+32*groove,0,255],k*4);
  }
  const at=(x:number,y:number)=>height[((y+size)%size)*size+(x+size)%size];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const dx=(at(x-1,y)-at(x+1,y))*size*.5,dv=(at(x,y-1)-at(x,y+1))*size*.5;
    const s=127.5/Math.hypot(dx,dv,1);
    normal.set([128+dx*s,128+dv*s,127.5+s,255],(y*size+x)*4);
  }
  const map=repeat(color),normalMap=repeat(normal),channels=repeat(orm);
  map.colorSpace=T.SRGBColorSpace;
  return new T.MeshStandardMaterial({name:'庭桥 · 油杉',map,normalMap,aoMap:channels,
    roughnessMap:channels,roughness:1,vertexColors:true});
}
