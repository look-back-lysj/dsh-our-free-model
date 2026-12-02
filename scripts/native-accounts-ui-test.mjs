/** Real standalone owner session, native authority, artifact worker and product model bridge.
 * The upstream and authentication adapter are synthetic; no live channel acceptance is claimed. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { startStandalone } from '../packages/standalone/service.mjs'
import { minimalManifest } from '../packages/plugin-sdk/src/vectors.mjs'
import { accountKey, actionEffectsForLocale, formInput, importKindFor, nativeRpc, parseImportSnapshot, presentationUrl, publicModelId, sessionParams, nativeHttpStatus, nativeDiagnostic } from '../packages/standalone/frontend/native-data.mjs'
import { loadPlaywright } from './lib/playwright.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const require = createRequire(import.meta.url)
const playwright = loadPlaywright() ?? (() => { try { return require('D:/Cache/npm-global/node_modules/playwright') } catch { return null } })()
const quiet = { warn() {}, info() {}, log() {} }
const secret = 'synthetic-native-ui-key-never-a-personal-credential'
const scope = { packageId: 'tools-search1api', providerId: 'search1api' }

test('native input, URL, scope and submitted-secret error handling', async () => {
  const effects = ['May claim the upstream CodingPlan entitlement using Max, Pro, then Lite order.',
    'May claim daily token grants', 'May require an interactive captcha in the ZCode app']
  assert.deepEqual(actionEffectsForLocale(effects, 'zh'), ['可能按 Max → Pro → Lite 的顺序领取符合条件的 CodingPlan 权益。',
    '可能领取每日 Token 额度。', '可能需要在 ZCode 应用内完成人机验证。'])
  assert.deepEqual(actionEffectsForLocale(effects, 'en'), effects)
  const schema = { properties: { key: { type: 'string' }, enabled: { type: 'boolean' }, limit: { type: 'integer' }, choice: { type: 'string', enum: ['a', 'b'] } }, required: ['key'] }
  assert.deepEqual(formInput(schema, { key: ' value ', enabled: false, limit: '3', choice: 'a' }), { key: ' value ', enabled: false, limit: 3, choice: 'a' })
  assert.throws(() => formInput(schema, {}), /INPUT_REQUIRED/)
  assert.throws(() => formInput(schema, { key: 'a', limit: 'NaN' }), /INPUT_INVALID/)
  assert.equal(presentationUrl('javascript:alert(1)'), null)
  assert.equal(presentationUrl('https://user:secret@example.com/'), null)
  assert.equal(presentationUrl('http://example.com/'), null)
  assert.equal(presentationUrl('https://login.example.com/device?state=bound'), 'https://login.example.com/device?state=bound')
  const session = { transactionId: 'fixture', nonce: 'bound-nonce', callbackUri: 'ofm://callback', privateState: secret }
  assert.deepEqual(sessionParams(session), { transactionId: 'fixture', nonce: 'bound-nonce', callbackUri: 'ofm://callback' })
  assert.equal(publicModelId(scope, { id: 'provider/model' }), 'subscription:native:tools-search1api:search1api:provider%2Fmodel')
  assert.notEqual(accountKey({ ...scope, accountId: 'a' }), accountKey({ ...scope, accountId: 'b' }))
  assert.equal(importKindFor({ inputSchema: { properties: { selection: { 'x-ofm-importKind': 'cli' } } } }), 'cli')
  assert.equal(importKindFor({}), 'desktop')
  assert.deepEqual(parseImportSnapshot('\uFEFF{"config":{"fixture":true}}', 32), { config: { fixture: true } })
  assert.throws(() => parseImportSnapshot('{}', 192 * 1024 + 1), /IMPORT_FILE_SIZE_INVALID/)
  assert.throws(() => parseImportSnapshot('[1,2]', 5), /IMPORT_JSON_OBJECT_REQUIRED/)
  assert.throws(() => parseImportSnapshot('{"token":"' + secret + '"', 100), error => error.message === 'IMPORT_JSON_INVALID' && !error.message.includes(secret))
  let seen
  await nativeRpc(async (...args) => { seen = args; return { channels: [] } }, undefined, 'channels.list')
  assert.deepEqual(seen[1], { method: 'channels.list', params: {} })
  const denied = Object.assign(new Error('Permission denied'), { status: 403, marker: Symbol() })
  await assert.rejects(nativeRpc(async () => { throw denied }, scope, 'usage.read'), error => error === denied && nativeHttpStatus(error) === 403)
  await assert.rejects(nativeRpc(async () => { throw new TypeError('Network unavailable') }, scope, 'usage.read'), TypeError)
  await assert.rejects(nativeRpc(async () => { throw Object.assign(new Error('IMPORT_SELECTION_INVALID ' + secret), { status: 400 }) },
    scope, 'imports.select', { value: { key: secret } }), error => nativeHttpStatus(error) === 400 &&
    nativeDiagnostic(error) === 'IMPORT_SELECTION_INVALID' && !error.message.includes(secret))
  await assert.rejects(nativeRpc(async () => { throw new Error('Rejected ' + secret) }, scope, 'auth.begin', { input: { nested: { key: secret } } }), error => !error.message.includes(secret) && error.message.includes('[redacted]'))
  await assert.rejects(nativeRpc(async () => { throw new Error('Rejected ' + secret) }, scope, 'imports.select', { value: { keys: { key: secret } } }), error => !error.message.includes(secret))
})

test('native account UI runs through actual standalone APIs and persists account model selection', { timeout: 120000, skip: !playwright && 'Playwright is not installed' }, async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'ofm-native-ui-'))
  let service, upstream, browser
  const originalFetch = globalThis.fetch, previousUpstream = process.env.OFM_TEST_UPSTREAM
  process.env.OFM_TEST_UPSTREAM = 'http://127.0.0.1:1'
  globalThis.fetch = (input, options) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    return ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ? originalFetch(input, options) : Promise.resolve(Response.json({ data: [] }))
  }
  let blockedStarted = 0, blockedCancelled = 0, upstreamCalls = 0, actionCalls = 0, importCalls = 0, selectedImport
  try {
    upstream = http.createServer(async (req, res) => {
      if (req.url !== '/chat') { req.resume(); return res.end('{"data":[]}') }
      upstreamCalls++
      assert.match(req.headers.authorization, /^Bearer synthetic-/)
      for await (const _ of req) {}
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end('data: {"choices":[{"index":0,"delta":{"content":"native-ui-fixture-answer"}}]}\n\ndata: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
    })
    await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve))
    const origin = `http://127.0.0.1:${upstream.address().port}`
    const model = id => ({ id, name: id === 'fixture/one' ? 'Fixture One' : 'Fixture Two', providerId: scope.providerId, operationKinds: ['chat'], contextWindow: null, maxOutput: null, source: { version: '1.0.0', source: 'Synthetic UI mechanism fixture', verifiedAt: null, evidenceRef: null } })
    const models = [model('fixture/one'), model('fixture-two')]
    const method = (id, kind, properties = {}, required = []) => ({ id, kind, label: 'Fixture ' + id, inputSchema: { type: 'object', properties, required }, resumable: false })
    const methods = [method('key', 'api-key', { key: { type: 'string', title: 'Fixture key' } }, ['key']), method('sms', 'form', { phone: { type: 'string', title: 'Fixture phone' } }, ['phone']), method('device', 'device-code'), method('blocking', 'browser'), method('snapshot', 'manual', { selection: { type: 'string', 'x-ofm-importKind': 'cli' } }, ['selection'])]
    const manifest = structuredClone(minimalManifest)
    Object.assign(manifest, { id: scope.packageId, name: 'Synthetic native UI', version: '1.0.0', permissions: { network: [origin, 'https://login.fixture.example'], secrets: [], storage: false } })
    manifest.contributes.providers = [{ id: scope.providerId, name: 'Synthetic native UI', operationKinds: ['chat'], authMethods: methods,
      actions: [{ id: 'checkin', label: 'Fixture check-in', kind: 'checkin', inputSchema: { type: 'object', properties: {} }, outputSchema: { type: 'object' }, idempotent: true, reentrant: false, sideEffects: ['synthetic-checkin'] }] }]
    manifest.contributes.tools = [{ id: 'search', name: 'Fixture search', description: 'Synthetic Search1API form regression', inputSchema: { type: 'object', properties: {
      query: { type: 'string', title: 'Search query', minLength: 1, maxLength: 5000 },
      includeSites: { type: 'array', title: 'Include sites', items: { type: 'string', minLength: 1, maxLength: 253 }, maxItems: 20 },
    }, required: ['query'], additionalProperties: false }, permissions: ['tools.execute'], accountRequired: true, idempotent: true }]
    const sourceDirectory = path.join(directory, scope.packageId); fs.mkdirSync(sourceDirectory)
    fs.writeFileSync(path.join(sourceDirectory, 'main.mjs'), `export function createPlugin(){return {providers:{'${scope.providerId}':{'request.prepare'(input){return {requestId:input.requestId,transport:'sse',url:${JSON.stringify(origin + '/chat')},method:'POST',body:input.input,credentialRef:input.extensions.ofmCredentialRef,responseProtocol:'openai-chat'}}}},tools:{search:{call({input}){return {query:input.query,includeSites:input.includeSites??[]}}}}}}`)
    fs.writeFileSync(path.join(sourceDirectory, 'ofm-plugin.json'), JSON.stringify(manifest))
    fs.writeFileSync(path.join(sourceDirectory, 'LICENSE'), 'MIT synthetic fixture only\n')
    fs.writeFileSync(path.join(sourceDirectory, 'NOTICE'), 'Synthetic fixture, no real upstream validation\n')
    fs.writeFileSync(path.join(sourceDirectory, 'ofm-build.json'), JSON.stringify({ schemaVersion: 1, files: ['main.mjs', 'ofm-plugin.json', 'ofm-build.json', 'LICENSE', 'NOTICE'], licenseFiles: ['LICENSE'], noticeFiles: ['NOTICE'] }))
    const { buildPackage, verifyArtifact } = await import(pathToFileURL(path.resolve(root, '../ofm-extensions/scripts/artifact-lib/index.mjs')).href)
    const artifact = buildPackage({ sourceDirectory, artifactsRoot: path.join(directory, 'artifacts') }), checked = verifyArtifact(artifact.path)
    const complete = () => ({ state: 'completed', credential: { secrets: { access: secret } } })
    const nativeCandidate = { id: 'fixture-native-ui', purpose: 'product', environment: {}, permissionGrants: { 'tools-search1api': ['tools.execute'] }, authHost: { browser: { open: async () => {} } },
      selectImport({ packageId, kind, value }) { importCalls++; assert.equal(packageId, scope.packageId); assert.equal(kind, 'cli'); assert.deepEqual(value, { config: { fixture: true }, keys: { access: secret } }); selectedImport = 'synthetic-import-selection'; return { selection: selectedImport, expiresAt: Date.now() + 900000, source: 'uploaded-json' } },
      snapshot: { contract: 'ofm-native-mechanism/1', packages: [{ root: path.join(artifact.path, 'files'), manifest: checked.runtime.manifest, files: checked.runtime.files, artifactDigest: checked.descriptor.digest, runtimeContentSha256: checked.descriptor.runtimeContentSha256, enabled: true }] },
      trustedProviders: [{ ...scope, artifactDigest: checked.descriptor.digest,
        adapter: { begin: async ({ method, input, signal }) => {
          if (method.id === 'blocking') { blockedStarted++; return new Promise((_resolve, reject) => signal.addEventListener('abort', () => { blockedCancelled++; reject(signal.reason) }, { once: true })) }
          if (method.id === 'sms') return { state: 'waiting', privateState: { phone: input.phone }, presentation: { inputSchema: { type: 'object', properties: { code: { type: 'string', title: 'Fixture code' } }, required: ['code'] } } }
          if (method.id === 'device') return { state: 'waiting', privateState: { secret }, presentation: { url: 'https://login.fixture.example/device', userCode: 'FIXTURE-1234', pollIntervalMs: 600000, secret } }
          if (method.id === 'snapshot') { assert.equal(input.selection, selectedImport); return complete() }
          assert.equal(input.key, secret); return complete()
        }, step: async ({ method, input }) => { if (method.id === 'sms') assert.equal(input.code, '123456'); return complete() }, refresh: async () => ({ secrets: { access: secret } }) },
        credentialBindings: [{ target: 'header', name: 'authorization', secret: 'access', prefix: 'Bearer ' }],
        requestProfiles: { chat: { origin, path: '/chat', method: 'POST', credentialBindings: [{ target: 'header', name: 'authorization', secret: 'access', prefix: 'Bearer ' }] } },
        services: { services: {
          read: { methods: { 'models.list': async () => structuredClone(models), 'models.refresh': async () => structuredClone(models), 'usage.read': async ({ accountRef }) => ({ accountRef, state: 'unknown', fetchedAt: null, windows: [], plan: null, credits: null, calls: null }) } },
          actions: { invoke: async input => { actionCalls++; return { ...input, state: 'succeeded', result: { outcome: 'unconfirmed', fixture: true } } } },
        } },
      }],
    }
    const options = { dataDir: path.join(directory, 'host'), port: 0, refresh: false, nativeCandidate, logger: quiet }
    service = await startStandalone(options)
    const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
    browser = await playwright.chromium.launch({ headless: true, ...(process.env.OFM_BROWSER_PATH ? { executablePath: process.env.OFM_BROWSER_PATH } : fs.existsSync(edge) ? { executablePath: edge } : {}) })
    const context = await browser.newContext({ viewport: { width: 1280, height: 960 } })
    const middlewareIds = ['middleware-nowledge-mem', 'middleware-aelios', 'middleware-respire-memory']
    const middlewarePackages = middlewareIds.map(id => ({ id, state: 'ready' }))
    const managedMiddlewareStatus = ({ nowledgeEnabled = true, aeliosEnabled = false } = {}) => ({
      packages: middlewarePackages,
      packagesManager: { enabled: true, packages: [
        { id: 'middleware-nowledge-mem', enabled: nowledgeEnabled },
        { id: 'middleware-aelios', enabled: aeliosEnabled },
        { id: 'middleware-respire-memory' },
      ] },
    })
    let controlledMiddlewareStatus = { packages: middlewarePackages, packagesManager: { enabled: false } }
    const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
    const pagesListCalls = []
    const assertPageBatches = (start, ...batches) => {
      const calls = pagesListCalls.slice(start)
      let position = 0
      for (const batch of batches) {
        assert.deepEqual(calls.slice(position, position + batch.length).sort(), [...batch].sort())
        position += batch.length
      }
      assert.equal(calls.length, position, 'no package has an extra discovery call')
    }
    let statusOverride, pageClockOffset = 0
    let middlewareStatusCalls = 0, pageCloseCalls = 0, pageViewCounter = 0, pageAssetsRequests = 0, openedPagePackage = '', delayedPageList, delayedPageOpen, delayedPageStatus
    let hasAeliosPage = true, failedPackage, usageOverride, expiredSnapshot = false, shortAuthorization
    let channelsListCalls = 0, delayedChannelsRead, expireChannelRead = false
    let closeNativeProvider = false, closedChannel
    await context.route('**/api/management/native/status', async route => {
      middlewareStatusCalls++
      if (statusOverride) return route.fulfill(statusOverride)
      const response = structuredClone(controlledMiddlewareStatus)
      if (delayedPageStatus) {
        const pending = delayedPageStatus
        delayedPageStatus = undefined
        pending.started.resolve()
        await pending.release.promise
      }
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(response) })
    })
    await context.route('**/api/management/native/rpc', async route => {
      let body
      try { body = route.request().postDataJSON() } catch {}
      if (body?.method === 'channels.list') {
        channelsListCalls++
        if (expireChannelRead) return route.fulfill({ status: 401, json: { error: 'fixture management session expired' } })
        if (closeNativeProvider) {
          const response = await route.fetch()
          const snapshot = await response.json()
          closedChannel = snapshot.channels.find(row => row.packageId === scope.packageId && row.providerId === scope.providerId)
          if (closedChannel) closedChannel.state = 'disabled'
          return route.fulfill({ response, json: snapshot })
        }
        if (delayedChannelsRead) {
          const pending = delayedChannelsRead
          delayedChannelsRead = undefined
          pending.started.resolve()
          await pending.release.promise
        }
      }
      if (body?.method === 'auth.begin' && body.params.methodId === 'device' && shortAuthorization) return route.fulfill({
        json: { ...shortAuthorization, state: 'waiting' },
      })
      if (shortAuthorization && body?.params?.transactionId === shortAuthorization.transactionId) {
        if (body.method === 'auth.presentation') return route.fulfill({ json: { userCode: 'EXPIRING-UI-CODE' } })
        if (body.method === 'auth.get') return route.fulfill({ json: { ...shortAuthorization, state: 'expired' } })
      }
      if (body?.method === 'usage.read' && usageOverride) return route.fulfill(usageOverride)
      if (body?.method === 'imports.select' && expiredSnapshot) return route.fulfill({
        json: { selection: 'expired-selection-must-never-render', expiresAt: Date.now() - 50 },
      })
      if (body?.method !== 'pages.list') return route.continue()
      pagesListCalls.push(body.packageId)
      const rows = body.packageId === 'middleware-aelios' && !hasAeliosPage ? []
        : [{ packageId: body.packageId, id: 'settings', kind: 'pages', descriptor: { title: `${body.packageId} settings`, entry: 'settings.html' } }]
      if (delayedPageList?.packageId === body.packageId) {
        const pending = delayedPageList
        delayedPageList = undefined
        pending.started.resolve()
        await pending.release.promise
      }
      if (body.packageId === failedPackage) return route.fulfill({ status: 503, json: { error: 'PAGE_REQUEST_FAILED' } })
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(rows) })
    })
    await context.route('**/api/management/native/pages/open', async route => {
      const body = route.request().postDataJSON()
      openedPagePackage = body.packageId
      const id = ++pageViewCounter
      if (delayedPageOpen?.packageId === body.packageId) {
        const pending = delayedPageOpen
        delayedPageOpen = undefined
        pending.started.resolve()
        await pending.release.promise
      }
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ packageId: body.packageId, id: body.id, kind: body.kind, resourceTicket: String(id).padStart(64, 'a'), viewId: `controlled-view-${id}`, token: `controlled-token-${id}`, entry: 'settings.html', rpcMethods: [], expiresAt: Date.now() + pageClockOffset + 60000 }) })
    })
    await context.route('**/api/management/native/pages/close', async route => {
      pageCloseCalls++
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ closed: true }) })
    })
    await context.route('**/api/management/native/pages/assets/**', async route => {
      pageAssetsRequests++
      const packageId = JSON.stringify(openedPagePackage)
      await route.fulfill({ contentType: 'text/html', body: `<!doctype html><label>spaceId<input name="spaceId" value="saved-value"></label><script>setTimeout(() => parent.postMessage({type:'ofm:page:ready',packageId:${packageId},pageId:'settings'},'*'),25)</script>` })
    })
    const noSponsor = () => { if (window.top !== window) return; const day = new Date(); localStorage.setItem('ofm.sponsor.last-shown.v1', `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`) }
    await context.addInitScript(noSponsor)
    const page = await context.newPage(); page.setDefaultTimeout(10000)
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    // Dismiss only the existing disclaimer; authentication is the actual bootstrap session.
    await page.goto(service.managementUrl)
    await page.locator('.ofm-disclaimer-dialog').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.ofm-disclaimer-dialog').waitFor({ state: 'hidden' })
    const packageRow = packageId => page.locator(`[data-native-package="${packageId}"]`)
    const pageAction = packageId => packageRow(packageId).locator('[data-native-entry]')
    const channelEntry = page.locator('[data-detail-source]').filter({ hasText: 'Synthetic native UI' })
    const middleware = page.locator('.native-middleware-status')
    const statusRefresh = middleware.getByRole('button', { name: '刷新状态', exact: true })
    const pageListRefresh = middleware.getByRole('button', { name: '刷新扩展页面', exact: true })
    const waitForPageList = () => pageListRefresh.and(page.locator('button:enabled')).waitFor()
    const aeliosAction = pageAction('middleware-aelios')
    const aeliosStatus = packageRow('middleware-aelios')
    const [nowledgeId, aeliosId, respireId] = middlewareIds
    const waitForViewClose = () => page.waitForResponse(response => response.url().endsWith('/native/pages/close'))

    await page.getByRole('button', { name: '连接', exact: true }).click()
    await t.test('the first slow package does not block either healthy entry or its actual settings iframe', async () => {
      const slow = { packageId: nowledgeId, started: deferred(), release: deferred() }
      delayedPageList = slow
      try {
        await page.getByRole('link', { name: '原生账户', exact: true }).click()
        await slow.started.promise
        await Promise.all([aeliosAction.waitFor(), pageAction(respireId).waitFor()])
        assertPageBatches(0, middlewareIds)
        assert.equal(await pageAction(nowledgeId).count(), 0)
        assert.equal(await pageListRefresh.isDisabled(), true)
        await aeliosAction.click()
        const aeliosView = page.locator(`[data-native-view="${aeliosId}"]`)
        await aeliosView.getByText('隔离设置页已连接。', { exact: true }).waitFor()
        assert.equal(await aeliosView.frameLocator('iframe').getByLabel('spaceId').inputValue(), 'saved-value')
        assert.equal(await pageAction(nowledgeId).count(), 0)
        const closed = waitForViewClose()
        await aeliosView.getByRole('button', { name: '关闭设置页', exact: true }).click()
        assert.equal((await closed).status(), 200)
      } finally {
        slow.release.resolve()
      }
      await waitForPageList()
    })
    for (const packageId of middlewareIds) await pageAction(packageId).waitFor({ state: 'visible' })
    const firstCloseCount = pageCloseCalls
    await channelEntry.getByText('0 个本机账户', { exact: true }).waitFor()
    await channelEntry.getByText('等待登录', { exact: true }).waitFor()
    assert.ok(!(await channelEntry.textContent()).includes(scope.packageId), 'the package identifier belongs in the details')
    assert.equal(middlewareStatusCalls >= 2, true, 'middleware card and page panel must read the controlled status endpoint')
    const initialPageListCount = pagesListCalls.length
    assert.ok(initialPageListCount >= middlewareIds.length, 'pages.list must be queried for every middleware entry')
    for (const packageId of middlewareIds) assert.ok(pagesListCalls.includes(packageId), `pages.list must run while package manager is disabled: ${packageId}`)
    await pageAction('middleware-nowledge-mem').click()
    const openedFrame = page.locator('iframe[title="middleware-nowledge-mem / settings"]')
    await openedFrame.waitFor({ state: 'visible' })
    const openedFrameSrc = await openedFrame.getAttribute('src')
    const spaceIdInput = page.frameLocator('iframe[title="middleware-nowledge-mem / settings"]').locator('[name="spaceId"]')
    await spaceIdInput.fill('unsaved-space-id')
    assert.ok(pageAssetsRequests > 0, 'controlled middleware iframe assets route must be used')
    const sameStateListCount = pagesListCalls.length, beforeSameStateRefresh = middlewareStatusCalls
    await statusRefresh.click()
    for (let attempt = 0; attempt < 100; attempt++) {
      if (middlewareStatusCalls > beforeSameStateRefresh && !(await statusRefresh.isDisabled())) break
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    await page.waitForFunction(() => { const button = document.querySelector('.native-middleware-status button'); return !!button && !button.disabled })
    assert.ok(middlewareStatusCalls > beforeSameStateRefresh)
    for (let attempt = 0; attempt < 100 && pagesListCalls.length < sameStateListCount + middlewareIds.length; attempt++) await new Promise(resolve => setTimeout(resolve, 20))
    assertPageBatches(sameStateListCount, middlewareIds)
    assert.equal(pageCloseCalls, firstCloseCount, 'refreshing an unchanged status must keep the open middleware page alive')
    assert.equal(await openedFrame.getAttribute('src'), openedFrameSrc)
    assert.equal(await spaceIdInput.inputValue(), 'unsaved-space-id')
    await t.test('a failed package retains its entries and retries without touching other packages or the open view', async () => {
      for (const [width, height] of [[1280, 960], [1440, 900], [1024, 768], [390, 844], [320, 740]]) {
        await page.setViewportSize({ width, height })
        failedPackage = 'middleware-aelios'
        await pageListRefresh.click()
        const retry = aeliosStatus.getByRole('button', { name: '重试此包', exact: true })
        await retry.waitFor({ state: 'visible' })
        await retry.getByText('重试此包', { exact: true }).waitFor({ state: 'visible' })
        await waitForPageList()
        await aeliosAction.waitFor()
        await pageAction('middleware-respire-memory').waitFor()
        assert.equal(await packageRow('middleware-nowledge-mem').getByRole('button', { name: '重试此包' }).count(), 0)
        assert.equal(await spaceIdInput.inputValue(), 'unsaved-space-id')
        const beforeRetry = pagesListCalls.length
        const adjacent = packageRow('middleware-respire-memory')
        const beforeY = await adjacent.evaluate(row => row.offsetTop)
        failedPackage = undefined
        await retry.focus()
        await retry.press('Enter')
        await retry.waitFor({ state: 'detached' })
        await aeliosStatus.locator('h3:focus').waitFor()
        assert.deepEqual(pagesListCalls.slice(beforeRetry), ['middleware-aelios'])
        assert.equal(await adjacent.evaluate(row => row.offsetTop), beforeY, `${width}px: retry preserves the position of the next package`)
        assert.equal(await openedFrame.getAttribute('src'), openedFrameSrc)
        assert.equal(await spaceIdInput.inputValue(), 'unsaved-space-id')
        assert.equal(pageCloseCalls, firstCloseCount)
      }
      await page.setViewportSize({ width: 1280, height: 960 })
    })
    for (const delayedPackageId of ['middleware-aelios', 'middleware-respire-memory']) {
      await t.test(`disabled page stays hidden while the follow-up list waits for status (${delayedPackageId} delayed)`, async () => {
        hasAeliosPage = false
        controlledMiddlewareStatus = managedMiddlewareStatus({ aeliosEnabled: true })
        const beforeHiddenList = pagesListCalls.length
        await statusRefresh.click()
        await aeliosStatus.getByText('已启用', { exact: true }).waitFor()
        for (let attempt = 0; attempt < 100 && pagesListCalls.length < beforeHiddenList + middlewareIds.length; attempt++) await new Promise(resolve => setTimeout(resolve, 20))
        assertPageBatches(beforeHiddenList, middlewareIds)
        await waitForPageList()
        await aeliosAction.waitFor({ state: 'detached' })

        const beforeOverlap = pagesListCalls.length
        const staleList = { packageId: delayedPackageId, started: deferred(), release: deferred() }
        const followupStatus = { started: deferred(), release: deferred() }
        hasAeliosPage = true
        delayedPageList = staleList
        try {
          await pageListRefresh.click()
          await staleList.started.promise
          controlledMiddlewareStatus = managedMiddlewareStatus()
          await statusRefresh.click()
          await aeliosStatus.getByText('已停用', { exact: true }).waitFor()
          assert.equal(await aeliosAction.count(), 0, 'Aelios is hidden before the old list completes')
          delayedPageStatus = followupStatus
          staleList.release.resolve()
          await followupStatus.started.promise
          assertPageBatches(beforeOverlap, middlewareIds)
          assert.equal(await aeliosAction.count(), 0, 'the old list must keep Aelios hidden while the follow-up status is pending')
          assert.equal(pageCloseCalls, firstCloseCount, 'disabling Aelios must preserve the open Nowledge page')
          assert.equal(await openedFrame.getAttribute('src'), openedFrameSrc)
          assert.equal(await spaceIdInput.inputValue(), 'unsaved-space-id')
        } finally {
          staleList.release.resolve()
          followupStatus.release.resolve()
          await waitForPageList()
        }
        assert.equal(await aeliosAction.count(), 0)
        // The queued refresh omits disabled Aelios without duplicating healthy packages.
        assertPageBatches(beforeOverlap, middlewareIds, [nowledgeId, respireId])
      })
    }
    await pageAction('middleware-nowledge-mem').waitFor({ state: 'visible' })
    await pageAction('middleware-respire-memory').waitFor({ state: 'visible' })
    assert.equal(await page.locator('.native-middleware-row').filter({ hasText: 'middleware-respire-memory' }).getByText('状态未知', { exact: true }).count(), 1)
    await t.test('disabling an open page closes it before its old list response arrives', async () => {
      const beforeCurrentDisabledLists = pagesListCalls.length
      const staleList = { packageId: 'middleware-nowledge-mem', started: deferred(), release: deferred() }
      delayedPageList = staleList
      try {
        await pageListRefresh.click()
        await staleList.started.promise
        controlledMiddlewareStatus = managedMiddlewareStatus({ nowledgeEnabled: false })
        await statusRefresh.click()
        await page.locator('.native-middleware-row').filter({ hasText: 'middleware-nowledge-mem' }).getByText('已停用', { exact: true }).waitFor()
        await openedFrame.waitFor({ state: 'detached', timeout: 3000 })
        assert.equal(await pageListRefresh.isDisabled(), true, 'the old list must still be loading after the iframe closes')
        for (let attempt = 0; attempt < 100 && pageCloseCalls === firstCloseCount; attempt++) await new Promise(resolve => setTimeout(resolve, 20))
        assert.equal(pageCloseCalls, firstCloseCount + 1, 'the old list must still be held when the host view closes')
        await packageRow('middleware-nowledge-mem').locator('h3:focus').waitFor()
      } finally {
        staleList.release.resolve()
        await pageAction('middleware-nowledge-mem').waitFor({ state: 'detached' })
        await waitForPageList()
      }
      assertPageBatches(beforeCurrentDisabledLists, [nowledgeId, respireId], [respireId])
      assert.equal(pageCloseCalls, firstCloseCount + 1)
      assert.equal(await openedFrame.count(), 0)
      await pageAction('middleware-respire-memory').waitFor({ state: 'visible' })
    })
    const beforeReenableRefresh = middlewareStatusCalls, beforeReenableLists = pagesListCalls.length
    controlledMiddlewareStatus = managedMiddlewareStatus()
    await statusRefresh.click()
    await pageAction('middleware-nowledge-mem').waitFor({ state: 'visible' })
    for (let attempt = 0; attempt < 100 && (middlewareStatusCalls <= beforeReenableRefresh || pagesListCalls.length < beforeReenableLists + 2); attempt++) await new Promise(resolve => setTimeout(resolve, 20))
    assert.ok(middlewareStatusCalls > beforeReenableRefresh)
    assertPageBatches(beforeReenableLists, [nowledgeId, respireId])
    const delayedOpenStarted = deferred(), releaseDelayedOpen = deferred()
    const closeCountBeforeDelayedOpen = pageCloseCalls
    delayedPageOpen = { packageId: 'middleware-nowledge-mem', started: delayedOpenStarted, release: releaseDelayedOpen }
    await pageAction('middleware-nowledge-mem').click()
    await delayedOpenStarted.promise
    assert.equal(await page.locator('iframe[title="middleware-nowledge-mem / settings"]').count(), 0, 'the delayed open response must not have mounted yet')
    assert.equal(pageCloseCalls, closeCountBeforeDelayedOpen, 'the delayed open has not produced a close yet')
    const beforeDisablePendingOpen = middlewareStatusCalls
    controlledMiddlewareStatus = managedMiddlewareStatus({ nowledgeEnabled: false })
    await statusRefresh.click()
    await pageAction('middleware-nowledge-mem').waitFor({ state: 'detached' })
    for (let attempt = 0; attempt < 100 && (middlewareStatusCalls <= beforeDisablePendingOpen || (await statusRefresh.isDisabled())); attempt++) await new Promise(resolve => setTimeout(resolve, 20))
    assert.ok(middlewareStatusCalls > beforeDisablePendingOpen)
    assert.equal(pageCloseCalls, closeCountBeforeDelayedOpen, 'disabling a package with an unresolved open request must wait for its view DTO')
    releaseDelayedOpen.resolve()
    for (let attempt = 0; attempt < 100 && pageCloseCalls < closeCountBeforeDelayedOpen + 1; attempt++) await new Promise(resolve => setTimeout(resolve, 20))
    assert.equal(pageCloseCalls, closeCountBeforeDelayedOpen + 1, 'the stale successful open response must be closed after it arrives')
    assert.equal(await page.locator('iframe[title="middleware-nowledge-mem / settings"]').count(), 0, 'a package disabled during pages.open must never mount an iframe')
    assert.equal(await pageAction('middleware-nowledge-mem').count(), 0)
    await t.test('reconnect verifies the cached channel directory and closes a package disabled while offline', async () => {
      controlledMiddlewareStatus = managedMiddlewareStatus()
      await statusRefresh.click()
      const nowledge = pageAction('middleware-nowledge-mem')
      await nowledge.waitFor()
      await waitForPageList()
      await nowledge.click()
      await openedFrame.waitFor()
      const cachedFrame = await openedFrame.getAttribute('src')
      const nativeRoot = page.getByTestId('native-accounts')
      const cachedChannels = nativeRoot.locator('.native-channels-connection')
      const cachedMiddleware = nativeRoot.locator('.native-middleware-connection')
      await context.setOffline(true)
      await cachedChannels.locator('time').waitFor()
      await cachedMiddleware.locator('time').waitFor()
      const channelsTime = await cachedChannels.locator('time').getAttribute('datetime')
      const middlewareTime = await cachedMiddleware.locator('time').getAttribute('datetime')
      const before = { channels: channelsListCalls, status: middlewareStatusCalls, close: pageCloseCalls }
      controlledMiddlewareStatus = managedMiddlewareStatus({ nowledgeEnabled: false })
      const heldChannels = { started: deferred(), release: deferred() }
      const heldStatus = { started: deferred(), release: deferred() }
      delayedChannelsRead = heldChannels; delayedPageStatus = heldStatus
      try {
        await context.setOffline(false)
        await Promise.all([heldChannels.started.promise, heldStatus.started.promise])
        await cachedChannels.getByText('正在重新连接，核对上次读取', { exact: true }).waitFor()
        await cachedMiddleware.getByText('正在重新连接，核对上次读取', { exact: true }).waitFor()
        assert.equal(await cachedChannels.locator('time').getAttribute('datetime'), channelsTime)
        assert.equal(await cachedMiddleware.locator('time').getAttribute('datetime'), middlewareTime)
        assert.equal(await openedFrame.getAttribute('src'), cachedFrame)
        assert.equal(await nowledge.isDisabled(), true, 'unverified entries cannot open new views')
        const closedView = page.waitForResponse(response => response.url().endsWith('/native/pages/close'))
        heldStatus.release.resolve()
        await closedView
        await nowledge.waitFor({ state: 'detached' })
        await openedFrame.waitFor({ state: 'detached' })
        await waitForPageList()
        await packageRow('middleware-nowledge-mem').locator('h3:focus').waitFor()
        assert.equal(pageCloseCalls, before.close + 1)
        assert.ok(middlewareStatusCalls > before.status)
        await cachedChannels.getByText('正在重新连接，核对上次读取', { exact: true }).waitFor()
      } finally {
        heldChannels.release.resolve()
        heldStatus.release.resolve()
        await context.setOffline(false)
      }
      await cachedChannels.waitFor({ state: 'detached' })
      await cachedMiddleware.waitFor({ state: 'detached' })
      assert.equal(channelsListCalls, before.channels + 1)
    })
    await t.test('online status failure labels the retained snapshot and 403 withdraws it', async () => {
      controlledMiddlewareStatus = managedMiddlewareStatus()
      const start = Date.now()
      await statusRefresh.click()
      await pageAction(nowledgeId).waitFor()
      await waitForPageList()
      const lastSuccessfulRead = Date.now()
      const cache = middleware.locator('.native-status-cache')
      const retry = middleware.getByRole('button', { name: '重试状态', exact: true })
      try {
        statusOverride = { status: 503, json: { error: 'NATIVE_STATUS_UNAVAILABLE' } }
        await statusRefresh.click()
        await cache.waitFor()
        assert.match(await cache.textContent(), /正在显示缓存状态。上次成功读取：/)
        const cachedAt = Date.parse(await cache.locator('time').getAttribute('datetime'))
        assert.ok(cachedAt >= start && cachedAt <= lastSuccessfulRead, 'failed status reads must preserve the actual last-success time')
        assert.equal(await page.evaluate(() => navigator.onLine), true)
        await middleware.getByRole('heading', { name: '无法读取中间件状态', exact: true }).waitFor()
        await packageRow(nowledgeId).getByText('已启用', { exact: true }).waitFor()
        await pageAction(nowledgeId).waitFor()
        statusOverride = { status: 403, json: { error: 'NATIVE_STATUS_DENIED' } }
        await retry.click()
        await middleware.locator('[data-state="permission"][data-status="403"]').waitFor()
        assert.equal(await cache.count(), 0)
        assert.equal(await middleware.locator('[data-native-package]').count(), 0)
      } finally {
        statusOverride = undefined
        await statusRefresh.click()
        await pageAction(nowledgeId).waitFor()
        await waitForPageList()
      }
    })
    await channelEntry.click()
    await page.locator('[data-native-channel]').getByText(`${scope.packageId} / ${scope.providerId}`, { exact: true }).waitFor()
    const add = async methodId => { await page.getByRole('button', { name: '添加账户', exact: true }).click(); await page.getByRole('combobox', { name: '登录方式' }).selectOption(methodId) }
    await add('blocking')
    await page.getByRole('button', { name: '开始登录', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('.native-dialog-body button[data-busy]'))
    await page.getByRole('button', { name: '取消当前登录', exact: true }).click()
    await new Promise(resolve => setTimeout(resolve, 100))
    assert.equal(blockedStarted, 1); assert.equal(blockedCancelled, 1)
    await add('device')
    await page.getByRole('button', { name: '开始登录', exact: true }).click()
    await page.getByText('FIXTURE-1234', { exact: true }).waitFor()
    assert.equal(await page.getByRole('link', { name: '打开授权页面' }).getAttribute('href'), 'https://login.fixture.example/device')
    assert.ok(!(await page.locator('body').textContent()).includes(secret), 'presentation must not expose private state')
    await page.getByRole('button', { name: '取消登录', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).last().click()
    assert.equal(await page.locator('.native-account-link').count(), 0)
    shortAuthorization = { ...scope, transactionId: 'ui-expiring-authorization', nonce: 'ui-expiring-nonce', expiresAt: Date.now() + 3000 }
    await add('device')
    await page.getByRole('button', { name: '开始登录', exact: true }).click()
    await page.getByText('EXPIRING-UI-CODE', { exact: true }).waitFor()
    await page.locator('[data-native-login-state="expired"]').waitFor()
    assert.equal(await page.getByText('EXPIRING-UI-CODE', { exact: true }).count(), 0, 'expired authorization removes its temporary code')
    assert.equal(await page.getByRole('button', { name: '继续 / 检查授权', exact: true }).count(), 0)
    await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).last().click()
    shortAuthorization = undefined
    await add('snapshot')
    assert.equal(await page.getByRole('combobox', { name: 'JSON 快照来源' }).inputValue(), 'cli')
    const upload = page.getByLabel('选择 JSON 快照', { exact: true })
    await upload.setInputFiles({ name: 'oversized.json', mimeType: 'application/json', buffer: Buffer.alloc(192 * 1024 + 1, 32) })
    await page.getByText('请选择不超过 192 KiB 的非空 JSON 文件。', { exact: true }).waitFor()
    assert.equal(importCalls, 0)
    await upload.setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{"token":"' + secret + '"') })
    await page.getByText('文件必须是有效的 JSON 对象。', { exact: true }).waitFor()
    assert.ok(!(await page.locator('body').textContent()).includes(secret))
    expiredSnapshot = true
    await upload.setInputFiles({ name: 'expired.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
    await page.getByText('所选快照已失效，请重新选择文件。', { exact: true }).waitFor()
    assert.equal(await upload.getAttribute('aria-invalid'), 'true')
    assert.ok(!(await page.locator('body').textContent()).includes('expired-selection-must-never-render'))
    expiredSnapshot = false
    await upload.setInputFiles({ name: 'selected-snapshot.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ config: { fixture: true }, keys: { access: secret } })) })
    await page.getByText('selected-snapshot.json', { exact: true }).waitFor()
    assert.equal(importCalls, 1)
    assert.ok(!(await page.locator('body').textContent()).includes(secret))
    assert.ok(!(await page.locator('body').textContent()).includes(selectedImport))
    await page.getByRole('button', { name: '开始登录', exact: true }).click()
    await page.getByText('登录完成', { exact: true }).waitFor()
    await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).last().click()
    await page.getByRole('button', { name: '移除账户', exact: true }).click()
    await page.getByRole('button', { name: '确认', exact: true }).click()
    await page.getByRole('heading', { name: '先添加一个账户', exact: true }).waitFor()
    // An invalid code terminates this authority transaction. The UI must show
    // that terminal state instead of retaining an unusable waiting form.
    await add('sms')
    await page.getByLabel('手机号 *', { exact: true }).fill('13800000000')
    await page.getByRole('button', { name: '开始登录', exact: true }).click()
    await page.getByLabel('验证码 *', { exact: true }).fill('bad-code')
    await page.getByRole('button', { name: '继续 / 检查授权', exact: true }).click()
    await page.getByText('操作失败', { exact: true }).waitFor()
    assert.equal(await page.getByLabel('验证码 *', { exact: true }).count(), 0)
    await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).last().click()
    await add('sms')
    await page.getByLabel('手机号 *', { exact: true }).fill('13800000000')
    await page.getByRole('button', { name: '开始登录', exact: true }).click()
    await page.getByLabel('验证码 *', { exact: true }).fill('123456')
    assert.equal(await page.getByLabel('验证码 *', { exact: true }).getAttribute('type'), 'password')
    await page.getByRole('button', { name: '继续 / 检查授权', exact: true }).click()
    await page.getByText('登录完成', { exact: true }).waitFor()
    await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).last().click()
    await page.getByText('Fixture One', { exact: true }).waitFor()
    const accountName = page.getByLabel('账户名称')
    await page.getByText('账户名称', { exact: true }).click()
    assert.equal(await accountName.evaluate(input => document.activeElement === input), true)
    await accountName.fill('Synthetic UI account')
    await accountName.press('End')
    assert.equal(await accountName.evaluate(input => input.selectionStart), 'Synthetic UI account'.length)
    await page.getByRole('button', { name: '保存名称', exact: true }).click()
    await page.locator('.native-account-link').filter({ hasText: 'Synthetic UI account' }).waitFor()
    await page.getByLabel('仅所选模型', { exact: true }).check()
    assert.equal(await page.getByRole('button', { name: '保存模型选择' }).isEnabled(), false, 'empty selected set must not become allow-all')
    await page.locator('.native-model-row').filter({ hasText: 'Fixture One' }).getByRole('checkbox').check()
    await page.getByRole('button', { name: '保存模型选择' }).click()
    await page.getByText('操作完成', { exact: true }).waitFor()
    const saved = await page.evaluate(async () => (await (await fetch('/api/management/native/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method: 'channels.list', params: {} }) })).json()).channels[0].accounts[0])
    assert.equal(saved.label, 'Synthetic UI account'); assert.deepEqual(saved.modelAllowlist, ['fixture/one'])
    await add('key')
    await page.getByLabel('API 密钥 *', { exact: true }).fill(secret)
    await page.getByRole('button', { name: '开始登录', exact: true }).click()
    await page.getByText('登录完成', { exact: true }).waitFor()
    await page.getByRole('dialog').getByRole('button', { name: '关闭', exact: true }).last().click()
    const accountRows = page.locator('[data-native-account]')
    await page.waitForFunction(() => document.querySelectorAll('[data-native-account]').length === 2)
    await page.setViewportSize({ width: 390, height: 844 })
    const firstAccount = accountRows.first()
    const secondAccountRow = accountRows.last()
    const firstAccountId = await firstAccount.getAttribute('data-native-account')
    const secondAccount = await secondAccountRow.getAttribute('data-native-account')
    assert.notEqual(firstAccountId, secondAccount)
    for (const [control, id] of [[secondAccountRow, secondAccount], [firstAccount, firstAccountId]]) {
      await control.focus()
      await control.press('Enter')
      await page.waitForFunction(value => document.querySelector('[data-native-account-models]')?.getAttribute('data-native-account-models') === value, id)
      assert.equal(await control.getAttribute('aria-pressed'), 'true')
      assert.equal(await accountRows.filter({ visible: true }).count(), 2)
      assert.equal(await page.locator('[data-native-account][aria-pressed=true]').count(), 1)
      assert.equal(await control.evaluate(element => document.activeElement === element), true, 'keyboard account switch keeps its focus')
    }
    assert.equal(await page.getByLabel('按账号筛选模型', { exact: true }).count(), 0, 'account identity and model scope use a single chooser')
    await t.test('a disabled native provider blocks model, quota and authorization requests for ready accounts', async () => {
      await page.getByText('Fixture One', { exact: true }).waitFor()
      await page.getByRole('button', { name: '使用工具', exact: true }).waitFor()
      const native = page.getByTestId('native-accounts')
      const detail = native.locator('[data-native-channel]')
      const status = detail.locator('.native-detail-meta')
      const reload = native.getByRole('button', { name: '刷新', exact: true })
      const usage = detail.getByRole('button', { name: '读取额度', exact: true })
      const models = detail.getByRole('button', { name: '刷新模型', exact: true })
      const renewal = detail.getByRole('button', { name: '刷新授权', exact: true })
      const saveModels = detail.getByRole('button', { name: '保存模型选择', exact: true })
      const catalog = detail.getByRole('button', { name: '打开模型总览', exact: true })
      const signOut = detail.getByRole('button', { name: '退出登录', exact: true })
      const lastAccount = detail.locator('[data-native-account]').last()
      const related = new Set(['models.list', 'models.refresh', 'usage.read', 'accounts.refresh', 'tools.list', 'tools.call', 'actions.invoke'])
      const requests = []
      function track(request) {
        if (request.url().endsWith('/api/management/models/test')) requests.push('models.test')
        if (!request.url().endsWith('/api/management/native/rpc')) return
        const { packageId, method, params } = request.postDataJSON()
        if (packageId === scope.packageId && (related.has(method) ||
            method === 'accounts.update' && params?.patch?.modelAllowlist !== undefined)) requests.push(method)
      }
      page.on('request', track)
      try {
        closeNativeProvider = true
        await reload.click()
        await status.getByText('已停用', { exact: true }).waitFor()
        assert.equal(closedChannel.state, 'disabled')
        assert.equal(closedChannel.accounts.length, 2)
        assert.ok(closedChannel.accounts.every(account => account.enabled === true && account.state === 'ready'),
          'fixture closes the provider while keeping its actual authorized accounts ready')
        await lastAccount.click()
        assert.equal(await lastAccount.getAttribute('aria-pressed'), 'true')
        assert.equal(await detail.locator('[data-native-account-models]').getAttribute('data-native-account-models'), secondAccount)
        for (const button of [usage, models, renewal]) {
          await button.scrollIntoViewIfNeeded()
          await button.click({ force: true })
        }
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        assert.deepEqual(requests, [], 'switching ready accounts and clicking must not request operations from a disabled provider')

        for (const control of [usage, models, renewal, saveModels]) {
          assert.equal(await control.evaluate(element => element.hasAttribute('disabled')), true)
          assert.equal(await control.getAttribute('aria-disabled'), 'true')
          assert.equal(await control.evaluate(element =>
            document.getElementById(element.getAttribute('aria-describedby'))?.textContent.includes('此原生提供方已关闭')), true)
        }
        await detail.getByText(/^此原生提供方已关闭/).waitFor()
        assert.equal(await catalog.isEnabled(), true)
        assert.equal(await detail.getByRole('button', { name: '停用账户', exact: true }).isEnabled(), true)

        await lastAccount.focus()
        const visited = []
        for (let step = 0; step < 32; step++) {
          await page.keyboard.press('Tab')
          visited.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent?.trim()))
          if (await signOut.evaluate(button => document.activeElement === button)) break
        }
        assert.ok(visited.includes('打开模型总览') && visited.includes('退出登录'), 'Tab traverses the disabled regions and reaches allowed actions')
        for (const name of ['按账号筛选模型', '刷新模型', '保存模型选择', '读取额度', '刷新授权']) assert.ok(!visited.includes(name), name)
      } finally {
        page.off('request', track)
        closeNativeProvider = false
        await reload.click()
        await status.getByText('已就绪', { exact: true }).waitFor()
        await firstAccount.click()
      }
    })
    const accountNames = await page.locator('.native-account-link strong').allTextContents()
    const temporaryAccount = accountNames.find(name => name !== 'Synthetic UI account')
    assert.ok(temporaryAccount, 'focus regression requires a second account')
    await page.getByRole('button', { name: temporaryAccount, exact: false }).click()
    await page.getByRole('button', { name: '移除账户', exact: true }).click()
    await page.getByRole('button', { name: '确认', exact: true }).click()
    const remainingAccount = page.locator('[data-native-account][aria-pressed=true]')
    await remainingAccount.getByText('Synthetic UI account', { exact: true }).waitFor()
    assert.equal(await page.locator('[data-native-account]').count(), 1)
    await page.getByRole('button', { name: '使用工具', exact: true }).waitFor()
    const runSearch = async (separator, siteValues) => {
      await page.getByRole('button', { name: '使用工具', exact: true }).click()
      const queryInput = page.getByLabel('搜索关键词 *', { exact: true })
      try { await queryInput.fill('fixture query') }
      catch { throw new Error(`Search tool form did not expose the expected query label: ${await page.locator('.native-tool-form').textContent()}`) }
      const includeSites = page.getByLabel('限定网站', { exact: true })
      await includeSites.fill(siteValues[0])
      await includeSites.press(separator)
      await includeSites.type(siteValues[1])
      assert.equal(await includeSites.inputValue(), siteValues[0] + (separator === 'Enter' ? '\n' : ',') + siteValues[1])
      await page.getByRole('button', { name: '执行工具', exact: true }).click()
      const resultNode = page.locator('[aria-label="工具调用结果"] pre')
      await resultNode.waitFor({ state: 'visible' })
      const result = await resultNode.textContent()
      assert.deepEqual(JSON.parse(result), { query: 'fixture query', includeSites: siteValues })
    }
    await runSearch('Enter', ['alpha.invalid', 'beta.invalid'])
    await runSearch(',', ['alpha.invalid', 'beta.invalid'])
    await page.locator('.native-model-row').filter({ hasText: 'Fixture One' }).getByRole('button', { name: '测试调用' }).click()
    await page.getByText('native-ui-fixture-answer', { exact: true }).waitFor()
    assert.equal(upstreamCalls, 1)
    await page.getByRole('button', { name: '读取额度', exact: true }).click()
    await page.getByText('额度未知，请以官方账户页面为准。', { exact: true }).waitFor()
    usageOverride = { json: { state: 'known', credits: 0, calls: null, fetchedAt: Date.now(), plan: null, windows: [] } }
    await page.getByRole('button', { name: '读取额度', exact: true }).click()
    const usageResult = page.getByRole('status', { name: '额度结果' })
    await usageResult.getByText('0', { exact: true }).waitFor()
    assert.equal(await usageResult.getByText('未知', { exact: true }).count(), 1, 'known zero and an unknown value carry different meanings')
    usageOverride = { status: 403, json: { error: 'fixture permission failure in English' } }
    await page.getByRole('button', { name: '读取额度', exact: true }).click()
    await page.getByText('当前身份无权执行此操作。', { exact: true }).waitFor()
    assert.equal(await usageResult.count(), 0)
    assert.equal(await page.locator('[data-native-account][aria-pressed=true]').getByText('Synthetic UI account', { exact: true }).count(), 1)
    assert.ok(!(await page.locator('body').textContent()).includes('fixture permission failure in English'))
    usageOverride = undefined
    await page.getByRole('button', { name: '签到', exact: true }).click()
    await page.getByRole('button', { name: '确认执行', exact: true }).click()
    await page.locator('pre').filter({ hasText: 'unconfirmed' }).waitFor()
    assert.equal(actionCalls, 1)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, 'native page must fit narrow viewport')
    await t.test('detail focus loops at 1024 and returns to the stable row across breakpoints', async () => {
      const row = page.locator('[data-detail-source]').filter({ hasText: 'Synthetic native UI' })
      await page.setViewportSize({ width: 1024, height: 768 })
      const sheet = page.locator('dialog.ui-detail-dialog:modal')
      await sheet.waitFor()
      const focusable = sheet.locator('button:visible:not(:disabled), a[href]:visible, select:visible:not(:disabled), input:visible:not(:disabled)')
      const first = focusable.first(), last = focusable.last()
      await first.focus()
      await page.keyboard.press('Shift+Tab')
      assert.equal(await last.evaluate(element => document.activeElement === element), true, 'Shift+Tab wraps to the last detail action')
      await page.keyboard.press('Tab')
      assert.equal(await first.evaluate(element => document.activeElement === element), true, 'Tab wraps to the first detail action')
      await page.setViewportSize({ width: 390, height: 844 })
      await page.locator('.native-page').getByRole('button', { name: '返回列表', exact: true }).click()
      await row.waitFor()
      assert.equal(await row.evaluate(element => document.activeElement === element), true, 'cross-width close restores the row by channel ID')
      assert.equal(await row.evaluate(element => {
        const rect = element.getBoundingClientRect()
        const top = document.querySelector('.atlas-topbar')?.getBoundingClientRect().bottom ?? 0
        return rect.top - 4 >= top && rect.bottom + 4 <= innerHeight
      }), true, 'cross-width restoration keeps the two-pixel focus ring and offset visible')
      await page.setViewportSize({ width: 1024, height: 768 })
      await row.press('Enter')
      await sheet.waitFor()
      await page.keyboard.press('Escape')
      await sheet.waitFor({ state: 'hidden' })
      assert.equal(await row.evaluate(element => document.activeElement === element), true, 'Escape restores the original desktop row')
      await page.setViewportSize({ width: 320, height: 740 })
      await row.click()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'native detail fits 320 px')
    })
    await context.setOffline(true)
    try {
      const offlineCache = page.getByTestId('native-accounts').locator(':scope > [data-state="offline"] time')
      await offlineCache.waitFor({ state: 'attached' })
      const cacheTime = Date.parse(await offlineCache.getAttribute('datetime'))
      assert.ok(cacheTime <= Date.now() && cacheTime > Date.now() - 120000, 'offline cache retains a real last-read time')
      assert.equal(await page.locator('[data-native-account][aria-pressed=true]').getByText('Synthetic UI account', { exact: true }).count(), 1)
    } finally { await context.setOffline(false) }
    const screenshot = process.env.OFM_NATIVE_UI_SCREENSHOT
    if (screenshot) await page.screenshot({ path: path.resolve(screenshot), fullPage: true })
    await t.test('expired settings reopen through the original entry and the gated recovery button', async () => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await waitForPageList()
      const nowledge = pageAction(nowledgeId)
      const viewer = page.locator(`[data-native-view="${nowledgeId}"]`)
      const reopen = viewer.getByRole('button', { name: '重新打开设置页', exact: true })
      await page.clock.install()
      const expireView = async () => {
        const closed = waitForViewClose()
        pageClockOffset += 61000
        await page.clock.fastForward(61000)
        assert.equal((await closed).status(), 200)
        await reopen.waitFor()
        assert.equal(await openedFrame.count(), 0)
      }
      const waitForConnectedView = () => viewer.getByText('隔离设置页已连接。', { exact: true }).waitFor()
      await nowledge.click()
      await waitForConnectedView()
      await expireView()
      assert.equal(await viewer.getByTestId('native-extension-pages').getByRole('button', { name: '重新打开设置页' }).count(), 0)
      const previousOpened = pageViewCounter
      const heldStatus = { started: deferred(), release: deferred() }
      try {
        await context.setOffline(true)
        await middleware.locator('.native-middleware-connection').getByText('中间件连接离线', { exact: true }).waitFor()
        assert.equal(await reopen.isDisabled(), true)
        assert.equal(await nowledge.isDisabled(), true)
        delayedPageStatus = heldStatus
        await context.setOffline(false)
        await heldStatus.started.promise
        await middleware.locator('.native-middleware-connection').getByText('正在重新连接，核对上次读取', { exact: true }).waitFor()
        assert.equal(await reopen.isDisabled(), true)
        assert.equal(await nowledge.isDisabled(), true)
        await reopen.evaluate(button => button.click())
        await nowledge.evaluate(button => button.click())
        assert.equal(pageViewCounter, previousOpened)
      } finally {
        heldStatus.release.resolve()
        await context.setOffline(false)
      }
      await nowledge.click()
      await waitForConnectedView()
      assert.equal(pageViewCounter, previousOpened + 1)
      await expireView()
      await reopen.click()
      await waitForConnectedView()
      assert.equal(pageViewCounter, previousOpened + 2)
      const closed = waitForViewClose()
      await viewer.getByRole('button', { name: '关闭设置页', exact: true }).click()
      assert.equal((await closed).status(), 200)
    })
    await t.test('401 cancels pending HTTP page discovery and open when the native screen is destroyed', async () => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await waitForPageList()
      controlledMiddlewareStatus = managedMiddlewareStatus()
      const prepared = page.waitForResponse(response => {
        if (!response.url().endsWith('/native/rpc')) return false
        const body = response.request().postDataJSON()
        return body?.method === 'pages.list' && body.packageId === nowledgeId
      })
      await statusRefresh.click()
      await prepared
      await waitForPageList()
      await pageAction(nowledgeId).waitFor()
      const pendingRead = { packageId: respireId, started: deferred(), release: deferred() }
      delayedPageList = pendingRead
      await pageListRefresh.click()
      await pendingRead.started.promise
      const pending = { packageId: nowledgeId, started: deferred(), release: deferred() }
      delayedPageOpen = pending
      const beforeClose = pageCloseCalls
      await pageAction('middleware-nowledge-mem').click()
      await pending.started.promise
      const abortedOpen = page.waitForEvent('requestfailed', request =>
        request.url().endsWith('/native/pages/open') && /abort/i.test(request.failure()?.errorText ?? ''))
      const abortedRead = page.waitForEvent('requestfailed', request => {
        if (!request.url().endsWith('/native/rpc') || !/abort/i.test(request.failure()?.errorText ?? '')) return false
        const body = request.postDataJSON()
        return body?.method === 'pages.list' && body.packageId === respireId
      })
      try {
        expireChannelRead = true
        await page.getByTestId('native-accounts').getByRole('button', { name: '刷新', exact: true }).click()
        await Promise.all([abortedOpen, abortedRead])
        await page.getByTestId('native-accounts').waitFor({ state: 'detached' })
        await page.getByLabel(/管理令牌|所有者令牌|登录令牌/).first().waitFor()
        assert.equal(await openedFrame.count(), 0)
        assert.equal(pageCloseCalls, beforeClose, 'the aborted request must not try to close a view across sessions')
      } finally {
        pending.release.resolve()
        pendingRead.release.resolve()
        expireChannelRead = false
      }
    })
    await context.close()
    await service.close(); service = await startStandalone(options)
    const restarted = await browser.newContext({ viewport: { width: 1280, height: 960 } }), again = await restarted.newPage()
    await restarted.addInitScript(noSponsor)
    await again.goto(service.managementUrl)
    await again.getByRole('button', { name: '连接', exact: true }).click()
    await again.getByRole('link', { name: '原生账户', exact: true }).click()
    await again.locator('[data-detail-source]').filter({ hasText: 'Synthetic native UI' }).click()
    await again.locator('[data-native-account][aria-pressed=true]').getByText('Synthetic UI account', { exact: true }).waitFor()
    assert.equal(await again.getByLabel('仅所选模型', { exact: true }).isChecked(), true)
    await again.getByRole('button', { name: '停用账户', exact: true }).click()
    await again.getByRole('button', { name: '启用账户', exact: true }).waitFor()
    await again.getByRole('button', { name: '启用账户', exact: true }).click()
    await again.getByRole('button', { name: '停用账户', exact: true }).waitFor()
    await again.getByRole('button', { name: '退出登录', exact: true }).click()
    await again.getByRole('button', { name: '确认', exact: true }).click()
    await again.getByText('已退出', { exact: true }).first().waitFor()
    await again.getByRole('button', { name: '移除账户', exact: true }).click()
    await again.getByRole('button', { name: '确认', exact: true }).click()
    await again.getByRole('heading', { name: '先添加一个账户', exact: true }).waitFor()
    assert.equal(await again.locator('.native-account-link').count(), 0)
    await t.test('management 403 blocks the whole native screen and 401 clears account and page state', async () => {
      const pageRoot = again.getByTestId('native-accounts')
      let status
      await restarted.route('**/api/management/native/rpc', route => {
        const body = route.request().postDataJSON()
        if (body?.method !== 'channels.list' || !status) return route.continue()
        return route.fulfill({ status, json: { error: 'fixture access failure' } })
      })
      status = 403
      await pageRoot.getByRole('button', { name: '刷新', exact: true }).click()
      await again.getByRole('heading', { name: '需要所有者权限', exact: true }).waitFor()
      assert.equal(await again.locator('[data-native-channel]').count(), 0)
      assert.equal(await again.getByRole('heading', { name: '中间件状态' }).count(), 0)
      status = undefined
      assert.equal(new URL(again.url()).hash, '#/native')
      await again.reload()
      await pageRoot.locator('[data-detail-source]').waitFor()
      await pageRoot.locator('[data-detail-source]').click()
      await again.getByRole('button', { name: '添加账户', exact: true }).click()
      await again.getByLabel('API 密钥 *', { exact: true }).fill('draft-only-synthetic')
      status = 401
      await restarted.route('**/api/management/native/rpc', route => route.fulfill({ status: 401, json: { error: 'fixture expired session' } }))
      await again.getByRole('button', { name: '开始登录', exact: true }).click()
      await pageRoot.waitFor({ state: 'detached' })
      await again.getByLabel(/管理令牌|所有者令牌|登录令牌/).first().waitFor()
      assert.equal(await again.locator('.native-dialog-body').count(), 0)
      assert.ok(!(await again.locator('body').textContent()).includes('draft-only-synthetic'))
    })
    assert.deepEqual(errors, [])
    await restarted.close()
  } finally {
    globalThis.fetch = originalFetch
    if (previousUpstream === undefined) delete process.env.OFM_TEST_UPSTREAM; else process.env.OFM_TEST_UPSTREAM = previousUpstream
    await browser?.close(); await service?.close()
    if (upstream?.listening) { upstream.closeAllConnections(); await new Promise(resolve => upstream.close(resolve)) }
    assert.equal(path.dirname(directory).toLowerCase(), path.resolve(os.tmpdir()).toLowerCase())
    assert.ok(path.basename(directory).startsWith('ofm-native-ui-'))
    fs.rmSync(directory, { recursive: true, force: true })
  }
})
