// `node server.ts` in a copy of the project, so a real .env.local is never read.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {cpSync,existsSync,mkdirSync,mkdtempSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

test('the command reads .env.local and keeps its data next to server.ts, from any directory',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'city-start-'))
  let child
  t.after(async()=>{
    if(child?.pid && child.exitCode===null && child.signalCode===null){
      const stopped=once(child,'exit')
      child.kill()
      await stopped
    }
    rmSync(dir,{recursive:true,force:true})
  })
  const root=fileURLToPath(new URL('..',import.meta.url)),copy=join(dir,'copy'),home=join(dir,'home')
  mkdirSync(home)
  for(const name of ['server.ts','server','package.json'])cpSync(join(root,name),join(copy,name),{recursive:true})
  symlinkSync(join(root,'node_modules'),join(copy,'node_modules'))
  writeFileSync(join(copy,'.env.local'),`CITY_DISTRICTS='[["Example","/example/project"]]'\nCITY_PROVIDERS=codex\n`)
  child=spawn(process.execPath,[join(copy,'server.ts')],{cwd:home,env:{PORT:'0',HOME:home,PATH:''}})
  let errors=''
  child.stderr.on('data',chunk=>errors+=chunk)
  const url=await new Promise((resolve,reject)=>{
    child.stdout.on('data',chunk=>resolve(/http:\S+/.exec(chunk)[0].replace('localhost','127.0.0.1')))
    child.on('exit',()=>reject(Error(errors)))
  })
  const snapshot=await (await fetch(url+'/api/sessions',{headers:{'X-Mayor-Exe':'1'}})).json()
  assert.deepEqual(snapshot.districts[0],{name:'Example',monitored:true})
  assert.deepEqual(snapshot.providers.map(p=>p.provider),['Codex'])
  assert.equal(snapshot.demo,false)
  const unbuilt=await fetch(url)
  assert.equal(unbuilt.status,503)
  assert.match(await unbuilt.text(),/npm run build/)
  // The build also belongs next to server.ts, whatever the current directory is.
  mkdirSync(join(copy,'dist'))
  writeFileSync(join(copy,'dist/index.html'),'<title>Built city</title>')
  const built=await fetch(url)
  assert.deepEqual([built.status,await built.text()],[200,'<title>Built city</title>'])
  assert.ok(existsSync(join(copy,'.city/journal.sqlite')))
  assert.equal(errors,'')
})
