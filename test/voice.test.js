import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {setImmediate as tick} from 'node:timers/promises'

const source=readFileSync(new URL('../web/public/assets/voice.js',import.meta.url),'utf8')
function harness(){
  const events={},requests=[]
  const on=(name,fn)=>{events[name]=fn}
  const element=()=>({setAttribute(){},before(){},append(){},getContext(){return {}}})
  const track={stop(){this.stopped=true}}
  const stream={getTracks:()=>[track],getAudioTracks:()=>[track]}
  const mediaDevices={getUserMedia:async()=>stream}
  class AudioContext {
    async resume(){}
    async close(){this.state='closed'}
    createAnalyser(){return {}}
    createMediaStreamSource(){return {connect(){}}}
    async decodeAudioData(){return {getChannelData:()=>Float32Array.of(-1,0,.5)}}
  }
  class MediaRecorder {
    start(interval){this.state='recording';browser.chunk=()=>this.ondataavailable({data:new Blob(['preview'])});browser.interval=interval}
    stop(){this.state='inactive';this.ondataavailable({data:new Blob(['test'])});queueMicrotask(()=>this.onstop())}
  }
  const browser={addEventListener:on,MediaRecorder,AudioContext,OfflineAudioContext:AudioContext,
    voiceAvailable:true,navigator:{mediaDevices},document:{createElement:element,addEventListener:on},
    requestAnimationFrame(){},cancelAnimationFrame(){},performance,AbortController,AbortSignal,Blob,
    setTimeout,clearTimeout,fetch:async(url,options)=>{
      requests.push({url,...options})
      return {ok:true,json:async()=>({text:'run tests'})}
    }}
  browser.window=browser
  const voice=runInNewContext(source+'\ndictation',browser)
  const input={value:'Please now',selectionStart:6,selectionEnd:6,maxLength:8000,
    setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end},
    setRangeText(text,start,end){this.value=this.value.slice(0,start)+text+this.value.slice(end)}}
  const view={box:element(),send:element(),status:element(),input,token:'ok',paint(){voice.paint(view,view.feedback||'Ready')}}
  voice.attach(view)
  const start=()=>events.keydown({target:{closest:()=>view.box},ctrlKey:true,shiftKey:true,code:'Space',preventDefault(){}})
  const release=()=>events.keyup({code:'Space'})
  const escape=()=>events.keydown({key:'Escape',preventDefault(){},stopImmediatePropagation(){}})
  return {start,release,escape,events,voice,browser,view,input,track,requests,mediaDevices,stream}
}

test('push-to-talk shows the waveform, then inserts at the cursor without sending',async()=>{
  const {start,release,view,input,requests,track}=harness()
  start()
  await tick()
  assert.equal(view.wave.hidden,false)
  assert.equal(input.readOnly,true)
  assert.equal(view.send.textContent,'Cancel')
  release()
  await tick()
  assert.equal(track.stopped,true)
  assert.equal(view.wave.hidden,true)
  assert.equal(input.readOnly,false)
  assert.equal(input.value,'Please run tests now')
  assert.deepEqual(requests.map(r=>r.url),['/api/transcribe'])
  assert.deepEqual([...requests[0].body],[-32767,0,16384])
})
test('a tap keeps recording, Escape discards all audio and leaves the draft intact',async()=>{
  const {events,escape,view,track,requests,input}=harness()
  view.mic.onpointerdown({button:0,isPrimary:true,pointerId:1})
  events.pointerup({pointerId:1})
  await tick()
  assert.equal(view.wave.hidden,false)
  escape()
  await tick()
  assert.equal(track.stopped,true)
  assert.equal(requests.length,0)
  assert.equal(input.value,'Please now')
})
test('releasing during the permission prompt stops late microphone streams',async()=>{
  const {start,release,mediaDevices,stream,track,requests}=harness()
  const deferred=Promise.withResolvers()
  mediaDevices.getUserMedia=()=>deferred.promise
  start()
  release()
  deferred.resolve(stream)
  await tick()
  assert.equal(track.stopped,true)
  assert.equal(requests.length,0)
})
test('switching sessions during transcription cancels and ignores late results',async()=>{
  const {start,release,voice,browser,input}=harness()
  const deferred=Promise.withResolvers()
  let signal
  browser.fetch=(url,opts)=>{signal=opts.signal;return deferred.promise}
  start()
  await tick()
  release()
  await tick()
  voice.cancel()
  assert.equal(signal.aborted,true)
  deferred.resolve({ok:true,json:async()=>({text:'wrong session'})})
  await tick()
  assert.equal(input.value,'Please now')
})
test('holding the mic through a refresh stops on pointer release',async()=>{
  const {view,browser,events,input,requests}=harness()
  let clock=0
  browser.performance={now:()=>clock}
  view.mic.onpointerdown({button:0,isPrimary:true,pointerId:7})
  await tick()
  view.paint()
  assert.equal(view.wave.hidden,false)
  clock=1300
  events.pointerup({pointerId:7})
  await tick()
  assert.equal(input.value,'Please run tests now')
  assert.equal(requests.length,1)
})
test('missing local setup or denied mic access leaves typing available',async()=>{
  const {start,browser,mediaDevices,input,view,requests}=harness()
  let asked=0
  mediaDevices.getUserMedia=async()=>{asked++;throw new DOMException('blocked','NotAllowedError')}
  browser.voiceAvailable=false
  start()
  assert.equal(asked,0)
  assert.match(view.label.textContent,/setup-voice/)
  browser.voiceAvailable=true
  start()
  await tick()
  assert.equal(asked,1)
  assert.match(view.label.textContent,/Allow microphone/)
  assert.equal(input.readOnly,false)
  assert.equal(input.value,'Please now')
  assert.equal(requests.length,0)
})

test('live previews replace the selection and each other, then yield to the final pass',async()=>{
  const {browser,start,input,release}=harness()
  input.selectionEnd=10
  const words=['run','run tests','run all tests']
  browser.fetch=async()=>({ok:true,json:async()=>({text:words.shift()})})
  start()
  await tick()
  assert.equal(browser.interval,2500)
  browser.chunk()
  await tick()
  assert.equal(input.value,'Please run')
  browser.chunk()
  await tick()
  assert.equal(input.value,'Please run tests')
  release()
  await tick()
  assert.equal(input.value,'Please run all tests')
  assert.equal(input.readOnly,false)
})

test('Escape restores the draft and selection after a preview',async()=>{
  const {browser,start,input,escape}=harness()
  input.selectionEnd=10
  start()
  await tick()
  browser.chunk()
  await tick()
  assert.equal(input.value,'Please run tests')
  escape()
  await tick()
  assert.equal(input.value,'Please now')
  assert.equal(input.selectionEnd,10)
})

test('stop waits for the active preview and skips queued previews',async()=>{
  const {browser,start,input,release}=harness()
  const pending=Promise.withResolvers()
  let calls=0
  browser.fetch=async()=>++calls===1?pending.promise:{ok:true,json:async()=>({text:'final'})}
  start()
  await tick()
  browser.chunk()
  await tick()
  browser.chunk()
  release()
  await tick()
  assert.equal(calls,1)
  pending.resolve({ok:true,json:async()=>({text:'stale'})})
  await tick()
  assert.equal(input.value,'Please final now')
  assert.equal(calls,2)
})

test('a missing input is distinct from a silent recording',async()=>{
  const {mediaDevices,start,view}=harness()
  mediaDevices.getUserMedia=async()=>{throw new DOMException('missing','NotFoundError')}
  start()
  await tick()
  assert.match(view.label.textContent,/No microphone visible/)
})

test('a stalled microphone prompt unlocks typing and closes a late stream',async()=>{
  const {browser,start,input,view,track,mediaDevices,stream}=harness()
  const pending=Promise.withResolvers()
  mediaDevices.getUserMedia=()=>pending.promise
  let timeout
  browser.setTimeout=fn=>{timeout=fn}
  start()
  timeout()
  assert.equal(input.readOnly,false)
  assert.match(view.label.textContent,/timed out/)
  pending.resolve(stream)
  await tick()
  assert.equal(track.stopped,true)
})

function pcmHarness(){
  const h=harness()
  let processor
  runInNewContext(source,{
    AudioWorkletProcessor:class{},
    registerProcessor(name,implementation){
      assert.equal(name,'city-mic')
      processor=new implementation()
    }
  })
  h.browser.AudioContext=class extends h.browser.AudioContext{
    sampleRate=16000
    audioWorklet={addModule:async()=>{}}
  }
  h.browser.AudioWorkletNode=class{
    port={}
    constructor(){processor.port={postMessage:data=>this.port.onmessage({data})}}
    connect(){}
    disconnect(){}
  }
  h.feed=data=>processor.process([[data]])
  return h
}

test('PCM previews show in the selected range, followed by a full pass without duplication',async()=>{
  const h=pcmHarness()
  h.input.selectionEnd=10
  const sizes=[]
  h.browser.fetch=async(url,options)=>{
    assert.equal(url,'/api/transcribe')
    sizes.push(options.body.length)
    return {ok:true,json:async()=>({text:sizes.length===1?'run':'run tests'})}
  }
  h.start()
  await tick()
  for(let i=0;i<200;i++)h.feed(new Float32Array(128).fill(.1))
  await tick()
  assert.equal(h.input.value,'Please run')
  h.feed(new Float32Array(8000).fill(.15))
  h.release()
  await tick()
  assert.deepEqual(sizes,[25600,33600])
  assert.equal(h.input.value,'Please run tests')
  assert.equal(h.track.stopped,true)
})

test('a flat input is distinguished from missing devices and never sent to Whisper',async()=>{
  const h=pcmHarness()
  h.start()
  await tick()
  h.feed(new Float32Array(32000))
  h.release()
  await tick()
  assert.match(h.view.label.textContent,/No audio/)
  assert.equal(h.input.readOnly,false)
  assert.equal(h.requests.length,0)
})

test('selecting an input requests that device and quiet samples are amplified',async()=>{
  const h=pcmHarness()
  let id
  h.view.picker.value='built-in'
  h.mediaDevices.getUserMedia=async({audio})=>{id=audio.deviceId.exact;return h.stream}
  h.start()
  await tick()
  assert.equal(id,'built-in')
  h.feed(new Float32Array(26000).fill(.002))
  await tick()
  assert.equal(h.requests[0].body[0],264)
  assert.equal(h.input.value,'Please run tests now')
  h.escape()
  assert.equal(h.input.value,'Please now')
})

test('stop drains an outstanding PCM preview and ignores its late text',async()=>{
  const h=pcmHarness()
  const pending=Promise.withResolvers()
  let calls=0
  h.browser.fetch=async()=>++calls===1?pending.promise:{ok:true,json:async()=>({text:'final'})}
  h.start()
  await tick()
  h.feed(new Float32Array(26000).fill(.2))
  h.feed(new Float32Array(26000).fill(.3))
  h.release()
  assert.equal(calls,1)
  pending.resolve({ok:true,json:async()=>({text:'stale'})})
  await tick()
  assert.equal(h.input.value,'Please final now')
  assert.equal(calls,2)
})

test('a pause bounds later previews while the final request keeps the full take',async()=>{
  const h=pcmHarness()
  const sizes=[],words=['one','two','both']
  h.browser.fetch=async(url,opts)=>{
    sizes.push(opts.body.length)
    return {ok:true,json:async()=>({text:words.shift()})}
  }
  h.start()
  await tick()
  const first=new Float32Array(120000)
  first.fill(.05,0,110000)
  h.feed(first)
  await tick()
  h.feed(new Float32Array(26000).fill(.08))
  await tick()
  assert.equal(h.input.value,'Please one two now')
  h.release()
  await tick()
  assert.deepEqual(sizes,[120000,26000,146000])
  assert.equal(h.input.value,'Please both now')
})

test('a browser that rejects the worklet still transcribes on release',async()=>{
  const h=pcmHarness()
  h.browser.AudioContext=class extends h.browser.AudioContext{
    audioWorklet={addModule:async()=>{throw Error('module unavailable')}}
  }
  h.start()
  await tick()
  h.release()
  await tick()
  assert.equal(h.input.value,'Please run tests now')
  assert.equal(h.track.stopped,true)
})
