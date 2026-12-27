// Rebuild the original island tile kit with Node 22:
// node --experimental-strip-types art-source/bake-tiles.mjs
import { Vector2, Vector3, ShapeUtils } from 'three'
import { mapSweep,turnSegments } from '../src/domain/quadCage.ts'
import { bake } from './tile-materials.mjs'
import { Mesh,ground,write } from './tile-glb.mjs'

const atlas=(u,v)=>[u/512,v/512]
const scalar=(a,b,t)=>a+(b-a)*t
const point=(x,z)=>({x,z})
const section=(x,z,u=0,v=1)=>({at:point(x,z),across:point(u,v)})
const straight=(a,b)=>({a:section(a,0),b:section(b,0)})
const turn=sign=>({a:section(-.5,0),b:section(0,sign*.5,-sign,0),
  corner:section(0,0,-sign,1),bend:.76})

// Keep the eight connector samples. The intermediate courses create a
// recessed toe, a wet reveal and a rolled lip without loose stones on top.
// Each row is [water-side depth, elevation, normal atlas row, sRGB tint].
const profile=[
  [[-.32,-.5,16,0x434d4c],[-.16,-.504,60,0x434d4c],[0,-.5,124,0x434d4c]],
  [[0,-.5,148,0x476868],[0,-.31,220,0x617e7e],[0,-.12,292,0x839390]],
  [[0,-.12,98,0x465755],[.018,-.104,112,0x576864],[.025,-.065,129,0x758580]],
  [[.025,-.065,108,0x8c988b],[.024,-.022,120,0xa5aca0],[.015,0,131,0xc5c7b7]],
  [[.015,0,8,0xc3c5b7],[-.025,.005,24,0xc4c5b5],[-.158,.009,76,0xb7baac],
    [-.272,.004,121,0xb2b4a2],[-.30,0,132,0xb0b39e]],
  [[-.30,0,9,0x959e85],[-.321,-.018,21,0x858e74],[-.33,-.045,32,0x6d7862]],
  [[-.33,-.045,151,0x687768],[-.32,-.12,177,0x596860],[-.32,-.5,290,0x374d4c]]
]
function ribbon(mesh,s,divisions,deform=true) {
  for(const [band,rows] of profile.entries()){
    let last,prior,length=0
    for(let i=0;i<=divisions;i++){
      const t=i/divisions,ref=mapSweep(s,t,band===4?-.145:0)
      if(prior)length+=Math.hypot(ref.x-prior.x,ref.z-prior.z)
      const ring=rows.map(([depth,y,v,colour])=>{
        const p=mapSweep(s,t,depth)
        // Keep both stone jambs out of the cedar island of the ladder atlas.
        const paint=band===4||band===0?[.5+p.x/1.3,.34+p.z/1.3]:[length/1.3,-y/1.3]
        if(deform)mesh.sweep.push(t,depth,band)
        return mesh.vertex([p.x,y,p.z],[.063+length/1.32,v/512],paint,colour)
      })
      if(last)for(let j=1;j<rows.length;j++)mesh.quad(last[j-1],ring[j-1],ring[j],last[j])
      last=ring;prior=ref
    }
  }
}

function board(mesh,y,z0,z1) {
  const w=y>0?.319:.306,r=.018,thickness=.042
  const loops=[]
  for(const [inset,height,tint] of [[.005,y-thickness,0x875435],[0,y-thickness+.006,0x986039],
    [0,y-.007,0xaa7141],[.006,y,0xe0a667]]){
    const loop=[]
    for(let i=0;i<4;i++)for(let j=0;j<=2;j++){
      const angle=(i+j*.5)*Math.PI/2
      const x=(i===0||i===3?w-r:-w+r)+(r-inset)*Math.cos(angle)
      const z=(i<2?z1-r:z0+r)+(r-inset)*Math.sin(angle)
      loop.push([x,height,z])
    }
    // Sampling by vertex number would give a 60 cm side and a 1 cm
    // corner chip equal texture space. Unroll the actual rim, seam included.
    const run=[0]
    loop.push(loop[0])
    for(let i=1;i<loop.length;i++){
      const a=loop[i-1],b=loop[i]
      run.push(run[i-1]+Math.hypot(b[0]-a[0],b[2]-a[2]))
    }
    const ids=loop.map((p,i)=>{
      const uv=atlas(269+230*run[i]/run.at(-1),340+15*(y-height)/thickness)
      return mesh.vertex(p,uv,uv,tint)
    })
    mesh.seams.push([ids[0],ids.at(-1)])
    const last=loops.at(-1)
    if(last)for(let j=1;j<ids.length;j++)mesh.quad(last[j-1],ids[j-1],ids[j],last[j])
    loops.push(ids)
  }
  // Separate flat faces from the bevel normals; keep one closed shell.
  for(const [ids,up] of [[loops[0],false],[loops.at(-1),true]]) {
    const face=ids.slice(0,-1).map(id=>{
      const p=mesh.pos.slice(id*3,id*3+3)
      const uv=atlas(264+240*(p[0]+w)/(2*w),312+78*(p[2]-z0)/(z1-z0))
      const start=y>0?0:(Math.abs(y)*2)%1;
      const paint=y>0?uv:atlas(264+(p[0]+w)*392,313+43*start+31*(p[2]-z0)/(z1-z0))
      return mesh.vertex(p,uv,paint,up?0xe3a86b:0x734426)
    })
    if(up)face.reverse()
    for(let i=2;i<face.length;i++)mesh.index.push(face[0],face[i-1],face[i])
  }
}

// Rings on a continuous centreline. Every segment shares its full rim with
// the next segment. A duplicated UV meridian has the same position/normal.
function tube(mesh,points,radius,colour,sides=10,closed=false){
  const rings=[],run=[0]
  for(let i=1;i<points.length;i++)run.push(run[i-1]+points[i].distanceTo(points[i-1]))
  if(closed)run.push(run.at(-1)+points.at(-1).distanceTo(points[0]))
  for(let k=0;k<points.length+(closed?1:0);k++){
    const i=k%points.length,pt=points[i]
    const tangent=closed?points[(i+1)%points.length].clone().sub(points[(i+points.length-1)%points.length]).normalize():
      points[Math.min(i+1,points.length-1)].clone().sub(points[Math.max(0,i-1)]).normalize()
    const axis=closed?new Vector3(0,1,0):new Vector3(1,0,0)
    const other=tangent.clone().cross(axis).normalize()
    const ring=[]
    for(let j=0;j<=sides;j++){
      const a=2*Math.PI*(j%sides)/sides
      const p=pt.clone().addScaledVector(axis,radius*Math.cos(a)).addScaledVector(other,radius*Math.sin(a))
      const uv=atlas(275+211*run[k]/run.at(-1),324+54*j/sides)
      ring.push(mesh.vertex(p.toArray(),uv,uv,colour))
    }
    mesh.seams.push([ring[0],ring[sides]])
    if(k===points.length)ring.forEach((id,j)=>mesh.seams.push([id,rings[0][j]]))
    rings.push(ring)
  }
  for(let i=1;i<rings.length;i++){
    const a=rings[i-1],b=rings[i]
    for(let j=0;j<sides;j++)mesh.quad(a[j],a[j+1],b[j+1],b[j])
  }
  if(closed)return
  for(const i of [0,rings.length-1]){
    const ids=rings[i].slice(0,sides).map((id,j)=>{
      const a=2*Math.PI*j/sides
      const uv=atlas(372+22*Math.cos(a),350+22*Math.sin(a))
      return mesh.vertex(mesh.pos.slice(id*3,id*3+3),uv,uv,colour)
    })
    if(!i)ids.reverse()
    for(let j=2;j<sides;j++)mesh.index.push(ids[0],ids[j-1],ids[j])
  }
}

function ladder(mesh){
  // The upper plank bridges past the grass edge. The lowest tread and all
  // metal fittings stand clear of the pool floor even at maximum extension.
  const cedar=0xd59156,bronze=0xb68643
  for(const [y,start,end] of [[.012,-.339,.026],[-.124,.043,.19],
    [-.263,.205,.352],[-.402,.367,.514]]){
    board(mesh,y,start,end)
    for(const sign of [-1,1]){
      const x=sign*.254,z=(start+end)*.5
      tube(mesh,[new Vector3(x,y-.002,z),new Vector3(x,y+.0018,z)],.0085,bronze,6)
    }
  }
  for(const sign of [-1,1]){
    const x=sign*.352,front=.438,back=-.218
    const post=(y,z)=>new Vector3(x,y,z)
    const arch=[post(.014,back),post(.145,back)]
    for(let i=1;i<=20;i++){
      const a=Math.PI*i/20
      arch.push(post(.145+.302*Math.sin(a),scalar(back,front,(1-Math.cos(a))*.5)))
    }
    arch.push(post(.02,front),post(-.417,front))
    tube(mesh,arch,.0315,cedar,12)
    // Ferrules, feet and the two stringers that support all submerged boards.
    for(const [lo,hi,z,r] of [[-.004,.036,back,.041],[-.494,-.393,front,.041],[-.411,-.39,front,.043]])
      tube(mesh,[post(lo,z),post(hi,z)],r,bronze,12)
    const support=(y,z)=>new Vector3(sign*.333,y,z)
    tube(mesh,[support(-.054,.006),support(-.431,.455)],.03,0x905932,8)
    for(const z of [back,front])for(let i=0;i<5;i++) {
      const points=Array.from({length:14},(_,j)=>{
        const a=j*Math.PI/7
        return new Vector3(x+.035*Math.cos(a),.055+i*.015,z+.035*Math.sin(a))
      })
      tube(mesh,points,.0071,i===0||i===4?0xc39958:0x354863,5,true)
    }
  }
  // Load-bearing face behind the treads. It spans the opening at the actual
  // dry/wet boundary instead of leaving a void behind an offset decal.
  const wall=[[-.32,-.5],[.32,-.5],[.32,-.03],[-.32,-.03]].map(([x,y])=>
    mesh.vertex([x,y,0],[x+.5,(148+(y+.5)*300)/512],[x,-y],0x637572))
  mesh.quad(...wall)
}

function steps(mesh){
  // Extrude a single staircase with bevelled noses. No stacked cubes or
  // coplanar final tread at y=-0.50.
  const half=.3195,outline=[[-.315,-.507],[-.315,0]]
  for(const [i,end] of [.024,.219,.421,.615].entries()){
    const y=-i*.128
    outline.push([end-.014,y],[end-.004,y-.004],[end,y-.015],[end,i===3?-.507:y-.128])
  }
  for(let i=1;i<outline.length;i++){
    const [z0,y0]=outline[i-1],[z1,y1]=outline[i]
    const top=y0===y1,tint=top?0xb7bda9:Math.abs(z1-z0)>.001?0x9daba1:0x728784
    const ids=[[-half,z1,y1],[half,z1,y1],[half,z0,y0],[-half,z0,y0]].map(([x,z,y],k)=>{
      const uv=top?atlas(x<0?8:248,k<2?504:308):atlas(x<0?24:220,k<2?157:210)
      return mesh.vertex([x,y,z],uv,[x*1.2,(top?z:-y)*1.2],tint)
    })
    mesh.quad(...ids)
  }
  const tris=ShapeUtils.triangulateShape(outline.map(([z,y])=>new Vector2(z,y)),[])
  for(const sign of [-1,1]){
    const side=outline.map(([z,y])=>mesh.vertex([sign*half,y,z],[z,(156-y*242)/512],[z,-y],0x687b79))
    for(const [a,b,c] of tris)mesh.index.push(side[a],side[sign<0?b:c],side[sign<0?c:b])
  }
}

// Close the jamb's inward face at the full eight-point section. The
// two outer sockets remain open to meet neighbouring stones exactly.
function jamb(mesh,sign){
  const contour=profile.flatMap(row=>row.slice(0,-1)).map(([z,y])=>new Vector2(z,y))
  const triangles=ShapeUtils.triangulateShape(contour,[])
  const ring=contour.map(({x:z,y})=>mesh.vertex([sign*.32,y,z],[z,(150-y*270)/512],[z,-y],0x798783))
  for(const [a,b,c] of triangles)mesh.index.push(ring[a],ring[sign>0?b:c],ring[sign>0?c:b])
}

const stone=bake('stone')
write('ground',ground(),bake('ground'))
for(const [name,sign] of [['straight',0],['concave',1],['convex',-1]]){
  const mesh=new Mesh()
  ribbon(mesh,sign?turn(sign):straight(-.5,.5),sign?turnSegments:6)
  write('bank_'+name,mesh,stone,sign)
}
for(const name of ['steps','ladder']){
  const mesh=new Mesh()
  for(const [start,end] of [[-.5,-.32],[.32,.5]])ribbon(mesh,straight(start,end),2,false)
  for(const sign of [-1,1])jamb(mesh,sign)
  if(name==='steps')steps(mesh)
  else ladder(mesh)
  write('bank_'+name,mesh,name==='steps'?stone:bake('ladder'))
}
