import {Group, Vector3, Triangle, Matrix3, Matrix4, Box3} from 'three/webgpu'
import {partsOf} from '../../src/adapters/renderer/workshop/bakedParts.ts'
import {initial} from '../../src/domain/workshop.ts'
import {garden} from '../../src/adapters/renderer/workshop/garden.ts'
import {tea} from '../../src/adapters/renderer/workshop/tea.ts'
import {dango} from '../../src/adapters/renderer/workshop/dango.ts'
import {counter, herbs, teaFlavors} from '../../src/adapters/renderer/workshop/props.ts'

export function collect() {
  const parts = new Map()
  const s = {...initial(),grind:[1,1,0],tested:true}
  for(const builder of [tea,herbs,dango,garden]) {
    const id=builder.name
    const root=new Group()
    if(id!=='garden')root.add(counter(id))
    root.add(builder(s))
    if(id==='tea') root.add(teaFlavors(s))
    root.updateMatrixWorld(true)
    for(const part of partsOf(root,id)) if(!parts.has(part.id))parts.set(part.id,part)
  }
  return [...parts.values()]
}

export function extract({id,anchor,source}) {
  const p=[],n=[],color=[],tris=[]
  const inv=anchor.matrixWorld.clone().invert()
  let count=0
  source.forEach((mesh,layer)=>{
    const m=new Matrix4().multiplyMatrices(inv,mesh.matrixWorld)
    const nrm=new Matrix3().getNormalMatrix(m)
    const geo=mesh.geometry, mat=mesh.material
    const {position,normal,color:rgb}=geo.attributes
    const start=p.length
    for(let i=0;i<position.count;i++) {
      const v=new Vector3().fromBufferAttribute(position,i).applyMatrix4(m)
      const sn=new Vector3().fromBufferAttribute(normal,i).applyMatrix3(nrm).normalize()
      const c=rgb&&mat.vertexColors?new Vector3().fromBufferAttribute(rgb,i):new Vector3(1,1,1)
      p.push(v);n.push(sn);color.push(c.multiply(new Vector3(...mat.color.toArray())))
    }
    const at=i=>start+(geo.index?geo.index.getX(i):i)
    for(let i=0;i<(geo.index?.count??position.count);i+=3) {
      count++
      const ix=[at(i),at(i+1),at(i+2)]
      const tri=new Triangle(...ix.map(j=>p[j]))
      if(tri.getArea()<1e-11)continue
      const axis=tri.getNormal(new Vector3())
      const bounds=new Box3().setFromPoints(ix.map(j=>p[j]))
      tris.push({tri,ix,axis,bounds,layer,roughness:mat.roughness})
    }
  })
  return {id,source,p,n,color,tris,count}
}
