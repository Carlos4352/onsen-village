// Node 22. An atlas per species, cut from the actual garden capture.
// Leaf creases use leaf coordinates. Flower heads use an orthographic cage
// with a depth test, and the stem unwraps by angle. No view-facing sprites.
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs'
import {deflateSync,crc32} from 'node:zlib'
import {BufferGeometry,Float32BufferAttribute,Vector3,Vector2} from 'three'

const root=new URL('../../../../本地交付/',import.meta.url)
const output=new URL('低模烘焙/',root)
const size=128, ss=2, side=size*ss
const sub=(a,b)=>a.clone().sub(b)
const norm=v=>v.normalize()
const mix=(arr,a,b,c,u,v,w)=>arr[a].clone().multiplyScalar(u).addScaledVector(arr[b],v).addScaledVector(arr[c],w)
function source(id){
  const buf=readFileSync(new URL('庭园源件/'+id+'.glb',root)),end=20+buf.readUInt32LE(12)
  const doc=JSON.parse(buf.subarray(20,end)),p=doc.meshes[0].primitives[0]
  function attr(index){
    const a=doc.accessors[index],view=doc.bufferViews[a.bufferView]
    const start=end+8+(view.byteOffset??0)+(a.byteOffset??0)
    return Array.from({length:a.count},(_,i)=>{
      if(a.type==='SCALAR')return a.componentType===5123?buf.readUInt16LE(start+i*2):buf.readUInt32LE(start+i*4)
      const at=start+i*(view.byteStride||12)
      return new Vector3(buf.readFloatLE(at),buf.readFloatLE(at+4),buf.readFloatLE(at+8))
    })
  }
  const points=attr(p.attributes.POSITION),colors=attr(p.attributes.COLOR_0),normals=attr(p.attributes.NORMAL),indices=attr(p.indices)
  const {name,extras}=doc.nodes[0]
  return {name,extras,points,colors,normals,indices}
}

// Evaluate high and low triangles in the same charts at subpixel centres.
function raster(a,b,c,visit) {
  const ab=sub(b,a),ac=sub(c,a),det=ab.cross(ac)
  if(Math.abs(det)<1e-9)return
  const lo=a.clone().min(b).min(c).multiplyScalar(side).floor()
  const hi=a.clone().max(b).max(c).multiplyScalar(side).ceil()
  for(let y=lo.y;y<hi.y;y++)for(let x=lo.x;x<hi.x;x++){
    const p=new Vector2((x+.5)/side,(y+.5)/side).sub(a)
    const v=p.cross(ac)/det,w=ab.cross(p)/det,u=1-v-w
    if(Math.min(u,v,w)>-1e-6)visit(x+side*y,u,v,w)
  }
}

function retopo(id){
  const high=source(id),{points:p,normals:n,colors:c,indices}=high
  const P=[],N=[],uv=[],index=[],pixels=[]
  const vertex=(pos,normal,tex)=>{P.push(pos);N.push(normal);uv.push(tex);return P.length-1}
  const box=(x,y,w,h)=>(u,v)=>new Vector2((x+u*w)/size,(y+v*h)/size)
  function trace(i,j,k,a,b,d,axis){
    raster(a,b,d,(at,u,v,w)=>{
      const depth=axis?mix(p,i,j,k,u,v,w).dot(axis):0
      if(pixels[at]&&pixels[at].depth>=depth)return
      pixels[at]={depth,color:mix(c,i,j,k,u,v,w),normal:norm(mix(n,i,j,k,u,v,w))}
    })
  }
  function patch(min,max,coords,axis){
    for(let j=0;j<indices.length;j+=3){
      const a=indices[j],b=indices[j+1],c=indices[j+2]
      if(a>=min&&a<max)trace(a,b,c,coords(a),coords(b),coords(c),axis)
    }
  }
  function rosette(start,count,tex,radius,flower=false){
    const center=p[start],axis=n[start],t=norm(sub(p[start+3],center))
    const b=norm(new Vector3().crossVectors(axis,t))
    t.crossVectors(b,axis)
    const project=i=>{
      const q=sub(p[i],center)
      return tex(.5+.5*q.dot(t)/radius,.5+.5*q.dot(b)/radius)
    }
    patch(start,start+count,project,axis)
    const point=(u,v,h)=>vertex(center.clone().addScaledVector(t,u*radius).addScaledVector(b,v*radius)
      .addScaledVector(axis,h),axis,tex(.5+.5*u,.5+.5*v))
    if(flower){
      // A shallow cup keeps the raised yellow heart visible from the side.
      const hub=point(0,0,.0065)
      for(let j=0;j<8;j++){
        const a=j*Math.PI/4
        point(Math.cos(a),Math.sin(a),.013)
        index.push(hub,hub+j+1,hub+1+(j+1)%8)
      }
    }else{
      const a=point(-1,-1,0),b=point(1,-1,0),c=point(1,1,0),d=point(-1,1,0)
      index.push(a,b,c,a,c,d)
    }
  }
  if(id==='C14'){
    for(let j=0;j<3;j++)rosette(j*16,16,box(4+64*(j%2),4+64*(j>>1),56,56),(.049-.006*j)*1.14)
  }else{
    for(let j=0;j<5;j++){
      const start=j*5,tex=box(4+25*j,4,19,id==='C01'?120:37)
      const chart=[tex(.5,0),tex(0,.54),tex(.5,.54),tex(1,.54),tex(.5,1)]
      patch(start,start+5,i=>chart[i-start])
      const base=P.length
      for(const i of [0,1,3,4])vertex(p[start+i],n[start+i],chart[i])
      index.push(base,base+2,base+1,base+1,base+2,base+3)
    }
    if(id!=='C01'){
      // The three-sided stem keeps the source's tilt. Split once at u=0
      // without splitting shading. Its end faces meet soil and petals.
      const tex=box(4,48,30,76),base=P.length
      for(let i=0;i<5;i++)for(let j=0;j<2;j++){
        const a=25+5*j+i,b=25+5*j+(i+1)%5
        const u=i/5,v=(i+1)/5,s=j/2,t=(j+1)/2
        trace(a,a+5,b,tex(u,s),tex(u,t),tex(v,s))
        trace(b,a+5,b+5,tex(v,s),tex(u,t),tex(v,t))
      }
      for(let i=0;i<=3;i++){
        const a=2*Math.PI*(i%3)/3
        const radial=new Vector3(Math.cos(a),0,Math.sin(a))
        for(const j of [0,1]){
          const q=p[40+j].clone().addScaledVector(radial,j?.00335:.0042)
          vertex(q,radial,tex(i/3,j))
        }
        if(i<3){const k=base+i*2;index.push(k,k+1,k+2,k+2,k+1,k+3)}
      }
      rosette(42,46,box(45,46,78,78),.070,true)
    }
  }
  const geometry=new BufferGeometry()
  for(const [key,data,k] of [['position',P,3],['normal',N,3],['uv',uv,2]])
    geometry.setAttribute(key,new Float32BufferAttribute(data.flatMap(v=>v.toArray()),k))
  geometry.setIndex(index)
  if(id!=='C14'){
    // Compute the blade's soft receiver from the actual two retained faces.
    // Reusing the source split normals here would interpolate the high ridge
    // into the low mesh and leave essentially nothing for its normal map.
    geometry.computeVertexNormals()
    const receiver=geometry.attributes.normal
    for(let i=0;i<20;i++)N[i]=new Vector3().fromBufferAttribute(receiver,i)
    for(let i=20;i<N.length;i++)receiver.setXYZ(i,N[i].x,N[i].y,N[i].z)
  }
  geometry.computeTangents()
  const tangent=geometry.attributes.tangent
  const T=P.map((_,i)=>new Vector3().fromBufferAttribute(tangent,i))
  // Reproject each source normal into the actual interpolated tangent frame.
  for(let j=0;j<index.length;j+=3){
    const a=index[j],b=index[j+1],c=index[j+2]
    raster(uv[a],uv[b],uv[c],(i,u,v,w)=>{
      const sample=pixels[i]
      if(!sample)return
      const normal=norm(mix(N,a,b,c,u,v,w))
      const s=mix(T,a,b,c,u,v,w)
      s.addScaledVector(normal,-s.dot(normal)).normalize()
      const t=new Vector3().crossVectors(normal,s).multiplyScalar(tangent.getW(a))
      const h=sample.normal
      sample.local=norm(new Vector3(h.dot(s),h.dot(t),Math.max(.025,h.dot(normal))))
    })
  }
  return {geometry,pixels,high}
}

const word=(n,be=false)=>{const x=Buffer.alloc(4);if(be)x.writeUInt32BE(n);else x.writeUInt32LE(n);return x}
function png(bytes,channels) {
  const block=(type,data)=>{
    const part=Buffer.concat([Buffer.from(type),data])
    return Buffer.concat([word(data.length,true),part,word(crc32(part),true)])
  }
  const row=channels*size,raw=Buffer.alloc(size*(row+1))
  for(let i=0;i<size;i++)bytes.copy(raw,i*(row+1)+1,i*row,(i+1)*row)
  const head=Buffer.concat([word(size,true),word(size,true),Buffer.from([8,channels===3?2:6,0,0,0])])
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),block('IHDR',head),
    block('IDAT',deflateSync(raw,{level:9})),block('IEND',Buffer.alloc(0))])
}
function maps(pixels){
  const base=Buffer.alloc(size*size*4),normal=Buffer.alloc(size*size*3)
  const srgb=x=>x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055
  const neighbors=[],used=new Set()
  for(let i=0;i<size*size;i++){
    const x=i%size,y=Math.floor(i/size)
    const rgb=new Vector3(),n=new Vector3()
    let count=0
    for(let j=0;j<ss;j++)for(let k=0;k<ss;k++){
      const sample=pixels[x*ss+j+side*(y*ss+k)]
      if(!sample?.local)continue
      rgb.add(sample.color);n.add(sample.local);count++
    }
    if(!count)continue
    n.normalize()
    for(let ch=0;ch<3;ch++){
      base[4*i+ch]=Math.round(255*srgb(Math.min(1,rgb.getComponent(ch)/count)))
      normal[3*i+ch]=Math.round(127.5+127.5*n.getComponent(ch))
    }
    base[4*i+3]=Math.round(255*count/(ss*ss))
    neighbors.push(i);used.add(i)
  }
  // Grow RGB and tangent vectors through the entire gutter. Keep coverage
  // independent so masked petal gaps survive downsampling.
  for(const i of neighbors){
    for(const j of [i-1,i+1,i-size,i+size]){
      if(used.has(j)||j<0||j>=size*size||Math.abs(j%size-i%size)>1)continue
      base.copy(base,j*4,i*4,i*4+3)
      normal.copy(normal,j*3,i*3,i*3+3)
      neighbors.push(j);used.add(j)
    }
  }
  return [png(base,4),png(normal,3)]
}
function bake(id){
  const {geometry:g,high,pixels}=retopo(id),atlas=maps(pixels)
  g.computeBoundingBox()
  let length=0
  const bufferViews=[],accessors=[],chunks=[]
  function append(data,target){
    const index=bufferViews.push({buffer:0,byteOffset:length,byteLength:data.length,target})-1
    const padding=Buffer.alloc((4-data.length%4)%4)
    chunks.push(data,padding);length+=data.length+padding.length
    return index
  }
  function attribute(a,position=false){
    const index=a===g.index
    const record={bufferView:append(Buffer.from(a.array.buffer),index?34963:34962),
      componentType:index?5123:5126,count:a.count,type:['','SCALAR','VEC2','VEC3','VEC4'][a.itemSize]}
    if(position){record.min=g.boundingBox.min.toArray();record.max=g.boundingBox.max.toArray()}
    return accessors.push(record)-1
  }
  const a=g.attributes
  const primitive={attributes:{POSITION:attribute(a.position,true),NORMAL:attribute(a.normal),
    TEXCOORD_0:attribute(a.uv),TANGENT:attribute(a.tangent)},indices:attribute(g.index),material:0}
  const images=atlas.map((data,i)=>({bufferView:append(data),mimeType:'image/png',name:id+(i?'_Normal':'_BaseColor')}))
  const material={name:high.extras.label,pbrMetallicRoughness:{baseColorTexture:{index:0},roughnessFactor:.91,
    metallicFactor:0},normalTexture:{index:1},doubleSided:true}
  if(id!=='C01')Object.assign(material,{alphaMode:'MASK',alphaCutoff:.34})
  const doc={asset:{version:'2.0',generator:'BOR · meadow.mjs'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{name:high.name,mesh:0,extras:{...high.extras,sourceTriangles:high.indices.length/3}}],
    meshes:[{primitives:[primitive]}],materials:[material],images,textures:[{source:0},{source:1}],
    accessors,bufferViews,buffers:[{byteLength:length}]}
  const raw=Buffer.from(JSON.stringify(doc))
  const header=Buffer.concat([raw,Buffer.alloc((4-raw.length%4)%4,32)])
  const buffer=Buffer.concat([Buffer.from('glTF'),word(2),word(28+header.length+length),
    word(header.length),Buffer.from('JSON'),header,word(length),Buffer.from('BIN\0'),...chunks])
  writeFileSync(new URL(id+'.glb',output),buffer)
  console.log(id,high.indices.length/3,'→',g.index.count/3,'三角面',buffer.length,'字节')
}
mkdirSync(output,{recursive:true})
for(const id of ['C01','C02','C03','C14'])bake(id)
