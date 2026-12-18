// Replay an isolated local test run against the production SolidJS UI.
import {chromium} from 'playwright-core'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const shots='../brag-output/composition/assets/'
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
const page=await browser.newPage({viewport:{width:1200,height:760},deviceScaleFactor:2})
const events=JSON.parse(fs.readFileSync('events.local'))
const prompt="Build a 25-minute focus timer with a progress ring, pause and reset."
const providers=[['OpenAI','openai','GPT-4o'],['NVIDIA','nvidia','Nemotron'],['OpenRouter','openrouter','DeepSeek V3'],['Ollama','ollama','Qwen Coder']].map(([displayName,kind,key],i)=>({id:kind,kind,displayName,enabled:true,hasCredential:true,models:[{providerId:kind,id:'m'+i,displayName:key,modelKey:key,enabled:true,supportsTools:true}]}))
const workspace={id:'ws',name:'Still',rootPath:'C:\\Projects\\Still',isActive:true,kind:'folder',trusted:true}
const chat={id:'c',title:'Focus timer',workspaceId:'ws',mode:'agent',permissionProfile:'ask-before-changes',updatedAt:Date.now(),createdAt:Date.now()}
const final=events.find(e=>e.payload.type==='textDelta').payload.text
const state={list_providers:providers,discover_models:providers.flatMap(p=>p.models),list_conversations:[chat],list_workspaces:[workspace],get_active_workspace:workspace,get_settings:Object.entries({'appearance.theme':'light','onboarding.completed':true,'providers.selectedModelId':'m1','behavior.restoreLastConversation':true,'layout.inspectionPanelOpen':false}).map(([key,value])=>({key,value})),get_agent_status:{available:true},get_diagnostics:{schemaVersion:3,toolchainOk:true,tableCounts:[]},get_usage_summary:{messages:0},get_task_plan:null}
await page.addInitScript(({state,events,prompt,final})=>{
  const n=Number(location.search.slice(1))
  const done=n>=23,run=events[0].runId
  const data=n?[prompt,done?final:'']:[]
  const values={...state,latest_conversation_run:n?run:null,get_run:{id:run,status:done?'completed':'running',state:done?'completed':'generating'},
   list_run_events:n>=23?events.filter(e=>e.payload.type.startsWith('toolCall')||e.payload.type==='teamMessage').filter((e,i,list)=>n<30||e.payload.kind!=='chat'||list.slice(0,i).filter(a=>a.payload.kind==='chat').length<n-30):events.filter(e=>e.payload.type==='toolCallRequested'&&e.payload.arguments.task).slice(0,n-3),
   list_messages:data.map((_,i)=>({id:'msg'+i,role:i?'assistant':'user',modelId:i?'m1':null,status:i&&!done?'streaming':'complete',createdAt:Date.now()})),
   list_message_parts:data.map((text,i)=>({id:'pt'+i,messageId:'msg'+i,ordinal:0,partType:'text',contentJson:JSON.stringify({text})}))}
  if(n>=30)values.get_settings=[...values.get_settings.filter(s=>s.key!=='layout.inspectionPanelOpen'),{key:'layout.inspectionPanelOpen',value:true},{key:'layout.inspectionPanelTab',value:'team'},{key:'layout.inspectionPanelWidth',value:410}];
  if(!n)values.get_settings=values.get_settings.map(v=>v.key==='providers.selectedModelId'?{...v,value:'m0'}:v)
  window.__TAURI_INTERNALS__={invoke:async (name,args)=>name==='discover_models'?state.list_providers.find(p=>p.id===args.id).models:Object.hasOwn(values,name)?values[name]:[],transformCallback:()=>1}
},{state,events,prompt,final})
await page.route('**/*',route=>{
 const path=new URL(route.request().url()).pathname
 if(['/style.css','/timer.js','/controls.js'].includes(path))return route.fulfill({path:path.slice(1)})
 if(path==='/timer')return route.fulfill({path:'index.html'})
 if(path==='/'||/^\/assets\/[\w.-]+$/.test(path))return route.fulfill({path:'../dist'+(path==='/'?'/index.html':path)})
 return route.abort()
})
const snap=async name=>{await page.waitForTimeout(220);await page.screenshot({path:shots+name+'.png',animations:'disabled',caret:'hide'})}
const load=async n=>{await page.goto('http://localhost/?'+n);await page.waitForSelector('textarea',{timeout:4500});await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(350)}
await page.clock.setFixedTime(new Date(new Date().setHours(10,0,0,0)))
await load(0)
await snap('home')
const sel=page.locator('select[aria-label="Selected model"]')
console.log('model',await sel.boundingBox())
await sel.click({timeout:3000})
await page.waitForTimeout(350);await snap('picker')
console.log('option',await sel.locator('option').nth(1).boundingBox())
await page.keyboard.press('Escape')
await sel.selectOption('m1')
await snap('selected')
const input=page.locator('textarea').first()
await input.fill(prompt)
console.log('input',await input.boundingBox(),'send',await page.locator('.om-composer__send').boundingBox())
await snap('prompt')
await page.locator('.om-composer__send').click()
for(const n of [4,5,6,7,23,30,31,32,33,34]){
 if(n===30)await page.setViewportSize({width:1200,height:890})
 await load(n);await snap('run'+n)
 if(n===34)console.log('crew',await page.locator('.om-crew').boundingBox({timeout:2000}));if(n===7)console.log('agents',await page.locator('.om-activity').boundingBox())
}
await page.setViewportSize({width:1200,height:760})
await page.clock.install({time:new Date()})
await page.goto('http://localhost/timer')
await snap('timer')
const start=page.getByRole('button',{name:'Start'})
console.log('start',await start.boundingBox())
await start.click()
await snap('go')
for(const [time,name] of [['24:59','tick'],['24:58','tock']]){
 await page.getByText(time).waitFor({timeout:2200});await snap(name)
}
await page.getByText('Pause').click()
let paused=await page.locator('output').textContent()
await page.waitForTimeout(1100)
assert.equal(await page.locator('output').textContent(),paused)
await page.getByText('Reset').click()
assert.equal(await page.locator('output').textContent(),'25:00')
}finally{await browser.close()}
