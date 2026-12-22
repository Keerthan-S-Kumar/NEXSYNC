// Requires a running local Ollama service with NEXSYNC_TEST_MODEL installed.
const {chromium}=require('playwright-core')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const path=require('node:path')
;(async()=>{
 const model=process.env.NEXSYNC_TEST_MODEL
 if(!model)throw Error('Set NEXSYNC_TEST_MODEL to a model already installed in local Ollama.')
 const server=spawn(process.execPath,['server.mjs','--loopback'],{cwd:path.join(__dirname,'..'),env:{...process.env,NEXSYNC_PORT:'45216'}})
 let browser
 try{
 await once(server.stdout,'data')
 browser=await chromium.launch({executablePath:process.env.CHROME_BINARY})
 const page=await browser.newPage()
 await page.goto('http://127.0.0.1:45216')
 await page.locator('[data-tab=intelligence]').click()
 await page.locator('#aiFind').click()
 await page.locator('#aiEngine').selectOption(model,{timeout:12000})
 await page.locator('#aiText').fill('The design review is on Friday. Bring the MacBook and Galaxy phone to the review.')
 await page.locator('#aiRun').click()
 await page.waitForFunction(()=>!document.querySelector('#aiRun').disabled,null,{timeout:95000})
 const answer=await page.locator('#aiOutput').inputValue()
 if(!answer.trim())throw Error(await page.locator('#aiStatus').textContent())
 await page.locator('#aiSave').click()
 await page.locator('[data-tab=home]').click()
 await page.locator('#items article').waitFor()
 console.log('Verified draft generation and tray save with',model,'('+answer.length+' characters).')
 }finally{await browser?.close();server.kill()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
