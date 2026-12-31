import * as THREE from 'three/webgpu'
import type { State } from '../../../domain/workshop.ts'

// 潮见岛手作镜头预演 · 原创程序网格。1 单位为 1 米，朝玩家的方向是 +Z。
// 每个能点的部件单独合批，形态只取决于传进来的田畦状态。
type P = [number, number, number]
const { sin, cos, PI } = Math
const tau = 2 * PI
const green = [0x3b7836, 0x85b332, 0x659939, 0x558934]
const blueGreen = [0x3b9574, 0x6cbf77, 0x59a768, 0x348374]
const cream = 0xfff2ce
const red = 0xcf4431
const wood = 0xb46f3c
const darkWood = 0x764128
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** 顶点色给叶片、杉木和竹篾分层。每个批次在同一个局部原点生成。 */
class Batch {
  private xyz: number[] = []
  private rgb: number[] = []
  private index: number[] = []
  private ink = new THREE.Color()

  point(p: P, color: number, light = 1) {
    this.xyz.push(...p)
    const {r, g, b} = this.ink.setHex(color)
    this.rgb.push(r * light, g * light, b * light)
  }

  // 沿轴向从底往顶逐圈连接，最后一段共用首列顶点。
  rings(rows: number, sides: number, point: (t: number, angle: number, j: number) => void) {
    const start = this.xyz.length / 3
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j < sides; j++) {
        point(i / rows, tau * j / sides, j)
        if (i === rows) continue
        const a = start + i * sides + j, b = j + 1 === sides ? a - j : a + 1
        this.index.push(a, a + sides, b, b, a + sides, b + sides)
      }
    }
  }

  // 带少许不对称的饱满轮廓。切面从下至上逐渐转亮。
  oval([x,y,z]: P, [rx,ry,rz]: P, color: number, n = 10, lobes = 0) {
    this.rings(Math.ceil(n * .6), n, (t, a) => {
      const h = -cos(t * PI), skew = lobes * sin(3 * a + h) * sin(PI * t)
      const r = sin(t * PI) * (1 + skew)
      this.point([x + rx*r*cos(a), y + ry*(h + skew*.23), z + rz*r*sin(a)], color, .82 + .21*h)
    })
  }

  // 土地和苔草地按实际位置采样，纹理不会随鼠标或机位变化。
  field([x,y,z]: P, w: number, h: number, color: number, n: number, m: number, lawn = false) {
    const start = this.xyz.length / 3
    for (let j=0; j<=m; j++) for (let i=0; i<=n; i++) {
      const u = x + w*(i/n-.5), v = z + h*(j/m-.5)
      const fine = sin(i*27.17 + j*39.79 + sin(45.27*i*j))
      const broad = cos(u*11+v)*sin(v*9+cos(u*15))
      const border = Math.min(1,i/3,j/3,(n-i)/3,(m-j)/3)
      const shade = lawn ? .87+.12*fine+.13*broad : .61+.27*border+.17*fine+.08*broad
      const lift = lawn ? -.002+.0017*fine : .004*broad+.002*fine
      this.point([u,y+lift,v],color,shade)
      const a = start+j*(n+1)+i, b = a+n+1
      if (i<n && j<m) this.index.push(a,b,b+1,a,b+1,a+1)
    }
  }

  // 木构件在不同方向保留不同的厚度和倒圆半径。
  board([x,y,z]: P, size: P, color: number, radius = .01, tilt = 0) {
    const box = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3)
    const attr = box.getAttribute('position'), ib = box.index!
    const vertices = new Map<number,number>(), remap: number[] = []
    for (let i = 0; i < attr.count; i++) {
      const coords = [attr.getX(i), attr.getY(i), attr.getZ(i)]
      const key = coords.reduce((sum,a) => sum*4+Math.round((a+.5)*3),0)
      const existing = vertices.get(key)
      if (existing !== undefined) { remap.push(existing); continue }
      vertices.set(key,this.xyz.length/3)
      remap.push(this.xyz.length/3)
      const exposed = coords.filter(a => Math.abs(a) > .4).length
      const [u,v,w] = coords.map((a,k) => {
        const r = Math.min(radius, size[k] * .41)
        return Math.sign(a) * (size[k] / 2 - r + (Math.abs(a) > .4 ? r / Math.sqrt(exposed) : 0))
      })
      this.point([x+u, y+v*cos(tilt)-w*sin(tilt), z+v*sin(tilt)+w*cos(tilt)], color, 1 + coords[1]*.18)
    }
    for (let i = 0; i < ib.count; i++) this.index.push(remap[ib.getX(i)])
    box.dispose()
  }

  rod(from: P, to: P, radius: number, color: number, tip = radius, n = 8) {
    const axis = new THREE.Vector3(to[0]-from[0], to[1]-from[1], to[2]-from[2])
    const dir = axis.clone().normalize()
    const u = new THREE.Vector3(0, 0, 1)
    if (Math.abs(dir.z) > .96) u.set(1, 0, 0)
    const v = new THREE.Vector3().crossVectors(u, dir).normalize()
    u.crossVectors(dir, v)
    this.rings(1, n, (t, a) => {
      const p = new THREE.Vector3(...from).addScaledVector(axis, t)
      const r = mix(radius, tip, t)
      p.addScaledVector(u, r*cos(a)).addScaledVector(v, r*sin(a))
      this.point([p.x,p.y,p.z], color)
    })
  }

  // 有厚度的叶片，从叶柄沿中脉先拱起、后下垂。每一圈顺着叶边绕一周。
  leaf([x,y,z]: P, angle: number, length: number, height: number, width: number, color: number, arch = .04) {
    const dx = cos(angle), dz = sin(angle)
    this.rings(6, 8, (t, a, j) => {
      const curve = sin(t*PI), w = width * curve**.78 * (.8 + t*.35)
      const u = -w*cos(a), d = t*length
      const h = t*height + curve*arch - Math.abs(u)*.24 + w*.09*sin(a)
      this.point([x + dx*d + dz*u, y + h, z + dz*d - dx*u], color,
        .53 + t*.53 + (j === 2 ? .22 : 0) + .08*sin(a))
    })
  }

  build(name: string, action?: string, focus?: P) {
    const group = new THREE.Group()
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3))
    geo.setIndex(this.index)
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({vertexColors: true, roughness: .81}))
    mesh.castShadow = mesh.receiveShadow = true
    group.name = name
    if (action) {
      group.userData = {action, focus}
      mesh.userData.action = action
    }
    group.add(mesh)
    return group
  }
}

function blossom(b: Batch, [x,y,z]: P, r: number, color = cream) {
  for (let i = 0; i < 5; i++) {
    const a = tau*i/5
    b.oval([x+r*cos(a), y, z+r*sin(a)], [r*.88,r*.46,r*.88], color, 7)
  }
  b.oval([x,y+r*.35,z], [r*.8,r*.62,r*.8], 0xffb22e, 7)
}

function yuzu(b: Batch, x: number, age: number, bells: boolean) {
  const fork: P = [x,.33,-.088]
  b.rod([x-.035,.12,-.08], fork, .041, wood, .027)
  for (let j=0; j<13; j++) {
    const a = j*2.42
    const from: P = [x+.113*cos(a),.265+.093*sin(1.58*j),-.099+.123*sin(a)]
    b.rod(fork, from, .013, wood, .008)
    b.leaf(from,a,.239,.064,.088,green[(j+2)%4],.055)
  }
  const branches: P[] = [[x-.214,.435,.056], [x+.013,.509,-.202], [x+.206,.387,.087]]
  for (const [i, [u,v,w]] of branches.entries()) {
    const branch: P = [u,v+.121,w-.06]
    b.rod(fork, branch, .02, darkWood, .009)
    for (let j = 0; j < 7; j++) {
      const a = tau*j/7 + i*.7
      b.leaf([u,v-.04,w-.08], a, .185+.042*cos(j*3), .021+.091*sin(j*2), .087, green[(i+j)%4], .066)
    }
    for (let j = 0; j < 4; j++) {
      b.leaf(branch, j*1.7+3.4, .183, .038+.062*sin(j*3+i), .077, green[(i+j+1)%4])
    }
    if (age === 2) {
      blossom(b, [u,v+.128,w+.023], .034)
      blossom(b, [u-.074,v+.108,w-.076], .022)
      continue
    }
    // 3 枚果实都挂在枝上，果梗和叶萼可单独辨认。
    const r = [.135,.125,.117][i]
    b.oval([u,v,w], [r,r*.96,r], [0xffbb28,0xffcc36,0xffb21d][i], 24, .035)
    for (let j=0; j<4; j++) b.leaf([u,v+r*.91,w], i+j*PI/2, .053, -.014, .017, 0x588a35, .011)
    const tip: P = [u-.017,v+r+.034,w-.035]
    b.rod([u,v+r*.89,w], tip, .009, 0x89603b)
    if (bells) {
      for (const d of [-1,1]) b.leaf(tip, d<0 ? 2.6 : .28, .095, -.014, .039, 0x8dd077, .039)
    }
  }
}

function bellLeaves(b: Batch, x: number, mature: boolean) {
  for (let k=0; k<3; k++) {
    const sx = x + [-.155,.015,.178][k], sz = [-.092,.093,-.117][k]
    for (let j=0; j<8; j++) {
      const t = (j%3)*.5
      const turn = tau*j/8+k*.8
      b.leaf([sx,.137,sz], turn, (mature ? .268 : .158) * (1-.46*t),
        .068 + (mature ? .205 : .115)*t, mature ? .101 : .057, blueGreen[(k+j)%4], .115)
    }
    const top = [.556,.483,.598][k], side = (k-1)*.059
    const tip: P = [sx+side,top,sz]
    const mid: P = [sx,top*.85,sz-.018]
    b.rod([sx,.13,sz], mid, .012, 0x56954b, .01)
    b.rod(mid, tip, .01, 0x78a74d)
    for (let j=0; j<3; j++) {
      const a = 2.6*j + .9, u = tip[0]+cos(a)*.094, v=top-.043-j*.04, w=sz+sin(a)*.099
      const elbow: P = [mix(sx,u,.65),v+.067,mix(sz,w,.65)]
      b.rod([mix(sx,tip[0],1-.14*j),v+.034,sz], elbow, .007, 0x7db356)
      b.rod(elbow,[u,v+.038,w],.007,0x7db356)
      b.oval([u,v+.038,w],[.017,.017,.017],0xb1cf52,7)
      b.rings(6,14,(t,angle)=>{
        const flare = cos(angle*5)*(1-t)**3
        const r = [.053,.041,.043,.045,.039,.028,.003][Math.round(t*6)]*(1+.11*flare)
        b.point([u+cos(angle)*r,v-.054+.098*t-.009*flare,w+sin(angle)*r],cream,.88+.22*t)
      })
      b.oval([u,v-.055,w],[.015,.023,.015],0xffb44c,7)
    }
  }
}

function ginger(b: Batch, x: number, mature: boolean) {
  for (let k=0; k<3; k++) {
    const dx = k-1, start: P = [x+dx*.152,.137,-.068]
    const h = mature ? .665-.114*Math.abs(dx) : .407
    const stem: P = [x+dx*.206,h,-.14+.041*dx]
    b.rod(start,stem,.024,0x6e9846,.015)
    for (let j=0; j<7; j++) {
      const t = .09*j
      b.leaf([mix(start[0],stem[0],t),mix(start[1],h,t),mix(start[2],stem[2],t)],
        j*2.7+.8*k,.214,.083,.045,green[(k+j)%4],.09)
    }
    if (!mature) {
      blossom(b, stem, .027, 0xffbb96)
      continue
    }
    for (let j=0; j<7; j++) {
      const r = .047-.003*j
      b.oval([stem[0]+.022*cos(2.5*j),h-.1+j*.025,stem[2]+.022*sin(2.5*j)],
        [r,r*1.52,r], j>4 ? 0xff8061 : 0xe44935, 9)
    }
    const u=x+dx*.19, w=.122+cos(k*3)*.052
    b.oval([u,.168,w],[.121,.075,.073],0xe59856)
    b.oval([u-.043,.203,w+.049],[.056,.058,.074],0xfbb56a)
    b.oval([u+.067,.198,w-.048],[.041,.061,.062],0xf6b364)
    b.oval([u-.04,.239,w+.082],[.037,.027,.046],0xffcb82,8)
  }
}

function soil(b: Batch, x: number) {
  b.field([x,.144,0],.92,.942,0x82422b,29,29)
  for (let i=0; i<58; i++) {
    const u = .397*cos(i*2.4)*Math.sqrt((i+1)/58), v=.421*sin(i*2.4)*Math.sqrt((i+1)/58)
    const r = .02+.012*cos(i*33)
    b.oval([x+u,.144,v],[r,r*.59,r*.74],i%3 ? 0xab6341 : 0x733b2c,6)
  }
}

function plant(b: Batch, x: number, crop: number, age: number) {
  if (age < 2) {
    for (let j=0; j<3; j++) {
      const p: P = [x+(j-1)*.231,.154,j===1 ? -.187 : .064]
      b.oval(p, [.119,.041,.091], 0x77412f)
      if (age) for (let i=0; i<4; i++) b.leaf(p, i*1.62+j*.41, .107, .105, .041, i%2 ? 0xa6cb50 : 0x78b849)
      else b.oval([p[0],.191,p[2]],[.024,.014,.017],0xeab060,8)
    }
  } else if (crop===1) bellLeaves(b,x,age===3)
  else if (crop===2) ginger(b,x,age===3)
  else yuzu(b,x,age,crop===3)
}

// 木牌只预告下茬。绑绳与牌面随留景切换，绝不把挂绳当成换种。
function marker(x: number, crop: number, keep: boolean) {
  const b = new Batch(), tilt = -.86
  const at = (u: number, v: number, w: number): P =>
    [x+u, .274 + v*cos(tilt)-w*sin(tilt), .46 + v*sin(tilt)+w*cos(tilt)]
  b.board(at(0,0,0), [.303,.183,.041], keep ? 0xa03925 : 0xa96636, .015, tilt)
  b.board(at(0,0,.021), [.27,.146,.01], keep ? 0xffedc6 : 0xffd28b, .007, tilt)
  if (crop===1) {
    for (const d of [-1,1]) {
      b.rod(at(0,-.045,.027), at(.066*d,.04,.027), .019, 0x39816a, .004)
      b.oval(at(.039*d,.008,.032), [.023,.022,.022], 0x45935e)
    }
    b.oval(at(0,.038,.03), [.016,.015,.016], cream)
  } else if (crop===2) {
    b.rod(at(-.046,-.02,.03),at(.044,-.03,.03),.02,0xb06130,.012)
    for (const d of [-1,1]) b.rod(at(0,-.03,.028),at(.032*d,.042,.029),.009,red,.017)
  } else {
    b.oval(at(0,-.009,.03), [.047,.035,.037], 0xf69211)
    b.oval(at(.021,.033,.036), [.03,.01,.014],0x539243)
    if(crop===3) b.oval(at(-.025,.033,.036), [.025,.01,.014],0x439a57)
  }
  for (const d of [-1,1]) b.oval(at(.111*d,0,.028), [.009,.009,.009], darkWood, 7)
  if (keep) {
    const tie=at(.096,.035,.033)
    for (const d of [-1,1]) {
      b.rod(tie,at(.096+d*.045,.068,.049), .01,red,.015)
      b.rod(tie,at(.096+d*.027,-.081,.044),.013,red,.009)
    }
    b.oval(tie,[.019,.018,.019],0xec523a)
  }
  return b
}

function basket() {
  const b = new Batch(), x = .978, z = .16
  // 竹篾外层交替起伏，内壁与篮底封口，提梁向后弯让开篮口。
  const ring = (r: number, y: number, a: number): P => [x+r*cos(a), y, z+r*.86*sin(a)]
  b.oval([x,.019,z],[.196,.027,.165],0x846849,18,.055)
  b.rings(4,48,(t,a) => {
    const i = t*4
    b.point(ring([.139,.206,.199,.134,0][i],[.029,.241,.236,.049,.049][i],a),0x9d6032,.68+t*.22)
  })
  for (let i=0; i<8; i++) {
    const y = .04+i*.026
    b.rings(3,48,(t,a) => {
      const r = .136+i*.0085-.012*t-.004*sin(t*PI)
      b.point(ring(r,y+.027-.027*t,a),i%2 ? 0xc48950 : 0xac6b39,.7+.29*sin(t*PI))
    })
    b.rings(3,64,(t,a) => {
      const r = .149 + i*.009 + .01*t + .004*cos(a*16+i*PI) + .004*sin(t*PI)
      b.point(ring(r,y+t*.026,a),i%2 ? 0xeaa961 : 0xd99149,.78+.24*sin(t*PI))
    })
  }
  for (let i=0; i<16; i++) {
    const a=i*tau/16
    b.rod(ring(.148,.034,a),ring(.218,.243,a),.009,0xb57136)
    b.rod(ring(.13,.05,a),ring(.191,.235,a),.005,0x9d5f2f)
    b.rod(ring(.222,.232,a-.025),ring(.222,.259,a+.029),.011,0xdb8d43)
  }
  b.rings(6,48, (t,a)=>b.point(ring(.217+.015*cos(t*tau),.248+.016*sin(t*tau),a),0xe69a4a))
  for(let j=-4;j<=4;j++) {
    const u = j*.026, v = .79*Math.sqrt(.124**2-u*u)
    b.rod([x+u,.05,z-v],[x+u,.05,z+v],.012,j%2 ? 0xdb9652 : 0xc07e44)
  }
  const handle = (t: number): P => [x+.217*cos(t*PI),.207+.302*sin(t*PI),z-.087*sin(t*PI)]
  for (let i=0; i<20; i++) {
    const grip = i>=7 && i<13
    const r = grip ? .025 : .017
    b.rod(handle(i/20),handle((i+1)/20),r,grip ? 0xa94728 : 0xc17f3d)
    b.oval(handle(i/20),[r,r,r],grip ? red : 0xba7733,7)
  }
  for (const d of [-1,1]) {
    const p:P=[x+.216*d,.219,z]
    b.oval(p,[.023,.031,.03],red)
    b.rod(p,[p[0],.104,z+.054],.013,red,.008)
  }
  return b.build('__BASKET','harvest',[x,.12,z])
}

// 采收动画使用收获前的作物种类。是否采收只读前后状态差，不在这里结算。
function produce(crop: number) {
  const b = new Batch()
  for (let i=0; i<3; i++) {
    const a = tau*i/3
    const p: P = [.05*cos(a), .036*i, .048*sin(a)]
    if (crop === 1) {
      b.leaf([0,.012*i,0],a,.106,.109,.045,blueGreen[i],.052)
    } else if (crop === 2) {
      b.oval(p,[.069,.038,.039],0xed9754)
      b.oval([p[0]+.015,p[1]+.019,p[2]+.028],[.032,.024,.032],0xffb567)
    } else {
      b.oval(p,[.048,.044,.048],0xffc328,12,.025)
      b.leaf([p[0],p[1]+.04,p[2]],a,.045,.017,.018,green[i],.011)
    }
  }
  const bunch = b.build('刚收到的材料')
  bunch.userData.passThrough = true
  return bunch
}

export function garden(s: State): THREE.Group {
  const root = new THREE.Group(), rails = new Batch()
  root.name = '药圃'
  for (const z of [-.49,.49]) {
    rails.board([-.265,.089,z],[1.934,.188,.065],wood,.014)
    rails.board([-.265,.055,z+Math.sign(z)*.033],[1.902,.016,.005],0x96522d,.002)
    for (const x of [-1.183,-.265,.652]) {
      rails.board([x,.106,z],[.089,.232,.09],0x965830,.014)
      rails.oval([x,.222,z],[.017,.007,.017],0x653d2a,8)
    }
  }
  for (const x of [-1.219,-.265,.689]) rails.board([x,.088,0],[.059,.189,.936],0xc68043,.011)
  const scale=2/s.beds.length
  const centers=s.beds.map((_,i)=>-.265+(i-(s.beds.length-1)/2)*.97*scale)
  const tags: THREE.Group[] = [], plants: THREE.Group[] = []
  // 沿原苗圃的长边并排分畦，操作侧与占地不变。植株和木牌始终等比缩放。
  if(scale===1){
    for (const x of centers) rails.board([x,.178,.428], [.052,.265,.05], wood)
    root.add(rails.build('杉木畦边'))
  }else{
    const edge=new Batch()
    for(const z of [-.49,.49]) edge.board([-.265,.092*scale,z*scale],[1.934,.188*scale,.065*scale],wood,.009)
    for(let i=0;i<=centers.length;i++) edge.board([-1.235+i*.97*scale,.09*scale,0],[.064*scale,.19*scale,.936*scale],0xc68043,.008)
    for(const x of centers) edge.board([x,.18*scale,.428*scale],[.044,.265*scale,.044],wood)
    root.add(edge.build('扩畦杉木边'))
  }
  s.beds.forEach(({age,crop,keep,next},i)=>{
    const x = i%2===0?-.75:.22, patch = new Batch(), stem = new Batch()
    const strip=new THREE.Group()
    strip.scale.setScalar(scale)
    strip.position.x=centers[i]-scale*x
    root.add(strip)
    soil(patch,x)
    plant(stem,x,crop,age)
    const tile = patch.build('__CROP','seed'+i,[centers[i],(.195+.08*age)*scale,-.08*scale])
    const leaves = stem.build('当茬作物','seed'+i)
    leaves.position.set(x,.144,0)
    leaves.children[0].position.copy(leaves.position).negate()
    plants.push(leaves)
    tile.add(leaves)
    strip.add(tile)
    const tag = marker(x,next ?? crop,keep).build('__SIGN','keep'+i,[centers[i],.295*scale,.48*scale])
    tag.position.set(x,.274,.46)
    tag.children[0].position.copy(tag.position).negate()
    tags.push(tag)
    strip.add(tag)
  })
  const bin = basket()
  root.add(bin)
  const picks: THREE.Group[] = []
  root.userData.animate = (t: number,cmd: string,old: State) => {
    if (/^(keep|seed|rotate)[0-3]$/.test(cmd)) {
      const tag = tags[Number(cmd.slice(-1))]
      tag.rotation.x = -.44*sin(t*tau)*(1-t)
      tag.position.y = .274+.034*sin(t*PI)
    }
    if (cmd === 'nextTrain') {
      plants.forEach((plant,i)=>{
        if (s.beds[i].age === old.beds[i].age) return
        const progress = 1-(1-t)**3
        plant.scale.setScalar(.67+.33*progress+.065*sin(t*PI))
        plant.rotation.z = sin(t*tau)*.10*(1-t)
      })
    }
    if (cmd !== 'harvest') return
    let n = 0
    s.beds.forEach(({age},i)=>{
      const before = old.beds[i]
      if (age >= before.age) return
      if (!picks[i]) {
        picks[i] = produce(before.crop)
        root.add(picks[i])
      }
      const progress = THREE.MathUtils.clamp((t-.08*n)/.76,0,1)
      const f = progress*progress*(3-2*progress)
      picks[i].position.set(mix(centers[i],.954+n*.045,f),
        mix(.365*scale,.127+n*.057,f)+.286*sin(f*PI),mix(0,.188,f))
      picks[i].rotation.y = f*PI
      n++
    })
    if (n>0) bin.position.y = .019*sin(Math.max(0,(t-.72)/.28)*PI)
  }
  return root
}

// 药圃和三组桌面共用的远景底板。池水、栏杆与植被都在操作区以外。
export function courtyard(): THREE.Group {
  const b = new Batch()
  b.board([0,-.064,0],[17,.092,17],0x879e52,.01)
  b.field([0,-.009,0],6.3,4.3,0x90b24e,112,72,true)
  b.board([0,-.041,-2.74],[9,.115,2.41],0x7ed9cb,.04)
  for(let i=-8;i<=8;i++) {
    const x = i*.53
    for(const bank of [-1.59,-3.91]) {
      const z = bank+.072*sin(3*x)
      b.board([x,.031,z],[.525,.144,.284],0x657c7e,.033)
      b.board([x,.114,z],[.528,.103,.292],i%2 ? 0x9baba3 : 0x889e9d,.039)
    }
    const z=-2.04+.24*cos(i*3)
    b.oval([x,.015,z],[.144,.003,.019],0xcdf7e6,8)
    b.oval([x+.094,.015,z-.062],[.071,.003,.011],0xb8f2df,8)
  }
  // 竹篱与背后的几层常绿树冠。
  for(let i=-5;i<=5;i++) {
    const x = i*.77
    b.rod([x,0,-4.38],[x,.84,-4.38],.056,0xc2914c)
    for(const y of [.33,.67]) {
      b.rod([x-.382,y,-4.32],[x+.389,y,-4.32],.037,0xe4b968)
      b.rod([x-.057,y-.062,-4.29],[x+.057,y+.062,-4.29],.018,darkWood)
    }
    const h = 1.58+.43*cos(i*1.8)
    b.rod([x,-.01,-5.19],[x+.16,h,-5.12],.172,darkWood,.117)
    for(let j=0; j<4; j++) {
      const a = j*2.4+.7
      b.oval([x+.379*cos(a),h+.256*j,-5.14+.34*sin(a)],
        [.67,.524,.73], [0x285c46,0x407647,0x5c9650,0x7cb152][j], 11, .119)
    }
  }
  for(const d of [-1,1]) {
    for(let i=0; i<5; i++){
      const x=d*(1.69+.28*cos(3.2*i)), z=-1.37-.461*i
      for (let j=0; j<4; j++){
        const a=2.42*j, r=.203+.039*sin(i+j)
        b.oval([x+.21*cos(a),.119+.052*j,z+.23*sin(a)],[r,r*.89,r],green[(i+j)%4],10,.1)
      }
    }
    for(let i=0; i<7; i++) {
      const x = d*(1.75+.19*sin(i*4.2)), z = i*.426-1.05
      b.oval([x,-.068,z],[.205,.105,.167],0x7e9650,10,.08)
      for (let j=0; j<5; j++) b.leaf([x,0,z],tau*j/5,.138,.097+.083*sin(j),.066,green[j%4],.063)
      if(i%2===0) blossom(b,[x,.189,z],.029)
    }
  }
  // 出镜的草面只用少量色差和成簇芽叶，不把视线拉到画面边缘。
  for (let i=0; i<75; i++) {
    const x=1.75*cos(i*5.01+.13*sin(i*3)), z=1.24*sin(i*3.57+.48*cos(i*4.7))
    if(Math.abs(x)<1.29 && z>-.6 && z<.64) continue
    for(let j=0;j<3;j++) b.leaf([x,-.014,z],j*2.1+.64*i,.061,.034,.014,
      i%2 ? 0x779e41 : 0xb0c95f,.019)
  }
  return b.build('杉篱与泉池')
}
