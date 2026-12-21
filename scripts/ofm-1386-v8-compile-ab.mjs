// Fork diagnostics only. Not a product change or a merge gate.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawn, execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const exact = 'f6c17c64324f8b8d9150f6372c2ee3da70ce9f38'
const sourceSha = 'b887787273cfe2ecc609e1da7230221217adc17eeccfa847e56c126d3ea8588c'
const sourceRel = 'src/plugin-platform/helpers/windows-job.cs'
const scriptRel = 'src/plugin-platform/helpers/windows-job.ps1'
const hostRel = 'src/plugin-platform/dist/host.mjs'
const [mode, method, fixture] = process.argv.slice(2)
assert.ok(['check', 'instrument', 'control'].includes(mode))
assert.ok(['add-type', 'codedom'].includes(method))
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
assert.equal(git('rev-parse', 'HEAD'), exact)
const digest = value => createHash('sha256').update(value).digest('hex')
assert.equal(digest(await fs.readFile(sourceRel)), sourceSha)
const repo = pathToFileURL(process.cwd() + path.sep)

const original = "  Add-Type -Path ([System.IO.Path]::Combine($PSScriptRoot, 'windows-job.cs'))"
const stderrStart = '    this.#process.stderr.on("data", (bytes) => {\n      this.#stderrBytes += bytes.length;'
const stderrCapture = [
  '    let ofmAbTail = "";',
  '    this.#process.stderr.on("data", (bytes) => {',
  '      const ofmAbLines = (ofmAbTail + bytes.toString("ascii")).split("\\n");',
  '      ofmAbTail = ofmAbLines.pop().slice(-96);',
  '      for (const line of ofmAbLines) {',
  '        const match = /^OFM_AB_PHASE (add-type|codedom) (compile-begin|compile-ok|job-return) ([0-9]{1,7})$/.exec(line.trim());',
  '        if (match) console.log("OFM_AB_PHASE " + match[1] + " " + match[2] + " " + match[3]);',
  '      }',
  '      this.#stderrBytes += bytes.length;',
].join('\n')
const oldRun = "  $code = [OfmHelperProcessOwner]::Run"
const guard = [
  "  if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') { throw 'Windows helper requires the existing PowerShell language mode' }",
  "  $sourceFile = [System.IO.Path]::Combine($PSScriptRoot, 'windows-job.cs')",
  "  $sourceBytes = [System.IO.File]::ReadAllBytes($sourceFile)",
  "  $sha = [System.Security.Cryptography.SHA256]::Create()",
  "  try { $hex = [System.BitConverter]::ToString($sha.ComputeHash($sourceBytes)).Replace('-', '').ToLowerInvariant() } finally { $sha.Dispose() }",
  "  if ($hex -cne '" + sourceSha + "') { throw 'Windows helper source integrity check failed' }",
]
const codeDom = [
  "  $codeText = [System.Text.UTF8Encoding]::new($false, $true).GetString($sourceBytes)",
  "  $provider = [Microsoft.CSharp.CSharpCodeProvider]::new()",
  "  $compiler = [System.CodeDom.Compiler.CompilerParameters]::new()",
  "  $compiler.GenerateExecutable = $false",
  "  $compiler.GenerateInMemory = $true",
  "  $compiler.IncludeDebugInformation = $false",
  "  $compiler.CompilerOptions = '/noconfig /optimize+'",
  "  $framework = [System.Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()",
  "  [void]$compiler.ReferencedAssemblies.Add([System.IO.Path]::Combine($framework, 'System.dll'))",
  "  $compiler.TempFiles = [System.CodeDom.Compiler.TempFileCollection]::new([System.IO.Directory]::GetCurrentDirectory(), $false)",
  "  try {",
  "    $result = $provider.CompileAssemblyFromSource($compiler, [string[]]@($codeText))",
  "    if ($result.NativeCompilerReturnValue -ne 0 -or $result.Errors.HasErrors -or $null -eq $result.CompiledAssembly) { throw 'Windows helper compilation failed' }",
  "    $supervisor = $result.CompiledAssembly.GetType('OfmHelperProcessOwner', $true, $false)",
  "  } finally { $compiler.TempFiles.Delete(); $provider.Dispose() }",
]
const startClock = "  $clock = [System.Diagnostics.Stopwatch]::StartNew()"
const log = (name, expr) => "  [Console]::Error.WriteLine('OFM_AB_PHASE " + method + " " + name + " ' + " + expr + ")"
function replaceOnce(source, needle, replacement) {
  assert.equal(source.split(needle).length, 2)
  return source.replace(needle, () => replacement)
}
function instrument(source) {
  const variant = method === 'add-type' ? [original] : codeDom
  let text = replaceOnce(source, original, [...guard, startClock, log('compile-begin', '0'),
    ...variant, log('compile-ok', '$clock.ElapsedMilliseconds'), "  $clock.Restart()"].join('\n'))
  if (method === 'codedom') text = replaceOnce(text, oldRun, "  $code = $supervisor::Run")
  text = replaceOnce(text, '  exit $code', log('job-return', '$clock.ElapsedMilliseconds') + '\n  exit $code')
  return text
}
if (mode === 'check' || mode === 'instrument') {
  assert.equal(git('status', '--porcelain', '--untracked-files=no'), '')
  const originalText = await fs.readFile(scriptRel, 'utf8')
  const contents = instrument(originalText)
  const host = replaceOnce(await fs.readFile(hostRel, 'utf8'), stderrStart, stderrCapture)
  execFileSync(process.execPath, ['--input-type=module', '--check'], { input: host, stdio: ['pipe','ignore','ignore'] })
  assert.ok(contents.includes('maxMemory -gt 4GB') && contents.includes('HELPER_WINDOWS_JOB_FAILED'))
  if (mode === 'instrument') {
    assert.equal(process.platform, 'win32')
    assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted')
    const relative = path.relative(await fs.realpath(process.env.RUNNER_TEMP), await fs.realpath(process.cwd()))
    assert.equal(relative.toLowerCase(), 'ofm-1386-ab-' + method)
    await fs.writeFile(scriptRel, contents)
    await fs.writeFile(hostRel, host)
    assert.equal(git('diff', '--name-only'), [hostRel, scriptRel].join('\n'))
    execFileSync(process.execPath, ['--check', hostRel], { stdio: 'ignore' })
  }
  console.log('OFM_AB_STATIC ' + JSON.stringify({method, sourceAuthentic: true, changedOnlyShellAndSafeTrace: true}))
} else {
  assert.equal(process.platform, 'win32')
  assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted')
  const relative = path.relative(await fs.realpath(process.env.RUNNER_TEMP), await fs.realpath(process.cwd()))
  assert.equal(relative.toLowerCase(), 'ofm-1386-ab-' + method)
  assert.ok(['valid', 'spawn-allowed', 'invalid-limits', 'active-process-limit', 'source-corrupt'].includes(fixture))
  assert.equal(git('diff', '--name-only'), [hostRel, scriptRel].join('\n'))
  const { powershell, protectDirectory, windowsSystem } = await import(new URL('src/plugin-platform/helpers/filesystem.mjs', repo))
  const temp = await fs.realpath(os.tmpdir())
  const outer = await fs.mkdtemp(path.join(temp, 'ofm-1386-ab-private-'))
  try {
    const directory = await protectDirectory(path.join(outer, 'private'))
    let script = path.resolve(scriptRel)
    if (fixture === 'source-corrupt') {
      script = path.join(directory, 'windows-job.ps1')
      await fs.copyFile(scriptRel, script)
      await fs.writeFile(path.join(directory, 'windows-job.cs'), await fs.readFile(sourceRel, 'utf8') + '\n// corrupt-byte negative fixture\n', { flag: 'wx' })
    }
    const spec = path.join(directory, 'literal-测试 [spec].json'), ownerFile = path.join(directory, 'owner')
    const limitCode = "const p=require('node:child_process').spawn(process.execPath,['-e','']); p.once('error',()=>process.stdout.write('OFM_LIMIT_BLOCKED')); p.once('exit',code=>{if(code===0) process.stdout.write('OFM_LIMIT_ALLOWED');else process.exitCode=3})"
    const expectFailure = fixture === 'invalid-limits' || fixture === 'source-corrupt'
    await fs.writeFile(spec, JSON.stringify({ executable: process.execPath,
      args: ['-e', ['spawn-allowed','active-process-limit'].includes(fixture) ? limitCode : "process.stdout.write('OFM_JOB_OK')"], cwd: directory,
      ownerFile, hostPid: process.pid, maxProcesses: fixture === 'invalid-limits' ? 33 : fixture === 'active-process-limit' ? 1 : 16,
      maxMemoryBytes: 1024 * 1024 * 1024 }), {flag: 'wx'})
    const system = process.env.SystemRoot ?? process.env.SYSTEMROOT
    assert.ok(system && path.isAbsolute(system))
    const isolated = {SystemRoot: system, WINDIR: system, COMSPEC: windowsSystem('cmd.exe'),
      PATH: '', HOME: directory, USERPROFILE: directory, TMP: directory, TEMP: directory, TMPDIR: directory}
    const started = performance.now()
    const result = await new Promise(resolve => {
      const p = spawn(powershell(), ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,'-Spec',spec],
        {cwd:directory, env:isolated, windowsHide:true, stdio:['pipe','pipe','pipe']})
      let out = '', err = '', timeout = false, overflow = false, spawnError = false
      const timer = setTimeout(() => {timeout=true;p.kill()}, 20000)
      p.stdin.on('error',()=>{}) // Same open RPC stdin as the actual helper.
      p.stdout.on('data',bytes=>{out+=bytes;if(out.length>4096){overflow=true;p.kill()}})
      p.stderr.on('data',bytes=>{err+=bytes;if(err.length>65536){overflow=true;p.kill()}})
      p.once('error',()=>{spawnError=true})
      p.once('close',code=>{clearTimeout(timer);resolve({code,out,err,status:timeout?'timeout':overflow?'output-limit':spawnError?'spawn-error':'exited'})})
    })
    const elapsedMs = Math.round(performance.now()-started)
    const owner = await fs.readFile(ownerFile,'utf8').catch(error=>error.code==='ENOENT'?'':Promise.reject(error))
    const lines = result.err.split(/\r?\n/)
    const compileMs = lines.map(line=>/^OFM_AB_PHASE (?:add-type|codedom) compile-ok ([0-9]{1,7})$/.exec(line)?.[1]).find(Boolean)
    const passed = result.status === 'exited' && (expectFailure
      ? result.code === 127 && owner === '' && !compileMs && lines.includes('HELPER_WINDOWS_JOB_FAILED')
      : result.code === 0 && /^[1-9][0-9]*$/.test(owner.trim()) && !!compileMs &&
        result.out.trim() === (fixture === 'active-process-limit' ? 'OFM_LIMIT_BLOCKED' : fixture === 'spawn-allowed' ? 'OFM_LIMIT_ALLOWED' : 'OFM_JOB_OK'))
    console.log('OFM_AB_CONTROL ' + JSON.stringify({method, fixture, passed, status:result.status, exitCode:result.code,
      elapsedMs, compileMs:compileMs ? Number(compileMs) : null, ownerWritten:!!owner}))
    process.exitCode=Number(!passed)
  } finally {
    assert.equal(path.dirname(outer),temp)
    assert.match(path.basename(outer),/^ofm-1386-ab-private-/)
    await fs.rm(outer,{recursive:true,force:true,maxRetries:10,retryDelay:40})
  }
}
