import {RelaySession} from './desktop/relay.mjs'
import {LocalAI} from './desktop/ai.mjs'
import {Remote} from './desktop/remote.mjs'
// Private Wi-Fi pairing and ciphertext relay. Model and desktop actions require loopback.
import {createServer} from 'node:http'
import {networkInterfaces} from 'node:os'
import {randomBytes,createHmac,timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {spawn} from 'node:child_process'
import QR from './vendor/QRCode/index.js'
import levels from './vendor/QRCode/QRErrorCorrectLevel.js'

const random=()=>randomBytes(20).toString('hex')
const valid=x=>typeof x==='string' && /^[a-f0-9]{40}$/.test(x)
export function privateIP(ip){
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
}
export function addresses(){
  try {
    return [...new Set(Object.entries(networkInterfaces())
      .filter(([n])=>! /^(utun|docker|veth|br-|tun|awdl|llw|tailscale)/.test(n))
      .sort(([a],[b])=>Number(b.startsWith('en'))-Number(a.startsWith('en')))
      .flatMap(([,v])=>v.filter(i=>!i.internal && i.family==='IPv4' && privateIP(i.address)).map(i=>i.address)))]
  } catch {return []}
}
export function qr(url){
  const q=new QR(0,levels.M)
  q.addData(url);q.make()
  const path=[]
  for(let y=0;y<q.moduleCount;y++)for(let x=0;x<q.moduleCount;x++)
    if(q.isDark(y,x))path.push('M'+(x+4)+' '+(y+4)+'h1v1h-1z')
  return {size:q.moduleCount+8,path:path.join('')}
}
const types={html:'text/html',mjs:'text/javascript',css:'text/css',svg:'image/svg+xml',woff:'font/woff'}
const files=['appearance.mjs','appearance.css','orbit.css','assist.mjs','lan.mjs','nacl.mjs','studio.mjs','studio.css','paper.mjs','features.mjs','index.html','style.css','archive.mjs','app.mjs','connection.mjs','tray.mjs','project.mjs','hmac.mjs','icons.svg','logo.svg','400Regular.woff','700Bold.woff']
const mac='127.0.0.1'
export function makeHandler(ip,port,localOnly=false,check=false){
  const guard=random(), remote=new Remote(),ai=new LocalAI()
  let key='',nonce=random(),pending=null,seen=0,answer=null
  let relay=null,retired=null
  const renew=()=>{
    if(relay?.revokedAt!=null)retired=relay
    nonce=random();pending=answer=relay=null
  }
  const proof=(data)=>createHmac('sha256',key).update(data).digest('hex')
  return async (req,res)=>{
    const host=req.socket.localAddress===mac
    const expected=(host?mac:ip)+':'+port
    const url=req.url
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors "+(check?"'self'":"'none'")+"; object-src 'none'; base-uri 'none'; form-action 'self'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'")
    const reply=(code,body={})=>{
      res.writeHead(code,{'Content-Type':'application/json'})
      res.end(JSON.stringify(body))
    }
    if(req.headers.host!==expected || (req.headers.origin && req.headers.origin!=='http://'+expected) ||
       (!host && !privateIP(req.socket.remoteAddress) && !localOnly))return reply(403)
    if(req.method==='GET'){
      const name=url==='/'||url==='/phone'?'index.html':url.slice(1)
      if(check && host && ['check.html','check.mjs'].includes(name)){
        res.setHeader('Content-Type',types[name.split('.').pop()])
        return res.end(readFileSync(new URL('./tests/'+name,import.meta.url)))
      }
      if(files.includes(name)){
        res.setHeader('Content-Type',types[name.split('.').pop()])
        return res.end(readFileSync(new URL('./public/'+name,import.meta.url)))
      }
      if(url==='/config')return reply(200,{host,ip,port,localOnly,check,
        ...(host && !check?{aiGuard:guard}:{}),
        ...(host && !check && process.platform==='darwin'?{guard}:{})})
      return reply(404)
    }
    if(req.method!=='POST'||req.headers['content-type']!=='application/json'||req.headers.origin!=='http://'+expected)return reply(403)
    const n=Number(req.headers['content-length'])
    if(!Number.isInteger(n)||n>(url==='/relay'?550000:32768)||n<2)return reply(413)
    let b
    try {let s='';req.setEncoding('utf8');for await(const c of req)s+=c;b=JSON.parse(s);if(!b||typeof b!=='object')throw Error()}catch{return reply(400)}
    if(url==='/ai'){
      if(!host||check||b.guard!==guard)return reply(403)
      try{return reply(200,await ai.action(b))}catch(e){return reply(400,{error:e.message})}
    }
    if(url==='/assist'){
      if(!host || process.platform!=='darwin'||check||b.guard!==guard)return reply(403)
      try{return reply(200,await remote.action(b))}
      catch(e){return reply(400,{error:e.message})}
    }
    if(url==='/relay'){
      if(retired&&Date.now()-retired.revokedAt>120000)retired=null
      const session=relay?.id===b.id?relay:retired?.id===b.id?retired:null
      const [status,body]=session?session.poll(b,host):[409,{}]
      return reply(status,body)
    }
    if(pending && Date.now()-pending.at>90000)renew()
    if(url==='/host' && host){
      if(!valid(b.key))return reply(400)
      if(key!==b.key||b.reset){key=b.key;remote.revoke();renew()}
      seen=Date.now()
      if(b.answer && b.nonce===nonce && pending && typeof b.answer==='string'){
        answer={sdp:b.answer,mac:proof('answer:'+nonce+':'+b.answer)}
        const local=/^nexa-local-channel\/1 [0-9a-f]{40}$/
        if(local.test(b.answer)&&local.test(pending.sdp))relay=new RelaySession(key,nonce,pending.sdp,b.answer)
      }
      return reply(200,{pending:answer?null:pending,...(b.qr?{qr:qr('http://'+ip+':'+port+'/phone#'+key)}:{})})
    }
    if(!key||Date.now()-seen>18000)return reply(503)
    if(url==='/challenge')return reply(200,{nonce})
    if(b.nonce!==nonce)return reply(409)
    if(url==='/offer'){
      if(typeof b.sdp!=='string'||typeof b.mac!=='string'||!/^[0-9a-f]{64}$/.test(b.mac) ||
        !timingSafeEqual(Buffer.from(b.mac),Buffer.from(proof('offer:'+nonce+':'+b.sdp))))return reply(403)
      if(pending)return reply(409)
      pending={nonce,sdp:b.sdp,mac:b.mac,at:Date.now()}
      return reply(200)
    }
    if(url==='/answer')return reply(200,{answer})
    reply(404)
  }
}

export async function start({ip,port=42420,localOnly=false,check=false}={}){
  if(check&&!localOnly)throw Error("Self-test requires loopback")
  const bind=async(addr)=>{
    const srv=createServer({requestTimeout:15000,headersTimeout:8000},handler)
    await new Promise((ok,fail)=>srv.once('error',fail).listen(port,addr,ok))
    return srv
  }
  ip=localOnly?mac:ip
  const handler=makeHandler(ip,port,localOnly,check)
  const host=await bind(mac)
  let lan
  try {if(ip && !localOnly)lan=await bind(ip)}catch(e){host.close();throw e}
  return ()=>{for(const s of [host,lan])if(s){s.close();s.closeAllConnections()}}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const check=process.argv.includes('--check'),localOnly=check||process.argv.includes('--loopback')
  const ips=addresses(), ip=process.env.NEXSYNC_IP||process.env.NEXA_IP||ips[0],port=Number(process.env.NEXSYNC_PORT||process.env.NEXA_PORT||(check?42421:42420))
  if(!localOnly && ip && !ips.includes(ip))throw Error('Choose a private interface from '+ips.join(', '))
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid NEXSYNC_PORT')
  try{
    await start({ip,port,localOnly,check})
    const url='http://'+mac+':'+port+(check?'/check.html':'')
    console.log('NEXSYNC • Local workspace\nDesktop workspace: '+url)
    console.log(localOnly?'Loopback test only.':ip?'Phone interface: '+ip:'No private IPv4 found. Connect to Wi-Fi and restart to pair.')
    if(ips.length>1)console.log('Other interfaces: '+ips.slice(1).join(', ')+' (set NEXSYNC_IP to choose)')
    console.log('Keep this window open. Press Control-C to stop signaling. Close the browser tabs to end active transfers.')
    if(process.argv.includes('--open') && process.platform==='darwin'){
      const chrome=spawn('open',['-a','Google Chrome',url])
      chrome.on('close',code=>{if(code)spawn('open',[url])})
    }else if(process.argv.includes('--open')){
      const command=process.platform==='win32'?'explorer.exe':'xdg-open'
      spawn(command,[url],{stdio:'ignore'}).on('error',()=>console.log('Open '+url+' in a browser.'))
    }
  } catch(e){console.error('Could not start NEXSYNC:',e.message,'\nClose a previous NEXSYNC session or set NEXSYNC_PORT.');process.exitCode=1}
}
