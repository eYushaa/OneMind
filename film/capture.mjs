// Replay an isolated local test run against the production SolidJS UI.
import {chromium} from 'playwright-core'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const shots='../brag-output/composition/assets/'
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
const page=await browser.newPage({viewport:{width:1360,height:900},deviceScaleFactor:2})
const events=JSON.parse(fs.readFileSync('events.local'))
const prompt="Build a delivery planner with route optimization and CSV export."
const providers=[['OpenAI','openai','GPT-6.3 Astra'],['NVIDIA','nvidia','Nemotron 3.5 Lightning'],['OpenRouter','openrouter','Qwen4 35B A3B'],['Ollama','ollama','Gemma 4 31B']].map(([displayName,kind,key],i)=>({id:kind,kind,displayName,enabled:true,hasCredential:true,models:[{providerId:kind,id:'m'+i,displayName:key,modelKey:key,enabled:true,supportsTools:true}]}))
const team=['Ada','Milo','Leo','Ivy'].map((name,i)=>({
  id:name,name,orchestratorModelId:'m1',providerId:providers[i].id,modelId:'m'+i,enabled:true
}))
const workspace={id:'ws',name:'Relay',rootPath:'C:\\Studio\\Relay',isActive:true,kind:'folder',trusted:true}
const chat={id:'c',title:'Relay · Route planning',workspaceId:'ws',mode:'agent',permissionProfile:'ask-before-changes',updatedAt:Date.now(),createdAt:Date.now()}
const final=events.find(e=>e.payload.type==='textDelta').payload.text
const state={list_providers:providers,discover_models:providers.flatMap(p=>p.models),list_conversations:[chat],list_workspaces:[workspace],get_active_workspace:workspace,get_settings:Object.entries({'agent.team':team,'appearance.theme':'light','onboarding.completed':true,'providers.selectedModelId':'m1','behavior.restoreLastConversation':true,'layout.inspectionPanelOpen':false}).map(([key,value])=>({key,value})),get_agent_status:{available:true},get_diagnostics:{schemaVersion:3,toolchainOk:true,tableCounts:[]},get_usage_summary:{messages:0},get_task_plan:null}
await page.addInitScript(({state,events,prompt,final})=>{
  const n=Number(location.search.slice(1))
  const done=n>=23,run=events[0].runId
  const question='Where should the driver finish?'
  const data=n?(n===1?[prompt,question]:[prompt,question,'Return to depot.',done?final:'']):[]
  const values={...state,latest_conversation_run:n?run:null,get_run:{id:run,status:done?'completed':'running',state:done?'completed':'generating'},
   list_run_events:n>=23?events.filter(e=>e.payload.type.startsWith('toolCall')||e.payload.type==='teamMessage').filter((e,i,list)=>n<30||e.payload.kind!=='chat'||list.slice(0,i).filter(a=>a.payload.kind==='chat').length<n-30):events.filter(e=>e.payload.type==='toolCallRequested'&&e.payload.arguments.task).slice(0,n-3),
   list_messages:data.map((_,i)=>({id:'msg'+i,role:i%2?'assistant':'user',modelId:i%2?'m1':null,status:i===data.length-1&&!done?'streaming':'complete',createdAt:Date.now()})),
   list_message_parts:data.map((text,i)=>({id:'pt'+i,messageId:'msg'+i,ordinal:0,partType:'text',contentJson:JSON.stringify({text})}))}
  if(n===1){
    values.get_run={id:run,status:'waiting',state:'waiting-for-input'}
    values.list_run_events=[{runId:run,sequence:1,payload:{type:'questionRequested',questionId:'session',question,options:['Return to depot.','End at the last delivery.','Let me choose.']}}]
  }
  if(n===20){
    values.get_run={id:run,status:'waiting',state:'waiting-for-approval'}
    values.list_run_events=events.slice(0,events.findIndex(e=>e.payload.type==='approvalRequested')+1)
  }
  if(n>=30)values.get_settings=[...values.get_settings.filter(s=>s.key!=='layout.inspectionPanelOpen'),{key:'layout.inspectionPanelOpen',value:true},{key:'layout.inspectionPanelTab',value:'team'},{key:'layout.inspectionPanelWidth',value:452}];
  if(!n)values.get_settings=values.get_settings.map(v=>v.key==='agent.team'?{...v,value:v.value.map((a,i)=>i===3?{...a,modelId:'m1',providerId:'nvidia'}:a)}:v)
  if(!n)values.get_settings=values.get_settings.map(v=>v.key==='providers.selectedModelId'?{...v,value:'m0'}:v)
  window.__TAURI_INTERNALS__={invoke:async (name,args)=>name==='discover_models'?state.list_providers.find(p=>p.id===args.id).models:Object.hasOwn(values,name)?values[name]:[],transformCallback:()=>1}
},{state,events,prompt,final})
await page.route('**/*',route=>{
 const path=new URL(route.request().url()).pathname
 if(['/style.css','/route.js','/dispatch.js'].includes(path))return route.fulfill({path:path.slice(1)})
 if(path==='/relay')return route.fulfill({path:'index.html'})
 if(path==='/'||/^\/assets\/[\w.-]+$/.test(path))return route.fulfill({path:'../dist'+(path==='/'?'/index.html':path)})
 return route.abort()
})
const positions={}
const snap=async(name,selectors={})=>{
 await page.waitForTimeout(250)
 positions[name]={}
 for(const [key,selector] of Object.entries(selectors)){
   const box=await page.locator(selector).first().boundingBox({timeout:2500})
   positions[name][key]=Object.fromEntries(Object.entries(box).map(([k,v])=>[k,Math.round(v)]))
 }
 await page.screenshot({path:shots+name+'.png',animations:'disabled',caret:'hide'})
}
const load=async n=>{
 await page.goto('http://localhost/?'+n)
 await page.waitForSelector('textarea',{timeout:6000})
 await page.evaluate(()=>document.fonts.ready)
 await page.waitForTimeout(420)
}
await page.clock.setFixedTime(new Date(new Date().setHours(9,30,0,0)))
await load(0)
const sel=page.locator('select[aria-label="Selected model"]')
await page.locator('.om-composer__team').filter({hasText:'0 agents'}).waitFor({timeout:4000})
await snap('studio',{choice:'.om-composer__model',input:'textarea'})
await sel.click({position:{x:10,y:6}})
await page.waitForTimeout(400)
await snap('models',{option:'.om-composer__model option:nth-child(2)'})
await page.keyboard.press('Escape')
await sel.selectOption('m1')
await page.locator('.om-composer__team').filter({hasText:'4 agents'}).waitFor({timeout:4000})
await page.getByRole('button',{name:'Manage agent team'}).click()
const roster=page.locator('dialog[open]')
const ivy=roster.locator('select[aria-label="Ivy model"]')
await snap('teamBefore',{panel:'dialog[open]',ivy:'dialog[open] select[aria-label="Ivy model"]'})
await ivy.click()
await snap('teamMenu')
await page.keyboard.press('Escape')
await ivy.selectOption('m3')
await roster.locator('.om-team__select > span').filter({hasText:'Ollama · Gemma 4 31B'}).waitFor({timeout:3000})
await snap('teamAfter',{panel:'dialog[open]',done:'dialog[open] header button'})
await roster.getByText('Done',{exact:true}).click()
const input=page.locator('textarea').first()
await input.focus()
await snap('compose')
await input.fill(prompt)
await snap('brief',{send:'.om-composer__send'})
await page.locator('.om-composer__send').click()
for(const n of [1,4,5,6,7,20,23,30,31,32,33,34]){
 await load(n)
 const name=n===1?'question':n===20?'permission':n===23?'delivered':n>=30?'room'+(n-30):'task'+(n-3)
 const selectors=n===1?{q:'.om-question',first:'.om-question button'}:n===20?{approve:'.om-approval__actions button:last-child',card:'.om-approval'}:n>=30?{panel:'.om-crew',last:'.om-crew-msg:last-of-type'}:{list:'.om-activity'}
 await snap(name,selectors)
 if(n===1)await page.locator('.om-question button').first().click()
 if(n===20){
   const card=page.locator('.om-approval').first()
   assert.match(await card.innerText(),/Create index.html/)
   assert(positions.permission.card.height<100)
   const summary=card.locator('.om-approval__summary')
   await summary.click()
   assert.match(await card.locator('pre').innerText(),/Morning run/)
   await card.getByText('Modify',{exact:true}).click()
   await card.locator('textarea').fill('[]')
   await card.getByText('Apply & allow',{exact:true}).click()
   await card.locator('.om-approval__error').waitFor({timeout:2000})
   await card.getByText('Cancel',{exact:true}).click()
   await summary.click()
   await card.getByText('Allow once',{exact:true}).click()
 }
}
await page.goto('http://localhost/relay')
const metric=()=>page.locator('#metrics b').first().innerText()
assert.equal(await metric(),'32.9 km')
await snap('relay',{go:'#optimize',stop:'#stops button:nth-child(4)'})
await page.locator('#optimize').click()
assert.equal(await metric(),'21.7 km')
await snap('fast',{save:'#save'})
const download=page.waitForEvent('download',{timeout:3000})
await page.locator('#save').click()
const csv=await download
assert.equal(csv.suggestedFilename(),'morning-run.csv')
assert.match(fs.readFileSync(await csv.path(),'utf8'),/Depot,09:00\nCivic Hall/)
await page.locator('#stops button').nth(3).click()
await snap('changed')
await page.locator('#optimize').click()
await snap('revised')
await page.locator('#reset').click()
assert.equal(await metric(),'32.9 km')
fs.writeFileSync('positions.local',JSON.stringify(positions))
console.log(positions)
}finally{await browser.close()}
