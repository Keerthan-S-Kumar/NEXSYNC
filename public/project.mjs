async function digest(blob){
  const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())
  return Array.from(new Uint8Array(bytes)).join('-')
}
export async function writeFile(handle,blob){
  const stream=await handle.createWritable()
  try{await stream.write(blob);await stream.close()}
  catch(e){await stream.abort().catch(()=>{});throw e}
}
async function writeJPEG(handle,blob){
  await writeFile(handle,blob)
  return digest(blob)
}

// Re-read before every linked update. A changed or inaccessible file drops the link.
export async function linkJPEG(handle,blob){
  if(!/\.jpe?g$/i.test(handle.name))throw Error('Choose a .jpg file.')
  if((await handle.getFile()).size)throw Error('Choose a new, empty JPEG to avoid overwriting an existing image.')
  return {handle,hash:await writeJPEG(handle,blob)}
}
export async function replaceJPEG(project,blob){
  if(await digest(await project.handle.getFile())!==project.hash)throw Error('File changed')
  project.hash=await writeJPEG(project.handle,blob)
}

// A workspace can opt in to a bounded photo session. No peer supplies paths.
export class CaptureFolder {
  constructor(dir,label,now=Date.now){
    this.dir=dir
    this.label=String(label||'').normalize('NFKC').replace(/[^\p{L}\p{N}_-]+/gu,'-').slice(0,36).replace(/^-+|-+$/g,'')||'Figure'
    this.now=now;this.expires=now()+1800000
    this.index=0
  }
  active(){return this.index<50 && this.now()<this.expires}
  async add(i){
    if(!this.active()||i.kind!=='capture'||i.blob?.type!=='image/jpeg'||!/^[a-f0-9]{40}$/.test(i.id))throw Error('Outside capture session')
    const name=this.label+'-'+String(++this.index).padStart(2,'0')+'-'+i.id.slice(0,8)+'.jpg'
    try{
      await this.dir.getFileHandle(name)
      throw Error('Name already in use')
    }catch(e){if(e.name!=='NotFoundError')throw e}
    const handle=await this.dir.getFileHandle(name,{create:true})
    return {...await linkJPEG(handle,i.blob),session:this}
  }
}
