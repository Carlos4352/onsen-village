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
const sea = renderer + 'coastSea.ts'
const motion = renderer + 'coastMotion.ts'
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
  if (id === 'ground') refs.push([lab, 'ground-lod1.glb'])
  if (id === 'lamp') refs.push([sea, "base.model('lamp'"])
  if (['bank_straight', 'bank_concave', 'bank_convex'].includes(id))
    refs.push(['src/domain/quadFit.ts', id === 'bank_straight' ? "part:'straight',a:" : "part:e.corner==="])
  return {
    group: models, id, model: id, name, mode: id === 'ground' ? '海岛、工坊' : coast,
    status: '已接入', file: 'public/assets/coast/' + id + '-lod1.glb', refs, use,
    origin: id === 'ground' ? '项目声明原创 · 源在库' : '项目声明原创 · 源在库外'
  }
}

function code(group: string, id: string, name: string, file: string, marker: string, use: string,
              mode = coast, status: Entry['status'] = '已接入'): Entry {
  return { group, id, name, mode, status, refs: [[file, marker]], use, origin: project }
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

export const entries: Entry[] = [
  model('ground', '草地母件', terrain, '四角权重变形，保留两条中线。工坊仅读权重。'),
  model('bank_straight', '直岸', terrain, '砌池后按两端截面变形，沿岸为 +X，向水为 +Z。'),
  model('bank_concave', '凹角岸', terrain, '水域标称 90°，两臂贴合实际夹角。'),
  model('bank_convex', '凸角岸', terrain, '水域标称 270°，与直岸共用接缝截面。'),
  model('bank_ladder', '木梯', terrain, '梯位工具选岸边，保留整米槽口，禁止缩放。'),
  model('bank_steps', '石阶', terrain, '重复点梯位切换，检查下水侧净空，禁止缩放。'),
  model('lamp', '梨灯／石灯', terrain, '用 7 放置，等比 0.71。码头另有两盏，等比 0.68。'),
  model('desk', '露天接待檐', sea, '远岛布景，等比 0.66，无室内或前台操作。'),
  model('moss', '芽冠苔灵', motion, '等车到站，看下车、行走、入浴。正面 +Z，等比 1.41。'),
  model('pail', '木桶', motion, '选 3 或桶中有水时显示。V 换视角，桶内水面单独控制。'),

  code(generated, 'surface', '地表分区与路肩', renderer+'coastDual.ts', 'class DualGroundTemplate', '按对偶扇区重组母件，按 shoulders 调过渡色。'),
  code(generated, 'soil_cut', '挖坑剖面与池底', terrain, 'terrain.wall(', '逐铲查看高差，土层与池底用顶点色。精模待补。'),
  code(generated, 'bank_crown', '压顶石与苔斑', terrain, 'const crowns', '调岸尖、连岸、凹岸和分离段，避开梯口、灯与路。'),
  code(generated, 'basalt', '玄武岩原型', library, 'function basalt', '用于岸顶与苔斑。改轮廓时检查批量实例。'),
  code(generated, 'path', '石板路与路口', terrain, 'function pavedPath', '按 4 从站台拖动。path_single / end / line / bend / tee / cross 共用中心板和接板。'),
  code(generated, 'grass_tuft', '草簇与小花', terrain, 'batch.draw(kit.cone', '在未开挖、无铺装的普通草地观察。'),
  code(generated, 'islets', '岸礁、远岛、灌木与松树', sea, 'const shrub', '缩远俯视，低档减少远景松树。'),
  code(generated, 'station', '站台、引桥与双轨', sea, 'for(const z of [railZ', '沿海侧查看 pier 木栈桥和 rail 轨枕，站位跟随地图。'),
  code(generated, 'train_box', '海上列车', sea, 'this.train=new', '按时刻表移动的单盒体，供到站和路线验证。', coast, '占位'),
  code(generated, 'avatar', '斗笠苦工', motion, 'body.build(', '俯视显示，第一人称切为工具挂点。'),
  code(generated, 'spade', '长柄铲', motion, 'const makeSpade', '按 1 挖掘，俯视和第一人称各一套挂点。精模待补。'),
  code(generated, 'spring_lip', '泉口石圈', motion, 'stone.build(this.spout)', '发现泉眼且尚未在泉上砌池时出现。精模待补。'),

  code(fx, 'batch', '实例材质与颜色缓存', library, 'readonly shade', 'Batch.draw 使用平面着色，material(color) 缓存标准材质。'),
  code(fx, 'light', '备用基础材质', library, 'readonly light=', '仅找到创建和释放，未见绘制调用。', coast, '未接入'),
  code(fx, 'grass', '草地底色与地表材质', terrain, 'this.grass=new', '底色读 ground 贴图，地块叠加顶点色。'),
  code(fx, 'pool_water', '池水与污损', terrain, 'water.material.color', '砌池注水后按体积升降，按水质和污物变色。透明度在 rebuild 中。'),
  code(fx, 'sea_water', '海面渐变和碎光', sea, 'function ocean', '改 bands 和 palette 调近岸渐变，海面与浴池各自独立。'),
  code(fx, 'jet', '喷柱与水滴', motion, 'readonly jetMat', '挖出泉后出现，喷流由曲线管和水滴组成。'),
  code(fx, 'mist', '蒸汽贴图', motion, 'new T.CanvasTexture', '64×64 径向渐变生成精灵贴图，调 vapor 控制透明度。'),
  code(fx, 'foam', '水面波圈', motion, 'readonly foam', '泉上砌池且有水后显示，跟随液面。'),
  code(fx, 'impact', '动作光圈与工具摆动', motion, 'this.impact.visible', '操作后观察淡出的金环、挥铲和倾桶。'),
  code(fx, 'travel', '苔灵动作与光环', motion, 'function traveler', '读取访客路径和阶段驱动位姿，光环在创建实例时添加。'),
  code(fx, 'sun', '日光、天空光、阴影与海雾', scene, 'const sun=', '高档启用方向光阴影。V 切换雾密度。'),
  code(fx, 'overlay', '选格、描边与双网格', scene, 'setDualOverlay(', '俯视按 G 切换网格线，悬停检查工具高亮。'),
  code(fx, 'camera', '俯视镜头构图', renderer+'coastCamera.ts', 'function frameMap', '调整正交取景和缩放，检查全岛边界。'),

  code(ui, 'base', '公共字体与加载页', 'src/app/style.css', 'font-family', '使用系统中文字体回退，不分发字体文件。', '共用'),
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
  icon('lamp', '石灯', '工具栏 7', true), icon('brush', '刷洗', '工具栏 8，无独立手持刷模型', true),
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
    file: 'art-source/ground-template.blend', use: 'Blender 中编辑四个 CAGE 顶点组，保留 UV。', origin: '项目声明原创' },
  { group: source, id: 'quad_template', name: '母件导出脚本', mode: '离线', status: '制作工具',
    file: 'art-source/quad_template.py', use: '用 --export-only 导出已编辑母件，详见拼接规范。', origin: project },

  plan('bank_cap_L/R', '梯槽左右端盖', '当前靠斜接和梯后衬板收口。'),
  plan('bank_short', '半段岸', '当前裁配直岸。'),
  plan('bank_trim', '斜边收口', '当前依靠转角截面贴合。'),
  plan('rock_S/M/L', '三档景石各三款', '已有程序石块，缺少专用变体。'),
  plan('fern', '蕨草三款', '现有草簇不能计入交付。'),
  plan('pine', '岛松两款', '现有远景为程序松树。'),
  plan('deck', '观景台', '现有码头引桥另计。'),
  plan('bank_dry_spillway', '溢口', '水路规则待定。', '暂缓'),
  plan('channel', '水渠', '暂无海岛地表水路。', '暂缓'),
  plan('fall', '瀑布', '不随泉柱或池岸交付。', '暂缓')
]
