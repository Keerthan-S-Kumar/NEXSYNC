import {test} from 'node:test'
import assert from 'node:assert/strict'
import {linkJPEG,replaceJPEG} from '../public/project.mjs'
function fakeFile(name='test.jpg'){
  return {name,file:new Blob(),aborted:false,
    async getFile(){return this.file},
    async createWritable(){
      let next
      return {write:async blob=>{if(this.fail)throw Error('Write failed');next=blob},
        close:async()=>this.file=next,abort:async()=>this.aborted=true}
    }}
}
const original=new Blob(['sample 1']),replacement=new Blob(['sample 2'])
test('project link checks extension and refuses nonempty targets',async()=>{
  await assert.rejects(linkJPEG(fakeFile('test.txt'),original),/jpg/)
  const f=fakeFile();f.file=original
  await assert.rejects(linkJPEG(f,replacement),/empty/)
  assert.equal(f.file,original)
})
test('project update, rollback and conflict detection use file bytes',async()=>{
  const f=fakeFile(),p=await linkJPEG(f,original)
  await replaceJPEG(p,replacement)
  assert.equal(f.file,replacement)
  await replaceJPEG(p,original)
  assert.equal(f.file,original)
  f.file=new Blob(['external'])
  await assert.rejects(replaceJPEG(p,replacement),/changed/)
  assert.equal(await f.file.text(),'external')
})
test('write failures abort a project stream',async()=>{
  const f=fakeFile(),p=await linkJPEG(f,original)
  f.fail=true
  await assert.rejects(replaceJPEG(p,replacement),/failed/)
  assert(f.aborted);assert.equal(f.file,original)
})
import {CaptureFolder} from '../public/project.mjs'
test('capture sessions generate safe sequential filenames, reject unrelated files and expire',async()=>{
  let time=3500
  const dir={getFileHandle:async(name,options)=>{
    if(options?.create)return fakeFile(name)
    throw new DOMException('missing','NotFoundError')
  }}
  const session=new CaptureFolder(dir,'../../ Lab 1',()=>time)
  const item={id:'a'.repeat(40),blob:new Blob(['test'],{type:'image/jpeg'}),kind:'capture'}
  assert.equal((await session.add(item)).handle.name,'Lab-1-01-aaaaaaaa.jpg')
  assert.equal((await session.add(item)).handle.name,'Lab-1-02-aaaaaaaa.jpg')
  await assert.rejects(session.add({...item,kind:'file'}))
  time+=1800000
  await assert.rejects(session.add(item))
})
test('capture sessions refuse a filename already on disk, including an empty file',async()=>{
  const s=new CaptureFolder({getFileHandle:async()=>fakeFile()},'Figure')
  await assert.rejects(s.add({id:'a'.repeat(40),blob:new Blob(['test'],{type:'image/jpeg'}),kind:'capture'}),/in use/)
})
