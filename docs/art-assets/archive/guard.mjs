// For the isolated headless art tools only. Never import this in the game.
import {homedir} from 'node:os'
import {join} from 'node:path'

export async function artPage(browser,options={}){
  const context=await browser.newContext(options)
  try{
    const init=process.env.ORCA_POINTER_GUARD || (process.platform==='win32'
      ? join(homedir(),'.codex','pointer-guard','init.js'):null)
    if(init)await context.addInitScript({path:init})
    const page=await context.newPage()
    if(init){
      await page.goto('about:blank')
      const safe=await page.evaluate(()=>{
        const guard=globalThis.__ORCA_POINTER_GUARD__
        return guard?.mode==='simulated'&&guard.intact()
      })
      if(!safe)throw Error('指针保护未就绪，未打开预览')
      console.log('隔离预览 · Pointer Lock simulated')
    }
    return page
  }catch(error){
    await context.close()
    throw error
  }
}

export async function closeArtContext(context){
  await Promise.all(context.pages().map(page=>page.evaluate(()=>{
    globalThis.__ORCA_POINTER_GUARD__?.release()
  }).catch(()=>{})))
  await context.close()
}

export async function closeArtBrowser(browser){
  if(!browser)return
  try{await Promise.all(browser.contexts().map(closeArtContext))}
  finally{await browser.close()}
}
