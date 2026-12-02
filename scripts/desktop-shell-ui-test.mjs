import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { loadChromium, loadPlaywright } from './lib/playwright.mjs'
import './desktop-shell-tokens-test.mjs'

const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const executablePath = process.env.OFM_BROWSER_EXECUTABLE || (fs.existsSync(edge) ? edge : undefined)
const chromium = executablePath ? loadPlaywright()?.chromium : loadChromium()
if (!chromium) throw new Error('Desktop shell UI validation requires Playwright Chromium')

const read = relative => fs.readFileSync(new URL('../' + relative, import.meta.url), 'utf8')
const files = {
  '/splash': read('packages/desktop/splash/splash.html'),
  '/error': read('packages/desktop/splash/error.html'),
}
const titleStyle = read('packages/desktop/ui/titlebar.css')
const titleScript = read('packages/desktop/ui/titlebar.js')
const nativeShell = read('packages/desktop/src-tauri/src/lib.rs')
const tokens = read('packages/standalone/frontend/system/tokens.css')
const shell = read('packages/standalone/frontend/system/shell.css')
assert.match(nativeShell, /document\.getElementById\('reason'\)\.textContent=/)
assert.match(nativeShell, /"quit"\s*=>\s*app\.exit\(0\)/)
assert.match(nativeShell, /initialization_script\(titlebar_script\(&origin\)\)/)
assert.ok(!titleStyle.startsWith('\uFEFF'))

files['/titlebar'] = '<!doctype html><html lang="zh-CN"><meta charset="utf-8">'
  + '<meta name="viewport" content="width=device-width, initial-scale=1">'
  + '<style>' + tokens + shell + titleStyle + '</style>'
  + '<div id="root"><div class="app-shell"><main><header class="atlas-topbar">'
  + '<div class="atlas-topbar-inner"><span>工作区</span></div></header></main></div></div><script>'
  + titleScript + '</script></html>'

const origin = 'http://ofm-desktop-shell.test'
const output = process.env.OFM_DESKTOP_SHELL_EVIDENCE
const compactOnly = process.argv.includes('--compact')
const diagnostic = 'Unexpected service handshake'
const viewports = [[1440, 900], [1024, 768], [390, 844]]
const surfaces = ['splash', 'error', 'titlebar']
const samples = {
  splash: ['.brand span', 'h1', '#status'],
  error: ['.brand span', 'h1', '#cause', 'summary span', '#reason', '#copy-diagnostic span'],
  titlebar: ['.ofm-tb-title span'],
}
const backgrounds = { light: 'rgb(251, 251, 249)', dark: 'rgb(13, 15, 18)' }
const accents = { light: 'rgb(36, 87, 214)', dark: 'rgb(143, 173, 255)' }
const filesMeasured = []
const browser = await chromium.launch({ headless: true, executablePath })
if (output) fs.mkdirSync(output, { recursive: true })

function injectNativeFixture({ diagnostic }) {
  const probe = window.shellFixture = { calls: [], copied: [], maximized: false }
  if (location.pathname === '/error') {
    document.addEventListener('DOMContentLoaded', () => {
      document.getElementById('reason').textContent = diagnostic
    })
  }
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    async writeText(value) {
      if (probe.rejectCopy) throw new Error('copy blocked')
      probe.copied.push(value)
    },
  } })
  window.__TAURI__ = { window: { getCurrentWindow: () => ({
    async minimize() { probe.calls.push('minimize') },
    async isMaximized() { return probe.maximized },
    async maximize() { probe.maximized = true; probe.calls.push('maximize') },
    async unmaximize() { probe.maximized = false; probe.calls.push('unmaximize') },
    async close() { probe.calls.push('close') },
    async startDragging() { probe.calls.push('drag') },
  }) } }
  requestAnimationFrame(() => {
    probe.firstBackground = getComputedStyle(document.documentElement).backgroundColor
  })
}

async function measure(page, surface, colorScheme, width, scale, label = '') {
  await page.evaluate(() => document.fonts.ready)
  const regions = await page.evaluate(selectors => {
    const boxes = []
    for (const selector of selectors) {
      for (const node of document.querySelectorAll(selector)) {
        if (node.closest("details:not([open])") && !node.closest("summary")) continue
        const chars = document.createRange()
        chars.selectNodeContents(node)
        for (const rect of chars.getClientRects()) {
          if (rect.width > 1 && rect.height > 1 && rect.left >= 0 && rect.top >= 0 &&
              rect.right <= innerWidth && rect.bottom <= innerHeight) {
            boxes.push({ selector, x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom })
          }
        }
      }
    }
    return boxes
  }, samples[surface])
  const filename = surface + '-' + width + '-' + colorScheme + '-' + Math.round(scale * 100) + label + '.png'
  const { height } = page.viewportSize()
  const png = await page.screenshot({ animations: 'disabled', clip: surface === 'titlebar'
    ? { x: 0, y: 0, width, height: 40 } : undefined })
  const pixelChecks = await page.evaluate(async ({ encoded, regions, scale }) => {
    const picture = new Image()
    picture.src = 'data:image/png;base64,' + encoded
    await picture.decode()
    const canvas = document.createElement('canvas')
    canvas.width = picture.width
    canvas.height = picture.height
    const drawing = canvas.getContext('2d', { willReadFrequently: true })
    drawing.drawImage(picture, 0, 0)
    return regions.map(({ selector, x, y, right, bottom }) => {
      const left = Math.floor(x * scale)
      const top = Math.floor(y * scale)
      const wide = Math.min(picture.width, Math.ceil(right * scale)) - left
      const tall = Math.min(picture.height, Math.ceil(bottom * scale)) - top
      const pixels = drawing.getImageData(left, top, wide, tall).data
      let fringe = 0
      let brightest = 0
      let darkest = 255
      let maximumSpread = 0
      for (let i = 0; i < pixels.length; i += 4) {
        const upper = Math.max(pixels[i], pixels[i + 1], pixels[i + 2])
        const lower = Math.min(pixels[i], pixels[i + 1], pixels[i + 2])
        const spread = upper - lower
        brightest = Math.max(brightest, upper)
        darkest = Math.min(darkest, lower)
        maximumSpread = Math.max(maximumSpread, spread)
        if (spread >= 24) fringe++
      }
      return { selector, left, top, wide, tall, fringe, maximumSpread, contrast: brightest - darkest }
    })
  }, { encoded: png.toString('base64'), regions, scale })

  assert.ok(pixelChecks.length >= (surface === 'titlebar' ? 1 : 3), filename + ' missing text crops')
  for (const sample of pixelChecks) {
    assert.ok(sample.contrast >= 30, filename + ' empty glyph crop ' + JSON.stringify(sample))
    assert.equal(sample.fringe, 0, filename + ' ' + JSON.stringify(sample))
  }
  if (output) fs.writeFileSync(path.join(output, filename), png)
  filesMeasured.push({ filename, width, height: surface === 'titlebar' ? 40 : height,
    theme: colorScheme, scale, sha256: crypto.createHash('sha256').update(png).digest('hex'), pixelChecks })
}

async function controls(page, selector) {
  const boxes = await page.locator(selector).evaluateAll(nodes => nodes.map(node => {
    const r = node.getBoundingClientRect()
    return { width: r.width, height: r.height, right: r.right }
  }))
  for (const box of boxes) {
    assert.ok(box.width >= 39.99 && box.height >= 39.99, JSON.stringify(box))
    assert.ok(box.right <= page.viewportSize().width)
  }
}

async function verifyCompactErrorKeyboard(page, theme) {
  await page.setViewportSize({ width: 620, height: 300 })
  await page.goto(origin + '/error')
  await page.evaluate(() => document.fonts.ready)
  const retry = page.locator('summary').nth(0)
  const diagnostic = page.locator('summary').nth(1)
  const retryItem = page.locator('details').first().locator('li').last()
  const copy = page.getByRole('button', { name: '复制诊断' })
  const visibleFocus = async locator => {
    await locator.waitFor()
    const focus = await locator.evaluate(node => {
      const rect = node.getBoundingClientRect()
      const style = getComputedStyle(node)
      const halo = Number.parseFloat(style.outlineWidth) + Number.parseFloat(style.outlineOffset)
      return { focused: node === document.activeElement, painted: node.matches(':focus-visible'),
        top: rect.top - halo, bottom: rect.bottom + halo, height: innerHeight }
    })
    assert.ok(focus.focused && focus.painted && focus.top >= 0 && focus.bottom <= focus.height, JSON.stringify(focus))
    return focus
  }

  await page.keyboard.press('Tab')
  await visibleFocus(retry)
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => {
    const item = document.querySelector('details[open] li:last-child')
    return item && item.getBoundingClientRect().bottom <= innerHeight
  })
  const openedItem = await retryItem.boundingBox()
  const bottomAfterOpen = openedItem.y + openedItem.height
  assert.ok(await page.evaluate(() => document.scrollingElement.scrollHeight > innerHeight))

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  const itemBeforeEnd = await retryItem.boundingBox()
  assert.ok(itemBeforeEnd.y + itemBeforeEnd.height > 300)
  await page.keyboard.press('End')
  await page.waitForFunction(() => {
    const rect = document.querySelector('details[open] li:last-child').getBoundingClientRect()
    return scrollY > 0 && rect.top >= 0 && rect.bottom <= innerHeight
  }, null, { timeout: 4000 })
  const itemAfterEnd = await retryItem.boundingBox()
  assert.ok(itemAfterEnd.y >= 0 && itemAfterEnd.y + itemAfterEnd.height <= 300)

  await page.keyboard.press('Tab')
  await visibleFocus(diagnostic)
  await page.evaluate(() => {
    document.getElementById('reason').textContent = Array(7).fill('Synthetic startup diagnostic line').join('\n')
  })
  await page.keyboard.press('Enter')
  await copy.waitFor()
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  const copyBeforeTab = await copy.boundingBox()
  assert.ok(copyBeforeTab.y + copyBeforeTab.height > 300)
  await page.keyboard.press('Tab')
  const focus = await visibleFocus(copy)
  assert.ok(await page.evaluate(() => scrollY > 0))
  console.log('desktop-shell-compact: ' + theme + ' 620x300 DPR 1.25, retry bottom '
    + bottomAfterOpen.toFixed(1) + ', End bottom ' + (itemAfterEnd.y + itemAfterEnd.height).toFixed(1)
    + ', Tab copy focus bottom ' + focus.bottom.toFixed(1))
}

async function verifyInteractions(page, context) {
  await page.setViewportSize({ width: 400, height: 300 })
  await page.goto(origin + '/splash')
  assert.ok(await page.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight))
  const progress = page.getByRole('progressbar')
  assert.equal(await progress.getAttribute('aria-valuenow'), null)
  await page.clock.install()
  await page.clock.fastForward(2400)
  assert.equal(await page.locator('#status').textContent(), '等待本地服务就绪')
  await page.evaluate(() => {
    document.getElementById('status').textContent = '正在验证本地服务'
    document.querySelector('.progress-bar').style.width = '45%'
  })
  assert.equal(await page.locator('#status').textContent(), '正在验证本地服务')
  assert.equal(await progress.getAttribute('aria-valuenow'), '45')
  const fraction = await page.locator('.progress-bar').evaluate(bar =>
    bar.getBoundingClientRect().width / bar.parentElement.getBoundingClientRect().width)
  assert.ok(Math.abs(fraction - .45) < .01)
  await page.evaluate(() => { document.querySelector('.progress-bar').style.width = '' })
  assert.equal(await progress.getAttribute('aria-valuenow'), null)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await page.locator('.progress-bar').evaluate(node => getComputedStyle(node).transitionDuration), '0s')
  await page.emulateMedia({ reducedMotion: null })

  await page.setViewportSize({ width: 620, height: 300 })
  await page.goto(origin + '/error')
  assert.ok(await page.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight))
  await page.waitForFunction(() => document.getElementById('cause').textContent.includes('无法识别'))
  const retry = page.locator('summary').nth(0)
  const log = page.locator('summary').nth(1)
  await page.keyboard.press('Tab')
  assert.ok(await retry.evaluate(node => node === document.activeElement))
  assert.equal(await retry.evaluate(node => getComputedStyle(node).outlineWidth), '2px')
  await page.keyboard.press('Enter')
  assert.equal(await retry.evaluate(node => node.parentElement.open), true)
  assert.match(await retry.locator('..').innerText(), /退出[\s\S]*重新打开/)
  await page.keyboard.press('Tab')
  assert.ok(await log.evaluate(node => node === document.activeElement))
  await page.keyboard.press('Enter')
  assert.equal(await log.evaluate(node => node.parentElement.open), true)
  assert.equal(await retry.evaluate(node => node.parentElement.open), false)
  await page.keyboard.press('Tab')
  const copy = page.getByRole('button', { name: '复制诊断' })
  assert.ok(await copy.evaluate(node => node === document.activeElement))
  await page.keyboard.press('Enter')
  await page.getByText('已复制启动诊断。', { exact: true }).waitFor()
  assert.deepEqual(await page.evaluate(() => shellFixture.copied), [diagnostic])
  await page.evaluate(() => { shellFixture.rejectCopy = true })
  await page.keyboard.press('Enter')
  await page.getByText('已选中诊断，可手动复制。', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => String(getSelection())), diagnostic)
  await page.evaluate(() => getSelection().removeAllRanges())
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await log.evaluate(node => getComputedStyle(node, '::after').transitionDuration), '0s')
  await page.emulateMedia({ reducedMotion: null })

  await page.goto(origin + '/titlebar')
  await page.keyboard.press('Tab')
  const minimize = page.getByRole('button', { name: '最小化' })
  assert.ok(await minimize.evaluate(node => node === document.activeElement))
  assert.deepEqual(await minimize.evaluate(node => [getComputedStyle(node).outlineWidth, getComputedStyle(node).outlineColor]), ['2px', accents.light])
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  const maximize = page.getByRole('button', { name: '最大化' })
  assert.ok(await maximize.evaluate(node => node === document.activeElement))
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  assert.ok(await page.getByRole('button', { name: '隐藏到托盘' }).evaluate(node => node === document.activeElement))
  await page.keyboard.press('Enter')
  await page.locator('.ofm-tb-title').dispatchEvent('mousedown', { button: 0 })
  await page.locator('.ofm-tb-title').dispatchEvent('dblclick')
  await page.waitForFunction(() => shellFixture.calls.length === 6)
  assert.deepEqual(await page.evaluate(() => shellFixture.calls), ['minimize', 'maximize', 'unmaximize', 'close', 'drag', 'maximize'])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await minimize.evaluate(node => getComputedStyle(node, '::before').transitionDuration), '0s')
  await context.close()
}

try {
  for (const colorScheme of ['light', 'dark']) {
    for (const scale of compactOnly ? [1.25] : [1, 1.25]) {
      const context = await browser.newContext({ locale: 'zh-CN', colorScheme, deviceScaleFactor: scale })
      await context.route(origin + '/**', async route => {
        const key = new URL(route.request().url()).pathname
        const body = key === '/titlebar'
          ? files[key].replace('lang="zh-CN"','lang="zh-CN" data-theme="' + colorScheme + '"')
          : files[key]
        if (!body) return route.fulfill({ status: 404 })
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body })
      })
      await context.addInitScript(injectNativeFixture, { diagnostic })
      const page = await context.newPage()
      const pageErrors = []
      page.on('pageerror', error => { pageErrors.push(error.message) })
      if (scale === 1.25) await verifyCompactErrorKeyboard(page, colorScheme)
      if (compactOnly) {
        assert.deepEqual(pageErrors, [])
        await context.close()
        continue
      }
      for (const [width, height] of viewports) {
        await page.setViewportSize({ width, height })
        for (const surface of surfaces) {
          await page.goto(origin + '/' + surface)
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), surface + ' horizontal overflow')
          if (surface === 'titlebar') {
            assert.equal((await page.locator('#ofm-titlebar').boundingBox()).height, 40)
            assert.equal((await page.locator('.atlas-topbar').boundingBox()).y, 40)
            await controls(page, '.ofm-tb-btn')
          } else {
            await page.waitForFunction(() => shellFixture.firstBackground)
            assert.equal(await page.evaluate(() => shellFixture.firstBackground), backgrounds[colorScheme])
            if (surface === 'error') {
              await page.waitForFunction(() => document.getElementById('cause').textContent.includes('无法识别'))
              await controls(page, 'summary')
              if (width === 390 && scale === 1.25) await page.locator('summary').nth(1).click()
            } else {
              assert.equal(await page.getByRole('progressbar').getAttribute('aria-valuenow'), null)
            }
          }
          await measure(page, surface, colorScheme, width, scale)
        }
      }
      assert.deepEqual(pageErrors, [])
      if (colorScheme === 'light' && scale === 1) await verifyInteractions(page, context)
      else await context.close()
    }
  }
  if (!compactOnly) {
    assert.equal(filesMeasured.length, 36)
    const maxSpread = Math.max(...filesMeasured.flatMap(file => file.pixelChecks.map(check => check.maximumSpread)))
    const crops = filesMeasured.reduce((total, file) => total + file.pixelChecks.length, 0)
    if (output) fs.writeFileSync(path.join(output, 'raster.json'), JSON.stringify({
      browser: browser.version(), threshold: 'max(R,G,B) - min(R,G,B) >= 24',
      count: filesMeasured.length, crops, maxSpread, fringePixels: 0, files: filesMeasured,
    }, null, 2) + '\n')
    console.log('desktop-shell-ui: ' + browser.version() + ', 36 images, ' + crops
      + ' text crops, zero fringe pixels, maximum RGB spread ' + maxSpread)
  }
} finally {
  await browser.close()
}
