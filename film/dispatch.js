const $ = id => document.getElementById(id)
const excluded = new Set()
let optimized = false
let rows = []
let seed = 8
function random() {
  seed = seed * 16807 % 2147483647
  return seed / 2147483647
}
function draw(layer, tag, attrs, text = '') {
  const el = document.createElementNS('http://www.w3.org/2000/svg',tag)
  for (const [key,val] of Object.entries(attrs)) el.setAttribute(key,val)
  el.textContent = text
  $(layer).append(el)
  return el
}
const road = (d, stroke, width) => draw('streets','path',{d,stroke,'stroke-width':width,fill:'none'})
for(let x=-40;x<900;x+=40) for(let y=-40;y<800;y+=34) {
  const park=random()<.09
  draw('streets','rect',{x,y,width:36,height:30,rx:4,fill:park?'#c4deb1':'#dedfd8'})
  if(!park)for(let i=0;i<3;i++)draw('streets','rect',{x:x+3+i*11,y:y+4,width:8,height:7+random()*16,rx:1,fill:'#ebece7'})
}
for(const d of ['M-40 610L880 72','M-40 52L592 780','M30 755L500 -10','M-40 260Q430 330 885 701','M-20 465H900','M390 -10V760','M-40 145H880','M650 -40V800'])road(d,'#fffdf8',10)
draw('streets','path',{d:'M-80 155Q65 187 77 59L240 -80H-80ZM850 240Q720 240 748 410T620 610T455 850H950Z',fill:'#a3d4e5'})
for(const [x,y,w,h] of [[168,540,150,110],[455,65,120,77],[52,270,66,94],[532,398,86,61]])draw('streets','rect',{x,y,width:w,height:h,rx:14,fill:'#b7d9a6'})
for(const [x,y,name] of [[164,234,'NORTH END'],[356,482,'OLD TOWN'],[590,318,'EAST SIDE'],[174,707,'CEDAR'],[657,651,'BAY']])draw('streets','text',{x,y,fill:'#79877e','font-size':16,'letter-spacing':3,'font-weight':650},name)
function render() {
  const selected = stops.filter(s => !excluded.has(s))
  const order = optimized ? bestRoute(selected) : selected
  const km = lengthKm(order)
  const saved = lengthKm(selected) - km
  $('summary').textContent = order.length + ' deliveries  ·  Return to depot'
  $('badge').textContent = optimized ? '✓  ' + saved.toFixed(1) + ' km saved' : '●  Planned route'
  $('badge').className = optimized ? 'done' : ''
  $('stops').replaceChildren()
  $('route').replaceChildren()
  $('optimize').hidden = optimized
  $('save').hidden = !optimized
  $('optimize').disabled = order.length < 2
  const points = [depot, ...order, depot]
  let d = 'M' + depot.x + ' ' + depot.y
  for (const [i,p] of points.slice(1).entries()) {
    d += i%2 ? 'V'+p.y+'H'+p.x : 'H'+p.x+'V'+p.y
  }
  for(const [stroke,width] of [['white',14],[optimized?'#00775e':'#6256df',8]]) {
    draw('route','path',{d,fill:'none',stroke,'stroke-width':width,'stroke-linejoin':'round'})
  }
  let elapsed=0, prev=depot
  rows=[]
  for(const [i,stop] of [depot,...order,...excluded].entries()) {
    const off=excluded.has(stop)
    const num=off?'+':i||'D'
    if(!off) elapsed += Math.round(distance(prev,stop)*2)+(i>1?4:0)
    const eta = new Date((540+elapsed)*60000).toISOString().slice(11,16)
    const btn=document.createElement('button')
    btn.innerHTML='<span>'+num+'</span>'+stop.name+'<time>'+(off?'Add':eta)+'</time>'
    btn.disabled=!i
    btn.setAttribute('aria-pressed',String(!off))
    btn.onclick=()=>{ if(off)excluded.delete(stop);else excluded.add(stop);optimized=false;render() }
    $('stops').append(btn)
    if(off)continue
    prev=stop
    rows.push([stop.name,eta])
    const {x,y}=stop
    draw('route','circle',{cx:x,cy:y,r:23,fill:i?(optimized?'#00775e':'#493ac9'):'#192922',stroke:'white','stroke-width':4})
    draw('route','text',{x,y:y+7,'text-anchor':'middle','font-weight':700,'font-size':21,fill:'white'},num)
  }
  elapsed += Math.round(distance(prev,depot)*2)+(order.length?4:0)
  $('metrics').innerHTML='<div><small>DISTANCE</small><b>'+km.toFixed(1)+' km</b></div><div><small>ROUND TRIP</small><b>'+elapsed+' min</b></div>'
}
$('optimize').onclick=()=>{optimized=true;render()}
$('reset').onclick=()=>{excluded.clear();optimized=false;render()}
$('save').onclick=()=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['Stop,Arrival\n'+rows.map(r=>r.join(',')).join('\n')],{type:'text/csv'}))
  a.download='morning-run.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
render()
