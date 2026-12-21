// Diagnostic only. Never ship this file or its instrumented worktree.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFile, execFileSync, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'

const exact = 'f6c17c64324f8b8d9150f6372c2ee3da70ce9f38'
const mode = process.argv[2]
assert.ok(['probe', 'instrument', 'check-instrumentation', 'supervisor-smoke', 'acl-compare', 'acl-sample'].includes(mode))
assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), exact)
let relative = ''
if (mode !== 'check-instrumentation') {
  assert.equal(process.platform, 'win32')
  assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted')
  relative = path.relative(await fs.realpath(process.env.RUNNER_TEMP), await fs.realpath(process.cwd()))
  assert.match(relative, /^ofm-1386-(?:head|diagnostic-head)$/i, 'refuse to touch outside the single disposable runner worktree')
}
const repo = pathToFileURL(process.cwd() + path.sep)
const execute = promisify(execFile)

const jobStages = new Set([
  'PS_ENTER', 'PS_FILE_OPEN_BEGIN', 'PS_FILE_OPEN_OK', 'PS_UTF8_DECODE_BEGIN', 'PS_UTF8_DECODE_OK',
  'PS_FRAMEWORK_LOAD_BEGIN', 'PS_FRAMEWORK_LOAD_OK', 'PS_JSON_DESERIALIZE_BEGIN', 'PS_JSON_DESERIALIZE_OK',
  'PS_TYPED_VALIDATION_BEGIN', 'PS_SPEC_READ', 'PS_COMPILE_BEGIN', 'PS_COMPILE_OK', 'PS_RUN_ENTER', 'PS_RUN_EXIT',
  'PS_FIXED_ERROR', 'PS_WIN32_ERROR', 'CS_ENTER', 'CS_HOST_OPEN_BEGIN', 'CS_HOST_OPEN_OK',
  'CS_JOB_CREATE_BEGIN', 'CS_JOB_CREATE_OK', 'CS_LIMITS_BEGIN', 'CS_LIMITS_OK',
  'CS_PROCESS_CREATE_BEGIN', 'CS_PROCESS_CREATE_OK', 'CS_JOB_ASSIGN_BEGIN', 'CS_JOB_ASSIGN_OK',
  'CS_OWNER_WRITE_BEGIN', 'CS_OWNER_WRITE_OK', 'CS_RESUME_BEGIN', 'CS_RESUME_OK',
  'CS_WAIT_BEGIN', 'CS_CHILD_EXIT', 'CS_HOST_EXIT', 'CS_CLEANUP',
  'JS_ENTER', 'JS_PROTOCOL_ENV_OK', 'JS_LOOPBACK_LISTEN_BEGIN', 'JS_LOOPBACK_LISTEN_OK', 'JS_READY_WRITE_BEGIN', 'JS_READY_WRITE_QUEUED',
])
function jobStageRow(line) {
  const m = /^OFM_JOB_STAGE ([A-Z_]+)(?: (\d{1,5}))?$/.exec(line.trim())
  if (!m || !jobStages.has(m[1])) return null
  return { stage: m[1], ...(m[1] === 'PS_WIN32_ERROR' && m[2] ? { windowsError: Number(m[2]) } : {}) }
}

if (mode === 'supervisor-smoke') {
  assert.match(relative, /diagnostic-head$/i)
  const variant = process.argv[3]
  assert.ok(['valid-open', 'valid-eof', 'invalid-open'].includes(variant))
  const { powershell, windowsSystem } = await import(new URL('src/plugin-platform/helpers/filesystem.mjs', repo))
  const root = await fs.mkdtemp(path.join(await fs.realpath(process.env.RUNNER_TEMP), 'ofm-1386-job-smoke-'))
  const spec = path.join(root, 'literal-测试 [spec].json'), ownerFile = path.join(root, 'diagnostic-owner')
  const isolated = { SystemRoot: process.env.SystemRoot, WINDIR: process.env.SystemRoot, COMSPEC: windowsSystem('cmd.exe'),
    PATH: '', HOME: root, USERPROFILE: root, TMP: root, TEMP: root, TMPDIR: root }
  const script = new URL('src/plugin-platform/helpers/windows-job.ps1', repo)
  const { fileURLToPath } = await import('node:url')
  const valid = variant !== 'invalid-open'
  try {
    await fs.writeFile(spec, JSON.stringify({ executable: process.execPath, args: ['-e', "process.stdout.write('OFM_SMOKE_OK')"],
      cwd: root, hostPid: valid ? process.pid : String(process.pid), ownerFile, maxProcesses: 16, maxMemoryBytes: 1024 * 1024 * 1024 }), {flag: 'wx'})
    const start = performance.now()
    const outcome = await new Promise(resolve => {
      const child = spawn(powershell(), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(script), '-Spec', spec],
        { cwd: root, env: isolated, windowsHide: true, stdio: ['pipe','pipe','pipe'] })
      let stdout = '', stderr = '', timedOut = false, tooLarge = false
      const timer = setTimeout(() => { timedOut = true; child.kill() }, 20000)
      child.stdin.on('error', () => {})
      if (variant === 'valid-eof') child.stdin.end()
      child.stdout.on('data', bytes => {
        stdout += bytes.toString('utf8')
        if (stdout.length > 4096) { tooLarge = true; child.kill() }
      })
      child.stderr.on('data', bytes => {
        stderr += bytes.toString('utf8')
        if (stderr.length > 65536) { tooLarge = true; child.kill() }
      })
      child.once('error', () => { clearTimeout(timer); resolve({ status: 'spawn-error', success: false }) })
      child.once('close', code => {
        clearTimeout(timer)
        resolve({ status: timedOut ? 'timeout' : tooLarge ? 'output-limit' : 'exited', code, stdout, stderr })
      })
    })
    for (const line of (outcome.stderr ?? '').split(/\r?\n/)) {
      const record = jobStageRow(line)
      if (record) console.log('OFM_JOB_SMOKE_STAGE ' + JSON.stringify({variant, ...record}))
    }
    const ownerWritten = await fs.lstat(ownerFile).then(() => true, () => false)
    const passed = outcome.status === 'exited' && (valid
      ? outcome.code === 0 && ownerWritten && outcome.stdout.trim() === 'OFM_SMOKE_OK'
      : outcome.code === 127 && !ownerWritten && outcome.stderr.split(/\r?\n/).includes('HELPER_WINDOWS_JOB_FAILED'))
    console.log('OFM_JOB_SMOKE_RESULT ' + JSON.stringify({ variant, status: outcome.status,
      ...(Number.isInteger(outcome.code) ? {exitCode: outcome.code} : {}), ownerWritten, passed, elapsedMs: Math.round(performance.now() - start) }))
    process.exitCode = Number(!passed)
  } finally {
    assert.match(path.basename(root), /^ofm-1386-job-smoke-/)
    await fs.rm(root, { recursive: true, force: true })
  }
} else if (mode === 'acl-compare') {
  assert.match(relative, /^ofm-1386-head$/i)
  const { testEnvironment } = await import(new URL('scripts/test-environment.mjs', repo))
  const base = { ...testEnvironment(), RUNNER_ENVIRONMENT: 'github-hosted', RUNNER_TEMP: process.env.RUNNER_TEMP }
  const safeKeys = /^(?:systemroot|windir|systemdrive|comspec|pathext|path|temp|tmp|home|userprofile|localappdata|appdata|programdata|programfiles(?:\(x86\))?|commonprogramfiles(?:\(x86\))?|programw6432|homedrive|homepath|username|userdomain|computername|processor_architecture|processor_architew6432|number_of_processors|os|sessionname|public|allusersprofile)$/i
  const ordinary = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => safeKeys.test(key))),
    RUNNER_ENVIRONMENT: 'github-hosted', RUNNER_TEMP: process.env.RUNNER_TEMP }
  let failed = false
  for (const [kind, env] of [
    ['filtered-with-preload', { ...base, NODE_OPTIONS: '--import "' + new URL('scripts/lib/offline-preload.mjs', repo).href + '"' }],
    ['filtered-no-preload', base],
    ['os-whitelist-no-preload', ordinary],
    ['filtered-with-preload-repeat', { ...base, NODE_OPTIONS: '--import "' + new URL('scripts/lib/offline-preload.mjs', repo).href + '"' }],
  ]) {
    const started = performance.now()
    let outcome = 'ok'
    try {
      const { stdout } = await execute(process.execPath, [process.argv[1], 'acl-sample'], { env, timeout: 45000, windowsHide: true, maxBuffer: 65536 })
      const m = /^ACL_SAMPLE_MS ([0-9]{1,6})$/m.exec(stdout)
      outcome = m ? Number(m[1]) : 'unknown'
    } catch (error) { outcome = error.killed ? 'timeout' : 'failed' }
    failed ||= typeof outcome !== 'number'
    console.log('OFM_ACL_COMPARE ' + JSON.stringify({ profile: kind, helperMs: typeof outcome === 'number' ? outcome : null,
      outcome: typeof outcome === 'number' ? 'ok' : outcome, elapsedMs: Math.round(performance.now() - started) }))
  }
  process.exitCode = Number(failed)
} else if (mode === 'acl-sample') {
  assert.match(relative, /^ofm-1386-head$/i)
  const { protectDirectory } = await import(new URL('src/plugin-platform/helpers/filesystem.mjs', repo))
  const root = await fs.mkdtemp(path.join(await fs.realpath(process.env.RUNNER_TEMP), 'ofm-1386-acl-sample-'))
  try {
    const started = performance.now()
    await protectDirectory(path.join(root, 'private'))
    console.log('ACL_SAMPLE_MS ' + Math.round(performance.now() - started))
  } finally {
    assert.match(path.basename(root), /^ofm-1386-acl-sample-/)
    await fs.rm(root, {recursive:true,force:true})
  }
} else if (mode === 'probe') {
  const { testEnvironment } = await import(new URL('scripts/test-environment.mjs', repo))
  const { cleanPowerShellEnv } = await import(new URL('src/plugin-platform/windows-powershell.mjs', repo))
  const { powershell, processOptions } = await import(new URL('src/plugin-platform/helpers/filesystem.mjs', repo))
  // These are diagnostic OS keys only, not API keys or inherited application config.
  const osKeys = /^(?:systemroot|windir|systemdrive|comspec|pathext|path|temp|tmp|home|userprofile|localappdata|appdata|programdata|programfiles(?:\(x86\))?|commonprogramfiles(?:\(x86\))?|programw6432|homedrive|homepath|username|userdomain|computername|processor_architecture|processor_architew6432|number_of_processors|os|sessionname|public|allusersprofile)$/i
  const ordinary = Object.fromEntries(Object.entries(process.env).filter(([key]) => osKeys.test(key)))
  const stripped = testEnvironment()
  const strippedProfile = await fs.mkdtemp(path.join(await fs.realpath(process.env.RUNNER_TEMP), 'ofm-1386-ps-probe-'))
  const shellProfiles = [
    ['test-filtered', stripped],
    ['windows-basics', ordinary],
    ['helper-private', { SystemRoot: process.env.SystemRoot, WINDIR: process.env.SystemRoot, COMSPEC: path.join(process.env.SystemRoot, 'System32', 'cmd.exe'), PATH: '', HOME: strippedProfile, USERPROFILE: strippedProfile, TMP: strippedProfile, TEMP: strippedProfile, TMPDIR: strippedProfile }],
  ]
  const probes = [
    ['shell-baseline', '[Console]::WriteLine("OK")'],
    // Fixed scratch directory only. No path, account, SID or security descriptor is printed.
    ['existing-ntfs-read', '$null=[System.IO.Directory]::GetAccessControl($env:OFM_PHASE_DIAG_TEMP);[Console]::WriteLine("OK")'],
  ]
  let probeFailed = false
  try {
    for (const [envName, env] of shellProfiles) for (const [phase, body] of probes) {
      const start = performance.now()
      let outcome = 'unknown'
      try {
        const encoded = Buffer.from(`$ErrorActionPreference='Stop';${body}`, 'utf16le').toString('base64')
        const { stdout } = await execute(powershell(), ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
          ...processOptions, env: { ...cleanPowerShellEnv(env), OFM_PHASE_DIAG_TEMP: strippedProfile },
        })
        outcome = stdout.trim() === 'OK' ? 'ok' : 'malformed'
      } catch (error) {
        outcome = error?.killed || error?.code === 'ETIMEDOUT' ? 'timeout' : error?.code === 'ENOENT' ? 'executable-missing' : 'shell-failed'
      }
      probeFailed ||= outcome !== 'ok'
      console.log('OFM_WINDOWS_PROBE ' + JSON.stringify({ profile: envName, phase, elapsedMs: Math.round(performance.now() - start), outcome }))
    }
  } finally {
    assert.ok(path.basename(strippedProfile).startsWith('ofm-1386-ps-probe-'))
    await fs.rm(strippedProfile, { recursive: true, force: true })
  }
  process.exitCode = Number(probeFailed)
} else {
  if (mode === 'instrument') assert.match(relative, /diagnostic-head$/i, 'instrument only the separate diagnostic worktree')
  const previous = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { encoding: 'utf8' })
  assert.equal(previous.trim(), '', 'enable trace only on a pristine exact checkout')
  const trace = `
const ofmPhaseEpoch = performance.now()
const ofmJobStageNames = new Set(${JSON.stringify([...jobStages])})
function ofmConsumeJobStderr(bytes, cursor) {
  try {
    const rows = (cursor.tail + bytes.toString('ascii')).split('\\n')
    cursor.tail = rows.pop().slice(-128)
    for (const row of rows) {
      const match = /^OFM_JOB_STAGE ([A-Z_]+)(?: (\\d{1,5}))?$/.exec(row.trim())
      if (!match || !ofmJobStageNames.has(match[1])) continue
      const data = { phase: match[1], atMs: Math.round(performance.now() - ofmPhaseEpoch) }
      if (match[1] === 'PS_WIN32_ERROR' && match[2]) data.windowsError = Number(match[2])
      console.log('OFM_WINDOWS_JOB ' + JSON.stringify(data))
    }
  } catch {}
}
function ofmJobChildExit(code, signal) {
  try {
    console.log('OFM_WINDOWS_JOB ' + JSON.stringify({ phase: 'PS_CHILD_EXIT', atMs: Math.round(performance.now() - ofmPhaseEpoch),
      ...(Number.isSafeInteger(code) ? {exitCode: code} : {}), signalled: signal !== null }))
  } catch {}
}

const ofmPhaseCodes = new Set([
  'HELPER_CANCELLED','HELPER_TIMEOUT','HELPER_REMOTE_FAILED','HELPER_PROCESS_EXITED','HELPER_PROCESS_FAILED',
  'HELPER_AUTHORIZATION_REQUIRED','HELPER_POLICY_DENIED','HELPER_PROTOCOL_ERROR','HELPER_PORT_BOUNDARY',
  'HELPER_STORAGE_UNSAFE','HELPER_STORAGE_FAILED','HELPER_NOT_READY','HELPER_RECOVERY_REQUIRED',
  'MAGPIE_LAUNCHER_CANCELLED','MAGPIE_LAUNCHER_NOT_READY','MAGPIE_LAUNCHER_TIMEOUT','MAGPIE_LAUNCHER_FAILED',
  'MAGPIE_LAUNCHER_DENIED','MAGPIE_LAUNCHER_OWNERSHIP_FAILED','MAGPIE_LAUNCHER_ADAPTER_OWNERSHIP_FAILED',
  'MAGPIE_LAUNCHER_UNSAFE_PATH','MAGPIE_LAUNCHER_STOP_FAILED','MAGPIE_LAUNCH_FAILED','MAGPIE_NOT_READY',
  'MAGPIE_CLOSED','MAGPIE_CANCELLED','ENOENT','EPERM','EACCES','ETIMEDOUT'
])
function ofmPhaseEvent(phase, event, ms, error) {
  try {
    console.log('OFM_WINDOWS_PHASE ' + JSON.stringify({ phase, event, atMs: Math.round(performance.now() - ofmPhaseEpoch),
      ...(ms === undefined ? {} : { elapsedMs: Math.round(ms) }),
      ...(error ? { reason: ofmPhaseCodes.has(error.code) ? error.code : error.killed === true ? 'child-terminated' : 'unknown' } : {}) }))
  } catch {}
}
async function ofmPhase(phase, operation) {
  const start = performance.now()
  ofmPhaseEvent(phase, 'begin')
  try { const result = await operation(); ofmPhaseEvent(phase, 'ok', performance.now() - start); return result }
  catch (error) { ofmPhaseEvent(phase, 'error', performance.now() - start, error); throw error }
}
`
  function exactOnce(s, reg, repl) {
    const count = [...s.matchAll(new RegExp(reg.source, 'gm'))].length
    assert.equal(count, 1, 'phase probe expected exactly one matching instruction on pinned source')
    return s.replace(reg, repl)
  }
  function wrapLine(s, re, phase) {
    return exactOnce(s, re, (_, indent, prefix, operation, semicolon = '') => `${indent}${prefix}await ofmPhase('${phase}', () => ${operation})${semicolon}`)
  }
  const operations = [
    [/^(\s*)(.*?)(?:await )(protectDirectory\(dataDir\))([;]?)(?=[ \r\n]|$)/m,'profile-acl'],
    [/^(\s*)(.*?)(?:await )(managerLock\(dataDir\))([;]?)(?=[ \r\n]|$)/m,'profile-lock'],
    [/^(\s*)(helper = )await (manager\.start\([^\n]+?\))([;]?)$/m,'job-bootstrap'],
    [/^(\s*)(info = )await (helper\.call\(['"]launch['"],[^\n]+?\))([;]?)$/m,'wrapper-launch-rpc'],
    [/^(\s*)(ownership = )await (verifyChild\(info, rootPid, input\.executable\))([;]?)(?=[ \r\n]|$)/m,'launch-child-ownership'],
    [/^(\s*)(const actual = )await (verifyChild\(info, rootPid, input\.executable\))([;]?)$/m,'ready-child-ownership'],
    [/^(\s*)()await (helper\.call\(['"]check['"],[^\n]+?\))([;]?)$/m,'wrapper-check-rpc'],
  ]
  function launcher(s) {
    for (const [reg, phase] of operations) s = wrapLine(s, reg, phase)
    s = exactOnce(s, /abort = \(\) => controller\.abort\(\), timer = setTimeout\(abort, readyTimeoutMs\)/, () => "abort = () => { ofmPhaseEvent('launcher-input-abort', 'reached'); controller.abort() }, timer = setTimeout(() => { ofmPhaseEvent('launcher-local-deadline', 'reached'); controller.abort() }, readyTimeoutMs)")
    s = exactOnce(s, /(if \(cleanupRequired\) fail(?:12)?\(['"]MAGPIE_LAUNCHER_STOP_FAILED['"]\);?\n\s*)(throw safe(?:3)?\(error\))/, (_, left, right) => left + "ofmPhaseEvent('launcher-typed-error', 'error', undefined, error);\n          " + right)
    return s
  }
  function product(s) {
    s = exactOnce(s, /readyTimer = setTimeout\(\(\) => readyController\.abort\(\), this\.#options\.readyTimeoutMs\)/, () => "readyTimer = setTimeout(() => { ofmPhaseEvent('product-ready-deadline', 'reached'); readyController.abort() }, this.#options.readyTimeoutMs)")
    s = exactOnce(s, /(throw current\.aborted \? new WorkbenchError\(['"]MAGPIE_CANCELLED['"]\) : safe\(error, ['"]MAGPIE_LAUNCH_FAILED['"]\))/, (_, line) => "ofmPhaseEvent('product-input-error', 'error', undefined, error);\n        " + line)
    return s
  }
  function helper(s) {
    for (const [reg, phase] of [
      [/^(\s*)()await (verifyRootPid\(pid, this\.#process\.pid, this\.#launch\.executable\))([;]?)$/m,'helper-root-pid-ownership'],
      [/^(\s*)()await (verifyPort\(message\.port, this\.#pid, this\.#nonce, this\.#scope\.sessionId, this\.#controller\.signal\))([;]?)$/m,'helper-adapter-loopback'],
    ]) s = wrapLine(s, reg, phase)
    s = exactOnce(s, /(this\.#process = spawn(?:\d+)?\(command, args, \{[^\n]+\}\);?)/, (_, line) => line + "\n    ofmPhaseEvent('windows-job-wrapper-spawn', 'issued');")
    s = exactOnce(s, /(this\.#process\.stderr\.on\(['"]data['"], (?:\(?bytes\)?) => \{)/,
      (_, head) => "const ofmJobStderr = { tail: '' };\n    " + head + " ofmConsumeJobStderr(bytes, ofmJobStderr); ")
    s = exactOnce(s, /(this\.#process\.once\(['"]exit['"], )\(\) => \{/, (_, lead) => lead + "(code, signal) => { ofmJobChildExit(code, signal);")
    s = exactOnce(s, /(if \(this\.#state === ['"]starting['"]\) \{\n\s*)(if \(message\.type)/, (_, left, right) => left + "ofmPhaseEvent('helper-first-rpc-frame', 'received');\n      " + right)
    s = exactOnce(s, /(#break\(error\) \{)/, (_, line) => line + "\n    ofmPhaseEvent('helper-session-error', 'error', undefined, error);")
    return s
  }
  function section(s, start, end, instrument) {
    const from = s.indexOf(start), to = s.indexOf(end, from + start.length)
    assert.ok(from >= 0 && to > from, 'expected section boundaries on pinned source')
    return s.slice(0, from) + instrument(s.slice(from, to)) + s.slice(to)
  }
  function jobShell(s) {
    s = exactOnce(s, /(\$ErrorActionPreference = 'Stop'\n)/, (_, l) => l + "function OfmDiag([string]$stage) { try { [Console]::Error.WriteLine('OFM_JOB_STAGE ' + $stage) } catch {} }\n")
    function traceLine(source, exact, before, after) {
      const rows = source.split('\n')
      const found = rows.map((line, index) => line.trim() === exact ? index : -1).filter(index => index !== -1)
      assert.equal(found.length, 1, 'expected exact PowerShell spec phase')
      const index = found[0], line = rows[index], indent = line.slice(0, line.indexOf(line.trim()))
      rows.splice(index, 1, ...before.map(name => indent + "OfmDiag '" + name + "'"), line, ...after.map(name => indent + "OfmDiag '" + name + "'"))
      return rows.join('\n')
    }
    s = traceLine(s, '$stream = [System.IO.File]::OpenRead($Spec)', ['PS_ENTER','PS_FILE_OPEN_BEGIN'], ['PS_FILE_OPEN_OK'])
    s = traceLine(s, 'try { $text = $reader.ReadToEnd() } finally { $reader.Dispose() }', ['PS_UTF8_DECODE_BEGIN'], ['PS_UTF8_DECODE_OK'])
    s = traceLine(s, "[void][System.Reflection.Assembly]::Load('System.Web.Extensions, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35')", ['PS_FRAMEWORK_LOAD_BEGIN'], ['PS_FRAMEWORK_LOAD_OK'])
    s = traceLine(s, '$launch = $parser.DeserializeObject($text)', ['PS_JSON_DESERIALIZE_BEGIN'], ['PS_JSON_DESERIALIZE_OK','PS_TYPED_VALIDATION_BEGIN'])
    s = exactOnce(s, /^(  Add-Type[^\n]+)$/m, (_, l) => "  OfmDiag 'PS_SPEC_READ'\n  OfmDiag 'PS_COMPILE_BEGIN'\n" + l + "\n  OfmDiag 'PS_COMPILE_OK'\n  OfmDiag 'PS_RUN_ENTER'")
    s = exactOnce(s, /^(  exit \$code)$/m, (_, l) => "  OfmDiag 'PS_RUN_EXIT'\n" + l)
    s = exactOnce(s, /^(  \[Console\]::Error\.WriteLine\('HELPER_WINDOWS_JOB_FAILED'\))$/m, (_, l) => [
      "  $ofmError = $_.Exception",
      "  for ($i=0; $ofmError.InnerException -and $i -lt 5; $i++) { $ofmError=$ofmError.InnerException }",
      "  if ($ofmError -is [System.ComponentModel.Win32Exception] -and $ofmError.NativeErrorCode -ge 0 -and $ofmError.NativeErrorCode -lt 100000) { OfmDiag ('PS_WIN32_ERROR ' + $ofmError.NativeErrorCode) } else { OfmDiag 'PS_FIXED_ERROR' }",
      l,
    ].join('\n'))
    return s
  }
  function jobNative(s) {
    s = exactOnce(s, /(    public static int Run\()/, (_, l) => "    static void OfmDiag(string stage) { try { Console.Error.WriteLine(\"OFM_JOB_STAGE \" + stage); } catch {} }\n" + l)
    const stages = [
      [/^(            host = OpenProcess[^\n]+\n            if \(host == IntPtr.Zero\)[^\n]+)$/m,'CS_HOST_OPEN_BEGIN','CS_HOST_OPEN_OK'],
      [/^(            job = CreateJobObject[^\n]+\n            if \(job == IntPtr.Zero\)[^\n]+)$/m,'CS_JOB_CREATE_BEGIN','CS_JOB_CREATE_OK'],
      [/^(            if \(!SetInformationJobObject[^\n]+)$/m,'CS_LIMITS_BEGIN','CS_LIMITS_OK'],
      [/^(            if \(!CreateProcess[^\n]+)$/m,'CS_PROCESS_CREATE_BEGIN','CS_PROCESS_CREATE_OK'],
      [/^(            if \(!AssignProcessToJobObject[^\n]+\n            assigned = true;)$/m,'CS_JOB_ASSIGN_BEGIN','CS_JOB_ASSIGN_OK'],
      [/^(            File.WriteAllText\(ownerFile,[^\n]+)$/m,'CS_OWNER_WRITE_BEGIN','CS_OWNER_WRITE_OK'],
      [/^(            if \(ResumeThread[^\n]+)$/m,'CS_RESUME_BEGIN','CS_RESUME_OK'],
    ]
    for (const [re, a, b] of stages) s = exactOnce(s, re, (_, l) => '            OfmDiag("' + a + '");\n' + l + '\n            OfmDiag("' + b + '");')
    s = exactOnce(s, /^(        bool assigned = false;)$/m, (_, l) => l + '\n        OfmDiag("CS_ENTER");')
    s = exactOnce(s, /^(            uint reason = WaitForMultipleObjects[^\n]+)$/m, (_, l) => '            OfmDiag("CS_WAIT_BEGIN");\n' + l)
    s = exactOnce(s, /^(            if \(reason == 1\) return 125;)[^\n]*$/m, () => '            if (reason == 1) { OfmDiag("CS_HOST_EXIT"); return 125; }')
    s = exactOnce(s, /^(            return unchecked\(\(int\)code\);)$/m, (_, l) => '            OfmDiag("CS_CHILD_EXIT");\n' + l)
    s = exactOnce(s, /^(        } finally \{)$/m, (_, l) => l + '\n            OfmDiag("CS_CLEANUP");')
    return s
  }
  function jobWorker(s) {
    s = exactOnce(s, /^(if \(!posix\) \{\n  const nonce)/m, (_, l) => l.replace('  const nonce', "  const ofmJobDiag = stage => { try { process.stderr.write('OFM_JOB_STAGE ' + stage + '\\n') } catch {} }\n  ofmJobDiag('JS_ENTER')\n  const nonce"))
    s = exactOnce(s, /^(  const send = message => process.stdout.write.*)$/m, (_, l) => "  ofmJobDiag('JS_PROTOCOL_ENV_OK')\n" + l)
    s = exactOnce(s, /^(  await new Promise\(\(resolve, reject\) => \{ control.once[^\n]+)$/m, (_, l) => "  ofmJobDiag('JS_LOOPBACK_LISTEN_BEGIN')\n" + l + "\n  ofmJobDiag('JS_LOOPBACK_LISTEN_OK')")
    s = exactOnce(s, /^(  send\(\{ type: 'ready'[^\n]+)$/m, (_, l) => "  ofmJobDiag('JS_READY_WRITE_BEGIN')\n" + l + "\n  ofmJobDiag('JS_READY_WRITE_QUEUED')")
    return s
  }
  const edits = [
    ['src/magpie/launcher.mjs', launcher],
    ['src/magpie/index.mjs', product],
    ['src/plugin-platform/helpers/process.mjs', helper],
    ['src/plugin-platform/dist/host.mjs', s => product(
      section(
        section(s, 'async function initializeLauncher(options)', '// src/magpie/product.mjs', launcher),
        '// src/plugin-platform/helpers/process.mjs', '// src/plugin-platform/helpers/index.mjs', helper,
      ),
    )],
  ]
  const jobEdits = [
    ['src/plugin-platform/helpers/windows-job.ps1', jobShell],
    ['src/plugin-platform/helpers/windows-job.cs', jobNative],
    ['src/magpie/launcher-worker.mjs', jobWorker],
  ]
  const changes = []
  for (const [name, apply] of [...edits, ...jobEdits]) {
    const url = new URL(name, repo)
    changes.push([url, (edits.some(row => row[0] === name) ? trace : '') + apply((await fs.readFile(url, 'utf8')).replace(/\r\n/g, '\n'))])
  }
  if (mode === 'check-instrumentation') {
    for (const [url, source] of changes) if (url.pathname.endsWith('.mjs')) execFileSync(process.execPath, ['--input-type=module', '--check'], { input: source })
    console.log('Seven exact sources accepted trace-only splices; all JavaScript parsed; no files written.')
  } else {
    for (const [file, source] of changes) await fs.writeFile(file, source)
    console.log('Diagnostic-only trace markers inserted; no thresholds, security checks, filesystem or network policy altered.')
  }
}
