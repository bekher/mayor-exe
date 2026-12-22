// Wire contracts between the local Node service and any client.
// Keep this file free of React, DOM, Node and graphics imports.

export type Provider='Codex'|'Claude'

/** Observed status, inferred from local provider records. Never a user preference. */
export type SessionState='running'|'failed'|'decide'|'quiet'|'waiting'|'done'

export interface ChildTask {
  /** Provider agent ID, stable across refreshes. */
  id:string
  name:string
  /** Timestamp of the last observed event. */
  at:number
  /** Name of the last tool. Arguments and results are never exposed. */
  tool?:string
}

export type Review='approved'|'changes'|'required'|'none'

/** An open pull request authored by the signed-in GitHub user. `url` is the identity. */
export interface PullRequest {
  url:string
  repository:string
  number:number
  title:string
  draft:boolean
  review:Review
  updatedAt:number|null
}

/** Why a session and a PR are shown together. None of these prove authorship.
 *  record: the provider logged a PR link. mention: an agent message contains the exact URL.
 *  branch: same source repository and non-default branch. */
export type Evidence='record'|'mention'|'branch'

export interface PullAssociation extends PullRequest {
  evidence:Evidence
  /** Readable form of the evidence, such as "Branch fix/login". */
  match:string
}

export interface PullStatus {
  /** partial: only the latest 100 open PRs were read. off: GitHub is disabled locally. */
  state:'off'|'checking'|'ok'|'partial'|'unavailable'
  message:string
  /** Last successful read, kept after a failure to show how old the answer is. */
  checkedAt:number|null
  /** Open authored PRs in the last successful read, or null when unknown. */
  open:number|null
}

export interface Session {
  /** Provider and thread ID, stable across refreshes and restarts. */
  id:string
  thread:string
  provider:Provider
  /** Index into Snapshot.districts. */
  i:number
  cwd:string
  text:string
  state:SessionState
  /** Evidence for `state`. */
  reason:string
  /** Latest signal, shortened. */
  event:string
  /** Timestamp of the evidence, not of the scan. */
  at:number
  /** Changes when the conversation has new records. */
  revision?:number
  /** Unfinished child tasks with recent activity. */
  background?:ChildTask[]
  /** Unfinished child tasks without recent activity. They do not affect `state`. */
  quietTasks?:ChildTask[]
  /** Present only while an explicit reply can be delivered, and never on Desk snapshots. */
  replyToken?:string
  /** Present only on Desk snapshots. */
  pulls?:PullAssociation[]
}

export interface District {name:string;monitored:boolean}

export interface ProviderInfo {
  provider:Provider
  /** Whether its local records could be read in the last scan. */
  available:boolean
  capabilities:{history:boolean;reply:boolean;childTasks:boolean}
}

export interface Snapshot {
  version:1
  /** When local records were read. */
  scannedAt:number
  sessions:Session[]
  warnings:string[]
  districts:District[]
  providers:ProviderInfo[]
  /** Fictional data. Nothing is read from or sent to a provider. */
  demo:boolean
  /** Present only on Desk snapshots. */
  pullStatus?:PullStatus
}

export type HistoryEntry=
  |{role:'user'|'assistant';at:number;html:string}
  |{role:'tool';at:number;count:number;names:string[]}

/** `html` is rendered by the service with raw HTML disabled. */
export interface History {entries:HistoryEntry[];earlier:boolean}

/** simulated: demo mode. Nothing was sent. */
export type ReplyStatus='accepted'|'queued'|'confirmed'|'pending'|'unavailable'|'invalid'|'uncertain'|'simulated'
export interface ReplyRequest {id:string;token:string;message:string}

export type JournalKind='finished'|'asked'|'failed'|'pr-opened'|'pr-changed'|'pr-closed'

/** A timestamped fact. Session events and `pr-opened` keep the provider's timestamp. Other PR
 *  events use the time the change was noticed, since the query has no event history. Only
 *  PRs matched to a watched session are recorded. */
export interface JournalEvent {
  kind:JournalKind
  at:number
  title:string
  reason:string
  /** Session events. */
  session?:string
  provider?:Provider
  i?:number
  /** PR events. */
  url?:string
}

export interface Journal {
  /** False when the local journal could not be opened or written. */
  available:boolean
  /** Last explicit check-in, or null before the first one. */
  checkpoint:number|null
  /** Start of the reported window. */
  since:number
  /** Send this back as the next checkpoint so later events are not skipped. */
  scannedAt:number
  events:JournalEvent[]
  /** Periods where turns may be missing because nothing was observed in time. */
  gaps:{from:number;to:number}[]
  retentionDays:number
}
