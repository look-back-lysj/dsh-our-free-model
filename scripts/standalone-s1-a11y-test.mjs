import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { createManagement } from '../packages/standalone/management.mjs'
import { DICT, getLocale, t } from '../packages/standalone/frontend/i18n.mjs'
import { SPONSOR_DAY_KEY, sponsorLocalDay } from '../src/sponsor.js'
import { buildStats } from '../src/core/stats.js'

assert.equal(getLocale(), 'zh')
assert.deepEqual(Object.keys(DICT.zh).sort(), Object.keys(DICT.en).sort())
for (const [key, value] of Object.entries(DICT.zh)) {
  assert.ok(value.trim(), `中文词条缺失：${key}`)
  const slots = text => [...new Set(text.match(/\{\w+\}/g))].sort()
  if (/^(atlas\.(?:reconnect|connectionTimeout|statsRetrying|pluginReady)|upd\.)/.test(key)) {
    assert.deepEqual(slots(value), slots(DICT.en[key]), key)
  }
}
const files = ['app.tsx', 'navigation.ts', 'components/access.tsx', 'components/command-palette.tsx',
  'components/dialog.tsx', 'components/disclaimer-dialog.tsx', 'components/shell.tsx', 'components/ui.tsx', 'components/overview.tsx', 'components/workbench-dialog.tsx', 'plugin-page.tsx', 'desktop-update.tsx', 'plugins.tsx']
for (const file of files) {
  const source = fs.readFileSync(new URL(`../packages/standalone/frontend/${file}`, import.meta.url), 'utf8')
  for (const [, key] of source.matchAll(/\b(?:t(?:\.format)?\(|key: )'([\w.]+)'(?!\s*\+)/g)) {
    assert.ok(Object.hasOwn(DICT.zh, key), `${file} 使用未翻译的键 ${key}`)
  }
}
DICT.en['test.englishOnly'] = 'English only'
assert.equal(t('test.englishOnly'), '文案暂不可用')
assert.equal(t.format('test.englishOnly'), '文案暂不可用')
assert.equal(t.format('atlas.commandHint', { shortcut: 'Ctrl + K' }), '用 Ctrl + K 打开命令面板')
delete DICT.en['test.englishOnly']
console.log(`ok  中文默认、${Object.keys(DICT.zh).length} 对词条、插值和缺键回退`)

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.OFM_PLAYWRIGHT_MODULE ?? 'playwright')
let origin
const management = createManagement({ stores: { settings: { get: () => ({ forwardKey: 'isolated' }) } }, info: () => ({ baseUrl: origin }) })
const server = http.createServer((req, res) => { void management.handleRequest(req, res) })
server.listen(0, '127.0.0.1')
await once(server, 'listening')
origin = `http://127.0.0.1:${server.address().port}`
management.setPort(server.address().port)
let browser

const plugin = { id: 'plugin:atlas-test:report', pluginId: 'atlas-test', pageId: 'report',
  title: '测试插件报告', icon: 'chart', url: '/api/management/plugins/assets/atlas-test/report.html', version: '1', builtin: false }
const settings = { enabled: true, exposeRegionModels: true, streamRecovery: true, standaloneProbe: false,
  defaultMaxTokens: 32768, probeIntervalMinutes: 15, hiddenModelIds: [], hideFreeModels: false, hideEacModels: false }

async function scenario(options, run) {
  const { viewport = { width: 1440, height: 900 }, reducedMotion = 'no-preference', ...initial } = options
  const state = { authenticated: true, plugins: [plugin], denied: false, fault: '', paused: false, ...initial }
  const context = await browser.newContext({ viewport, locale: 'en-US', colorScheme: 'dark', reducedMotion,
    permissions: ['clipboard-read', 'clipboard-write'] })
  await context.addInitScript(({ sponsorKey, day }) => {
    if (window.top === window) { localStorage.setItem('ofm-lang', 'invalid'); localStorage.setItem(sponsorKey, day) }
  }, { sponsorKey: SPONSOR_DAY_KEY, day: sponsorLocalDay() })
  if (state.desktopUpdate) await context.addInitScript(() => {
    window.__TAURI__ = { core: { invoke: async () => { throw new Error('Synthetic install failure') } } }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/api/management/**', async route => {
    const endpoint = new URL(route.request().url()).pathname.slice('/api/management'.length)
    const reply = (json, status = 200) => route.fulfill({ json, status })
    if (endpoint === '/session') {
      state.authenticated = route.request().postDataJSON().key === 'isolated'
      return state.authenticated ? reply({ ok: true }) : reply({ error: '测试令牌无效' }, 401)
    }
    if (state.fault && (endpoint === '/summary' || endpoint === '/stats')) {
      if (state.fault === 'network') return route.abort('connectionrefused')
      return reply({ error: 'Controlled failure' }, 503)
    }
    if (!state.authenticated) return reply({ error: '请先登录' }, 401)
    switch (endpoint) {
      case '/summary': return reply({ version: 'test', baseUrl: origin, networkMode: 'fixture',
        catalog: [], dataDir: 'isolated', settings: { ...settings, enabled: !state.paused },
        channels: { state: 'ready' }, plugins: { pages: state.plugins } })
      case '/stats': return reply(buildStats({}, []))
      case '/desktop-update': return reply(state.desktopUpdate)
      case '/desktop-update/download':
        state.downloads = (state.downloads ?? 0) + 1
        Object.assign(state.desktopUpdate, { phase: 'downloading', received: 0, total: 0, error: '' })
        return reply(state.desktopUpdate)
      case '/disclaimer': return reply({ acknowledged: true })
      case '/logout': state.authenticated = false; return reply({ ok: true })
      case '/plugins': return state.denied ? reply({ error: 'Forbidden' }, 403)
        : reply({ installed: [], registry: { plugins: [] }, audit: [], pages: state.plugins, settings: {}, updates: [] })
      default: return reply({ ok: true })
    }
  })
  try { await run(page, context, state); assert.deepEqual(errors, []) }
  finally { await context.close() }
}

const overview = page => page.getByTestId('overview-ready')
const command = page => page.getByRole('dialog', { name: '命令面板' })
async function runCommand(page, name) {
  await page.keyboard.press('Control+k')
  const input = command(page).getByRole('combobox')
  await input.fill(name)
  await input.press('Enter')
  await command(page).waitFor({ state: 'hidden' })
}
async function focusIs(page, locator) {
  assert.equal(await locator.evaluate(node => node === document.activeElement), true)
}
async function assertLayout(page, container) {
  // 页面进入只有位移，等合成过渡结束后读取实际点击盒，避免浮点坐标误差。
  await container.evaluate(node => Promise.allSettled((node.closest('.page-stage')?.getAnimations() ?? []).map(animation => animation.finished)))
  const widths = await page.evaluate(() => ({
    outer: [document.documentElement.scrollWidth, document.documentElement.clientWidth],
    main: [document.querySelector('main').scrollWidth, document.querySelector('main').clientWidth],
  }))
  for (const [width, client] of Object.values(widths)) assert.ok(width <= client, JSON.stringify(widths))
  const boxes = await container.locator('button, a[href], [role="option"], input, select, textarea, summary').evaluateAll(nodes =>
    nodes.filter(node => node.getClientRects().length > 0).map(node => ({
      name: node.getAttribute('aria-label') ?? node.textContent.trim(), width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height,
    })))
  assert.ok(boxes.length)
  // DOMRect 的舍入误差远小于布局的最小量化单位（1/64 CSS px）。
  const coordinateEpsilon = 1 / 1024
  assert.deepEqual(boxes.filter(box => box.width + coordinateEpsilon < 40 || box.height + coordinateEpsilon < 40), [])
}

try {
  browser = await chromium.launch({ headless: true })
  console.log(`Chromium ${browser.version()}，Playwright 浏览器断言开始`)
  for (const [width, height] of [[1440, 900], [1024, 768], [390, 844]]) {
    await scenario({ viewport: { width, height } }, async page => {
      await page.goto(origin)
      await overview(page).waitFor()
      assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
      assert.equal(await page.locator('main').count(), 1)
      assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1)
      await page.keyboard.press('Tab')
      const skip = page.getByRole('link', { name: '跳到主要内容' })
      await focusIs(page, skip)
      await page.keyboard.press('Enter')
      await focusIs(page, page.locator('main'))
      assert.equal(await page.locator('.atlas-topbar').getByText('本地服务在线').count(), 1)
      await assertLayout(page, page.locator('.atlas-topbar'))
      await assertLayout(page, overview(page))
      const metrics = await overview(page).locator('.dashboard-metrics > div').evaluateAll(nodes =>
        nodes.map(node => { const { x, y } = node.getBoundingClientRect(); return { x, y } }))
      assert.equal(metrics.length, 4)
      assert.equal(new Set(metrics.map(metric => metric.y)).size, width === 390 ? 2 : 1)
      assert.equal(new Set(metrics.map(metric => metric.x)).size, width === 390 ? 2 : 4)
      const graph = await overview(page).locator('.ov-chart').boundingBox()
      assert.ok(graph && graph.y < height, '主图应在首屏起始')
      if (width === 1440) {
        assert.equal(Math.round((await page.locator('.atlas-rail').boundingBox()).width), 72)
        assert.equal(Math.round((await page.locator('.atlas-context').boundingBox()).width), 248)
        await assertLayout(page, page.locator('.atlas-rail'))
        await assertLayout(page, page.locator('.atlas-context'))
        const motionToggle = page.getByTestId('motion-toggle')
        await motionToggle.evaluate(node => { node.style.height = '39px'; node.style.minHeight = '39px' })
        await assert.rejects(() => assertLayout(page, page.locator('.atlas-topbar')), /39/, '实际不足 40px 的控件必须失败')
        await motionToggle.evaluate(node => { node.style.removeProperty('height'); node.style.removeProperty('min-height') })
      } else {
        assert.equal(await page.locator('.atlas-rail').isVisible(), false)
        const menu = page.getByRole('button', { name: '打开导航' })
        const drawer = page.getByRole('dialog', { name: '控制台导航' })
        await menu.click()
        await focusIs(page, drawer.getByRole('heading'))
        await assertLayout(page, drawer)
        for (const key of ['Shift+Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab']) {
          await page.keyboard.press(key)
          assert.ok(await drawer.evaluate(node => node.contains(document.activeElement)), key)
        }
        await page.keyboard.press('Escape')
        await focusIs(page, menu)
        await page.keyboard.press('Enter')
        await drawer.waitFor()
        const box = await drawer.boundingBox()
        await page.mouse.click(box.x + box.width + 8, Math.round(height / 2))
        await drawer.waitFor({ state: 'hidden' })
        await focusIs(page, menu)
      }
      if (width === 390) {
        const extra = page.getByRole('button', { name: '打开其他工具' })
        await extra.focus()
        await page.keyboard.press('Enter')
        const tools = page.getByRole('dialog', { name: '控制台工具' })
        await tools.waitFor()
        await focusIs(page, tools.getByRole('heading'))
        await assertLayout(page, tools)
        await tools.getByRole('switch', { name: '动效' }).waitFor()
        await tools.getByRole('button', { name: '切换到英文界面' }).waitFor()
        await page.keyboard.press('Escape')
        await focusIs(page, extra)
      }
      const trigger = page.getByRole('button', { name: '打开命令面板' })
      await trigger.focus()
      await page.keyboard.press('Control+k')
      const input = command(page).getByRole('combobox')
      await focusIs(page, input)
      await assertLayout(page, command(page))
      await input.fill('不存在的中文页面')
      await command(page).getByText('没有匹配的页面或操作。请换个关键词。').waitFor()
      await command(page).evaluate(node => Promise.allSettled(node.getAnimations().map(animation => animation.finished)))
      const emptyInput = await input.boundingBox(), emptyPanel = await command(page).boundingBox()
      assert.ok(emptyInput && emptyPanel)
      await command(page).getByRole('button', { name: '清除搜索' }).click()
      assert.equal(await input.inputValue(), '')
      await focusIs(page, input)
      await input.fill('目录')
      await command(page).getByRole('option').first().waitFor()
      const resultInput = await input.boundingBox(), resultPanel = await command(page).boundingBox()
      assert.ok(resultInput && resultPanel)
      if (width === 390) {
        assert.ok(Math.abs(emptyInput.y - resultInput.y) <= 1, `输入框在结果变化时移动 ${emptyInput.y} → ${resultInput.y}`)
        assert.ok(Math.abs(emptyPanel.y - resultPanel.y) <= 1, '命令面板外沿不得随结果数量移动')
      }
      assert.equal(await command(page).locator('.atlas-command-option small').count(), 0, '结果次级行不再重复所属空间')
      let selection = await input.getAttribute('aria-activedescendant')
      await input.press('ArrowDown')
      assert.notEqual(await input.getAttribute('aria-activedescendant'), selection)
      await input.press('ArrowUp')
      assert.equal(await input.getAttribute('aria-activedescendant'), selection)
      await input.dispatchEvent('compositionstart', { data: '模' })
      await input.press('Enter')
      assert.equal(await command(page).isVisible(), true)
      await input.press('Escape')
      assert.equal(await command(page).isVisible(), true)
      await input.dispatchEvent('compositionend', { data: '模型' })
      await input.press('Escape')
      await focusIs(page, trigger)
      await runCommand(page, '复制 API 接入地址')
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${origin}/v1`)
      await page.getByText('已复制到剪贴板', { exact: true }).first().waitFor()
    })
    console.log(`ok  ${width}×${height}，中文、布局、40px、焦点与命令面板`)
  }

  await scenario({}, async (page, context, state) => {
    await page.goto(origin + '/#/models')
    await page.getByTestId('models-ready').waitFor()
    await page.reload()
    await page.getByTestId('models-ready').waitFor()
    await runCommand(page, '用量统计')
    await page.getByTestId('usage-ready').waitFor()
    await page.goBack()
    await page.getByTestId('models-ready').waitFor()
    await page.goForward()
    await page.getByTestId('usage-ready').waitFor()
    await page.evaluate(() => { location.hash = '#/%E0' })
    await overview(page).waitFor()
    assert.ok(page.url().endsWith('#/overview'))
    await runCommand(page, '测试插件报告')
    await page.getByTestId('plugin-page').waitFor()
    assert.equal(await page.locator('iframe').getAttribute('sandbox'), 'allow-scripts')
    state.plugins = []
    await runCommand(page, '刷新控制台数据')
    await page.getByRole('heading', { name: '插件页面已失效' }).waitFor()
    await page.getByRole('button', { name: '返回插件中心' }).click()
    await page.getByTestId('plugins-page').waitFor()
    await page.goBack()
    await page.getByRole('heading', { name: '插件页面已失效' }).waitFor()
    await page.evaluate(() => { location.hash = '#/overview' })
    await overview(page).waitFor()
    await context.setOffline(true)
    await page.locator('.atlas-connection-notice').getByText('设备已离线').waitFor()
    assert.match(await page.locator('.atlas-connection-notice').innerText(), /最后同步于/)
    assert.equal(await overview(page).isVisible(), true)
    assert.equal(await page.getByTestId('service-status').locator('.ui-status-warning').count(), 1)
    const reconnect = page.locator('.atlas-connection-notice').getByRole('button', { name: '重新连接' })
    await reconnect.focus()
    await context.setOffline(false)
    await page.getByTestId('service-status').getByText('本地服务在线').waitFor()
    await page.waitForFunction(() => document.activeElement?.classList.contains('atlas-search-button'))
    state.paused = true
    await runCommand(page, '刷新控制台数据')
    await page.getByTestId('service-status').getByText('推理已暂停').waitFor()
    state.authenticated = false
    await runCommand(page, '刷新控制台数据')
    await page.getByText('管理会话已失效，请重新登录', { exact: true }).first().waitFor()
    assert.equal(await page.getByTestId('overview-ready').count(), 0)
    await focusIs(page, page.locator('#login-key'))
  })
  console.log('ok  深链、刷新、前进后退、插件页撤销、断网保留快照、自动恢复、主动暂停与 401')

  await scenario({ denied: true }, async page => {
    await page.goto(origin + '/#/plugins')
    const title = page.getByRole('heading', { name: '需要所有者权限' })
    await title.waitFor()
    await focusIs(page, title)
    assert.equal(await page.getByTestId('login-screen').count(), 0)
    await page.getByRole('button', { name: '返回概览' }).click()
    await overview(page).waitFor()
    await runCommand(page, '插件中心')
    await title.waitFor()
    await page.getByRole('button', { name: '切换登录' }).click()
    await page.getByTestId('login-screen').waitFor()
  })
  await scenario({ fault: 'network', reducedMotion: 'reduce', viewport: { width: 390, height: 844 } }, async (page, _context, state) => {
    await page.goto(origin)
    await page.getByRole('heading', { name: '本地服务未响应' }).waitFor()
    await page.locator('[data-state="local"] .ui-state-icon svg.lucide-server-off').waitFor()
    assert.equal(await page.getByTestId('login-screen').count(), 0)
    state.fault = ''
    await page.getByRole('button', { name: '重新连接' }).click()
    await overview(page).waitFor()
    await page.getByRole('button', { name: '打开导航' }).click()
    assert.deepEqual(await page.locator('.atlas-drawer').evaluate(node => [
      getComputedStyle(node).transitionDuration, getComputedStyle(node).transform, node.getAnimations().length,
    ]), ['0s', 'none', 0])
    await page.keyboard.press('Escape')
    await focusIs(page, page.getByRole('button', { name: '打开导航' }))
  })
  await scenario({ viewport: { width: 1024, height: 768 } }, async page => {
    await page.goto(origin)
    await overview(page).waitFor()
    await page.getByTestId('motion-toggle').click()
    assert.equal(await page.locator('html').getAttribute('data-motion'), 'off')
    await page.getByRole('button', { name: '打开导航' }).click()
    assert.equal(await page.locator('.atlas-drawer').evaluate(node => node.getAnimations().length), 0)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Meta+k')
    await command(page).getByRole('combobox').waitFor()
  })
  await scenario({ authenticated: false, viewport: { width: 390, height: 844 } }, async page => {
    await page.goto(origin)
    const login = page.getByTestId('login-screen')
    await login.waitFor()
    await assertLayout(page, login)
    const submit = login.getByRole('button', { name: '进入控制台' })
    await page.locator('#login-key').fill('')
    await submit.click()
    await login.getByText('请输入登录令牌。', { exact: true }).first().waitFor()
    await page.locator('#login-key').fill('bad')
    await submit.click()
    await page.locator('#login-error').waitFor()
    assert.equal(await page.locator('#login-key').getAttribute('aria-describedby'), 'login-error')
    assert.equal(await page.locator('#login-key').getAttribute('aria-invalid'), 'true')
    await focusIs(page, page.locator('#login-key'))
    assert.equal(await page.locator('#login-error').innerText(), '登录令牌无效')
    assert.equal(await page.locator('#login-key').inputValue(), '')
  })
  console.log('ok  中文 403、切换登录、冷启动网络故障恢复、系统减少动效和字段说明')
  await scenario({ viewport: { width: 390, height: 436 }, desktopUpdate: {
    currentVersion: '2.9.1', supported: true, phase: 'idle', available: true, checkedAt: 1,
    latest: { version: '2.9.2', size: 4 * 1024 * 1024 }, received: 0, total: 0, error: '',
  } }, async (page, _context, state) => {
    await page.goto(origin + '/#/updates')
    const update = page.getByTestId('desktop-update-ready')
    const download = update.getByRole('button', { name: /^下载更新/ })
    const region = update.getByRole('status')
    const progress = update.getByRole('progressbar', { name: '更新下载进度' })
    await download.waitFor()
    await assertLayout(page, update)
    await download.focus()
    const idleBox = await download.boundingBox()
    await download.press('Enter')
    await progress.waitFor()
    await focusIs(page, download)
    await download.press('Enter')
    assert.equal(state.downloads, 1)
    assert.equal((await download.boundingBox()).width, idleBox.width)
    assert.equal(await progress.getAttribute('value'), null)
    assert.equal(await region.count(), 1)
    assert.match(await region.innerText(), /正在确认安装包大小/)
    Object.assign(state.desktopUpdate, { received: 1048576, total: 4194304 })
    await page.waitForFunction(() => document.querySelector('progress')?.getAttribute('value') === '25')
    assert.match(await region.innerText(), /20%/)
    assert.match(await update.locator('.ui-progress').innerText(), /25% · 1 MB \/ 4 MB/)
    Object.assign(state.desktopUpdate, { phase: 'error', error: 'raw internal detail', errorCode: 'UPDATE_TIMEOUT' })
    await update.getByRole('alert').filter({ hasText: '更新源响应超时' }).waitFor()
    assert.equal(await update.getByText('raw internal detail').count(), 0)
    await focusIs(page, download)
    Object.assign(state.desktopUpdate, { phase: 'ready', error: '' })
    const install = update.getByRole('button', { name: '退出并安装' })
    await install.waitFor()
    await focusIs(page, install)
  })
  console.log('ok  390×436 下载原位、未知→已知进度、单一播报、中文错误、原位重试和就绪归焦')
} finally {
  await browser?.close()
  management.dispose()
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
}
