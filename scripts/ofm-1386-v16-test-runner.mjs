// Fork-only adapter for three contributor commands. No probes or product changes.
import assert from 'node:assert/strict'
import cp from 'node:child_process'
import fs from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'

const exact='c382a81b3f2830cd96313acca8725e3d04cf9f13'
assert.equal(cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),exact)
const envKey='PSModuleAnalysisCachePath'
const [group]=process.argv.slice(2)
const groups=Object.freeze({
  'windows-job-bootstrap':{file:'src/plugin-platform/helpers/tests/windows-job-bootstrap.test.mjs',timeout:180000,noChild:true,count:5},
  'magpie-product':{file:'src/magpie/tests/product.test.mjs',timeout:180000,noChild:false,count:10},
  'magpie-windows-launcher':{file:'src/magpie/tests/launcher.test.mjs',timeout:420000,noChild:true,count:13},
})
const repo=pathToFileURL(process.cwd()+path.sep)
const {testEnvironment}=await import(new URL('scripts/test-environment.mjs',repo))
const original=await fs.readFile(new URL('scripts/test-all.mjs',repo),'utf8')
const exactRows=[
  "['windows-job-bootstrap', '../src/plugin-platform/helpers/tests/windows-job-bootstrap.test.mjs', [], undefined, { noChildPreload: true }]",
  "['magpie-product', '../src/magpie/tests/product.test.mjs', []]",
  "['magpie-windows-launcher', '../src/magpie/tests/launcher.test.mjs', [], 420_000, { noChildPreload: true }]",
]
for(const row of exactRows)assert.ok(original.includes(row),'suite metadata changed')
assert.ok(original.includes("process.platform === 'win32' ? 180_000 : 120_000"))
assert.ok(original.includes("const env = testEnvironment()")&&original.includes("OFM_OFFLINE_PRELOAD_NO_CHILD: '1'"))
const out=(kind,data)=>console.log('OFM_V16_'+kind+' '+JSON.stringify(data))
if(group==='--check'){
  out('STATIC',{ref:exact,matchedOriginalGroups:Object.keys(groups),allowOnly:envKey})
  process.exit(0)
}
assert.ok(Object.hasOwn(groups,group))
assert.ok(process.platform==='win32'&&process.env.RUNNER_ENVIRONMENT==='github-hosted')
const root=await fs.realpath(process.env.RUNNER_TEMP)
assert.equal(path.relative(root,await fs.realpath(process.cwd())).toLowerCase(),'ofm-1386-head')
const local=value=>typeof value==='string'&&/^[a-z]:[\\/]/i.test(value)&&!/[<>:"|?*\0]/.test(value.slice(2))
const samePath=(a,b)=>a.toLowerCase()===b.toLowerCase()
async function inspect(value) {
  if(!local(value))return{reason:'not-local-absolute'}
  const full=path.resolve(value),relative=path.relative(root,full)
  if(!relative||relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))return{reason:'outside-runner-temp'}
  let cursor=root
  const parts=relative.split(path.sep)
  for(let i=0;i<parts.length;i++){
    cursor=path.join(cursor,parts[i])
    const stat=await fs.lstat(cursor).catch(error=>error.code==='ENOENT'?null:Promise.reject(error))
    if(!stat)return{reason:'missing',full}
    if(stat.isSymbolicLink()||(!samePath(await fs.realpath(cursor),cursor)))return{reason:'linked-path'}
    if(i<parts.length-1){if(!stat.isDirectory())return{reason:'not-directory'}}
    else if(!stat.isFile()||stat.nlink!==1||stat.size<1)return{reason:'not-regular-nonempty'}
  }
  return{full,reason:'verified'}
}
// Same environment constructor/pinned offline guard used by test-all.
const baseline=testEnvironment()
if(baseline.OFM_BROWSER_EXECUTABLE)baseline.OFM_BROWSER_PATH=baseline.OFM_BROWSER_EXECUTABLE
assert.ok(!Object.keys(baseline).some(key=>key.toLowerCase()===envKey.toLowerCase()))
const inherited=await inspect(process.env[envKey])
let cache=inherited
if(cache.reason!=='verified'){
  const folder=path.join(root,'ofm-v16-winps-fixture-cache')
  await fs.mkdir(folder).catch(error=>{if(error.code!=='EEXIST')throw error})
  const stat=await fs.lstat(folder)
  assert.ok(stat.isDirectory()&&!stat.isSymbolicLink()&&samePath(await fs.realpath(folder),folder),'unsafe fallback directory')
  const fallback=path.join(folder,'ModuleAnalysisCache')
  cache=await inspect(fallback)
  if(cache.reason==='missing'){
    const server=net.createServer(conn=>conn.destroy())
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
    const script=`
      $ErrorActionPreference='Stop';
      $env:PSModulePath=[System.IO.Path]::Combine($PSHOME,'Modules');
      $hostPid=[int]$env:OFM_V16_HOST_PID;
      $port=[int]$env:OFM_V16_LOOPBACK_PORT;
      $p=Get-CimInstance Win32_Process -Filter ('ProcessId = '+$hostPid);
      if($p.ProcessId -ne $hostPid) {throw 'fixture process not found'};
      $listen=@(Get-NetTCPConnection -State Listen -LocalPort $port | Where-Object {$_.LocalAddress -eq '127.0.0.1'} | Select-Object -ExpandProperty OwningProcess);
      if($listen.Count -ne 1 -or $listen[0] -ne $hostPid) {throw 'fixture listener not owned'};
      $unique=@(('a','a','b') | Select-Object -Unique);
      if($unique.Count -ne 2) {throw 'unexpected fixture selection'};
      $null=@{ok=$true} | ConvertTo-Json -Compress;
      [Console]::WriteLine('OFM_OFFICIAL_CACHE_FIXTURE_OK');
    `
    const SystemRoot=process.env.SystemRoot
    assert.ok(local(SystemRoot))
    const ps=path.join(SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
    try{
      const {status,stdout}=cp.spawnSync(ps,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{
        env:{...baseline,[envKey]:fallback,OFM_V16_HOST_PID:String(process.pid),OFM_V16_LOOPBACK_PORT:String(server.address().port)},
        cwd:folder,encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:65536,
      })
      out('PRIME',{officialCommandsPassed:status===0&&stdout?.trim()==='OFM_OFFICIAL_CACHE_FIXTURE_OK'})
      if(status===0&&stdout?.trim()==='OFM_OFFICIAL_CACHE_FIXTURE_OK'){
        for(let n=0;n<15;n++){
          cache=await inspect(fallback)
          if(cache.reason==='verified')break
          await wait(100)
        }
      }
    }finally{await new Promise(resolve=>server.close(resolve))}
    out('CACHE',{source:'fresh-official-fallback',inheritedRejected:inherited.reason,status:cache.reason})
  }else out('CACHE',{source:'reused-official-fallback',inheritedRejected:inherited.reason,status:cache.reason})
}else out('CACHE',{source:'validated-runner-temp-setting',status:cache.reason})
if(cache.reason!=='verified'){
  out('GATE',{group,observed:false,reason:'cache-unavailable'})
  process.exit(2)
}

const entry=groups[group]
const offline=new URL('scripts/lib/offline-preload.mjs',repo)
const env={...baseline,NODE_OPTIONS:'--import "'+offline.href+'"',
  ...(entry.noChild?{OFM_OFFLINE_PRELOAD_NO_CHILD:'1'}:{}),[envKey]:cache.full}
const started=performance.now()
const child=cp.spawn(process.execPath,[path.resolve(entry.file)],{env,stdio:['ignore','pipe','pipe']})
let timedOut=false,force,tap={},error=false
const timer=setTimeout(()=>{
  if(child.exitCode!==null||child.signalCode!==null)return
  timedOut=true;child.kill();force=setTimeout(()=>child.kill('SIGKILL'),500)
},entry.timeout)
for (const [stream,target] of [[child.stdout,process.stdout],[child.stderr,process.stderr]]){
  let tail=''
  stream.on('data',bytes=>{
    target.write(bytes)
    const lines=(tail+bytes.toString()).split(/\r?\n/)
    tail=lines.pop().slice(-4096)
    for(const line of lines){
      const m=/^# (tests|pass|fail|cancelled|skipped) ([0-9]+)$/.exec(line)
      if(m)tap[m[1]]=Number(m[2])
    }
  })
}
child.once('error',()=>{error=true})
const status=await new Promise(resolve=>child.once('close',resolve))
clearTimeout(timer);clearTimeout(force)
const pass=!timedOut&&!error&&status===0&&tap.tests===entry.count&&tap.pass===entry.count
  &&tap.fail===0&&tap.cancelled===0&&tap.skipped===0
out('GATE',{group,observed:true,status,timedOut,pass,tap,elapsed:Math.round(performance.now()-started),suiteTimeoutMs:entry.timeout})
process.exitCode=Number(!pass)
