// Runs the production build of the City Map against the real service. Drawing is stubbed.
import test,{after,before} from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {runInNewContext} from 'node:vm'
import {JSDOM,VirtualConsole} from 'jsdom'
import {build} from 'vite'
import {demoConfig,threadId,writeLogs} from '../server/demo/fixtures.ts'
import {createCity,listen} from '../server/app.ts'

const wait=setTimeout
const serviceFetch=fetch
/** Object, Infinity and everything else that is not specific to a page. */
const language=new Set(runInNewContext('Object.getOwnPropertyNames(globalThis)'))
let dist

before(async()=>{
  dist=mkdtempSync(join(tmpdir(),'city-built-'))
  await build({configFile:fileURLToPath(new URL('../vite.config.ts',import.meta.url)),logLevel:'error',build:{outDir:dist}})
})
after(()=>rmSync(dist,{recursive:true,force:true}))

/** jsdom does not run module scripts, so Node runs them with the globals of the page. */
function installGlobals(window){
  const saved=new Map()
  // Node's own event and abort classes do not work with the elements of jsdom.
  const names=new Set([...Object.getOwnPropertyNames(window),'addEventListener','removeEventListener','dispatchEvent'])
  for(const name of names){
    const own=Object.getOwnPropertyDescriptor(globalThis,name)
    // jsdom itself uses Node's clock, timers and similar functions.
    if(language.has(name)||name==='performance'||name!=='fetch'&&/^[a-z]/.test(name)&&typeof own?.value==='function')continue
    saved.set(name,own)
    const value=window[name]
    const bound=typeof value==='function'&&!value.prototype?value.bind(window):undefined
    Object.defineProperty(globalThis,name,{configurable:true,get:()=>bound??window[name],set:next=>{window[name]=next}})
  }
  // The page ends with its test, and so does its polling.
  const timers=new Set()
  globalThis.setTimeout=(...args)=>{
    const timer=wait(...args)
    timers.add(timer)
    return timer
  }
  return ()=>{
    globalThis.setTimeout=wait
    timers.forEach(clearTimeout)
    for(const [name,descriptor] of saved){
      if(descriptor)Object.defineProperty(globalThis,name,descriptor)
      else delete globalThis[name]
    }
  }
}

async function open(t,demo,link='#Codex-'+threadId('Codex',1)){
  const home=mkdtempSync(join(tmpdir(),'city-page-'))
  writeLogs(home,{now:Date.now()})
  const calls=[],errors=[]
  let closed=false
  const city=createCity({config:demoConfig(),home,demo,dist,verify:()=>false,
    run:async program=>{calls.push(program);return {ok:true,stdout:'',stderr:''}}})
  const origin='http://localhost:'+await listen(city,0)
  const virtualConsole=new VirtualConsole().on('jsdomError',error=>errors.push(error.message))
  const dom=await JSDOM.fromURL(origin+'/'+link,{pretendToBeVisual:true,virtualConsole,beforeParse(window){
    const context=new Proxy({},{get:()=>()=>{},set:()=>true})
    window.HTMLCanvasElement.prototype.getContext=()=>context
    window.HTMLCanvasElement.prototype.toDataURL=()=>'data:,'
    window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
    window.HTMLDialogElement.prototype.close=function(){this.open=false}
    window.matchMedia=()=>Object.assign(new window.EventTarget(),{matches:true})
    window.fetch=async(path,{headers,method,body})=>{
      const answer=await serviceFetch(origin+path,{method,body,
        headers:{...headers,...method&&{origin,'sec-fetch-site':'same-origin'}}}).catch(()=>{})
      // A page that is gone does not hear back.
      return closed||!answer?new Promise(()=>{}):answer
    }
  }})
  const {window}=dom,{document}=window
  const entry=document.querySelector('script[type=module]').getAttribute('src')
  // A copy, because Node runs each module file only once.
  const copy=mkdtempSync(join(tmpdir(),'city-run-'))
  cpSync(dist,copy,{recursive:true})
  writeFileSync(join(copy,'package.json'),'{"type":"module"}')
  const restoreGlobals=installGlobals(window)
  t.after(()=>{
    closed=true
    window.close()
    restoreGlobals()
    city.close()
    city.closeAllConnections()
    for(const dir of [home,copy])rmSync(dir,{recursive:true,force:true})
  })
  await import(pathToFileURL(join(copy,entry)).href)

  const until=async check=>{
    for(let i=0;i<300;i++){
      const value=check()
      if(value)return value
      await new Promise(resolve=>wait(resolve,10))
    }
    assert.fail('Timed out waiting for '+check+'\n'+errors.join('\n'))
  }
  const $=selector=>document.querySelector(selector)
  const type=text=>{
    const input=$('.composer textarea')
    input.value=text
    input.dispatchEvent(new window.Event('input'))
  }
  const reply=async()=>{
    const composer=$('.composer'),input=composer.querySelector('textarea')
    type('Hello')
    composer.querySelector('button').click()
    await until(()=>!input.readOnly&&!input.value)
    return composer.querySelector('small').textContent
  }
  if(link)await until(()=>$('.composer'))
  return {window,document,$,until,type,reply,calls,errors}
}

test('the live city opens a linked session, replies and closes its help without inline handlers',async t=>{
  const {document,$,reply,calls,errors}=await open(t,false)
  assert.equal($('#demo').hidden,true)
  assert.match($('.session-actions a').href,/^codex:/)
  assert.match($('.session-actions').textContent,/Copy resume command/)
  assert.equal($('.composer button').textContent,'Send')
  assert.match(await reply(),/^Queued in Codex/)
  assert.deepEqual(calls,['codex'])
  const dialog=$('dialog')
  const buttons=dialog.querySelectorAll('button')
  assert.equal(buttons.length,2)
  for(const button of buttons){
    $('[aria-label="City help"]').click()
    assert.equal(dialog.open,true)
    button.click()
    assert.equal(dialog.open,false)
  }
  // The policy would block inline scripts, handlers and style attributes in markup.
  assert.equal(document.querySelector('script:not([src]),style,iframe'),null)
  for(const element of document.querySelectorAll('*'))
    for(const name of element.getAttributeNames())assert.doesNotMatch(name,/^on/)
  assert.doesNotMatch(document.body.textContent,/Concepts|98/)
  assert.equal(document.querySelector('[href*=concepts]'),null)
  assert.deepEqual([...document.querySelectorAll('header nav a')].map(a=>a.getAttribute('href')),
    ['/desk.html','/desk.html#briefing','/district.html'])
  assert.deepEqual(errors,[])
})

test('the demo city is marked and offers nothing that leads to a real agent',async t=>{
  const {document,$,until,reply,calls,errors}=await open(t,true)
  assert.equal($('#demo').hidden,false)
  await until(()=>/^Demo/.test($('#clock').textContent))
  assert.equal(document.querySelector('a[href^="codex:"]'),null)
  assert.doesNotMatch($('aside').textContent,/resume|Queued|Remote Control/i)
  assert.equal($('.composer button').textContent,'Simulate')
  assert.equal(await reply(),'Simulated. Nothing was sent to an agent.')
  assert.deepEqual(calls,[])
  assert.deepEqual(errors,[])
})

test('a minimized inspector waits in the bottom bar with its draft',async t=>{
  const {window,document,$,type,errors}=await open(t,true)
  const link=window.location.hash,restore=$('#panel-restore'),panel=$('#panel')
  assert.equal(link,'#Codex-'+threadId('Codex',1))
  assert.equal(restore.hidden,true)
  type('Half a thought')
  $('[aria-label="Minimize inspector"]').click()
  assert.ok(panel.hasAttribute('data-minimized'))
  assert.equal(restore.hidden,false)
  assert.equal(restore.textContent,$('#panel h2').textContent)
  assert.equal(document.activeElement,restore)
  assert.equal(window.location.hash,link)
  // Nothing typed or read reaches the address or storage.
  assert.doesNotMatch(window.location.href,/thought/)
  assert.equal(window.localStorage.length+window.sessionStorage.length,0)

  restore.click()
  assert.ok(!panel.hasAttribute('data-minimized'))
  assert.equal(restore.hidden,true)
  assert.equal($('.composer textarea').value,'Half a thought')
  assert.equal(document.activeElement,panel)

  $('[aria-label="Close and return to city"]').click()
  assert.equal(panel.hidden,true)
  assert.equal(restore.hidden,true)
  assert.equal(window.location.hash,'')
  assert.deepEqual(errors,[])
})
