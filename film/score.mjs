// Original score plus locally licensed Foley. Only the finished film is distributed.
import {existsSync,readdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
const sr=48000,N=73*sr,L=new Float32Array(N),R=new Float32Array(N)
const base=process.env.ONEMIND_SFX,brag=process.env.BRAG_ASSETS||'.brag/skills/brag/assets'
const paths=base&&existsSync(base)?readdirSync(base,{recursive:true}):[]
let seed=27
const rnd=()=>(seed=seed*16807%2147483647)/2147483647
const sin=Math.sin,pi=Math.PI
function mix(n,v,pan){
  if(n<0||n>=N)return
  L[n]+=v*(1-pan*.63);R[n]+=v*(1+pan*.63)
}
// A light, syncopated electric piano trio in G major, 100 bpm.
function note(t,p,len,vol,pan=0,bass=false){
 const freq=440*2**((p-69)/12),i=Math.round(t*sr)
 for(let j=0;j<len*sr;j++){
   const x=j/sr,a=2*pi*freq*x
   const env=(1-Math.exp(-x/(bass?.016:.011)))*Math.exp(-x*(bass?2.3:1.63))*Math.min(1,(len-x)*8)
   const tone=sin(a+.27*sin(2*a)*Math.exp(-9*x))+.21*sin(2*a)*Math.exp(-3*x)+.11*sin(a*1.003)
   const v=vol*env*tone
   mix(i+j,v,pan)
   if(!bass){mix(i+j+4123,v*.087,-pan);mix(i+j+14840,v*.067,pan)}
 }
}
function brush(t,amp,kick){
 let prev=0
 for(let j=0;j<sr*.21;j++){
   const x=j/sr,n=rnd()-.5
   const wave=kick?sin(2*pi*(60*x+.86*(1-Math.exp(-54*x)))):n-prev
   mix(Math.round(t*sr)+j,wave*amp*Math.exp(-(kick?23:38)*x)*Math.min(1,x*280),kick?0:.33)
   prev=n
 }
}
const harmony=[[43,59,62,64,69],[40,55,59,62,66],[36,55,59,62,64],[38,54,57,62,64],[45,55,60,64,67],[43,57,59,62,67]]
const tune=[[0,74],[1.5,71],[2,69],[3.5,67],[5,69],[6,71],[8.5,76],[9.5,74],[11,71],[12.5,69],[14,67]]
for(let b=0;b<30;b++){
 const t=b*2.4+.15,last=b===29
 const [root,...chord]=harmony[[0,2,0,3,0,1,2,3,5,2,4,3,0,1,2,3,0,2,4,3,0,1,2,3,5,2,4,3,3,0][b]]
 const groove=b>=3&&b<28,level=b>=18&&b<25?.68:1
 note(t,root,last?3:1.12,.086*level,0,true)
 if(groove)note(t+1.48,root+7,.7,.056*level,0,true)
 for(const beat of last?[0]:b%2?[0,1.5,3.5]:[0,2.5]){
   chord.forEach((key,i)=>note(t+beat*.6+i*.016,key,last?3:beat===0?1.46:.66,(beat===0?.035:.021)*level,(i-1.5)*.33))
 }
 if(groove){
   for(const k of [0,2.5])brush(t+k*.6,.055*level,true)
   for(const k of [.55,1,1.55,2.55,3,3.55])brush(t+k*.6,(k%1?.014:.031)*level,false)
 }
 if([0,8,12,24].includes(b))for(const [beat,pitch] of tune)note(t+beat*.6,pitch,1.14,.038,.18)
 if(last)note(t+.06,79,2.85,.027,.2)
}
const clips=new Map()
function sample(name,file,limit=3){
 if(!file||!existsSync(file))return
 const data=execFileSync(ffmpeg.path,['-v','error','-i',file,'-t',String(limit),'-ar','48000','-ac','1','-f','f32le','pipe:1'],{maxBuffer:4000000})
 const a=new Float32Array(data.buffer,data.byteOffset,data.length/4)
 let peak=0
 for(const v of a)peak=Math.max(peak,Math.abs(v))
 const start=Math.max(0,a.findIndex(v=>Math.abs(v)>peak*.035)-200)
 clips.set(name,a.slice(start).map(v=>v/(peak||1)))
}
for(const [name,match] of Object.entries({sweep:'Woosh Sweep Slide',space:'Typewriter Space Key',chime:'Kalimba 3 Up',tick:'CLOCKTick_Crooked'})){
 const p=paths.find(f=>f.includes(match))
 if(p)sample(name,join(base,p),name==='tick'?7:3)
}
for(let i=1;i<=24;i++)sample(i,join(brag,'sfx','keyboard','keypress-'+String(i).padStart(3,'0')+'.wav'))
sample('click',join(brag,'sfx','ui','mouseclick1.ogg'))
function cue(k,t,vol=.2,speed=1,pan=0,len=5){
 const a=clips.get(k)
 if(!a){if(typeof k==='number'||k==='click')note(t,90,.065,.077,pan);return}
 const size=Math.min(a.length/speed,len*sr)
 for(let j=0;j<size;j++)mix(Math.round(t*sr)+j,a[Math.floor(j*speed)]*vol*Math.min(1,(size-j)/1500),pan)
}
cue('tick',0,.22,1,0,3.7)
for(const t of [4.16,6.92,11.74,16.32,20.72,25.74,33.12,36.78,44.32,60.42,68.95])cue('sweep',t-.12,.148,.85+rnd()*.38,rnd()-.5)
for(const t of [9.48,11.36,16.12,20.35,36.55,61.7,64.09,64.7,65.4])cue('click',t,.36,.94+rnd()*.16)
for(let i=0;i<43;i++)cue(1+Math.floor(rnd()*24),12.82+i*.059,.185+rnd()*.14,1+rnd()*.07,(rnd()-.5)*.42)
for(let i=0;i<132;i++)cue(1+Math.floor(rnd()*24),26.8+i*.042+.017*rnd(),.07+rnd()*.095,.92+rnd()*.18,(i%4-1.5)*.46)
for(const t of [16.12,32.49,36.55])cue('space',t,.21,1.32,0,.25)
for(const [i,t] of [22,22.63,23.26,23.89,38.47,39.86,41.4,42.87].entries())cue('chime',t,.14,[.78,.9,1.05,1.2][i%4],(i%4-1.5)*.2)
cue('tick',61.68,.21,1,0,2.4)
for(const [t,count] of [[47.11,64],[56.28,19]])for(let i=0;i<count;i++)cue(1+Math.floor(rnd()*24),t+i*.063,.09+rnd()*.04,1,t<50?-.44:.44)
cue('click',51.71,.17)
cue('sweep',55.4,.095,1.17)
cue('chime',57.97,.095,1.05)
const data=Buffer.alloc(44+4*N)
data.write('RIFF');data.writeUInt32LE(data.length-8,4);data.write('WAVEfmt ',8);data.writeUInt32LE(16,16)
data.writeUInt16LE(1,20);data.writeUInt16LE(2,22);data.writeUInt32LE(sr,24);data.writeUInt32LE(sr*4,28)
data.writeUInt16LE(4,32);data.writeUInt16LE(16,34);data.write('data',36);data.writeUInt32LE(4*N,40)
for(let n=0;n<N;n++){
 const gain=24000*Math.min(1,n/900,(N-n)/72000)
 data.writeInt16LE(Math.round(gain*Math.tanh(1.6*L[n])),44+n*4)
 data.writeInt16LE(Math.round(gain*Math.tanh(1.6*R[n])),46+n*4)
}
console.log('Samples mixed',clips.size,[...clips.keys()].filter(x=>typeof x==='string'))
writeFileSync('../brag-output/composition/assets/mix.wav',data)
