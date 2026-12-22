// With playwright-core installed, set CHROME_BINARY to a Chrome executable.
// Two isolated browser profiles exercise a direct upload and pull from the persisted Mac tray.
const {chromium}=require('playwright-core')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {randomBytes,createHash}=require('node:crypto')
const path=require('node:path')
const port=45174
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
async function main(){
  const server=spawn(process.execPath,['server.mjs','--check'],{cwd:path.join(__dirname,'..'),env:{...process.env,NEXSYNC_PORT:String(port)}})
  let browser
  try{
    await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Test server stopped')})])
    browser=await chromium.launch({executablePath:process.env.CHROME_BINARY,headless:true})
    const mac=await browser.newPage(),phone=await browser.newPage({viewport:{width:390,height:844}})
    await mac.goto('http://127.0.0.1:'+port)
    await mac.locator('#testphone').waitFor()
    await phone.goto(await mac.locator('#testphone').getAttribute('href'))
    await mac.locator('[data-action=approve]').waitFor()
    if(await mac.locator('.paircode').innerText()!==await phone.locator('.paircode').innerText())throw Error('Different confirmation digits')
    await mac.locator('[data-action=approve]').click()
    await phone.waitForFunction(()=>document.querySelector('#state').textContent==='Connected')
    for(const size of [0,5*1024*1024]){
      const name='payload-'+size+'.txt',content=Buffer.from(randomBytes(size/2).toString('hex'))
      await phone.locator('#files').setInputFiles({name,mimeType:'text/plain',buffer:content})
      await mac.locator('#items .preview').filter({hasText:name}).waitFor({timeout:120000})
      const hash=await mac.evaluate(async name=>{
        const db=await new Promise((ok,fail)=>{const req=indexedDB.open('nexsync-self-test');req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error)})
        const rows=await new Promise((ok,fail)=>{const req=db.transaction('tray').objectStore('tray').getAll();req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error)})
        db.close()
        const bytes=await rows.find(row=>row.name===name).blob.arrayBuffer()
        const hash=await crypto.subtle.digest('SHA-256',bytes)
        return [...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('')
      },name)
      if(hash!==sha(content))throw Error('Upload hash mismatch')
      await phone.locator('article').filter({hasText:name}).locator('[data-action=download]').click()
      await phone.locator('#test-download').waitFor({state:'attached',timeout:120000})
      if(sha(await phone.locator('#test-download').textContent())!==hash)throw Error('Download hash mismatch')
      await phone.locator('#test-download').evaluate(el=>el.remove())
      console.log(name,'round trip matched SHA-256',hash)
    }
  }finally{await browser?.close();server.kill()}
}
main().catch(error=>{console.error(error.message);process.exitCode=1})
