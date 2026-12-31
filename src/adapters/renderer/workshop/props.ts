// 工位专用的展示道具。米制，台面为局部 y=0，玩家从 +Z 侧看。
import * as T from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { herbInfo, type State } from '../../../domain/workshop.ts'

type Vec = [number, number, number]
type Shape = [number, number][]
const V = (p: Vec) => new T.Vector3(...p)
const jade = 0x649687, ivory = 0xffefd2, crimson = 0xc63d23
const colors = [0xef9d16, 0x509146, 0xc56632]
function part(parent:T.Object3D, p:Vec = [0,0,0], name='') {
  const o = new T.Group()
  o.position.set(...p)
  o.name = name
  parent.add(o)
  return o
}
function piece(parent:T.Object3D, geo:T.BufferGeometry, p:Vec, color:number, roughness=.74) {
  const mat = new T.MeshStandardMaterial({color,roughness})
  const o = new T.Mesh(geo, mat)
  o.castShadow = o.receiveShadow = true
  o.position.set(...p)
  parent.add(o)
  return o
}
function box(parent:T.Object3D,p:Vec,size:Vec,c:number,r=.01) {
  return piece(parent,new RoundedBoxGeometry(...size,2,r),p,c)
}
function oval(parent:T.Object3D,p:Vec,size:Vec,c:number,rough=.68) {
  const o = piece(parent,new T.SphereGeometry(1,20,12),p,c,rough)
  o.scale.set(...size)
  return o
}
function turn(parent:T.Object3D, shape:Shape, c:number, rough=.44) {
  return piece(parent,new T.LatheGeometry(shape.map(([r,y])=>new T.Vector2(r,y)),48),[0,0,0],c,rough)
}
function rim(parent:T.Object3D, y:number, radius:number, tube:number, color:number) {
  const m = piece(parent,new T.TorusGeometry(radius,tube,8,48),[0,y,0],color,.40)
  m.rotation.x = Math.PI/2
  return m
}
function line(parent:T.Object3D, points:Vec[], r:number, color:number) {
  const path = new T.CatmullRomCurve3(points.map(V))
  return piece(parent,new T.TubeGeometry(path,16,r,6,false),[0,0,0],color)
}
function tap(o:T.Group, action:string, focus:Vec) {
  o.userData.action=action
  o.userData.focus=focus
  return o
}

// 保留板面厚度，长边沿木纹。台板上只有可以移开的实物。
export function counter(kind:string) {
  const table=new T.Group()
  table.name='cedar_counter'
  for(let i=0;i<5;i++){
    const z=-.4+i*.2
    box(table,[0,-.039,z],[1.6,.078,.2],[0xc77b42,0xd78f50,0xd79452,0xce8347,0xd78d51][i],.008)
    for (let j=0;j<3;j++){
      const x=-.76+((i*17+j*11)%13)*.066
      const a=z-.084+.068*j
      line(table,[[x,.0002,a],[x+.13,.0002,a+.002],[x+.28,.0002,a-.003],[x+.49,.0002,a+.001]],.00065,0xbe743c)
    }
  }
  for (const side of [-1,1]){
    box(table,[side*.75,-.098,0],[.088,.058,.96],0x764129,.009)
    for(const z of [-.425,.425]){
      box(table,[side*.718,-.437,z],[.086,.824,.09],0x914725,.01)
      oval(table,[side*.73,0,z],[.010,.0015,.010],0x814527)
    }
  }
  box(table,[0,-.172,0],[1.455,.198,.847],0xae5b2b,.008)
  for(const x of [-.35,.35]){
    box(table,[x,-.174,.433],[.66,.15,.035],0xd5833d,.015)
    box(table,[x,-.174,.475],[.138,.025,.052],0x865134)
  }
  if(kind==='tea'){
    box(table,[0,.0085,0],[1.540,.017,.91],0x9b4f27,.008)
    box(table,[0,.018,0],[1.526,.012,.893],0xe8b472,.006)
  }
  // 柜身和木纹不会动，摆放时一次合批。杯、壶、酱碟等独立挂在台面上。
  const pieces=table.children.map(node=>{
    const m=node as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
    m.updateMatrix()
    const g=m.geometry.applyMatrix4(m.matrix)
    const rgb=new Float32Array(g.attributes.position.count*3)
    for(let i=0;i<rgb.length;i+=3)m.material.color.toArray(rgb,i)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    return g.index ? g.toNonIndexed() : g
  })
  const body=piece(table.clear(),mergeGeometries(pieces),[0,0,0],0xffffff)
  body.material.vertexColors=true
  return table
}
function citron(parent:T.Group) {
  // 半月形带皮柚片。小隔膜与果肉同弧，不靠贴图模拟体积。
  for(let j=0;j<2;j++){
    const sector=part(parent,[.016-j*.034,.008+j*.012,(j-.55)*.065])
    sector.rotation.y=(j-.5)*.7
    const radius=.093
    const wedge=new T.Shape()
    wedge.moveTo(-radius,0)
    wedge.lineTo(radius,0)
    wedge.absarc(0,0,radius,0,Math.PI,false)
    const peel=piece(sector,new T.ExtrudeGeometry(wedge,{depth:.017,bevelEnabled:true,bevelSize:.002,bevelThickness:.0015,bevelSegments:2}),[0,0,.03],0xf2ac17)
    peel.rotation.x=-Math.PI/2
    const flesh=piece(sector,new T.CircleGeometry(.082,26,0,Math.PI),[0,.019,.03],0xffda54)
    flesh.rotation.x=-Math.PI/2
    for (let i=1;i<5;i++){
      const a=i*Math.PI/5
      line(sector,[[0,.020,.03],[.039*Math.cos(a),.020,.03-.039*Math.sin(a)],[.081*Math.cos(a),.020,.03-.081*Math.sin(a)]],.0017,0xffefa3)
    }
  }
}
function greens(parent:T.Group) {
  for(let i=0;i<5;i++){
    const leaf=part(parent,[0,.013,.045])
    leaf.rotation.y=(i-2)*.68
    leaf.rotation.x=.14+(i%3)*.183
    oval(leaf,[0,0,-.061],[.036,.011,.077],[0x487e2b,0x82b339,0x659935,0x94bd41,0x609937][i])
    line(leaf,[[0,.005,.018],[0,.011,-.048],[0,.006,-.124]],.0019,0xc6d976)
  }
}
function ginger(parent:T.Group) {
  for(const d of [-1,1]){
    const root=part(parent,[.04*d,.028,.01])
    root.rotation.y=.32*d
    for(let j=0;j<3;j++)oval(root,[0,0,(j-1)*.036],[j===1?.045:.035,.03,.039],[0xf3ad56,0xdd883e,0xe99c50][j])
  }
  line(parent,[[0,0,0],[.02,.063,-.03],[.05,.12,-.078]],.004,0x658e37)
  for(let j=0;j<6;j++)oval(parent,[.027+.006*j+(-1)**j*.009,.075+j*.011,-.056-j*.006],[.014,.019,.015],j>3?0xed6740:0xc23217)
}
function portions(parent:T.Group,i:number,grade:number) {
  if(grade<2) [citron,greens,ginger][i](parent)
  else {
    const dust=grade===3
    if (dust) oval(parent,[0,.007,0],[.094,.019,.084],colors[i])
    for(let k=0;k<(dust?22:12);k++){
      const a=k*2.4,r=Math.sqrt((k+.1)/(dust?22:12))*.086
      const center:Vec=[r*Math.cos(a),dust?.022:.015,r*Math.sin(a)]
      const b=dust ? oval(parent,center,[.01,.005,.012],colors[i])
        : box(parent,center,[.033+.011*Math.sin(k),.009,.029+.01*Math.cos(k*2)],colors[i],.004)
      b.rotation.z=.31*Math.cos(k*4.1)
      b.rotation.y=a
      b.material.color.offsetHSL(0,0,.05*Math.sin(k))
    }
  }
}
function dish(parent:T.Group,i:number,x:number,z:number,cmd:string,grade:number,active:boolean,scale=1) {
  const bowl=tap(part(parent,[x,0,z],'__BOWL_'+(i+1)),cmd+i,[x,.084,z])
  bowl.scale.setScalar(scale)
  turn(bowl,[[0,0],[.087,0],[.095,.009],[.122,.025],[.139,.05],[.143,.067],[.139,.072],[.134,.068],[.127,.051],[.108,.038],[.084,.026],[0,.025]],active?jade:0xc1aa83)
  turn(bowl,[[.143,.067],[.142,.072],[.139,.075],[.134,.073],[.127,.054],[.109,.041],[.084,.029],[0,.028]],ivory)
  if(active)rim(bowl,.004,.151,.006,0xffdb80)
  portions(part(bowl,[0,.026,0],'__DOSE'),i,grade)
  if(!active) bowl.traverse(m=>{ if(m instanceof T.Mesh) m.material.color.lerp(new T.Color(0xcac2a6),.36) })
  return bowl
}
export function teaFlavors(s:State) {
  const root=new T.Group()
  // 三碟与茶具挂在同一个托盘上。
  for(let i=0;i<3;i++)dish(root,i,-.678+i*.177,-.315,'tea',1,s.cupFlavors?.includes(i)??s.flavor===i,.59)
  return root
}
function bag(parent:T.Group,closed:boolean) {
  const b=tap(part(parent,[.499,0,.202],'__BAG'),'makeHerb',[.499,.14,.202])
  turn(b,[[0,0],[.102,0],[.119,.009],[.15,.029],[.149,.036],[.146,.037],[.13,.028],[.093,.019],[0,.019]],0xa05932,.63)
  const cloth = turn(b,closed ? [[0,.021],[.068,.019],[.095,.024],[.119,.047],[.124,.073],[.119,.106],[.096,.155],[.061,.199],[.037,.22],[.045,.239],[.065,.257],[.075,.288],[.069,.291],[.062,.277],[.04,.254],[.027,.232],[0,.222]]
    : [[0,.021],[.069,.02],[.107,.037],[.12,.068],[.114,.117],[.086,.17],[.086,.185],[.098,.211],[.098,.22],[.09,.219],[.083,.211],[.074,.184],[.065,.114],[0,.10]],0xffebbf,.87)
  const a=cloth.geometry.attributes.position
  for(let i=0;i<a.count;i++){
    const x=a.getX(i),y=a.getY(i),z=a.getZ(i),th=Math.atan2(x,z)
    const k=1+(.03+.12*Math.max(0,y-.155)/.136)*Math.sin(10*th+.4*Math.sin(y*24))
    a.setXYZ(i,x*k,y+.004*Math.cos(th*10)*Math.max(0,(y-.21)/.081),z*k)
  }
  cloth.geometry.computeVertexNormals()
  if (!closed) {
    oval(b,[0,.119,0],[.068,.017,.068],0x996942)
    rim(b,.17,.088,.005,crimson)
    for(const side of [-1,1]){
      const dx=side*.093
      line(b,[[.01*side,.17,.087],[dx*.61,.13,.106],[dx,.051,.086]],.005,crimson)
      oval(b,[dx,.05,.086],[.009,.011,.009],crimson)
    }
    return b
  }
  rim(b,.219,.043,.009,crimson)
  rim(b,.226,.043,.007,crimson)
  for(const side of [-1,1]){
    const dx=side*.075
    line(b,[[0,.22,.043],[dx,.232,.055],[dx*1.08,.202,.061],[dx*.6,.201,.059],[0,.22,.046]],.006,crimson)
    line(b,[[0,.22,.043],[dx*.44,.192,.073],[dx*.69,.112,.123]],.0055,crimson)
    oval(b,[dx*.69,.112,.122],[.011,.012,.011],crimson)
  }
  line(b,[[0,.22,-.044],[.018,.32,-.083],[.059,.328,-.078],[.037,.264,-.054],[0,.22,-.04]],.006,crimson)
  return b
}

export function herbs(s:State) {
  const root=new T.Group()
  const info=herbInfo(s)
  // 左边取料，中间合磨，右边试香和收绳。盘中只示范原料，真正的粗细看石钵里。
  const bowls=s.grind.map((grade,i)=>dish(root,i,-.565,(i-1)*.322,'bowl',1,grade>0,1.06))
  if(s.tools.includes('dish')){
    const plate=tap(part(root,[-.302,0,.395],'__SPLIT'),'plate',[-.302,.047,.395])
    turn(plate,[[0,.009],[.047,.009],[.058,.001],[.069,.001],[.076,.014],[.105,.032],[.111,.05],[.108,.056],[.102,.048],[.087,.039],[.065,.026],[0,.022]],jade)
    rim(plate,.05,.109,.004,ivory)
    if(s.split?.grade===0){
      const half=part(plate,[0,.025,0],'__HALF')
      half.scale.setScalar(.74)
      portions(half,s.split.id,1)
    }
  }
  const mortar=tap(part(root,[0,0,.06],'__MORTAR'),'mortar',[0,.17,.06])
  mortar.scale.setScalar(1.62)
  turn(mortar,[[0,0],[.13,0],[.17,.04],[.197,.133],[.20,.174],[.19,.196],[.17,.204],[.15,.192],[.146,.163],[.128,.11],[.09,.07],[0,.062]],0x81907c,.88)
  rim(mortar,.19,.185,.009,0x99a694)
  const hand=part(mortar,[.054,.105,-.012],'__PESTLE')
  const grist=part(mortar,[0,.106,0],'__GRIST')
  const portionsInBowl=info.layers.map(({id:i,grade},j)=>{
    const a=j*Math.PI*2/info.layers.length+.33
    const r=info.layers.length===1 ? .025:.059
    const portion=part(grist,[Math.cos(a)*r,0,Math.sin(a)*r])
    portion.scale.setScalar(s.split?.id===i?.49:info.layers.length===1?.85:.59)
    portions(portion,i,grade)
    return portion
  })
  turn(hand,[[0,-.025],[.019,-.023],[.035,-.012],[.047,.015],[.045,.042],[.028,.081],[.023,.225],[.027,.251],[.036,.278],[.033,.29],[0,.295]],0x9fa28a,.8)
  if(s.tools.includes('pestle')){
    const marks=part(hand,[0,0,0],'__GRADUATIONS')
    rim(marks,.192,.025,.0028,crimson)
    rim(marks,.214,.025,.0028,0xe5ae47)
  }
  hand.rotation.set(.48,0,-.58)
  const grip=new T.Vector3(0,.27,0).applyQuaternion(hand.quaternion).add(hand.position)
    .multiply(mortar.scale).add(mortar.position)
  tap(hand,'grind',grip.toArray())
  const cup=tap(part(root,[.568,0,-.21],'__TEST'),'smell',[.568,.126,-.21])
  turn(cup,[[0,0],[.091,0],[.12,.018],[.139,.086],[.139,.133],[.136,.136],[.127,.136],[.121,.084],[0,.042]],0xc5e2d7)
  rim(cup,.133,.134,.0045,ivory)
  turn(cup,[[0,.12],[.129,.12],[.129,.124],[0,.124]],0x71c5bc,.19)
  const scent = (s.tested?info.layers:[]).map(({id:i,grade},j)=>{
    const a=j*Math.PI*2/info.layers.length
    const floating=part(cup,[.057*Math.cos(a),.125,.057*Math.sin(a)])
    floating.scale.setScalar(.40)
    portions(floating,i,grade)
    return floating
  })
  const pouch=bag(root,false),bundle=bag(root,true)
  bundle.visible=false
  if(!info.canMake) pouch.children.forEach(o=>{if(o instanceof T.Mesh)o.material.color.lerp(new T.Color(0xb9ab8b),.33)})
  root.userData.animate=(t:number,cmd:string,old:State)=>{
    if(cmd.startsWith('add')){
      const i=+cmd.slice(-1)
      bowls[i].position.y=.024*Math.sin(t*Math.PI)
      const portion=portionsInBowl[info.pick.indexOf(i)]
      if(portion && !old.grind[i]) portion.position.y=.155*(1-t)**3
    }
    if((cmd==='grind'||cmd==='fine') && s.grind.some((v,i)=>v!==old.grind[i])){
      const lift=Math.sin(t*Math.PI)
      const angle=t*Math.PI*1.25
      hand.rotation.z=-.58+.48*lift
      hand.position.x=.054+.048*Math.cos(angle)*lift
      hand.position.z=-.012+.045*Math.sin(angle)*lift
      grist.rotation.y=(1-t)*1.5
      grist.scale.y=1-.24*lift
    }
    if(cmd==='smell')scent.forEach((p,j)=>{
      const delay=.23*(info.layers[0].grade-info.layers[j].grade)
      const a=T.MathUtils.smoothstep(t,delay,delay+.4)
      p.position.y=.056+.069*a
      p.visible=a>.06
      p.scale.setScalar(.40*Math.min(1,a*2))
    })
    // 岛上完成后留在桌上。图册演示还会把药包收走。
    const keep=cmd==='seal'
    if(keep || (cmd==='makeHerb'&&s.bags>old.bags)){
      const tie=T.MathUtils.smoothstep(t,.02,.30)
      const store=keep?0:T.MathUtils.smoothstep(t,.69,.92)
      pouch.visible=t<.23||(!keep&&t>.9)
      pouch.scale.setScalar(t<.23?1-.12*tie:T.MathUtils.smoothstep(t,.9,1))
      bundle.visible=t>=.23&&(keep||t<.91)
      bundle.scale.setScalar((.86+.14*tie)*(1-store))
      bundle.position.y=(keep?0:.08*tie)+.07*Math.sin(t*Math.PI)
      bundle.position.z=.202+.26*store
    }
  }
  return root
}
