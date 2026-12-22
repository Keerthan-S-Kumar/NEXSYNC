export function choices({url,selected='',anchor='',seconds=0}){
  const u=new URL(url)
  if(!['http:','https:'].includes(u.protocol)||u.username||u.password||url.length>4000)throw Error('Use a normal HTTP or HTTPS page.')
  const options=[['Send page',url]]
  if(selected.trim())options.push(['Send selection',selected.trim().slice(0,4000)])
  if(anchor.trim()&&!u.hash.includes(':~:')){
    const quote=encodeURIComponent(anchor.trim().slice(0,120)).replaceAll('-','%2D')
    if(quote&&url.length+quote.length<3980)options.push(['Resume reading',url+(u.hash?'':'#')+':~:text='+quote])
  }
  if(['www.youtube.com','m.youtube.com','youtube.com','youtu.be'].includes(u.hostname)&&seconds>=1&&Number.isFinite(seconds)){
    u.searchParams.set('t',Math.floor(seconds)+'s')
    if(u.href.length<=4000)options.push(['Continue at '+Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0'),u.href])
  }
  return options
}
