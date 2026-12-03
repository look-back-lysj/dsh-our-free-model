/** 使用真实构建资源和隔离接口，验证 React 应用的跨页面状态及会话边界。 */
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { createManagement } from '../packages/standalone/management.mjs'
import { eacPendingKey } from '../packages/standalone/frontend/session-events.mjs'
import { buildStats } from '../src/core/stats.js'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.OFM_PLAYWRIGHT_MODULE ?? 'playwright')
const management = createManagement({ stores: { settings: { get: () => ({ forwardKey: 'isolated' }) } }, info: () => ({}) })
const server = http.createServer((req, res) => { void management.handleRequest(req, res) })
server.listen(0, '127.0.0.1'); await once(server, 'listening')
const baseUrl = `http://127.0.0.1:${server.address().port}`
management.setPort(server.address().port)
const browser = await chromium.launch({ headless: true, executablePath: process.env.OFM_BROWSER_EXECUTABLE })
const settings = {
  enabled: true, exposeRegionModels: true, streamRecovery: true, standaloneProbe: false,
  defaultMaxTokens: 32768, probeIntervalMinutes: 15,
  hiddenModelIds: [], hideFreeModels: false, hideEacModels: false,
  visibilityPolicy: { mode: 'blocklist', hiddenLanes: [], visibleIds: [] },
}
const routing = {
  combos: Array.from({ length: 12 }, (_, index) => ({
    id: 'combo:fixture-' + index, name: '验收路由 ' + (index + 1), strategy: 'fallback',
    stickyLimit: 1, models: ['fixture/model'], enabled: true,
  })),
  models: [{ id: 'fixture/model', name: '测试模型', channel: 'anonymous' }],
  strategies: ['fallback'],
}
let loggedIn = false, key = 'ofm-ui-isolated-key', summaryReads = 0, disclaimerAcknowledged = false, requestLang = '', modelTestStarted
let rejectSettings = false
const eacLink = 'eac-fixture-pending-link'
const eacAuthUrl = baseUrl + '/fixture/eac/authorize'
let eacPollFailure = { status: 403, error: 'fixture access denied' }
const isEacPoll = request => new URL(request.url()).pathname === '/api/management/eac/login/poll'
const catalog = () => {
  const policy = settings.visibilityPolicy ?? { mode: 'blocklist', hiddenLanes: [], visibleIds: [] }
  const rows = [
    { id: 'fixture/model', name: '测试模型', channel: 'anonymous', visibilityLane: 'free', availability: 'available' },
    { id: 'kilo/fixture', name: 'Kilo fixture', channel: 'kilo', visibilityLane: 'kilo', availability: 'available' },
    { id: 'combo:kilo', name: 'Kilo combo', channel: 'combo', visibilityLane: 'combo', availability: 'available' },
    { id: 'account:fixture', name: 'Account fixture', channel: 'lobsterai', visibilityLane: 'account', availability: 'available' },
  ]
  return rows.map(model => {
    const hiddenByUser = settings.hiddenModelIds.includes(model.id)
    const hiddenByGroup = settings.hideFreeModels && (model.visibilityLane === 'free' || model.visibilityLane === 'kilo')
    const hiddenByLane = policy.hiddenLanes.includes(model.visibilityLane)
    const hiddenByAllowlist = policy.mode === 'allowlist' && !policy.visibleIds.includes(model.id)
    return {
      ...model, hiddenByUser, hiddenByGroup, hiddenByLane, hiddenByAllowlist,
      hiddenIds: hiddenByUser ? [model.id] : [],
      visibleIds: policy.mode === 'allowlist' && policy.visibleIds.includes(model.id) ? [model.id] : [],
      routable: !(hiddenByUser || hiddenByGroup || hiddenByLane || hiddenByAllowlist),
    }
  })
}
const summary = () => ({ version: 'test', baseUrl, dataDir: 'isolated', networkMode: 'fixture', automaticRefresh: false,
  catalogSyncedAt: 0, settings: { ...settings }, channels: { state: 'ready' }, eacAuth: { local: false },
  catalog: catalog() })
const errors = []
try {
  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/api/management/**', async route => {
    const request = route.request(), endpoint = new URL(request.url()).pathname.replace('/api/management', '')
    requestLang = request.headers()['x-ofm-lang']
    const body = request.postDataJSON()
    const answer = (value, status = 200) => route.fulfill({ status, json: value })
    if (endpoint === '/session') { loggedIn = body.key === key || body.bootstrapToken === 'test'; return answer(loggedIn ? { ok: true } : { error: '登录令牌无效' }, loggedIn ? 200 : 401) }
    if (!loggedIn) return answer({ error: '管理会话已失效，请重新登录' }, 401)
    if (endpoint === '/summary') { summaryReads++; return answer(summary()) }
    if (endpoint === '/stats') return answer(buildStats({}, []))
    if (endpoint === '/workbench') return answer({ clients: [{
      id: 'fixture-client', name: '测试客户端', kind: 'cli', installed: true, executable: 'fixture-client',
      cwd: '', model: 'fixture/model', mode: 'gateway',
    }], accounts: [] })
    if (endpoint === '/subscriptions') return answer({ accounts: [] })
    if (endpoint === '/subscriptions/discover') return answer({ candidates: [] })
    if (endpoint === '/library') return answer({
      resources: [{ id: 'fixture-skill', kind: 'skill', name: '测试资源', enabled: true, content: '# 测试' }], profiles: [],
    })
    if (endpoint === '/disclaimer') return answer({ acknowledged: disclaimerAcknowledged })
    if (endpoint === '/disclaimer/ack') { disclaimerAcknowledged = true; return answer({ ok: true }) }
    if (endpoint === '/settings') {
      if (rejectSettings) return answer({ ok: false, error: { code: 'SETTINGS_FIXTURE_REJECTED', message: 'Unfiltered fixture error' } })
      Object.assign(settings, body)
      return answer({ settings })
    }
    if (endpoint === '/models/test') return new Promise(resolve => {
      modelTestStarted(async () => { await answer({ ok: true, text: 'late synthetic result', latencyMs: 1 }).catch(() => {}); resolve() })
    })
    if (endpoint === '/routing') return answer(routing)
    if (endpoint === '/routing/save') {
      const row = routing.combos.find(combo => combo.id === body.combo.id)
      assert.ok(row)
      Object.assign(row, body.combo)
      return answer({ ok: true })
    }
    if (endpoint === '/key') return answer({ key })
    if (endpoint === '/key/rotate') { key = 'ofm-ui-rotated-key'; return answer({ key }) }
    if (endpoint === '/logout') { loggedIn = false; return answer({ ok: true }) }
    if (endpoint === '/eac/status') return answer({ available: true, mode: 'worker', authorized: false, local: false, login: '' })
    if (endpoint === '/eac/pool') return answer({ ok: true, inflight: 0, pool: 100, active24h: 0 })
    if (endpoint === '/eac/login/start') return answer({ link: eacLink, url: eacAuthUrl, opened: true })
    if (endpoint === '/eac/login/poll') {
      assert.equal(new URL(request.url()).searchParams.get('link'), eacLink)
      return answer({ error: eacPollFailure.error }, eacPollFailure.status)
    }
    if (endpoint === '/native/rpc' && body.method === 'channels.list') return answer({ channels: [] })
    if (endpoint === '/native/status') return answer({ packages: [] })
    if (endpoint === '/channels/rpc') {
      const value = body.method === 'provider.status' ? { statuses: Object.fromEntries(body.payload.providers.map(id => [id, { accounts: { total: 0, enabled: 0 } }])) }
        : body.method === 'usage.autoCheckin' ? { autoCheckin: { enabled: false } }
          : body.method === 'usage.tokenLedger' ? { entries: [] } : {}
      return answer({ ok: true, value })
    }
    return answer({ ok: true })
  })
  const nav = async (name, space) => {
    const link = page.locator('.atlas-context').getByRole('link', { name, exact: true })
    if (!(await link.count())) await page.locator('.atlas-rail').getByRole('button', { name: space, exact: true }).click()
    await link.click()
  }
  const verifyModelCancel = async (pageName, testLabel, cancelLabel, cancelledLabel) => {
    await nav(pageName, pageName === 'Models' ? 'Catalog' : '目录'); await page.getByTestId('models-ready').waitFor()
    const started = new Promise(resolve => { modelTestStarted = resolve })
    await page.getByRole('button', { name: testLabel, exact: true }).click()
    const release = await started
    try {
      const result = page.locator('.model-test-result')
      const cancel = result.getByRole('button', { name: cancelLabel, exact: true })
      await cancel.waitFor()
      assert.equal(await cancel.innerText(), cancelLabel, 'pending model test must render the translated cancel label')
      const aborted = page.waitForEvent('requestfailed', request => new URL(request.url()).pathname === '/api/management/models/test')
      await cancel.click(); await aborted
      await result.getByText(cancelledLabel, { exact: true }).waitFor()
    } finally { await release() }
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal(await page.locator('.model-test-result').getAttribute('class'), 'model-test-result model-test-cancelled', 'late model results must not replace cancellation')
  }
  await page.goto(baseUrl)
  await page.locator('#login-key').fill('bad-key')
  await page.getByRole('button', { name: '进入控制台' }).click()
  await page.locator('#login-error').waitFor()
  assert.equal(await page.locator('#login-error').innerText(), '登录令牌无效')
  await page.locator('#login-key').fill(key)
  await page.getByRole('button', { name: '进入控制台' }).click()
  await page.getByTestId('overview-ready').waitFor()
  await page.locator('.ofm-disclaimer-dialog').waitFor()
  await page.locator('.ofm-disclaimer-dialog button.primary').click()
  await page.locator('.ofm-disclaimer-dialog').waitFor({ state: 'hidden' })
  await page.locator('.ofm-sponsor-dialog').waitFor()
  await page.locator('.ofm-sponsor-close').click()
  await page.locator('.ofm-sponsor-dialog').waitFor({ state: 'hidden' })
  await verifyModelCancel('模型清单', '测试模型：fixture/model', '取消测试', '测试已取消')
  await page.getByTestId('visibility-policy').locator('summary').click()
  page.once('dialog', dialog => dialog.accept())
  await page.locator('.visibility-lane').filter({ hasText: '组合链' }).getByRole('button', { name: '只显示组合链', exact: true }).click()
  await page.locator('[data-model-id="combo:kilo"] .model-entry').press('Enter')
  await page.getByRole('button', { name: '隐藏模型：combo:kilo', exact: true }).waitFor()
  assert.deepEqual(settings.visibilityPolicy, { mode: 'allowlist', hiddenLanes: [], visibleIds: ['combo:kilo'] })
  await page.locator('[data-model-id="fixture/model"] .model-entry').press('Enter')
  await page.getByRole('button', { name: '显示模型：fixture/model', exact: true }).waitFor()
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 740 }]) {
    await page.setViewportSize(viewport)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `模型策略在 ${viewport.width}px 不应溢出视口`)
  }
  await page.setViewportSize({ width: 1280, height: 900 })
  const policy = page.getByTestId('visibility-policy')
  if (!(await policy.evaluate(node => node.open))) await policy.locator('summary').click()
  await page.getByRole('button', { name: '重置批量规则', exact: true }).click()
  await page.locator('[data-model-id="fixture/model"] .model-entry').press('Enter')
  const restoredModel = page.locator('.model-detail-actions')
  await restoredModel.getByRole('button', { name: '隐藏模型：fixture/model', exact: true }).waitFor()
  assert.equal(await restoredModel.getByRole('button', { name: '显示模型：fixture/model', exact: true }).count(), 0)
  assert.deepEqual(settings.visibilityPolicy, { mode: 'blocklist', hiddenLanes: [], visibleIds: [] })
  const compactViewport = { width: 390, height: 844 }
  const desktopViewport = { width: 1280, height: 900 }
  async function compactTarget(locator) {
    await locator.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const hit = await locator.evaluate(node => {
      const { x, y, width, height } = node.getBoundingClientRect()
      const probe = [0.2, 0.5, 0.8]
      return { width, height, hits: probe.flatMap(dx => probe.map(dy =>
        node.contains(document.elementFromPoint(x + width * dx, y + height * dy)),
      )).filter(Boolean).length }
    })
    assert.ok(hit.width >= 40 && hit.height >= 40, 'compact control must preserve a 40px hit target')
    assert.equal(hit.hits, 9, 'all nine visible hit points must reach this control')
  }
  await nav('用量统计', '观察'); await page.getByTestId('usage-ready').waitFor()
  assert.equal(await page.locator('.usage-metrics [data-metric]').count(), 6)
  const usageTrend = page.locator('.usage-trend-scroll')
  await page.getByRole('button', { name: '14 天', exact: true, pressed: true }).waitFor()
  assert.equal(await usageTrend.locator('time').count(), 14)
  for (const viewport of [compactViewport, { width: 320, height: 740 }]) {
    await page.setViewportSize(viewport)
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
    const completeDays = await usageTrend.evaluate(scroller => {
      const clip = scroller.getBoundingClientRect()
      const visible = node => {
        const box = node.getBoundingClientRect()
        return box.left >= clip.left - 0.5 && box.right <= clip.right + 0.5
          && box.top >= 0 && box.bottom <= innerHeight && box.width > 0 && box.height > 0
      }
      return Array.from(scroller.querySelectorAll('.usage-day')).filter(day => {
        const date = day.querySelector('time')
        return date.dateTime && visible(date) && visible(day.querySelector('.usage-day-track'))
      }).length
    })
    assert.equal(completeDays, 7, `用量趋势在 ${viewport.width}px 应显示七根完整的柱及对应日期`)
  }
  await page.setViewportSize(desktopViewport)
  await nav('客户端与订阅', '观察')
  const clientRow = page.locator('.wb-client-row').first()
  const modelSelect = clientRow.getByRole('combobox')
  await modelSelect.waitFor()
  for (const viewport of [compactViewport, { width: 320, height: 740 }]) {
    await page.setViewportSize(viewport)
    await compactTarget(modelSelect)
    await compactTarget(clientRow.getByRole('button', { name: '启动', exact: true }))
  }
  await page.setViewportSize(desktopViewport)
  await nav('资源库', '目录')
  const resource = page.locator('.lib-resource-row').first()
  await resource.waitFor()
  await page.setViewportSize(compactViewport)
  await compactTarget(page.locator('.lib-toolbar').getByRole('combobox'))
  await compactTarget(resource.locator('.ui-switch'))
  await compactTarget(resource.getByRole('button', { name: /编辑资源/ }))
  await page.setViewportSize(desktopViewport)
  await nav('服务设置', '系统'); await page.getByTestId('settings-ready').waitFor()
  assert.ok(await page.locator('.settings-timing').count() >= 4, '设置页必须标注真实生效时机')
  await page.locator('#setting-defaultMaxTokens').fill('8192')
  await page.getByRole('button', { name: '保存设置', exact: true }).click()
  await page.getByText('设置已保存并生效', { exact: true }).waitFor()
  assert.equal(settings.defaultMaxTokens, 8192)
  await nav('概览', '观察'); await nav('服务设置', '系统')
  assert.equal(await page.locator('#setting-defaultMaxTokens').inputValue(), '8192', '保存后的设置应在切页后保持')
  rejectSettings = true
  await page.locator('#setting-defaultMaxTokens').fill('4096')
  await page.getByRole('button', { name: '保存设置', exact: true }).click()
  const saveFailure = page.locator('.settings-save-error')
  await saveFailure.waitFor()
  assert.match(await saveFailure.innerText(), /操作失败.*SETTINGS_FIXTURE_REJECTED/)
  assert.doesNotMatch(await saveFailure.innerText(), /Unfiltered fixture error/)
  assert.equal(await page.locator('#setting-defaultMaxTokens').inputValue(), '4096', '业务拒绝仍需保留设置草稿')
  assert.equal(settings.defaultMaxTokens, 8192)
  rejectSettings = false
  await page.locator('#setting-defaultMaxTokens').fill('8192')
  await nav('API 接入', '连接'); await page.getByTestId('connection-ready').waitFor()
  const focused = async locator => {
    await locator.evaluate(node => {
      if (node !== document.activeElement) throw new Error('意外焦点：' + document.activeElement?.outerHTML.slice(0, 240))
    })
  }
  const settled = locator => locator.evaluate(node =>
    Promise.allSettled(node.getAnimations().map(animation => animation.finished)))
  const onlyModal = async id => {
    assert.deepEqual(await page.locator('dialog[open]').evaluateAll(nodes => nodes.map(node => node.id || node.className)), [id])
    assert.equal(await page.locator('html').evaluate(node => node.classList.contains('atlas-scroll-locked')), true)
  }
  const unlocked = () => page.waitForFunction(() =>
    !document.querySelector('dialog[open]') && !document.documentElement.classList.contains('atlas-scroll-locked'))
  const viewport = (width, height) => page.setViewportSize({ width, height })
  await viewport(1440, 900)
  assert.deepEqual(await page.evaluate(() => ['.atlas-rail', '.atlas-context', '.atlas-topbar'].map(selector => {
    const { width, height } = document.querySelector(selector).getBoundingClientRect()
    return selector === '.atlas-topbar' ? height : width
  })), [72, 248, 56])
  const contextToggle = page.locator('#atlas-context-trigger')
  await contextToggle.press('Enter')
  assert.equal(await contextToggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await page.locator('.atlas-context').isVisible(), false)
  await focused(contextToggle)
  await contextToggle.press('Enter')
  assert.equal(await page.locator('.atlas-context [data-page="connection"]').getAttribute('aria-current'), 'page')

  await viewport(1024, 768)
  const menu = page.locator('#atlas-navigation-trigger')
  const drawer = page.locator('#atlas-navigation-dialog')
  await menu.press('Enter')
  await onlyModal('atlas-navigation-dialog')
  await drawer.locator('.atlas-drawer-tablet [data-page="connection"]').focus()
  await viewport(390, 520)
  const mobileConnection = drawer.locator('.atlas-drawer-compact [data-page="connection"]')
  await mobileConnection.waitFor()
  await page.waitForFunction(node => node === document.activeElement, await mobileConnection.elementHandle())
  await viewport(1024, 768)
  const tabletConnection = drawer.locator('.atlas-drawer-tablet [data-page="connection"]')
  await tabletConnection.waitFor()
  await page.waitForFunction(node => node === document.activeElement, await tabletConnection.elementHandle())

  await viewport(390, 520)
  await settled(drawer)
  await page.mouse.move(155, 250)
  await page.mouse.wheel(0, 320)
  await page.waitForFunction(() => document.querySelector('.atlas-drawer-scroll').scrollTop > 0)
  const closeDrawer = drawer.getByRole('button', { name: '关闭', exact: true })
  await closeDrawer.focus()
  await page.keyboard.press('Shift+Tab')
  await focused(drawer.locator('.atlas-drawer-compact [data-space="system"]'))
  await page.keyboard.press('Tab')
  await focused(closeDrawer)
  for (const delay of [80, 120, 180]) {
    await page.keyboard.press('Escape')
    await unlocked()
    await focused(menu)
    assert.equal(await drawer.getAttribute('inert'), '')
    await page.waitForTimeout(delay)
    await page.keyboard.press('Enter')
    await onlyModal('atlas-navigation-dialog')
    assert.equal(await drawer.getAttribute('data-focus-source'), 'atlas-navigation-trigger')
    await focused(drawer.getByRole('heading'))
    await settled(drawer)
  }
  const maskX = await drawer.evaluate(node =>
    (node.getBoundingClientRect().right + document.documentElement.clientWidth) / 2)
  await page.mouse.click(maskX, 220)
  await unlocked()
  await focused(menu)

  await viewport(390, 436)
  const copyAddress = page.getByRole('button', { name: '复制地址', exact: true })
  await copyAddress.focus()
  await page.keyboard.press('Control+k')
  const command = page.locator('#atlas-command-dialog')
  const input = command.getByRole('combobox')
  await focused(input)
  await settled(command)
  const inputBefore = await input.boundingBox()
  const closeBefore = await command.getByRole('button', { name: '关闭', exact: true }).boundingBox()
  await input.fill('没有匹配的测试搜索词')
  assert.deepEqual(await input.boundingBox(), inputBefore)
  assert.deepEqual(await command.getByRole('button', { name: '关闭', exact: true }).boundingBox(), closeBefore)
  await page.keyboard.press('Enter')
  await onlyModal('atlas-command-dialog')
  const clear = command.getByRole('button', { name: '清除搜索' })
  await page.keyboard.press('Tab')
  await focused(clear)
  await page.keyboard.press('Enter')
  await focused(input)
  assert.equal(await input.inputValue(), '')
  for (const delay of [80, 120]) {
    await page.keyboard.press('Escape')
    await unlocked()
    await focused(copyAddress)
    await page.waitForTimeout(delay)
    await page.keyboard.press('Control+k')
    await onlyModal('atlas-command-dialog')
    await focused(input)
    await settled(command)
  }
  await input.fill('模型清单')
  await input.press('Enter')
  await page.getByTestId('models-ready').waitFor()
  assert.match(page.url(), /#\/models$/)
  await page.waitForFunction(() => document.activeElement?.matches('#main-content [data-testid="models-ready"] h1, #main-content h1') &&
    document.activeElement.textContent.includes('模型清单'))
  await page.goBack()
  await page.getByTestId('connection-ready').waitFor()
  await page.goForward()
  await page.getByTestId('models-ready').waitFor()

  await viewport(1440, 900)
  await nav('路由组', '连接')
  const routeRows = page.locator('.rt-group-row')
  const detail = page.locator('.wb-dialog.atlas-detail-sheet')
  const detailReady = () => detail.locator('[data-initial-focus]').waitFor()
  for (const [from, to] of [[1024, 390], [390, 1024]]) {
    for (const index of [0, 5, 11]) {
      await viewport(from, 768)
      const edit = routeRows.nth(index).getByRole('button', { name: /^编辑路由组/ })
      await edit.scrollIntoViewIfNeeded()
      await edit.press('Enter')
      await detailReady()
      const originId = await edit.getAttribute('data-atlas-focus-source')
      assert.ok(originId && await detail.getAttribute('data-focus-source') === originId)
      await viewport(to, 768)
      if (index === 5) {
        await detail.getByRole('textbox').first().fill('已保存验收路由')
        await detail.getByRole('button', { name: '保存路由组', exact: true }).click()
      } else {
        await detail.getByRole('button', { name: '返回列表', exact: true }).click()
      }
      await unlocked()
      await focused(edit)
      assert.ok(await edit.evaluate(node => {
        const rect = node.getBoundingClientRect()
        const top = document.querySelector('.atlas-topbar').getBoundingClientRect().bottom
        return rect.top - 4 >= top && rect.bottom + 4 <= innerHeight
      }), '切换宽度后同一行焦点环应完整可见')
    }
  }
  await viewport(1024, 768)
  const lastEdit = routeRows.last().getByRole('button', { name: /^编辑路由组/ })
  await lastEdit.scrollIntoViewIfNeeded()
  const scrollPosition = () => page.evaluate(() => window.scrollY)
  const beforeLock = await scrollPosition()
  assert.ok(beforeLock > 0)
  await lastEdit.press('Enter')
  await detailReady()
  await onlyModal(await detail.getAttribute('class'))
  await page.mouse.move(50, 400)
  await page.mouse.wheel(0, -350)
  await settled(detail)
  assert.equal(await scrollPosition(), beforeLock)
  for (const delay of [80, 120, 180]) {
    await page.keyboard.press('Escape')
    await unlocked()
    await focused(lastEdit)
    assert.equal(await scrollPosition(), beforeLock)
    await page.waitForTimeout(delay)
    await page.keyboard.press('Enter')
    await detailReady()
    await onlyModal(await detail.getAttribute('class'))
    await settled(detail)
  }
  await page.keyboard.press('Escape')
  await unlocked()
  await focused(lastEdit)
  assert.equal(await scrollPosition(), beforeLock)
  const titlebarCss = fs.readFileSync(new URL('../packages/desktop/ui/titlebar.css', import.meta.url), 'utf8')
  const hostStyle = await page.addStyleTag({ content: titlebarCss })
  const hostTitlebar = await page.evaluateHandle(() => {
    const titlebar = document.createElement('div')
    titlebar.id = 'ofm-titlebar'
    document.body.prepend(titlebar)
    window.scrollTo(0, 0)
    return titlebar
  })
  assert.equal((await page.locator('.atlas-topbar').boundingBox()).y, 40)
  await menu.press('Enter')
  await settled(drawer)
  assert.equal((await drawer.boundingBox()).y, 40)
  await page.keyboard.press('Escape')
  await unlocked()
  await hostTitlebar.evaluate(node => node.remove())
  await hostStyle.evaluate(node => node.remove())
  console.log('B 浮层：8 次快速重开，抽屉双向断点与短屏键序，路由首中末跨宽保存/返回，锁定及解锁 scrollY=' + beforeLock)
  await viewport(1280, 900)
  await nav('API 接入', '连接')
  await page.getByRole('button', { name: '查看密钥', exact: true }).click()
  await page.waitForFunction(() => document.getElementById('connection-key').value.length > 0)
  assert.equal(await page.locator('#connection-key').inputValue(), key)
  await page.getByRole('button', { name: '隐藏密钥', exact: true }).click()
  assert.equal(await page.locator('#connection-key').inputValue(), '')
  await page.getByRole('button', { name: '复制地址', exact: true }).click()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${baseUrl}/v1`)
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: '轮换密钥', exact: true }).click()
  await page.waitForFunction(() => document.getElementById('connection-key').value === 'ofm-ui-rotated-key')
  await nav('账号渠道', '连接'); await page.getByLabel('搜索渠道').waitFor()
  await page.getByRole('tab', { name: '请求日志', exact: true }).click()
  // 等待轮询真实执行；刷新不应重置渠道子页。
  const previousReads = summaryReads
  await page.waitForFunction(() => true)
  const deadline = Date.now() + 20000
  while (summaryReads === previousReads && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 250))
  assert.ok(summaryReads > previousReads, '15 秒自动轮询应执行')
  assert.equal(await page.getByRole('tab', { name: '请求日志', exact: true }).getAttribute('aria-selected'), 'true', '刷新不得重置渠道子页')
  await nav('EAC 协付渠道', '连接'); await page.getByRole('heading', { name: 'EAC 协付渠道', exact: true }).waitFor()
  let releaseNative
  const nativeAsset = new Promise(resolve => { releaseNative = resolve })
  await page.route('**/assets/native-*.js', async route => {
    await nativeAsset
    await route.continue()
  })
  try {
    await nav('原生账户', '连接')
    await page.locator('.ui-state-slot[data-state="loading"]').getByRole('heading', { name: '正在加载页面…' }).waitFor()
  } finally { releaseNative() }
  await page.getByTestId('native-accounts').getByRole('heading', { name: '原生账户与模型' }).waitFor()
  assert.match(page.url(), /#\/native$/)
  await nav('API 接入', '连接')
  const imageDir = process.env.OFM_UI_SCREENSHOT_DIR
  if (imageDir) fs.mkdirSync(imageDir, { recursive: true })
  for (const [name, viewport] of [['desktop', { width: 1280, height: 900 }], ['mobile', { width: 390, height: 844 }], ['narrow', { width: 320, height: 740 }]]) {
    await page.setViewportSize(viewport)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} 不应溢出视口`)
    if (imageDir) await page.screenshot({ path: path.join(imageDir, `react-connection-${name}.png`), fullPage: true })
  }
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.locator('.lang-toggle').click()
  await page.getByTestId('connection-ready').waitFor()
  assert.match(page.url(), /#\/connection$/)
  await nav('Overview', 'Observation')
  await page.getByTestId('overview-ready').waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('ofm-lang')), 'en')
  assert.equal(requestLang, 'en')
  await page.getByRole('heading', { name: 'Workspace overview', exact: true }).waitFor()
  await verifyModelCancel('Models', 'Test model: fixture/model', 'Cancel test', 'Test cancelled')
  await nav('Service settings', 'System'); await page.getByTestId('settings-ready').waitFor()
  await page.getByRole('heading', { name: 'Service settings', exact: true }).waitFor()
  await page.locator('.lang-toggle').click()
  await page.getByTestId('settings-ready').waitFor()
  assert.match(page.url(), /#\/settings$/)
  await nav('概览', '观察')
  await page.getByTestId('overview-ready').waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('ofm-lang')), 'zh')
  assert.equal(requestLang, 'zh')
  await page.getByRole('heading', { name: '工作空间概览', exact: true }).waitFor()

  await nav('EAC 协付渠道', '连接')
  const authorization = page.getByRole('region', { name: '渠道授权' })
  const eacSignIn = authorization.getByRole('button', { name: '使用 GitHub 登录', exact: true })
  const pendingLink = authorization.getByRole('link', { name: eacAuthUrl, exact: true })
  const storedPending = () => page.evaluate(key => sessionStorage.getItem(key), eacPendingKey)
  await eacSignIn.click()
  await authorization.locator('[data-state="permission"][data-status="403"]').waitFor()
  assert.equal(await storedPending(), null, 'a forbidden retrieval must retire its pending link')
  assert.equal(await pendingLink.count(), 0)
  await assert.rejects(page.waitForRequest(isEacPoll, { timeout: 3000 }), { name: 'TimeoutError' },
    'a forbidden retrieval must stop polling while the status endpoint still returns 200')

  await authorization.getByRole('button', { name: '重新检查', exact: true }).click()
  eacPollFailure = { status: 502, error: 'not-writable' }
  await eacSignIn.click()
  await authorization.getByText(/^授权已完成，但本机无法保存登录记录。/).waitFor()
  eacPollFailure = { status: 502, error: 'unreachable' }
  await authorization.getByText('暂时无法领取授权，正在自动重试。', { exact: true }).waitFor()
  eacPollFailure = { status: 410, error: 'cancelled' }
  await pendingLink.waitFor({ state: 'hidden' })
  assert.equal(await storedPending(), null, 'a cancelled retrieval must retire its pending link')

  eacPollFailure = { status: 401, error: 'fixture session expired' }
  await eacSignIn.click()
  await page.getByTestId('login-screen').waitFor()
  await page.getByTestId('login-screen').getByRole('alert').filter({ hasText: '管理会话已失效，请重新登录' }).waitFor()
  assert.equal(await storedPending(), null, 'an expired management session must clear the pending EAC link')
  await page.locator('#login-key').fill(key)
  await page.getByRole('button', { name: '进入控制台' }).click()
  await eacSignIn.waitFor()
  assert.equal(await pendingLink.count(), 0, 'signing in again must not restore the expired attempt')

  await page.getByRole('button', { name: '退出管理', exact: true }).click()
  await page.getByTestId('login-screen').waitFor()
  assert.deepEqual(errors, [])
  console.log('react UI: 登录、导航、可见性白名单/车道批量、三种视口、设置生效时机、密钥、EAC 轮询、双语与退出通过')
} finally {
  await browser.close(); management.dispose(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve))
}
