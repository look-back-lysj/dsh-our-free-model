import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { shared } from 'ofm-shared-client'
import { accessStatus, ChannelBrowser, connectionText, ConnectionReadProblem, useConnectionOnline, useConnectionRead } from './components/channel-browser'
import { Badge, Button, Field, FieldGroup, InlineNotice, Input, PageHeader, Select, StateSlot, Switch, Tabs } from './components/ui'
import { Dialog, revealFocusTarget, visibleFocusTarget } from './components/dialog'
import { bindT, getLocale, numLocale, providerText } from './i18n.mjs'
import 'ofm-shared-styles.css'
import { management, responseFailure } from './management'
import { eacPendingKey, sessionGeneration } from './session-events.mjs'

const { EacAuth, useEacLogin, DICT, poolReading, capacityText, CHANNEL_PROVIDERS, LedgerPage, LogsPage } = shared
const h = React.createElement
const t = bindT(key => DICT[getLocale()][key])
const copy = connectionText
const lockedProviders = new Set(['loomy'])

function channelTransport(lifetime) {
  async function call(_base, _method, body, signal, timeoutMs = 180000) {
    const request = signal ? AbortSignal.any([signal, lifetime]) : lifetime
    request.throwIfAborted()
    const result = await management('/channels/rpc', body, request, { timeoutMs, acceptBusinessFailure: true })
    if (result?.ok !== false) return result
    const message = responseFailure(200, result, body.payload).message
    return { ...result, error: typeof result.error === 'string' ? message : { ...result.error, message } }
  }

  return {
    ctx: { connection: { rpc: { call } } },
    async rpc(method, payload = {}, timeout, signal) {
      const result = await call('/api', 'channel-pack', { method, payload }, signal, timeout)
      if (!result?.ok) throw responseFailure(200, result, payload)
      return result.value
    },
  }
}

function notifyChannels(summary) {
  window.dispatchEvent(new CustomEvent('ofm:channels'))
  summary.reload?.()
}

function ProviderSettings({ provider, rpc, online, summary, revision, signal, onSaving }) {
  const [account, setAccount] = React.useState('')
  const [nickname, setNickname] = React.useState('')
  const [saving, setSaving] = React.useState(false)
  const [notice, setNotice] = React.useState('')
  const [failure, setFailure] = React.useState()
  const changePending = React.useRef(false)
  const readStatus = React.useCallback(async signal => {
    const value = (await rpc('provider.status', { providers: [provider] }, undefined, signal))?.statuses?.[provider]
    if (typeof value?.closed !== 'boolean') throw new Error('CHANNEL_STATUS_UNKNOWN')
    return value
  }, [provider, rpc])
  const readAccounts = React.useCallback(async signal => {
    const value = (await rpc('account.list', { provider }, undefined, signal))?.accounts
    if (!Array.isArray(value)) throw new Error('INVALID_ACCOUNT_RESPONSE')
    return value
  }, [provider, rpc])
  const readLock = React.useCallback(async signal => {
    const value = await rpc('credits.permanentLock', { provider }, undefined, signal)
    if (typeof value?.locked !== 'boolean') throw new Error('INVALID_CREDIT_LOCK_RESPONSE')
    return value
  }, [provider, rpc])
  const status = useConnectionRead(readStatus, online)
  const accounts = useConnectionRead(readAccounts, online)
  const lockSupported = lockedProviders.has(provider)
  const lock = useConnectionRead(readLock, online && lockSupported)
  const { refresh: refreshStatus } = status
  const { refresh: refreshAccounts } = accounts
  const { refresh: refreshLock } = lock
  React.useEffect(() => {
    if (revision) void Promise.all([refreshStatus(), refreshAccounts(), refreshLock()])
  }, [revision, refreshStatus, refreshAccounts, refreshLock])

  async function save(action, refresh) {
    if (!online || changePending.current) return
    changePending.current = true
    setSaving(true)
    onSaving(true)
    setFailure(undefined)
    setNotice('')
    try {
      await action()
      if (signal.aborted) return
      notifyChannels(summary)
      setNotice(t('ct.saved'))
      await refresh()
    } catch (error) {
      if (!signal.aborted) setFailure(error)
    } finally {
      changePending.current = false
      if (!signal.aborted) { setSaving(false); onSaving(false) }
    }
  }

  const visibleStatus = accessStatus(status.error) === undefined ? status.value : undefined
  const visibleLock = accessStatus(lock.error) === undefined ? lock.value : undefined
  const availableAccounts = accessStatus(accounts.error) === undefined ? accounts.value ?? [] : []
  const lastRead = Math.max(status.lastSuccessAt ?? 0, accounts.lastSuccessAt ?? 0, lock.lastSuccessAt ?? 0) || undefined
  const selected = availableAccounts.find(row => row.id === account)
  const cannotEditAccount = !online || saving || !!accounts.error || !selected
  const resourceState = (resource, title) => resource.error ? h(ConnectionReadProblem, {
    online, error: resource.error, title,
    actions: h(Button, { variant: 'outline', busy: resource.loading, disabled: !online, onClick: resource.refresh }, t('action.retry')),
  }) : resource.loading && resource.value === undefined
    ? h(StateSlot, { kind: 'loading', scope: 'row', title: t('cb.reading') }) : null

  return h(React.Fragment, null,
    !online && h(ConnectionReadProblem, { online, lastSuccessAt: lastRead }),
    h('div', { className: 's2-channel-tool-row' },
      h('div', null,
        h('strong', null, copy('供应商状态', 'Provider status')),
        h('div', { className: 's2-connection-muted' }, visibleStatus
          ? visibleStatus.closed ? t('cb.closed') : t('chan.enabled') : copy('状态未知', 'Status unknown'))),
      h(Button, { variant: 'outline', disabled: !online || !!status.error || !status.value,
        busy: saving, onClick: () => save(() => rpc('provider.setEnabled', { provider, enabled: status.value.closed }), refreshStatus) },
      visibleStatus?.closed ? t('ct.enableProvider') : t('ct.disableProvider'))),
    resourceState(status, copy('无法读取供应商状态', 'Could not read provider status')),
    lockSupported && h(React.Fragment, null,
      h('div', { className: 's2-channel-tool-row' },
        h('div', null, h('strong', null, t('ct.lockCredits')),
          visibleLock && h('div', { className: 's2-connection-muted' }, visibleLock.windowDays ? t.format('ct.lockWindowed', { days: visibleLock.windowDays }) : t('ct.lockPlain'))),
        visibleLock && h(Switch, { checked: visibleLock.locked, 'aria-label': t('ct.lockCredits'),
          disabled: !online || !!lock.error, busy: saving,
          onCheckedChange: locked => save(() => rpc('credits.permanentLock', { provider, locked }), refreshLock) })),
      resourceState(lock, copy('无法读取积分锁定设置', 'Could not read the credit lock'))),
    h('div', { className: 's2-channel-tool-fields' },
      h(Field, { label: t('ct.account') }, props => h(Select, { ...props, value: selected ? account : '', disabled: saving || !availableAccounts.length,
        onChange: event => { setAccount(event.target.value); setNickname(availableAccounts.find(row => row.id === event.target.value)?.nickname ?? '') } },
      h('option', { value: '' }, t('ct.pickAccount')),
      availableAccounts.map(row => h('option', { value: row.id, key: row.id }, row.nickname ?? row.id)))),
      h(Field, { label: t('ct.nickname') }, props => h(Input, { ...props, value: nickname, disabled: cannotEditAccount,
        onChange: event => setNickname(event.target.value) }))),
    resourceState(accounts, copy('无法读取此供应商的账号', 'Could not read accounts for this provider')),
    h('div', { className: 's2-connection-actions' },
      h(Button, { variant: 'outline', disabled: cannotEditAccount,
        onClick: () => save(() => rpc('account.update', { accountId: account, patch: { nickname } }), refreshAccounts) }, t('ct.saveNickname')),
      h(Button, { variant: 'outline', disabled: cannotEditAccount,
        onClick: () => save(() => rpc('account.reorder', { provider, orderedIds: [account, ...availableAccounts.filter(row => row.id !== account).map(row => row.id)] }), refreshAccounts) }, t('ct.preferAccount')),
      h(Button, { variant: 'outline', disabled: cannotEditAccount,
        onClick: () => save(() => rpc('account.reset', { accountId: account }), refreshAccounts) }, t('ct.resetThrottle'))),
    failure && h(ConnectionReadProblem, { title: t('ct.rpcError'), error: failure, online }),
    h('div', { role: 'status', className: 's2-connection-muted' }, notice))
}

const maxBackupBytes = 8 * 1024 * 1024

async function parseBackupFile(file) {
  if (file.size > maxBackupBytes) return { error: 'size' }
  try {
    const payload = JSON.parse(await file.text())
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? { payload } : { error: 'format' }
  } catch {
    return { error: 'format' }
  }
}

function ChannelBackup({ rpc, online, signal, onImported }) {
  const input = React.useRef(null)
  const trigger = React.useRef(null)
  const candidate = React.useRef(null)
  const pending = React.useRef(false)
  const [open, setOpen] = React.useState(false)
  const [busy, setBusy] = React.useState('')
  const [failure, setFailure] = React.useState()
  const [notice, setNotice] = React.useState('')
  const invalidFile = React.useRef(false)

  function dismiss() {
    candidate.current = null
    setOpen(false)
  }

  async function choose(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !online || pending.current) return
    pending.current = true
    setBusy('read')
    setFailure(undefined)
    setNotice('')
    invalidFile.current = false
    try {
      const value = await parseBackupFile(file)
      if (signal.aborted) return
      if (value.error) {
        invalidFile.current = true
        setFailure(value.error)
      } else {
        candidate.current = value.payload
        setOpen(true)
      }
    } finally {
      pending.current = false
      if (!signal.aborted) setBusy('')
    }
  }

  async function run(operation) {
    if (!online || pending.current) return
    pending.current = true
    setBusy(operation)
    setNotice('')
    setFailure(undefined)
    invalidFile.current = false
    try {
      if (operation === 'import') {
        const payload = candidate.current
        dismiss()
        if (!payload) return
        await rpc('backup.import', { payload })
        if (signal.aborted) return
        onImported()
        setNotice(copy('备份已合并。', 'Backup merged.'))
      } else {
        const value = await rpc('backup.export')
        if (signal.aborted) return
        const blob = new Blob([JSON.stringify(value.payload, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = 'ofm-channels-' + new Date().toISOString().slice(0, 10) + '.json'
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 60000)
        setNotice(copy('已发起备份下载。', 'Backup download started.'))
      }
    } catch (error) {
      if (!signal.aborted) setFailure(error)
    } finally {
      pending.current = false
      if (!signal.aborted) setBusy('')
    }
  }

  return h(FieldGroup, { label: copy('账号备份', 'Account backup'), description: t('ct.backupNote') },
    h('div', { className: 's2-connection-actions' },
      h(Button, { variant: 'outline', busy: busy === 'export', disabled: !online || (busy !== '' && busy !== 'export'), onClick: () => run('export') }, t('ct.exportBackup')),
      h(Button, { ref: trigger, variant: 'outline', busy: busy === 'read' || busy === 'import', disabled: !online || busy === 'export', onClick: () => input.current?.click() }, t('ct.importBackup')),
      h('input', { ref: input, type: 'file', hidden: true, accept: '.json,application/json', onChange: choose })),
    failure && h(ConnectionReadProblem, {
      online, error: failure, title: copy('无法处理备份', 'Could not process the backup'),
      detail: failure === 'size' ? copy('备份文件不能超过 8 MiB。', 'The backup cannot exceed 8 MiB.')
        : invalidFile.current ? copy('请选择内容有效的 JSON 备份文件。', 'Choose a backup file containing a valid JSON object.')
          : copy('请确认文件使用支持的备份格式，或检查本机服务后重试。', 'Check the backup format or local service, then try again.'),
    }),
    h('div', { role: 'status', className: 's2-connection-muted' }, notice),
    h(Dialog, { open, onClose: dismiss, title: copy('合并账号备份？', 'Merge account backup?'), restoreFocus: () => trigger.current,
      className: 's2-backup-dialog', footer: h('div', { className: 's2-backup-actions' },
        h(Button, { variant: 'outline', onClick: dismiss }, copy('取消', 'Cancel')),
        h(Button, { disabled: !online, onClick: () => run('import') }, copy('合并备份', 'Merge backup'))) },
    h('p', { className: 's2-backup-copy' }, copy(
      '账号、模型开关和积分锁定设置会按备份规则合并到当前工作区。请确认文件来自你信任的位置。',
      'Accounts, model switches and credit-lock settings will merge into this workspace under the existing backup rules. Confirm that you trust the file.'))))
}

function ChannelTools({ summary, rpc, online, signal }) {
  const [provider, setProvider] = React.useState('lobsterai')
  const [revision, setRevision] = React.useState(0)
  const [saving, setSaving] = React.useState(false)
  return h('section', { className: 's2-channel-tools', 'aria-label': t('ct.toolsHeading') },
    h(FieldGroup, { label: t('ct.toolsHeading') },
      h(Field, { label: t('ct.provider') }, props => h(Select, { ...props, value: provider, disabled: saving, onChange: event => setProvider(event.target.value) },
        CHANNEL_PROVIDERS.map(row => h('option', { value: row.id, key: row.id }, providerText(row, 'name'))))),
      h(ProviderSettings, { key: provider, provider, rpc, online, summary, revision, signal, onSaving: setSaving })),
    h(ChannelBackup, { rpc, online, signal, onImported: () => {
      notifyChannels(summary)
      setRevision(value => value + 1)
    } }))
}

function ChannelTab({ page, summary, online }) {
  const [lifetime] = React.useState(() => new AbortController())
  const { signal } = lifetime
  React.useEffect(() => () => lifetime.abort(), [lifetime])
  const { ctx, rpc } = React.useMemo(() => channelTransport(signal), [signal])
  if (page === 'accounts') return h(ChannelBrowser, { rpc, summary, online })
  if (page === 'tools') return h(ChannelTools, { rpc, summary, online, signal })
  const ReadingTab = page === 'ledger' ? LedgerPage : LogsPage
  return h(ReadingTab, { t, ctx, summary })
}

function ChannelConsole({ summary }) {
  const [page, setPage] = React.useState('accounts')
  const online = useConnectionOnline()
  const options = ['accounts', 'ledger', 'logs', 'tools'].map((id, index) => ({
    id, label: t(['ct.tabAccounts', 'ct.tabLedger', 'ct.tabLogs', 'ct.tabTools'][index]),
  }))
  return h('section', { className: 's2-channel-console' },
    h(PageHeader, { title: copy('账号渠道', 'Account channels'), description: t('ct.sub') }),
    h(Tabs, { label: t('ct.tabsAria'), options, value: page, onChange: setPage, children: id => h(ChannelTab, { page: id, summary, online }) }))
}

// The shared hook only reports completion through a translated string. Keep
// that signal independent of language and leave the account to the status GET.
const eacCompleted = 'eac.done'
const eacT = Object.assign(key => {
  if (key === eacCompleted) return eacCompleted
  // The shared flow interpolates unlocalized upstream reasons. The management
  // read below owns status classification. Action feedback uses public copy.
  if (key === 'eac.startFailed') return copy('无法完成授权操作。请核验当前状态后再试。', 'Could not complete the authorization action. Check the current status before trying again.')
  if (key === 'eac.pollFailed') return copy('暂时无法领取授权，正在自动重试。', 'Could not collect authorization. Retrying automatically.')
  return t(key)
}, { get locale() { return getLocale() }, format: t.format })

function normalizeEacAuth(value) {
  if (typeof value?.available !== 'boolean' || typeof value.authorized !== 'boolean'
    || (value.unverified !== undefined && typeof value.unverified !== 'boolean')) throw new Error('INVALID_EAC_STATUS')
  if ([null, 'direct', 'worker'].includes(value.mode)) return value
  // A worker status request that overlaps the service's logout can receive
  // the signed-out cache, which has no mode. Only that shape is compatible.
  if (!Object.hasOwn(value, 'mode') && !value.authorized && value.local === false
    && value.login === '' && !value.unverified) return { ...value, mode: value.available ? 'worker' : null }
  throw new Error('INVALID_EAC_STATUS')
}

async function readEacPool(signal) {
  const value = await management('/eac/pool', undefined, signal, { timeoutMs: 25000 })
  if (!validPoolResponse(value)) throw new Error('INVALID_EAC_POOL')
  return value
}

function validPoolResponse(value) {
  return value?.ok === true && Number.isFinite(value.inflight) && value.inflight >= 0
}

function poolValues(pool) {
  const valid = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
  const inflight = valid(pool.inflight)
  const active = valid(pool.active24h)
  const capacity = valid(pool.pool)
  const ratio = capacity > 0 && active !== null ? active / capacity * 100 : null
  return { inflight, active, capacity, percent: ratio !== null && Number.isFinite(ratio) ? Math.round(ratio) : null }
}

function EacPool({ online }) {
  const pool = useConnectionRead(readEacPool, online, 30000)
  const allowed = accessStatus(pool.error) === undefined
  const data = pool.value && allowed ? poolValues(pool.value) : undefined
  const level = data && poolReading(pool.value).level
  const unknown = t('eac.poolUnknown')
  const format = new Intl.NumberFormat(numLocale())
  const number = value => value === null ? unknown : format.format(value)
  const retry = h(Button, { variant: 'outline', busy: pool.loading, disabled: !online, onClick: pool.refresh }, t('action.retry'))
  return h('section', { className: 's2-eac-group s2-eac-pool', 'aria-labelledby': 's2-eac-pool-title' },
    h('h2', { id: 's2-eac-pool-title' }, copy('协付资源池', 'Co-paid resource pool')),
    pool.loading && !data && !pool.error && h(StateSlot, { kind: 'loading', scope: 'row', title: t('eac.poolLoading') }),
    !online && allowed && h(InlineNotice, { tone: 'warning', role: 'status', 'data-state': 'offline' }, data
      ? copy('当前离线，显示缓存读数。联网后会重新读取。', 'Offline. Showing cached readings until you reconnect.')
      : copy('当前离线，尚无资源池缓存。', 'Offline. No cached pool readings are available.')),
    pool.error && (online || !allowed) && (pool.error.status === 404
      ? h(StateSlot, { kind: 'empty', scope: 'row', title: t('eac.poolUnavailable'), actions: retry })
      : h(ConnectionReadProblem, { online, error: pool.error,
        title: copy('资源池读取失败', 'Could not read the resource pool'),
        detail: data ? copy('保留控制台最后读到的资源池数据。', 'Keeping the last pool data read by the console.') : undefined,
        actions: retry })),
    data && h(React.Fragment, null,
      h('dl', { className: 's2-eac-readings' }, [
        [copy('当前并发请求', 'Concurrent requests'), data.inflight],
        [copy('24 小时活跃', 'Active in 24 hours'), data.active],
        [copy('资源池容量', 'Pool capacity'), data.capacity],
      ].map(([label, value]) => h('div', { key: label }, h('dt', null, label), h('dd', null, number(value))))),
      data.percent !== null && h('div', { className: 's2-eac-capacity' },
        h('div', null, h('span', null, copy('活跃量 / 容量', 'Active / capacity')), h('strong', null, number(data.percent) + '%')),
        h('div', { className: 's2-eac-meter', 'aria-hidden': 'true' },
          h('span', { style: { transform: 'scaleX(' + Math.min(data.percent, 100) / 100 + ')' } })),
        data.percent > 100 && h('div', { className: 's2-eac-over' }, copy('活跃量已超过容量。', 'Active users exceed capacity.'))),
      (level === 'over' || level === 'busy') && h('div', { className: 's2-eac-over' }, level === 'over'
        ? copy('资源池当前负载偏高。', 'The pool is under high load.') : copy('资源池当前繁忙。', 'The pool is currently busy.')),
      data.capacity !== null && h('p', { className: 's2-connection-muted' }, capacityText(pool.value, t)),
      h('p', { className: 's2-connection-muted' }, copy('控制台最后读取', 'Last read by the console'), ' ',
        h('time', { dateTime: new Date(pool.lastSuccessAt).toISOString() }, new Date(pool.lastSuccessAt).toLocaleString(numLocale(), { dateStyle: 'medium', timeStyle: 'short' })))))
}

// Only retire the record that belongs to the cancellation receipt being applied.
function retireEacPending(getStorage, link) {
  let storage, saved
  try {
    storage = getStorage()
    saved = JSON.parse(storage.getItem(eacPendingKey))
  } catch {
    // With blocked or unreadable storage, the hook only has local state.
    return true
  }
  if (saved === null) return true
  if (saved.link !== link) return false
  try {
    storage.removeItem(eacPendingKey)
    return true
  } catch {
    // Keep polling if an otherwise readable record could not be removed.
    return false
  }
}

function EacAuthorization({ summary, online, auth, history, onAuth, onPollForbidden, onLogout, onFinished, onStart, onNotice, loginTrigger }) {
  const denied = accessStatus(auth.error) !== undefined
  const login = useEacLogin({ t: eacT, summary, onAuth, request: management, canPoll: online && !denied, onPollForbidden })
  const [cancelError, setCancelError] = React.useState(false)
  const cancellation = React.useRef(null)
  const pendingRef = React.useRef(null)
  pendingRef.current = login.pending
  React.useLayoutEffect(() => () => cancellation.current?.request?.abort(), [])

  const { value, refresh } = auth
  const unverified = value?.unverified === true
  const pending = login.pending !== null
  const confirmedWorker = online && !auth.error && !unverified && value?.available === true && value.mode === 'worker'
  const pendingView = !denied && pending
  const [dismissedCompletion, setDismissedCompletion] = React.useState(false)

  const startAuthorization = event => {
    loginTrigger.current = event.currentTarget
    setCancelError(false)
    setDismissedCompletion(false)
    onStart()
    return login.login()
  }
  const logout = () => {
    cancellation.current?.request?.abort()
    cancellation.current = null
    setCancelError(false)
    setDismissedCompletion(true)
    onStart()
    onLogout()
    return login.logout()
  }

  async function cancelAuthorization(event) {
    if (!online || !login.pending || login.busy || cancellation.current?.request) return
    const { link } = login.pending
    const request = new AbortController()
    const epoch = sessionGeneration()
    const attempt = { link, request, trigger: event.currentTarget }
    cancellation.current = attempt
    setCancelError(false)
    const current = () => !request.signal.aborted && epoch === sessionGeneration()
      && cancellation.current === attempt && pendingRef.current?.link === link
    try {
      const receipt = await management('/eac/login/cancel?link=' + encodeURIComponent(link), {}, request.signal)
      if (!current()) return
      const completed = receipt?.status === 'ok'
      if (!completed && receipt?.ok !== true) throw new Error('EAC_CANCEL_UNCONFIRMED')
      if (retireEacPending(() => window.sessionStorage, link)) {
        cancellation.current = null
        onFinished(completed ? 'completed' : 'cancelled', attempt, true)
      }
    } catch {
      // The shared collector is still active. Never re-save a captured link.
      if (current()) setCancelError(true)
    } finally {
      if (cancellation.current === attempt) attempt.request = null
    }
  }

  React.useLayoutEffect(() => {
    const attempt = cancellation.current
    if (!attempt || login.pending?.link === attempt.link) return
    attempt.request?.abort()
    cancellation.current = null
    setCancelError(false)
    if (pending) return
    const outcome = login.notice === eacCompleted ? 'completed' : login.notice === '' ? 'cancelled' : null
    onFinished(outcome, attempt, false)
  }, [login.pending, login.notice, pending, onFinished])

  let notice = login.notice
  if (notice === eacCompleted) notice = !dismissedCompletion && confirmedWorker && value.authorized
    ? copy('协付授权成功。', 'Co-paid access authorized.') : ''
  if (cancelError && pending) notice = t('eac.cancelFailed')
  if (denied) notice = ''
  React.useLayoutEffect(() => { onNotice(notice) }, [onNotice, notice])

  const recheck = h(Button, { variant: 'outline', busy: auth.loading, disabled: !online || login.busy, onClick: refresh }, t('eac.recheck'))
  const retry = h(Button, { variant: 'outline', busy: auth.loading, disabled: !online, onClick: refresh }, t('action.retry'))
  return h(React.Fragment, null,
    auth.loading && !value && !auth.error && h(StateSlot, { kind: 'loading', scope: 'row', title: copy('正在核验协付授权', 'Checking authorization') }),
    (!online || auth.error) && h(ConnectionReadProblem, { online, error: auth.error,
      title: copy('无法查询协付授权', 'Could not query authorization'), actions: denied ? recheck : retry,
      lastSuccessAt: history?.at }),
    !online && !denied && history && h('div', { className: 's2-connection-muted' },
      copy('上次核验（历史）', 'Last verified status (historical)'), ' · ', history.available === false
        ? copy('未开通', 'Unavailable') : t(history.authorized ? 'eac.pillOk' : 'eac.pillLocked')),
    online && !auth.error && value?.available === false && h(StateSlot, { kind: 'empty', scope: 'row', title: t('eac.noLane'), actions: recheck }),
    online && !auth.error && value?.available && value.mode === 'direct' && h('div', { className: 's2-connection-actions' },
      h(Badge, { tone: 'success' }, t('eac.pillOk')),
      h('span', null, copy('协付渠道已由本机配置接通。', 'Co-paid access is configured on this device.')), recheck),
    online && !auth.error && unverified && h(StateSlot, { kind: 'error', scope: 'row',
      title: copy('协付授权尚未核实', 'Authorization could not be verified'),
      detail: value.local === true
        ? copy('本机保存了授权，但协付服务暂时无法确认。', 'Authorization is saved locally, but the service could not confirm it.')
        : copy('协付服务暂时无法核验授权。', 'The service could not verify authorization.'),
      actions: h('div', { className: 's2-connection-actions' }, recheck, value.local === true && !pending
        ? h(Button, { variant: 'outline', busy: login.busy, onClick: logout }, t('eac.logout')) : null) }),
    (confirmedWorker || pendingView) && h('div', { className: 's2-eac-auth-controls',
      'data-unconfirmed': !confirmedWorker || undefined },
      h(EacAuth, { t: eacT, auth: confirmedWorker ? value : { available: true, authorized: false },
        eacLogin: { ...login, login: startAuthorization, cancel: cancelAuthorization, logout, notice: '', refresh, busy: login.busy || !online } }),
      confirmedWorker && !value.authorized && h('div', { className: 's2-connection-actions' }, recheck)))
}

function EacPage({ summary }) {
  const online = useConnectionOnline()
  const lastVerified = React.useRef(null)
  const [pollForbidden, setPollForbidden] = React.useState(null)
  const readAuth = React.useCallback(async signal => {
    const epoch = sessionGeneration()
    try {
      const value = normalizeEacAuth(await management('/eac/status', undefined, signal, { timeoutMs: 22000 }))
      signal.throwIfAborted()
      if (epoch === sessionGeneration() && !value.unverified) {
        lastVerified.current = { at: Date.now(), epoch, available: value.available, authorized: value.authorized }
        setPollForbidden(null)
      }
      return value
    } catch (error) {
      if (!signal.aborted && accessStatus(error) !== undefined) lastVerified.current = null
      throw error
    }
  }, [])
  const auth = useConnectionRead(readAuth, online)
  const { value, refresh, cancel: cancelAuthRead } = auth
  const authError = accessStatus(auth.error) === 401 ? auth.error : pollForbidden ?? auth.error
  const history = accessStatus(authError) === undefined && lastVerified.current?.epoch === sessionGeneration()
    ? lastVerified.current : null
  const [flow, setFlow] = React.useState(0)
  const [receipt, setReceipt] = React.useState(null)
  const [hookNotice, setHookNotice] = React.useState('')
  const authSection = React.useRef(null)
  const loginTrigger = React.useRef(null)
  const focusReturn = React.useRef(null)
  // Only the management GET can distinguish session, service and business states.
  const onAuth = React.useCallback(() => {
    cancelAuthRead()
    void refresh()
  }, [cancelAuthRead, refresh])
  const onPollForbidden = React.useCallback(error => {
    cancelAuthRead()
    lastVerified.current = null
    setPollForbidden(error)
    setReceipt(null)
  }, [cancelAuthRead])
  const onStart = React.useCallback(() => setReceipt(null), [])
  const onLogout = React.useCallback(() => {
    // A recheck issued before logout cannot publish its response in this view.
    lastVerified.current = null
    cancelAuthRead()
  }, [cancelAuthRead])
  const onFinished = React.useCallback((outcome, attempt, retire) => {
    focusReturn.current = { trigger: attempt.trigger, outcome, lastStatus: value }
    setReceipt({ outcome })
    if (!retire) return
    setHookNotice('')
    setFlow(previous => previous + 1)
    if (outcome === 'completed') {
      onAuth()
      summary.reload?.()
    }
  }, [onAuth, summary.reload, value])

  React.useLayoutEffect(() => {
    const attempt = focusReturn.current
    if (!attempt) return
    if (attempt.outcome === 'completed' && online && !authError && value === attempt.lastStatus && !value?.authorized) return
    focusReturn.current = null
    if (document.activeElement !== document.body && document.activeElement !== attempt.trigger) return
    const section = authSection.current
    const start = section.querySelector('.s2-eac-auth-controls button.ofm_btn.primary')
    const target = [loginTrigger.current, start, ...section.querySelectorAll('button'), section.querySelector('h2')]
      .find(visibleFocusTarget)
    if (target) {
      target.focus({ preventScroll: true })
      revealFocusTarget(target)
    }
  }, [authError, online, receipt, value])

  let notice = hookNotice
  if (!notice && receipt?.outcome === 'cancelled') notice = copy('已取消此次授权。', 'Authorization cancelled.')
  if (!notice && receipt?.outcome === 'completed' && online && !authError && !value?.unverified && value?.authorized) {
    notice = copy('协付授权成功。', 'Co-paid access authorized.')
  }
  if (accessStatus(authError) !== undefined) notice = ''
  return h('section', { className: 's2-eac' },
    h(PageHeader, { title: t('nav.eac'), description: t('eac.sub') }),
    h('div', { className: 's2-eac-layout' },
      h('section', { ref: authSection, className: 's2-eac-group s2-eac-auth', 'aria-labelledby': 's2-eac-auth-title' },
        h('h2', { id: 's2-eac-auth-title', tabIndex: -1 }, copy('渠道授权', 'Channel authorization')),
        h(EacAuthorization, { key: flow, summary, online, auth: { ...auth, error: authError }, history, onAuth, onPollForbidden,
          onLogout, onFinished, onStart, onNotice: setHookNotice, loginTrigger }),
        h('p', { className: notice ? 's2-eac-notice' : 'ui-sr-only', role: 'status', 'aria-atomic': true }, notice)),
      h(EacPool, { online })))
}

let root
export function show(kind, summary) {
  if (!root) root = createRoot(document.getElementById('channel-root'))
  root.render(h(React.Fragment, null,
    h('style', null, connectionStyles),
    h(kind === 'eac' ? EacPage : ChannelConsole, { summary })))
}

export function hide() {
  if (root) { root.unmount(); root = undefined }
}


/* These two lazy routes and their confirmation dialog share the connection styles. */
const connectionStyles = `
.s2-channel-console, .s2-eac { min-inline-size: 0; font: var(--type-body); }
/* Isolate text rasterization on Windows without changing the control's hit box or focus ring. */
:is(.s2-channel-console, .s2-eac) .ui-button-content,
.s2-eac-auth-controls .ofm_btn {
  isolation: isolate;
  transform: translateZ(0);
}
.s2-channel-console .s2-connection-muted, .s2-eac .s2-connection-muted {
  color: var(--fg-2); font: var(--type-compact); overflow-wrap: anywhere;
}
.s2-channel-console .ui-tabs-bar { margin-block-end: var(--s-5); }
.s2-channel-console .ui-tabs-bar [role="tablist"] { flex-wrap: wrap; }
.s2-channel-console .ui-tabs-bar [role="tab"] { min-block-size: var(--target); white-space: normal; }
.s2-channel-console [role="tabpanel"] { min-inline-size: 0; }
.s2-channel-console .s2-channel-band {
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(14rem, 1fr);
  align-items: start; margin-block: var(--s-3) var(--s-5);
  background: var(--bg-1); border: 1px solid var(--line-2); border-radius: var(--r-lg);
}
.s2-channel-console .s2-channel-totals {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); margin: 0;
}
.s2-channel-console .s2-channel-totals > div { padding: var(--s-3) var(--s-4); min-inline-size: 0; }
.s2-channel-console .s2-channel-totals > div + div { border-inline-start: 1px solid var(--line-1); }
.s2-channel-console .s2-channel-totals dt { color: var(--fg-2); font: var(--type-label); }
.s2-channel-console .s2-channel-totals dd { margin: 0; color: var(--fg-0); font: var(--type-h2); font-variant-numeric: tabular-nums; }
.s2-channel-console .s2-channel-totals small { color: var(--fg-2); font: var(--type-compact); }
.s2-channel-console .s2-checkin {
  align-self: stretch; min-inline-size: 0; border-inline-start: 1px solid var(--line-1);
  padding: var(--s-3) var(--s-4);
}
.s2-channel-console .s2-checkin-control {
  display: grid; min-block-size: var(--target); grid-template-columns: minmax(0, 1fr) auto;
  align-items: center; gap: var(--s-3);
}
.s2-channel-console .s2-checkin-control strong { color: var(--fg-0); font: var(--type-h3); }
.s2-channel-console .s2-checkin-actions { display: flex; align-items: center; gap: var(--s-2); }
.s2-channel-console .s2-checkin-control .s2-connection-muted { min-block-size: calc(2 * 20px); }
.s2-channel-read-button.ui-button {
  inline-size: 6rem; block-size: var(--target); min-block-size: var(--target); padding-inline: var(--s-2);
}
.s2-channel-read-button .ui-button-content { white-space: nowrap; }
.s2-directory-read-slot {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center;
  gap: var(--s-3); padding-block: var(--s-2); border-block-end: 1px solid var(--line-1);
}
.s2-directory-read-slot strong, .s2-detail-read-slot strong { font: var(--type-label); }
.s2-directory-read-message {
  margin: 0; line-height: 20px !important; block-size: 40px; overflow: hidden;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
}
.s2-detail-read-slots {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--s-3); border-block-end: 1px solid var(--line-1);
}
.s2-detail-read-slot {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center;
  gap: var(--s-1); min-block-size: var(--target); padding-block: var(--s-2);
}
.s2-detail-read-slot .s2-channel-read-button.ui-button { inline-size: 4.25rem; padding-inline: var(--s-1); }
.s2-provider-detail .s2-detail-read-message {
  block-size: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}

.s2-channel-console .s2-channel-toolbar {
  display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-2) var(--s-3);
  margin-block-end: var(--s-3);
}
.s2-channel-console .s2-channel-result { margin-inline-start: auto; }
.s2-channel-console .s2-channel-search { position: relative; flex: 1 1 13rem; max-inline-size: 22rem; }
.s2-channel-console .s2-channel-search svg {
  position: absolute; inset-inline-start: var(--s-3); inset-block-start: calc((var(--target) - 16px) / 2);
  pointer-events: none; color: var(--fg-2);
}
#channel-root .s2-channel-console .s2-channel-search .ui-input {
  inline-size: 100%; min-block-size: var(--target); padding-inline-start: calc(var(--s-3) + 24px);
  background: var(--bg-2); font: var(--type-body);
}
.s2-channel-console .s2-channel-toolbar [role="group"] { flex-wrap: wrap; max-inline-size: 100%; }
.s2-channel-console .s2-channel-toolbar button:disabled .ui-button-content {
  color: color-mix(in srgb, var(--fg-2) 76%, var(--fg-0));
}
.s2-channel-console .s2-channel-rows {
  padding: var(--s-1); background: var(--bg-1); border: 1px solid var(--line-2); border-radius: var(--r-lg);
}
.s2-channel-console .s2-channel-row.ui-button {
  min-block-size: 58px; border-radius: var(--r-sm); padding-block: var(--s-2);
}
.s2-channel-console .s2-channel-row:last-child { border-block-end-color: transparent; }
.s2-channel-console .s2-channel-row > .ui-button-content {
  display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, .95fr); gap: var(--s-2) var(--s-3);
}
.s2-channel-console .s2-channel-row .ui-list-detail-row-copy { gap: var(--s-1); white-space: normal; overflow-wrap: anywhere; }
.s2-channel-console .s2-channel-row .ui-list-detail-row-meta {
  display: flex; flex-wrap: wrap; gap: var(--s-1) var(--s-3);
}
.s2-channel-console .s2-channel-row .ui-list-detail-row-status {
  display: flex; align-items: center; justify-content: flex-end; gap: var(--s-2); flex-wrap: wrap;
}
.s2-channel-console .s2-channel-row-action {
  display: inline-flex; align-items: center; gap: var(--s-1); color: var(--accent); font: var(--type-label);
}
.s2-channel-console .s2-channel-layout[data-layout="desktop"][data-has-detail] {
  grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
}
.s2-channel-console .s2-channel-layout[data-layout="desktop"] .ui-detail-dialog[data-detail-presentation="inline"][open] {
  position: sticky; inset-block-start: calc(var(--target) + var(--s-6));
  max-block-size: calc(100dvh - var(--target) - var(--s-7)); overflow: auto;
}
.s2-provider-detail { display: grid; gap: var(--s-3); min-inline-size: 0; font: var(--type-body); color: var(--fg-0); }
.s2-provider-detail p { margin: 0; }
.s2-provider-detail .s2-connection-muted { color: var(--fg-2); font: var(--type-compact); overflow-wrap: anywhere; }
.s2-provider-detail .s2-provider-status {
  display: flex; align-items: center; justify-content: space-between; gap: var(--s-2);
  min-block-size: 68px; padding-block: var(--s-2); border-block: 1px solid var(--line-1);
}
.s2-provider-detail .s2-provider-status > * { min-inline-size: 0; }
.s2-provider-detail .s2-provider-counts { display: flex; flex-wrap: wrap; gap: var(--s-2) var(--s-5); margin: 0; }
.s2-provider-detail .s2-provider-counts > div { display: flex; align-items: baseline; gap: var(--s-2); }
.s2-provider-detail .s2-provider-counts dt { color: var(--fg-2); font: var(--type-compact); }
.s2-provider-detail .s2-provider-counts dd { margin: 0; font: var(--type-h3); font-variant-numeric: tabular-nums; }
.s2-provider-detail .s2-provider-actions { min-inline-size: 0; border: 0; padding: 0; margin: 0; }
.s2-provider-detail .ofm_chan {
  padding: var(--s-1); border: 0; border-radius: 0; background: transparent; box-shadow: none; min-inline-size: 0;
}
.s2-provider-detail .ofm_chan:hover { transform: none; border-color: transparent; box-shadow: none; }
.s2-provider-detail .ofm_chan::before, .s2-provider-detail .ofm_chanhead,
.s2-provider-detail .ofm_chanmeta > span:nth-child(-n+2) { display: none; }
.s2-provider-detail :is(.ofm_chanacts, .ofm_chanmeta, .ofm_acctacts, .ofm_row) { flex-wrap: wrap; gap: var(--s-2); }
.s2-provider-detail :is(.ofm_chanfold, .ofm_acct, .ofm_chan, .ofm_note) { overflow-wrap: anywhere; }
.s2-provider-detail .ofm_note { color: var(--fg-2); font: var(--type-compact); }
.s2-provider-detail :is(button, a[href], input, select),
.s2-eac .s2-eac-auth-controls :is(button, a[href]) {
  min-block-size: var(--target); min-inline-size: var(--target);
}
.s2-provider-detail :is(button, a[href], input, select):focus-visible,
.s2-eac .s2-eac-auth-controls :is(button, a[href]):focus-visible {
  outline: 2px solid var(--accent); outline-offset: 2px;
}
.s2-channel-console .s2-channel-tools { display: grid; gap: var(--s-6); max-inline-size: var(--form-measure); }
.s2-channel-console .s2-channel-tools .ui-field-group { padding-block: var(--s-3); border-block-end: 1px solid var(--line-1); }
.s2-channel-console .s2-channel-tool-row {
  display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap;
  gap: var(--s-2); padding-block: var(--s-2); border-block-end: 1px solid var(--line-1);
}
.s2-channel-console .s2-channel-tool-fields { display: grid; gap: var(--s-3); grid-template-columns: repeat(2, minmax(0, 1fr)); }
.s2-channel-console .s2-channel-tool-fields > * { min-inline-size: 0; }
.s2-channel-console .s2-connection-actions, .s2-eac .s2-connection-actions, .s2-backup-dialog .s2-backup-actions {
  display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-2);
}
.s2-backup-dialog :is(.s2-backup-copy, .s2-backup-actions) { margin: 0; padding: var(--s-4) var(--s-5); }
.s2-backup-dialog .s2-backup-copy { color: var(--fg-1); font: var(--type-body); }
.s2-backup-dialog .s2-backup-actions { justify-content: flex-end; border-block-start: 1px solid var(--line-1); }
.s2-eac .s2-eac-layout { display: grid; align-items: start; gap: var(--s-5); max-inline-size: 76rem; }
.s2-eac .s2-eac-group {
  display: grid; gap: var(--s-3); min-inline-size: 0; padding: var(--s-4);
  background: var(--bg-1); border: 1px solid var(--line-2); border-radius: var(--r-lg);
}
.s2-eac .s2-eac-group h2 { margin: 0; font: var(--type-h2); }
.s2-eac .s2-eac-group p { margin: 0; }
.s2-eac .s2-eac-auth-controls { display: grid; gap: var(--s-2); min-inline-size: 0; }
.s2-eac .s2-eac-auth-controls .ofm_row { padding: 0; border: 0; flex-wrap: wrap; }
.s2-eac .s2-eac-auth-controls .ofm_note { max-inline-size: 54ch; }
.s2-eac .s2-eac-auth-controls .ofm_starbtn { border-radius: var(--r-2); }
.s2-eac .ui-state-slot:is([data-state="loading"], [data-state="empty"]) .ui-inline-notice {
  padding: var(--s-1) 0; border: 0; background: transparent;
}
.s2-eac .s2-eac-auth-controls[data-unconfirmed] > :is(.ofm_row, .ofm_note) { display: none; }
.s2-eac .s2-eac-auth-controls :is(.ofm_callout, .ofm_callout > div > div) { min-inline-size: 0; flex-wrap: wrap; }
.s2-eac .s2-eac-auth-controls :is(.ofm_pill, .ofm_note, .ofm_starbtn, .ofm_callout) {
  font: var(--type-compact); overflow-wrap: anywhere;
}
.s2-eac .s2-eac-auth-controls .ofm_callout a { display: inline-flex; align-items: center; }
.s2-eac .s2-eac-notice {
  color: var(--fg-1); font: var(--type-compact); padding: var(--s-3);
  background: var(--bg-2); border-radius: var(--r-sm); overflow-wrap: anywhere;
}
.s2-eac .s2-eac-readings { margin: 0; font-variant-numeric: tabular-nums; }
.s2-eac .s2-eac-readings > div, .s2-eac .s2-eac-capacity > div:first-child {
  display: flex; align-items: baseline; justify-content: space-between; gap: var(--s-2); flex-wrap: wrap;
}
.s2-eac .s2-eac-readings > div { min-block-size: var(--target); align-items: center; border-block-end: 1px solid var(--line-1); }
.s2-eac .s2-eac-readings dt, .s2-eac .s2-eac-capacity span { color: var(--fg-2); font: var(--type-compact); }
.s2-eac .s2-eac-readings dd { margin: 0; color: var(--fg-0); font: var(--type-h3); }
.s2-eac :is(.s2-eac-readings dd, .s2-eac-capacity strong) { font-variant-numeric: tabular-nums; }
.s2-eac .s2-eac-meter { block-size: var(--s-1); margin-block: var(--s-2); border-radius: var(--r-sm); background: var(--bg-4); }
.s2-eac .s2-eac-meter > span { display: block; block-size: 100%; border-radius: inherit; transform-origin: left; background: var(--accent); }
.s2-eac .s2-eac-over { color: var(--warn); font: var(--type-compact); }
@media (min-width: 960px) {
  .s2-eac .s2-eac-layout { grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); }
}
@media (min-width: 720px) and (max-width: 959px) {
  .s2-eac .s2-eac-layout { max-inline-size: 42rem; }
}
@media (max-width: 719px) {
  :is(.s2-channel-console, .s2-eac) > .ui-page-header { margin-block-end: var(--s-3); }
  .s2-channel-console .ui-tabs-bar { margin-block-end: var(--s-3); }
  .s2-channel-console .ui-tabs-bar [role="tablist"] {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) repeat(2, minmax(0, .85fr)) minmax(0, 1.15fr);
    inline-size: 100%;
  }
  .s2-channel-console .ui-tabs-bar [role="tab"] { padding-inline: var(--s-1); font: var(--type-compact); }
  .s2-channel-console .ui-tabs-bar [role="tab"]:lang(zh) { white-space: nowrap; }
  .s2-channel-console .s2-directory-read-slot {
    padding-block: 0;
    margin-block-end: var(--s-2);
    min-block-size: var(--target);
  }
  .s2-channel-console .s2-directory-read-slot:not([data-problem]) strong { display: none; }
  .s2-channel-console .s2-channel-band {
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    margin-block: 0 var(--s-3);
  }
  .s2-channel-console .s2-channel-totals > div { padding: var(--s-2); }
  .s2-channel-console .s2-channel-totals dd { font: var(--type-h3); white-space: nowrap; }
  .s2-channel-console .s2-channel-totals dd small { font: var(--type-label); }
  .s2-channel-console .s2-checkin { padding: var(--s-2); }
  .s2-channel-console .s2-checkin-control { gap: var(--s-1); }
  .s2-channel-console .s2-checkin-control strong { font: var(--type-label); }
  .s2-channel-console .s2-checkin-control .s2-connection-muted { min-block-size: 18px; font: var(--type-label); }
  .s2-channel-console .s2-checkin-actions { justify-content: flex-end; flex-wrap: wrap; }
  .s2-channel-console:has(.s2-channel-layout[data-layout="compact"][data-has-detail]) .s2-channel-overview { display: none; }
  .s2-channel-console .s2-channel-empty .ui-inline-notice { flex-wrap: wrap; }
  .s2-channel-console .s2-channel-toolbar { margin-block-end: var(--s-2); }
  .s2-channel-console .s2-channel-row.ui-button { padding-block: var(--s-1); }
  .s2-eac .s2-eac-layout, .s2-eac .s2-eac-group { gap: var(--s-2); }
  .s2-eac .s2-eac-group { padding: var(--s-3); }
  .s2-eac .s2-eac-readings > div { min-block-size: var(--s-6); }
  .s2-eac .ui-state-slot .ui-inline-notice { flex-wrap: wrap; }
  .s2-eac .ui-state-slot .ui-inline-message { flex-basis: 100%; }
  .s2-channel-console .s2-channel-toolbar { display: grid; grid-template-columns: minmax(0, 1fr) auto; }
  .s2-channel-console .s2-channel-search { grid-column: 1; grid-row: 1; max-inline-size: none; }
  .s2-channel-console .s2-channel-toolbar > .s2-connection-muted { grid-column: 2; grid-row: 1; }
  .s2-channel-console .s2-channel-toolbar > [role="group"] {
    display: grid; grid-column: 1 / -1; grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .s2-channel-console .s2-channel-toolbar > [role="group"] .ui-button { min-inline-size: 0; padding-inline: var(--s-1); }
  .s2-channel-console .s2-channel-toolbar > [role="group"] .ui-button-content { white-space: nowrap; }
  .s2-channel-console .s2-channel-row > .ui-button-content { grid-template-columns: minmax(0, 1fr) auto; }
  .s2-channel-console .s2-channel-row .ui-list-detail-row-meta { grid-area: 2 / 1; }
  .s2-channel-console .s2-channel-row .ui-list-detail-row-status {
    grid-area: 1 / 2 / span 2; align-content: center; flex-direction: column; align-items: flex-end;
  }
  .s2-channel-console .s2-channel-tool-fields { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 359px) {
  .s2-channel-console .ui-tabs-bar [role="tablist"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
`
