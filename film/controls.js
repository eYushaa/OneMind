const modes = document.querySelectorAll('nav button')
const reset = document.querySelector('#reset')

start.onclick = () => {
  refreshClock()
  if (!remaining) resetTimer()
  deadline = deadline ? 0 : Date.now() + remaining
  refreshClock()
}
reset.onclick = resetTimer
modes.forEach((mode, index) => {
  mode.onclick = () => {
    const selected = index ? "break" : "focus"
    duration = sessionMs(selected)
    modes.forEach(btn => btn.setAttribute('aria-pressed', String(btn === mode)))
    document.body.classList.toggle('rest', index === 1)
    resetTimer()
  }
})

// Reproducible alpine silhouettes, from the far ridge to the near shore.
let seed = 3729
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
const art = document.querySelector('#art')
function path(d, fill, opacity=1) {
  const node = document.createElementNS('http://www.w3.org/2000/svg','path')
  Object.entries({d, fill, opacity}).forEach(([k,v]) => node.setAttribute(k,v))
  art.append(node)
}
function ridge(points, color, roughness, base) {
  const trace = (a,b,r) => {
    if (b[0]-a[0] < 1.5) return 'L'+b
    const m=[(a[0]+b[0])/2,(a[1]+b[1])/2+(random()-.5)*r]
    return trace(a,m,r*.61)+trace(m,b,r*.61)
  }
  let d='M'+points[0]
  points.slice(1).forEach((p,i)=>d+=trace(points[i],p,roughness))
  path(d+'V'+base+'H'+points[0][0]+'Z',color)
}
ridge([[0,118],[90,93],[185,139],[298,100],[456,207],[590,175],[712,85],[785,127],[960,73]],'#e3b5b5',42,243)
ridge([[0,175],[148,106],[248,182],[320,159],[525,226],[711,152],[850,96],[960,114]],'#a699b3',33,246)
ridge([[0,75],[113,131],[202,196],[339,206],[484,244],[654,218],[825,149],[960,100]],'#737fa0',22,246)
path('M0 244H960V360H0Z','url(#water)')
for(let i=0;i<570;i++){
  const y=random()*116, x=random()*960, w=1+random()*(8+y*.3)
  path('M'+x+' '+(244+y)+'h'+w+'v.75h-'+w+'Z', Math.abs(x-490)<45+y*.38?'#ffffff':'#8093aa',.16+random()*.44)
}
ridge([[0,152],[117,201],[224,246],[352,268]],'#435b7d',16,269)
ridge([[556,260],[773,232],[960,128]],'#425777',16,261)
ridge([[604,360],[768,303],[873,266],[960,211]],'#243955',10,360)
ridge([[0,228],[101,278],[289,318],[398,358]],'#243955',11,360)
for(let i=0;i<400;i++){
  const right=i%2, x=random()*(right?245:255)
  const y=right?222+x*.57:244+x*.36, h=(1-x/300)*(random()*60+12)
  const px=right?960-x:x
  path('M'+px+' '+(y-h)+'l'+h*.19+' '+(h+8)+'h-'+h*.38+'Z','#243955')
}
for(let i=0;i<7;i++){
  const x=570+random()*98,y=50+random()*42
  path('M'+x+' '+y+'q4 -2 7 2q4 -6 9 -4q-6 1 -9 7q-3 -4 -7 -5','#43516c',.84)
}
