// Fork-only phase probe; no product edits or test-plan changes.
import cp from 'node:child_process'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { syncBuiltinESMExports } from 'node:module'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
const candidate='c382a81b3f2830cd96313acca8725e3d04cf9f13'
const driver=process.argv[1]?.endsWith('ofm-1386-v14-phase.mjs')
const emit=(kind,data)=>console.log('OFM_V14_'+kind+' '+JSON.stringify(data))
const tag=name=>"OfmPhase '"+name+"';"
const stop="$ErrorActionPreference='Stop';"
const phases=new Set(['ps-entry','ps-end','new-rules-begin','new-rules-end','mkdir-begin','mkdir-end','descriptor-begin','descriptor-end','rules-end','assembly-begin','assembly-end','serialize-begin','serialize-end','cim-begin','cim-end','tcp-begin','tcp-end','before-json'])
function add(s,needle,name){assert.equal(s.split(needle).length,2);return s.replace(needle,()=>tag(name)+needle)}
const inspectable=new Set(['acl-new','acl-existing','cim-root','tcp-root','cim-tcp-cli','tree'])
function phaseFor(file,args,opts) {
  const cmd=path.basename(file).toLowerCase()
  if(cmd==='icacls.exe'||cmd==='taskkill.exe')return cmd.slice(0,-4)
  if(cmd==='whoami.exe')return args?.includes('/groups')?'whoami-groups':'whoami-user'
  if(cmd!=='powershell.exe')return null
  if(args?.includes('-Spec'))return 'job-wrapper'
  if(args?.includes('-EncodedCommand')) {
    const env=opts?.env??{}
    if(Object.hasOwn(env,'OFM_HELPER_ACL_PATH'))return env.OFM_HELPER_ACL_SID!==undefined?'acl-new':'acl-existing'
    const raw=Buffer.from(args.at(-1),'base64').toString('utf16le')
    if(raw.includes('Get-NetTCPConnection')&&raw.includes('Get-CimInstance'))return 'cim-tcp-cli'
    if(raw.includes('Get-NetTCPConnection'))return 'tcp-root'
    if(raw.includes('Get-CimInstance'))return raw.includes(' -Filter ')?'cim-root':'tree'
  }
  return 'powershell-other'
}
function mark(raw,k) {
  assert.ok(raw.startsWith(stop))
  if(k.startsWith('acl-')){
    if(k==='acl-new'){
      raw=add(raw,'foreach($principal in (','new-rules-begin')
      raw=add(raw,'[void][System.IO.Directory]::CreateDirectory(','mkdir-begin')
      raw=add(raw,tag('mkdir-begin'),'new-rules-end')
    }
    raw=add(raw,'$a=[System.IO.Directory]::GetAccessControl(','descriptor-begin')
    if(k==='acl-new')raw=add(raw,tag('descriptor-begin'),'mkdir-end')
    raw=add(raw,'$r=[System.Collections.ArrayList]::new();','descriptor-end')
    raw=add(raw,'$row=[System.Collections.Generic.Dictionary[string,object]]::new();','rules-end')
    raw=add(raw,'[void][System.Reflection.Assembly]::Load(','assembly-begin')
    raw=add(raw,'$serializer=[System.Web.Script.Serialization.JavaScriptSerializer]::new();','assembly-end')
    raw=add(raw,'[Console]::WriteLine($serializer.Serialize($row));','serialize-begin')+tag('serialize-end')
  }else if(k==='cim-tcp-cli'){
    raw=add(raw,'$p=Get-CimInstance ','cim-begin')
    raw=add(raw,'$ports=@(','cim-end')
    raw=add(raw,'$ports=@(','tcp-begin')
    raw=add(raw,'[pscustomobject]@{pid=','tcp-end')
  }else if(k==='cim-root')raw=add(raw,'Get-CimInstance ','cim-begin')
  else if(k==='tcp-root')raw=add(raw,' @(Get-NetTCPConnection','tcp-begin')
  if(['cim-root','tcp-root','cim-tcp-cli'].includes(k)){
    const pipe=/\|\s*ConvertTo-Json\b/
    assert.ok(pipe.test(raw))
    // Pass through the same objects, with only one out-of-band phase marker.
    raw=raw.replace(pipe,m=>"| ForEach-Object { if(!$script:ofmJson){$script:ofmJson=$true;"+tag('before-json')+"}; $_ } "+m)
  }
  return stop+"$script:ofmClock=[Diagnostics.Stopwatch]::StartNew();function OfmPhase([string]$name){[Console]::Error.WriteLine('OFM14_SHELL '+$name+' '+$script:ofmClock.ElapsedMilliseconds)};"+tag('ps-entry')+raw.slice(stop.length)+"\n"+tag('ps-end')
}
if(!driver) {
  let seq=0
  function track(file,args,opts) {
    const phase=phaseFor(file,args,opts)
    if(!phase)return {args,finish(){},child(){}}
    const id=++seq,start=performance.now(),delta=()=>Math.round(performance.now()-start)
    emit('PHASE',{id,phase,event:'begin',tMs:Math.round(start)})
    let toSend=args,done=false
    if(inspectable.has(phase)&&args?.includes('-EncodedCommand')){
      try{
        const raw=Buffer.from(args.at(-1),'base64').toString('utf16le')
        toSend=[...args.slice(0,-1),Buffer.from(mark(raw,phase),'utf16le').toString('base64')]
      }catch{emit('PHASE',{id,phase,event:'anchor-mismatch'})}
    }
    return {args:toSend,finish(error,stderr=''){
      if(done)return
      done=true
      for(const line of String(stderr).split(/\r?\n/)){
        const m=/^OFM14_SHELL ([a-z-]{3,32}) ([0-9]{1,7})$/.exec(line.trim())
        if(m&&phases.has(m[1]))emit('SHELL',{id,phase,step:m[1],ms:Number(m[2])})
      }
      emit('PHASE',{id,phase,event:error?'error':'ok',elapsedMs:delta()})
    },child(child){
      if(phase!=='job-wrapper')return
      child.once('spawn',()=>emit('PHASE',{id,phase,event:'spawn',elapsedMs:delta()}))
      // Do not read, decode or expose any protocol contents.
      child.stdout?.once('data',()=>emit('PHASE',{id,phase,event:'first-child-output',elapsedMs:delta()}))
    }}
  }
  const real=cp.execFile, spawn=cp.spawn
  const wrapped=function(file,args,opts,...rest){
    const t=track(file,args,opts),callback=rest.at(-1)
    if(typeof callback==='function')rest[rest.length-1]=function(err,stdout,stderr){t.finish(err,stderr);return Reflect.apply(callback,this,[err,stdout,stderr])}
    try{return Reflect.apply(real,this,[file,t.args,opts,...rest])}catch(err){t.finish(err);throw err}
  }
  wrapped[promisify.custom]=function(file,args,opts,...rest){
    const t=track(file,args,opts)
    try{
      const result=Reflect.apply(real[promisify.custom],this,[file,t.args,opts,...rest])
      result.then(value=>t.finish(false,value.stderr),err=>t.finish(true,err?.stderr))
      return result
    }catch(err){t.finish(err);throw err}
  }
  cp.execFile=wrapped
  cp.spawn=function(file,args,opts,...rest){
    const t=track(file,args,opts)
    try{const p=Reflect.apply(spawn,this,[file,t.args,opts,...rest]);t.child(p);p.once('close',code=>t.finish(code!==0));return p}
    catch(err){t.finish(err);throw err}
  }
  syncBuiltinESMExports()
}else{
  const sha=cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
  assert.equal(sha,candidate)
  const mode=process.argv[2]
  if(mode==='--check'){
    const bt=String.fromCharCode(96)
    const source=await fs.readFile('src/plugin-platform/helpers/filesystem.mjs','utf8')
    const create=source.split("const create = existing ? '' : "+bt)[1].split(bt)[0]
    const acl=source.split('const script = '+bt)[1].split(bt)[0]
    const anchor=String.fromCharCode(36)+'{create}'
    for(const [p,k] of [[create,'acl-new'],['','acl-existing']])assert.ok(mark(acl.replace(anchor,p),k).includes(tag('serialize-end')))
    const helper=await fs.readFile('src/plugin-platform/helpers/process.mjs','utf8')
    const scripts=helper.split('\n').filter(l=>l.includes('const script =')&&l.includes('ConvertTo-Json')).map(l=>l.split(bt)[1])
    assert.equal(scripts.length,2)
    assert.ok(mark(scripts[0],'cim-root').includes(tag('before-json')))
    assert.ok(mark(scripts[1],'tcp-root').includes(tag('before-json')))
    const src=await fs.readFile('src/magpie/launcher.mjs','utf8')
    const cli=src.split('\n').find(l=>l.includes('$p=Get-CimInstance')&&l.includes('Get-NetTCPConnection')).split(bt)[1]
    assert.ok(mark(stop+cli,'cim-tcp-cli').includes(tag('tcp-end')))
    emit('STATIC',{ref:sha,anchors:5})
    process.exit(0)
  }
  assert.ok(process.platform==='win32'&&process.env.RUNNER_ENVIRONMENT==='github-hosted')
  assert.ok(['native-filtered','native-direct','bundle-traced','bundle-stock'].includes(mode))
  const {testEnvironment}=await import(pathToFileURL(path.resolve('scripts/test-environment.mjs')).href)
  const direct=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/(?:key|token|secret|password|credential|auth|cookie|proxy|private|node_options|api_|^ofm_|^dsh_)/i.test(k)))
  const env={...(mode==='native-filtered'?testEnvironment():direct),OFM_OFFLINE_PRELOAD_NO_CHILD:'1',RUNNER_ENVIRONMENT:'github-hosted',CANDIDATE:sha}
  const monitor=pathToFileURL(process.argv[1]).href
  const offline=pathToFileURL(path.resolve('scripts/lib/offline-preload.mjs')).href
  const native=mode.startsWith('native-')
  const title='real CLI starts with isolated profile, fixed loopback/auth and true F24-owned process identity'
  const args=native?['--import',offline,'--import',monitor,'--test-name-pattern='+title,'./src/magpie/tests/launcher.test.mjs']
    :[...(mode==='bundle-traced'?['--import',monitor]:[]),process.argv[3],process.argv[4]]
  if(!native)assert.ok(args.slice(-2).every(p=>typeof p==='string'&&path.isAbsolute(p)))
  const start=performance.now()
  const child=cp.spawn(process.execPath,args,{env,stdio:['ignore','pipe','pipe'],windowsHide:true})
  let nativeCount=0,bundle=false,badAnchors=0
  for(const stream of [child.stdout,child.stderr]){
    let tail=''
    stream.setEncoding('utf8')
    stream.on('data',part=>{
      const rows=(tail+part).split(/\r?\n/);tail=rows.pop().slice(0,1024)
      for(const line of rows.map(l=>l.trim())){
        if(/^OFM_V14_(?:PHASE|SHELL) /.test(line)){
          if(line.includes('anchor-mismatch'))badAnchors++
          console.log(line)
        }
        if(/^ok \d+ - /.test(line)&&line.endsWith(title))nativeCount++
        if(line.startsWith('PASS candidate production wiring: verified fixture'))bundle=true
        if(/^PASS (?:boot|bundled startup|candidate production wiring):?/.test(line)||/^# (?:pass|fail|skip|tests|cancelled)/.test(line))console.log(line)
        const problem=/^(?:error: ')?(MAGPIE_[A-Z_]+|FIXTURE_DEADLINE)'?$/.exec(line)
        if(problem)emit('OUTCOME',{mode,code:problem[1]})
      }
    })
  }
  const status=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve)})
  const pass=status===0&&!badAnchors&&(native ? nativeCount===1 : bundle)
  emit('RESULT',{mode,ref:sha,status,pass,nativeCount,bundle,badAnchors,elapsedMs:Math.round(performance.now()-start)})
  process.exitCode=Number(!pass)
}
