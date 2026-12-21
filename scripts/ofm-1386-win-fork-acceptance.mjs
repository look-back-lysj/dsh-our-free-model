/*
 * Run against a disposable Windows VM only.  This harness tests deployment
 * preparation, not the public release executable itself. Checkout is read-only;
 * file and profile writes are confined to a newly created temp directory.
 * Usage and companion launcher tests: OFM-1386-Windows-acceptance.md.
 */
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const candidate = '187710c488c86042e3d79c909fd01d76e7e4eea3', baseline = 'e9d822be7bc6dc719bb7a9001cdcc308b6f15505'
assert.equal(process.platform, 'win32', 'Real Windows required; Linux skip is not a pass.')
assert.ok(process.env.RUNNER_ENVIRONMENT === 'github-hosted' || process.argv.includes('--confirm-disposable-vm'),
  'Refusing to run outside a GitHub-hosted runner or an explicitly confirmed disposable Windows VM.')
const argv = process.argv.slice(2).filter(arg => arg !== '--confirm-disposable-vm')
assert.ok(argv.length <= 1, 'Expected an optional pre-reviewed Node manifest path.')
assert.equal(process.env.OFM_TEST_ALLOW_NETWORK, undefined, 'Refusing permissive network mode.')
const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
assert.ok([candidate, baseline].includes(head), 'Unexpected checkout')
const patched = head === candidate
const repo = pathToFileURL(process.cwd() + path.sep)
// The known local fixture below, not downloaded Magpie, is the only workbench
// child. Do not inject NODE_OPTIONS into it; the hardened launcher tests assert that.
process.env.OFM_OFFLINE_PRELOAD_NO_CHILD = '1'
await import(new URL('scripts/lib/offline-preload.mjs', repo))
delete process.env.DSH_HOME
delete process.env.DSH_OPENAI_GATEWAY_PORT
process.env.OUR_FREE_MODEL_FREE_TRANSPORT = 'node'
const { apply, inject } = await import(new URL('index.js', repo))
const { fakeContext } = await import(new URL('scripts/lib/fake-kernel.mjs', repo))
const { createOptionalWorkbench } = await import(new URL('src/plugin-platform/dist/host.mjs', repo))
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ofm-1386-windows-acceptance-'))
const exists = file => fs.stat(file).then(() => true, error => {
  if (error.code === 'ENOENT') return false
  throw error
})
const manifest = argv[0] ? JSON.parse((await fs.readFile(argv[0], 'utf8')).replace(/^\uFEFF/, '')) : undefined
const { OFFICIAL_REPOSITORY, LATEST_URL, assetName } = await import(new URL('src/magpie/source.mjs', repo))
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const missing = { platform: `${process.platform}-${process.arch}`, version: '22.24.0', executable: path.join(root, 'unavailable-node.exe'),
  size: 100, sha256: 'a'.repeat(64), license: { spdx: 'MIT', kind: 'host-reviewed', source: 'https://nodejs.org/license',
    path: path.join(root, 'unavailable-LICENSE'), size: 10, sha256: 'b'.repeat(64) } }

try {
  for (const [name, config] of [
    ['missing', {}],
    ['broken', { magpieNodeRuntime: missing }],
    ['lazy manifest', { magpieNodeRuntime: { get platform() { throw new Error('manifest read at boot') } } }],
  ]) {
    const home = path.join(root, 'boot-' + name)
    process.env.DSH_HOME = home
    const ctx = fakeContext({ inject, mounted: ['llm'] })
    try {
      assert.equal(apply(ctx, config), undefined, 'apply must stay synchronous')
      assert.equal(typeof ctx.__captured.adapters[0]?.adapter?.listModels, 'function')
      assert.equal(await exists(path.join(home, 'our-free-model', 'optional-magpie')), false)
      assert.equal(ctx.__logs.some(line => /launcher unavailable|manifest read at boot/.test(line)), false)
      console.log(`PASS boot (${name}): immediate adapter registration, no workbench I/O`)
    } finally {
      for (const dispose of ctx.__disposers.reverse()) await dispose()
    }
  }

  const reviewedMismatch = manifest && { ...manifest, sha256: (manifest.sha256.startsWith('0') ? '1' : '0') + manifest.sha256.slice(1) }
  for (const [name, nodeRuntime, positive] of [
    ['no-config', undefined, false], ['missing-file', missing, false],
    ...(manifest && patched ? [['wrong-expected-digest', reviewedMismatch, false], ['reviewed-runtime', manifest, true]] : []),
  ]) {
    const dataDir = path.join(root, name)
    const warnings = []
    const host = createOptionalWorkbench({ dataDir, nodeRuntime, logger: { warn: warning => warnings.push(warning) },
      managerOptions: { request: () => assert.fail('status must not request anything') } })
    const launcherDir = path.join(dataDir, 'optional-magpie', 'windows-launcher')
    try {
      assert.equal(await exists(dataDir), false, 'construction must not open storage')
      const states = await Promise.all([host.snapshot(), host.snapshot()])
      for (const snapshot of states) {
        assert.equal(snapshot.status.state, 'uninstalled')
        assert.equal(snapshot.readiness.reason, 'MAGPIE_NOT_INSTALLED')
        assert.equal(snapshot.readiness.processConnected, false)
      }
      assert.equal(warnings.length, patched && nodeRuntime && !positive ? 1 : 0)
      assert.equal(warnings.some(row => row.includes(root)), false)
      if (positive) {
        const state = JSON.parse(await fs.readFile(path.join(launcherDir, 'state.json'), 'utf8'))
        assert.deepEqual(state.entries.filter(e => e.state === 'ready').map(e => e.id).sort(),
          ['ofm-workbench-launcher', 'ofm-workbench-node'])
        assert.deepEqual(await fs.readdir(path.join(launcherDir, 'sessions')), [])
        assert.equal(await exists(path.join(launcherDir, '.manager.lock')), true)
      } else {
        assert.equal(await exists(path.join(launcherDir, 'state.json')), false, 'invalid input must not prepare a launcher')
      }
      console.log(`PASS bundled startup (${name}): explicit and lazy; zero running processes`)
    } finally {
      await host.close()
    }
    assert.equal(await exists(path.join(launcherDir, '.manager.lock')), false, 'launcher lock did not close')
  }
  if (!manifest) console.log('NOT_RUN production launcher preparation and activation: no reviewed Node manifest provided.')
  else {
    const testSource = await fs.readFile(new URL('src/magpie/tests/launcher.test.mjs', repo), 'utf8')
    // Reuse exactly the checked-in OFM-owned loopback script from its existing
    // Windows tests. The runner's verified portable Node is the inert CLI bytes.
    const fixture = /^const fixture = String.raw`([\s\S]*?)^`\r?$/m.exec(testSource)?.[1]
    assert.ok(fixture, 'missing checked-in launcher fixture')
    const binary = await fs.readFile(manifest.executable)
    assert.equal(digest(binary), manifest.sha256)
    const tag = 'v1.2.3', name = assetName(manifest.platform)
    const sums = Buffer.from(`${digest(binary)}  ${name}\n`)
    const pair = generateKeyPairSync('ed25519')
    const signature = Buffer.from(sign(null, Buffer.concat([Buffer.from('magpie release 1.2.3\n'), sums]), pair.privateKey).toString('base64') + '\n')
    const files = new Map([[name, binary], ['SHA256SUMS', sums], ['SHA256SUMS.sig', signature]])
    const source = `${OFFICIAL_REPOSITORY}/releases/download/${tag}/`
    const assets = [...files].map(([name, body], i) => ({ id: 100 + i, name, size: body.length, digest: 'sha256:' + digest(body), browser_download_url: source + name }))
    const metadata = Buffer.from(JSON.stringify({ id: 99, tag_name: tag, draft: false, prerelease: false, assets }))
    const requests = [], warnings = [], dataDir = path.join(root, 'production-activation')
    const launcher = path.join(dataDir, 'optional-magpie', 'windows-launcher')
    const pidAlive = pid => { try { process.kill(pid, 0); return true } catch (error) { if (error.code === 'ESRCH') return false; throw error } }
    const host = createOptionalWorkbench({ dataDir, nodeRuntime: manifest, logger: { warn: row => warnings.push(row) },
      managerOptions: {
        // Private test port, never a config/test override to the official pin.
        trustedKeys: [{ id: 'ofm-1386-ephemeral-fixture', publicKey: pair.publicKey.export({ type: 'spki', format: 'pem' }), source: 'In-memory OFM Windows fixture' }],
        timeoutMs: 60000, readyTimeoutMs: 30000, stopTimeoutMs: 30000,
        async request(url) {
          requests.push(url)
          const body = url === LATEST_URL ? metadata : url.startsWith(source) ? files.get(url.slice(source.length)) : undefined
          assert.ok(body, 'transport refuses unknown fixture URL without network')
          return { status: 200, headers: new Headers({ 'content-length': String(body.length) }),
            body: (async function* () { for (let n = 0; n < body.length; n += 65536) yield body.subarray(n, n+65536) })(), cancel() {} }
        },
      },
    })
    try {
      const initial = await host.snapshot()
      assert.equal(initial.readiness.reason, 'MAGPIE_NOT_INSTALLED')
      assert.equal(requests.length, 0)
      const { plan } = await host.dispatch('check', { action: 'download' })
      const downloaded = await host.dispatch('download', { action: 'download', planId: plan.planId })
      assert.equal(downloaded.result.signature.state, 'VERIFIED')
      assert.equal(downloaded.readiness.processConnected, false, 'download cannot launch')
      const profile = path.join(dataDir, 'optional-magpie', 'data', plan.planId)
      await fs.mkdir(profile, { recursive: true })
      await fs.writeFile(path.join(profile, 'web'), fixture)
      await fs.writeFile(path.join(profile, 'fixture-options.json'), '{}')
      if (patched) {
        assert.equal(downloaded.readiness.processRunnable, true)
        assert.equal(await exists(path.join(profile, 'fixture-observed.json')), false)
        assert.equal((await host.dispatch('enable', { version: plan.planId })).readiness.state, 'READY')
        const observed = JSON.parse(await fs.readFile(path.join(profile, 'fixture-observed.json'), 'utf8'))
        assert.equal(observed.discovery, '1')
        assert.equal(observed.noInstall, '1')
        assert.equal(typeof observed.pid, 'number')
        assert.equal(pidAlive(observed.pid), true)
        const responseCode = await host.withConnection(connection => fetch(connection.origin + '/api/settings', {
          headers: connection.headersFor({ method: 'GET', path: '/api/settings' }), redirect: 'manual',
        }).then(async response => { await response.body.cancel(); return response.status }))
        assert.equal(responseCode, 200, 'owned connection must serve authenticated loopback')
        assert.equal((await host.dispatch('disable')).readiness.processConnected, false)
        assert.equal(pidAlive(observed.pid), false, 'disable must terminate the owned CLI')
        assert.deepEqual(warnings, [])
        console.log('PASS candidate production wiring: verified fixture → explicit startup → authenticated loopback → teardown')
      } else {
        assert.equal(downloaded.readiness.reason, 'MAGPIE_LAUNCHER_MISSING')
        await assert.rejects(host.dispatch('enable', { version: plan.planId }), { code: 'MAGPIE_LAUNCHER_MISSING' })
        assert.equal(await exists(path.join(profile, 'fixture-observed.json')), false)
        console.log('PASS baseline control: verified fixture stays installed but cannot start')
      }
      assert.equal(requests.length, 4, 'metadata, checksums, signature, executable all local')
    } finally {
      await host.close()
    }
    assert.equal(await exists(path.join(launcher, '.manager.lock')), false, 'close releases the private launcher root')
  }
} finally {
  assert.match(path.basename(root), /^ofm-1386-windows-acceptance-/)
  assert.equal(path.dirname(root).toLowerCase(), path.resolve(os.tmpdir()).toLowerCase())
  await fs.rm(root, { recursive: true, force: true })
}
