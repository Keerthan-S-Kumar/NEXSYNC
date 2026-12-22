// Set CHROME_BINARY to a Chrome executable. Uses temporary browser profiles.
const {chromium} = require('playwright-core')
const {strict:assert} = require('node:assert')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const root = path.resolve(__dirname,'..')

async function expectTheme(frame,theme) {
  await frame.waitForFunction(value => document.documentElement.dataset.theme === value,theme,{timeout:5000})
  assert.equal(await frame.locator('html').evaluate(el=>getComputedStyle(el).colorScheme),theme)
}
async function preview(browser) {
  const page = await browser.newPage({colorScheme:'dark',viewport:{width:1450,height:920}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(pathToFileURL(path.join(root,'NEXSYNC-Review.html')).href)
  const ready=()=>page.locator('#status.ready').waitFor()
  await ready()
  const both=async theme=>{
    for (const f of [page,...page.frames().filter(f=>f.parentFrame())]) await expectTheme(f,theme)
  }
  await both('dark')
  await page.locator('#appearance').selectOption('system')
  await page.emulateMedia({colorScheme:'light'})
  await both('light')
  await page.locator('#appearance').selectOption('dark')
  await both('dark')
  for(const frame of [page.frame({name:'mac'}),page.frame({name:'phone'})]){
    for(const tab of ['home','create','intelligence','remote','devices']){
      await frame.locator('[data-tab="'+tab+'"]').click()
      assert.equal(await frame.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(10, 10, 11)')
    }
    await frame.locator('[data-tab=create]').click()
    const paper=await frame.locator('#paper').evaluate(el=>[...el.getContext('2d').getImageData(1,1,1,1).data])
    assert.deepEqual(paper,[255,255,255,255])
  }
  await page.reload();await ready();await both('dark')
  const phone=page.frame({name:'phone'})
  await phone.locator('#settings').click()
  assert.equal(await phone.locator('#appearanceChoice').inputValue(),'dark')
  await phone.locator('#appearanceChoice').selectOption('light')
  await both('light')
  assert.equal(await page.locator('#appearance').inputValue(),'light')
  await page.emulateMedia({colorScheme:'dark'});await both('light')
  await page.locator('#appearance').selectOption('system')
  await both('dark')
  assert.equal(await phone.locator('#appearanceChoice').inputValue(),'system')
  await page.setViewportSize({width:360,height:800})
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  assert.deepEqual(errors,[])
  await page.close()
}
async function workspace(browser){
  const http='http://127.0.0.1:45270'
  const server=spawn(process.execPath,['server.mjs','--check'],{cwd:root,env:{...process.env,NEXSYNC_PORT:'45270'}})
  try{
    await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Test service stopped')})])
    const page=await browser.newPage({colorScheme:'dark'})
    await page.goto(http)
    await expectTheme(page,'dark')
    await page.locator('.qr').waitFor()
    const ink=await page.locator('.qr').evaluate(el=>[getComputedStyle(el).fill,getComputedStyle(el).backgroundColor])
    assert.deepEqual(ink,['rgb(28, 28, 37)','rgb(255, 255, 255)'])
    await page.locator('#settings').click()
    await page.locator('#appearanceChoice').selectOption('light');await expectTheme(page,'light')
    await page.reload();await expectTheme(page,'light')
    await page.close()
    const blocked=await browser.newPage({colorScheme:'light'})
    await blocked.addInitScript(()=>{Storage.prototype.setItem=()=>{throw new Error('Storage disabled')}})
    await blocked.goto(http)
    await blocked.locator('#settings').click()
    await blocked.locator('#appearanceChoice').selectOption('dark');await expectTheme(blocked,'dark')
    await blocked.close()
  }finally{server.kill()}
}
async function main(){
  const browser=await chromium.launch({executablePath:process.env.CHROME_BINARY})
  try{
    await preview(browser)
    await workspace(browser)
    console.log('Appearance passed on the offline preview and live workspace, including system changes, saved overrides, storage refusal, mobile width, QR and sketch colors.')
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1})
