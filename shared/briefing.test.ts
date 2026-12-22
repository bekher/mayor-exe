import {describe,expect,test} from 'vitest'
import type {Journal,JournalEvent,PullAssociation,PullStatus,Session,Snapshot} from './contracts.ts'
import {toViews,type Preferences} from './sessions.ts'
import {buildBriefing} from './briefing.ts'

const now=Date.UTC(2026,0,2,8)
const minute=60000
const session=(n:number,extra:Partial<Session>={}):Session=>({
  id:'Claude-'+n,thread:'10000000-0000-4000-8000-00000000000'+n,provider:'Claude',i:0,cwd:'/demo/app',text:'Session '+n,
  state:'waiting',reason:'Why '+n,event:'',at:now-n*minute,...extra
})
const pull=(n:number,extra:Partial<PullAssociation>={}):PullAssociation=>({
  url:'https://github.com/example-org/app/pull/'+n,repository:'example-org/app',number:n,title:'PR '+n,
  draft:false,review:'required',updatedAt:now-minute,evidence:'record',match:'Linked',...extra
})
const github=(open:number,extra:Partial<PullStatus>={}):PullStatus=>
  ({state:'ok',message:'',checkedAt:now-12*minute,open,...extra})
const journal=(events:JournalEvent[]=[],extra:Partial<Journal>={}):Journal=>
  ({available:true,checkpoint:now-8*60*minute,since:now-8*60*minute,scannedAt:now,events,gaps:[],retentionDays:14,...extra})

function brief(sessions:Session[],{pullStatus=github(0),log=journal(),prefs={},warnings=[],connected=true}:
  {pullStatus?:PullStatus;log?:Journal|null;prefs?:Preferences;warnings?:string[];connected?:boolean}={}){
  const snapshot:Snapshot={version:1,scannedAt:now,sessions,warnings,providers:[],demo:false,pullStatus,
    districts:[{name:'Studio',monitored:true},{name:'Lab',monitored:true}]}
  const result=buildBriefing({snapshot,sessions:toViews(snapshot,prefs,now),journal:log,connected,now})
  const items=(id:string)=>result.sections.find(s=>s.id===id)!.items
  return {...result,items}
}

test('a shared PR is counted once and links to every agent',()=>{
  const shared=pull(1),draft=pull(2,{draft:true})
  const before=brief([session(1,{pulls:[shared]}),session(2,{pulls:[shared,draft]})],{pullStatus:github(2)})
  expect(before.pulls).toBe(2)
  const items=before.items('pulls')
  expect(items.map(i=>i.url)).toEqual([shared.url,draft.url])
  expect(items[0].sessions.map(s=>s.id)).toEqual(['Claude-1','Claude-2'])
  expect(before.headline).toContain('1 PR is waiting for review.')

  const after=brief([session(1,{pulls:[]}),session(2,{pulls:[draft]})],{pullStatus:github(1)})
  expect(after.pulls).toBe(1)
  expect(after.items('pulls')[0].sessions).toHaveLength(1)
})

describe('missing sources never read as an all-clear',()=>{
  const calm='Nothing needs you right now.'
  test('everything readable',()=>{
    const {headline,notices}=brief([session(1)])
    expect(headline[0]).toBe(calm)
    expect(notices).toEqual([])
  })
  test('GitHub turned off is a choice, but still listed',()=>{
    const pullStatus=github(0,{state:'off',checkedAt:null,open:null})
    const {headline,notices,pulls}=brief([session(1)],{pullStatus})
    expect(headline).toEqual([calm])
    expect(notices).toEqual(['GitHub is off. Pull requests are not included.'])
    expect(pulls).toBeNull()
    expect(brief([session(1)],{pullStatus,warnings:['Codex unavailable']}).headline).not.toContain(calm)
  })
  const cases:[string,Parameters<typeof brief>[1],RegExp][]=[
    ['GitHub failure',{pullStatus:github(0,{state:'unavailable',message:'PRs unavailable',open:null})},/PRs unavailable/],
    ['GitHub pending',{pullStatus:github(0,{state:'checking',checkedAt:null,open:null})},/Pull requests unknown/],
    ['partial PRs',{pullStatus:github(100,{state:'partial'})},/latest 100/],
    ['journal',{log:journal([],{available:false})},/journal is unavailable/],
    ['journal not loaded',{log:null},/journal is unavailable/],
    ['gap',{log:journal([],{gaps:[{from:now-5e8,to:now-2e8}]})},/Nothing was observed from/],
    ['provider warning',{warnings:['Codex unavailable']},/Codex unavailable/],
    ['disconnected',{connected:false},/not responding/]
  ]
  test.each(cases)('%s',(_,options,notice)=>{
    const {headline,notices}=brief([session(1)],options)
    expect(headline).not.toContain(calm)
    expect(headline[0]).toMatch(/some sources were unavailable/)
    expect(notices.join('\n')).toMatch(notice)
  })
  test('unknown PRs have no count',()=>{
    expect(brief([],{pullStatus:github(0,{state:'unavailable',open:null})}).pulls).toBeNull()
  })
})

test('sorts sessions into decisions, quiet and running, with tasks rolled into the parent',()=>{
  const task=(name:string)=>({id:name,name,at:now-minute})
  const report=brief([
    session(1,{state:'decide',background:[task('Audit')]}),
    session(2,{state:'failed'}),
    session(3,{state:'quiet'}),
    session(4,{state:'running',background:[task('One'),task('Two')],quietTasks:[task('Old')]}),
    session(5,{state:'done',pulls:[pull(9,{review:'changes'})]})
  ],{pullStatus:github(1)})
  expect(report.items('decisions').map(i=>i.key)).toEqual(['Claude-1','Claude-2',pull(9).url])
  expect(report.items('decisions')[0].detail).toMatch(/1 background agent still active/)
  expect(report.items('pulls')).toEqual([])
  expect(report.items('quiet').map(i=>i.key)).toEqual(['Claude-3','tasks:Claude-4'])
  expect(report.items('running')).toHaveLength(1)
  expect(report.headline).toEqual(['1 agent may need your input.','1 agent reported an error.','1 PR needs changes.',
    '1 agent went quiet.','1 background task went quiet.','2 agents are working.','GitHub was last checked 12m ago.'])
})

test('changes group turns per session and keep finished turns apart from closed PRs',()=>{
  const event=(kind:JournalEvent['kind'],at:number,extra:Partial<JournalEvent>={}):JournalEvent=>
    ({kind,at:now-at*minute,title:'Logged title',reason:'Noted',session:'Claude-1',provider:'Claude',i:0,...extra})
  const closed={session:undefined,url:pull(3).url,title:'PR 3',reason:'no longer open (merged or closed)'}
  const report=brief([session(1,{state:'decide'}),session(2,{state:'running'})],{log:journal([
    event('finished',50),event('finished',40),event('asked',30),
    event('failed',20,{session:'Claude-2'}),
    event('finished',10,{session:'Claude-gone',i:1}),
    event('pr-changed',9,closed),event('pr-closed',5,closed)
  ])})
  const items=report.items('changes')
  expect(items).toHaveLength(4)
  const find=(key:string)=>items.find(i=>i.key==='changes:'+key)!
  expect(find('Claude-1').detail).toBe('2 turns finished') // The open question is listed under decisions.
  expect(find('Claude-2').detail).toBe('1 earlier error')
  expect(find('Claude-gone')).toMatchObject({title:'Logged title',project:'Lab',sessions:[]})
  expect(find(pull(3).url)).toMatchObject({detail:'app #3 · no longer open (merged or closed)',at:now-5*minute})
})

test('hidden sessions are left out everywhere but acknowledged',()=>{
  const t=session(1,{state:'decide',pulls:[pull(1)]})
  const finished:JournalEvent={kind:'finished',at:now,session:t.id,title:'',reason:''}
  const report=brief([t],{pullStatus:github(1),log:journal([finished]),prefs:{[t.id]:{at:t.at,until:now+minute}}})
  expect(report.sections.flatMap(s=>s.items)).toEqual([])
  expect(report.pulls).toBe(0)
  expect(report.notices).toEqual(['1 other open PR has no matching visible session.',
    '1 dismissed or snoozed session is not included.'])
})

test('groups items by project without reordering the first project',()=>{
  const report=brief([session(1,{state:'running',i:1}),session(2,{state:'running'}),session(3,{state:'running',i:1})])
  expect(report.items('running').map(i=>i.project)).toEqual(['Lab','Lab','Studio'])
})
