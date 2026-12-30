// Original tileable relief and PBR maps. Run via bake-tiles.mjs (Node 22).
// Heights are in texels. Differentiate the unquantized, padded height field
// before packing +Y tangent normals, linear occlusion/roughness and sRGB colour.
import { crc32, deflateSync } from 'node:zlib'

function png(n, pixels) {
  const word = x => { const b = Buffer.alloc(4); b.writeUInt32BE(x); return b }
  const chunk = (name, data) => {
    const block = Buffer.concat([Buffer.from(name),data])
    return Buffer.concat([word(data.length),block,word(crc32(block))])
  }
  const rows = Buffer.alloc(n*(3*n+1))
  for(let i=0;i<n;i++) pixels.copy(rows,i*(3*n+1)+1,i*3*n,(i+1)*3*n)
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([word(n),word(n),Buffer.from([8,2,0,0,0])])),
    chunk('IDAT',deflateSync(rows,{level:9})),chunk('IEND',Buffer.alloc(0))])
}

const clamp = t => Math.min(1,Math.max(0,t))
const smooth = x => clamp(x)**2*(3-2*clamp(x))
const lerp = (a,b,t) => a+(b-a)*t
const byte = x => Math.max(0,Math.min(255,Math.round(x)))
const wrap = (i,m) => ((i%m)+m)%m

// Periodic value noise, including the last texel on each side of an atlas.
function noise(x,y,n,m=n) {
  const ix=Math.floor(x*n),iy=Math.floor(y*m)
  function sample(i,j) {
    let h=Math.imul(wrap(i,n)+437,73856093)^Math.imul(wrap(j,m)+103,19349663)
    h=Math.imul(h^(h>>>13),0x45d9f3b)
    return ((h^(h>>>16))>>>0)/2147483648-1
  }
  const fx=smooth(x*n-ix),fy=smooth(y*m-iy)
  return lerp(lerp(sample(ix,iy),sample(ix+1,iy),fx),lerp(sample(ix,iy+1),sample(ix+1,iy+1),fx),fy)
}

// Leaf impressions wrap in texel space, including leaves straddling a corner.
// Stagger the small fans within a larger clump. Keep the relief low enough
// that an oblique view reads brushed turf instead of gravel.
function turfMarks(n) {
  const strokes=new Float32Array(n*n)
  let state=5813
  const rnd=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296)
  for(let i=0;i<190;i++){
    const x=n*rnd(),y=n*rnd(),az=rnd()*Math.PI*2,len=3.3+5.1*rnd()
    const tint=(i%5===0?-1:1)*(.33+.67*rnd())
    for(let j=0;j<(i%4===0?3:2);j++){
      const a=az+j*1.32,c=Math.cos(a),s=Math.sin(a)
      for(let dy=-9;dy<10;dy++)for(let dx=-9;dx<10;dx++){
        const u=(c*dx+s*dy)/len,v=(c*dy-s*dx)/len
        const r=(u-.53)**2*4+v*v*16
        if(r<1)strokes[wrap(Math.floor(y)+dy,n)*n+wrap(Math.floor(x)+dx,n)]=smooth((1-r)*2)*tint
      }
    }
  }
  return strokes
}

// Inside distance of a filleted slab. The chipped outline is used by the
// normal, occlusion and polish bakes together, independent of colour UVs.
function inset(x,y,w,h,r) {
  const a=r-Math.min(x,w-x),b=r-Math.min(y,h-y)
  return r-Math.hypot(Math.max(0,a),Math.max(0,b))-Math.min(0,Math.max(a,b))
}
function block(x,y,ends,h,r) {
  const col=ends.findIndex(v=>x<v)
  const start=col>0?ends[col-1]:0
  return inset(x-start,y,ends[col]-start,h,r)
}

// All material islands have padding. Along-shore rows wrap horizontally.
// y 8–132 coping, 148–292 two staggered courses, 308–504 flagstone,
// right column 312–390 cedar and 412–498 cut soil / secondary faces.
export function bake(kind) {
  const grass=kind==='ground',wood=kind==='ladder'
  const n=grass?256:512
  const leaves=grass?turfMarks(n):null
  const height=new Float32Array(n*n),colour=Buffer.alloc(n*n*3)
  const normal=Buffer.alloc(colour.length),orm=Buffer.alloc(colour.length)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const u=(i+.5)/n,v=(j+.5)/n,index=j*n+i,k=index*3
    const broad=noise(u,v,5),cloud=noise(u,v,13),grain=noise(u,v,47)
    const flake=noise(u,v,96),fine=noise(u,v,184)
    const chip=grain*1.6+flake*.78+fine*.32
    let relief,roughness,tone,occ=1,roll=0
    if(grass) {
      // Turf is a single periodic field. Neither the cell boundary nor the
      // texture boundary should have a bevel, colour ramp or baked shadow.
      const ink=leaves[index]
      relief=.094*grain+.047*flake+.019*fine+.041*ink
      roughness=.947-.057*ink
      tone=229+6*broad+7*cloud+4*grain+3*flake+2*fine+21*ink
    } else {
      let distance,width
      const vein=Math.exp(-Math.abs(noise(u+.018*grain,v+.01*cloud,7,12))*25)
      tone=218+15*broad+10*cloud+9*grain+6*flake+4*fine+14*vein
      relief=.33*grain+.12*flake+.052*fine+.095*vein
      if(j<140) {
        const cut=wrap(i+.5+3.8*cloud+5*broad+4*(v-.13),n)
        distance=block(cut,j+.5-8,[157,373,n],124,14+5*cloud)+chip*1.55
        occ-=cut<157?.07:cut<373?.015:.105
        width=9+cloud*3;roughness=.67
      } else if(j<300) {
        const top=j>=220
        const x=wrap(i+.5+(top?49:0),n)
        distance=block(x,j+.5-(top?220:148),top?[115,284,413,n]:[168,352,n],72,9)+chip*1.1
        width=5;roughness=.49
      } else if(i<256) {
        distance=inset(i+.5-8,j+.5-308,240,196,25+5*broad)+chip*1.45
        width=10+2*cloud;roughness=.79
      } else if(j<402) {
        // The elongated cut follows the grain of each rigid tread.
        const knot=Math.hypot((u-.688)*8,(v-.713)*20)
        const axis=v+.007*noise(u,v,4,14)+.008*Math.exp(-knot*knot*4)
        const flow=noise(u,axis,3,64)+.65*noise(u,axis,8,141)
        const line=Math.sin(axis*452+flow*2.5+noise(u,v,3,9)*6)
        const burl=Math.exp(-knot*4)*(.5+.5*Math.cos(knot*40))
        relief=.32*flow+.053*line+.041*fine-.6*burl
        if(wood)tone=212+21*flow+5*line+12*broad+6*fine-60*burl
        distance=inset(i+.5-264,j+.5-312,240,78,7)+.35*chip
        width=5;roughness=.55
      } else {
        distance=30;width=1;roughness=.91
        relief+=.23*noise(u,v,8,92)
      }
      // Mortar break and worn roundover are specific to the masonry atlas.
      roll=1-smooth((distance+.5)/width)
      const joint=1-smooth((distance+.75)/2.8)
      relief-=roll*2.47+joint*1.08
      occ-=roll*.18+joint*.50
    }
    height[index]=relief
    colour[k]=byte(tone+(grass?11*leaves[index]:0));colour[k+1]=byte(tone+(grass?3:0))
    colour[k+2]=byte(tone+(grass?-2-12*leaves[index]:2)+cloud*3)
    orm[k]=byte(occ*255);orm[k+1]=byte((roughness+.05*broad+.026*grain-.11*roll)*255)
    orm[k+2]=0
  }
  const h=(i,j)=>height[wrap(j,n)*n+wrap(i,n)]
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=(h(i-1,j)-h(i+1,j))*.5,y=(h(i,j-1)-h(i,j+1))*.5
    const scale=127/Math.hypot(x,y,1),k=(j*n+i)*3
    normal[k]=byte(128+x*scale);normal[k+1]=byte(128+y*scale);normal[k+2]=byte(128+scale)
  }
  return [colour,normal,orm].map(data=>png(n,data))
}
