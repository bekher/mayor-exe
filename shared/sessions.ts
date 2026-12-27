// Queue rules shared by every client. Observed status, inferred priority and
// user preferences stay separate: hiding a session never rewrites its state.
import type {PullAssociation,PullRequest,PullStatus,Session,SessionState,Snapshot} from './contracts.ts'

export type Group=SessionState|'hidden'
export const GROUPS:Record<Group,string>={
  running:'Working',failed:'Error reported',decide:'Possible input',quiet:'Check progress',
  waiting:'Idle or interrupted',done:'Turn finished',hidden:'Dismissed or snoozed'
}
export const GROUP_ORDER=Object.keys(GROUPS) as Group[]

export const FILTERS=['Your turn','Pinned','Working','Idle','Finished','All sessions','Hidden','Open PRs'] as const
export type Filter=typeof FILTERS[number]

export interface SessionView extends Session {
  /** District name. */
  project:string
  /** Working directory name and short thread ID. */
  label:string
  hidden:boolean
  pinned?:boolean
}

/** Keyed by session ID. A newer event timestamp brings the session back. */
export type Preferences=Record<string,{at:number;until:number;pinned?:boolean}>

/** Pins survive a snooze, restore or new event. A pin alone has no mute interval. */
export function setHidden(prefs:Preferences,t:SessionView,until:number|null){
  if(until!==null)prefs[t.id]={...prefs[t.id],at:t.at,until}
  else if(prefs[t.id]?.pinned)prefs[t.id]={at:0,until:0,pinned:true}
  else delete prefs[t.id]
}

export const group=(t:SessionView):Group=>t.hidden?'hidden':t.state
/** Includes sessions that need input while their background tasks continue. */
export const working=(t:SessionView)=>!t.hidden&&(t.state==='running'||!!t.background?.length)
export const needsYou=(t:SessionView)=>!t.hidden&&['failed','decide','quiet'].includes(t.state)

export function matches(t:SessionView,filter:Filter){
  switch(filter){
    case 'Hidden': return t.hidden
    case 'Pinned': return !t.hidden&&!!t.pinned
    case 'Working': return working(t)
    case 'Your turn': return needsYou(t)
    case 'Idle': return !t.hidden&&t.state==='waiting'
    case 'Finished': return !t.hidden&&t.state==='done'
    case 'Open PRs': return !t.hidden&&!!t.pulls?.length
    case 'All sessions': return !t.hidden
  }
}

export function activityLabel(t:SessionView){
  const n=t.background?.length
  return n?plural(n,'background agent'):working(t)?'Working':''
}

export function toViews(snapshot:Snapshot,prefs:Preferences,now:number):SessionView[]{
  return snapshot.sessions.map(t=>{
    const mute=prefs[t.id]
    return {...t,
      project:snapshot.districts[t.i]?.name??'Unknown project',
      label:t.cwd.split('/').pop()+' · '+t.thread.slice(-5),
      pinned:!!mute?.pinned,
      hidden:mute?.at===t.at&&mute.until>now}
  }).sort((a,b)=>GROUP_ORDER.indexOf(group(a))-GROUP_ORDER.indexOf(group(b))||
    (b.background?.length||0)-(a.background?.length||0))
}

export function found(t:SessionView,query:string){
  return [t.project,t.text,t.provider,t.label,t.cwd,t.event,t.thread,
    ...(t.pulls||[]).map(pr=>pullLabel(pr)+' '+pr.title+' '+pr.url),
    ...(t.background||[]).map(c=>c.name)].join(' ').toLowerCase().includes(query.trim().toLowerCase())
}

/** A draft is not waiting for anyone, whatever its review says. */
export const pullStage=(pr:PullRequest)=>pr.draft?'draft':pr.review
export const pullState=(pr:PullRequest)=>({draft:'Draft',approved:'Approved',changes:'Changes requested',
  required:'Review required',none:'Open'})[pullStage(pr)]
export const pullLabel=(pr:PullRequest)=>pr.repository.split('/')[1]+' #'+pr.number+' · '+pullState(pr)

export interface LinkedPull {pr:PullAssociation;sessions:SessionView[]}
/** One PR can belong to several sessions. Count and show it once. */
export function uniquePulls(sessions:SessionView[]):LinkedPull[]{
  const pulls=new Map<string,LinkedPull>()
  for(const t of sessions)for(const pr of t.pulls||[]){
    const known=pulls.get(pr.url)
    if(known)known.sessions.push(t)
    else pulls.set(pr.url,{pr,sessions:[t]})
  }
  return [...pulls.values()]
}

/** An empty PR list only means "none" when this is true. */
export const pullsKnown=(status?:PullStatus)=>status?.state==='ok'||status?.state==='partial'

/** How current the PR answer is. A failure never reads as "none". */
export function pullFreshness(status:PullStatus|undefined,now:number){
  const checked=status?.checkedAt==null?'':ago(status.checkedAt,now)
  switch(status?.state){
    case 'ok': return 'GitHub checked '+(checked||'just now')
    case 'partial': return 'Latest 100 open PRs only'+(checked&&' · checked '+checked)
    case 'checking': return 'Checking GitHub…'
    case 'off': return 'GitHub is off'
    case 'unavailable': return (status.message||'GitHub unavailable')+(checked&&' · last checked '+checked)
    default: return 'GitHub status not reported'
  }
}

export function plural(n:number,one:string,many=one+'s'){return n+' '+(n===1?one:many)}

export function ago(at:number,now:number){
  const m=Math.max(0,Math.floor((now-at)/60000))
  return (m<1?'moments':m<60?m+'m':m<1440?Math.floor(m/60)+'h':Math.floor(m/1440)+'d')+' ago'
}
export const shortTime=(at:number)=>
  new Date(at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})

export function resumeCommand(t:Session){
  const quote=(s:string)=>"'"+s.replaceAll("'","'\\''")+"'"
  return 'cd -- '+quote(t.cwd)+' && '+(t.provider==='Claude'?'claude --resume ':'codex resume ')+t.thread
}
