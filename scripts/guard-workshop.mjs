// 仅供手作离线图册和 Playwright 临时上下文。不会打进游戏。
export async function protectWorkshop(page) {
  if (process.platform !== 'win32') return
  if (!process.env.BOR_TEST_SESSION?.startsWith('BORtest-')) throw Error('需要独立后台桌面')
  const simulated = process.env.BOR_WORKSHOP_POINTER === 'simulated'
  if (simulated) {
    await page.context().addInitScript(() => {
      let locked = null
      const signal = () => queueMicrotask(() => document.dispatchEvent(new Event('pointerlockchange')))
      function acquire() {
        locked = this
        signal()
        return Promise.resolve()
      }
      function release() {
        if (!locked) return
        locked = null
        signal()
      }
      const read = () => locked
      Object.defineProperty(Element.prototype,'requestPointerLock',{value:acquire,writable:false,configurable:false})
      Object.defineProperties(Document.prototype,{
        pointerLockElement:{get:read,configurable:false},
        exitPointerLock:{value:release,writable:false,configurable:false}
      })
      const intact = () => document.exitPointerLock===release && Element.prototype.requestPointerLock===acquire &&
        Object.getOwnPropertyDescriptor(Document.prototype,'pointerLockElement')?.get===read
      Object.defineProperty(window,'__BOR_WORKSHOP_LOCK__',{value:Object.freeze({intact})})
      window.addEventListener('blur',release)
      window.addEventListener('pagehide',release)
      window.addEventListener('keydown',e=>{if(e.key==='Escape') release()},true)
    })
  }
  await page.goto('about:blank')
  const checked=await page.evaluate(async local=>{
    if (!local) {
      const guard=globalThis.__ORCA_POINTER_GUARD__
      return guard?.mode==='simulated' && guard.intact()
    }
    if (!window.__BOR_WORKSHOP_LOCK__?.intact()) return false
    const test=document.createElement('canvas')
    await test.requestPointerLock()
    if (document.pointerLockElement!==test) return false
    document.exitPointerLock()
    return document.pointerLockElement===null
  },simulated)
  if (!checked) {
    await page.context().close()
    throw Error('手作模拟指针锁校验失败，已停止')
  }
  console.log('已在独立桌面的空白页确认模拟指针锁')
}
