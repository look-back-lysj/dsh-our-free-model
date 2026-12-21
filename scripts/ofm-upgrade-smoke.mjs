import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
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
  const started = performance.now()
  const child = spawn(process.execPath, [
    '--import', guard,
    'service-host.mjs',
    '--no-refresh',
    '--port', '0',
    '--data-dir', home
  ], {
    cwd: staged.get(version),
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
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

  const trace = (...values) =>
    console.log('TRACE', version, name, ...values)

  const codes = new Set()
  const known = /\b(?:ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|EACCES|EPERM|ENOENT|EEXIST|EADDRINUSE|ETIMEDOUT|HELPER_STORAGE_UNSAFE|LH_STORAGE_UNSAFE|OFM_TEST_NETWORK_BLOCKED|ERR_UNHANDLED_REJECTION|ERR_INVALID_ARG_TYPE|ERR_INVALID_URL|ERR_DLOPEN_FAILED)\b/g

  let tail = ''
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', chunk => {
    const block = tail + chunk
    for (const code of block.match(known) ?? []) {
      codes.add(code)
    }
    tail = block.slice(-80)
  })

  child.stdin.on('error', () => {})

  const elapsed = () =>
    Math.floor(performance.now() - started)

  function report(event, code, signal) {
    const safeSignal = [
      'SIGTERM', 'SIGKILL', 'SIGINT', 'SIGBREAK'
    ].includes(signal)
      ? signal
      : signal ? 'OTHER' : 'NONE'

    trace(
      event,
      Number.isInteger(code) ? code : 'NONE',
      safeSignal,
      elapsed()
    )
  }

  child.once('exit', (code, signal) =>
    report('EXIT', code, signal)
  )

  const exit = new Promise(resolve => {
    child.once('close', (code, signal) => {
      report('CLOSE', code, signal)

      // 等标准错误管道彻底关闭后再输出白名单错误码。
      for (const code of codes) trace(code)
      resolve([code, signal])
    })
  })

  const lines = createInterface({ input: child.stdout })
  let late = false

  function deadline() {
    if (late) return
    late = true
    process.exitCode = 1
    trace('MISSED_30S', elapsed())

    for (const [label, suffix] of [
      ['HOME_CREATED', ''],
      ['LOCK_CREATED', 'service.lock'],
      ['SETTINGS_CREATED', 'settings.json'],
      ['NATIVE_CREATED', 'native-product']
    ]) {
      if (fs.existsSync(path.join(home, suffix))) {
        trace(label)
      }
    }
  }

  const gate = setTimeout(
    deadline,
    Math.max(0, 30000 - elapsed())
  )

  let limit

  try {
    phase = 'HANDSHAKE'

    const message = await new Promise((resolve, reject) => {
      let settled = false

      function finish(reason, msg) {
        if (settled) return
        settled = true

        const ms = elapsed()
        if (ms >= 30000) deadline()

        clearTimeout(gate)
        clearTimeout(limit)
        trace(reason, ms)

        if (ms >= 120000 || reason === 'LIMIT_120S') {
          phase = 'DIAGNOSTIC_TIMEOUT'
          reject(Error(phase))
        } else if (!msg) {
          phase = reason
          reject(Error(reason))
        } else {
          resolve(msg)
        }
      }

      limit = setTimeout(
        () => finish('LIMIT_120S'),
        Math.max(0, 120000 - elapsed())
      )

      child.once('error', () => finish('SPAWN_ERROR'))
      lines.once('close', () => finish('HANDSHAKE_EOF'))

      lines.on('line', line => {
        if (line.length > 4096) return

        let msg
        try {
          msg = JSON.parse(line)
        } catch {
          return
        }

        if (msg?.protocol === 'ofm-desktop-ready/v1') {
          finish('READY', msg)
        }

        if (msg?.protocol === 'ofm-desktop-error/v1') {
          finish('HOST_ERROR', msg)
        }
      })
    })

    if (message.protocol === 'ofm-desktop-error/v1') {
      const allowed = [
        'START_FAILED', 'DATA_DIRECTORY_IN_USE',
        'PORT_BIND_FAILED', 'LOCAL_HUB_STORAGE_FAILED',
        'DATA_DIRECTORY_CREATE_FAILED',
        'DATA_DIRECTORY_LOCK_FAILED',
        'SERVICE_STORAGE_FAILED', 'MODULE_LOAD_FAILED',
        'RUNTIME_INIT_FAILED', 'CHANNEL_INIT_FAILED'
      ]
      phase = allowed.includes(message.code) ? message.code : 'HOST_REPORTED_ERROR'
      throw new Error('HOST_FAILED')
    }

    if (late) {
      phase = 'LATE_READY'
      child.stdin.end('shutdown\n')

      const remaining = Math.max(
        0,
        Math.min(1000, 120000 - elapsed())
      )

      await Promise.race([
        exit,
        new Promise(resolve =>
          setTimeout(resolve, remaining).unref()
        )
      ])

      throw Error(phase)
    }

    phase = 'HANDSHAKE_IDENTITY'
    check(message.pid === child.pid)
    check(message.product === 'our-free-model-standalone')
    phase = 'HANDSHAKE_PORT'
    check(Number.isInteger(message.port))
    check(message.port > 0 && message.port <= 65535)

    const origin = `http://127.0.0.1:${message.port}`
    phase = 'HANDSHAKE_URL'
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

    return settings
  } finally {
    clearTimeout(gate)
    clearTimeout(limit)

    // 管道可能早于 Windows 进程退出通知关闭。
    if (phase === 'HANDSHAKE_EOF' &&
        child.exitCode === null && child.signalCode === null) {
      await Promise.race([
        exit,
        new Promise(resolve => setTimeout(resolve, 500))
      ])
    }

    if (child.pid &&
        child.exitCode === null && child.signalCode === null) {
      trace('HARNESS_KILL')
      child.kill()
    }

    await exit
    lines.close()
  }
}

async function run(version, name, expected) {
  try {
    const actual = await start(version, name)

    if (expected) {
      phase = 'PRESERVE'
      for (const key of [
        'forwardKey',
        'managementKey',
        'standaloneLanEnabled',
        'standaloneLanPort'
      ]) {
        check(Object.hasOwn(expected, key))
        check(actual[key] === expected[key])
      }
    }

    console.log('PASS', version, name)
    return actual
  } catch {
    process.exitCode = 1
    console.log('FAIL', version, name, phase)
  }
}

// 冷机第一个启动的 OFM 进程必须是旧版。
const old = await run('3.1.0', 'upgrade')

if (old) {
  // 使用旧版实际创建并正常关闭的数据目录。
  await run('3.2.1', 'upgrade', old)
} else {
  console.log('BLOCKED REAL_UPGRADE')

  // 单独验证旧配置格式兼容性。
  // 不读取失败的旧版目录，也不计入真实升级通过。
  try {
    const { randomBytes } = await import('node:crypto')
    const key = () =>
      'ofm-' + randomBytes(24).toString('base64url')

    const fixture = {
      forwardKey: key(),
      managementKey: key(),
      standaloneLanEnabled: false,
      standaloneLanPort: 23456
    }

    const dir = path.join(root, 'synthetic')
    fs.mkdirSync(dir)
    fs.writeFileSync(
      path.join(dir, 'settings.json'),
      JSON.stringify(fixture),
      { flag: 'wx' }
    )

    await run('3.2.1', 'synthetic', fixture)
  } catch {
    console.log('FAIL 3.2.1 synthetic FIXTURE')
    process.exitCode = 1
  }
}

// 无论旧版结果如何，验证新版独立的全新目录。
await run('3.2.1', 'fresh')
