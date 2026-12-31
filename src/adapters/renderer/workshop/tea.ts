import * as THREE from 'three/webgpu'
import { teaInfo, type State } from '../../../domain/workshop.ts'

// 潮见岛茶摊，米制。釉色、竹节和月纹均在本地生成。各件按原尺寸摆放。
type V3 = [number, number, number]
type Profile = [number, number][]
const { cos, sin, PI } = Math
const V = THREE.Vector3
const cupX = [-.365, .345]
const cupZ = .257
const rest = new V(.20, .065, -.19)
const tip = new V(-.348, .183, 0)
const rim: Profile = [[0,.044],[.076,.045],[.1,.051],[.117,.066],[.13,.092],[.138,.121],[.138,.146],[.139,.157]]
const jade = 0x63977e, jadeDark = 0x406b5a, glaze = 0xffebca
const ink = 0x724029, cane = 0xd69546, cord = 0xc83321

function group(root: THREE.Object3D, name: string, xyz: V3) {
  const g = new THREE.Group()
  g.name = name
  g.position.set(...xyz)
  root.add(g)
  return g
}

function shape(root: THREE.Object3D, geo: THREE.BufferGeometry, color: number, roughness = .46) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness, vertexColors: !!geo.attributes.color })
  const m = new THREE.Mesh(geo, mat)
  m.castShadow = m.receiveShadow = true
  root.add(m)
  return m
}

function oval(g: THREE.Object3D, center: V3, radii: V3, color: number, rough = .48) {
  const mesh = shape(g, new THREE.SphereGeometry(1, 20, 12), color, rough)
  mesh.position.set(...center)
  mesh.scale.set(...radii)
  return mesh
}

// 釉面随高度积色，内沿、底足稍暗。外侧可见的釉斑固定在器物表面。
function spin(g: THREE.Object3D, profile: Profile, color: number, roughness = .35) {
  const geo = new THREE.LatheGeometry(profile.map(([r,y]) => new THREE.Vector2(r,y)), 64)
  const pos = geo.attributes.position
  const rgb = []
  for (let i=0; i<pos.count; i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i)
    const t = .85 + .12*Math.min(1, y*8) + .034*sin(x*86+sin(y*84))*cos(z*55+y*24)
    rgb.push(t*1.025,t,t*.985)
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  return shape(g,geo,color,roughness)
}

function line(root: THREE.Object3D, path: THREE.Vector3[], r: number, color: number, sides = 8) {
  return shape(root, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), Math.max(8, path.length*2), r, sides), color)
}

function ring(root: THREE.Object3D, center: V3, r: number, width: number, color: number) {
  const mesh = shape(root, new THREE.TorusGeometry(r,width,8,48),color)
  mesh.rotation.x = PI/2
  mesh.position.set(...center)
  return mesh
}

function shade(g: THREE.Object3D, radius: number, strength: number) {
  const geo = new THREE.CircleGeometry(radius,48)
  const a = []
  for (let i=0; i<geo.attributes.position.count; i++) a.push(1,1,1,i ? 0 : strength)
  geo.setAttribute('color',new THREE.Float32BufferAttribute(a,4))
  const mat = new THREE.MeshBasicMaterial({ color:0x4a271d,vertexColors:true,transparent:true,depthWrite:false })
  const m = new THREE.Mesh(geo,mat)
  m.rotation.x=-PI/2
  m.position.y=.001
  m.raycast=()=>{}
  g.add(m)
}

function radiusAt(profile: Profile, y: number) {
  for (let j=1; j<profile.length; ++j) {
    const [a,u]=profile[j-1], [b,v]=profile[j]
    if (y<=v) return a+(b-a)*THREE.MathUtils.clamp((y-u)/(v-u),0,1)
  }
  return profile[profile.length-1][0]
}

function surfaceY(n:number) { return .045 + n*.032 }

const tint = (value:number) => {
  const mid = new THREE.Color(0xc16e14)
  return value<2 ? mid.lerp(new THREE.Color(0xffae31),2-value) : mid.lerp(new THREE.Color(0x761d04),value-2)
}

function cup(root:THREE.Group, i:number) {
  const x=cupX[i]
  const c=group(root,i ? '__CUP_R' : '__CUP_L',[x,0,cupZ])
  c.userData.action = 'cup'+i
  c.userData.focus = [x,.117,cupZ]
  shade(c,.178,.60)
  spin(c,[[0,.002],[.080,.002],[.091,.005],[.094,.009],[.095,.026],[.089,.033],[0,.034]],jadeDark)
  ring(c,[0,.025,0],.093,.0026,0x8aa384)
  spin(c,[[0,.023],[.078,.025],[.104,.033],[.122,.044],[.138,.061],[.149,.081],
    [.155,.105],[.155,.125],[.152,.147],[.149,.155],[.146,.159],[.142,.160],
    ...rim.slice().reverse()],glaze,.37)
  for (let j=1;j<=3;j++) {
    const y=surfaceY(j), r=radiusAt(rim,y)
    oval(c,[0,y,-r+.0013],[.015,.0028,.0020],ink)
  }
  spin(c,[[.092,.013],[.112,.028],[.130,.045],[.137,.057],[.134,.06]],jadeDark)
  const fill=group(c,'__FILL',[0,0,0])
  const surface = new THREE.CircleGeometry(1,64)
  const paint = []
  for(let i=0; i<surface.attributes.position.count; i++){
    const f=i ? .76-.14*surface.attributes.position.getY(i) : 1.17
    paint.push(f,f,f)
  }
  surface.setAttribute('color',new THREE.Float32BufferAttribute(paint,3))
  const tea = shape(fill,surface,0xffffaa,.23)
  tea.rotation.x=-PI/2
  tea.castShadow=false
  const edge=ring(fill,[0,.0006,0],.986,.009,0xf7c65c)
  const glint=group(fill,'茶面反光',[0,.0015,0])
  for(const [a,b,size] of [[.12,.67,.014],[.74,.85,.011],[2.94,3.15,.009]]){
    const arc=line(glint,Array.from({length:8},(_,k)=>new V(.91*cos(a+(b-a)*k/7),0,.91*sin(a+(b-a)*k/7))),size,0xffdc8b)
    arc.castShadow=false
    arc.raycast=()=>{}
  }
  const ripples = [0,1].map(()=>ring(fill,[0,0,0],1,.042,0xffde83))
  for(const m of [tea,edge,...ripples]) { m.raycast=()=>{}; m.castShadow=false }
  return (units:number[],amount:number,splash:number) => {
    fill.visible = amount>.001
    if(!fill.visible) return
    const h=surfaceY(amount), r=radiusAt(rim,h)
    fill.position.y=h
    tea.scale.setScalar(r+.00025)
    edge.scale.setScalar(r-.0005)
    glint.scale.setScalar(r)
    const sum = units.reduce((s,v,j)=>s+v*THREE.MathUtils.clamp(amount-j,0,1),0)
    tea.material.color.copy(tint(sum/amount))
    edge.material.color.copy(tea.material.color).lerp(new THREE.Color(0xffdf86),.48)
    ripples.forEach((wave,j)=>{
      const phase=(splash*1.6+j*.5)%1
      wave.visible = splash>0 && splash<1 && r>.065
      wave.scale.setScalar(.009+phase*.05)
      wave.position.set(0,.0015,0)
      wave.material.color.copy(tea.material.color).lerp(new THREE.Color(0xffe6ae),.8*(1-phase))
    })
  }
}

// 茶汽用带透明边的薄带，既不挡选杯，也不参与茶量计算。
function vapor(root:THREE.Group) {
  const strip=new THREE.PlaneGeometry(1,1,4,18)
  const pos=strip.attributes.position
  const rgba=[]
  for(let i=0;i<pos.count;i++) {
    const u=pos.getX(i)*2, v=pos.getY(i)+.5
    pos.setXYZ(i,.011*sin(v*PI*2)+u*(.007+.022*v)-v*.026,.151*v,0)
    rgba.push(1,1,1,(1-u*u)*Math.pow(sin(v*PI),.75))
  }
  const mat=new THREE.MeshBasicMaterial({color:0xfffbe7,vertexColors:true,transparent:true,depthWrite:false})
  strip.setAttribute('color',new THREE.Float32BufferAttribute(rgba,4))
  const steam=new THREE.Mesh(strip,mat)
  steam.raycast=()=>{}
  root.add(steam)
  return (at:THREE.Vector3,lift:number)=>{
    steam.position.copy(at)
    steam.visible=lift<.25
    mat.opacity=.38*Math.max(0,1-lift*4)
  }
}

function brazier(root:THREE.Group) {
  const base=group(root,'壶座',[rest.x,0,rest.z])
  shade(base,.217,.65)
  spin(base,[[0,.002],[.138,.002],[.146,.009],[.151,.019],[.17,.024],[.181,.031],
    [.18,.051],[.174,.061],[.165,.065],[.128,.065],[.121,.058],[0,.058]],0x6a5652,.79)
  ring(base,[0,.046,0],.181,.0027,0xc28f5a)
  for (let i=0;i<8;i++) {
    const a=PI*i/4
    oval(base,[.075*sin(a),.058,.075*cos(a)],[.014,.001,.035],0x332425).rotation.y=a
    oval(base,[.165*sin(a),.024,.165*cos(a)],[.027,.013,.013],0x382924).rotation.y=a
  }
}

const vessel: Profile = [[0,0],[.137,0],[.151,.007],[.190,.035],[.207,.065],[.213,.098],
  [.210,.135],[.199,.162],[.174,.193],[.142,.215],[.131,.222],[.128,.232],[.126,.235],[0,.235]]

// 月纹跟着壶腹弧面走，手绘的两条弧在上下两端收尖。
function moon(g: THREE.Group) {
  const coords:number[]=[],idx:number[]=[]
  for(let j=0;j<=22;j++){
    const t=j/22,u=sin(t*PI)
    for (let k=0;k<2;k++) {
      const a=-.66+.47*t+u*(k ? .28:.12)
      const y=.088+.099*t-.020*u
      const r=radiusAt(vessel,y)+.001
      coords.push(r*sin(a),y,r*cos(a))
    }
    const n=j*2
    if(j<22) idx.push(n,n+1,n+2,n+1,n+3,n+2)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(coords,3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  shape(g,geo,0xffdd89)
}

// 壶嘴沿中心线逐渐收窄，最前端有厚口沿和深色开口。
function spout(g: THREE.Object3D) {
  const path = new THREE.CatmullRomCurve3([new V(-.16,.10,0), new V(-.237,.117,0),
    new V(-.275,.174,0),new V(-.307,.19,0),tip])
  const geo = new THREE.TubeGeometry(path,30,1,20)
  const attr=geo.attributes.position
  for(let i=0; i<=30; i++) {
    const t=i/30, p=path.getPointAt(t), r=.025+.047*(1-t)**1.7
    for(let j=0; j<=20; j++){
      const n=i*21+j
      const v = new V().fromBufferAttribute(attr,n).sub(p).multiplyScalar(r).add(p)
      attr.setXYZ(n,v.x,v.y,v.z)
    }
  }
  geo.computeVertexNormals()
  shape(g,geo,jade,.32)
  const outlet=group(g,'__SPOUT',[tip.x,tip.y,tip.z])
  outlet.quaternion.setFromUnitVectors(new V(0,1,0),path.getTangent(1))
  ring(outlet,[0,0,0],.022,.0055,0x86ab87)
  oval(outlet,[0,-.001,0],[.022,.002,.022],0x593218)
}

function handle(g:THREE.Object3D) {
  const along=(a:number)=>new V(.17*cos(a),.209+.163*sin(a),0)
  const curve=Array.from({length:29},(_,i)=>along(PI*i/28))
  line(g,curve,.0175,cane,14)
  const grip=group(g,'__GRIP',[0,.372,0])
  // 提梁很细，允许从弧内抓起。拾取体不绘制，也不烘进壶身。
  const hit=new THREE.Mesh(new THREE.SphereGeometry(1,12,8),new THREE.MeshBasicMaterial())
  hit.material.visible=false
  hit.scale.set(.171,.102,.032)
  hit.position.y=-.074
  grip.add(hit)
  const up=new V(0,1,0)
  for (const side of [-1,1]) {
    oval(g,[side*.166,.191,0],[.032,.029,.029],jade)
    line(g,[new V(side*.163,.195,.025),new V(side*.19,.211,.021),
      new V(side*.194,.236,0),new V(side*.17,.247,-.019)],.0072,cord)
    for(const a of [.115,.184,.55,1.22]) {
      const t = side>0 ? a : PI-a, p=along(t), tangent=new V(-sin(t),cos(t),0)
      const collar=ring(g,[p.x,p.y,p.z],.018,a<.2 ? .0068:.0035,a<.2?cord:0x996131)
      collar.rotation.set(0,0,0)
      collar.geometry.rotateX(-PI/2)
      collar.quaternion.setFromUnitVectors(up,tangent)
    }
  }
}

function kettle(root:THREE.Group) {
  const pot=group(root,'月纹提梁壶',[rest.x,rest.y,rest.z])
  pot.rotation.y=.29
  spin(pot,vessel,jade,.30)
  spin(pot,[[0,.23],[.115,.231],[.124,.235],[.125,.241],[.119,.246],[.081,.259],[0,.264]],0x86a777,.31)
  ring(pot,[0,.233,0],.125,.0035,0x386653)
  ring(pot,[0,.245,0],.118,.0016,0xe6c783)
  oval(pot,[0,.275,0],[.039,.028,.039],0x759778,.28)
  moon(pot)
  spout(pot)
  handle(pot)
  return pot
}

// 以壶嘴为原点做一段弧形茶流。水面升高只改变纵向比例，起落用绘制范围控制。
const drift = new V(.034,0,-.025)
function teaArc(g:THREE.Group) {
  const steps=24, sides=10, count=sides*6
  const geo = new THREE.CylinderGeometry(1,1,1,sides,steps,true)
  const pos=geo.attributes.position
  for(let i=0;i<=steps;i++) {
    const t=i/steps, r=.009-.002*t
    for(let j=0;j<=sides;j++){
      const a=j*PI*2/sides
      pos.setXYZ(i*(sides+1)+j,r*sin(a)-drift.x*t,-t*t,r*cos(a)-drift.z*t)
    }
  }
  geo.computeVertexNormals()
  const mesh=shape(g,geo,0xfaba47,.24)
  mesh.name='__TEA_STREAM'
  mesh.visible=false
  mesh.castShadow=false
  mesh.raycast=()=>{}
  return (start:THREE.Vector3,y:number,q:number,amount:number) => {
    mesh.visible=q>0 && q<1
    if(!mesh.visible) return
    mesh.material.color.copy(tint(amount)).lerp(new THREE.Color(0xffde8d),.33)
    mesh.position.copy(start)
    mesh.scale.y=start.y-y
    const first=Math.floor(steps*smooth((q-.91)/.09))
    const last=Math.ceil(steps*smooth(q/.09))
    geo.setDrawRange(first*count,(last-first)*count)
  }
}

const smooth = (t:number)=>THREE.MathUtils.smoothstep(t,0,1)

export function tea(s:State):THREE.Group {
  const assembly=new THREE.Group()
  const root=group(assembly,'煮茶分茶',[0,0,0])
  brazier(root)
  const pot=kettle(root), flow=teaArc(root), steam=vapor(root)
  pot.userData.action='spout'
  const liquids=[cup(root,0),cup(root,1)]
  if(s.tools.includes('tray')){
    const flavors=teaInfo(s).flavors
    cupX.forEach((x,i)=>{
      const rim=ring(root,[x,.013,cupZ],.173,.011,[0xd79936,0x6c9c53,0xbf573e][flavors[i]])
      rim.name='__TRAY_'+i
      rim.userData.passThrough=true
    })
  }
  const guides=cupX.map((x,i)=>{
    const guide=ring(root,[x,.164,cupZ],.153,.005,0xffc947)
    guide.name='__CATCH_'+i
    guide.material.emissive.setHex(0x94692c)
    guide.castShadow=false
    guide.raycast=()=>{}
    guide.visible=false
    return guide
  })
  // 预览、倒茶和换杯都绕同一个壶嘴定位。茶流沿弧线漂移 drift，末端落在杯心。
  function pose(side:number, lean:number, from:THREE.Vector3, arc=0) {
    pot.rotation.set(0,.29+(.48+.24*side)*lean,(.575-.30*arc)*lean,'YXZ')
    const offset=tip.clone().applyQuaternion(pot.quaternion)
    const outlet=new V(THREE.MathUtils.lerp(cupX[0],cupX[1],side),.259+.09*arc,cupZ).add(drift)
    pot.position.copy(from).lerp(outlet.sub(offset),lean)
    pot.position.y+=.072*sin(lean*PI)
    pot.userData.focus=new V(0,.14,0).applyQuaternion(pot.quaternion).add(pot.position).toArray()
    return offset.add(pot.position)
  }
  const atRest=()=>steam(pose(0,0,rest),0)
  atRest()
  pot.userData.preview=(point?:THREE.Vector3, side=-1, lean=0)=>{
    guides.forEach((ring,i)=>{
      ring.visible=!!point
      ring.scale.setScalar(i===side && lean===1?1.07:1)
      ring.material.emissive.setHex(i===side && lean===1?0xffbb32:0x633b16)
    })
    if(point) steam(pose(side,lean,point),1)
    else atRest()
  }
  // 壶盖、提梁和茶流按固定顺序绘制，显隐时保持父子变换同步。
  let order=0
  root.traverse(o=>{o.renderOrder=100+order++})
  const cups=teaInfo(s).cups
  liquids.forEach((set,i)=>set(cups[i],cups[i].length,0))
  // 松手的第一帧衔接提壶预览。倒满一杯后断流、换杯，最后才把壶放回座上。
  assembly.userData.animate=(progress:number,cmd:string,old:State)=>{
    if(!/^pour[01]$/.test(cmd)) return
    const extra=s.tea.slice(old.tea.length)
    if(!extra.length) return
    const t=THREE.MathUtils.clamp(progress,0,1)
    const start=extra[0], end=extra[extra.length-1], swap=start!==end
    const oldCups=teaInfo(old).cups
    const up=swap ? .80:.60
    const lift=1-smooth((t-up)/(1-up))
    const move=swap?smooth((t-.255)/.245):0
    const side=start+(end-start)*move
    const outlet=pose(side,lift,rest,sin(move*PI))
    steam(outlet,lift)
    const active=move>.5?end:start
    const rate=swap ? [t/.255,(t-.50)/(up-.50)] : [t/up]
    liquids.forEach((set,i)=>{
      const before=oldCups[i].length, dist=cups[i].length-before
      const q = THREE.MathUtils.clamp(rate[swap&&i===end?1:0],0,1)
      const n=before+dist*q
      set(cups[i],n,dist?q:0)
      if(i===active) {
        const grade=cups[i][Math.min(cups[i].length-1,Math.floor(n))]??1
        flow(outlet,surfaceY(n),q,grade)
      }
    })
  }
  return assembly
}
