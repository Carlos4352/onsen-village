// 普通脚本让双击 study.html 时也能看实机对照和测量本地截图。
(() => {
  'use strict'
  const $ = selector => document.querySelector(selector)
  const offline = location.protocol === 'file:'
  const packed = $('#packed-shots')
  const pictures = packed && JSON.parse(packed.textContent)
  const shot = name => pictures ? pictures[name] : './study-shots/' + name + '.jpg'
  const measurements = [
    [1,"阔叶冠","235,15,340,111","#2e531d","24/31/49"],
    [1,"树干","372,224,84,95","#6f623c","37/42/48"],
    [1,"黄土路亮面","215,323,95,37","#feeb62","36/92/93"],
    [1,"日照草地","473,238,119,35","#69b746","66/68/70"],
    [1,"背光草地","519,867,149,84","#2b681e","21/39/41"],
    [1,"石头","37,765,61,43","#666853","22/43/52"],
    [1,"土斑","504,641,83,49","#a26a2c","48/50/51"],
    [1,"水光","585,771,64,42","#49b09a","63/66/73"],
    [1,"木梁","602,364,24,67","#877537","48/50/51"],
    [1,"花丛","368,747,112,94","#49863f","29/51/71"],
    [2,"日·屋顶","134,97,122,68","#6c9c3f","42/59/70"],
    [2,"夜·屋顶","134,610,122,68","#2e704f","33/43/52"],
    [2,"日·石路","342,206,57,113","#b7b4a8","55/73/88"],
    [2,"夜·石路","342,719,57,113","#999eb6","48/66/83"],
    [2,"日·绿篱","580,352,94,30","#567f33","35/49/69"],
    [2,"夜·绿篱","580,851,94,30","#3f9461","36/55/64"],
    [2,"日·门厅","187,266,37,61","#1f1713","7/9/21"],
    [2,"夜·门厅","187,779,37,61","#df9327","62/67/73"],
    [2,"日·路砖","406,490,164,25","#ccab82","69/72/73"],
    [2,"夜·路砖","406,966,164,25","#678499","46/54/56"]
  ]
  const estimates = [
    ["草地 / 单格","2–320","只有颜色变化时可用平面，有变形才需要分段。"],
    ["路板 / 单块","12–96","方石的厚度、四角与两道磨圆边。"],
    ["路边石 / 单块","40–180","6–12 边截面，三到六层。"],
    ["单朵野花含茎叶","24–140","五片花瓣，共用一块花心。"],
    ["绿篱 / 一段","400–2,400","闭合叶团叠稀疏外缘，卡片方案更轻。"],
    ["阔叶树","1,200–4,000 或 5,000–13,000","前者用剪贴叶片，后者给每片叶子做真实轮廓。"],
    ["水车含底座","2,500–8,000","双轮、辐条、轴、叶槽与石座。水流另算。"],
    ["洗手池","900–3,500","盆壁、圆角台架和弧管。"],
    ["庭院伞","400–1,800","分片伞面、波浪下摆、伞杆和脚座。"],
    ["椅 / 圆桌","500–2,500 / 300–1,500","椅背曲管、桌沿和支架，餐具另算。"],
    ["小屋外壳及绿顶","8,000–26,000","分段拱门、墙体、叶团与垂藤。不含内部陈设。"]
  ]

  if (packed) {
    $('#more').textContent = '离线版可以直接导出原创 GLB。游戏和美术资产库请从项目开发服务打开。'
  }
  for (const image of document.querySelectorAll('[data-shot]')) image.src = shot(image.dataset.shot)
  function table(where, labels, rows) {
    const table = document.createElement('table')
    for (const [i, row] of [labels,...rows].entries()) {
      const line = table.insertRow()
      for (const value of row) {
        const cell = document.createElement(i ? 'td' : 'th')
        if (String(value).startsWith('#')) {
          const chip = document.createElement('i')
          chip.className = 'dot'
          chip.style.backgroundColor = value
          cell.append(chip)
        }
        cell.append(String(value))
        line.append(cell)
      }
    }
    $(where).append(table)
  }
  table('#estimates', ['参考造型','推测三角面 / 件','估算依据'], estimates)
  table('#readings', ['图','区域','左上角与宽高','RGB 中位数','L* 10/50/90'],measurements)
  function writeBudget(data){
    const rows=data.map(({id,source,triangles,maps,name})=>[
      id+' '+(name??''),source.toLocaleString('zh-CN'),triangles,((1-triangles/source)*100).toFixed(1)+'%',
      maps.map(m=>m.width).join(' / ')
    ])
    table('#budget',['温泉乡资产','源件三角面','游戏三角面','减少','各图宽度 / 像素'],rows)
  }
  if(packed)writeBudget(JSON.parse($('#packed-budget').textContent))
  else if(!offline)fetch('./budget.json').then(r=>r.json()).then(writeBudget)
  else $('#budget').textContent='请在打包后的拆解台或开发服务中查看每件预算。'
  const comparisons = {
    garden: ['把叶片留在剪影上', '庭园海松沿用六个枝头，调暗冠底，外缘做成有起伏的扇叶。把分界线拖过左下角的海松，再看右侧的绣球花球。',
      [['松叶暗部','#1F5236'],['向阳叶尖','#9AD454'],['绣球蓝','#749ADA']], 'G01'],
    paving: ['让草和路咬合', '接路的宽度、方向仍由原格决定。石板换成冷灰和暖杏错排，土色依据板边距离混入草皮，局部露出三叶草。',
      [['暖石','#E7D1B0'],['灰石','#C3B8AE'],['夯土','#C0884C']], 'E01'],
    pool: ['给入口留出轮廓', '完整保留 1 米木梯槽与包绳扶手。沿池壁检查湿润带，观察附近的草丛和配景是否挡住挂点。',
      [['池水','#43BABC'],['背光草坪','#37934B'],['接触暗部','#205738']], 'A05'],
    dig: ['草皮怎样转进土壁','沿连坑的长边看草皮。顶面从水平逐段转到垂直，最宽处圆角半径为 6.8 厘米。交点按剩余长度收口。切到 D12 的线框，就能看到圆弧有几段。',
      [['草根','#48662B'],['浅土','#AB754E'],['深土','#493233']], 'D12'],
    game: ['一张图检查整岛', '按 M 打开俯视。岛心是连续的低矮草皮，远岛树冠给出高度层次。原来的主格、挖口、操作范围和站台位置不变。',
      [['草地','#5DB247'],['阔叶','#397531'],['花树','#E47280']], 'C05']
  }
  const swatches = (container, rows) => {
    container.replaceChildren()
    for (const [label, color] of rows) {
      const row = document.createElement('div')
      const chip = document.createElement('i')
      chip.className = 'dot'
      chip.style.backgroundColor = color
      const value = document.createElement('code')
      value.textContent = color
      row.append(chip, label, value)
      container.append(row)
    }
  }
  function choices(id, select) {
    const menu = $(id)
    menu.onclick = event => {
      const button = event.target.closest('button')
      if (!button) return
      menu.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === button)))
      select(button.value)
    }
  }
  const wipe = $('#wipe input')
  wipe.oninput = () => $('#wipe').style.setProperty('--cut', wipe.value + '%')
  let asset = 'G01'
  function compare(view) {
    const [title, what, colors, id] = comparisons[view]
    $('#focus').textContent = title
    $('#what').textContent = what
    swatches($('#paint'), colors)
    for (const side of ['before', 'after']) $('#' + side).src = shot(side + '-' + view)
    asset = id
    $('#inspect').textContent = id === 'E01' ? '查看庭园分层 →' : '查看 ' + id + ' 模型 →'
  }
  compare('garden')
  choices('#view', compare)

  // sRGB -> linear Y -> CIE L* (D65). Count in 101 bins instead of sorting millions of pixels.
  const linear = Array.from({length: 256}, (_, i) => {
    const v = i / 255
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4
  })
  const hex = values => '#' + values.map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()
  const canvas = $('#image-wrap canvas')
  const ctx = canvas.getContext('2d', {willReadFrequently: true})
  const wrap = $('#image-wrap'), drop = $('#drop'), area = $('#area'), status = $('#resolution')
  const lessons = {
    trees: {note:'比较海松的冠块与绣球花头。', regions:[
      ['海松',508,582,78,63],['绣球',1210,308,57,51],['草地',1190,633,66,37]
    ]},
    water: {note:'比较清水与石岸，切换到灰度后再比较。', regions:[
      ['池水',518,516,49,30],['压顶',476,449,46,21]
    ]}
  }
  let raw, levels, gray, size, selection, stats, start, mode = 'color', generation = 0
  function display() {
    if (!raw) return
    if (mode === 'color') return ctx.putImageData(raw, 0, 0)
    const frame = ctx.createImageData(raw.width, raw.height)
    for (let i = 0; i < levels.length; i++) {
      const k = 4 * i
      const v = mode === 'mono' ? gray[i] : levels[i] < 35 ? 54 : levels[i] < 70 ? 139 : 225
      frame.data[k] = frame.data[k + 1] = frame.data[k + 2] = v
      frame.data[k + 3] = raw.data[k + 3]
    }
    ctx.putImageData(frame, 0, 0)
  }
  choices('#filter', choice => { mode = choice; display() })
  function outline(rect) {
    const {x, y, w, h} = rect
    const box = $('#rect')
    box.hidden = w === raw.width && h === raw.height
    Object.assign(box.style, { left: x / raw.width * 100 + '%', top: y / raw.height * 100 + '%',
      width: w / raw.width * 100 + '%', height: h / raw.height * 100 + '%' })
  }
  const coords = $('#coords')
  coords.onsubmit = event => {
    event.preventDefault()
    const rect = Object.fromEntries(Array.from(new FormData(coords), ([k,v]) => [k, Number(v)]))
    if (!Object.values(rect).every(Number.isInteger) || rect.x + rect.w > raw.width || rect.y + rect.h > raw.height) {
      area.textContent = '选框超出图片，请缩小宽高或调整起点。'
      return
    }
    measure(rect)
  }
  function measure(rect) {
    selection = rect
    outline(rect)
    $('#zoom').disabled = false
    const {x, y, w, h} = rect
    for (const [k, v] of Object.entries(rect)) coords.elements.namedItem(k).value = v
    const bins = Array.from({length: 101}, () => ({count: 0, sum: [0, 0, 0]}))
    let count = 0
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      const n = j * raw.width + i
      if (raw.data[4*n+3] < 128) continue
      const bin = bins[levels[n]]
      bin.count++
      count++
      for (let c = 0; c < 3; c++) bin.sum[c] += raw.data[4*n+c]
    }
    $('#record').disabled = !count
    if (!count) {
      stats = null
      area.textContent = '选区内像素均低于半透明，请重新框选。'
      $('#readout').replaceChildren()
      return
    }
    stats = [10, 50, 90].map(q => {
      let remain = Math.ceil(count * q / 100)
      const lightness = bins.findIndex(bin => (remain -= bin.count) <= 0)
      const bin = bins[lightness]
      return {q, lightness, color: hex(bin.sum.map(v => v / bin.count))}
    })
    area.textContent = '框选 (' + x + ', ' + y + ')　' + w + ' × ' + h + ' 像素'
    swatches($('#readout'), stats.map(({q, lightness, color}) => ['P' + q + '　L* ' + lightness, color]))
  }
  function full() { measure({x: 0, y: 0, w: raw.width, h: raw.height}) }
  const crop = $('#closeup canvas')
  $('#zoom').onclick = () => {
    const {x,y,w,h} = selection
    crop.width = w
    crop.height = h
    crop.getContext('2d').drawImage(canvas, x,y,w,h, 0,0,w,h)
    $('#cropTitle').textContent = '选区 (' + x + ', ' + y + ')　' + w + ' × ' + h
    $('#closeup').showModal()
  }
  $('#closeup').onclose = () => { crop.width = crop.height = 1 }
  $('#full').onclick = full
  function resetImage() {
    raw = levels = gray = size = start = selection = stats = null
    canvas.width = canvas.height = 1
    wrap.hidden = true
    $('#precise').hidden = true
    $('#precise').open = false
    $('#regions').hidden = true
    $('#regions').replaceChildren()
    coords.reset()
    $('#drop .blank').hidden = false
    $('#file').value = $('#memo').value = ''
    $('#readout').replaceChildren()
    $('#record').disabled = $('#full').disabled = $('#forget').disabled = $('#zoom').disabled = true
    $('#closeup').close()
    area.textContent = '尚未选图'
    status.textContent = 'PNG、JPEG 或 WebP，只在本页内存处理。'
    $('#pixel').textContent = '切换显示方式不会改变原图采样。'
  }
  $('#forget').onclick = () => { generation++; resetImage() }
  async function load(file, lesson) {
    if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      status.textContent = '请选择 PNG、JPEG 或 WebP 图片。'
      return
    }
    const current = ++generation
    let image
    try {
      image = await createImageBitmap(file)
      if (current !== generation) return
      resetImage()
      size = [image.width, image.height]
      const scale = Math.min(1, 2048 / Math.max(...size))
      const w = canvas.width = Math.max(1, Math.round(image.width * scale))
      const h = canvas.height = Math.max(1, Math.round(image.height * scale))
      ctx.drawImage(image, 0, 0, w, h)
      raw = ctx.getImageData(0, 0, w, h)
      levels = new Uint8Array(w*h)
      gray = new Uint8ClampedArray(w*h)
      for (let i = 0; i < w*h; i++) {
        const k = i*4
        const y = .2126*linear[raw.data[k]] + .7152*linear[raw.data[k+1]] + .0722*linear[raw.data[k+2]]
        levels[i] = Math.round(y > 216/24389 ? 116*Math.cbrt(y)-16 : y*24389/27)
        gray[i] = 255*(y <= .0031308 ? 12.92*y : 1.055*y**(1/2.4)-.055)
      }
      wrap.hidden = false
      $('#precise').hidden = false
      $('#drop .blank').hidden = true
      wrap.style.width = Math.min(100, 100*w/h*9/16) + '%'
      wrap.style.aspectRatio = w + '/' + h
      status.textContent = '原图 ' + size.join(' × ') + '　测量 ' + w + ' × ' + h
      $('#full').disabled = $('#forget').disabled = false
      display()
      const ref = w===845 && h===1063 ? 1 : w===735 && h===1054 ? 2 : 0
      if (ref && !lesson) lesson = {
        regions:measurements.filter(row=>row[0]===ref).map(row=>[row[1],...row[2].split(',').map(Number)]),
        note:'已按参考图 '+ref+' 的尺寸列出建议框。若画面内容不一致，可直接另选。'
      }
      if (lesson) {
        const regions = $('#regions')
        regions.hidden = false
        for (const [name,x,y,w,h] of lesson.regions) {
          const button = document.createElement('button')
          button.textContent = name
          button.className = 'secondary'
          button.onclick = () => measure({x,y,w,h})
          regions.append(button)
        }
        regions.firstChild.click()
        $('#memo').value = lesson.note
      } else full()
    } catch {
      if (current === generation) {
        if (!selection) resetImage()
        status.textContent = '图片解码失败，请换一张截图。'
      }
    } finally { image?.close() }
  }
  $('.examples').hidden = offline && !packed
  async function practice(view) {
    const request = ++generation
    try {
      const file = await (await fetch(shot('after-garden'))).blob()
      if (request === generation) await load(file, lessons[view])
    } catch {
      if (request === generation) status.textContent = '示例打开失败，请选择本机截图。'
    }
  }
  $('#example').onclick = () => practice('trees')
  $('#example-pool').onclick = () => practice('water')
  $('#file').onchange = event => {
    const file = event.target.files[0]
    event.target.value = ''
    if (file) load(file)
  }
  drop.ondragover = e => {e.preventDefault(); drop.classList.add('active')}
  drop.ondragleave = () => drop.classList.remove('active')
  drop.ondrop = e => {e.preventDefault(); drop.classList.remove('active'); load(e.dataTransfer.files[0])}
  function at(event) {
    const r = canvas.getBoundingClientRect()
    const px = (n, limit) => Math.max(0, Math.min(limit-1, Math.floor(n*limit)))
    return [px((event.clientX-r.x)/r.width,raw.width), px((event.clientY-r.y)/r.height,raw.height)]
  }
  const region = ([x,y]) => ({x:Math.min(start[0],x),y:Math.min(start[1],y),w:Math.abs(x-start[0])+1,h:Math.abs(y-start[1])+1})
  canvas.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary) return
    start = at(e)
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = e => { if (start && e.isPrimary) outline(region(at(e))) }
  canvas.onpointercancel = () => {start = null; if (selection) outline(selection)}
  canvas.onpointerup = e => {
    if (!start || !e.isPrimary) return
    const [x,y] = at(e), rect = region([x,y])
    start = null
    if (rect.w < 4 && rect.h < 4) {
      const i = y*raw.width+x
      $('#pixel').textContent = '像素 (' + x + ', ' + y + ')　' + (raw.data[i*4+3] < 128
        ? '透明' : hex(Array.from(raw.data.slice(i*4,i*4+3))) + '　L* ' + levels[i])
      outline(selection)
    } else measure(rect)
  }
  $('#record').onclick = () => {
    const record = {original: size, measured: [raw.width,raw.height], selection, statistics: stats, note: $('#memo').value}
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(record,null,2)], {type:'application/json'}))
    link.download = '潮见岛-明度记录.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  let viewer, nextAsset, materialViewer, mapSelection
  window.addEventListener('choose-baked-sheet',e=>{mapSelection=e.detail})
  document.querySelectorAll('[data-asset]').forEach(el=>el.onclick=()=>{nextAsset=el.dataset.asset})
  const studio=()=>packed?Promise.resolve(globalThis.BORStudy):import('./study-model.js')
  $('#inspect').onclick = () => { nextAsset = asset }
  function route() {
    const page = ['sample','models','maps','guide'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'compare'
    document.querySelectorAll('section').forEach(s => s.hidden = s.id !== page)
    document.querySelectorAll('nav a').forEach(a => {
      if (a.hash === '#' + page) a.setAttribute('aria-current','page')
      else a.removeAttribute('aria-current')
    })
    if(page === 'maps'){
      const fail=()=>{
        const err=$('#tex-error')
        err.hidden=false
        err.textContent='请用打包后的拆解台或本机开发服务打开。'
      }
      if(offline&&!packed)fail()
      else{
        materialViewer ??= studio().then(m=>m.createSheets($,choices)).catch(fail)
        if(mapSelection){
          const value=mapSelection
          mapSelection=null
          materialViewer.then(select=>select?.(value,true)).catch(fail)
        }
      }
    }
    if (page === 'models') {
      const message = $('#turntable .blank')
      if (offline && !packed) {
        message.textContent = '请打开打包好的离线版，或在项目根目录运行 npm.cmd run dev，再打开终端地址下的 /docs/art-assets/study.html#models。'
        $('#backend').textContent = '原始 HTML 可离线测量和看对照。操作教程中有 Blender 场景。'
        $('#surface').hidden = true
      } else {
        const showFirst = nextAsset || (!viewer && 'E01')
        nextAsset = null
        viewer ??= studio().then(m => m.createStudy($, choices)).catch(error => {
          message.textContent = '模型加载失败。请确认使用项目开发服务，或试用下方 WebGL 2 入口。'
          console.error(error)
        })
        if (showFirst) viewer.then(show => show?.(showFirst))
      }
    }
    window.scrollTo(0,0)
  }
  if (packed) $('.game').href='./海雾汤庭.html'
  else if (offline) $('.game').hidden = true
  window.addEventListener('hashchange', route)
  route()
})()
