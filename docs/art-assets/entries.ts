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
const attendant = renderer + 'coastAttendant.ts'
const scene = renderer + 'coastRenderer.ts'
const classic = renderer + 'index.ts'
const lab = 'src/app/gridLab.ts'
const coast = '海岛'
const project = '项目源码'
const models = '模型与内嵌贴图'
const generated = '程序造型'
const fx = '材质与特效'
const ui = '界面与样式'
const source = '制作源与导出'
const legacy = '旧版经营'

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
    origin: id === 'ground' || id.startsWith('bank_') ? '项目声明原创 · 制作源在库' : '项目声明原创 · 制作源另存'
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

// 概念图只在图册里看。图册和池畔手作试玩共用下面这套程序模型。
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
  model('ground', '草地母件', terrain, '四角权重变形，保留两条中线。草纹、法线与粗糙度共用世界坐标，同高草地连成整片。'),
  { ...model('duo_corner', '对偶地块共用草岩角件', terrain, '按高差复用同一母件。草皮外鼓、圆转内外角，直壁只留一个四边形。'), origin: 'BOR 原创 · BORTA 草岩剖面与对偶地形绑定' },
  model('bank_straight', '直岸', terrain, '沿岸为 +X，向水为 +Z。分层砌面、湿线及磨圆压顶共用断面。'),
  model('bank_concave', '凹角岸', terrain, '水域标称 90°，按实际夹角圆弧过渡，沿弧长铺色。'),
  model('bank_convex', '凸角岸', terrain, '水域标称 270°，内侧避让草皮，与直岸共用接缝截面。'),
  model('bank_ladder', '木梯', terrain, '一米刚性槽口，自带封端和背板。连续拱扶手、缠绳与四级杉木踏板。'),
  model('bank_steps', '石阶', terrain, '重复点梯位切换，一体挤出倒角踏步，检查下水侧净空，禁止缩放。'),
  model('lamp', '梨灯／石灯', renderer+'garden/index.ts', '用 7 放置，等比 0.71。码头另有两盏，等比 0.68。'),
  model('desk', '露天接待檐', sea, '远岛布景，等比 0.66，无室内或前台操作。'),
  model('moss','芽冠苔灵',motion,'当前来客使用 B01，按真实行程候车、行走、入浴与回站。'),
  code(fx,'halo','苔灵光环',motion,'const halo=new T.Mesh(kit.ring','B12 在苔灵头顶独立绘制，取色由地图与来客编号确定。'),
  code(generated,'gardenPainter','庭院局部坐标与旋转',renderer+'garden/painter.ts','class GardenPainter','把整件庭院装饰的局部坐标转换为实例批次。'),
  code(generated,'visitor','短角灵客草案',renderer+'garden/visitor.ts','function createVisitor','人形方案待单独讨论，当前沿用苔灵。',coast,'未接入'),
  code(ui,'activity','营业动态','src/ui/coastActivity.ts','class CoastActivity','到站、离岛、候客原因和逐笔付款。'),
  code(ui,'terrain_review','共用角件验收','src/ui/terrainReview.ts','function terrainReview(', '在 ?preview=terrain 切换三、四、五角和海岸、连挖样地。'),
  code(ui,'terrain_style','地形验收面板样式','src/ui/terrainReview.css','.co-review','仅用于验收入口。检查窄屏下的切换和还原按钮。'),
  code(ui,'lens','现场镜头调节','src/ui/coastCameraPanel.ts','class CoastCameraPanel','按 C 实时调节视野、眼高、视距、越肩后距与灵敏度。用 ?preview=camera 看池畔试镜。'),
  code(ui,'wishes','心愿气泡与逐客账单','src/ui/coastVisitors.ts','class CoastVisitors','跟随位置显示心愿、满意度和实际付款。'),
  code(ui,'labels','头顶气泡和池号避让','src/ui/coastLabels.ts','function layoutLabels','先排付款和心愿，再排池号。避开准星与界面面板。'),
  code(ui,'gardenMenu','庭院装饰目录','src/ui/coastGarden.ts','function gardenPicker','7 选择装饰，Q 旋转。'),
  ...([['bamboo','翠竹'],['pine','海松'],['hydrangea','绣球花'],['rockery','苔石组'],['basin','手水钵'],
    ['bench','木长凳'],['parasol','朱伞'],['fence','竹篱'],['banner','汤旗'],['lantern','纸灯']]).map(([id,name],i)=>
    code(generated,'garden.'+id,name,renderer+'garden/'+(i<5?'nature':'furniture')+'.ts','function '+id,'按 7 选择，空地预览或放置，Q 旋转。')),
  model('pail', '木桶', attendant, '按 3 持桶，桶内水面跟随水量，换工具保留桶水。'),

  code(generated, 'duo_pose', '共用草岩角件变形', renderer+'duoCorner.ts', 'class DuoCorner', '按同一角件的九个绑定点拟合转角，共享竖直接缝与连续法线。'),
  code(generated, 'duo_surface', '对偶地块草皮与岩壁', renderer+'duoSurface.ts', 'class DuoSurface', '按高差裁去遮挡面，检查内外角、对角坑和不同坑深的接缝。'),
  code(generated, 'duo_shore', '海岸收口与潮线', renderer+'duoShore.ts', 'function shoreRails(', '海面裁切和草岩边缘共享同一条曲线，挖到潮线下时补齐断面。'),
  code(generated, 'surface', '地表分区与路肩', renderer+'coastDual.ts', 'class DualGroundTemplate', '按对偶扇区重组母件，按 shoulders 调过渡色。'),
  code(generated, 'soil_cut', '挖坑轮廓与土层', renderer+'coastExcavation.ts', 'function digProfile(', '检查直边、斜切、较急转角的过渡和连坑土壁。'),
  code(generated, 'soil_bridge', '对角坑之间的草皮', renderer+'coastDual.ts', 'class TurfBridges', '只共一个交点的坑分别收口，顶面沿用邻接草地材质。'),
  code(generated, 'bank_fit', '岸件扫掠与贴图', masonry, 'bank(g:T.BufferGeometry', '按实际岸线变形，逐层测弧长。梯槽由独立刚性件接管。'),
  code(generated, 'path', '石板路与路口', masonry, 'function pavedPath', '按 4 从站台拖动。六类路口共用圆角中心板和分缝接板，接板避让池岸。'),
  code(generated, 'grass_tuft', '草簇与小花', terrain, 'batch.draw(kit.tuft', '在远离池沿、未开挖、无铺装的普通草地观察。'),
  code(generated, 'islets', '远岛、灌木与松树', sea, 'const shrub', '缩远俯视，低档减少远景松树。'),
  code(generated, 'station', '站台、引桥与双轨', sea, 'for(const z of [railZ', '沿海侧查看 pier 木栈桥和 rail 轨枕，站位跟随地图。'),
  code(generated, 'train_box', '海上列车', sea, 'this.train=new', '按时刻表移动的单盒体，供到站和路线验证。', coast, '占位'),
  code(generated, 'avatar', '斗笠苦工', attendant, 'body.build(', '俯视和越肩显示。眼高 1.48 米，含帽约 1.8 米，第一人称切为工具挂点。'),
  code(generated, 'spade', '长柄铲', attendant, 'function makeTool', '按 1 挖掘，第一人称与越肩共用八种手持工具。'),

  code(fx, 'batch', '实例材质与颜色缓存', library, 'readonly shade', 'Batch.draw 使用平面着色，material(color) 缓存标准材质。'),
  code(fx, 'light', '备用基础材质', library, 'readonly light=', '仅找到创建和释放，未见绘制调用。', coast, '未接入'),
  code(fx, 'grass', '草地底色与地表材质', terrain, 'this.grass=paint.clone()', '继承 ground 的底色、切线法线、遮蔽和粗糙度，地块叠加顶点色。'),
  code(fx, 'pool_water', '池水与污损', terrain, 'water.material.color', '砌池注水后按体积升降，按水质和污物变色。透明度在 rebuild 中。'),
  code(fx, 'sea_water', '海面渐变和碎光', sea, 'function ocean', '按实际外环裁空海面，按到岸距离调渐变。海面与浴池各自独立。'),
  code(fx, 'jet', '喷柱与水滴', motion, 'readonly jetMat', '挖出泉后出现，喷流由曲线管和水滴组成。'),
  code(fx, 'mist', '蒸汽贴图', motion, 'new T.CanvasTexture', '64×64 径向渐变生成精灵贴图，调 vapor 控制透明度。'),
  code(fx, 'foam', '水面波圈', motion, 'readonly foam', '泉上砌池且有水后显示，跟随液面。'),
  code(fx, 'impact', '动作光圈与工具摆动', motion, 'this.impact.visible', '操作后观察淡出的金环、挥铲和倾桶。'),
  code(fx, 'travel', '灵客行动', motion, 'function traveler', '按实际路径、候客、入池与付款回程阶段驱动。'),
  code(fx, 'sun', '日光、天空光、阴影与海雾', scene, 'const sun=', '高档启用方向光阴影。现场按 C 调整远景视距。'),
  code(fx, 'overlay', '选格、描边与双网格', scene, 'setGridOverlay(', '格线默认隐藏。俯视按 G 依次显示对偶格、主格并隐藏。悬停检查真实坑口描边。'),
  code(fx, 'field_camera', '第一人称与越肩镜头', renderer+'coastCamera.ts', 'function frameField', '共享地面交点，切换 V 校验角色眼高、工具和准星。'),
  code(fx, 'camera', '俯视镜头构图', renderer+'coastCamera.ts', 'function frameMap', '调整正交取景和缩放，检查全岛边界。'),

  code(ui, 'base', '公共字体与加载页', 'src/app/style.css', 'font-family', '使用系统中文字体回退，不分发字体文件。', '共用'),
  code(ui, 'ui.coast-launch', '潮见岛入口小景', '开始游戏.html', '<svg class="landscape"', '启动页上方的潮见岛原创 SVG 插图。', '启动页'),
  code(ui, 'hud', '海岛操作面板与手记', hud, 'class CoastHud', '工具栏、时刻表、资金、向导和菜单。由 CoastHud.update 刷新。'),
  code(ui, 'coast_style', '海岛界面样式', 'src/ui/coast.css', '.co-game', '改 .co- 系列选择器，检查俯视和第一人称。'),
  code(ui, 'grid', '主格工坊示意图', lab, 'function inspect', '第 1–4 步查看网格、权重、可用梯位和 SVG 映射图。', '工坊'),
  code(ui, 'dual', '对偶试铺与扇区图', 'src/app/dualLab.ts', 'class DualLab', '第 5 步切材料、点交点检查扇区。', '工坊'),
  code(ui, 'grid_style', '工坊界面样式', 'src/app/gridLab.css', '.quad-lab', '调整图例、试铺面板和图形样式。', '工坊'),
  code(ui, 'classic_hud', '旧版面板、账本与字符图标', 'src/ui/hud.ts', 'function mountHud', 'Tab 查账，图标用文字和系统字形。', legacy),
  code(ui, 'classic_style', '旧版面板样式', 'src/ui/hud.css', '.onsen-hud-root', '主入口也导入此表，旧版 HUD 使用其组件。', legacy),
  code(ui, 'waypoint', '旧版方向标与动作条', 'src/app/runtime.ts', 'const waypoint', '方向、助行、建造按钮和距离提示，样式在 style.css。', legacy),

  icon('dig', '挖掘', '工具栏 1', true), icon('build', '砌池', '工具栏 2', true),
  icon('bucket', '木桶', '工具栏 3 和桶量提示', true), icon('road', '铺路', '工具栏 4', true),
  icon('erase', '拆填', '工具栏 5', true), icon('entry', '梯位', '工具栏 6', true),
  icon('lamp', '庭院装饰', '工具栏 7', true), icon('brush', '刷洗', '工具栏 8，无独立手持刷模型', true),
  icon('steam', '温泉', '标题标志'), icon('coin', '铜钱', '资金栏'),
  icon('train', '列车', '时刻表'), icon('eye', '视角', 'V 切换按钮'),
  icon('menu', '菜单', '打开手记'), icon('close', '关闭', '手记右上角'),
  icon('pause', '暂停', '运行中显示'), icon('play', '继续', '暂停后显示'),

  code(legacy, 'backdrop', '地表与远山', classic, 'private makeBackdrop', '开局远景，方格地形批次在 syncTerrain。', legacy),
  code(legacy, 'house', '汤屋、门帘与灯笼', classic, 'private makeBathhouse', '前院看双层檐、门窗与石灯。', legacy),
  code(legacy, 'garden', '庭石、树木与泉眼', classic, 'private makeGarden', '找冒汽石圈，玩家放置的树由 syncDecorations 生成。', legacy),
  code(legacy, 'hands', '手臂、铲与桶', classic, 'private makeFirstPersonHands', '第一人称挖掘和倒水，使用旧版程序模型。', legacy),
  code(legacy, 'pools', '自由形池、岸石与岛台树', classic, 'private syncPools', '俯视画池，池水按水质变色、按水量改变透明度。', legacy),
  code(legacy, 'guests', '胶囊灵客', classic, 'private syncGuests', '开门迎客后出现，按入浴状态切换颜色。', legacy),
  code(legacy, 'pipes', '管线', classic, 'private syncPipes', '接通后在相邻格之间画圆柱管段。', legacy),
  code(legacy, 'materials', '木、漆、石、苔、纸、瓦、水与汽', classic, 'const mats', '共享标准材质及半透明蒸汽，灯光和雾在 init。', legacy),
  code(legacy, 'preview', '建造预览', classic, 'setBuildPreview(points:readonly', '画池时检查有效与无效轮廓填色。', legacy),
  code(legacy, 'animation', '蒸汽、池波、灵客和工具动画', renderer+'motion.ts', 'class SceneMotion', '登记对象后由 update 驱动，释放时注销。', legacy),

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

  edition('readme', '模型库说明', 'README.md', '总文件、六个编辑分册和来源说明。'),
  edition('index', '模型图鉴', 'index.html', '按编号、模型、子对象及用途检索 64 条记录，可离线查看。'),
  edition('table', '模型对照表', 'model-index.xlsx', '分册、对象、挂点、顶点组、实景分层及转角复用关系。'),
  edition('all', 'Blender 总文件', '00-onsen-all.blend', '图鉴和六个编辑场景。整个集合可在资产浏览器里按原尺寸复用。'),
  edition('catalogs', '资产浏览器分类', 'blender_assets.cats.txt', '与总文件放在同一目录，按六个分类浏览集合。'),
  edition('land', '01 地表与池岸', '01-ground-banks.blend', 'A01 至 A07，含草地四边面原稿、运行网格、岸件和入口。'),
  edition('people', '02 角色、道具与水效', '02-people-props.blend', 'B01 至 B12，含木桶、灯、接待檐和水效。B01 苔灵、B12 独立光环供核对。B05、B06 是旧比例店主与工具的历史静帧。'),
  edition('scenery', '03 植被、车站与远景', '03-island-scenery.blend', 'C01 至 C13，含草簇、野花、树木、离岛、引桥和列车。'),
  edition('samples', '04 道路、挖坑与成池', '04-terrain-samples.blend', 'D01 至 D16，检查路口、同高草地、错层坑、两种入口和连池。'),
  edition('map', '05 潮见岛实景', '05-island-map.blend', 'E01，地图 1 的 284 个地块及配景，按九个集合分层。'),
  edition('classic', '06 旧版经营模型', '06-classic.blend', 'F01 至 F15，旧版汤屋、庭院、环石泉眼和自由形池等独立归档。'),

  plan('bank_cap_L/R', '可互换梯槽端盖', '两种入口已封端，独立替换件预留。'),
  plan('bank_short', '半段岸', '当前裁配直岸。'),
  plan('bank_trim', '斜边收口', '当前依靠转角截面贴合。'),
  plan('rock_S/M/L', '三档景石各三款', '仅作独立布景预留，池岸和泉眼不铺景石。', '暂缓'),
  plan('fern', '蕨草三款', '现有草簇不能计入交付。'),
  plan('pine', '岛松两款', '现有远景为程序松树。'),
  plan('deck', '观景台', '现有码头引桥另计。'),
  plan('bank_dry_spillway', '溢口', '水路规则待定。', '暂缓'),
  plan('channel', '水渠', '暂无海岛地表水路。', '暂缓'),
  plan('fall', '瀑布', '不随泉柱或池岸交付。', '暂缓'),

  code(handoff, 'workshop.entry', '池畔手作入口茶杯', '开始游戏.html', 'href="./?preview=workshop"', '开始页第四个试玩入口。', '启动页'),
  code(handoff, 'workshop.yard', '摊前与入浴路', 'src/app/workshopScene.ts', 'export const trialPlaces', '地图 1 摆四处工位，用庭院原件和短路连接药圃与摊位。', trial),
  code(handoff, 'workshop.hud', '备货单与工位指引', 'src/ui/workshopHud.ts', 'export function workshopHud', '显示库存、工位名称、备货进度和实物操作提示。', trial),
  code(handoff, 'workshop.controls', '手作操作', 'src/ui/workshopControls.ts', 'export function controls', '图册和试玩共用的操作、材料和反馈文字。', trial),
  code(handoff, 'workshop.style', '手作提示与近景布局', 'src/ui/workshop.css', '.ws-frame{', '调整画幅，给可操作物件留出空间。', trial),
  concept('garden', '两畦药圃', '看成熟作物剪影、前侧木牌和收获篮位置。'),
  concept('dango', '炉架与团子串', '看竹签伸出、三碟酱和刷毛分件。'),
  concept('tea', '煮茶分杯', '看壶嘴落点、双杯水位和握柄。'),
  concept('herbs', '调香案与药包', '看三味、研磨、试香与扎包的关系。'),
  code(handoff, 'workshop.garden', '药圃与试拍庭院', tables + 'garden.ts', 'export function garden(', '两畦、三种作物、木牌、篮及环境程序几何。', trial),
  code(handoff, 'workshop.dango', '团子摊试拍', tables + 'dango.ts', 'export function dango(', '串、炉架、酱碟和翻串动作。', trial),
  code(handoff, 'workshop.tea', '茶摊试拍', tables + 'tea.ts', 'export function tea(', '提梁壶、杯、茶水和倾壶动作。', trial),
  code(handoff, 'workshop.herbs', '调香案与台面试拍', tables + 'props.ts', 'export function herbs(', '共用木案和料碟、研钵、试杯、袋口和束绳。', trial),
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
