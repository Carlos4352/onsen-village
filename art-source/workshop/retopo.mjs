// 低模轮廓用制作源局部米制坐标。只把轮廓、开口和负形留在几何上。
import {Vector3, BoxGeometry, CylinderGeometry, SphereGeometry, TubeGeometry, CatmullRomCurve3} from 'three/webgpu'
const tau=Math.PI*2
const vec=(...v)=>new Vector3(...v)
const vertex=(p,n,u,v)=>({p,n,u,v})
const sub=(a,b)=>a.clone().sub(b)

export function retopo({id,source,anchor}) {
  const base=anchor.matrixWorld.clone().invert()
  const charts=[]
  const chart=(w,h,material,mask,reach)=>{
    const ch={w,h,material,mask,reach,tris:[]}
    charts.push(ch)
    return (a,b,c)=>{
      const n=sub(b.p,a.p).cross(sub(c.p,a.p))
      if(n.lengthSq()<1e-20)return
      const ccw=n.dot(a.n)+n.dot(b.n)+n.dot(c.n)>0
      ch.tris.push(ccw?[a,b,c]:[a,c,b])
    }
  }
  const mesh=(g,pose,material,mask,reach)=>{
    if(pose)g.applyMatrix4(base.clone().multiply(pose.matrixWorld))
    const {position,normal,uv}=g.attributes
    const points=Array.from({length:position.count},(_,i)=>vertex(
      vec().fromBufferAttribute(position,i),vec().fromBufferAttribute(normal,i),uv.getX(i),1-uv.getY(i)))
    for(const group of g.groups.length ? g.groups : [{start:0,count:g.index.count}]) {
      const faces=[]
      let area=0,aspect=1
      for(let i=group.start;i<group.start+group.count;i+=3){
        const f=[0,1,2].map(j=>points[g.index.getX(i+j)])
        area+=sub(f[1].p,f[0].p).cross(sub(f[2].p,f[0].p)).length()*.5
        faces.push(f)
      }
      if(g.type==='BoxGeometry'){
        const [a,b]=faces[0]
        const ab=a.p.distanceTo(b.p)
        const ac=a.p.distanceTo(faces[0][2].p)
        aspect=Math.abs(a.u-b.u)>.5?ab/ac:ac/ab
      }
      if(g.type==='TubeGeometry')aspect=g.parameters.path.getLength()/(tau*g.parameters.radius)
      if(g.type==='SphereGeometry') aspect=2
      if(g.type==='CylinderGeometry'&&group.start===0) aspect=tau*g.parameters.radiusTop/g.parameters.height
      const tri=chart(Math.sqrt(area*aspect),Math.sqrt(area/aspect),material,mask,reach)
      for(const f of faces)tri(...f)
    }
    g.dispose()
  }
  function turn(outline,segments,material,mask,reach=.009,center=[0,0,0],depth=1) {
    const rows=[]
    let height=0
    for(let j=0;j<outline.length;j++){
      const [r,y]=outline[j],prev=outline[j-1]
      if(prev)height+=Math.hypot(r-prev[0],y-prev[1])
      const direction=i=>{
        const a=outline[i],b=outline[i+1]
        return vec(b[1]-a[1],a[0]-b[0],0).normalize()
      }
      const slope=j===0 ? direction(0) : j===outline.length-1 ? direction(j-1) :
        direction(j-1).add(direction(j)).normalize()
      rows.push({r,y,height,slope})
    }
    const tri=chart(Math.max(...rows.map(a=>a.r))*tau,height,material,mask,reach)
    let prev
    for(const {r,y,height:v,slope:d} of rows) {
      const row=[]
      for(let j=0;j<=segments;j++) {
        const u=j/segments,a=tau*u,s=Math.sin(a),c=Math.cos(a)
        const p=vec(r*s,y,depth*r*c).add(vec(...center))
        row.push(vertex(p,vec(s*d.x,d.y,c*d.x/depth).normalize(),u,v/height))
        if(prev&&j){
          tri(prev[j-1],prev[j],row[j])
          tri(prev[j-1],row[j],row[j-1])
        }
      }
      prev=row
    }
  }
  // 弯曲壶嘴、缠绳等保留原曲面局部断面，沿长度重采样，原件的细绳结回到贴图。
  const tube=(k,len,sides,material,mask=[k],reach=.006)=>{
    const geo=source[k].geometry
    const {tubularSegments:s,radialSegments:r,path,radius}=geo.parameters
    const {position,normal}=geo.attributes
    const w=path.getLength(),h=radius===1?.25:tau*radius
    const tri=chart(w,h,material,mask,reach)
    let prev
    for(let i=0;i<=len;i++){
      const row=[]
      for(let j=0;j<=sides;j++){
        const u=i/len,v=j/sides
        const idx=Math.round(u*s)*(r+1)+Math.round(v*r)
        row.push(vertex(vec().fromBufferAttribute(position,idx),vec().fromBufferAttribute(normal,idx).normalize(),u,v))
        if(prev&&j){
          tri(prev[j-1],prev[j],row[j])
          tri(prev[j-1],row[j],row[j-1])
        }
      }
      prev=row
    }
  }
  const ball=(i,mat,s=8,n=4)=>mesh(new SphereGeometry(1,s,n),source[i],mat,[i],.009)
  const box=(at,dim,mat='wood',reach=.009)=>{
    const g=new BoxGeometry(...dim)
    g.translate(...at)
    mesh(g,null,mat,undefined,reach)
  }
  if(id==='TeaDesk'||id==='Desk'){
    for(let i=0;i<5;i++)box([0,-.039,-.4+i*.2],[1.6,.078,.1985])
    for(const side of [-1,1]) {
      box([side*.75,-.098,0],[.088,.058,.96])
      for(const z of [-.425,.425])box([side*.718,-.437,z],[.086,.824,.09])
    }
    box([0,-.172,0],[1.455,.198,.847])
    for(const x of [-.35,.35]) {
      box([x,-.174,.433],[.66,.15,.035])
      box([x,-.174,.475],[.138,.025,.052])
    }
    if(id==='TeaDesk') {
      box([0,.0085,0],[1.54,.017,.91])
      box([0,.018,0],[1.526,.012,.893])
    }
  } else if(id==='Kettle'){
    turn([[0,0],[.14,0],[.19,.035],[.209,.066],[.214,.10],[.21,.135],[.197,.166],[.166,.201],[.134,.222],[.127,.235],[0,.235]],18,'jade',[0,5],.012)
    turn([[0,.231],[.126,.232],[.125,.244],[.081,.259],[0,.264]],16,'jade',[1,2,3],.009)
    ball(4,'jade')
    tube(6,7,8,'jade',[6],.013)
    tube(7,12,6,'bamboo',[7,10,11,12,13,16,17,18,19],.009)
    for(const k of [8,14])ball(k,'jade',6,3)
    for(const k of [9,15])tube(k,4,4,'cord')
  } else if(id==='Lip'){
    turn([[.016,-.004],[.025,-.005],[.028,0],[.025,.005],[.019,.005],[.016,-.004]],12,'jade',[0],.004)
    ball(1,'jade',8,3)
  } else if(id==='Hearth') {
    turn([[0,.002],[.138,.002],[.151,.019],[.181,.031],[.182,.051],[.165,.065],[.128,.065],[.121,.058],[0,.058]],24,'fired',undefined,.014)
  } else if(id==='Cup'){
    turn([[0,.002],[.091,.004],[.095,.026],[.135,.056],[.15,.083],[.156,.107],[.156,.125],[.15,.155],[.145,.16],[.139,.157],[.138,.121],[.13,.092],[.117,.066],[.10,.051],[.076,.045],[0,.044]],32,'porcelain',undefined,.006)
  } else if(id==='Mortar'){
    turn([[0,0],[.13,0],[.169,.04],[.197,.133],[.201,.174],[.193,.196],[.17,.204],[.149,.192],[.146,.163],[.128,.11],[.09,.07],[0,.062]],32,'stone')
  } else if(id==='Pestle'){
    turn([[0,-.025],[.021,-.023],[.035,-.012],[.047,.015],[.045,.042],[.028,.081],[.023,.225],[.027,.251],[.036,.278],[.033,.29],[0,.295]],18,'stone')
  } else if(id==='Dish'||id==='JadeDish'){
    turn([[0,0],[.087,0],[.122,.025],[.139,.05],[.144,.069],[.139,.075],[.134,.073],[.127,.054],[.109,.041],[.084,.029],[0,.028]],20,'porcelain')
  } else if(id==='Tester'){
    turn([[0,0],[.091,0],[.12,.018],[.139,.086],[.139,.133],[.136,.137],[.127,.136],[.121,.084],[0,.042]],24,'porcelain')
  } else if(id==='Saucer'){
    turn([[0,.007],[.071,.007],[.075,0],[.085,0],[.094,.015],[.124,.038],[.138,.067],[.138,.075],[.132,.076],[.117,.043],[.079,.024],[0,.022]],24,'jade')
  } else if(id==='Grill'||id==='Brush'){
    const first=id==='Grill'
    for(const [i,o] of source.entries()){
      const geo=o.geometry
      const p=geo.parameters
      const mat=first?(i<2?'wood':'iron'):(i<2?'bamboo':i>=8?'bristle':'cord')
      if(geo.type==='RoundedBoxGeometry') mesh(new BoxGeometry(p.width,p.height,p.depth),o,mat,[i],.027)
      if(geo.type==='CylinderGeometry')mesh(new CylinderGeometry(p.radiusTop,p.radiusBottom,p.height,first?5:10),o,mat,first?[i]:[i,i+1],.005)
    }
  } else if(id==='Skewer') {
    const start=charts.length
    turn([[0,-.55],[.015,-.49],[.018,.45],[.022,.583],[.026,.664],[.025,.775],[.018,.786],[0,.786]],14,'bamboo')
    for(const f of charts[start].tris)for(const o of f){
      if(o.rotated)continue
      o.rotated=true
      for(const v of [o.p,o.n])v.set(v.y,-v.x,v.z)
    }
  } else if(id==='Pouch'||id==='Bundle'){
    const closed=id==='Bundle'
    turn([[0,0],[.105,.002],[.151,.03],[.146,.037],[.096,.019],[0,.019]],18,'wood',[0])
    const cap=closed?[[.037,.22],[.046,.244],[.075,.284],[.063,.282],[.035,.23],[0,.22]]:[
      [.086,.179],[.098,.22],[.09,.219],[.074,.184],[0,.108]]
    turn([[0,.021],[.069,.021],[.107,.037],[.123,.069],[.118,.113],[.092,.163],...cap],18,'cotton',[1,2,3],.014)
    for(const [k,o] of source.entries()) if(o.geometry.type==='TubeGeometry')tube(k,k===source.length-1?8:6,5,'cord')
  } else if(id==='Rails'){
    for(const z of [-.49,.49]){
      box([-.265,.089,z],[1.934,.188,.065])
      for(const x of [-1.183,-.265,.652]) box([x,.106,z],[.089,.232,.09])
    }
    for(const x of [-1.219,-.265,.689])box([x,.088,0],[.059,.189,.936])
    for(const x of [-.75,.22]) box([x,.178,.428],[.052,.265,.05])
  } else if(id==='BedLeft'||id==='BedRight'){
    const tri=chart(.92,.942,'dirt',undefined,.028)
    const x=id==='BedLeft'?-.75:.22
    const p=(u,v)=>vertex(vec(x+(u-.5)*.92,.144,(v-.5)*.942),vec(0,1,0),u,v)
    tri(p(0,0),p(1,0),p(0,1));tri(p(1,0),p(1,1),p(0,1))
  } else if(id==='Basket'){
    const x=.978,z=.16
    turn([[0,0],[.143,.013],[.157,.046],[.222,.226],[.23,.249],[.216,.264],[.198,.247],[.191,.225],[.13,.051],[0,.051]],28,'weave',undefined,.021,[x,0,z],.86)
    const pts=Array.from({length:21},(_,i)=>{
      const a=i*Math.PI/20
      return vec(x+.217*Math.cos(a),.207+.302*Math.sin(a),z-.087*Math.sin(a))
    })
    const g=new TubeGeometry(new CatmullRomCurve3(pts),16,.018,8,false)
    mesh(g,null,'bamboo',undefined,.015)
    for(const sign of [-1,1]){
      const ear=new SphereGeometry(1,8,4)
      ear.scale(.023,.031,.03).translate(x+sign*.216,.219,z)
      mesh(ear,null,'cord',undefined,.012)
    }
  } else throw Error('没有匹配的低模轮廓 '+id)
  return charts
}
