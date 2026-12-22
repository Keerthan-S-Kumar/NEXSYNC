// Limits are applied before rendering peer content or calling a platform adapter.
export const targets={
  deck:['Tray slideshow','Previous','Next'], keynote:['Keynote','Previous','Next'],
  powerpoint:['PowerPoint','Previous','Next'],preview:['Preview','Page up','Page down'],
  code:['VS Code','Previous tab','Next tab'],sound:['Mac volume','Softer','Louder']
}
export function readSignal(url){
  const match=/^http:\/\/((?:[0-9]{1,3}\.){3}[0-9]{1,3}):([1-9]\d{3,4})\/phone#([a-f0-9]{40})$/.exec(url)
  if(!match)return null
  const a=match[1].split('.').map(Number)
  if(a.some(i=>i>255)||a.join('.')!==match[1]||+match[2]<1024||+match[2]>65535)return null
  if(a[0]!==10&&!(a[0]===192&&a[1]===168)&&!(a[0]===172&&a[1]>=16&&a[1]<32))return null
  return {ip:match[1],port:Number(match[2]),key:match[3]}
}
export function validAction(mode,key){
  if(typeof mode!=='string'||!Object.hasOwn(targets,mode))return false
  return (mode==='sound'?['quieter','louder','mute']:['back','next']).includes(key)
}
export function cleanAlert(m){
  if(typeof m.app!=='string'||typeof m.title!=='string')return null
  const title=m.title.slice(0,120)
  if(/\d{4,}|otp|passcode|login code|security code|verification|one.time/i.test(title))return null
  return {app:m.app.slice(0,55),title,at:Date.now()}
}
export class Frames{
  constructor(){this.reset()}
  reset(){this.data='';this.next=0}
  receive({i,data,end}){
    if(i===0)this.reset()
    if(i!==this.next||typeof data!=='string'||data.length>12000||!/^[A-Za-z0-9+/=]+$/.test(data)||this.next>=24){
      this.reset();return
    }
    this.data+=data;this.next++
    if(end){
      const result=this.data;this.reset()
      if(result.startsWith('/9j/') && result.length%4===0)return result
    }
  }
}
export function formatTime(ms){
  const secs=Math.ceil(Math.max(ms,0)/1000)
  return Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0')
}
