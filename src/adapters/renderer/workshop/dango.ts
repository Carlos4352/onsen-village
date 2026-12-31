import * as THREE from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { State } from '../../../domain/workshop.ts'

// DG-01 至 DG-06。局部 +X 朝签柄，+Z 朝玩家。展示面略朝上，让烤痕朝镜头。
type Point = [number, number, number]
type Geo = THREE.BufferGeometry
const { PI, sin, cos, max, min, abs, sqrt } = Math
const { smoothstep, lerp } = THREE.MathUtils
const cx = -.10, cz = -.15, restZ = -.034, restY = .351, grillY = .322
const sauceX = [-.565, -.245, .075], sauceZ = .317
const syrup = [0xdf8114, 0x589337, 0xc33c26], zest = [0xffc444, 0xa6c85d, 0xff7751]
const jade = 0x729488, honey = 0xf3b960
const display = .59, radius = .12, step = .232
const home: Point = [.295, .082, .323]

function node(root: THREE.Object3D, pos: Point, name = '') {
  const g = new THREE.Group()
  g.name = name
  g.position.set(...pos)
  root.add(g)
  return g
}
function action(g: THREE.Group, cmd: string, focus: Point) {
  g.userData.action = cmd
  g.userData.focus = focus
  return g
}
function add(root: THREE.Object3D, geo: Geo, p: Point, color: number, roughness = .7) {
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness }))
  m.position.set(...p)
  m.castShadow = m.receiveShadow = true
  root.add(m)
  return m
}
function board(root: THREE.Object3D, p: Point, size: Point, col: number, bevel = .008) {
  return add(root, new RoundedBoxGeometry(...size, 2, bevel), p, col)
}
function rod(root: THREE.Object3D, p: Point, r: number, len: number, color: number, alongX = true) {
  const m = add(root, new THREE.CylinderGeometry(r, r, len, 16), p, color)
  if (alongX) m.rotation.z = -PI / 2
  else m.rotation.x = PI / 2
  return m
}
function lathe(root: THREE.Object3D, profile: [number,number][], color: number, roughness: number) {
  return add(root, new THREE.LatheGeometry(profile.map(([x,y]) => new THREE.Vector2(x,y)), 48),
    [0,0,0], color, roughness)
}
function rim(root: THREE.Object3D, y: number, r: number, thickness: number, col: number) {
  const m = add(root, new THREE.TorusGeometry(r, thickness, 8, 48), [0,y,0], col, .36)
  m.rotation.x = PI / 2
  return m
}

// 炉腔留空，烤网下面可见燃炭。两座离火架在炭床前沿。
function grill(root: THREE.Group) {
  const g = node(root, [cx,0,cz], 'DG-01')
  const stone = 0x494357, lip = 0x645869, iron = 0x837176
  board(g,[0,.023,0],[1.075,.046,.568],0x8f4526,.017)
  board(g,[0,.046,0],[1.035,.012,.535],0xbb6635,.005)
  for (const sx of [-1,1]) for (const sz of [-1,1])
    board(g,[sx*.388,.071,sz*.183],[.119,.058,.091],stone,.014)
  board(g,[0,.113,0],[.965,.075,.455],stone,.026)
  for (const sign of [-1,1]) {
    board(g,[0,.155,sign*.213],[.965,.121,.069],stone,.021)
    board(g,[0,.209,sign*.212],[.937,.014,.062],lip,.007)
    board(g,[sign*.45,.165,0],[.082,.121,.434],stone,.018)
    const post = node(g,[sign*.45,0,restZ-cz])
    board(post,[0,.271,0],[.076,.124,.101],lip,.015)
    for(const side of [-1,1]) board(post,[0,.341,side*.034],[.076,.057,.028],lip,.011)
    board(post,[0,.313,0],[.081,.014,.106],0xb77b49,.006)
    board(g,[sign*.309,.155,.25],[.035,.099,.015],0xa37654,.006)
    for(const y of [.126,.181]) rod(g,[sign*.309,y,.261],.007,.007,0xe3aa69,false)
  }
  const bed = board(g,[0,.146,-.019],[.834,.016,.31],0xd44015,.006)
  bed.material.emissive.setHex(0xff720c)
  bed.material.emissiveIntensity = .85
  const coal = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1),
    new THREE.MeshStandardMaterial({roughness:.93}), 30)
  const o = new THREE.Object3D()
  for(let i=0;i<30;i++){
    o.position.set((i%10-4.5)*.081,.162+sin(i*7)*.004,(Math.floor(i/10)-1)*.094-.019)
    o.rotation.set(i*1.2,i*.7,.14*sin(i))
    o.scale.set(.047,.026,.048)
    o.updateMatrix()
    coal.setMatrixAt(i,o.matrix)
    coal.setColorAt(i,new THREE.Color([0x462e32,0x623634,0xa23b24,0x503037,0xce4c21,0x342b37,0x9d3927][i%7]))
  }
  coal.receiveShadow = true
  g.add(coal)
  for(let i=-8;i<=8;i++) rod(g,[i*.048,.194,-.027],.005,.36,iron,false)
  for(let i=-2;i<=2;i++) rod(g,[0,.186,i*.071-.027],.004,.855,iron)
  for(const x of [-.10,0,.10]) board(g,[x,.148,.249],[.066,.024,.006],0x2d2330,.003)
  return bed.material
}

// 两面各自按局部法线着色，焦边始终跟着竹签转。烤斑只取决于位置和丸子序号。
function mochi(index: number) {
  const geo = new THREE.SphereGeometry(radius, 80, 52)
  const p = geo.getAttribute('position'), normals = geo.getAttribute('normal')
  const colors = new THREE.BufferAttribute(new Float32Array(p.count*3),3)
  geo.setAttribute('color',colors)
  const roasts = Array.from({length:3},()=>new Float32Array(p.count*3))
  const side = new Uint8Array(p.count)
  const rice = new THREE.Color(0xfff1d7), caramel = new THREE.Color(0xf69b23)
  const toast = new THREE.Color(0xc46120), char = new THREE.Color(0x511f14)
  const c = new THREE.Color()
  for (let i=0;i<p.count;i++){
    const x = normals.getX(i), y = normals.getY(i), z = normals.getZ(i)
    const f = y*cos(display)+z*sin(display)
    side[i] = f<0 ? 1 : 0
    const v = z*cos(display)-y*sin(display)
    const noise = sin(8*x+3*v+index)*sin(13*v-index) + .63*cos(21*x-18*v+index)*sin(16*x+index)
    const grain = sin(x*41+v*22)*sin(v*49+index)
    const d = abs(f)+noise*.08+grain*.04
    // 纵横铁条间距分别是 .048 和 .071 米，网印随签转，不能粘在屏幕上。
    const grid = max(smoothstep(cos(x*PI*5+.1*noise),.48,.94),
      .9*smoothstep(cos(v*PI*3.38+.15*grain),.68,.96))
    const r = radius*(1+.006*noise+.003*grain)
    p.setXYZ(i,x*r,y*r,z*r)
    c.copy(rice).multiplyScalar(.97+.025*noise+.023*grain).toArray(roasts[0],i*3)
    c.lerp(caramel,smoothstep(d,.39,.83)).lerp(toast,.93*smoothstep(d+.055*grain,.85,1.09)).toArray(roasts[1],i*3)
    c.lerp(toast,.92*smoothstep(d,.37,.87)).lerp(char,.29*smoothstep(d,.65,1.15)
      +.7*grid*smoothstep(d,.46,.75)).toArray(roasts[2],i*3)
  }
  function paint(heat: number[]) {
    for (let i=0;i<p.count;i++) {
      const a = roasts[heat[side[i]]], j = i*3
      colors.setXYZ(i,a[j],a[j+1],a[j+2])
    }
    colors.needsUpdate=true
  }
  return {geo,paint}
}

// 两条顺着米团弧面的蜜线，中间保留一段能看出烤痕的区域。
function glaze(root: THREE.Group, x: number, color: number) {
  const g = node(root,[x,0,0])
  for (const side of [0,1]) {
    const local = node(g,[0,0,0])
    local.rotation.x = display + side*PI
    for(const k of [-1,1]){
      // 把薄薄的椭圆酱层贴到团子表面，收细两头，刷痕能跟着团子翻到背面。
      const geo=new THREE.SphereGeometry(1,36,16)
      const p=geo.getAttribute('position')
      for(let i=0;i<p.count;i++){
        const u=p.getX(i)*.094
        const v=k*.035+.2*u+.006*cos(43*u+x*3)+p.getZ(i)*.013
        p.setXYZ(i,u,sqrt(radius**2-u*u-v*v)+.0007+p.getY(i)*.005,v)
      }
      geo.computeVertexNormals()
      add(local,geo,[0,0,0],color,.26)
    }
  }
  return g
}

function sauce(root: THREE.Group, i: number, selected: boolean) {
  const x=sauceX[i]
  const dish=action(node(root,[x,0,sauceZ],'__SAUCE_'+(i+1)), 'sauce'+i,[x,.052,sauceZ])
  lathe(dish,[[0,.007],[.071,.007],[.074,0],[.085,0],[.089,.011],[.098,.014],[.124,.038],
    [.138,.067],[.138,.073],[.134,.076],[.13,.073],[.117,.043],[.079,.024],[0,.022]],jade,.29)
  rim(dish,.073,.134,.004,0xd9d7ac)
  rim(dish,.017,.096,.0035,0x4c786e)
  if (selected) rim(dish,.007,.145,.006,0xf8c458)
  const topping=lathe(dish,[[0,.026],[.084,.029],[.111,.045],[.119,.052],[.112,.051],[0,.052]],syrup[i],.22)
  topping.receiveShadow = false
  for(let k=0;k<10;k++){
    const angle = (k+i*.3)*2.4, r=.025+.071*(k%4)/3
    const fleck=add(dish,new THREE.SphereGeometry(1,8,6),
      [r*cos(angle),.052,r*sin(angle)],k%3?zest[i]:syrup[i],.3)
    fleck.scale.set(i===2?.026:.012,.0025,i===1?.006:.004)
    fleck.rotation.y=sin(k+i)*1.4
  }
  const shine=add(dish,new THREE.TorusGeometry(.096,.0025,6,15,.84),[0,.053,0],0xffefbc,.32)
  shine.rotation.set(-PI/2,0,1.9)
}

function brush(root: THREE.Group) {
  board(root,[.417,.029,.324],[.137,.058,.219],jade,.018)
  const g=action(node(root,home,'__BRUSH'),'brush',[home[0]+.25,home[1],home[2]])
  board(g,[.141,0,0],[.099,.041,.125],honey,.01)
  board(g,[.29,0,0],[.30,.032,.068],0xedab56,.014)
  // 柄尾挂绳孔，铜色孔沿。
  const eye = node(g,[.406,.015,0])
  add(eye,new THREE.CylinderGeometry(.012,.012,.003,20),[0,0,0],0x8d431e)
  rim(eye,.002,.013,.0025,0xffce76)
  for(let i=0;i<4;i++) board(g,[.143+i*.01,0,0],[.009,.046,.131],0xd64424,.004)
  for(let i=-6;i<=6;i++){
    const bristle=board(g,[.049,.002*cos(i*3),i*.0104],[.104,.028,.012],
      [0xf7d995,0xffeaba,0xedbf82][(i+6)%3],.006)
    bristle.rotation.y=i*.024
  }
  const tip=board(g,[.006,0,0],[.021,.031,.152],syrup[0],.007)
  tip.name='__BRUSH_TIP'
  return { g, tip }
}

export function dango(s: State): THREE.Group {
  const root = new THREE.Group()
  root.name = 'dango'
  const ember = grill(root)
  const rest = node(root,[cx,restY,restZ],'__REST')
  const grate = node(root,[cx,grillY,cz-.027],'__GRILL')
  const roll = node(root,[cx,restY,restZ],'__ROLL')
  const balls = action(node(roll,[0,0,0]),'fire',[cx,restY,restZ])
  const handle = action(node(roll,[0,0,0]),'flip',[cx+.657,restY,restZ])
  const bamboo = lathe(handle,[[0,-.55],[.012,-.504],[.016,-.473],[.018,.454],[.022,.584],
    [.026,.664],[.025,.775],[.018,.786],[0,.786]],honey,.53)
  bamboo.rotation.z = -PI/2
  for(const x of [.592,.614,.737]){
    const knot=add(handle,new THREE.TorusGeometry(.025,.0035,7,28),[x,0,0],0xc68639,.48)
    knot.rotation.y=PI/2
  }
  const notch = board(handle,[.677,.023,0],[.070,.007,.009],0x934e23,.003)
  notch.rotation.x=display
  notch.position.set(.677,.023*cos(display),.023*sin(display))

  const rice = [-1,0,1].map(i=>{
    const {geo,paint} = mochi(i)
    const ball=add(balls,geo,[i*step,0,0],0xffffff,.56)
    ball.material.vertexColors=true
    paint(s.heat)
    return {paint, glaze:glaze(balls,i*step,syrup[max(0,s.sauce)])}
  })
  for(let i=0;i<3;i++)sauce(root,i,s.sauce===i)
  const {g:wand,tip}=brush(root)
  // 拖动时只试刷碰到的丸子，松手后才由领域层记录整串用的酱。
  function preview(dip:number, touched:number, base=s.sauce) {
    tip.visible=dip>=0
    if(tip.visible) tip.material.color.setHex(syrup[dip])
    rice.forEach(({glaze},i)=>{
      const id=touched & (1<<i) ? dip : base
      glaze.visible=id>=0
      if(glaze.visible) glaze.traverse(o=>{
        if (o instanceof THREE.Mesh) o.material.color.setHex(syrup[id])
      })
    })
  }
  wand.userData.preview=preview
  wand.userData.balls=rice.map(({glaze})=>[cx+glaze.position.x,restY,restZ])
  let lastHeat=s.heat
  root.userData.animate=(progress: number, cmd: string, old: State)=>{
    const t = min(1,max(0,progress))
    const fire = cmd==='fire', flip = cmd==='flip', brushing = cmd.startsWith('sauce')&&s.sauce>=0
    const lift = sin(PI*t)
    // 先抬过搁架两边的挡块，再平移到炉心。回来时倒过来走。
    const travel = fire ? min(t,1-t) : 0
    const under = smoothstep(travel,.11,.38)
    const clear = smoothstep(travel,0,.12)*(1-smoothstep(travel,.26,.43))
    roll.position.lerpVectors(rest.position,grate.position,under)
    roll.position.y += flip ? .056*lift : .064*clear
    roll.rotation.x = (flip ? lerp(old.face,s.face,smoothstep(t,0,1)) : s.face)*PI + under*(PI-display)
    ember.emissiveIntensity=.85+under*.8
    const heat = fire && t<.5 ? old.heat : s.heat
    if (lastHeat!==heat) {
      for(const ball of rice) ball.paint(heat)
      lastHeat=heat
    }

    // 先蘸，再让刷毛沿三颗丸子的圆面扫过，最后送回瓷托。
    const dip = brushing ? smoothstep(t,0,.22) : 0
    const reach = smoothstep(t,.22,.40), sweep = smoothstep(t,.40,.8), back=smoothstep(t,.8,1)
    const x = -.316+.632*sweep
    const radial = max(0,abs(x-Math.round(x/step)*step)-.028)
    const h = sqrt(radius**2-radial**2)
    wand.position.set(...home)
    wand.rotation.set(0,0,0)
    if(brushing) {
      const arc = sin(PI*dip)+sin(PI*reach)+sin(PI*back)
      wand.position.x=lerp(lerp(lerp(home[0],sauceX[s.sauce],dip),cx+x,reach),home[0],back)
      wand.position.y=lerp(lerp(lerp(home[1],.054,dip),restY+h*cos(display)+.007,reach),home[1],back)+.116*arc
      wand.position.z=lerp(lerp(lerp(home[2],sauceZ,dip),restZ+h*sin(display),reach),home[2],back)
      wand.rotation.x=display*reach*(1-back)
      wand.rotation.z=(.76+.18*reach)*dip*(1-back)
    }
    const dipped = brushing && t<.22 ? old.dip : s.dip
    const mask=brushing ? rice.reduce((bits,_,i)=>sweep<.24+i*.26?bits:bits|(1<<i),0) : 0
    preview(dipped,mask,brushing?old.sauce:s.sauce)
  }
  root.userData.animate(1,'',s)
  return root
}
