// Replay an isolated local test run against the production SolidJS UI.
import {chromium} from 'playwright-core'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const shots='../brag-output/composition/assets/'
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
const page=await browser.newPage({viewport:{width:1360,height:900},deviceScaleFactor:2})
const events=JSON.parse(fs.readFileSync('events.local'))
const prompt="Build a concert site with seat selection and live pricing."
const providers=[['OpenAI','openai','GPT-6.3 Astra'],['NVIDIA','nvidia','Nemotron 3.5 Lightning'],['OpenRouter','openrouter','Qwen4 35B A3B'],['Ollama','ollama','Gemma 4 31B']].map(([displayName,kind,key],i)=>({id:kind,kind,displayName,enabled:true,hasCredential:true,models:[{providerId:kind,id:'m'+i,displayName:key,modelKey:key,enabled:true,supportsTools:true}]}))
const team=['Ada','Milo','Leo','Ivy','Finn','Zoe'].map((name,i)=>({
  id:name,name,providerId:i<4?'nvidia':'openai',modelId:i<4?'m1':'m0',enabled:true
}))
const workspace={id:'ws',name:'Echo',rootPath:'C:\\Studio\\Echo',isActive:true,kind:'folder',trusted:true}
const chat={id:'c',title:'Echo · Concert tickets',workspaceId:'ws',mode:'agent',permissionProfile:'ask-before-changes',updatedAt:Date.now(),createdAt:Date.now()}
const final=events.find(e=>e.payload.type==='textDelta').payload.text
const state={list_providers:providers,discover_models:providers.flatMap(p=>p.models),list_conversations:[chat],list_workspaces:[workspace],get_active_workspace:workspace,get_settings:Object.entries({'agent.team':team,'appearance.theme':'light','onboarding.completed':true,'providers.selectedModelId':'m1','behavior.restoreLastConversation':true,'layout.inspectionPanelOpen':false}).map(([key,value])=>({key,value})),get_agent_status:{available:true},get_diagnostics:{schemaVersion:3,toolchainOk:true,tableCounts:[]},get_usage_summary:{messages:0},get_task_plan:null}
await page.addInitScript(({state,events,prompt,final})=>{
  const n=Number(location.search.slice(1))
  const done=n>=23,run=events[0].runId
  const question='How should we price the tickets?'
  const data=n?(n===1?[prompt,question]:[prompt,question,'One price, $48 per seat.',done?final:'']):[]
  const values={...state,latest_conversation_run:n?run:null,get_run:{id:run,status:done?'completed':'running',state:done?'completed':'generating'},
   list_run_events:n>=23?events.filter(e=>e.payload.type.startsWith('toolCall')||e.payload.type==='teamMessage').filter((e,i,list)=>n<30||e.payload.kind!=='chat'||list.slice(0,i).filter(a=>a.payload.kind==='chat').length<n-30):events.filter(e=>e.payload.type==='toolCallRequested'&&e.payload.arguments.task).slice(0,n-3),
   list_messages:data.map((_,i)=>({id:'msg'+i,role:i%2?'assistant':'user',modelId:i%2?'m1':null,status:i===data.length-1&&!done?'streaming':'complete',createdAt:Date.now()})),
   list_message_parts:data.map((text,i)=>({id:'pt'+i,messageId:'msg'+i,ordinal:0,partType:'text',contentJson:JSON.stringify({text})}))}
  if(n===1){
    values.get_run={id:run,status:'waiting',state:'waiting-for-input'}
    values.list_run_events=[{runId:run,sequence:1,payload:{type:'questionRequested',questionId:'session',question,options:['One price, $48 per seat.','Different prices by row.','Let me choose.']}}]
  }
  if(n===20){
    values.get_run={id:run,status:'waiting',state:'waiting-for-approval'}
    values.list_run_events=events.slice(0,events.findIndex(e=>e.payload.type==='approvalRequested')+1)
  }
  if(n>=30)values.get_settings=[...values.get_settings.filter(s=>s.key!=='layout.inspectionPanelOpen'),{key:'layout.inspectionPanelOpen',value:true},{key:'layout.inspectionPanelTab',value:'team'},{key:'layout.inspectionPanelWidth',value:452}];
  if(!n)values.get_settings=values.get_settings.map(v=>v.key==='providers.selectedModelId'?{...v,value:'m0'}:v)
  window.__TAURI_INTERNALS__={invoke:async (name,args)=>name==='discover_models'?state.list_providers.find(p=>p.id===args.id).models:Object.hasOwn(values,name)?values[name]:[],transformCallback:()=>1}
},{state,events,prompt,final})
await page.route('**/*',route=>{
 const path=new URL(route.request().url()).pathname
 if(['/style.css','/pricing.js','/seats.js'].includes(path))return route.fulfill({path:path.slice(1)})
 if(path==='/echo')return route.fulfill({path:'index.html'})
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
await page.locator('.om-composer__team').filter({hasText:'2 agents'}).waitFor({timeout:4000})
await snap('studio',{choice:'.om-composer__model',input:'textarea'})
await sel.click()
await page.waitForTimeout(400)
await snap('models',{option:'.om-composer__model option:nth-child(2)'})
await page.keyboard.press('Escape')
await sel.selectOption('m1')
await page.locator('.om-composer__team').filter({hasText:'4 agents'}).waitFor({timeout:4000})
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
   assert.match(await card.locator('pre').innerText(),/Solar Drift/)
   await card.getByText('Modify',{exact:true}).click()
   await card.locator('textarea').fill('[]')
   await card.getByText('Apply & allow',{exact:true}).click()
   await card.locator('.om-approval__error').waitFor({timeout:2000})
   await card.getByText('Cancel',{exact:true}).click()
   await summary.click()
   await card.getByText('Allow once',{exact:true}).click()
 }
}
await page.goto('http://localhost/echo')
const seat=id=>page.locator('button[aria-label="'+id+'"]')
const total=async value=>assert.equal(await page.locator('output').innerText(),value)
const preview=page.locator('#preview')
assert(await seat('A1').isDisabled())
assert(await preview.isDisabled())
await snap('echo',{first:'[aria-label="B5"]',second:'[aria-label="B6"]',preview:'#preview',poster:'article'})
await seat('B5').click()
await total('$48')
await snap('one')
await seat('B6').click()
await total('$96')
await snap('two')
await preview.click()
assert.match(await page.locator('h3').innerText(),/B5.*B6.*\$96/)
await snap('ticket')
await page.locator('#back').click()
await seat('B6').click()
await total('$48')
await seat('B5').click()
await total('$0')
assert(await preview.isDisabled())
fs.writeFileSync('positions.local',JSON.stringify(positions))
console.log(positions)
}finally{await browser.close()}
