// Windows v11 fork diagnostics only. Fixed labels; never prints process options.
import assert from 'node:assert/strict'
import cp from 'node:child_process'
import path from 'node:path'
import { syncBuiltinESMExports } from 'node:module'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'

const role = process.argv[1]?.endsWith('ofm-1386-v11-eg.mjs') ? 'driver' : 'monitor'
const launcher = './src/magpie/tests/launcher.test.mjs'
const name = /real CLI starts with isolated profile, fixed loopback\/auth and true F24-owned process identity/
const mode = process.argv[2]
const candidate = '18c1abaf13c232e341e23b82cdd1f3704bffde6e'
const main = 'ae16a71cf651ecc25c1b55d7aeb3577dce963724'
function emit(label, fields) { console.log('OFM_V11_' + label + ' ' + JSON.stringify(fields)) }
function classify(file, args, opts) {
  const stem = path.basename(file).toLowerCase()
  if (stem === 'whoami.exe') return args?.includes('/groups') ? 'whoami-groups' : 'whoami-user'
  if (stem === 'icacls.exe') return 'icacls'
  if (stem === 'taskkill.exe') return 'taskkill'
  if (stem !== 'powershell.exe') return null
  if (Array.isArray(args) && args.includes('-Spec')) return 'job-wrapper'
  const keys = opts?.env ?? {}
  if (Object.hasOwn(keys, 'OFM_HELPER_ACL_PATH')) return keys.OFM_HELPER_ACL_SID !== undefined ? 'acl-create-readback' : 'acl-readback'
  if (Object.hasOwn(keys, 'OFM_INSTALL_ACL_PATH')) return 'installer-acl'
  if (Object.hasOwn(keys, 'OFM_AUTH_ACL_PATHS')) return 'auth-acl'
  if (args?.includes('-EncodedCommand') && typeof args.at(-1) === 'string') {
    const body = Buffer.from(args.at(-1), 'base64').toString('utf16le')
    if (body.includes('Get-NetTCPConnection') && body.includes('Get-CimInstance')) return 'cli-owner-and-port'
    if (body.includes('Get-NetTCPConnection')) return 'loopback-owner'
    if (body.includes('Get-CimInstance')) return 'root-process-owner'
  }
  return 'powershell-other'
}
if (role === 'monitor') {
  let seq = 0
  function begin(file, args, opts) {
    const phase = classify(file, args, opts)
    if (!phase) return () => {}
    const start = performance.now(), id = ++seq
    emit('PHASE', {phase, id, event:'begin', tMs:Math.round(start)})
    let ended = false
    return outcome => {
      if (ended) return
      ended=true
      emit('PHASE', {phase, id, event:outcome?'error':'ok', elapsedMs:Math.round(performance.now()-start)})
    }
  }
  const real = cp.execFile, spawn = cp.spawn
  // Maintain both callback and promisify.custom behavior, including the returned
  // child/promise reference. Only attach observations; do not print raw I/O.
  const monitoredExec = function (file,args,opts,...last) {
    const finish=begin(file,args,opts), done=last.at(-1)
    if (typeof done==='function') last[last.length-1]=function(err,...values) {finish(err);return Reflect.apply(done,this,[err,...values])}
    try{return Reflect.apply(real,this,[file,args,opts,...last])}catch(err){finish(err);throw err}
  }
  monitoredExec[promisify.custom]=function(file,args,opts,...last) {
    const finish=begin(file,args,opts)
    try {
      const result=Reflect.apply(real[promisify.custom],this,[file,args,opts,...last])
      result.then(()=>finish(false),()=>finish(true))
      return result
    } catch (err) {finish(err);throw err}
  }
  cp.execFile=monitoredExec
  cp.spawn=function(file,args,opts,...last) {
    const finish=begin(file,args,opts)
    try {
      const p=Reflect.apply(spawn,this,[file,args,opts,...last])
      p.once('close',code=>finish(code!==0))
      return p
    } catch(err) {finish(err);throw err}
  }
  syncBuiltinESMExports()
} else {
  assert.ok(process.platform === 'win32' && process.env.RUNNER_ENVIRONMENT === 'github-hosted', 'disposable hosted Windows only')
  const sha=cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
  assert.ok([candidate,main].includes(sha))
  const { testEnvironment }=await import(pathToFileURL(path.resolve('scripts/test-environment.mjs')).href)
  // Same test allowlist or a superset of explicit OS basics. No Github/OFM
  // secret, auth, proxy, PATH augmentation, or private source data are used.
  const moreOs=/^(?:localappdata|appdata|programdata|programfiles(?:\(x86\))?|commonprogramfiles(?:\(x86\))?|programw6432|homedrive|homepath|username|userdomain|computername|processor_architecture|processor_architew6432|number_of_processors|os|sessionname|public|allusersprofile)$/i
  const standard=testEnvironment()
  const osEnv={...standard,...Object.fromEntries(Object.entries(process.env).filter(([name])=>moreOs.test(name)))}
  const offline=pathToFileURL(path.resolve('scripts/lib/offline-preload.mjs')).href
  const monitor=pathToFileURL(process.argv[1]).href
  const raw = mode === 'studio'
  assert.ok(raw || (sha===candidate && ['runner-exact','filtered-direct','os-direct','production'].includes(mode)))
  const env={...(mode==='os-direct'||mode==='production'||raw?osEnv:standard),OFM_OFFLINE_PRELOAD_NO_CHILD:'1',RUNNER_ENVIRONMENT:'github-hosted',CANDIDATE:sha}
  const args=raw?['scripts/powershell-env-test.mjs']
    :mode==='runner-exact'?['scripts/test-all.mjs','--mode','contributor','--only','magpie-windows-launcher']
    :mode==='production'?['--import',monitor,process.argv[3],process.argv[4]]
    :['--import',offline,'--import',monitor,'--test-name-pattern='+name.source,launcher]
  if (mode==='production') assert.ok(args.slice(-2).every(p=>typeof p==='string'&&path.isAbsolute(p)))
  const started=performance.now()
  const p=cp.spawn(process.execPath,args,{env,windowsHide:true,stdio:['ignore','pipe','pipe']})
  let earned=0, skips=0
  for(const stream of [p.stdout,p.stderr]){
    let tail=''
    stream.setEncoding('utf8')
    stream.on('data',part=>{
      const rows=(tail+part).split(/\r?\n/)
      tail=rows.pop().slice(0,2048)
      for(const line of rows){
        if (/^OFM_V11_PHASE /.test(line)) console.log(line)
        if (/^(?:ok|not ok) \d+ - real CLI starts with isolated profile/.test(line.trim())) earned += /^ok /.test(line.trim())?1:-1
        if (/^# skipped \d+/.test(line.trim())) skips += Number(line.trim().split(' ').at(-1))
        if (/^\s*(?:ok\s|not ok \d+ - |PASS (?:boot|bundled startup|candidate production wiring)|# (?:tests|pass|fail|cancelled|skipped) \d+|Error: MAGPIE_|error: 'MAGPIE_|error: 'FIXTURE_DEADLINE)/.test(line)
          && !/[\\/]|token|C:/i.test(line.replace(/^.* - /,''))) console.log(line)
        if (raw && /^FAIL /.test(line)) emit('STUDIO_FAIL',{phase:line.includes('installer isolates')?'installer-mock':line.includes('helper retries')?'helper-mock':line.includes('real-powershell')?'poisoned-real':'other',code:line.includes('INSTALL_STORAGE_UNSAFE')?'INSTALL_STORAGE_UNSAFE':line.includes('HELPER_STORAGE_FAILED')?'HELPER_STORAGE_FAILED':'assertion'})
      }
    })
  }
  const status=await new Promise((resolve,reject)=>{p.once('error',reject);p.once('close',resolve)})
  const pass=status===0 && (!['os-direct','filtered-direct'].includes(mode)||earned===1)
  emit('RESULT',{mode,ref:sha,status,pass,exactNativeFixture:earned,skips,elapsedMs:Math.round(performance.now()-started)})
  process.exitCode=Number(!pass)
}
