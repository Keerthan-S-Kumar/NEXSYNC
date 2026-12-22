// ZIP32 STORE. Reuse the original blobs, reading just one slice at a time for CRC.
const table=Uint32Array.from({length:256},(_,v)=>{
  for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0)
  return v
})
async function crc(blob){
  let c=-1
  for(let i=0;i<blob.size;i+=524288){
    const bytes=new Uint8Array(await blob.slice(i,i+524288).arrayBuffer())
    for(const b of bytes)c=(c>>>8)^table[(c^b)&255]
  }
  return ~c
}
function header(size,magic){
  const v=new DataView(new ArrayBuffer(size))
  v.setUint32(0,magic,true)
  return v
}
export async function archive(rows,report=()=>{}){
  if(!rows.length||rows.length>100)throw Error('Select 1–100 items.')
  const data=[],directory=[]
  let offset=0,bytes=0,index=0
  for(const row of rows){
    const blob=row.blob||new Blob([row.text])
    if(blob.size>104857600)throw Error('File too large.')
    const label=row.blob?row.name:row.kind==='link'?'Link.txt':'Note.txt'
    const name=new TextEncoder().encode(String(++index).padStart(3,'0')+'-'+label.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,180).replace(/[ .]+$/,''))
    const local=header(30,0x04034b50),central=header(46,0x02014b50)
    const d=new Date(row.at)
    local.setUint16(4,20,true);local.setUint16(6,2048,true)
    local.setUint16(10,d.getHours()<<11|d.getMinutes()<<5|d.getSeconds()>>1,true)
    local.setUint16(12,(d.getFullYear()-1980)<<9|(d.getMonth()+1)<<5|d.getDate(),true)
    local.setUint32(14,await crc(blob),true)
    local.setUint32(18,blob.size,true);local.setUint32(22,blob.size,true)
    local.setUint16(26,name.length,true)
    central.setUint16(4,20,true)
    new Uint8Array(central.buffer,6,26).set(new Uint8Array(local.buffer,4))
    central.setUint32(42,offset,true)
    data.push(local,name,blob);directory.push(central,name)
    offset+=30+name.length+blob.size;bytes+=46+name.length
    report(index,rows.length)
  }
  const end=header(22,0x06054b50)
  end.setUint16(8,index,true);end.setUint16(10,index,true)
  end.setUint32(12,bytes,true);end.setUint32(16,offset,true)
  return new Blob([...data,...directory,end],{type:'application/zip'})
}
