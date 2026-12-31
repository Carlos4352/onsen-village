// 人工维护用途、出处和接入证据。文件规格及索引由 sync.ts 读取并生成。
export type Entry = {
  id: string
  name: string
  group: string
  mode: string
  status: '已接入' | '占位' | '未接入' | '制作工具' | '待制作' | '暂缓'
  use: string
  origin: string
  file?: string
  localSet?: 'library'
  refs?: [path: string, marker: string][]
  model?: string
  icon?: string
  /** 本 GLB 覆盖的角件编号，可用同一模型覆盖多个方向或材质变体。 */
  corners?: string[]
}

const renderer = 'src/adapters/renderer/'
export const library = renderer + 'coastAssets.ts'
export const icons = 'src/ui/coastIcons.ts'
export const hud = 'src/ui/coastHud.ts'
const terrain = renderer + 'coastTerrain.ts'
const masonry = renderer + 'coastMasonry.ts'
const sea = renderer + 'coastSea.ts'
const motion = renderer + 'coastMotion.ts'
const moss = renderer + 'coastMoss.ts'
const attendant = renderer + 'coastAttendant.ts'
const scene = renderer + 'coastRenderer.ts'
const lab = 'src/app/gridLab.ts'
const springLab = 'src/app/springLab/'
const spring = '围岩探泉试玩'
const field = '潮见岛经营和探泉实地试玩'
const spring3d = renderer + 'spring3d/'
const coast = '海岛'
const project = '项目源码'
const models = '模型与内嵌贴图'
const generated = '程序造型'
const fx = '材质与特效'
const ui = '界面与样式'
const source = '制作源与导出'

function model(id: string, name: string, path: string, use: string): Entry {
  const refs: Entry['refs'] = [[path, "'" + id + "'"]]
  if (id === 'ground') refs.push([lab, "coastModelUrl('ground')"],
    [renderer + 'coastModelUrl.ts', 'function coastModelUrl'])
  if (id === 'lamp') refs.push([sea, "base.model('lamp'"])
  if (['bank_straight', 'bank_concave', 'bank_convex'].includes(id))
    refs.push(['src/domain/quadFit.ts', id === 'bank_straight' ? "part:'straight',a:" : "part:e.corner==="])
  return {
    group: models, id, model: id, name, mode: id === 'ground' ? '海岛、工坊' : coast,
    status: '已接入', file: 'public/assets/coast/' + id + '-lod1.glb', refs, use,
    origin: !['moss','pail'].includes(id) ? '项目声明原创 · 制作源在库' : '项目声明原创 · 制作源另存'
  }
}

function code(group: string, id: string, name: string, file: string, marker: string, use: string,
              mode = coast, status: Entry['status'] = '已接入'): Entry {
  return { group, id, name, mode, status, refs: [[file, marker]], use, origin: project }
}

function edition(id: string, name: string, file: string, use: string): Entry {
  return { group: 'Blender 模型库', id: 'edition.' + id, name, mode: '离线', status: '制作工具',
    localSet: 'library', file: 'art-source/outputs/onsen-20261226/' + file, use, origin: '项目模型及程序网格快照' }
}

function icon(key: string, name: string, use: string, tool = false): Entry {
  const refs: Entry['refs'] = [[hud, tool ? 'icon(tool)' :
    ['play', 'pause'].includes(key) ? "icon(paused?'play':'pause')" : "icon('" + key + "')"]]
  if (tool) refs.push(['src/domain/coast.ts', 'const tools'])
  return { group: 'SVG 图标', id: 'icon.' + key, name, mode: coast, status: '已接入',
    file: icons, icon: key, refs, use, origin: project }
}

function plan(id: string, name: string, use: string, status: Entry['status'] = '待制作'): Entry {
  return { group: '未实装清单', id, name, mode: coast, status, use, origin: '制作计划',
    refs: [['docs/3d-asset-list.md', id]] }
}

// 概念图只在图册里看。图册和池畔手作试玩共用下面这套烘焙低模和动态部件。
const workshop = 'docs/gameplay/workshop-3d/'
const tables = renderer + 'workshop/'
const handoff = '手作工位交接'
const trial = '池畔手作试玩'
function concept(key: string, name: string, use: string): Entry {
  return {
    group: handoff, id: 'workshop.concept.' + key, name, mode: '概念图', status: '未接入', use,
    file: workshop + 'concepts/' + key + '.png', origin: 'BOR 原创 · 内置 ImageGen',
    refs: [[workshop + 'concepts/prompts.md', '](' + key + '.png)']],
  }
}

// 历史位置只用于找回原件。暂停期间，日常同步不要求检出方格版源码。
function pausedSquare(id: string, name: string, use: string, path: string): Entry {
  return { group: '叠翠岛归档', id, name, mode: '叠翠岛', status: '暂缓', use, origin: '项目源码 · f0392cb:' + path }
}

export const entries: Entry[] = [
  model('ground', '草地母件', terrain, 'A01。工坊与海岛同取 GrassRest 的四角权重，保留两条中线。折叶草纹、法线与粗糙度共用世界坐标，同高草地连成整片。'),
  { ...model('duo_corner', '对偶地块共用草岩角件', terrain, '按高差复用同一母件。草皮外鼓、圆转内外角，直壁只留一个四边形。'), origin: 'BOR 原创 · BORTA 草岩剖面与对偶地形绑定' },
  model('bank_straight', '直岸', terrain, '沿岸为 +X，向水为 +Z。分层砌面、湿线及磨圆压顶共用断面。'),
  model('bank_concave', '凹角岸', terrain, '水域标称 90°，按实际夹角圆弧过渡。实拼用直岸材质，沿弧长铺色。'),
  model('bank_convex', '凸角岸', terrain, '水域标称 270°，内侧避让草皮。实拼与直岸共用材质及接缝截面。'),
  model('bank_ladder', '木梯', terrain, '一米刚性槽口，自带封端和背板。连续拱扶手、缠绳与四级杉木踏板。'),
  model('bank_steps', '石阶', terrain, '重复点梯位切换，一体挤出倒角踏步，检查下水侧净空，禁止缩放。'),
  model('lamp', '梨灯／石灯', renderer+'garden/index.ts', 'B03 自带法线与暖纸自发光。按 7 放置，等比 0.71。码头另有两盏，等比 0.68。'),
  ...[['c01','海风草'],['c02','米白野花'],['c03','金黄野花'],['c14','三叶草']].map(([id,name])=>
    model(id,name,library,'同高草地和石板路边的小型植被，复用实例色和 UV0 烘焙贴图。')),
  ...[['c04','粉花树'],['c05','阔叶树'],['c06','远景松树'],['c07','离岛基座']].map(([id,name])=>
    model(id,name,sea,'远岛与远山实例，标准档和低档共用带切线法线的低模。')),
  ...[['g01','海松'],['g02','绣球花'],['g03','翠竹'],['g04','苔石组'],['g05','手水钵'],
      ['g06','木长凳'],['g07','朱伞'],['g08','竹篱'],['g09','汤旗'],['g10','纸灯']].map(([id,name])=>
    model(id,name,renderer+'garden/index.ts','整件软边低模，含内嵌底色和切线法线。按 7 摆放，Q 旋转。庭园补充库见 07 分册。')),
  model('desk', '露天接待檐', sea, 'B04 接待檐，等比 0.66。探泉经营局位于到站栈桥侧翼，原存档和独立样地在远岛。木柱、檐口和台上物合计按整件计数。'),
  model('moss','芽冠苔灵',moss,'B01 按原模型的部件分别合批，按真实行程候车、行走、入浴与回站。'),
  code(fx,'halo','苔灵光环',moss,'const halo=new T.Mesh(kit.ring','B12 在苔灵头顶独立合批，取色由地图与来客编号确定。'),
  code(generated,'gardenPainter','庭院局部坐标与旋转',renderer+'garden/painter.ts','class GardenPainter','把源件的局部坐标转换为烘焙前的实例批次。','离线','制作工具'),
  code(ui,'coastSurvey','经营探泉手记','src/ui/coastSurvey.ts','function surveyNote(', '随揭土、选盖、手动研究和尺尖合拢更新现场线索，未找到热石前不指路。'),
  code(ui,'activity','营业动态','src/ui/coastActivity.ts','class CoastActivity','到站、离岛、候客原因和逐笔付款。'),
  code(ui,'terrain_review','共用角件验收','src/ui/terrainReview.ts','function terrainReview(', '在 ?preview=terrain 切换三、四、五角和海岸、连挖样地。'),
  code(ui,'terrain_style','地形验收面板样式','src/ui/terrainReview.css','.co-review','仅用于验收入口。检查窄屏下的切换和还原按钮。'),
  code(ui,'lens','现场镜头调节','src/ui/coastCameraPanel.ts','class CoastCameraPanel','按 C 实时调节视野、眼高、视距与灵敏度。用 ?preview=camera 看池畔试镜。'),
  code(ui,'wishes','心愿气泡与逐客账单','src/ui/coastVisitors.ts','class CoastVisitors','跟随位置显示心愿、满意度和实际付款。'),
  code(ui,'labels','头顶气泡和池号避让','src/ui/coastLabels.ts','function layoutLabels','先排付款和心愿，再排池号。避开准星与界面面板。'),
  code(ui,'gardenMenu','庭院装饰目录','src/ui/coastGarden.ts','function gardenPicker','7 选择装饰，Q 旋转。'),
  ...([['bamboo','翠竹'],['pine','海松'],['hydrangea','绣球花'],['rockery','苔石组'],['basin','手水钵'],
    ['bench','木长凳'],['parasol','朱伞'],['fence','竹篱'],['banner','汤旗'],['lantern','纸灯']]).map(([id,name],i)=>
    code(generated,'garden.'+id,name+'原件',renderer+'garden/'+(i<5?'nature':'furniture')+'.ts','function '+id,'采集新版装饰高模，重拓后再生成 UV0 图集。','离线','制作工具')),
  model('pail', '木桶', attendant, 'B02。按 3 持桶，换工具保留桶水。'),
  code(fx, 'bucket_fill', '桶内水面', attendant, 'this.fill=new T.Mesh', 'B07。显示实际水量，空桶隐藏，满桶液面高 0.28 米。'),

  code(generated, 'duo_pose', '共用草岩角件变形', renderer+'duoCorner.ts', 'class DuoCorner', '按同一角件的九个绑定点拟合转角，共享竖直接缝与连续法线。'),
  code(generated, 'duo_surface', '对偶地块草皮与岩壁', renderer+'duoSurface.ts', 'class DuoSurface', '按最终高差裁去遮挡面，同高交点共用边界和颜色。探泉只给原坑底分配第二种材质。'),
  code(generated, 'coast_relief', '潮见岛台地', 'src/domain/coastElevation.ts', 'function islandRelief', '以站台为零，按地图种子划分 0、0.8、1.6 米三层平地，为每片台地保留通行的草坡。'),
  code(generated, 'duo_ramp', '草坡和两侧岩肩', renderer+'duoRamp.ts', 'class RampDeck', '对偶格两端接平地，草面沿三角扇升高。坡肩用 duo_corner 随落差收尖，铺石和挖掘沿用同一断面。'),
  code(generated, 'coast_grove', '台地野生花木', renderer+'coastGrove.ts', 'function plantGrove', '复用 G01 海松、G02 绣球花和 G03 翠竹。避开上下坡口、施工格、经营建筑及邻格。移走建筑后按原种子恢复。'),
  code(generated, 'duo_shore', '海岸收口与潮线', renderer+'duoShore.ts', 'function shoreRails(', '海面裁切和草岩边缘共享同一条曲线，挖到潮线下时补齐断面。'),
  code(generated, 'surface', '地表分区与路肩', renderer+'coastDual.ts', 'class DualGroundTemplate', '按对偶扇区重组母件，按 shoulders 调过渡色。'),
  code(generated, 'soil_cut', '挖坑轮廓与土层', renderer+'coastExcavation.ts', 'function digProfile(', '检查直边、斜切、较急转角的过渡和连坑土壁。'),
  code(generated, 'soil_bridge', '对角坑之间的草皮', renderer+'coastDual.ts', 'class TurfBridges', '只共一个交点的坑分别收口，顶面沿用邻接草地材质。'),
  code(generated, 'bank_fit', '岸件扫掠与贴图', masonry, 'bank(g:T.BufferGeometry', '按实际岸线变形，逐层测弧长。梯槽由独立刚性件接管。'),
  code(generated, 'path', '石板路与路口', masonry, 'function pavedPath', '按 4 从站台拖动。圆角中心板和分缝接板避让池岸，跨层处由低侧铺石阶。'),
  code(generated, 'grass_tuft', '草簇与小花', terrain, 'batch.herb(', 'C01–C03、C14。在远离池沿、未开挖、无铺装的草地按地图种子散布。'),
  code(generated, 'plant_geometry', '庭园花木与石钵造型', renderer+'garden/botany.ts', 'function botanicalMesh', 'C01–C07、C14 和 G01–G05 的烘焙源件。用叶缘剪影、折叶和顶点色造型。','离线','制作工具'),
  code(generated, 'verge', '石路土边与庭园接触暗部', renderer+'coastVerge.ts', 'class LawnDetail', 'D01–D06 周围按路板外轮廓染土，沿过渡带散布短簇三叶草。拆除后还原颜色。'),
  code(generated, 'islets', '远岛、灌木与松树', sea, 'const shrub', 'C04–C07。缩远俯视，低档降低远景松树数量。'),
  code(generated, 'station', '站台、引桥与双轨', sea, 'for(const z of [railZ', '栈桥两侧分别连接前台与候车侧台。候客和返程客分两排站，中央留出下客通道。'),
  code(generated, 'train_box', '海上列车', sea, 'this.train=new', '按时刻表移动的占位列车，扩站后在末尾追加一节车厢。', coast, '占位'),
  code(generated, 'avatar', '斗笠苦工', attendant, 'body.build(', 'B05。俯视显示。眼高 1.48 米，含帽约 1.8 米，第一人称切为工具挂点。'),
  code(generated, 'spade', '长柄铲', attendant, 'function makeTool', 'B06。按 1 挖掘。握点为原点，铲头朝局部 +Y，三个视角共用网格。'),

  code(fx, 'batch', '实例材质与颜色缓存', library, 'readonly shade', 'Batch 按几何合批，植被、庭石保留顶点色与法线，其余基础件使用平面着色。'),
  code(fx, 'grass', '草地底色与地表材质', terrain, 'this.grass=paint.clone()', '继承 ground 的底色、切线法线、遮蔽和粗糙度，地块叠加顶点色。'),
  code(fx, 'bath_fittings', '翻牌、铜排栓和折叠梯', renderer+'coastMaintenance.ts', 'function fixtures', '高差试玩沿 A05 与 A06 的梯口放置。按本池营业、开栓和排空状态翻牌、转动排水涡纹及展开检修梯。'),
  code(fx, 'bath_stains', '池底和弯墙矿垢', renderer+'coastMaintenance.ts', 'function mineralAtlas', '手动排空后按实际污片层数显示。沿拟合内壁铺设，刷出浅纹后露出石面，最后一片靠近时闪边。'),
  code(fx, 'brush_tufts', '清池刷毛', renderer+'coastAttendant.ts', 'brush_tufts', '复用原 8 号工具握点。压刷时刷毛弯曲，离开起手片或松开复位。'),
  code(fx, 'bath_wake', '店主涉水波纹', renderer+'coastMaintenance.ts', 'bath_wake', '高差试玩从平岸入池时，依据落脚高度和真水位显示两道渐隐弧纹。离水和排空后隐藏。'),
  code(ui, 'bath_guide', '清池换水操作提示', 'src/ui/coastCare.ts', 'function careHelp', '高差试玩中按检修阶段显示梯口、剩余笔数、水量和开门条件。'),
  code(fx, 'pool_water', '池水与污损', terrain, 'water.material.color', '砌池注水后按体积升降，按水质和污物变色。透明度在 rebuild 中。'),
  code(fx, 'sea_water', '海面渐变和碎光', sea, 'function ocean', '按实际外环裁空海面，按到岸距离调渐变。海面与浴池各自独立。'),
  code(fx, 'jet', '涌泉水滴与回溅', spring3d+'jet.ts', 'export class Jet', '地块泉眼按实际流量抛出三维水滴，跟随液面抬升。每泉最多 5 次绘制。'),
  code(fx, 'mist', '温泉蒸汽贴图', spring3d+'water.ts', 'function vapor()', '64×64 软边热汽，围绕出水处和气孔稀疏上浮。'),
  code(fx, 'foam', '落水波圈', spring3d+'jet.ts', 'function ripple(', '水珠落点随液面更新，坑底干涸时不出波圈。'),
  code(fx, 'terrain.runoff', '坑内蓄水与草地漫流', renderer+'waterline.ts', 'export class Waterline', '坑面共享水位，薄层在草地上淡出。按每条共边的净流量绘制方向水纹和入海落水，关闸分开液面。'),
  code(generated, 'terrain.sluice', '沟渠木闸', renderer+'sluice.ts', 'function drawGate(', '从共边两端起立柱，横板沿折边，手柄和板高随开度变化。'),
  code(generated, 'terrain.supply', '供水管与水流', renderer+'coastSupply.ts', 'class SupplyRenderer', '沿实际地格和坡面布管，显示拉管预览与本步实收水流。'),
  code(generated, 'terrain.supplyLayout', '管道和池岸对接点', renderer+'coastSupplyLayout.ts', 'function rimFitting(', '按池岸形状和检修梯位寻找稳定的接头位置。'),
  code(generated, 'terrain.street', '商街与田畦', renderer+'coastStreet.ts', 'class StreetRenderer', '分批绘制地面、廊檐、摊车与作物，俯视拆去遮挡。'),
  code(generated, 'terrain.stalls', '茶车、团子摊与作物', renderer+'coastStreetParts.ts', 'function cart(', '柜台朝向交货道路，果实显示真实成熟状态。'),
  code(generated, 'terrain.arcade', '步廊与站台候车檐', renderer+'coastStreetRoof.ts', 'function corridor(', '根据廊格邻接和坡面布置廊顶木柱，扩站显示候车檐。'),
  code(generated, 'terrain.supplyParts', '引水泵阀与净水器', renderer+'coastSupplyParts.ts', 'function purifier(', '杉木和铜箍构件，按桥面和石岸取样，避让梯口。'),
  code(generated, 'terrain.tileBridge', '可通行庭园木桥', renderer+'tileBridge.ts', 'class TileBridgeRenderer', 'J 拖放或逐格铺设，实地作桥头，空处生成带栏杆的桥身。'),
  code(generated, 'terrain.bridgeWood', '木桥杉木材质', renderer+'tileBridgeWood.ts', 'function cedarMaterial()', '原创周期杉木底色、法线和粗糙度，沿板材走向采样。'),
  code(generated, 'terrain.works', '水工设施组装', renderer+'islandWorks.ts', 'class WorksRenderer', '经营局和探泉试玩共用涌泉、积水、桥、闸的组装与选边预览。'),
  code(ui, 'water.report', '水况提示', 'src/ui/waterReadout.ts', 'function waterReadout(', '开泉后显示存量、入海流量和预警。'),
  code(ui, 'water.style', '水况与预警颜色', 'src/ui/waterReadout.css', '.water-readout{', '适配站姿手记和经营局任务栏，临界水位及漫水分级配色。'),
  code(fx, 'impact', '动作光圈与工具摆动', motion, 'this.impact.visible', '操作后观察淡出的金环、挥铲和倾桶。'),
  code(fx, 'travel', '灵客行动', motion, 'function traveler', '按实际路径、候客、入池与付款回程阶段驱动。'),
  code(fx, 'sun', '日光、天空光、阴影与海雾', scene, 'const sun=', '高档启用方向光阴影。现场按 C 调整远景视距。'),
  code(fx, 'overlay', '选格、描边与双网格', scene, 'setGridOverlay(', '格线默认隐藏。俯视按 G 依次显示对偶格、主格并隐藏。悬停检查真实坑口描边。'),
  code(fx, 'field_camera', '第一人称镜头', renderer+'coastCamera.ts', 'function frameField', '台阶间平滑过渡。用 C 校验角色眼高、工具和准星。'),
  code(fx, 'coast_pick', '台面与立面选格', renderer+'coastPicking.ts', 'class CoastPicking', '准星、俯视沿同一射线选择最近台面或台阶立面。挖深时保留坑口目标。'),
  code(fx, 'camera', '俯视镜头构图', renderer+'coastCamera.ts', 'function frameMap', '调整正交取景和缩放，检查全岛边界。'),

  code(ui, 'base', '公共字体与加载页', 'src/app/style.css', 'font-family', '使用系统中文字体回退，不分发字体文件。', '共用'),
  code(ui, 'ui.coast-launch', '潮见岛入口小景', '开始游戏.html', '<svg class="landscape"', '启动页上方的潮见岛原创 SVG 插图。', '启动页'),
  code(ui, 'ui.bath-launch', '清池换水入口', '开始游戏.html', 'id="bath-title"', '原创线描池刷与水纹图标。直接进入台地红牌池，可走入温泉、刷洗和换水。', '启动页'),
  code(ui, 'ui.supply-launch', '引水与净化入口', '开始游戏.html', 'id="supply-title"', '原创管口水滴图标，进入手动清池复业后的独立存档。', '启动页'),
  code(ui, 'ui.waterworks', '经营科技手册', 'src/ui/coastBook.ts', 'class CoastBook', '查看经营里程碑、工具、混水配比和泵管报价，确认后施工。'),
  code(ui, 'ui.techPaths', '科技路线、廊道与来信', 'src/ui/coastPaths.ts', 'function paths(', '按真实进度显示四条路线、列车与来信，点击查看详细条件。'),
  code(ui, 'ui.bookStyle', '科技手册样式', 'src/ui/coastBook.css', '.wu-overview{', '暖纸与深绿按钮，施工时显示路线、价格和确认栏。'),
  code(ui, 'ui.market', '调香案、药圃与柜台', 'src/ui/coastMarket.ts', 'function marketPage(', '经营岛手作和供应管理，显示库存、条件、费用和实际订单。'),
  code(ui, 'ui.marketStyle', '手作与分货样式', 'src/ui/coastMarket.css', '.mk-page{', '共用经营手册视觉，进度条按列车到站显示作物熟度。'),
  code(ui, 'ui.height-launch', '台地漫游入口', '开始游戏.html', 'href="./?preview=heights"', '山峰与等高线图标，打开地图 1 的台地全景。', '启动页'),
  code(ui, 'ui.spring-launch', '围岩探泉入口', '开始游戏.html', 'id="spring-title"', '打开独立的揭土、定眼与开泉练习。', '启动页'),
  code(ui, 'hud', '海岛操作面板与手记', hud, 'class CoastHud', '工具栏、时刻表、资金、向导和菜单。由 CoastHud.update 刷新。'),
  code(ui, 'coast_style', '海岛界面样式', 'src/ui/coast.css', '.co-game', '改 .co- 系列选择器，检查俯视和第一人称。'),
  code(ui, 'grid', '主格工坊示意图', lab, 'function inspect', '第 1–4 步查看网格、权重、可用梯位和 SVG 映射图。', '工坊'),
  code(ui, 'dual', '对偶试铺与扇区图', 'src/app/dualLab.ts', 'class DualLab', '第 5 步切材料、点交点检查扇区。', '工坊'),
  code(ui, 'grid_style', '工坊界面样式', 'src/app/gridLab.css', '.quad-lab', '调整图例、试铺面板和图形样式。', '工坊'),

  icon('dig', '挖掘', '工具栏 1', true), icon('build', '砌池', '工具栏 2', true),
  icon('bridge', '架桥', '工具栏 J', true), icon('gate', '水闸', '工具栏 K', true),
  icon('bucket', '木桶', '工具栏 3 和桶量提示', true), icon('road', '铺路', '工具栏 4', true),
  icon('erase', '拆填', '工具栏 5', true), icon('entry', '梯位', '工具栏 6', true),
  icon('lamp', '庭院装饰', '工具栏 7', true), icon('brush', '刷洗', '工具栏 8，手持刷由 coastAttendant.ts 的 makeTool 生成', true),
  icon('steam', '温泉', '标题标志'), icon('coin', '铜钱', '资金栏'),
  icon('train', '列车', '时刻表'), icon('eye', '视角', 'V 切换按钮'),
  icon('menu', '菜单', '打开手记'), icon('close', '关闭', '手记右上角'),
  icon('pause', '暂停', '运行中显示'), icon('play', '继续', '暂停后显示'),

  { group: source, id: 'lamp_high', name: '梨灯烘焙原件', mode: '离线', status: '制作工具',
    file:'art-source/lamp-high.glb',use:'原件和吊灯挂点，供 B03 重烘焙。',origin:'项目原创高模' },
  { group: source, id: 'desk_high', name: '接待檐烘焙原件', mode: '离线', status: '制作工具',
    file:'art-source/desk-high.glb',use:'保留远岛 B04 原始十组材质，供重烘焙。',origin:'项目原创高模' },
  { group: source, id: 'GrassRest', name: '草地原型', mode: '离线', status: '制作工具',
    file: 'art-source/ground-template.blend', use: 'Blender 中编辑四个 CAGE 顶点组，保持水平面、UV 和中线。', origin: '项目声明原创' },
  { group: source, id: 'quad_template', name: '母件导出脚本', mode: '离线', status: '制作工具',
    file: 'art-source/quad_template.py', use: '用 --export-only 导出已编辑母件，再运行 bake-tiles.mjs。', origin: project },
  { group: source, id: 'duo_corner_source', name: '草岩角件制作与法线烘焙', mode: '离线', status: '制作工具',
    file: 'art-source/duo-corner.mjs', use: '用 Node 22 校验共用母件，传 --write 可重导 9 点绑定和内嵌法线图。', origin: project },
  { group: source, id: 'bake_tiles', name: '地块制作与烘焙入口', mode: '离线', status: '制作工具',
    file: 'art-source/bake-tiles.mjs', use: '生成三种池岸、两种入口和草地的运行时 GLB。', origin: project },
  { group: source, id: 'tile_materials', name: '地块材质烘焙', mode: '离线', status: '制作工具',
    file: 'art-source/tile-materials.mjs', use: '生成可平铺颜色、磨损切线法线及遮蔽粗糙度贴图。', origin: project },
  { group: source, id: 'tile_glb', name: '地块模型打包', mode: '离线', status: '制作工具',
    file: 'art-source/tile-glb.mjs', use: '封装双 UV、权重、扫掠参数、切线、锚点和内嵌贴图。', origin: project },

  edition('readme', '模型库说明', 'README.md', 'A–E 基础库总文件、五个编辑分册和来源说明。含 G01–G10 的庭园低模另见补充库。'),
  edition('index', '模型图鉴', 'index.html', '按编号、模型、子对象及用途检索 49 条记录，可离线查看。'),
  edition('table', '模型对照表', 'model-index.xlsx', '分册、对象、挂点、顶点组、实景分层及转角复用关系。'),
  edition('all', 'Blender 总文件', '00-onsen-all.blend', '图鉴和五个编辑场景。整个集合可在资产浏览器里按原尺寸复用。'),
  edition('catalogs', '资产浏览器分类', 'blender_assets.cats.txt', '与总文件放在同一目录，按五个分类浏览集合。'),
  edition('land', '01 地表与池岸', '01-ground-banks.blend', 'A01 至 A07，含草地四边面原稿、运行网格、岸件和入口。'),
  edition('people', '02 角色、道具与水效', '02-people-props.blend', 'B01 至 B12，含木桶、灯、接待檐和水效。B01 苔灵、B12 独立光环供核对。B05 店主、B06 长柄铲和 B07 桶内水面对应 coastAttendant.ts。'),
  edition('scenery', '03 植被、车站与远景', '03-island-scenery.blend', 'C01 至 C13，含草簇、野花、树木、离岛、引桥和列车。'),
  edition('samples', '04 道路、挖坑与成池', '04-terrain-samples.blend', 'D01 至 D16，检查路口、同高草地、错层坑、两种入口和连池。'),
  edition('map', '05 潮见岛实景', '05-island-map.blend', 'E01，地图 1 的 284 个地块及配景，按九个集合分层。第 09 层包含 B05 与 B06。'),

  plan('bank_cap_L/R', '可互换梯槽端盖', '两种入口已封端，独立替换件预留。'),
  plan('bank_short', '半段岸', '当前裁配直岸。'),
  plan('bank_trim', '斜边收口', '当前依靠转角截面贴合。'),
  plan('rock_S/M/L', '三档景石各三款', '仅作独立布景预留，池岸和泉眼不铺景石。', '暂缓'),
  plan('fern', '蕨草三款', '现有草簇不能计入交付。'),
  plan('pine', '岛松两款', '现有 C06 远景松树和 G01 海松使用烘焙低模。其余岛松变体另计。'),
  plan('deck', '观景台', '现有码头引桥另计。'),
  plan('bank_dry_spillway', '溢口', '水路规则待定。', '暂缓'),
  plan('channel', '水渠', '暂无海岛地表水路。', '暂缓'),
  plan('fall', '瀑布', '不随泉柱或池岸交付。', '暂缓'),

  code(ui, 'field.launch', '探泉实地试玩入口', '开始游戏.html', 'id="field-title"', '双杆原创线图标。进入潮见岛第一人称探泉。', '启动页'),
  code(ui, 'field.hud', '探泉目标与岩盖拓印', 'src/ui/springFieldHud.ts', 'const emblem=', '松、竹、石拓印与板岩共用凹痕深度。站姿只在手记里对照证据，位置标牌只在地图出现。', field),
  code(ui, 'field.style', '站姿探泉界面样式', 'src/ui/springField.css', '.spring-field{', '站姿保留准星、手持物和操作提示。H 键可以隐藏或恢复整套界面。', field),
  code(generated, 'field.scene', '揭土与定眼现场', spring3d+'index.ts', 'class SpringScenery', '热石、尺印和盖沿按当前地形放置。掀盖后保留地形，由共用水面接管。', field),
  code(generated, 'field.shapes', '探泉低模几何', spring3d+'shapes.ts', 'class Shapes', '合批碎矿、板岩侧缘、双手与泉流的着色面。', field),
  code(generated, 'field.rock', '草间热石与标记木签', spring3d+'rock.ts', 'function hotStone(', '在同一个地块内分簇散布半埋矿粒，浅矿脉沿石面剖切。按真实轮廓避开相邻格。', field),
  code(generated, 'field.soil', '探泉坑底材质', spring3d+'soil.ts', 'class SpringSoil', '按已揭开的地块更新底色、切线法线和粗糙度，共用原坑底三角面与世界 UV1。', field),
  code(generated, 'field.clay', '泥土细纹与灰白碎岩', spring3d+'soilClay.ts', 'class Clay', '按岛种子和世界位置生成赭褐土、密集碎粒和成簇的灰白砾石，区外保留普通土。', field),
  code(generated, 'field.traces', '暖土和湿痕', spring3d+'soilClues.ts', 'class SoilMarks', '沿公开共边延续水痕，在断口保留干土。墙根的白碎石提示可继续揭土的方向，外缘只留一段断续矿屑。', field),
  code(generated, 'field.slate', '薄板岩与赤晶', spring3d+'slate.ts', 'function cover(', '断面、倾角与落屑随地块变化。松动后翘起一侧，保留深泉的赤晶与涌水。', field),
  code(generated, 'field.relief', '松针、竹叶和卵石凹痕', spring3d+'slateRelief.ts', 'class SlateRelief', '按原始凹痕深度生成板岩底色和切线空间法线，三种浅凹也用作手记拓印。', field),
  code(generated, 'field.rod', '双手寻龙尺', spring3d+'rod.ts', 'class Rod', '研究后双手各执一根 L 形铜杆，依据方位、强度及锁定状态偏转与合拢。', field),
  code(fx, 'field.water', '热汽和两层涌水', spring3d+'water.ts', 'class Water', '气孔冒出薄汽，深盖有高低涌水。掀盖后按实际水位更新涌泉。', field),

  code(ui, 'spring.entry', '围岩探泉入口与操作', springLab+'main.ts', 'function paint()', '双击围岩探泉，按阶段绘制原位地块、手记和动作。', spring),
  code(ui, 'spring.journal', '探泉手记与标记图标', springLab+'journal.ts', 'function pen(', '原创 24 × 24 线图标与共用海岛图标。插签、划记、确认和提示可分别操作。', spring),
  code(ui, 'spring.style', '探泉手记版式与动效', springLab+'spring.css', '#spring-lab', '桌面左右分栏，窄屏上下排列。可减少动效。', spring),
  code(generated, 'spring.projection', '围岩轮廓与共边', springLab+'geometry.ts', 'class FieldMap', '按实际对偶地块投影。共边连接，草岛留空，角点相碰的坑保持独立。', spring),
  code(generated, 'spring.lawn', '草地、石脉与海岸', springLab+'landscape.ts', 'function landscape(', '程序绘制草坡、花木、热石与海岸。看入海路时按真实高程分层。', spring),
  code(generated, 'spring.rock', '揭土、岩盖与泉溪', springLab+'field.ts', 'function drawing(', '原创 SVG 按已露线索绘白岩、暖砂、石槽、岩盖。第二铲预告溪路，第三铲沿该路出水。', spring),
  code(handoff, 'workshop.entry', '池畔手作入口茶杯', '开始游戏.html', 'href="./?preview=workshop"', '开始页的池畔手作入口。', '启动页'),
  code(handoff, 'workshop.yard', '摊前与入浴路', 'src/app/workshopScene.ts', 'export const trialPlaces', '地图 1 摆四处工位，用庭院原件和短路连接药圃与摊位。', trial),
  code(handoff, 'workshop.hud', '客人订单与工位指引', 'src/ui/workshopHud.ts', 'export function workshopHud', '四张订单、手绘 SVG 品类图标、交付状态、库存和收款。', trial),
  code(handoff, 'workshop.tech', '手作科技与试卖手册', 'src/ui/workshopTech.ts', 'export function workshopBook', '十二项置办、订单留料与下桌推荐。', trial),
  code(handoff, 'workshop.controls', '手作操作', 'src/ui/workshopControls.ts', 'export function controls', '图册和试玩共用的操作、材料和反馈文字。', trial),
  code(handoff, 'workshop.style', '手作提示与近景布局', 'src/ui/workshop.css', '.ws-frame{', '调整画幅，给可操作物件留出空间。', trial),
  concept('garden', '两畦药圃', '看成熟作物剪影、前侧木牌和收获篮位置。'),
  concept('dango', '炉架与团子串', '看竹签伸出、三碟酱和刷毛分件。'),
  concept('tea', '煮茶分杯', '看壶嘴落点、双杯水位和握柄。'),
  concept('herbs', '调香案与药包', '看三味、研磨、试香与扎包的关系。'),
  code(handoff, 'workshop.garden', '药圃和作物生长', tables + 'garden.ts', 'export function garden(', '两至四畦、轮种木牌、三种作物、篮及环境程序几何。', trial),
  code(handoff, 'workshop.dango', '团子摊和酱色', tables + 'dango.ts', 'export function dango(', '串、炉架、酱碟和翻串动作。', trial),
  code(handoff, 'workshop.tea', '茶摊和茶水', tables + 'tea.ts', 'export function tea(', '提梁壶、杯、茶水和倾壶动作。', trial),
  code(handoff, 'workshop.herbs', '石钵和药料', tables + 'props.ts', 'export function herbs(', '共用木案和料碟、研钵、试杯、袋口和束绳。', trial),
  {
    group: handoff, id: 'workshop.kit', name: '手作工位低模和烘焙贴图', mode: trial, status: '已接入',
    file: tables + 'assets/workshop.glb', origin: 'BOR 原创 · 从手作工位程序模型重新拓扑',
    use: '21 个部件，颜色、切线空间法线、遮蔽与粗糙度及金属度图共用一套 UV。图册和试玩共用。',
    refs: [[tables + 'baked.ts', './assets/workshop.glb?url&inline'], [tables + 'bakedParts.ts','export function partsOf('],
      [tables + 'baked-url.d.ts','*.glb?url&inline'],[tables + 'tables.ts', 'WorkshopKit']],
  },
  {
    group: handoff, id: 'workshop.bake', name: '工位重拓扑和烘焙源', mode: '离线', status: '制作工具',
    origin: project, use: '提取原模型、重建低模、排 UV、投射并打包 GLB。',
    refs: [['art-source/workshop/bake.mjs','const parts=collect()'],['art-source/workshop/source.mjs','function collect('],
      ['art-source/workshop/retopo.mjs','function retopo('],['art-source/workshop/atlas.mjs','function unwrap('],
      ['art-source/workshop/project.mjs','function project('],['art-source/workshop/pack.mjs','function pack('],
      ['art-source/workshop/archive.py','import bpy']],
  },
  code(handoff, 'workshop.drag', '工位拖动和研磨动作', tables + 'drag.ts', 'export function beginWorkshopDrag(', '提壶倒茶、蘸酱刷串、投料和转杵。只接受拖动，松手后按规则结算。', trial),
  code(handoff, 'workshop.camera', '工位取景与拾取', tables + 'tables.ts', 'export const cameras', '固定视角、切镜和实物点选。', trial),
  code(handoff, 'workshop.album', '手作交接图册', workshop + 'index.html', '<title>潮见岛', '参考图、标注和工位试操作，与海岛存档分开。', '独立图册', '制作工具'),

  pausedSquare('terrace_scene', '台地场景与共享模型', '从站点公共目录加载模型，独立相机、海面、场景装配和批次。', 'square/src/adapters/renderer/coastRenderer.ts'),
  pausedSquare('terrace_shore', '方格坑口与池岸', '按实际挖深、半格形状和台地高度定位草皮、石岸与梯槽。', 'square/src/adapters/renderer/coastTerrain.ts'),
  pausedSquare('terrace_cast', '店主、灵客与庭院', '沿用店主、苔灵与庭院设计，角色站位和景物根部跟随方格地表。', 'square/src/adapters/renderer/coastMotion.ts'),
  pausedSquare('terrace_hud', '方格版手记、镜头与标注', '独立手记和工具栏，引导、客人标签与账单读取方格版快照。', 'square/src/ui/coastHud.ts'),
  pausedSquare('terrace_turf', '斜切草皮与干池角', '复用 A01 顶点权重。沿对角线拆成两个等面积面，池角保留干侧草皮。', 'square/src/adapters/renderer/squareTerrain.ts'),
  pausedSquare('terrace_walls', '台地断面与坡道', '相邻两岸按真实高差补墙。坡面石板顺坡抬升，保留连接口。', 'square/src/adapters/renderer/squareTerrain.ts'),
  pausedSquare('terrace_support', '临崖池岸托脚', '沿悬空的岸段底部增加窄阶托脚，避开水面与刚性梯槽。', 'square/src/adapters/renderer/squareTerrain.ts'),
  pausedSquare('terrace_garden', '台地松竹与花丛', '按种子沿高台疏植，避开坡道、斜崖、池边、站台和探泉区。', 'square/src/adapters/renderer/squareTerrain.ts'),
  pausedSquare('terrace_camera', '方格俯视镜头与拾取', '八向正交镜头。射线可选高低半格与斜切断面。', 'square/src/adapters/renderer/terraceView.ts'),
  pausedSquare('terrace_preview', '半格与池角预览', '标明高低侧或水陆侧，按 Q 轮换方向。方格与对偶格线均跟随台地。', 'square/src/adapters/renderer/terraceView.ts'),
  pausedSquare('ui.square-launch', '叠翠岛入口小景', '启动页的方格台地入口与原创 SVG 小景。', '开始游戏.html'),
  pausedSquare('terrace_tools', '斜切、坡道与方向图', '地形工具与四方向选择，图案朝向随镜头旋转。', 'square/src/ui/terraceTools.ts'),
  pausedSquare('terrace_style', '叠翠岛工具与版本标识', '半格双色预览图、独立进度标记、选岛与缩放控件。', 'square/src/ui/terrace.css')
]
