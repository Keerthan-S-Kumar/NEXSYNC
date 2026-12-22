// Only this fixed action table can reach the OS. No peer-provided script, key or app names.
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
const exec=promisify(execFile)
const ids={keynote:'com.apple.iWork.Keynote',powerpoint:'com.microsoft.Powerpoint',code:'com.microsoft.VSCode',preview:'com.apple.Preview'}
const slides={back:'key code 123',next:'key code 124'}
const allowed={
  keynote:slides,powerpoint:slides,preview:{back:'key code 116',next:'key code 121'},
  code:{back:'key code 48 using {control down, shift down}',next:'key code 48 using control down'},
  sound:{quieter:'set volume output volume (maxVolume - 5)',louder:'set volume output volume (minVolume + 5)',mute:'set volume output muted (not (output muted of (get volume settings)))'}
}
export function command(mode,key){
  if(!Object.hasOwn(allowed,mode)||typeof key!=='string'||!Object.hasOwn(allowed[mode],key))throw Error('Unavailable control')
  const fixed=allowed[mode][key]
  if(mode==='sound')return [
    'set v to output volume of (get volume settings)',
    'set maxVolume to v','set minVolume to v',
    'if v < 5 then set maxVolume to 5','if v > 95 then set minVolume to 95',fixed
  ].join('\n')
  return ['tell application "System Events"',
    'set activeID to bundle identifier of first application process whose frontmost is true',
    'if activeID is not "'+ids[mode]+'" then error "Switch to target app"',
    fixed,'end tell'].join('\n')
}
export class Remote {
  constructor(run=script=>exec('/usr/bin/osascript',['-e',script],{timeout:4500}),time=Date.now){
    this.run=run;this.time=time;this.revoke()
  }
  revoke(){this.session=null;this.last=0}
  async action(b){
    if(b.action==='stop'){this.revoke();return {}}
    if(b.action==='allow'){
      if(typeof b.mode!=='string'||!Object.hasOwn(allowed,b.mode))throw Error('Choose a target')
      this.session={mode:b.mode,until:this.time()+600000}
      return this.session
    }
    const s=this.session
    if(b.action!=='press'||!s||s.mode!==b.mode||s.until<=this.time())throw Error('Mac controls are off')
    const script=command(s.mode,b.key)
    if(this.running||this.time()-this.last<160)throw Error('Try again in a moment')
    this.last=this.time();this.running=true
    try{await this.run(script)}
    catch{throw Error('Bring the selected app forward and check Mac automation permissions')}
    finally{this.running=false}
    return {ok:true}
  }
}
