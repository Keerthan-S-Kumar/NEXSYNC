// Run node scripts/review.mjs before this responsive and motion smoke test.
const {chromium}=require('playwright-core')
const path=require('node:path')
;(async()=>{
 const root=path.join(__dirname,'..')
 const b=await chromium.launch({executablePath:process.env.CHROME_BINARY})
 try{
 const page=await b.newPage({viewport:{width:1700,height:920}})
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 await page.goto('file://'+path.join(root,'NEXSYNC-Review.html'))
 await page.waitForFunction(()=>document.querySelector('#status.ready'))
 const mac=page.frame({name:'mac'}),phone=page.frame({name:'phone'})
 await mac.locator('#drop').hover()
 for(const [w,frame] of [[332,phone],[360,phone],[390,phone],[430,phone],[320,mac],[540,mac],[720,mac],[735,mac],[768,mac],[830,mac],[920,mac],[1060,mac]]){
  const f=frame===phone?'phone':'mac'
  await page.evaluate(({f,w})=>{const el=document.getElementById(f);el.style.width=w+'px';el.style.maxWidth='none'},{f,w})
  for(const tab of ['home','create','intelligence','remote','devices']){
    await frame.evaluate(tab=>document.querySelector('[data-tab="'+tab+'"]').click(),tab)
    const result=await frame.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}))
    if(result.scroll>result.width+1)throw Error('Overflow on '+f+' '+tab+' '+w+' '+JSON.stringify(result))
  }
 }
 await mac.locator('#settings').click();await mac.locator('#quietMotion').check()
 if(!await mac.locator('body.quiet').count())throw Error('Motion switch failed')
 await page.emulateMedia({reducedMotion:'reduce'})
 if(await phone.locator('.flyfile').evaluate(e=>getComputedStyle(e).animationName)!=='none')throw Error('System reduced motion failed')
 if(errors.length)throw Error(errors.join('\n'))
 console.log('Standalone review connected. Checked 60 tab/viewport combinations and both motion controls.')
 }finally{await b.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
