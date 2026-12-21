// Diagnostic only. Never ship this file or its instrumented worktree.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'

const exact = '7a2c628ed7a444b34d34875b608c6a58af3f5641'
const mode = process.argv[2]
assert.ok(['probe', 'instrument', 'check-instrumentation'].includes(mode))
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

if (mode === 'probe') {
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
    s = exactOnce(s, /(#break\(error\) \{)/, (_, line) => line + "\n    ofmPhaseEvent('helper-session-error', 'error', undefined, error);")
    return s
  }
  function section(s, start, end, instrument) {
    const from = s.indexOf(start), to = s.indexOf(end, from + start.length)
    assert.ok(from >= 0 && to > from, 'expected section boundaries on pinned source')
    return s.slice(0, from) + instrument(s.slice(from, to)) + s.slice(to)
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
  const changes = []
  for (const [name, apply] of edits) {
    const url = new URL(name, repo)
    changes.push([url, trace + apply((await fs.readFile(url, 'utf8')).replace(/\r\n/g, '\n'))])
  }
  if (mode === 'check-instrumentation') {
    for (const [, source] of changes) execFileSync(process.execPath, ['--input-type=module', '--check'], { input: source })
    console.log('All four exact pinned modules accepted trace-only splices and parsed; no files written.')
  } else {
    for (const [file, source] of changes) await fs.writeFile(file, source)
    console.log('Diagnostic-only trace markers inserted; no thresholds, security checks, filesystem or network policy altered.')
  }
}
