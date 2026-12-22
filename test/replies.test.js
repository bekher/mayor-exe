import test from 'node:test'
import assert from 'node:assert/strict'
import {replies,verifiedClaude} from '../server/sessions/replies.ts'

const thread='11111111-1111-4111-8111-111111111111'
const bridge='session_fake'
function setup(provider,run){
  const id=provider+'-'+thread
  const proc={pid:456,procStart:'start',bridgeSessionId:bridge}
  const scan=()=>({sessions:[{id,thread,provider}]})
  const entries=[]
  scan.history=()=>({entries})
  scan.process=()=>provider==='Claude'?proc:undefined
  const api=replies(scan,run,()=>true)
  const token=api.list().sessions[0].replyToken
  return {api,proc,entries,body:{id,token,message:'--test $(echo hi)\nsecond line'}}
}

test('Claude replies only use the mapped bridge, with message on stdin',async()=>{
  const calls=[]
  const {api,body}=setup('Claude',async(...args)=>{
    calls.push(args)
    return {ok:true,stdout:'Sent to cloud session '+bridge}
  })
  assert.equal((await api.send({...body,bridge:'wrong'})).status,'accepted')
  assert.deepEqual(calls,[['claude',['-p','--cloud',bridge],body.message]])
})
test('stale destinations, invalid input and unknown sessions never invoke a CLI',async()=>{
  let calls=0
  const {api,proc,body}=setup('Claude',()=>calls++)
  for(const message of [' ','bad\0','a'.repeat(8001)])
    assert.equal((await api.send({...body,message})).status,'invalid')
  assert.equal((await api.send({...body,id:'wrong'})).status,'unavailable')
  proc.bridgeSessionId='session_changed'
  assert.equal((await api.send(body)).status,'unavailable')
  assert.equal(calls,0)
})
test('a process file cannot turn its bridge into anything but a session ID',()=>{
  const proc={pid:456,procStart:'start'}
  for(const bridgeSessionId of [undefined,null,'','--help','session_','session_a b','session_a\n--x','constructor',['session_fake'],{toString:()=>'session_fake'}])
    assert.equal(verifiedClaude({...proc,bridgeSessionId}),false)
  for(const pid of [0,1,-1,'456',4.5])assert.equal(verifiedClaude({...proc,pid,bridgeSessionId:bridge}),false)
})
test('Codex queues a single literal message and prevents concurrent submission',async()=>{
  const calls=[]
  const {api,body}=setup('Codex',async(...args)=>{calls.push(args);return {ok:true}})
  const first=api.send(body)
  assert.equal((await api.send(body)).status,'pending')
  assert.equal((await first).status,'queued')
  assert.deepEqual(calls,[['codex',['queue','--thread',thread,'--message='+body.message,'--resume']]])
})
test('receipt requires a new matching user entry, not a successful exit',async()=>{
  const {api,entries,body}=setup('Claude',async()=>({ok:true,stdout:''}))
  entries.push({at:1,role:'user',text:body.message})
  assert.equal((await api.send(body)).status,'uncertain')
  entries.push({at:Date.now()+1,role:'user',text:body.message})
  assert.equal((await api.send(body)).status,'confirmed')
})
