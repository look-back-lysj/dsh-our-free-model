// Fork-only isolated diagnostic: no app code edits, cache writes or real services.
import assert from 'node:assert/strict'
import cp from 'node:child_process'
import net from 'node:net'
import path from 'node:path'
import fs from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const exact='c382a81b3f2830cd96313acca8725e3d04cf9f13'
assert.equal(cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),exact)
const repo=pathToFileURL(process.cwd()+path.sep)
const {testEnvironment}=await import(new URL('scripts/test-environment.mjs',repo))
const {cleanPowerShellEnv}=await import(new URL('src/plugin-platform/windows-powershell.mjs',repo))
const addCache=['APPDATA','LOCALAPPDATA','PSModuleAnalysisCachePath','PSDisableModuleAnalysisCacheCleanup']
const addMachine=['ProgramData','ALLUSERSPROFILE','ProgramFiles','ProgramFiles(x86)','ProgramW6432','CommonProgramFiles','CommonProgramFiles(x86)','CommonProgramW6432']
const candidateKeys=[...addCache,...addMachine]
const forbidden=/^(?:HOME|USERPROFILE|TEMP|TMP|TMPDIR|PATH|PSModulePath)$|key|token|auth|cookie|proxy|secret|credential|private/i
assert.ok(candidateKeys.every(k=>!forbidden.test(k)))
const trace=new Set(['ps-entry','official-pinned','cim-begin','cim-ok','tcp-begin','tcp-ok','select-begin','select-ok','complete'])
const write=(kind,data)=>console.log('OFM_V15_'+kind+' '+JSON.stringify(data))
const body=`
$ErrorActionPreference='Stop';
$watch=[System.Diagnostics.Stopwatch]::StartNew();
function Stage([string]$name) { [Console]::WriteLine('OFM15 '+$name+' '+$watch.ElapsedMilliseconds) };
Stage 'ps-entry';
if ($env:OFM_TEST_PIN_MODULES -eq '1') {
  $env:PSModulePath=[System.IO.Path]::Combine($PSHOME,'Modules');
  Stage 'official-pinned';
}
$own=[int]$env:OFM_TEST_PID;
$port=[int]$env:OFM_TEST_PORT;
Stage 'cim-begin';
$p=Get-CimInstance Win32_Process -Filter ('ProcessId = '+$own);
if ($p.ProcessId -ne $own -or [string]::IsNullOrWhiteSpace($p.ExecutablePath)) { throw 'CIM did not return our test process' };
Stage 'cim-ok';
Stage 'tcp-begin';
$listeners=@(Get-NetTCPConnection -State Listen -LocalPort $port | Where-Object {$_.LocalAddress -eq '127.0.0.1'} | Select-Object -ExpandProperty OwningProcess);
if ($listeners.Count -ne 1 -or $listeners[0] -ne $own) { throw 'TCP did not return our test loopback owner' };
Stage 'tcp-ok';
Stage 'select-begin';
$values=@((@('ofm-a','ofm-b','ofm-a')) | Select-Object -Unique);
if ($values.Count -ne 2 -or $values[0] -ne 'ofm-a' -or $values[1] -ne 'ofm-b') { throw 'Unexpected unique values' };
Stage 'select-ok';
Stage 'complete';
`
if(process.argv.includes('--check')){
  assert.ok(body.includes('Get-CimInstance')&&body.includes('Get-NetTCPConnection')&&body.includes('Select-Object -Unique'))
  assert.ok(!Object.keys(cleanPowerShellEnv({PSMODULEPATH:'ignored',HOME:'kept'})).includes('PSMODULEPATH'))
  write('STATIC',{sha:exact,envKeys:candidateKeys.length,testAnchor:'stock same process and one loopback listener'})
  process.exit(0)
}
assert.ok(process.platform==='win32'&&process.env.RUNNER_ENVIRONMENT==='github-hosted')
const tmp=await fs.realpath(process.env.RUNNER_TEMP)
assert.equal(path.relative(tmp,await fs.realpath(process.cwd())).toLowerCase(),'ofm-1386-head')
const sys=process.env.SystemRoot
const local=s=>typeof s==='string'&&/^[a-z]:[\\/]/i.test(s)&&!s.includes(';')&&!s.includes('\0')
assert.ok(local(sys))
const ps=path.join(sys,'System32','WindowsPowerShell','v1.0','powershell.exe')
const base=cleanPowerShellEnv(testEnvironment())
const normalizedKey=(obj,name)=>Object.keys(obj).find(k=>k.toUpperCase()===name.toUpperCase())
const selected=keys=>Object.fromEntries(keys.flatMap(name=>{
  const k=normalizedKey(process.env,name), v=k?process.env[k]:undefined
  if(!v||normalizedKey(base,name))return []
  if(name==='PSDisableModuleAnalysisCacheCleanup')return /^(?:0|1|true|false)$/i.test(v)?[[name,v]]:[]
  return local(v)?[[name,v]]:[]
}))
const cache=selected(addCache), machine=selected(addMachine)
const combined={...cache,...machine}
write('AVAILABLE',{cacheKeys:Object.keys(cache),machineKeys:Object.keys(machine),homeUntouched:true})
const socket=net.createServer(stream=>stream.destroy())
await new Promise((resolve,reject)=>{socket.once('error',reject);socket.listen(0,'127.0.0.1',resolve)})
const ownPort=socket.address().port
const deadline=performance.now()+128000
const encoded=Buffer.from(body,'utf16le').toString('base64')
const launch=(file,args,env,limit,onLine)=>new Promise((resolve,reject)=>{
  const start=performance.now()
  const p=cp.spawn(file,args,{env,windowsHide:true,stdio:['ignore','pipe','pipe']})
  let timeout=false, overflow=false, size=0
  const timer=setTimeout(()=>{timeout=true;p.kill()},limit)
  for(const stream of [p.stdout,p.stderr]){
    let tail=''
    stream.setEncoding('utf8')
    stream.on('data',part=>{
      size+=part.length
      if(size>65536){overflow=true;p.kill();return}
      const lines=(tail+part).split(/\r?\n/)
      tail=lines.pop().slice(0,512)
      for(const line of lines)onLine(line.trim())
    })
  }
  p.once('error',err=>{clearTimeout(timer);reject(err)})
  p.once('close',code=>{clearTimeout(timer);resolve({code,timeout,overflow,elapsed:Math.round(performance.now()-start)})})
})
async function run(name, extras={}, pin=false) {
  const lim=Math.min(19000,Math.floor(deadline-performance.now()))
  if(lim<14000){write('PROBE',{name,unobserved:true});return null}
  const s={}
  const r=await launch(ps,['-NoProfile','-NonInteractive','-EncodedCommand',encoded],{...base,...extras,OFM_TEST_PIN_MODULES:pin?'1':'0',OFM_TEST_PID:String(process.pid),OFM_TEST_PORT:String(ownPort)},lim,line=>{
    const match=/^OFM15 ([a-z-]{3,30}) ([0-9]{1,7})$/.exec(line)
    if(match&&trace.has(match[1]))s[match[1]]=Number(match[2])
  })
  const proven=r.code===0&&!r.timeout&&!r.overflow&&Object.hasOwn(s,'complete')
  const result={name,keys:Object.keys(extras),pin,proven,...r,stages:s}
  write('PROBE',result)
  return result
}
const fast=r=>r?.proven&&r.elapsed<6500
const slow=r=>r&&(r.timeout||r.elapsed>12000)
try {
  const a=await run('filtered-a')
  const pin=await run('fixed-official-store',{},true)
  const b=Object.keys(cache).length?await run('cache-only',cache):null
  const c=Object.keys(machine).length?await run('machine-only',machine):null
  const both=b&&c&&(!fast(b)&&!fast(c))?await run('combined-os-only',combined):null
  const z=await run('filtered-repeat')
  const families=[[b,cache],[c,machine],[both,combined]].filter(([r])=>fast(r))
  const stable=!!(slow(a)&&slow(z))
  let keys=families.sort(([,x],[,y])=>Object.keys(x).length-Object.keys(y).length)[0]?.[1]
  let minimality='not-observed'
  if(stable&&keys){
    minimality=Object.keys(keys).length===1?'single-key-observed':'winning-group-only'
    for(const key of Object.keys(keys)){
      if(Object.keys(keys).length===1)break
      const solo=await run('single-'+key,{[key]:keys[key]})
      if(fast(solo)){keys={[key]:keys[key]};minimality='single-key-observed';break}
      if(!solo)break
    }
  }
  write('CONTRAST',{ref:exact,stableFilteredSlow:stable,fixedModuleStoreFast:!!fast(pin),winningAllowedKeys:keys?Object.keys(keys):[],minimality})
  if (!stable||!keys){
    write('NATIVE',{observed:false,reason:stable?'no-environment-only-positive':'warm-or-inconclusive-controls'})
    process.exitCode=1
  }else{
    const title='real CLI starts with isolated profile, fixed loopback/auth and true F24-owned process identity'
    const offline=pathToFileURL(path.resolve('scripts/lib/offline-preload.mjs')).href
    // No instrumentation here, no HOME change, and no local-timeout policy change.
    let passed=0
    const result=await launch(process.execPath,['--import',offline,'--test-name-pattern='+title,'./src/magpie/tests/launcher.test.mjs'],
      {...base,...keys,OFM_OFFLINE_PRELOAD_NO_CHILD:'1'},65000,line=>{
        if(/^ok \d+ - /.test(line)&&line.endsWith(title))passed++
      })
    write('NATIVE',{observed:true,keys:Object.keys(keys),passed:passed===1&&result.code===0,...result})
    process.exitCode=Number(passed!==1||result.code!==0)
  }
}finally{
  await new Promise(resolve=>socket.close(resolve))
}
