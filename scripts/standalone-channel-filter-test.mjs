import assert from 'node:assert/strict'
import fs from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { pathToFileURL } from 'node:url'
import vm from 'node:vm'
import { eacPendingKey } from '../packages/standalone/frontend/session-events.mjs'

const browserSource = fs.readFileSync(new URL('../packages/standalone/frontend/components/channel-browser.tsx', import.meta.url), 'utf8')
const channelsSource = fs.readFileSync(new URL('../packages/standalone/frontend/channels.mjs', import.meta.url), 'utf8')
const sharedSource = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')

function between(source, start, end) {
  const first = source.indexOf(start)
  const last = source.indexOf(end, first + start.length)
  assert.ok(first >= 0 && last > first, '生产读数逻辑必须可定位')
  return source.slice(first, last)
}

const directory = vm.runInNewContext(stripTypeScriptTypes(between(browserSource, 'function countValue(', 'function statusName(')) + '\nchannelDirectory')
const providers = [
  { id: 'connected', name: '已接入渠道', org: '测试' },
  { id: 'pending', name: '待接入渠道', org: '测试' },
  { id: 'closed', name: '关闭渠道', org: '测试' },
  { id: 'unknown', name: '未读取渠道', org: '测试' },
]
function filterChannels(statuses, filter, search = '', providerText = (provider, key) => provider[key]) {
  return directory(providers, statuses, filter, search, providerText)
}
const ids = rows => Array.from(rows, row => row.provider.id)
const labels = result => [result.counts.all, result.counts.connected, result.counts.pending]

export function verifyChannelFilters() {
  const statuses = {
    connected: { accounts: { total: 1, enabled: 1 }, models: { total: 0, disabled: 0 } },
    pending: { accounts: { total: 1, enabled: 0 }, models: { total: 3, disabled: 1 } },
    closed: { closed: true, accounts: { total: 1, enabled: 1 } },
  }
  for (const [filter, expectedRows] of [['all', 4], ['connected', 1], ['pending', 2]]) {
    const view = filterChannels(statuses, filter)
    assert.deepEqual(labels(view), [4, 1, 2], '分类数量不得随选中的筛选项变化')
    assert.equal(view.rows.length, expectedRows)
  }
  const searched = filterChannels(statuses, 'pending', '关闭')
  assert.deepEqual(ids(searched.rows), ['closed'], '关闭渠道仍属于待接入筛选')
  assert.deepEqual(labels(searched), [4, 1, 2], '分类标签显示全量统计，搜索结果数由结果栏展示')
  const missing = filterChannels({}, 'all')
  assert.deepEqual(labels(missing), [4, 0, 0], '缺失状态不计入任何已知类别')
  assert.equal(missing.counts.unknown, 4)
  assert.equal(missing.accountTotal, undefined, '缺失账号数不可伪装为零')
  assert.deepEqual(labels(filterChannels(undefined, 'all')), [4, '—', '—'], '状态加载前不显示虚构的分类数量')
  assert.deepEqual(ids(filterChannels(statuses, 'pending', '未读取').rows), [], '搜索不覆盖待接入的已知状态条件')
  const complete = filterChannels(statuses, 'all')
  assert.equal(complete.rows[0].models, 0, '真实 0 可以区分于未知')
  assert.equal(complete.rows[1].models, 2)
  assert.equal(complete.rows[2].models, undefined)
  assert.equal(complete.rows[3].state, 'unknown')
  assert.equal(complete.accountTotal, 3)
  assert.equal(complete.partialAccounts, true)
  const sorted = filterChannels({ pending: { accounts: { enabled: 1 } }, unknown: { accounts: { enabled: 2 } }, closed: { closed: true, accounts: { enabled: 3 } } }, 'all')
  assert.deepEqual(ids(sorted.rows), ['pending', 'unknown', 'connected', 'closed'], 'connected channels move first; same-state rows keep registry order (#535)')
  assert.deepEqual(ids(filterChannels(undefined, 'all').rows), ['connected', 'pending', 'closed', 'unknown'], 'loading does not change registry order')
  const translated = (provider, key) => key === 'name' && provider.id === 'closed' ? 'Closed channel' : provider[key]
  assert.deepEqual(ids(filterChannels(statuses, 'all', 'closed channel', translated).rows), ['closed'], 'translated names remain searchable after connected-first ordering')
  assert.deepEqual(ids(filterChannels(statuses, 'all', '关闭', translated).rows), ['closed'], '原名称和中文名称都可检索')
}

async function verifyConnectionReadings() {
  const { validPoolResponse, poolValues, parseBackupFile } = vm.runInNewContext(
    between(channelsSource, 'function validPoolResponse(', 'function EacPool(')
    + between(channelsSource, 'const maxBackupBytes =', 'function ChannelBackup(')
    + '\n({ validPoolResponse, poolValues, parseBackupFile })',
  )
  const poolReading = vm.runInNewContext(between(sharedSource, 'function poolReading(', '    /** The GitHub star') + '\npoolReading')
  for (const invalid of [null, {}, { ok: true }, { ok: true, inflight: '0' }, { ok: true, inflight: -1 }]) {
    assert.equal(validPoolResponse(invalid), false, '损坏响应不能冒充有效的未知读数')
  }
  const unknown = { ok: true, inflight: 0, active24h: 0 }
  assert.equal(validPoolResponse(unknown), true)
  assert.equal(poolValues(unknown).inflight, 0)
  assert.equal(poolValues(unknown).active, 0)
  assert.equal(poolValues(unknown).capacity, null)
  assert.equal(poolValues(unknown).percent, null)
  assert.equal(poolValues({ ...unknown, pool: 0 }).percent, null, '0 容量不是有效分母')
  assert.equal(poolValues({ ...unknown, pool: 60 }).percent, 0, '有有效分母时真实 0% 可见')
  assert.equal(poolValues({ ...unknown, active24h: 88, pool: 60 }).percent, 147, '过载显示实际比例')
  assert.equal(poolReading({ inflight: 29 }).level, 'ok')
  assert.equal(poolReading({ inflight: 30 }).level, 'busy')
  assert.equal(poolReading({ inflight: 80 }).level, 'over')
  assert.equal(poolReading({ inflight: 80, level: 'ok' }).level, 'ok', '显式服务等级优先')
  const max = 8 * 1024 * 1024
  assert.equal((await parseBackupFile({ size: max + 1, text: () => assert.fail('超限文件不得读取') })).error, 'size')
  const backup = await parseBackupFile({ size: max, text: async () => '{"version":1}' })
  assert.equal(backup.payload.version, 1, '保留 8 MiB 边界')
  for (const content of ['[1]', 'null', '{']) {
    assert.equal((await parseBackupFile({ size: content.length, text: async () => content })).error, 'format')
  }
}

function verifyEacStatusResponses() {
  const normalize = vm.runInNewContext(
    between(channelsSource, 'function normalizeEacAuth(', 'async function readEacPool(') + '\nnormalizeEacAuth',
  )
  const signedOut = { available: true, authorized: false, local: false, login: '' }
  assert.equal(normalize(signedOut).mode, 'worker', 'the worker can return its signed-out cache during a race')
  assert.equal(normalize({ ...signedOut, available: false }).mode, null)
  const explicit = { available: true, authorized: true, mode: 'worker', unverified: true }
  assert.equal(normalize(explicit), explicit)
  for (const malformed of [
    { available: true, authorized: false }, { ...signedOut, authorized: true },
    { ...signedOut, local: true }, { ...signedOut, login: 'old-account' },
    { ...signedOut, mode: 'unknown' }, { ...signedOut, unverified: true },
  ]) assert.throws(() => normalize(malformed), /INVALID_EAC_STATUS/)
}

function verifyEacPendingRetirement() {
  const retireEacPending = vm.runInNewContext(
    between(channelsSource, 'function retireEacPending(', 'function EacAuthorization(') + '\nretireEacPending',
    { eacPendingKey },
  )
  let saved = JSON.stringify({ link: 'later-attempt-b' })
  let removed = 0
  const storage = {
    getItem(key) { assert.equal(key, eacPendingKey); return saved },
    removeItem(key) { assert.equal(key, eacPendingKey); saved = null; removed++ },
  }
  assert.equal(retireEacPending(() => storage, 'earlier-attempt-a'), false)
  assert.equal(JSON.parse(saved).link, 'later-attempt-b')
  assert.equal(removed, 0)
  assert.equal(retireEacPending(() => storage, 'later-attempt-b'), true)
  assert.equal(saved, null)
  assert.equal(removed, 1)
  assert.equal(retireEacPending(() => storage, 'later-attempt-b'), true)
  assert.equal(removed, 1)
  assert.equal(retireEacPending(() => { throw new Error('storage blocked') }, 'local-attempt'), true)
  assert.equal(retireEacPending(() => ({
    getItem: () => JSON.stringify({ link: 'local-attempt' }),
    removeItem: () => { throw new Error('write blocked') },
  }), 'local-attempt'), false)
}

/** The headless fixture holds a single response until release() is called. */
export async function verifyChannelReadRetry(page, { key, anchor, requests, expected, hold, outcomes }) {
  const slot = page.locator('[data-channel-read="' + key + '"]')
  const button = slot.getByRole('button')
  const geometry = () => slot.evaluate((row, anchorSelector) => {
    const measure = element => {
      const bounds = element.getBoundingClientRect()
      return { x: bounds.x, y: bounds.y + scrollY, width: bounds.width, height: bounds.height }
    }
    return { row: measure(row), action: measure(row.querySelector('button')),
      following: measure(document.querySelector(anchorSelector)), scroll: scrollY }
  }, anchor)
  await button.focus()
  const before = await geometry()
  assert.ok(before.action.width >= 40 && before.action.height >= 40, key + ' hit target is smaller than 40px')
  for (const outcome of outcomes) {
    const index = requests.length
    const gate = hold(outcome)
    try {
      await page.keyboard.press('Enter')
      await gate.started
      assert.equal(await button.getAttribute('aria-busy'), 'true', key + ' did not enter busy state')
      assert.ok(await button.evaluate(node => document.activeElement === node), key + ' lost focus while reading')
      assert.deepEqual(await geometry(), before, key + ' moved while reading')
    } finally {
      gate.release()
    }
    await slot.locator('button:not([aria-busy="true"])').waitFor()
    assert.deepEqual(await geometry(), before, key + ' moved after reading')
    assert.ok(await button.evaluate(node => document.activeElement === node), key + ' lost focus after reading')
    assert.deepEqual(requests.slice(index), [expected], key + ' ran an unrelated request')
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  verifyChannelFilters()
  await verifyConnectionReadings()
  verifyEacStatusResponses()
  verifyEacPendingRetirement()
  console.log('通过：渠道筛选与计数、EAC 资源读数和取消归属、备份文件校验')
}
