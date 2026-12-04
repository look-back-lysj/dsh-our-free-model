import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { createManagement } from '../packages/standalone/management.mjs'
import { SPONSOR_DAY_KEY, sponsorLocalDay } from '../src/sponsor.js'
import { buildStats } from '../src/core/stats.js'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.OFM_PLAYWRIGHT_MODULE ?? 'playwright')
const plugin = { id: 'plugin:atlas-review:report', pluginId: 'atlas-review', pageId: 'report', title: '替身报告',
  description: '替身页面说明', version: '1', icon: 'chart', url: '/api/management/plugins/assets/atlas-review/v1.html' }
const fixtureCatalog = [{ id: 'fixture/model', name: '替身模型', routable: true }]
const settings = { enabled: true, defaultMaxTokens: 32768, probeIntervalMinutes: 15, visibilityPolicy: { mode: 'blocklist', hiddenLanes: [], visibleIds: [] } }
const stats = buildStats({ requests: 17, logical: { turns: 9, failed: 0, recovered: 0 } }, [])
let browser, server, management, origin
before(async () => {
  management = createManagement({ stores: { settings: { get: () => ({ forwardKey: 'isolated' }) } }, info: () => ({ baseUrl: origin }) })
  server = http.createServer((req, res) => { void management.handleRequest(req, res) })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  origin = 'http://127.0.0.1:' + server.address().port
  management.setPort(server.address().port)
  browser = await chromium.launch({ headless: true, ...(process.env.OFM_BROWSER_PATH ? { executablePath: process.env.OFM_BROWSER_PATH } : {}) })
})
after(async () => {
  await browser?.close()
  management?.dispose()
  if (server?.listening) {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
})

function iframeDocument(version, height, hold = false) {
  return '<!doctype html><meta charset="utf-8"><output id="result">等待页面桥</output><script>' +
    'const send = data => parent.postMessage({__ofm:1,...data},"*");' +
    'window.addEventListener("message", ({data}) => {' +
    'if (data.type === "rpc-reply" && data.id === 1) document.querySelector("#result").textContent = "桥已回复 " + data.result;' +
    'if (data.type === "rpc-reply" && data.id === 2) document.body.dataset.stale = "true";});' +
    'send({type:"ready"});send({type:"resize",height:' + height + '});' +
    'send({type:"rpc",id:1,method:"describe",params:{version:' + JSON.stringify(version) + '}});' +
    (hold ? 'send({type:"rpc",id:2,method:"hold"});' : '') + '</script>'
}

async function withSite(options, run) {
  const { width = 1440, height = width === 390 ? 844 : 900, sponsor = false, ...stateOverride } = options
  const state = { summary: 200, stats: 200, statsRequests: stats.requests, routing: 200, plugin: { ...plugin }, authenticated: true,
    rpcVersions: [], ...stateOverride }
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width === 390,
    locale: 'en-US', colorScheme: 'dark', reducedMotion: 'reduce' })
  if (!sponsor) await context.addInitScript(({ key, day }) => { if (window.top === window) localStorage.setItem(key, day) }, { key: SPONSOR_DAY_KEY, day: sponsorLocalDay() })
  const page = await context.newPage()
  page.setDefaultTimeout(4500)
  const errors = []
  const delayed = Promise.withResolvers()
  page.on('pageerror', error => errors.push(error.message))
  if (process.env.OFM_S1_DEBUG) page.on('console', message => { if (message.type() === 'error') console.log(message.text()) })
  await page.route('**/api/management/**', async route => {
    const endpoint = new URL(route.request().url()).pathname.slice('/api/management'.length)
    const answer = (json, status = 200) => route.fulfill({ status, json })
    if (endpoint.startsWith('/plugins/assets/')) {
      if (state.assetGate && route.request().method() === 'HEAD') await state.assetGate.promise
      if (endpoint.endsWith('/no-bridge.html')) {
        return route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>本机测试文件没有页面桥</p>' })
      }
      const version = endpoint.slice(-7, -5)
      if (!['v1', 'v2'].includes(version)) return answer({ error: 'Missing test asset' }, 404)
      return route.fulfill({ contentType: 'text/html', body: iframeDocument(version, version === 'v1' ? 410 : 640, state.hold === true && version === 'v1') })
    }
    if (endpoint === '/session') { state.authenticated = true; return answer({ ok: true }) }
    if (!state.authenticated) return answer({ error: 'Sign in first' }, 401)
    switch (endpoint) {
      case '/summary':
        if (state.summary !== 200) return answer({ error: 'Summary unavailable' }, state.summary)
        return answer({ version: 'test', networkMode: 'fixture', baseUrl: origin, catalog: fixtureCatalog, catalogSyncedAt: 0,
          channels: { state: 'ready' }, settings: state.paused ? { ...settings, enabled: false } : settings, plugins: { pages: state.plugin ? [state.plugin] : [] } })
      case '/stats':
        if (state.statsGate) await state.statsGate.promise
        return state.stats === 200 ? answer({ ...stats, requests: state.statsRequests }) : answer({ error: 'Usage unavailable' }, state.stats)
      case '/models/refresh':
        return answer({ catalog: state.refreshedCatalog ?? fixtureCatalog, catalogSyncedAt: Date.now(), sources: state.modelSources ?? {} })
      case '/disclaimer': return answer({ acknowledged: true })
      case '/disclaimer/ack': return answer({ ok: true })
      case '/logout': state.authenticated = false; return answer({ ok: true })
      case '/routing':
        if (state.routing === 'network') return route.abort('internetdisconnected')
        if (state.routing === 'invalid') return route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Bad Gateway</h1>' })
        if (state.routing === 503) return answer({ error: { code: 'ROUTING_UNAVAILABLE', message: 'Routing service unavailable' } }, 503)
        if (typeof state.routing === 'object') return answer({ error: state.routing }, 503)
        return answer({ combos: [], models: [], strategies: ['fallback'] })
      case '/plugins/page-rpc': {
        const body = route.request().postDataJSON()
        if (body.method === 'hold') { await delayed.promise; return answer({ result: '旧页面回应' }).catch(() => {}) }
        state.rpcVersions.push(body.params.version)
        return answer({ result: body.params.version })
      }
      case '/plugins':
        state.pluginListReads = (state.pluginListReads ?? 0) + 1
        if (state.pluginListGate) await state.pluginListGate.promise
        return state.pluginListStatus === 503 ? answer({ error: 'PLUGIN_DIRECTORY_UNAVAILABLE' }, 503) : answer(state.pluginCenter ?? { ok: true })
      case '/plugins/registry/refresh':
        if (state.failAfterPluginRefresh) state.pluginListStatus = 503
        return answer({ ok: true })
      case '/channels/rpc': {
        const { method } = route.request().postDataJSON()
        if (method === 'usage.tokenLedger' || method === 'usage.tokenLedgerHistory') {
          if (state.ledgerStatus && state.ledgerStatus !== 200) return answer({ error: 'Forbidden' }, state.ledgerStatus)
          if (state.failLedger) return answer({ ok: false, error: { code: 'LEDGER_TEMPORARILY_UNAVAILABLE' } })
          return answer({ ok: true, value: { snapshot: { entries: state.ledgerEntries ?? [], channels: [] }, history: [] } })
        }
        return answer({ ok: true, value: { statuses: {} } })
      }
      case '/models/test':
        state.paused = true
        return answer({ error: 'Inference paused', code: 'INFERENCE_PAUSED' }, 503)
      default: return answer({ ok: true })
    }
  })
  try { await run(page, state, context); assert.deepEqual(errors, []) }
  catch (error) {
    if (process.env.OFM_S1_DEBUG) console.log({ url: page.url(), errors, frames: await Promise.all(page.frames().slice(1).map(async frame => [frame.url(), await frame.locator('body').innerText().catch(() => '<读取失败>')])) })
    throw error
  }
  finally { delayed.resolve(); await context.close() }
}

const goto = (page, id) => page.goto(origin + (id ? '/#/' + id : '/'))
const overview = page => page.getByTestId('overview-ready')
const heading = (page, name) => page.getByRole('heading', { name, exact: true })
async function refresh(page) {
  await page.keyboard.press('Control+k')
  const input = page.getByRole('dialog', { name: '命令面板' }).getByRole('combobox')
  await input.fill('刷新控制台数据')
  await input.press('Enter')
}
function changePlugin(state, version) {
  state.plugin = { ...state.plugin, version, url: plugin.url.replace('v1.html', version + '.html') }
}
const activeIs = locator => locator.evaluate(node => node === document.activeElement)

test('P1.1 同 ID 的新 URL 重新握手、接收尺寸、回复 RPC 并终止旧请求', async () => {
  await withSite({ hold: true }, async (page, state) => {
    await goto(page, plugin.id)
    await page.frameLocator('iframe').getByText('桥已回复 v1').waitFor()
    assert.equal(await page.locator('iframe').evaluate(node => node.style.height), '410px')
    const aborted = page.waitForEvent('requestfailed', { predicate: request => request.url().endsWith('/plugins/page-rpc') &&
      request.postDataJSON()?.method === 'hold', timeout: 5500 }).then(() => true, () => false)
    changePlugin(state, 'v2')
    await refresh(page)
    await page.frameLocator('iframe').getByText('桥已回复 v2').waitFor()
    assert.equal(await page.locator('iframe').evaluate(node => node.style.height), '640px')
    assert.deepEqual(state.rpcVersions, ['v1', 'v2'])
    assert.equal(await aborted, true, '旧 iframe 的在途 RPC 应取消')
    assert.equal(await page.frameLocator('iframe').locator('body').getAttribute('data-stale'), null)
  })
})

test('P1.1 与 P1.5 新 URL 区分快速 404 和成功取文件后的握手超时', async () => {
  await withSite({ width: 390, height: 436 }, async (page, state) => {
    await goto(page, plugin.id)
    await page.frameLocator('iframe').getByText('桥已回复 v1').waitFor()
    const section = page.getByTestId('plugin-page')
    const error = section.locator('[data-state="error"]')
    const back = error.getByRole('button', { name: '返回插件中心', exact: true })
    const refreshControl = section.getByRole('button', { name: '刷新', exact: true })
    const missing = page.waitForResponse(response => response.url().endsWith('/missing.html') && response.request().method() === 'HEAD')
    changePlugin(state, 'missing')
    await refresh(page)
    assert.equal((await missing).status(), 404)
    await error.getByRole('alert').getByRole('heading', { name: '插件页面未能加载' }).waitFor()
    await error.getByText('当前服务已不再提供此页面。', { exact: false }).waitFor()
    await back.waitFor()
    assert.equal(await error.getByRole('button', { name: '重试', exact: true }).count(), 0, '卡内不得重复恢复动作')
    await refreshControl.waitFor()
    assert.equal(await section.locator('iframe').count(), 0, '404 已确认，无需创建 iframe 等待超时')

    const reads = Promise.all(['HEAD', 'GET'].map(method => page.waitForResponse(response =>
      response.url().endsWith('/no-bridge.html') && response.request().method() === method)))
    changePlugin(state, 'no-bridge')
    await refresh(page)
    assert.deepEqual((await reads).map(response => response.status()), [200, 200])
    const waiting = section.locator('.plugin-page-pending')
    await waiting.locator('[aria-current=step]').filter({ hasText: /^等待插件初始化$/ }).waitFor()
    assert.equal(await section.locator('iframe').evaluate(node => node.hidden), true, '未握手的页面保持隐藏')
    await refreshControl.focus()
    await page.keyboard.press('Tab')
    assert.equal(await activeIs(waiting.getByRole('button', { name: '返回插件中心' })), true)
    const frameWait = performance.now()
    await error.getByRole('alert').getByRole('heading', { name: '插件页面未能加载' }).waitFor({ timeout: 13_000 })
    assert.ok(performance.now() - frameWait >= 9000, '文件成功时必须等真实握手期限，而非提前报错')
    await error.getByText('页面文件可能已被卸载或校验失败。', { exact: false }).waitFor()
    assert.equal(await activeIs(back), true, '握手超时后应聚焦可见的返回按钮')
    assert.equal(await error.getByRole('button', { name: '重试', exact: true }).count(), 0)
    await refreshControl.waitFor()
  })
})

test('终验 P1 动态插件页键盘刷新保持同一焦点按钮，失败重试也不丢焦点', async () => {
  const gate = Promise.withResolvers()
  await withSite({ width: 390, height: 436 }, async (page, state) => {
    await goto(page, plugin.id)
    await page.frameLocator('iframe').getByText('桥已回复 v1').waitFor()
    const section = page.getByTestId('plugin-page')
    const frameContent = section.getByTestId('plugin-page-content')
    const pending = section.getByRole('status').filter({ hasText: '正在加载插件页面，等待插件完成初始化。' })
    const refreshControl = section.getByRole('button', { name: '刷新', exact: true })
    await refreshControl.focus()
    const button = await refreshControl.elementHandle()
    assert.ok(button)
    state.assetGate = gate
    await page.keyboard.press('Enter')
    await page.locator('.plugin-page-pending').waitFor()
    assert.equal(await button.evaluate(node => node.isConnected), true, '刷新按钮不得在加载时离开 DOM')
    assert.equal(await button.evaluate(node => node === document.activeElement), true, '加载时焦点必须留在同一刷新按钮')
    assert.equal(await frameContent.getAttribute('aria-busy'), 'true')
    assert.equal(await pending.count(), 1)
    assert.equal(await pending.isVisible(), true)
    assert.equal(await pending.evaluate(node => node.closest('[aria-busy="true"]') === null), true)
    assert.equal(await button.getAttribute('aria-busy'), 'true')
    assert.equal(await button.getAttribute('aria-disabled'), 'true')
    state.assetGate = undefined
    gate.resolve()
    await page.frameLocator('iframe').getByText('桥已回复 v1').waitFor()
    await page.locator('.plugin-page-pending').waitFor({ state: 'hidden' })
    assert.equal(await button.evaluate(node => node.isConnected), true, '加载完成后仍应保留同一刷新按钮')
    assert.equal(await button.evaluate(node => node === document.activeElement), true, '加载完成后焦点必须留在刷新按钮')
    assert.equal(await frameContent.getAttribute('aria-busy'), 'false')
    assert.equal(await button.getAttribute('aria-busy'), 'false')

    changePlugin(state, 'missing')
    await refresh(page)
    const error = page.locator('[data-state="error"]')
    await error.getByRole('heading', { name: '插件页面未能加载' }).waitFor({ timeout: 13_000 })
    assert.equal(await button.evaluate(node => node.isConnected), true)
    assert.equal(await button.evaluate(node => node === document.activeElement), true)
    assert.equal(await error.getByRole('button', { name: '重试', exact: true }).count(), 0)
    assert.equal(await error.getByRole('button', { name: '返回插件中心' }).count(), 1)
    const retryGate = Promise.withResolvers()
    state.assetGate = retryGate
    try {
      await refreshControl.press('Enter')
      await page.locator('.plugin-page-pending').waitFor()
      assert.equal(await button.evaluate(node => node.isConnected), true)
      assert.equal(await button.evaluate(node => node === document.activeElement), true, '重试后焦点必须回到稳定刷新按钮')
      assert.equal(await frameContent.getAttribute('aria-busy'), 'true')
      assert.equal(await pending.count(), 1)
      assert.equal(await pending.isVisible(), true)
      await page.keyboard.press('Tab')
      const loadingBack = section.locator('.plugin-page-pending').getByRole('button', { name: '返回插件中心' })
      assert.equal(await activeIs(loadingBack), true, '加载态返回可通过键盘到达')
      state.assetGate = undefined
      retryGate.resolve()
      const errorBack = error.getByRole('button', { name: '返回插件中心' })
      await errorBack.waitFor()
      assert.equal(await activeIs(errorBack), true, '404 后焦点应到错误态返回按钮')
    } finally {
      retryGate.resolve()
    }
  })
})

test('终验 P1 插件中心自由文本在中文界面本地化并保留安全诊断', async () => {
  const registryError = 'mirror.example.invalid: the registry failed its signature check REGISTRY_SIGNATURE_INVALID'
  const recordError = 'the extension did not answer its startup action within 5s'
  const installed = [{
    id: 'fixture-startup-timeout', name: '启动超时插件', version: '1.0.0', kind: 'enhancement', kinds: ['enhancement'],
    type: 'enhancement', description: '用于终验中文错误回退。', author: '本机替身', license: '', homepage: '', repository: '',
    icon: '', permissions: { network: [], secrets: [], storage: false }, config: [], hooks: [], enabled: true, builtin: false,
    essential: false, source: 'registry', verified: true, installedAt: '2026-11-30T01:30:00.000Z', state: 'pending',
    error: recordError, apiVersion: '1', requires: [], provides: [], selfTestAvailable: false, secrets: [], values: {},
    pages: [], pageCount: 0, fileCount: 1, modelCount: 0,
  }]
  const pluginCenter = { installed, registry: { generatedAt: '2026-11-30T01:30:00.000Z', plugins: [] },
    registryError, pages: [], audit: [], updates: [], registryMeta: { source: 'bundled', fetchedAt: Date.now(), generatedAt: '2026-11-30T01:30:00.000Z', soakHours: 24 },
    settings: { developerPlugins: false, autoUpdateExtensions: false } }
  await withSite({ width: 390, pluginCenter }, async page => {
    await goto(page, 'plugins')
    const root = page.getByTestId('plugins-page')
    const registryNotice = root.locator('.notice').filter({ hasText: '市场索引读取失败' })
    const recordNotice = root.locator('.plugin-error').filter({ hasText: '插件未能在限定时间内完成启动操作' })
    await registryNotice.waitFor()
    await recordNotice.waitFor()
    const settingTargets = await root.locator('.plugin-switch, .plugin-check').evaluateAll(nodes =>
      nodes.map(node => ({ width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height })))
    assert.ok(settingTargets.length >= 2)
    assert.deepEqual(settingTargets.filter(box => box.width + 1 / 1024 < 40 || box.height + 1 / 1024 < 40), [])
    const registryText = await registryNotice.innerText()
    const recordText = await recordNotice.innerText()
    for (const message of [registryText, recordText]) {
      assert.match(message, /\p{Script=Han}/u)
      assert.doesNotMatch(message, /mirror\.example\.invalid|the registry failed|the extension did not answer|within 5s/)
    }
    assert.match(registryText, /诊断代码：REGISTRY_SIGNATURE_INVALID/)
    await page.evaluate(() => localStorage.setItem('ofm-lang', 'en'))
    await page.reload()
    await root.locator('.notice').filter({ hasText: registryError }).waitFor()
    await root.locator('.plugin-error').filter({ hasText: recordError }).waitFor()
  })
})

test('Apple P0/P1.04 设置开关恢复紧凑轨道、位置语义与 40px 命中盒', async () => {
  await withSite({}, async page => {
    await goto(page, 'settings')
    await page.getByTestId('settings-ready').waitFor()
    const input = page.locator('input[name="enabled"][role="switch"]')
    const control = input.locator('..')
    const track = control.locator('.ui-switch-track')
    const box = await control.boundingBox()
    const trackBox = await track.boundingBox()
    assert.ok(box && Math.abs(box.width - 48) <= 1 / 1024 && box.height >= 40)
    assert.ok(trackBox && Math.abs(trackBox.width - 48) <= 1 / 1024 && Math.abs(trackBox.height - 24) <= 1 / 1024)
    const on = await track.evaluate(node => {
      const thumb = getComputedStyle(node, '::after')
      return { width: thumb.width, height: thumb.height, transform: thumb.transform }
    })
    assert.equal(on.width, '16px')
    assert.equal(on.height, '16px')
    assert.match(on.transform, /matrix\(1, 0, 0, 1, 24, 0\)/)
    await input.press('Space')
    await page.waitForTimeout(180)
    assert.equal(await input.isChecked(), false)
    assert.equal(await track.evaluate(node => getComputedStyle(node, '::after').transform), 'none')
    await input.press('Space')
    await page.waitForTimeout(180)
    assert.equal(await input.isChecked(), true)
    const disabled = page.locator('input[name="standaloneProbe"][role="switch"]')
    const disabledBox = await disabled.locator('..').boundingBox()
    assert.ok(disabledBox && disabledBox.width >= 40 && disabledBox.height >= 40)
    assert.ok(Number(await disabled.locator('..').evaluate(node => getComputedStyle(node).opacity)) < 1)
  })
})

for (const width of [1024, 390]) test('Apple P1.02 路由详情字段边界、搜索轴线和焦点 ' + width, async () => {
  const routing = { combos: [{ id: 'combo:review', name: '验收路由', strategy: 'fallback', stickyLimit: 1,
    models: ['fixture/test'], enabled: true }], models: [{ id: 'fixture/test', name: '验收模型', channel: 'anonymous' }],
    strategies: ['fallback'] }
  await withSite({ width }, async page => {
    await page.route('**/api/management/routing', route => route.fulfill({ json: routing }))
    await goto(page, 'routing')
    const routeSwitch = page.locator('.rt-group-row .ui-switch').first()
    const routeSwitchBox = await routeSwitch.boundingBox()
    assert.ok(routeSwitchBox && Math.abs(routeSwitchBox.width - 48) <= 1 / 1024 && routeSwitchBox.height >= 40)
    const edit = page.getByRole('button', { name: '编辑路由组 验收路由' })
    await edit.focus()
    await edit.press('Enter')
    const dialog = page.locator('.wb-dialog[open]')
    await dialog.waitFor()
    const name = dialog.getByRole('textbox').first()
    const field = await name.evaluate(node => {
      const css = getComputedStyle(node)
      return { height: node.getBoundingClientRect().height, border: css.borderTopWidth, borderColor: css.borderTopColor,
        background: css.backgroundColor }
    })
    assert.ok(field.height >= 40 && Number.parseFloat(field.border) >= 1)
    assert.notEqual(field.borderColor, 'rgba(0, 0, 0, 0)')
    assert.notEqual(field.background, 'rgba(0, 0, 0, 0)')
    const search = dialog.locator('.rt-picker-filters .wb-search')
    const searchInput = search.getByRole('textbox')
    const searchBox = await search.boundingBox(), inputBox = await searchInput.boundingBox()
    const iconBox = await search.locator('svg').first().boundingBox()
    assert.ok(searchBox && searchBox.height >= 40)
    assert.ok(searchBox && inputBox && iconBox)
    assert.ok(Math.abs((inputBox.y + inputBox.height / 2) - (iconBox.y + iconBox.height / 2)) <= 2,
      '搜索图标与输入必须同轴')
    await searchInput.focus()
    assert.equal(await searchInput.evaluate(node => node === document.activeElement), true)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await edit.evaluate(node => node === document.activeElement), true)

    // 空格键按下时保持关闭，松开后才由浏览器触发按钮。
    await page.keyboard.down('Space')
    try { assert.equal(await dialog.count(), 0) }
    finally { await page.keyboard.up('Space') }
    await dialog.waitFor()
    assert.equal(await dialog.evaluate(node => node.contains(document.activeElement) && node.getAnimations().length === 0), true)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await edit.evaluate(node => node === document.activeElement), true)
  })
})

test('P1.2 390px 下长说明、长路径和长标题不撑开画布或导航', async () => {
  const tokens = 'x'.repeat(135) + '/' + 'very-long-path/'.repeat(12)
  await withSite({ width: 390, plugin: { ...plugin, description: '插件说明 ' + tokens, title: '插件中文标题'.repeat(15) + tokens } }, async page => {
    await goto(page, plugin.id)
    await page.getByTestId('plugin-page').locator('h1').waitFor()
    const widths = await page.evaluate(() => Object.fromEntries([
      ['root', document.documentElement], ['main', document.querySelector('main')], ['header', document.querySelector('.ui-page-header')],
      ['topbar', document.querySelector('.atlas-topbar')],
    ].map(([key, node]) => [key, [node.scrollWidth, node.clientWidth]])))
    for (const [key, [outer, inner]] of Object.entries(widths)) assert.ok(outer <= inner, key + ': ' + JSON.stringify(widths))
  })
})

test('P1.3 冷启动和已登录的 403 都进入权限恢复，401 仍进入会话失效登录', async () => {
  await withSite({ summary: 403 }, async (page, state) => {
    await goto(page)
    await heading(page, '需要所有者权限').waitFor()
    assert.equal(await page.getByRole('button', { name: '重新连接' }).count(), 0)
    state.summary = 200
    await goto(page)
    await overview(page).waitFor()
    state.summary = 403
    await refresh(page)
    await heading(page, '需要所有者权限').waitFor()
    assert.equal(await page.locator('.atlas-connection-notice').count(), 0)
    assert.equal(await overview(page).count(), 0, '被拒绝后不显示上次读取的内容')
    await page.getByRole('button', { name: '切换登录' }).waitFor()
    state.summary = 200
    state.authenticated = false
    await page.getByRole('button', { name: '重新检查权限' }).click()
    await page.getByTestId('login-screen').waitFor()
    await page.getByTestId('login-screen').getByRole('alert').filter({ hasText: '管理会话已失效' }).waitFor()
  })
})

test('P1.3 冷启动和已有缓存的部分失败保留可读内容，手动刷新报告部分结果', async () => {
  await withSite({ stats: 503 }, async (page, state) => {
    await goto(page)
    const overviewPage = overview(page)
    await overviewPage.waitFor()
    await overviewPage.getByRole('button', { name: '查看接入配置' }).waitFor()
    await overviewPage.getByRole('alert').filter({ hasText: '暂时无法读取用量' }).waitFor()
    assert.equal(await overviewPage.locator('.ov-chart[role=img]').count(), 0)
    state.stats = 200
    await refresh(page)
    await overviewPage.locator('.ov-chart[role=img]').waitFor()
    await page.locator('.ui-toast').getByText('控制台数据已刷新', { exact: true }).waitFor()
    state.stats = 503
    await refresh(page)
    await page.locator('.page').getByText('用量暂时无法刷新，正在显示上次读取的数据。').waitFor()
    assert.equal(await page.locator('.ui-toast').count(), 0, '部分失败只保留故障处说明，不出现第二个 toast')
    assert.equal(await page.locator('.ui-toast').getByText('控制台数据已刷新', { exact: true }).count(), 0)
    await overviewPage.locator('.ov-chart[role=img]').waitFor()
    state.stats = 403
    await refresh(page)
    await overviewPage.getByRole('heading', { name: '无法读取用量，需要管理权限' }).waitFor()
    assert.equal(await overviewPage.locator('.ov-chart[role=img]').count(), 0, '403 后撤下缓存用量')
    assert.equal(await page.locator('.ui-toast').count(), 0)
    await overviewPage.getByRole('button', { name: '查看接入配置' }).waitFor()
  })
})

test('P1.4 断网、后端英文异常和无效响应在中文界面给出中文说明，英文可切换', async () => {
  await withSite({}, async (page, state, context) => {
    await goto(page)
    await overview(page).waitFor()
    assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
    state.routing = 'network'
    await context.setOffline(true)
    await page.evaluate(() => { location.hash = '#/routing' })
    const error = page.locator('.rt-page .wb-error')
    await error.waitFor()
    assert.match(await error.innerText(), /网络|无法连接/)
    assert.doesNotMatch(await error.innerText(), /Failed to fetch|NetworkError/)
    await context.setOffline(false)
    state.routing = 503
    await error.getByRole('button', { name: '重试' }).click()
    await error.getByText(/ROUTING_UNAVAILABLE/).waitFor()
    assert.match(await error.innerText(), /\p{Script=Han}/u)
    assert.doesNotMatch(await error.innerText(), /Routing service unavailable/)
    state.routing = 'invalid'
    await error.getByRole('button', { name: '重试' }).click()
    await error.getByText(/服务返回了无效响应/).waitFor()
    state.routing = 503
    await page.evaluate(() => localStorage.setItem('ofm-lang', 'en'))
    await page.reload()
    await error.getByText('Routing service unavailable').waitFor()
    assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  })
})

test('P1.4 中文界面保留后端诊断码并隐藏英文异常原文', async () => {
  await withSite({ routing: 503 }, async page => {
    await goto(page, 'routing')
    const error = page.locator('.rt-page .wb-error')
    await error.waitFor()
    const message = await error.innerText()
    assert.doesNotMatch(message, /Routing service unavailable/)
    assert.match(message, /ROUTING_UNAVAILABLE/)
  })
})

test('第 2 轮 P1 用量页 503 保留旧数据和重试，恢复 200 才报告成功', async () => {
  await withSite({}, async (page, state) => {
    await goto(page, 'usage')
    const usage = page.getByTestId('usage-ready')
    const update = usage.getByRole('button', { name: '更新统计', exact: true })
    const success = usage.getByText('统计已更新', { exact: true })
    const cachedMessage = '用量暂时无法刷新，正在显示上次读取的数据。'
    const cached = page.locator('.page .ui-inline-notice').filter({ hasText: cachedMessage })
    const commandSuccess = page.locator('.ui-toast').getByText('控制台数据已刷新', { exact: true })
    const requests = usage.locator('[data-metric="物理请求"]')
    await update.waitFor()
    assert.equal(await requests.innerText(), '17')
    await refresh(page)
    await commandSuccess.waitFor()
    state.stats = 503
    await update.click()
    await cached.waitFor()
    await update.waitFor()
    assert.equal(await success.count(), 0, '统计 503 时不能出现成功提示')
    assert.equal(await commandSuccess.count(), 0, '统计 503 时不能保留此前的全量成功提示')
    assert.equal(await requests.innerText(), '17')
    assert.equal(await cached.getByRole('button', { name: '重试', exact: true }).isEnabled(), true)
    assert.equal(await update.isEnabled(), true)
    await page.getByRole('status').filter({ hasText: cachedMessage }).waitFor()

    state.stats = 200
    state.statsRequests = 29
    await update.click()
    await success.waitFor()
    assert.equal(await requests.innerText(), '29')
    assert.equal(await cached.count(), 0)

    state.stats = 503
    await refresh(page)
    await cached.waitFor()
    assert.equal(await success.count(), 0, '后续统计失败应同时清掉旧成功提示')
    assert.equal(await requests.innerText(), '29')
  })
})

test('第 2 轮 P1 中文前缀的英文异常只在英文模式显示原始详情', async () => {
  const detail = '读取路由失败：Routing service unavailable'
  const fault = { code: 'ROUTING_UNAVAILABLE', message: detail }
  await withSite({ routing: fault }, async (page, state) => {
    await goto(page, 'routing')
    const error = page.locator('.rt-page .wb-error')
    await error.getByText(/ROUTING_UNAVAILABLE/).waitFor()
    assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
    const message = await error.innerText()
    assert.doesNotMatch(message, /读取路由失败：|Routing service unavailable/)
    assert.match(message, /服务暂时无法处理请求/)
    assert.match(message, /诊断代码：ROUTING_UNAVAILABLE/)

    state.routing = { ...fault, code: 'UNSAFE/PRIVATE PATH' }
    await page.reload()
    await error.waitFor()
    assert.doesNotMatch(await error.innerText(), /诊断代码|PRIVATE PATH/)

    state.routing = fault
    await page.evaluate(() => localStorage.setItem('ofm-lang', 'en'))
    await page.reload()
    await error.getByText(detail, { exact: false }).waitFor()
    assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  })
})

test('P1.5 共享整页错误出现时会播报并提供键盘可达的重试', async () => {
  await withSite({ stats: 503 }, async page => {
    await goto(page, 'usage')
    const error = page.locator('[data-state="error"]')
    await error.getByRole('alert').getByRole('heading', { name: '暂时无法读取用量' }).waitFor()
    await error.getByRole('button', { name: '重试' }).focus()
    assert.equal(await activeIs(error.getByRole('button', { name: '重试' })), true)
  })
})

for (const width of [1440, 390]) test('P1.5 赞助关闭后焦点落在可见入口 ' + width, async () => {
  await withSite({ width, sponsor: true }, async page => {
    await goto(page)
    await page.locator('.ofm-sponsor-dialog[open]').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.ofm-sponsor-dialog').waitFor({ state: 'hidden' })
    const control = width === 1440 ? page.locator('.atlas-rail').getByRole('button', { name: '系统', exact: true })
      : page.getByRole('button', { name: '打开导航' })
    await page.waitForFunction(name => document.activeElement?.textContent?.trim() === name ||
      document.activeElement?.getAttribute('aria-label') === name, width === 1440 ? '系统' : '打开导航', { timeout: 1800 })
    assert.equal(await activeIs(control), true)
    await control.press('Enter')
    if (width === 390) await page.locator('.atlas-drawer[open]').getByRole('button', { name: '系统', exact: true }).click()
    const navigation = width === 1440 ? page.locator('.atlas-context') : page.locator('.atlas-drawer[open]')
    await navigation.getByRole('link', { name: '来自赞助商的广告', exact: true }).press('Enter')
    await page.waitForURL('**/#/sponsor')
    await heading(page, '来自赞助商的广告').waitFor()
  })
})

test('P2.3 屏幕另一处聚焦时，Esc 仍可关闭纯悬停提示', async () => {
  await withSite({}, async page => {
    await goto(page)
    await overview(page).waitFor()
    const main = page.locator('main')
    await main.focus()
    await page.getByRole('button', { name: '打开命令面板' }).hover()
    const hint = page.locator('.atlas-tools .ui-tooltip').first().getByRole('tooltip')
    const isShown = shown => hint.evaluate((node, expected) => (Number(getComputedStyle(node).opacity) === 1) === expected, shown)
    assert.equal(await isShown(true), true)
    await page.keyboard.press('Escape')
    assert.equal(await isShown(false), true)
    assert.equal(await activeIs(main), true)
  })
})

test('P2.3 移动抽屉打开免责声明后，关闭回到导航按钮', async () => {
  await withSite({ width: 390 }, async page => {
    await goto(page)
    await overview(page).waitFor()
    const menu = page.getByRole('button', { name: '打开导航' })
    await menu.click()
    const drawer = page.locator('.atlas-drawer[open]')
    await drawer.getByRole('button', { name: '系统', exact: true }).click()
    await drawer.getByRole('button', { name: '使用须知与免责声明' }).click()
    const disclaimer = page.locator('.ofm-disclaimer-dialog[open]')
    await disclaimer.waitFor()
    await page.keyboard.press('Escape')
    await disclaimer.waitFor({ state: 'hidden' })
    assert.equal(await activeIs(menu), true)
  })
})

test('desktop shell and routing remain usable while the usage endpoint is pending', async () => {
  const statsGate = Promise.withResolvers()
  try {
    await withSite({ statsGate, stats: 503 }, async (page, state) => {
      await goto(page, 'routing')
      try {
        await heading(page, '模型路由').waitFor({ timeout: 2600 })
      } finally { statsGate.resolve() }
      assert.equal(await page.locator('#app').getAttribute('data-page'), 'routing')
      await page.locator('button[data-space="observe"]').filter({ visible: true }).first().evaluate(button => button.click())
      await page.locator('a[data-page="usage"]').filter({ visible: true }).first().evaluate(link => link.click())
      await heading(page, '暂时无法读取用量').waitFor()
      state.stats = 200
      await page.getByRole('button', { name: '重试', exact: true }).evaluate(button => button.click())
      await page.getByTestId('usage-ready').waitFor()
    })
  } finally { statsGate.resolve() }
})

test('model refresh applies its returned catalog while startup usage is still pending', async () => {
  const statsGate = Promise.withResolvers()
  try {
    await withSite({ statsGate, refreshedCatalog: [{ id: 'fixture/new', name: '新目录模型', routable: true }] }, async page => {
      await goto(page, 'models')
      const models = page.getByTestId('models-ready')
      const previous = models.getByRole('button', { name: '测试模型：fixture/model' })
      const updated = models.getByRole('button', { name: '测试模型：fixture/new' })
      await previous.waitFor()
      await models.getByRole('button', { name: '刷新清单', exact: true }).evaluate(button => button.click())
      await updated.waitFor({ timeout: 2600 })
      await models.getByText('模型清单已更新', { exact: true }).waitFor()
      assert.equal(await previous.count(), 0)
    })
  } finally { statsGate.resolve() }
})

test('model directory refresh keeps the catalog and distinguishes failed sources from success', async () => {
  await withSite({ modelSources: { free: { ok: false }, kilo: { ok: true }, sealed: { ok: false, skipped: true } } }, async (page, state) => {
    await goto(page, 'models')
    const models = page.getByTestId('models-ready')
    await models.getByRole('button', { name: '刷新清单', exact: true }).evaluate(button => button.click())
    const warning = models.getByRole('alert').filter({ hasText: '匿名模型' })
    await warning.waitFor()
    assert.equal(await warning.getByText(/EAC 协付/).count(), 0)
    assert.equal(await models.getByText('模型清单已更新', { exact: true }).count(), 0)
    await models.getByTestId('model-result-count').waitFor()
    state.modelSources.free.ok = true
    await warning.getByRole('button', { name: '重试', exact: true }).evaluate(button => button.click())
    await models.getByText('模型清单已更新', { exact: true }).waitFor()
    assert.equal(await warning.count(), 0)
  })
})

test('plugin refresh publishes success only when the refreshed list can be read', async () => {
  const pluginCenter = { installed: [], registry: null, pages: [], audit: [], updates: [],
    settings: { developerPlugins: false, autoUpdateExtensions: false } }
  await withSite({ pluginCenter, failAfterPluginRefresh: true }, async (page, state) => {
    await goto(page, 'plugins')
    await heading(page, '还没有安装插件').waitFor()
    const surface = page.getByTestId('plugins-page')
    const button = surface.getByRole('button', { name: '刷新市场', exact: true })
    await button.evaluate(control => control.click())
    const failure = surface.getByRole('alert').filter({ hasText: 'PLUGIN_DIRECTORY_UNAVAILABLE' })
    await failure.waitFor()
    const success = surface.getByRole('status').filter({ hasText: '插件市场已刷新' })
    assert.equal(await success.count(), 0)
    state.pluginListStatus = 200
    state.failAfterPluginRefresh = false
    await button.evaluate(control => control.click())
    await success.waitFor()
    assert.equal(await failure.count(), 0)
  })
})

test('plugin center retry blocks duplicate list reads while busy', async () => {
  const held = Promise.withResolvers()
  const pluginCenter = { installed: [], registry: null, pages: [], audit: [], updates: [],
    settings: { developerPlugins: false, autoUpdateExtensions: false } }
  try {
    await withSite({ pluginCenter, pluginListStatus: 503 }, async (page, state) => {
      await goto(page, 'plugins')
      const center = page.getByTestId('plugins-page')
      const retry = center.getByRole('button', { name: '重试', exact: true })
      await retry.waitFor()
      assert.equal(state.pluginListReads, 1)
      state.pluginListGate = held
      const request = page.waitForRequest(req => new URL(req.url()).pathname === '/api/management/plugins')
      await retry.evaluate(button => { button.click(); button.click() })
      await request
      try {
        await retry.and(center.locator('[aria-disabled="true"]')).waitFor({ timeout: 2200 })
      } finally {
        state.pluginListStatus = 200
        held.resolve()
      }
      await heading(page, '还没有安装插件').waitFor()
      assert.equal(state.pluginListReads, 2)
    })
  } finally { held.resolve() }
})

test('desktop channel ledger and logs show RPC errors and can be retried separately', async () => {
  await withSite({ failLedger: true }, async (page, state) => {
    await goto(page, 'channels')
    for (const name of ['渠道用量', '请求日志']) {
      state.failLedger = true
      await page.getByRole('tab', { name, exact: true }).evaluate(control => control.click())
      const panel = page.getByRole('tabpanel', { name, exact: true })
      const failure = panel.getByRole('alert').filter({ hasText: 'LEDGER_TEMPORARILY_UNAVAILABLE' })
      await failure.waitFor()
      assert.equal(await panel.locator('.ofm_skel').count(), 0)
      state.failLedger = false
      await panel.getByRole('button', { name: '刷新', exact: true }).evaluate(control => control.click())
      await failure.waitFor({ state: 'detached' })
    }
  })
})

test('ledger failures keep the last reading and explain permission denial', async () => {
  const entry = { ts: 1770000000000, provider: '渠道甲', model: '模型乙', accountId: '账号丙',
    channel: 'gateway', durationMs: 900, ttftMs: 200, tps: 24, inputTokens: 20, outputTokens: 30 }
  await withSite({ width: 1280, ledgerEntries: [entry] }, async (page, state) => {
    await goto(page, 'channels')
    await page.getByRole('tab', { name: '请求日志', exact: true }).evaluate(control => control.click())
    const panel = page.getByRole('tabpanel', { name: '请求日志', exact: true })
    const table = panel.getByRole('table')
    await table.getByRole('cell', { name: '渠道甲', exact: true }).waitFor()
    const rowsBefore = await table.locator('tbody tr').count()
    state.failLedger = true
    await panel.getByRole('button', { name: '刷新', exact: true }).evaluate(control => control.click())
    const alert = panel.getByRole('alert')
    await alert.filter({ hasText: 'LEDGER_TEMPORARILY_UNAVAILABLE' }).waitFor()
    assert.match(await alert.innerText(), /上次读数/)
    assert.equal(await table.locator('tbody tr').count(), rowsBefore)
    state.failLedger = false
    state.ledgerStatus = 403
    const retry = panel.getByRole('button', { name: '重试读取', exact: true })
    await retry.waitFor()
    await retry.evaluate(control => control.click())
    await alert.filter({ hasText: '没有读取这项数据的权限' }).waitFor()
    assert.equal(await table.locator('tbody tr').count(), rowsBefore)
    state.ledgerStatus = 200
    await page.waitForFunction(() => {
      const button = [...document.querySelectorAll('button')].find(item => item.textContent.trim() === '重试读取')
      return button !== undefined && !button.disabled
    })
    await retry.evaluate(control => control.focus())
    await retry.evaluate(control => control.click())
    await alert.waitFor({ state: 'detached' })
    assert.equal(await table.locator('tbody tr').count(), rowsBefore)
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === '刷新')
  })
})

test('desktop request logs reveal long values on touch and keep the table contained', async () => {
  const provider = '渠道' + 'x'.repeat(180)
  const model = 'model-' + 'y'.repeat(180)
  const accountId = 'account-' + 'z'.repeat(180)
  const entry = { ts: 1770000000000, provider, model, accountId, channel: 'gateway',
    durationMs: 900, ttftMs: 200, tps: 24, inputTokens: 20, outputTokens: 30 }
  await withSite({ width: 1280, ledgerEntries: [entry] }, async page => {
    await goto(page, 'channels')
    await page.getByRole('tab', { name: '请求日志', exact: true }).evaluate(control => control.click())
    const panel = page.getByRole('tabpanel', { name: '请求日志', exact: true })
    const table = panel.getByRole('table')
    await panel.getByRole('button', { name: provider, exact: true }).waitFor()
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
      const bounds = await table.evaluate(node => ({
        content: node.parentElement.scrollWidth, available: node.parentElement.clientWidth,
        pageContent: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth,
      }))
      assert.ok(bounds.available > 0 && bounds.content <= bounds.available + 1,
        `request log width at ${width}px: ${bounds.content}/${bounds.available}`)
      assert.ok(bounds.pageContent <= bounds.viewport + 1, `page overflow at ${width}px`)
      assert.equal(await table.getByRole('columnheader').count(), 14)
      for (const value of [provider, model, accountId]) {
        const cellValue = panel.getByRole('button', { name: value, exact: true })
        assert.equal(await cellValue.getAttribute('title'), value)
        assert.equal(await cellValue.getAttribute('aria-expanded'), 'false')
      }
      console.log(`request log width at ${width}px: ${bounds.content}/${bounds.available}`)
    }
    const longText = panel.getByRole('button', { name: provider, exact: true })
    const text = longText.locator('.ofm_logtext')
    assert.equal(await text.evaluate(node => getComputedStyle(node).webkitLineClamp), '2')
    assert.ok(await longText.locator('.ofm_loghint').isVisible(), 'touch needs a visible full-text affordance')
    await longText.focus()
    await page.keyboard.press('Enter')
    assert.equal(await longText.getAttribute('aria-expanded'), 'true')
    assert.equal(await text.evaluate(node => getComputedStyle(node).webkitLineClamp), 'none')
    assert.ok(await text.evaluate(node => node.scrollHeight <= node.clientHeight + 1))
    await page.keyboard.press('Enter')
    assert.equal(await longText.getAttribute('aria-expanded'), 'false')
  })
})

test('a stale enabled model page reconciles a server-side pause', async () => {
  await withSite({}, async (page) => {
    await goto(page, 'models')
    const test = page.getByRole('button', { name: '测试模型：fixture/model' })
    await test.waitFor()
    assert.equal(await test.isEnabled(), true)
    await test.evaluate(control => control.click())
    await page.getByText('推理服务已暂停，请先在服务设置中启用。', { exact: true }).waitFor()
    await page.waitForFunction(() => document.querySelector('button[aria-label="测试模型：fixture/model"]')?.getAttribute('aria-disabled') === 'true')
  })
})
