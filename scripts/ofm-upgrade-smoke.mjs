import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'

const root = fs.mkdtempSync(
  path.join(process.env.RUNNER_TEMP, 'OFM 升级测试 ')
)
const source = version =>
  path.join(process.env.RUNNER_TEMP, `ofm-${version}`)

const guard = pathToFileURL(
  path.join(source('3.2.1'), 'scripts/lib/offline-preload.mjs')
).href

const staged = new Map()
let phase = 'INIT'

function check(condition) {
  if (!condition) throw new Error('CHECK_FAILED')
}

async function start(version, name) {
  phase = 'STAGE'
  if (!staged.has(version)) {
    const tools = await import(pathToFileURL(
      path.join(source(version), 'scripts/prepare-desktop.mjs')
    ).href)
    const directory = path.join(root, version, 'service')
    tools.stageDesktopService(directory)
    staged.set(version, path.join(directory, 'packages/desktop'))
  }

  const profile = path.join(root, `用户 ${version}`)
  const home = path.join(root, name)
  const temp = path.join(profile, 'Temp')
  const roaming = path.join(profile, 'AppData/Roaming')
  const local = path.join(profile, 'AppData/Local')

  for (const directory of [temp, roaming, local]) {
    fs.mkdirSync(directory, { recursive: true })
  }

  phase = 'SPAWN'
  const { SystemRoot, ComSpec, PATHEXT } = process.env
  const child = spawn(process.execPath, [
    '--import', guard,
    'service-host.mjs',
    '--no-refresh',
    '--port', '0',
    '--data-dir', home
  ], {
    cwd: staged.get(version),
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
    env: {
      SystemRoot, WINDIR: SystemRoot, ComSpec, PATHEXT,
      PATH: '',
      USERPROFILE: profile, HOME: profile,
      LOCALAPPDATA: local, APPDATA: roaming,
      TEMP: temp, TMP: temp,
      OFM_HOME: home,
      OFM_DESKTOP_VERSION: version,
      OFM_TEST_ALLOW_NETWORK: '0',
      OFM_OFFLINE_PRELOAD_NO_CHILD: '1'
    }
  })

  child.stdin.on('error', () => {})
  const exit = once(child, 'close')
  exit.catch(() => {})
  const lines = createInterface({ input: child.stdout })

  const ready = new Promise((resolve, reject) => {
    lines.on('line', line => {
      if (line.length > 4096) return
      try {
        const message = JSON.parse(line)
        if ([
          'ofm-desktop-ready/v1',
          'ofm-desktop-error/v1'
        ].includes(message.protocol)) resolve(message)
      } catch {}
    })
    lines.once('close', () => reject(new Error('EOF')))
    child.once('error', reject)
  })

  const timer = setTimeout(() => {
    phase = 'HANDSHAKE_TIMEOUT'
    child.kill()
  }, 30000)

  try {
    phase = 'HANDSHAKE'
    const message = await ready
    clearTimeout(timer)

    if (message.protocol === 'ofm-desktop-error/v1') {
      const allowed = [
        'START_FAILED', 'DATA_DIRECTORY_IN_USE',
        'PORT_BIND_FAILED', 'LOCAL_HUB_STORAGE_FAILED',
        'DATA_DIRECTORY_CREATE_FAILED',
        'DATA_DIRECTORY_LOCK_FAILED',
        'SERVICE_STORAGE_FAILED', 'MODULE_LOAD_FAILED',
        'RUNTIME_INIT_FAILED', 'CHANNEL_INIT_FAILED'
      ]
      if (allowed.includes(message.code)) phase = message.code
      throw new Error('HOST_FAILED')
    }

    check(message.pid === child.pid)
    check(message.product === 'our-free-model-standalone')
    check(Number.isInteger(message.port))
    check(message.port > 0 && message.port <= 65535)

    const origin = `http://127.0.0.1:${message.port}`
    check(new URL(message.managementUrl).origin === origin)

    phase = 'HTTP'
    const response = await fetch(`${origin}/health`, {
      redirect: 'error',
      signal: AbortSignal.timeout(5000)
    })
    const health = await response.json()
    check(response.status === 200)
    check(health.ok === true)
    check(health.version === version)
    check(health.service === message.product)

    phase = 'SHUTDOWN'
    child.stdin.end('shutdown\n')
    const stop = setTimeout(() => child.kill(), 10000)
    try {
      check((await exit)[0] === 0)
    } finally {
      clearTimeout(stop)
    }

    phase = 'LOCK'
    check(!fs.existsSync(path.join(home, 'service.lock')))

    phase = 'SETTINGS'
    const settings = JSON.parse(
      fs.readFileSync(path.join(home, 'settings.json'), 'utf8')
    )
    check(typeof settings.forwardKey === 'string')
    check(settings.forwardKey.length > 0)
    check(typeof settings.managementKey === 'string')
    check(settings.managementKey.length > 0)
    check(settings.forwardKey !== settings.managementKey)
    check(settings.standaloneLanEnabled === false)

    console.log('PASS', version, name, 'HTTP SHUTDOWN LOCK SETTINGS')
    return settings
  } finally {
    clearTimeout(timer)
    if (child.exitCode === null && child.signalCode === null) {
      child.kill()
    }
    await exit.catch(() => {})
    lines.close()
  }
}

let previous
for (const [version, name] of [
  ['3.2.1', 'fresh'],
  ['3.1.0', 'upgrade'],
  ['3.2.1', 'upgrade']
]) {
  if (name === 'upgrade' && version === '3.2.1' && !previous) {
    console.log('BLOCKED upgrade requires successful old shutdown')
    process.exitCode = 1
    continue
  }

  try {
    const result = await start(version, name)
    if (version === '3.1.0') {
      previous = result
    } else if (name === 'upgrade') {
      phase = 'PRESERVE'
      check([
        'forwardKey',
        'managementKey',
        'standaloneLanEnabled'
      ].every(key => result[key] === previous[key]))
      console.log('PASS PRESERVE')
    }
  } catch {
    console.log('FAIL', version, name, phase)
    process.exitCode = 1
  }
}