import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createManagement } from '../packages/standalone/management.mjs'
import { DICT, getLocale, t } from '../packages/standalone/frontend/i18n.mjs'
import { SPONSOR_DAY_KEY, sponsorLocalDay } from '../src/sponsor.js'
import { buildStats } from '../src/core/stats.js'

assert.equal(getLocale(), 'zh')
assert.deepEqual(Object.keys(DICT.zh).sort(), Object.keys(DICT.en).sort())
for (const [key, value] of Object.entries(DICT.zh)) {
  assert.ok(value.trim(), `中文词条缺失：${key}`)
  const slots = text => [...new Set(text.match(/\{\w+\}/g))].sort()
  if (/^(atlas\.(?:reconnect|connectionTimeout|statsRetrying|pluginReady)|upd\.|s2\.|native\.)/.test(key)) {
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
const screenshotDir = process.env.OFM_S2_I_SCREENSHOT_DIR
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
const selfTestPlugin = { id: 'fixture-self-test', name: '自检测试插件', version: '1.0.0', source: 'local',
  kinds: ['enhancement'], enabled: true, state: 'ready', requires: [], provides: [], config: [], values: {}, secrets: [], selfTestAvailable: true }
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
        channels: { state: 'ready' }, eacAuth: { local: false }, plugins: { pages: state.plugins } })
      case '/stats': return reply(buildStats({}, []))
      case '/channels/rpc': {
        const { method, payload } = route.request().postDataJSON()
        if (method === 'provider.status') return reply({ ok: true, value: {
          statuses: Object.fromEntries(payload.providers.map(id => [id, { accounts: { total: 0, enabled: 0 } }])),
        } })
        return reply({ ok: true, value: { autoCheckin: { enabled: false } } })
      }
      case '/eac/status': return reply({ available: true, authorized: false, local: false })
      case '/eac/pool': return reply({ inflight: 0, pool: 100, active24h: 0 })
      case '/desktop-update': return reply(state.desktopUpdate)
      case '/desktop-update/download':
        state.downloads = (state.downloads ?? 0) + 1
        Object.assign(state.desktopUpdate, { phase: 'downloading', received: 0, total: 0, error: '' })
        return reply(state.desktopUpdate)
      case '/disclaimer': return reply({ acknowledged: true })
      case '/logout': state.authenticated = false; return reply({ ok: true })
      case '/plugins': return state.denied ? reply({ error: 'Forbidden' }, 403)
        : reply({ installed: state.selfTestStatus ? [selfTestPlugin] : [], registry: { plugins: [] },
          audit: [], pages: state.plugins, settings: {}, updates: [] })
      case '/plugins/self-test': return reply({ ok: false, message: '请先在插件配置中保存服务地址' }, state.selfTestStatus ?? 200)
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

async function captureAccessTitle(page, title, file) {
  if (!screenshotDir) return
  const original = page.viewportSize()
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    fs.mkdirSync(screenshotDir, { recursive: true })
    await title.screenshot({ path: path.join(screenshotDir, file), animations: 'disabled' })
  } finally {
    await page.setViewportSize(original)
  }
}

async function sharedDetailFixture() {
  // 使用真实共用组件和制品样式，页面数据只在隔离浏览器测试内提供。
  const { outputFiles } = await require('esbuild').build({
    stdin: {
      loader: 'tsx', resolveDir: fileURLToPath(new URL('../packages/standalone/frontend/', import.meta.url)),
      contents: `
        import { useState } from 'react'
        import { createRoot } from 'react-dom/client'
        import { Badge, Button, Field, FieldGroup, Input, ListDetailRow, PageHeader, StateSlot } from './components/ui'
        import { Dialog } from './components/dialog'
        import { ListDetailLayout } from './components/workbench-dialog'
        import { management } from './management'
        window.readSelfTestForFixture = async status => {
          const originalFetch = window.fetch
          window.fetch = async () => new Response(JSON.stringify({ ok: false, message: 'Self-check fixture verdict' }), { status })
          try {
            // 旧调用即使仍传豁免选项，管理请求也必须拒绝。
            return await management('/plugins/self-test', { id: 'local-fixture' }, undefined, { acceptBusinessFailure: true })
          } finally { window.fetch = originalFetch }
        }
        const rows = Array.from({length: 9}, (_, index) => ({ id: 'local["id"]/' + index, name: '账户 ' + (index + 1) }))
        function Detail() {
          const [draft, setDraft] = useState('')
          const [confirm, setConfirm] = useState(false)
          return <>
            <FieldGroup label="账户设置" description="可在本机修改">
              <Field label="账户备注">{props => <Input {...props} value={draft} onChange={event => setDraft(event.target.value)} />}</Field>
            </FieldGroup>
            <Button onClick={() => setConfirm(true)}>查看确认</Button>
            <Dialog open={confirm} onClose={() => setConfirm(false)} title="操作确认">请核对当前账号。</Dialog>
          </>
        }
        function Fixture() {
          const [id, select] = useState(null)
          const [failed, setFailed] = useState(true)
          const [help, setHelp] = useState(false)
          const account = rows.find(row => row.id === id)
          return <main className="page">
            <PageHeader title="连接账户" description="查看本机账户和恢复动作"
              actions={<Button variant="outline" onClick={() => setHelp(true)}>查看页面帮助</Button>} />
            <Dialog open={help} onClose={() => setHelp(false)} title="页面帮助">请选择要管理的账户。</Dialog>
            <ListDetailLayout list={rows.map(row => <ListDetailRow key={row.id} itemId={row.id} title={row.name}
              summary="本机原生账户" status={<Badge tone="success">已就绪</Badge>} selected={row.id === id} onSelect={select} />)}
              detail={account ? { id, title: account.name, content: <Detail /> } : null} onClose={() => select(null)} />
            <section className="status-examples">
              <StateSlot kind="loading" scope="row" title="正在读取账户" />
              <StateSlot kind="empty" scope="row" title="没有匹配的账户" />
              <div style={{ minHeight: 'var(--s-8)' }}>{failed && <StateSlot kind="error" scope="row" title="读取当前账户失败"
                actions={<Button variant="outline" onClick={() => setFailed(false)}>重试此账户</Button>} />}</div>
              <StateSlot kind="permission" scope="row" status={401} />
              <StateSlot kind="permission" scope="row" status={403} />
              <StateSlot kind="offline" scope="row" lastSuccessAt="2026-12-02T03:00:00.000Z" />
              <StateSlot kind="offline" scope="row" lastSuccessAt={null} />
              <StateSlot kind="update" scope="row" title="正在校验安装包" value={25} />
              <StateSlot kind="disabled" scope="row" detail="当前宿主未启用此能力。" />
            </section>
          </main>
        }
        const root = createRoot(document.querySelector('#root'))
        root.render(<Fixture />)
        window.showPageStateForFixture = (kind, title) => root.render(<main><StateSlot kind={kind} scope="page" title={title} /></main>)
      `,
    },
    jsx: 'automatic', platform: 'browser', target: 'es2022', bundle: true, write: false,
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  return outputFiles[0].text
}

async function verifySharedDetail(page) {
  await page.route('**/s2-i-components', route => route.fulfill({ contentType: 'text/html', body: `
    <!doctype html><html lang="zh-CN" data-theme="dark"><meta charset="utf-8">
    <link rel="stylesheet" href="/assets/app.css"><style>
      .ui-list-detail-list { max-block-size: 320px; overflow: auto; padding: 4px; }
      .status-examples { display: grid; gap: 8px; margin-block-start: 24px; }
    </style><div id="root"></div></html>` }))
  await page.goto(origin + '/s2-i-components')
  await page.addScriptTag({ content: await sharedDetailFixture() })
  const layout = page.locator('.ui-list-detail')
  const list = layout.locator('.ui-list-detail-list')
  const source = list.getByRole('button', { name: /^账户 6 / })
  const detail = layout.locator('dialog.ui-detail-dialog')
  await list.evaluate(node => { node.scrollTop = 180 })
  await source.click()
  await detail.waitFor()
  assert.equal(await detail.evaluate(node => node.matches(':modal')), false)
  assert.ok((await list.boundingBox()).x + (await list.boundingBox()).width < (await detail.boundingBox()).x)
  const draft = detail.getByRole('textbox', { name: '账户备注' })
  assert.equal(await draft.getAttribute('type'), 'text')
  assert.ok(await draft.evaluate(node => parseFloat(getComputedStyle(node).borderTopWidth) >= 1))
  await draft.fill('保留本机草稿')
  await draft.focus()

  await page.setViewportSize({ width: 1024, height: 768 })
  await layout.locator('dialog.ui-detail-dialog:modal').waitFor()
  await focusIs(page, draft)
  assert.equal(await page.locator('html.atlas-scroll-locked').count(), 1)
  const close = detail.getByRole('button', { name: '关闭', exact: true })
  const confirm = detail.getByRole('button', { name: '查看确认' })
  await close.focus()
  await page.keyboard.press('Shift+Tab')
  await focusIs(page, confirm)
  await page.keyboard.press('Tab')
  await focusIs(page, close)
  await confirm.click()
  const confirmation = page.getByRole('dialog', { name: '操作确认' })
  await confirmation.waitFor()

  await page.setViewportSize({ width: 390, height: 844 })
  await list.waitFor({ state: 'hidden' })
  await focusIs(page, confirmation.getByRole('heading'))
  await page.keyboard.press('Escape')
  await confirmation.waitFor({ state: 'hidden' })
  await layout.locator('dialog.ui-detail-dialog[open]:not(:modal)').waitFor()
  assert.equal(await draft.inputValue(), '保留本机草稿')
  assert.equal(await page.locator('html.atlas-scroll-locked').count(), 0)
  const helpTrigger = page.getByRole('button', { name: '查看页面帮助' })
  await helpTrigger.click()
  await page.getByRole('dialog', { name: '页面帮助' }).waitFor()
  await page.keyboard.press('Escape')
  await focusIs(page, helpTrigger)
  console.log('ok  390px 外部帮助弹层关闭回到触发按钮')
  await assertLayout(page, detail)

  await page.setViewportSize({ width: 320, height: 740 })
  await assertLayout(page, detail)
  await detail.getByRole('button', { name: '返回列表' }).click()
  await focusIs(page, source)
  await page.waitForFunction(() => {
    const rect = document.activeElement.getBoundingClientRect()
    const listRect = document.querySelector('.ui-list-detail-list').getBoundingClientRect()
    return rect.top - 4 >= listRect.top && rect.bottom + 4 <= Math.min(innerHeight, listRect.bottom)
  })
  const scroll = await list.evaluate(node => node.scrollTop)
  await source.press('Enter')
  await detail.waitFor()
  await page.keyboard.press('Escape')
  await focusIs(page, source)
  assert.equal(await list.evaluate(node => node.scrollTop), scroll)

  await page.setViewportSize({ width: 1024, height: 768 })
  await source.press('Enter')
  await layout.locator('dialog.ui-detail-dialog:modal').waitFor()
  await draft.fill('已关闭的草稿')
  await page.keyboard.press('Escape')
  const retiringDraft = await detail.evaluate(node => node.querySelector('input')?.value)
  assert.equal(retiringDraft, '已关闭的草稿', '测试须在退场尚未结束时重开')
  await page.keyboard.press('Enter')
  await layout.locator('dialog.ui-detail-dialog:modal').waitFor()
  assert.equal(await draft.inputValue(), '')
  await page.keyboard.press('Escape')
  await focusIs(page, source)
  await page.setViewportSize({ width: 320, height: 740 })

  const statuses = page.locator('.status-examples')
  assert.equal(await statuses.getByRole('heading').count(), 0, '行级状态不得增加标题导航项')
  await statuses.getByText('管理会话已失效，请重新登录', { exact: true }).waitFor()
  await statuses.getByText('需要所有者权限', { exact: true }).waitFor()
  assert.equal(await statuses.locator('time').getAttribute('datetime'), '2026-12-02T03:00:00.000Z')
  await statuses.getByText('时间未知', { exact: false }).waitFor()
  assert.equal(await statuses.getByRole('progressbar').getAttribute('value'), '25')
  if (screenshotDir) {
    fs.mkdirSync(screenshotDir, { recursive: true })
    await statuses.screenshot({ path: path.join(screenshotDir, 'status-cards.png'), animations: 'disabled' })
    await statuses.getByRole('button', { name: '重试此账户' }).locator('.ui-button-content')
      .screenshot({ path: path.join(screenshotDir, 'status-retry-text.png'), animations: 'disabled' })
  }
  const next = statuses.locator('[data-status="401"]')
  await next.scrollIntoViewIfNeeded()
  const before = await next.evaluate(node => node.offsetTop)
  await statuses.getByRole('button', { name: '重试此账户' }).click()
  assert.equal(await next.evaluate(node => node.offsetTop), before)

  const failure = status => page.evaluate(async value => {
    try { return { resolved: await window.readSelfTestForFixture(value) } }
    catch (error) { return { rejected: error.status } }
  }, status)
  assert.deepEqual(await failure(200), { rejected: 200 })
  assert.deepEqual(await failure(403), { rejected: 403 })
  console.log('ok  同一内存响应体 ok:false 在 HTTP 200 和 403 均拒绝，并保留原状态码')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1024, height: 768 })
  await source.click()
  await layout.locator('dialog.ui-detail-dialog:modal').waitFor()
  assert.equal(await detail.evaluate(node => node.getAnimations().length), 0)
  await page.keyboard.press('Escape')
  await focusIs(page, source)

  if (screenshotDir) {
    const glyphs = []
    for (const [width, height] of [[1440, 900], [1024, 768], [390, 844], [320, 740]]) {
      await page.setViewportSize({ width, height })
      await source.click()
      await detail.waitFor()
      await assertLayout(page, detail)
      for (const theme of ['dark', 'light']) {
        await page.evaluate(value => { document.documentElement.dataset.theme = value }, theme)
        const file = `detail-${width}-${theme}.png`
        await page.screenshot({ path: path.join(screenshotDir, file), animations: 'disabled' })
        glyphs.push({ file, bounds: await detail.getByRole('heading', { name: '账户 6' }).boundingBox() })
      }
      await page.keyboard.press('Escape')
      await focusIs(page, source)
    }
    fs.writeFileSync(path.join(screenshotDir, 'glyph-bounds.json'), JSON.stringify(glyphs, null, 2) + '\n')
  }

  for (const [kind, title] of Object.entries({
    loading: '读取中', empty: '暂无条目', error: '读取失败', permission: '需要权限',
    offline: '设备离线', update: '正在更新', disabled: '该功能暂不可用',
  })) {
    await page.evaluate(([stateKind, stateTitle]) => window.showPageStateForFixture(stateKind, stateTitle), [kind, title])
    await page.locator(`main > [data-scope="page"][data-state="${kind}"]`).waitFor()
    assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1, `${kind} 页级状态须有且只有一个一级标题`)
    assert.equal(await page.getByRole('heading', { level: 1, name: title, exact: true }).count(), 1, kind)
  }
  console.log('ok  七种页级状态各有一个可读一级标题，行级状态不进入标题导航')
}

async function verifyChannelMountFocus() {
  for (const [routeName, title, focus] of [
    ['channels', '账号渠道', 'heading'],
    ['eac', 'EAC 协付渠道', 'heading'],
    ['channels', '账号渠道', 'toolbar'],
    ['eac', 'EAC 协付渠道', 'body'],
  ]) {
    await scenario({}, async page => {
      let release
      const pendingChunk = new Promise(resolve => { release = resolve })
      await page.route('**/assets/channels-*.js', async route => {
        await pendingChunk
        await route.continue()
      })
      const channelRoot = page.locator('#channel-root')
      const loading = channelRoot.getByRole('heading', { name: '正在加载渠道管理…' })
      const toolbar = page.getByRole('button', { name: '打开命令面板' })
      try {
        await page.goto(origin + '/#/' + routeName, { waitUntil: 'domcontentloaded' })
        await loading.waitFor()
        await loading.evaluate(node => { node.tabIndex = -1; node.focus() })
        await focusIs(page, loading)
        if (focus === 'toolbar') await toolbar.focus()
        if (focus === 'body') await loading.evaluate(node => node.blur())
      } finally { release() }
      const ready = channelRoot.getByRole('heading', { name: title, exact: true, level: 1 })
      await ready.waitFor()
      await focusIs(page, focus === 'toolbar' ? toolbar : focus === 'body' ? page.locator('body') : ready)
    })
  }
  console.log('ok  渠道与 EAC 首载接续丢失的焦点，保留加载期间主动转移的焦点')
}

try {
  browser = await chromium.launch({ headless: true })
  console.log(`Chromium ${browser.version()}，Playwright 浏览器断言开始`)
  await scenario({}, verifySharedDetail)
  console.log('ok  S2 列表详情保留草稿、双向绕焦、跨屏返焦、七态与局部重试')
  await verifyChannelMountFocus()
  await scenario({ selfTestStatus: 200 }, async (page, _context, state) => {
    await page.goto(origin + '/#/plugins')
    const center = page.getByTestId('plugins-page')
    await center.getByRole('button', { name: '自检', exact: true }).click()
    await center.getByRole('alert').getByText(t('px.selfTestServiceAddress'), { exact: true }).waitFor()
    state.selfTestStatus = 403
    await center.getByRole('button', { name: '自检', exact: true }).click()
    await center.getByRole('alert').getByText(/^未能执行自检/).waitFor()
  })
  console.log('ok  插件自检业务失败保留对应提示，HTTP 403 保留请求失败提示')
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
    await captureAccessTitle(page, page.getByTestId('login-screen').getByRole('heading', { level: 1 }), 'access-401-dark-390.png')
  })
  console.log('ok  深链、刷新、前进后退、插件页撤销、断网保留快照、自动恢复、主动暂停与 401')

  await scenario({ denied: true }, async page => {
    await page.goto(origin + '/#/plugins')
    const title = page.getByRole('heading', { name: '需要所有者权限' })
    await title.waitFor()
    await focusIs(page, title)
    await captureAccessTitle(page, title, 'access-403-dark-390.png')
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
