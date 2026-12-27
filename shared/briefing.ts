// Deterministic "since last check-in" report. Every item carries its own
// timestamp and evidence. No model, network call or action is involved.
import type {Journal,JournalEvent,Snapshot} from './contracts.ts'
import {GROUPS,activityLabel,ago,plural,pullLabel,pullsKnown,pullStage,shortTime,uniquePulls,working,
  type LinkedPull,type SessionView} from './sessions.ts'

export interface BriefingItem {
  /** Stable across refreshes. */
  key:string
  title:string
  detail:string
  pinned?:boolean
  preview?:string
  provider?:SessionView['provider']
  project:string
  at:number
  /** Visible sessions to open in the Desk. */
  sessions:{id:string;text:string}[]
  url?:string
}
export type SectionId='pinned'|'decisions'|'changes'|'quiet'|'pulls'|'running'
export interface Briefing {
  headline:string[]
  /** What this report leaves out. A source that failed or is incomplete also rules out an all-clear. */
  notices:string[]
  sections:{id:SectionId;title:string;items:BriefingItem[]}[]
  /** Unique open PRs linked to visible sessions, or null when unknown. */
  pulls:number|null
}

interface Input {snapshot:Snapshot;sessions:SessionView[];journal:Journal|null;connected:boolean;now:number}

const link=(t:SessionView)=>({id:t.id,text:t.text})
/** The project that all linked sessions have in common, or the repository. */
const projectOf=(linked:SessionView[],repository:string)=>
  new Set(linked.map(t=>t.project)).size===1?linked[0].project:repository

export function buildBriefing({snapshot,sessions,journal,connected,now}:Input):Briefing{
  const visible=sessions.filter(t=>!t.hidden)
  const byId=new Map(sessions.map(t=>[t.id,t]))
  const about=(t:SessionView,detail:string,at=t.at,key=t.id):BriefingItem=>
    ({key,title:t.text,detail,project:t.project,at,sessions:[link(t)],provider:t.provider,pinned:t.pinned,
      preview:key===t.id&&t.event&&!detail.includes(t.event)?t.event:undefined})

  const open=uniquePulls(visible)
  const known=pullsKnown(snapshot.pullStatus)
  const checkedAt=snapshot.pullStatus?.checkedAt??snapshot.scannedAt
  const pullItem=({pr,sessions:linked}:LinkedPull):BriefingItem=>
    ({key:pr.url,title:pr.title,detail:pullLabel(pr),url:pr.url,at:pr.updatedAt??checkedAt,
      project:projectOf(linked,pr.repository),sessions:linked.map(link)})
  const needsChanges=open.filter(({pr})=>pullStage(pr)==='changes')
  const waiting=open.filter(({pr})=>pullStage(pr)==='required')

  const pinned=visible.filter(t=>t.pinned)
  const asking=visible.filter(t=>t.state==='decide')
  const failed=visible.filter(t=>t.state==='failed')
  const quiet=visible.filter(t=>t.state==='quiet')
  const running=visible.filter(t=>t.state==='running')
  const quietTasks=visible.filter(t=>t.quietTasks?.length)
  const stillWorking=(t:SessionView)=>t.reason+(t.background?.length?' · '+activityLabel(t)+' still active':'')

  const changes=[
    ...sessionChanges(journal?.events||[],byId,snapshot),
    ...pullChanges(journal?.events||[],open)
  ].sort((a,b)=>b.at-a.at)

  const sections:Briefing['sections']=[
    {id:'decisions',title:'Could unblock work',items:[
      ...[...asking,...failed].map(t=>about(t,stillWorking(t))),...needsChanges.map(pullItem)]},
    {id:'changes',title:'Changed since last check-in',items:changes},
    {id:'quiet',title:'Went quiet',items:[
      ...quiet.map(t=>about(t,t.reason)),
      ...quietTasks.map(t=>about(t,plural(t.quietTasks!.length,'background task')+' went quiet: '+
        t.quietTasks!.map(c=>c.name).join(', '),Math.max(...t.quietTasks!.map(c=>c.at)),'tasks:'+t.id))]},
    {id:'pulls',title:'Open pull requests',items:open.filter(p=>!needsChanges.includes(p)).map(pullItem)},
    {id:'running',title:'Still running',items:running.map(t=>about(t,stillWorking(t)))}
  ]
  // Mark pins already covered by active sections in place, without a second copy.
  const followUp=pinned.filter(t=>t.state==='done'||t.state==='waiting')
  if(followUp.length)sections.splice(1,0,{id:'pinned',title:'Pinned for follow-up',
    items:followUp.map(t=>about(t,GROUPS[t.state]))})
  for(const section of sections)section.items=groupProjects(section.items)

  const notices:string[]=[]
  const off=snapshot.pullStatus?.state==='off'
  if(!connected)notices.push('The local service is not responding. This is the last snapshot, read '+ago(snapshot.scannedAt,now)+'.')
  notices.push(...snapshot.warnings)
  if(!known&&!off)notices.push('Pull requests unknown. '+(snapshot.pullStatus?.message||'GitHub has not been read.'))
  if(snapshot.pullStatus?.state==='partial')notices.push('Only the latest 100 open PRs were read. Older ones may be missing.')
  if(!journal?.available)notices.push('Changes unknown. The local journal is unavailable.')
  for(const gap of journal?.gaps||[])
    notices.push('Nothing was observed from '+shortTime(gap.from)+' to '+shortTime(gap.to)+'. Turns from that period may be missing.')
  const sourcesOk=!notices.length
  // The rest is left out by choice, which is not a failure.
  if(off)notices.push('GitHub is off. Pull requests are not included.')
  const other=(snapshot.pullStatus?.open??0)-open.length
  if(known&&other>0)notices.push(plural(other,'other open PR')+(other===1?' has':' have')+' no matching visible session.')
  const hidden=sessions.length-visible.length
  if(hidden)notices.push(plural(hidden,'dismissed or snoozed session')+(hidden===1?' is':' are')+' not included.')

  const quietTaskCount=quietTasks.reduce((n,t)=>n+t.quietTasks!.length,0)
  const headline=[
    asking.length&&plural(asking.length,'agent')+' may need your input.',
    failed.length&&plural(failed.length,'agent')+' reported an error.',
    needsChanges.length&&plural(needsChanges.length,'PR needs','PRs need')+' changes.',
    waiting.length&&plural(waiting.length,'PR is','PRs are')+' waiting for review.',
    quiet.length&&plural(quiet.length,'agent')+' went quiet.',
    quietTaskCount&&plural(quietTaskCount,'background task')+' went quiet.'
  ].filter(line=>typeof line==='string')
  if(pinned.length)headline.push(plural(pinned.length,'session')+' pinned for follow-up.')
  if(!headline.length)headline.push(sourcesOk?'Nothing needs you right now.':
    'Nothing found that needs you, but some sources were unavailable.')
  const active=visible.filter(working).length
  if(active)headline.push(plural(active,'agent is','agents are')+' working.')
  if(snapshot.pullStatus?.checkedAt)headline.push('GitHub was last checked '+ago(snapshot.pullStatus.checkedAt,now)+'.')
  return {headline,notices,sections,pulls:known?open.length:null}
}

/** One item per session. Input requests and errors only appear here once the session has moved on. */
function sessionChanges(events:JournalEvent[],byId:Map<string,SessionView>,snapshot:Snapshot):BriefingItem[]{
  const grouped=new Map<string,JournalEvent[]>()
  for(const e of events)if(e.session)grouped.set(e.session,[...grouped.get(e.session)||[],e])
  return [...grouped].flatMap(([id,list])=>{
    const t=byId.get(id)
    if(t?.hidden)return []
    const count=(kind:JournalEvent['kind'])=>list.filter(e=>e.kind===kind).length
    const finished=count('finished')
    const asked=t?.state==='decide'?0:count('asked')
    const failed=t?.state==='failed'?0:count('failed')
    const parts=[
      finished&&plural(finished,'turn')+' finished',
      asked&&plural(asked,'earlier request')+' for input',
      failed&&plural(failed,'earlier error')
    ].filter(Boolean)
    if(!parts.length)return []
    const latest=list.reduce((a,b)=>b.at>a.at?b:a)
    return [{key:'changes:'+id,title:t?.text||latest.title,at:latest.at,
      detail:parts.join(' · ')+(t?'':' · outside the Desk’s 24-hour window'),
      project:t?.project||snapshot.districts[latest.i??-1]?.name||'Unknown project',
      sessions:t?[link(t)]:[]}]
  })
}

/** Keep the latest change per PR. */
function pullChanges(events:JournalEvent[],open:LinkedPull[]):BriefingItem[]{
  const latest=new Map<string,JournalEvent>()
  for(const e of events)if(e.url&&e.at>=(latest.get(e.url)?.at??0))latest.set(e.url,e)
  return [...latest].map(([url,e])=>{
    const linked=open.find(({pr})=>pr.url===url)?.sessions||[]
    const [owner,name,,number]=url.split('/').slice(3)
    return {key:'changes:'+url,title:e.title,detail:name+' #'+number+' · '+e.reason,url,at:e.at,
      project:projectOf(linked,owner+'/'+name),sessions:linked.map(link)}
  })
}

// Keep the order of first appearance so the most important project leads.
function groupProjects(items:BriefingItem[]){
  const order=[...new Set(items.map(item=>item.project))]
  return order.flatMap(project=>items.filter(item=>item.project===project))
}
