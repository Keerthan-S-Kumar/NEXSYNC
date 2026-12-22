// Produce one offline review file from the actual UI sources, with an in-page MessagePort transport.
import {readFileSync,writeFileSync} from 'node:fs'
import {Script} from 'node:vm'
const publicFile=n=>readFileSync(new URL('../public/'+n,import.meta.url),'utf8')
const b64=x=>Buffer.from(x).toString('base64')
function bundle(name){
  const keys=[]
  const src=publicFile(name).replace(/^import \{(.+?)\} from '\.\/(.+?)'$/gm,(_,list,id)=>
    'const {'+list+'}=mods["'+id+'"];').replace(/export (?:async )?(?:function|const|class) (\w+)/g,(full,id)=>{
      keys.push(id);return full.slice(7)
    })
  const code='mods["'+name+'"]=(()=>{\n'+src+'\n;return {'+keys.join(',')+'}})();'
  new Script(code)
  return code
}
const modules=['hmac.mjs','nacl.mjs','lan.mjs','connection.mjs','tray.mjs','project.mjs','features.mjs','paper.mjs','studio.mjs','assist.mjs','archive.mjs','app.mjs']
const script='const mods={};\n'+modules.map(bundle).join('\n')
const css=['style.css','studio.css','orbit.css','appearance.css'].map(publicFile).join('\n').replace(/url\('\/(.+?.woff)'\)/g,(_,name)=>
  'url(data:font/woff;base64,'+b64(readFileSync(new URL('../public/'+name,import.meta.url)))+')')
const staticIcons=publicFile('icons.svg').replace('<svg ','<svg style="height:0;width:0;position:absolute" ')
const phoneIcon='data:image/svg+xml;base64,'+b64(publicFile('logo.svg'))
const stub=publicFile('index.html')
  .replace('<script src="/appearance.mjs"></script>',()=>'<script data-theme-init>'+publicFile('appearance.mjs')+'</script>')
  .replace(/<link[^>]*>/g,'').replace('/logo.svg',phoneIcon)
  .replace('<body>','<body>'+staticIcons)
  .replace('<script type="module" src="/app.mjs"></script>','<style>'+css+'</style>')
  .replace('</body>',()=>'<script>\n'+publicFile('../scripts/transport.js')+'\n'+script.replaceAll('/icons.svg#','#').replace(/<\/script/gi,'<\\/script')+'\n</script></body>')
const result=publicFile('../scripts/review.html').replace('THEME_SCRIPT',()=>publicFile('appearance.mjs')).replace('MAIN_DOCUMENT',b64(stub)).replace('BRAND_ICON',phoneIcon)
writeFileSync(process.argv[2]||'NEXSYNC-Review.html',result)
