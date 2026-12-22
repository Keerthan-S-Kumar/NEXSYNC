import test from 'node:test'
import assert from 'node:assert/strict'
import {archive} from '../public/archive.mjs'
test('ZIP uses known CRC32, safe unique filenames, UTF-8 and central records',async()=>{
 const at=Date.now()
 const file={name:'../📚.txt',at,blob:new Blob(['123456789'])}
 const out=await archive([file,file,{kind:'note',text:'नमस्ते',at}])
 const bytes=await out.arrayBuffer(),v=new DataView(bytes)
 assert.equal(v.getUint32(14,true),0xcbf43926)
 const str=new TextDecoder().decode(bytes)
 assert.match(str,/001-\.\._📚.txt/)
 assert.match(str,/002-\.\._📚.txt/)
 assert.match(str,/नमस्ते/)
 assert.equal(v.getUint16(bytes.byteLength-12,true),3)
 assert.equal(v.getUint32(v.getUint32(bytes.byteLength-6,true),true),0x02014b50)
})
test('rejects empty or oversized ZIP selections',async()=>{
 await assert.rejects(archive([]))
 await assert.rejects(archive(new Array(101)))
})
