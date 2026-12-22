// Extractive TextRank. Edge weights use cosine similarity with local TF-IDF weights.
// All results come from the current input. No dictionary or model download is required.
const stops = new Set('a an the to of by for and in on or is are with that at as it from was were be we you they this these those have has will can also into'.split(' '))
function terms(text) {
  return (text.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>w.length>1&&!stops.has(w))
}
function sentences(text) {
  const lines=text.replace(/\r/g,'').split(/\n+/).map(s=>s.trim()).filter(Boolean)
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'sentence'}):null
  return lines.flatMap(line=>segmenter?Array.from(segmenter.segment(line),x=>x.segment.trim()):line.split(/(?<=[.!?。！？])\s+/)).filter(Boolean).slice(0,90)
}
export function rankText(text) {
  if(typeof text!=='string'||text.length>4000||!text.trim())throw Error('Enter up to 4,000 characters of notes.')
  const lines=sentences(text), vocab=new Map()
  const bags=lines.map(line=>{
    const bag=new Map()
    for(const word of terms(line))bag.set(word,1+(bag.get(word)||0))
    for(const word of bag.keys())vocab.set(word,1+(vocab.get(word)||0))
    return bag
  })
  const norms=bags.map(bag=>{
    for(const [key,count] of bag)bag.set(key,(1+Math.log(count))*(1+Math.log((1+lines.length)/(1+vocab.get(key)))))
    return Math.hypot(...bag.values())||1
  })
  const graph=bags.map((bag,i)=>bags.map((other,j)=>{
    if(i===j)return 0
    let dot=0
    for(const [word,w] of bag)dot+=w*(other.get(word)||0)
    return dot/norms[i]/norms[j]
  }))
  const total=graph.map(row=>row.reduce((a,b)=>a+b,0))
  let rank=lines.map(()=>1/lines.length)
  for(let step=0;step<20;step++){
    const drift=rank.reduce((sum,x,i)=>sum+(total[i]===0?x:0),0)
    rank=lines.map((_,i)=>.15/lines.length+.85*(drift/lines.length+rank.reduce((sum,x,j)=>sum+(total[j]?x*graph[j][i]/total[j]:0),0)))
  }
  const seen=new Set()
  return lines.map((line,i)=>({line,i,score:rank[i],bag:bags[i]})).filter(row=>{
    const key=row.line.toLowerCase()
    if(seen.has(key))return false
    seen.add(key);return true
  }).sort((a,b)=>b.score-a.score||a.i-b.i)
}
export function digest(text,mode) {
  const ranked=rankText(text)
  if(mode==='tasks'){
    const tasks=ranked.filter(x=>/(?:\b(?:must|need(?:s)? to|should|todo|to-do|due|deadline|by (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow))\b|^\s*(?:[-*☐]|submit|send|revise|review|finish|prepare|complete|study|read|bring|check|remember|schedule)\b)/i.test(x.line))
    return tasks.slice(0,8).sort((a,b)=>a.i-b.i).map(x=>'☐ '+x.line).join('\n')
  }
  if(mode==='cards'){
    return ranked.filter(row=>row.bag.size>0).slice(0,4).map(row=>{
      const [key]=Array.from(row.bag).sort((a,b)=>b[1]-a[1]||b[0].length-a[0].length)[0]
      const question=row.line.replace(/[\p{L}\p{N}]+/gu,word=>word.toLowerCase()===key?'_____':word)
      return question+'\nAnswer: '+key
    }).join('\n\n')
  }
  if(mode!=='summary')throw Error('Choose a supported action.')
  const count=Math.min(4,Math.max(1,Math.ceil(ranked.length/2)))
  return ranked.slice(0,count).sort((a,b)=>a.i-b.i).map(x=>'• '+x.line).join('\n')
}

export function assistPanel({host,cfg,items,share,copy,notify,run,esc,icon}) {
  const $=id=>document.getElementById(id)
  const remoteAvailable=host&&cfg.aiGuard&&!cfg.demo
  $('intelligence').innerHTML='<div class="pageTitle"><h1>Assist</h1><p>Turn a note into a brief, a checklist or study cards.</p></div><div class="assistGrid">'+
    '<section class="module"><div class="tileIcon">'+icon('BookOpen')+'</div><h2>Source note</h2><label class="assistField">From your tray<select id="aiSource"><option value="">Write or paste a note</option></select></label>'+
    '<label class="assistField">Note text<textarea id="aiText" rows="6" maxlength="4000" placeholder="Paste lecture notes or a project handoff…"></textarea></label>'+
    '<label class="assistField">Make<select id="aiMode"><option value="summary">Key points</option><option value="tasks">Action list</option><option value="cards">Study cards</option></select></label>'+
    '<label class="assistField">Engine<select id="aiEngine"><option value="">Built-in · on this device</option></select></label>'+
    '<div class="controls row"><button class="primary" id="aiRun">'+icon('WandSparkles')+' Generate</button>'+(remoteAvailable?'<button id="aiFind">Find local models</button>':'')+'</div></section>'+
    '<section class="module"><div class="tileIcon">'+icon('Layers2')+'</div><h2>Your draft</h2><label class="assistField">Review and edit<textarea rows="7" id="aiOutput" class="assistResult" maxlength="4000" placeholder="Your result appears here."></textarea></label>'+
    '<p id="aiStatus" role="status">The built-in engine selects passages from your note.</p><div class="controls row"><button id="aiSave" disabled>Add to tray</button><button id="aiCopy" disabled>Copy</button></div></section></div>'
  const value=id=>$(id).value
  let revision=0
  const controls=()=>{const empty=!value('aiOutput').trim();$('aiSave').disabled=empty;$('aiCopy').disabled=empty}
  function invalidate(){revision++;$('aiOutput').value='';controls();$('aiStatus').textContent='Ready when you are.'}
  async function rpc(data){
    const response=await fetch('/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,guard:cfg.aiGuard}),signal:AbortSignal.timeout(95000)})
    const body=await response.json()
    if(!response.ok)throw Error(body.error||'The local model is unavailable.')
    return body
  }
  if(remoteAvailable)$('aiFind').onclick=run(async()=>{
    const find=$('aiFind');find.disabled=true
    try {
      const {models}=await rpc({op:'models'})
      $('aiEngine').innerHTML='<option value="">Built-in · on this device</option>'+models.map(m=>'<option value="'+esc(m)+'">'+esc(m)+' · Desktop</option>').join('')
      invalidate();$('aiStatus').textContent=models.length?'Choose an installed local model in Engine.':'No local models found. Built-in Assist is ready.'
    }catch(e){$('aiStatus').textContent=e.message}finally{find.disabled=false}
  })
  $('aiText').oninput=invalidate
  $('aiMode').onchange=$('aiEngine').onchange=invalidate
  $('aiSource').onchange=()=>{const row=items().find(i=>i.id===value('aiSource'));$('aiText').value=row?.text||'';invalidate()}
  $('aiOutput').oninput=controls
  $('aiRun').onclick=run(async()=>{
    const text=value('aiText'),mode=value('aiMode'),model=value('aiEngine')
    if(!text.trim()){notify('Write a note or select one from the tray.');$('aiText').focus();return}
    const ticket=++revision
    $('aiRun').disabled=true;$('aiOutput').value='';controls();$('aiStatus').textContent=model?'Generating on your computer…':'Reading your note…'
    try{
      const result=model?(await rpc({op:'generate',model,mode,text})).text:digest(text,mode)
      if(ticket!==revision)return
      $('aiOutput').value=result.slice(0,4000);controls()
      $('aiStatus').textContent=result?'Review the draft before sharing.':'No explicit action found in this note.'
    }catch(e){if(ticket===revision)$('aiStatus').textContent=e.message}
    finally{$('aiRun').disabled=false}
  })
  $('aiSave').onclick=run(async()=>{const val=value('aiOutput').trim();if(!val)return;$('aiSave').disabled=true;try{await share({text:val});$('aiStatus').textContent='Draft sent to the tray.'}catch(e){controls();throw e}})
  $('aiCopy').onclick=run(()=>copy(value('aiOutput')))
  function refresh(){
    const selected=value('aiSource')
    const notes=items().filter(i=>i.kind==='note')
    $('aiSource').innerHTML='<option value="">Write or paste a note</option>'+notes.map(i=>'<option value="'+esc(i.id)+'">'+esc(i.name)+'</option>').join('')
    if(notes.some(i=>i.id===selected))$('aiSource').value=selected
  }
  return {refresh,use(note){refresh();$('aiSource').value=note.id;$('aiText').value=note.text;invalidate()}}
}
