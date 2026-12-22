// JPEG pages embedded as DCT streams. Offsets are byte positions in the final PDF.
export function pdf(pages){
  if(!pages.length||pages.length>20)throw Error('Use 1–20 pages.')
  const data=[],offsets=[0]
  let length=0
  const add=x=>{const b=typeof x==='string'?new TextEncoder().encode(x):x;data.push(b);length+=b.byteLength}
  const obj=(id,s)=>{offsets[id]=length;add(id+' 0 obj\n'+s+'\nendobj\n')}
  add('%PDF-1.4\n')
  obj(1,'<< /Type /Catalog /Pages 2 0 R >>')
  obj(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>')
  pages.forEach(({bytes,width,height},i)=>{
    if(![width,height].every(x=>Number.isInteger(x)&&x>0&&x<=4096)||!(bytes instanceof Uint8Array)||bytes[0]!==255||bytes[1]!==216)throw Error('Invalid JPEG page.')
    const id=3+i*3,[w,h]=width>height?[842,595]:[595,842]
    const scale=Math.min((w-32)/width,(h-32)/height),x=+(width*scale).toFixed(2),y=+(height*scale).toFixed(2)
    obj(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Photo '+(id+2)+' 0 R >> >> /Contents '+(id+1)+' 0 R >>')
    const stream='q '+[x,0,0,y,((w-x)/2).toFixed(2),((h-y)/2).toFixed(2)].join(' ')+' cm /Photo Do Q'
    obj(id+1,'<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream')
    offsets[id+2]=length
    add((id+2)+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.byteLength+' >>\nstream\n')
    add(bytes);add('\nendstream\nendobj\n')
  })
  const cross=length
  add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n')
  for(const n of offsets.slice(1))add(String(n).padStart(10,'0')+' 00000 n \n')
  add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+cross+'\n%%EOF\n')
  return new Blob(data,{type:'application/pdf'})
}
export async function pageFrom(file,turn=0,ink=false){
  const image=await createImageBitmap(file)
  const canvas=document.createElement('canvas')
  const scale=Math.min(1,2200/Math.max(image.width,image.height))
  const w=Math.max(1,Math.round(image.width*scale)),h=Math.max(1,Math.round(image.height*scale))
  canvas.width=turn%2?h:w;canvas.height=turn%2?w:h
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(turn*Math.PI/2)
  if(ink)ctx.filter='grayscale(1) contrast(1.4) brightness(1.08)'
  ctx.drawImage(image,-w/2,-h/2,w,h);image.close()
  const jpg=await new Promise(r=>canvas.toBlob(r,'image/jpeg',.86))
  if(!jpg)throw Error('This page could not be encoded.')
  return {width:canvas.width,height:canvas.height,bytes:new Uint8Array(await jpg.arrayBuffer())}
}
