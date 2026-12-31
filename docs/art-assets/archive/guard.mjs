// For the isolated headless art tools only. Never import this in the game.
import {assertBrowserIsolation} from '../../../scripts/browser-guard.mjs'
export {launchBrowser, guardedPage as artPage} from '../../../scripts/browser-guard.mjs'

// Reject a direct start before any tool writes files or starts a server.
assertBrowserIsolation()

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
