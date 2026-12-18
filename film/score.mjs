import {writeFileSync} from 'node:fs'
const sr=48000, samples=36*sr, buf=new Float32Array(samples)
let seed=21
const pi=Math.PI, sin=Math.sin
function tone(start,f,length,gain,attack=.012,noise=false){
  for(let i=0,j=Math.round(start*sr);i<length*sr&&j+i<samples;i++){
    const t=i/sr,a=t*2*pi*f
    const s=noise?((seed=seed*16807%2147483647)/1073741824-1)*.5+sin(a)*.5:
      sin(a)+.29*sin(2.002*a)+.1*sin(3*a+sin(t*5))
    buf[j+i]+=s*gain*(1-Math.exp(-t/attack))*Math.exp(-3.6*t/length)*Math.min(1,(length-t)*20)
  }
}
const chords=[[146.83,220,277.18,329.63],[110,164.81,220,277.18],[123.47,185,220,293.66],[98,146.83,220,246.94],[110,164.81,246.94,329.63],[146.83,220,277.18,369.99]]
for(const [i,start] of [0,3.65,8.6,12.1,16,19.4,23.5,28,33.3].entries()){
  let notes=chords[[0,1,2,3,4,0,2,1,5][i]]
  notes.forEach((f,k)=>tone(start+k*.058,f,6,.105,.145))
  tone(start,notes[0]/2,3,.23,.04)
  for(let j=0;j<8;j++){
    if(i===8&&j>3)break
    tone(start+j*.5,notes[[0,2,3,1,2,3,1,2][j]]*2,1.7,j%2?.045:.085)
    if(i>0&&i<8)tone(start+j*.5,65,.24,.17)
  }
}
for(let j=0;j<40;j++)tone(6.73+j*.032,800+j%7*64,.05,.065,.001,true)
for(let j=0;j<4;j++)tone(9+j*.55,[440,554,660,880][j],.55,.09)
for(let t of [4.35,5.76,8.34,12.4,30.22]){tone(t,1250,.11,.19,.001,true);tone(t+.06,880,.52,.075)}
for(let i=0;i<102;i++)tone(12.8+i*.04,740+36*(i%9),.046,.029,.001,true)
for(let t of [19.35,21.15,23.5,25.58]){tone(t,740,.3,.07);tone(t+.07,988,.36,.055)}
const wav=Buffer.alloc(44+samples*2)
wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16)
wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(sr,24);wav.writeUInt32LE(sr*2,28)
wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(samples*2,40)
buf.forEach((v,i)=>wav.writeInt16LE(Math.round(31500*Math.tanh(1.6*v)*Math.min(1,(samples-i)/sr)),44+2*i))
writeFileSync('../brag-output/composition/assets/score.wav',wav)
