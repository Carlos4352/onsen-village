import { entries } from './entries.ts'
import { icon } from '../../src/ui/coastIcons.ts'

const find = selector => document.querySelector(selector)
const preview = find('#preview')
const list = find('#list')
const search = find('input')
const filters = ['group', 'mode', 'status']
for (const key of filters) {
  const select = find('#' + key)
  for (const label of new Set(entries.flatMap(e => e[key].split('、')))) select.add(new Option(label))
  select.onchange = filter
}

function text(parent, tag, value) {
  const el = document.createElement(tag)
  el.textContent = value
  parent.append(el)
  return el
}

let viewer
let selected
async function show(e) {
  selected = e
  for (const button of list.children) button.setAttribute('aria-pressed', String(button.value === e.id))
  find('.info').textContent = [e.mode, e.group, e.status].join('　/　')
  find('h2').textContent = e.name
  find('#id').textContent = e.id
  find('#use').textContent = e.use
  find('#origin').textContent = '来源　' + e.origin
  const refs = find('#refs')
  refs.replaceChildren()
  if (e.file) text(refs, 'code', e.file)
  for (const [path, marker] of e.refs ?? []) text(refs, 'code', path + '　→　' + marker)
  preview.replaceChildren()
  if (e.icon) preview.innerHTML = icon(e.icon)
  else if (e.file?.endsWith('.glb') && e.file.startsWith('public/')) {
    const hint = text(preview, 'span', '正在读取模型…')
    try {
      viewer ??= import('./viewer.js').then(module => module.createViewer(preview))
      const { display, backend } = await viewer
      if (hint.isConnected) await display(e.file.slice('public'.length), hint)
      hint.textContent = backend + '　·　拖动旋转，滚轮缩放　·　原始母件'
    } catch (error) {
      hint.textContent = '预览失败，请检查文件和图形后端'
      console.error(error)
    }
  } else {
    text(preview, 'strong', e.group)
    text(preview, 'span', e.status === '已接入' || e.status === '占位' ? '请在对应场景查看实际效果' : e.status)
  }
}

function filter() {
  const term = search.value.toLowerCase().trim()
  const active = filters.map(key => [key, find('#' + key).value]).filter(([, value]) => value)
  const matches = entries.filter(e => active.every(([key, value]) => e[key].split('、').includes(value))
    && (Object.values(e).join(' ') + (e.group === '材质与特效' ? ' shader' : '')).toLowerCase().includes(term))
  list.replaceChildren()
  find('#count').textContent = matches.length + ' / ' + entries.length + ' 项'
  find('aside').hidden = !matches.length
  if (!matches.length) {
    preview.replaceChildren()
    text(list, 'p', '没有匹配的资产，请修改关键词或重置筛选。')
    return
  }
  for (const e of matches) {
    const button = document.createElement('button')
    button.value = e.id
    button.className = 'item'
    if (e.icon) button.innerHTML = icon(e.icon)
    const label = text(button, 'span', e.name)
    text(label, 'small', e.id + ' · ' + e.mode)
    text(button, 'em', e.status).dataset.state = e.status
    button.onclick = () => show(e)
    list.append(button)
  }
  list.scrollTop = 0
  show(matches.includes(selected) ? selected : matches[0])
  list.querySelector('[aria-pressed=true]').scrollIntoView({block:'nearest'})
}
search.oninput = filter
find('#reset').onclick = () => {
  for (const k of filters) find('#'+k).value = ''
  search.value = ''
  selected = null
  filter()
}
filter()
