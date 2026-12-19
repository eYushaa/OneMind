// Build the local project with npm run build, then run the desktop demo and capture.mjs first.
import {spawnSync} from 'node:child_process'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import ffprobe from '@ffprobe-installer/ffprobe'
import path from 'node:path'
import './score.mjs'
const env={...process.env,PATH:[path.dirname(ffmpeg.path),path.dirname(ffprobe.path),process.env.PATH].join(path.delimiter)}
const run=(cmd,args)=>{
 const r=spawnSync(cmd,args,{env,cwd:'../brag-output/composition',stdio:'inherit'})
 if(r.status!==0)throw r.error??new Error(cmd+' failed')
}
const hf=(...args)=>run(process.execPath,[path.resolve('node_modules/hyperframes/bin/hyperframes.mjs'),...args])
hf('check')
hf('render','--quality','delivery','--fps','30','--workers','3','-o','../../film/master.mp4')
run(ffmpeg.path,['-v','error','-y','-i','../../film/master.mp4','-c:v','libx264','-crf','20','-pix_fmt','yuv420p','-af','alimiter=limit=0.38:level=false:attack=3:release=65','-c:a','aac','-b:a','160k','-movflags','+faststart','../OneMind.mp4'])
run(ffmpeg.path,['-y','-ss','2.20','-i','../OneMind.mp4','-frames:v','1','-q:v','2','../brag.jpg'])
