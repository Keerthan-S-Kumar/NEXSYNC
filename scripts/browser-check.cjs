// Run with playwright-core installed and CHROME_BINARY pointing to Chrome.
const {chromium} = require('playwright-core')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const path = require('node:path')
const port = process.env.NEXSYNC_CHECK_PORT || '45173'
async function main() {
  const server = spawn(process.execPath, ['server.mjs','--check'], {
    cwd:path.join(__dirname,'..'), env:{...process.env,NEXSYNC_PORT:port}
  })
  let browser
  try {
    await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Test server could not start')})])
    browser=await chromium.launch({executablePath:process.env.CHROME_BINARY,headless:true,args:['--disable-dev-shm-usage','--allow-loopback-in-peer-connection']})
    const page=await browser.newPage({viewport:{width:1360,height:900}})
    await page.goto('http://127.0.0.1:'+port+'/check.html')
    await page.waitForFunction(()=>document.querySelector('#result.done')||document.querySelector('#result')?.textContent.startsWith('Stopped while'),null,{timeout:110000})
    console.log(await page.locator('#results,#result').allTextContents())
    if(!await page.locator('#result.done').count())throw Error('Browser workflow stopped')
  } finally { await browser?.close();server.kill() }
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
