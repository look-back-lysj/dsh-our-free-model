// Disposable GitHub-hosted Windows diagnostic. Keep product and gates unchanged.
import assert from 'node:assert/strict'
import cp from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const sha='18c1abaf13c232e341e23b82cdd1f3704bffde6e'
const work=cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
assert.equal(work,sha)
const checkout = pathToFileURL(process.cwd()+path.sep)
const source=await fs.readFile(new URL('src/plugin-platform/helpers/filesystem.mjs',checkout),'utf8')
const realProviderLine = source.split('\n').find(line=>line.includes('const script =') && line.includes('OFM_HELPER_ACL_PATH'))
assert.ok(realProviderLine?.includes('[System.IO.Directory]::GetAccessControl($env:OFM_HELPER_ACL_PATH)'))
assert.ok(realProviderLine.includes('$a.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier])'))
assert.ok(realProviderLine.includes('| ForEach-Object') && realProviderLine.includes('ConvertTo-Json -Depth 5 -Compress'))
const countCases=['valid','nonmember-owner','unknown-allow','extra-allow','extra-deny','inherited-extra','unprotected-private']
const otherSid='S-1-5-21-70707070-60606060-50505050-12345' // unresolvable synthetic SID, no directory service lookup
const everyone='S-1-1-0'
const {testEnvironment}=await import(new URL('scripts/test-environment.mjs',checkout))
const {isPrivateWindowsAcl,WINDOWS_ADMINISTRATORS_SID,WINDOWS_SYSTEM_SID}=await import(new URL('src/plugin-platform/windows-private-acl.mjs',checkout))
const log=(kind, data)=>console.log('OFM_V12_'+kind+' '+JSON.stringify(data))
if (process.argv.includes('--check')) {
  log('STATIC',{sha,keys:countCases.length,checks:'original Windows API and PowerShell pipeline pinned'})
  process.exit(0)
}
assert.equal(process.platform,'win32')
assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted')
assert.equal(path.relative(await fs.realpath(process.env.RUNNER_TEMP),await fs.realpath(process.cwd())).toLowerCase(),'ofm-1386-acl-head')
const sys=process.env.SystemRoot
assert.ok(path.isAbsolute(sys) && !sys.startsWith('\\\\'))
const ps=path.join(sys,'System32','WindowsPowerShell','v1.0','powershell.exe')
const top=await fs.realpath(process.env.RUNNER_TEMP)
const scratch=await fs.mkdtemp(path.join(top,'ofm-v12-acl-'))
const env = {...testEnvironment(),OFM_WIN_ACL_TEST_ROOT:scratch}
const stamps=`
$ErrorActionPreference='Stop'
$watch=[System.Diagnostics.Stopwatch]::StartNew()
function Stamp([string]$phase) { [Console]::Error.WriteLine('ACL_STAGE ' + $phase + ' ' + $watch.ElapsedMilliseconds) }
Stamp 'script-entry'
`
const fixtures=stamps+`
$user=[System.Security.Principal.WindowsIdentity]::GetCurrent().User
$system=[System.Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$admin=[System.Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
$everyone=[System.Security.Principal.SecurityIdentifier]::new('S-1-1-0')
$outside=[System.Security.Principal.SecurityIdentifier]::new('S-1-5-21-70707070-60606060-50505050-12345')
$iflag=[System.Security.AccessControl.InheritanceFlags]::ObjectInherit -bor [System.Security.AccessControl.InheritanceFlags]::ContainerInherit
function BaseAcl([System.Security.Principal.SecurityIdentifier]$owner) {
  $acl=[System.Security.AccessControl.DirectorySecurity]::new()
  $acl.SetOwner($owner)
  $acl.SetAccessRuleProtection($true,$false)
  foreach($principal in @($user,$system)) {
    $acl.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($principal,'FullControl',$iflag,'None','Allow'))
  }
  return $acl
}
function Make([string]$name,[System.Security.AccessControl.DirectorySecurity]$acl) {
  $p=[System.IO.Path]::Combine($env:OFM_WIN_ACL_TEST_ROOT,$name)
  [void][System.IO.Directory]::CreateDirectory($p,$acl)
}
Make 'valid' (BaseAcl $user)
$ok=$true
try { Make 'nonmember-owner' (BaseAcl $admin) } catch { $ok=$false }
$a=BaseAcl $user; $a.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($outside,'ReadAndExecute','Allow')); Make 'unknown-allow' $a
$a=BaseAcl $user; $a.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($everyone,'ReadAndExecute','Allow')); Make 'extra-allow' $a
$a=BaseAcl $user; $a.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($everyone,'WriteData','Deny')); Make 'extra-deny' $a
$a=BaseAcl $user; $a.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($outside,'ReadAndExecute',$iflag,'None','Allow')); Make 'parent-extra' $a
Make 'parent-private' (BaseAcl $user)
$extraParent=[System.IO.Path]::Combine($env:OFM_WIN_ACL_TEST_ROOT,'parent-extra')
$privateParent=[System.IO.Path]::Combine($env:OFM_WIN_ACL_TEST_ROOT,'parent-private')
[void][System.IO.Directory]::CreateDirectory([System.IO.Path]::Combine($extraParent,'child'))
[void][System.IO.Directory]::CreateDirectory([System.IO.Path]::Combine($privateParent,'child'))
# Private data for assertion only; Node never logs this captured stdout.
[Console]::WriteLine($user.Value)
[Console]::WriteLine($ok.ToString())
Stamp 'fixture-ready'
`
const setupPaths=`
$root=$env:OFM_WIN_ACL_TEST_ROOT
$valid=[System.IO.Path]::Combine($root,'valid')
$paths=[ordered]@{'valid'=$valid}
if($env:OFM_ACL_TEST_BATCH -eq '1') {
  foreach($name in @('nonmember-owner','unknown-allow','extra-allow','extra-deny')) {
    $p=[System.IO.Path]::Combine($root,$name)
    if([System.IO.Directory]::Exists($p)){ $paths[$name]=$p }
  }
  $paths['inherited-extra']=[System.IO.Path]::Combine($root,'parent-extra','child')
  $paths['unprotected-private']=[System.IO.Path]::Combine($root,'parent-private','child')
}
`
const reads=`
  Stamp 'descriptor-begin'
  $acl=[System.IO.Directory]::GetAccessControl($item.Value)
  Stamp 'descriptor-ok'
  $aceList=$acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier])
  Stamp 'enumerate-ok'
`
const original=stamps+setupPaths+`
foreach($item in $paths.GetEnumerator()) {
`+reads+`
  $rules=@($aceList | ForEach-Object { [pscustomobject]@{sid=$_.IdentityReference.Value;type=$_.AccessControlType.ToString();inherited=$_.IsInherited;rights=[int]$_.FileSystemRights;inheritance=[int]$_.InheritanceFlags;propagation=[int]$_.PropagationFlags} })
  Stamp 'provider-map-ok'
  $row=[pscustomobject]@{label=$item.Key; owner=$acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value; rules=$rules; protected=$acl.AreAccessRulesProtected}
  $line=$row | ConvertTo-Json -Depth 5 -Compress
  Stamp 'serialize-ok'
  [Console]::WriteLine($line)
}
`
const direct=stamps+setupPaths+`
Stamp 'framework-load-begin'
[void][System.Reflection.Assembly]::Load('System.Web.Extensions, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35')
$j=[System.Web.Script.Serialization.JavaScriptSerializer]::new()
$j.MaxJsonLength=65536
Stamp 'framework-load-ok'
foreach($item in $paths.GetEnumerator()) {
`+reads+`
  $rules=[System.Collections.ArrayList]::new()
  foreach($ace in $aceList) {
    $rule=[System.Collections.Generic.Dictionary[string,object]]::new()
    $rule.Add('sid',$ace.IdentityReference.Value)
    $rule.Add('type',$ace.AccessControlType.ToString())
    $rule.Add('inherited',$ace.IsInherited)
    $rule.Add('rights',[int]$ace.FileSystemRights)
    $rule.Add('inheritance',[int]$ace.InheritanceFlags)
    $rule.Add('propagation',[int]$ace.PropagationFlags)
    [void]$rules.Add($rule)
  }
  Stamp 'direct-map-ok'
  $row=[System.Collections.Generic.Dictionary[string,object]]::new()
  $row.Add('label',[string]$item.Key)
  $row.Add('owner',$acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value)
  $row.Add('rules',$rules)
  $row.Add('protected',$acl.AreAccessRulesProtected)
  $line=$j.Serialize($row)
  Stamp 'serialize-ok'
  [Console]::WriteLine($line)
}
`
async function run(label, text, batch=false) {
  const start=performance.now()
  const child=cp.spawn(ps,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(text,'utf16le').toString('base64')],
    {cwd:scratch,env:{...env,OFM_ACL_TEST_BATCH:batch?'1':'0'},stdio:['ignore','pipe','pipe'],windowsHide:true})
  let out='', tail='', total=0, timeout=false, tooLarge=false, spawnError=false
  const timer=setTimeout(()=>{timeout=true;child.kill()},30000) // existing ACL command budget
  child.stdout.setEncoding('utf8')
  child.stdout.on('data',c=>{out+=c;if(out.length>65536){tooLarge=true;child.kill()}})
  child.stderr.setEncoding('utf8')
  child.stderr.on('data',part=>{
    total+=part.length;if(total>65536){tooLarge=true;child.kill()}
    const lines=(tail+part).split(/\r?\n/);tail=lines.pop().slice(-100)
    for (const line of lines) {
      const m=/^ACL_STAGE (script-entry|fixture-ready|descriptor-begin|descriptor-ok|enumerate-ok|provider-map-ok|direct-map-ok|serialize-ok|framework-load-(?:begin|ok)) ([0-9]{1,7})$/.exec(line)
      if(m)log('PHASE',{trial:label,phase:m[1],localMs:Number(m[2]),hostMs:Math.round(performance.now()-start)})
    }
  })
  const code=await new Promise(resolve=>{child.once('error',()=>{spawnError=true});child.once('close',resolve)})
  clearTimeout(timer)
  const pass=code===0&&!timeout&&!tooLarge&&!spawnError
  log('TRIAL',{trial:label,pass,exitCode:code,timeout,elapsedMs:Math.round(performance.now()-start)})
  return pass ? out.trim().split(/\r?\n/) : null
}
const shape = x => x && countCases.includes(x.label) && /^S-1-[\d-]+$/.test(x.owner) && typeof x.protected==='boolean' &&
  Array.isArray(x.rules) && x.rules.length>0 && x.rules.every(r=>/^S-1-[\d-]+$/.test(r.sid) && ['Allow','Deny'].includes(r.type) &&
    typeof r.inherited==='boolean' && [r.rights,r.inheritance,r.propagation].every(Number.isInteger))
const normalized = x=>({owner:x.owner,protected:x.protected,rules:x.rules.map(r=>[r.sid,r.type,r.inherited,r.rights,r.inheritance,r.propagation].join(':')).sort()})
const parse = rows => {
  if(!rows)return null
  try {const data=rows.map(r=>JSON.parse(r)); if(data.every(shape)&&new Set(data.map(r=>r.label)).size===data.length)return new Map(data.map(r=>[r.label,r]))}catch{}
  return null
}
try {
  const init=await run('fixture-setup',fixtures)
  assert.ok(init?.length===2&&/^S-1-[\d-]+$/.test(init[0])&&/^(True|False)$/.test(init[1]),'fixtures failed')
  const [currentSid,adminFixture]=init
  const samples=[]
  for(const [name,script,batch] of [
    ['original-first',original,false],['dotnet-first',direct,false],
    ['dotnet-second',direct,false],['original-second',original,false],
    ['original-batch',original,true],['dotnet-batch',direct,true],
  ]) samples.push(parse(await run(name,script,batch)))
  const expected=samples[0]?.get('valid')
  let bad=!expected||samples.slice(1,4).some(m=>!m?.has('valid')||JSON.stringify(normalized(m.get('valid')))!==JSON.stringify(normalized(expected)))
  const [orig,alternative]=samples.slice(-2)
  for(const label of countCases) {
    const l=orig?.get(label),r=alternative?.get(label)
    const identical=!!(l&&r)&&JSON.stringify(normalized(l))===JSON.stringify(normalized(r))
    let accepted=false, behavioral=false
    if(identical) {
      const adminOwner=l.owner===WINDOWS_ADMINISTRATORS_SID
      const allowOnlyExpected=x=>isPrivateWindowsAcl(x,currentSid,adminOwner&&label!=='nonmember-owner')
      accepted=l.protected && allowOnlyExpected(l)
      const ace=(sid,type,inheritance)=>l.rules.some(x=>x.sid===sid&&x.type===type&&x.inherited===inheritance)
      behavioral=Boolean((accepted=== (label==='valid'))&&(!adminOwner||label!=='nonmember-owner'||!isPrivateWindowsAcl(r,currentSid,false)))
      if(label==='valid') behavioral&&=l.protected&&ace(currentSid,'Allow',false)&&ace(WINDOWS_SYSTEM_SID,'Allow',false)
      if(label==='nonmember-owner') behavioral&&=adminOwner&&l.protected&&isPrivateWindowsAcl(r,currentSid,true)
      if(label==='unknown-allow') behavioral&&=ace(otherSid,'Allow',false)
      if(label==='extra-allow') behavioral&&=ace(everyone,'Allow',false)
      if(label==='extra-deny') behavioral&&=ace(everyone,'Deny',false)
      if(label==='inherited-extra') behavioral&&=!l.protected&&ace(otherSid,'Allow',true)&&!isPrivateWindowsAcl(l,currentSid,adminOwner)
      if(label==='unprotected-private') behavioral&&=!l.protected&&l.rules.some(x=>x.inherited)&&allowOnlyExpected(l)
    }
    const observed=!(label==='nonmember-owner'&&adminFixture!=='True')
    bad||=!identical||!behavioral||!observed
    log('CASE',{label,observed,identical,behavioral,accepted})
  }
  log('RESULT',{sha,pass:!bad,microbenchmarkOnly:true})
  process.exitCode=Number(bad)
}finally{
  assert.equal(path.dirname(scratch),top)
  assert.match(path.basename(scratch),/^ofm-v12-acl-/)
  await fs.rm(scratch,{recursive:true,force:true,maxRetries:8,retryDelay:80})
}
