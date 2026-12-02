import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Search } from 'lucide-react'
import { providers } from 'ofm-provider-list'
import { shared } from 'ofm-shared-client'
import { Badge, Button, Input, ListDetailRow, Segmented, StateSlot, Switch } from './ui'
import { ListDetailLayout } from './workbench-dialog'
import { bindT, getLocale, providerText } from '../i18n.mjs'
import { failureMessage } from '../management'
import type { Summary } from '../types'

interface ChannelStatus {
  closed?: boolean
  accounts?: { total?: number; enabled?: number }
  models?: { total?: number; disabled?: number }
}
type Statuses = Record<string, ChannelStatus>
type Provider = (typeof providers)[number]
type Rpc = (method: string, payload?: object, timeout?: number, signal?: AbortSignal) => Promise<any>
type Checkin = { enabled: boolean; running?: boolean; ranToday?: boolean }
const t = bindT((key: string) => shared.DICT[getLocale()][key])

export function connectionText(zh: string, en: string) {
  return getLocale() === 'en' ? en : zh
}

export function accessStatus(error: unknown) {
  if (error && typeof error === 'object' && 'status' in error) {
    const { status } = error
    if (status === 401 || status === 403) return status
  }
}

export function useConnectionOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine)
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    sync()
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
    }
  }, [])
  return online
}

type ReadState<T> = { value?: T; lastSuccessAt?: number; error?: unknown; loading: boolean }

export function useConnectionRead<T>(read: (signal: AbortSignal) => Promise<T>, online: boolean, interval = 0, automatic = true) {
  const [state, setState] = useState<ReadState<T>>({ loading: online && automatic })
  const active = useRef(false)
  const pending = useRef<{ controller: AbortController; result: Promise<boolean> } | null>(null)
  const refresh = useCallback(() => {
    if (!active.current || !online) return Promise.resolve(false)
    if (pending.current) return pending.current.result
    const controller = new AbortController()
    const { signal } = controller
    setState(previous => ({ ...previous, loading: true }))
    const result = Promise.resolve().then(() => read(signal)).then(value => {
      if (signal.aborted) return false
      setState({ value, lastSuccessAt: Date.now(), loading: false })
      return true
    }, error => {
      if (signal.aborted) return false
      setState(previous => accessStatus(error) === 401 ? { error, loading: false } : { ...previous, error, loading: false })
      return false
    }).finally(() => {
      if (pending.current?.controller === controller) pending.current = null
    })
    pending.current = { controller, result }
    return result
  }, [online, read])
  const cancel = useCallback(() => {
    if (!pending.current) return
    pending.current.controller.abort()
    pending.current = null
    if (active.current) setState(previous => previous.loading ? { ...previous, loading: false } : previous)
  }, [])
  const accept = useCallback((value: T) => {
    if (!active.current) return
    cancel()
    setState({ value, lastSuccessAt: Date.now(), loading: false })
  }, [cancel])
  const patch = useCallback((update: (value?: T) => T) => {
    if (active.current) setState(previous => ({ ...previous, value: update(previous.value) }))
  }, [])
  useEffect(() => {
    active.current = true
    if (online && automatic) void refresh()
    if (!online) setState(previous => ({ ...previous, loading: false }))
    const timer = online && interval > 0
      ? setInterval(() => { if (!document.hidden) void refresh() }, interval) : undefined
    return () => {
      active.current = false
      cancel()
      clearInterval(timer)
    }
  }, [refresh, online, automatic, interval, cancel])
  return { ...state, refresh, accept, patch, cancel }
}

export function ConnectionReadProblem({ title, error, online, lastSuccessAt, actions, scope = 'row', detail }:
  { title: string; error?: unknown; online: boolean; lastSuccessAt?: number; actions?: React.ReactNode
    scope?: 'row' | 'section'; detail?: string }) {
  const status = accessStatus(error)
  if (status === 401 || status === 403) {
    return <StateSlot kind="permission" scope={scope} status={status}
      title={status === 401 ? t('err.sessionExpired') : connectionText('当前管理会话没有这项权限', 'This management session lacks permission')}
      detail={status === 401 ? connectionText('请重新登录控制台。', 'Sign in to the console again.')
        : connectionText('请切换到有权限的管理会话。', 'Switch to a management session with permission.')}
      actions={status === 403 ? actions : undefined} />
  }
  if (!online) return <StateSlot kind="offline" scope={scope} lastSuccessAt={lastSuccessAt}
    title={connectionText('当前离线', 'Offline')}
    detail={lastSuccessAt !== undefined ? connectionText('显示本次会话最后读到的数据，联网后会重新核验。', 'Showing the last data read in this session. It will be checked when you reconnect.')
      : connectionText('尚无可用缓存，联网后会重新读取。', 'No cached data is available. It will be read when you reconnect.')} />
  return <StateSlot kind="error" scope={scope} title={title} detail={detail ?? failureMessage(error)} actions={actions} />
}

function countValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

function channelCounts(status?: ChannelStatus) {
  const accounts = countValue(status?.accounts?.total)
  const enabled = countValue(status?.accounts?.enabled)
  const totalModels = countValue(status?.models?.total)
  const disabledModels = countValue(status?.models?.disabled)
  const models = totalModels === undefined || disabledModels === undefined ? undefined : Math.max(0, totalModels - disabledModels)
  return { accounts, enabled, totalModels, models }
}

function channelState(status?: ChannelStatus) {
  if (status?.closed === true) return 'closed'
  const enabled = countValue(status?.accounts?.enabled)
  return enabled === undefined ? 'unknown' : enabled > 0 ? 'connected' : 'pending'
}

function channelDirectory<T extends { id: string; name: string; org: string }>(
  registry: T[], statuses: Statuses | undefined, filter: string, search: string, localize: (provider: T, field: 'name' | 'org') => string,
) {
  const query = search.toLowerCase().trim()
  const counts = { all: registry.length, connected: 0, pending: 0, unknown: 0 }
  let accountTotal = 0
  let accountSources = 0
  const rows = registry.map(provider => {
    const status = statuses?.[provider.id]
    const state = channelState(status)
    const { accounts, models } = channelCounts(status)
    if (accounts !== undefined) { accountSources++; accountTotal += accounts }
    counts[state === 'closed' ? 'pending' : state]++
    return { provider, state, accounts, models } as const
  }).filter(({ provider, state }) => {
    const inGroup = filter === 'all' || state === filter || (filter === 'pending' && state === 'closed')
    return inGroup && [provider.name, provider.org, localize(provider, 'name'), localize(provider, 'org')]
      .join(' ').toLowerCase().includes(query)
  }).sort((left, right) => Number(right.state === 'connected') - Number(left.state === 'connected'))
  const known = statuses !== undefined
  return {
    rows, counts: { ...counts, connected: known ? counts.connected : '—', pending: known ? counts.pending : '—' },
    accountTotal: accountSources ? accountTotal : undefined, partialAccounts: accountSources < registry.length,
  }
}

function statusName(state: ReturnType<typeof channelState>) {
  if (state === 'unknown') return connectionText('状态未知', 'Status unknown')
  return t(state === 'closed' ? 'cb.closed' : state === 'connected' ? 'cb.connected' : 'cb.pending')
}

function checkinValue(value: { autoCheckin?: Checkin }) {
  if (typeof value?.autoCheckin?.enabled !== 'boolean') throw new Error('INVALID_CHECKIN_RESPONSE')
  return value.autoCheckin
}

function DailyCheckin({ rpc, online }: { rpc: Rpc; online: boolean }) {
  const read = useCallback(async (signal: AbortSignal) => checkinValue(await rpc('usage.autoCheckin', {}, undefined, signal)), [rpc])
  const checkin = useConnectionRead(read, online)
  const descriptionId = useId()
  const [writing, setWriting] = useState(false)
  const [writeError, setWriteError] = useState<unknown>()
  const mutation = useRef<AbortController | null>(null)
  useEffect(() => () => { mutation.current?.abort() }, [])
  const save = async (enabled: boolean) => {
    if (!online || !checkin.value || checkin.loading || checkin.error || writeError
      || mutation.current || enabled === checkin.value.enabled) return
    const controller = new AbortController()
    mutation.current = controller
    setWriting(true)
    try {
      const value = checkinValue(await rpc('usage.autoCheckin', { enabled }, undefined, controller.signal))
      if (!controller.signal.aborted) checkin.accept(value)
    } catch (error) {
      if (!controller.signal.aborted) setWriteError(error)
    } finally {
      if (!controller.signal.aborted) { mutation.current = null; setWriting(false) }
    }
  }
  const verify = async () => {
    if (await checkin.refresh()) setWriteError(undefined)
  }
  const refresh = checkin.refresh
  useEffect(() => {
    if (!checkin.value?.running || writing || writeError || !online) return
    const timer = setInterval(() => { if (!document.hidden) void refresh() }, 5000)
    return () => clearInterval(timer)
  }, [refresh, checkin.value?.running, writing, writeError, online])
  const failure = writeError ?? checkin.error
  const permission = accessStatus(failure)
  const failed = failure != null && online
  const normal = writing ? connectionText('正在保存', 'Saving') : checkin.loading ? t('cb.reading')
    : checkin.value?.running ? t('cb.checkinRunning') : checkin.value?.ranToday ? t('cb.checkinDone')
      : checkin.value ? (checkin.value.enabled ? t('chan.enabled') : t('chan.disabled')) : statusName('unknown')
  const reason = permission === 401 ? t('err.sessionExpired')
    : permission === 403 ? connectionText('当前会话无签到权限', 'This session lacks check-in permission')
      : writeError ? connectionText('签到设置保存未确认', 'Check-in change unconfirmed')
        : connectionText('签到设置读取失败', 'Check-in setting read failed')
  return <div className="s2-checkin">
    <div className="s2-checkin-control">
      <div>
        <strong>{t('cb.autoCheckin')}</strong>
        <div id={descriptionId} className="s2-connection-muted" role={failed ? 'alert' : 'status'}>{failed ? reason : normal}</div>
      </div>
      <div className="s2-checkin-actions">
        {failed && permission !== 401 && <Button variant="outline" busy={checkin.loading}
          aria-label={connectionText('重新读取签到设置', 'Read the check-in setting again')} onClick={verify}>{t('action.retry')}</Button>}
        {checkin.value && permission !== 401 && <Switch checked={checkin.value.enabled} onCheckedChange={save}
          aria-label={t('cb.autoCheckin')} aria-describedby={descriptionId}
          aria-disabled={!online || checkin.loading || Boolean(failure) || undefined} busy={writing} />}
      </div>
    </div>
  </div>
}

function lookupStatuses(value: { statuses?: Statuses }): Statuses {
  if (!value?.statuses || typeof value.statuses !== 'object' || Array.isArray(value.statuses)) throw new Error('INVALID_CHANNEL_RESPONSE')
  return value.statuses
}

const detailReadMethods = ['account.list', 'model.list'] as const
type DetailRead = (typeof detailReadMethods)[number]
const cardReads = new Set<string>([...detailReadMethods, 'credits.status', 'credits.balances'])

function ProviderDetail({ provider, status, online, rpc, onChanged, onRead }: {
  provider: Provider; status?: ChannelStatus; online: boolean; rpc: Rpc; onChanged(): void; onRead(value?: ChannelStatus): void
}) {
  const [failure, setFailure] = useState<unknown>()
  const [lifetime] = useState(() => new AbortController())
  const signal = lifetime.signal
  const [readIssues, setReadIssues] = useState<Partial<Record<DetailRead, { error?: unknown }>>>({})
  const [retrying, setRetrying] = useState<DetailRead>()
  const retryOwner = useRef<DetailRead | undefined>(undefined)
  const trackedReadErrors = useRef(new WeakSet<object>())
  const observedReads = useRef(new Map<string, Promise<unknown>>())
  const confirmedReads = useRef(new Map<string, unknown>())
  const replaying = useRef<{ method: DetailRead; value: unknown } | null>(null)
  useLayoutEffect(() => () => lifetime.abort(), [lifetime])
  const detailRpc = useCallback((method: string, payload?: object, timeout?: number) => {
    const replay = replaying.current
    if (replay && cardReads.has(method)) {
      if (method === replay.method) return Promise.resolve(replay.value)
      if (confirmedReads.current.has(method)) return Promise.resolve(confirmedReads.current.get(method))
      const previous = observedReads.current.get(method)
      if (previous) return previous
      const missing = new DOMException('No previous read to replay', 'AbortError')
      trackedReadErrors.current.add(missing)
      return Promise.reject(missing)
    }
    const request = rpc(method, payload, timeout, signal)
    if (cardReads.has(method)) void request.then(value => {
      if (!signal.aborted) confirmedReads.current.set(method, value)
    }, () => {})
    // Only the account/model reads own these retry rows.
    const result = method !== 'account.list' && method !== 'model.list' ? request : request.then(value => {
      if (!signal.aborted) setReadIssues(previous => ({ ...previous, [method]: {} }))
      return value
    }, error => {
      if (!signal.aborted) {
        setReadIssues(previous => ({ ...previous, [method]: { error } }))
        if (error && typeof error === 'object') trackedReadErrors.current.add(error)
      }
      throw error
    })
    if (cardReads.has(method)) observedReads.current.set(method, result)
    return result
  }, [rpc, signal])
  const onError = useCallback((_provider: unknown, error: unknown) => {
    if (!signal.aborted && !(error && typeof error === 'object' && trackedReadErrors.current.has(error))) setFailure(error)
  }, [signal])
  const detailT = useMemo(() => Object.assign((key: string) => {
    if (key === 'chan.noAccount' && readIssues['account.list']?.error != null) {
      return connectionText('可在上方重试账号读取。', 'Retry the account read above.')
    }
    return t(key)
  }, { get locale() { return getLocale() }, format: t.format }), [readIssues])

  async function retryRead(method: DetailRead) {
    if (!online || retryOwner.current) return
    retryOwner.current = method
    setRetrying(method)
    try {
      const value = await detailRpc(method, { provider: provider.id })
      if (signal.aborted) return
      // This view mounts a single card. Its refresh listener updates its open
      // fold from this result and reuses confirmed data for the other sections.
      replaying.current = { method, value }
      try { window.dispatchEvent(new CustomEvent('ofm:channels')) }
      finally { replaying.current = null }
    } catch { /* detailRpc records the original read failure. */ }
    finally {
      retryOwner.current = undefined
      if (!signal.aborted) setRetrying(undefined)
    }
  }

  const read = useCallback(async (signal: AbortSignal) => {
    const statuses = lookupStatuses(await rpc('provider.status', { providers: [provider.id] }, undefined, signal))
    signal.throwIfAborted()
    onRead(statuses[provider.id])
    if (channelState(statuses[provider.id]) === 'unknown') throw new Error('CHANNEL_STATUS_UNKNOWN')
    return true
  }, [onRead, provider.id, rpc])
  const statusRead = useConnectionRead(read, online, 0, false)
  const changed = useCallback(() => {
    if (signal.aborted) return
    setFailure(undefined)
    onChanged()
  }, [signal, onChanged])
  const state = channelState(status)
  const { accounts, enabled, totalModels, models } = channelCounts(status)
  const statusProblem = statusRead.error == null ? '' : accessStatus(statusRead.error) === 403
    ? connectionText('没有读取权限', 'Read permission denied')
    : connectionText('无法读取状态', 'Could not read status')
  return <div className="s2-provider-detail" data-testid="provider-detail">
    <p className="s2-connection-muted">{providerText(provider, 'org')}</p>
    <div className="s2-provider-status" data-channel-read="provider.status">
      <div>
        <Badge tone={state === 'connected' ? 'success' : state === 'unknown' ? 'warning' : 'neutral'}>{statusName(state)}</Badge>
        <p className="s2-detail-read-message s2-connection-muted" role="status">{statusRead.loading ? t('cb.reading') : statusProblem}</p>
      </div>
      <Button variant="outline" className="s2-channel-read-button" busy={statusRead.loading} disabled={!online} onClick={statusRead.refresh}>
        {statusProblem || state === 'unknown' ? t('action.retry') : connectionText('核验状态', 'Check status')}
      </Button>
    </div>
    <dl className="s2-provider-counts" aria-label={connectionText('可用数量 / 总数', 'Available / total')}>
      <div><dt>{t('cb.accounts')}</dt><dd>{enabled ?? '—'} / {accounts ?? '—'}</dd></div>
      <div><dt>{t('cb.models')}</dt><dd>{models ?? '—'} / {totalModels ?? '—'}</dd></div>
    </dl>
    <div className="s2-detail-read-slots">
      {detailReadMethods.map(method => {
        const issue = readIssues[method]
        const accounts = method === 'account.list'
        const busy = retrying === method
        const denied = accessStatus(issue?.error)
        const label = accounts ? connectionText('账号列表', 'Accounts') : connectionText('模型列表', 'Models')
        const message = busy ? t('cb.reading') : denied ? connectionText('无读取权限', 'Read denied')
          : issue?.error != null ? connectionText('读取失败', 'Read failed')
            : issue ? connectionText('已读取', 'Read complete') : connectionText('待展开', 'Not read')
        return <div key={method} className="s2-detail-read-slot" data-channel-read={method}>
          <div><strong>{label}</strong>
            <p className="s2-detail-read-message s2-connection-muted" role="status" title={message}>{message}</p>
          </div>
          <Button variant="outline" className="s2-channel-read-button"
            aria-label={accounts ? connectionText('重新读取账号列表', 'Read accounts again') : connectionText('重新读取模型列表', 'Read models again')}
            busy={busy} disabled={!online || !issue} aria-disabled={!!retrying || undefined} onClick={() => retryRead(method)}>
            {issue?.error != null ? t('action.retry') : connectionText('重读', 'Read again')}
          </Button>
        </div>
      })}
    </div>
    {failure != null && <ConnectionReadProblem online={online} error={failure}
      title={connectionText('此渠道的请求未完成', 'The request for this channel did not complete')} />}
    <fieldset disabled={!online || accessStatus(failure) === 401} className="s2-provider-actions">
      <shared.ChannelCard channel={provider} status={status} rpc={detailRpc} t={detailT} onChanged={changed} onError={onError} />
    </fieldset>
    <p className="s2-connection-muted">{t('cb.credentialNote')}</p>
  </div>
}

export function ChannelBrowser({ rpc, summary, online }: { rpc: Rpc; summary: Summary & { reload?(): void }; online: boolean }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [selected, select] = useState<string | null>(null)
  const [manualRead, setManualRead] = useState(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const focusSearch = useCallback(() => searchInput.current, [])
  const readStatuses = useCallback(async (signal: AbortSignal) =>
    lookupStatuses(await rpc('provider.status', { providers: providers.map(row => row.id) }, undefined, signal)), [rpc])
  const directory = useConnectionRead(readStatuses, online, 45000)
  const { refresh, patch } = directory
  const reloadSummary = summary.reload
  const onChanged = useCallback(() => {
    void refresh()
    window.dispatchEvent(new CustomEvent('ofm:channels'))
    reloadSummary?.()
  }, [refresh, reloadSummary])
  const selectedProvider = providers.find(row => row.id === selected)
  const onRead = useCallback((value?: ChannelStatus) => {
    if (selected) patch(previous => {
      const next = { ...previous }
      if (value) next[selected] = value
      else delete next[selected]
      return next
    })
  }, [selected, patch])
  const { rows, counts, accountTotal, partialAccounts } = channelDirectory(providers, directory.value, filter, search, providerText)
  const reading = directory.loading && !directory.value
  const permission = accessStatus(directory.error)
  const canShowDirectory = permission === undefined
  const showReading = manualRead || (reading && directory.error == null)
  const readDirectory = async () => {
    setManualRead(true)
    try { await refresh() }
    finally { setManualRead(false) }
  }
  const directoryMessage = showReading ? t('cb.reading') : permission === 403
    ? connectionText('当前管理会话没有读取权限。', 'This management session lacks read permission.')
    : directory.error != null ? failureMessage(directory.error)
      : connectionText('渠道状态已读取。', 'Channel status read.')
  const list = <>
    <div className="s2-channel-toolbar">
      <div className="s2-channel-search">
        <Search size={16} aria-hidden="true" />
        <Input ref={searchInput} type="search" aria-label={t('cb.searchChannels')} placeholder={t('cb.searchPlaceholder')}
          value={search} onChange={event => setSearch(event.target.value)} />
      </div>
      <Segmented label={t('cb.statusFilter')} value={filter} onChange={setFilter} options={[
        { id: 'all', label: t('mdl.allChannels') + ' ' + counts.all },
        { id: 'connected', label: t('cb.connected') + ' ' + counts.connected, disabled: reading },
        { id: 'pending', label: t('cb.pending') + ' ' + counts.pending, disabled: reading },
      ]} />
      <span className={search.trim() || filter !== 'all' ? 's2-channel-result s2-connection-muted' : 'ui-sr-only'} aria-live="polite">
        {t.format('cb.resultCount', { n: rows.length })}
      </span>
    </div>
    {rows.length ? <div className="s2-channel-rows" aria-label={connectionText('账号渠道', 'Account channels')}>
      {rows.map(({ provider, state, accounts, models }) => <ListDetailRow key={provider.id} itemId={provider.id}
        className="s2-channel-row" title={providerText(provider, 'name')} summary={providerText(provider, 'org')}
        selected={selected === provider.id} onSelect={select}
        meta={<><span>{t('cb.accounts')} <strong>{accounts ?? '—'}</strong></span>
          <span>{t('cb.models')} <strong>{models ?? '—'}</strong></span></>}
        status={<><Badge tone={state === 'connected' ? 'success' : state === 'unknown' ? 'warning' : 'neutral'}>{reading && state === 'unknown' ? '—' : statusName(state)}</Badge>
          <span className="s2-channel-row-action">{state === 'connected' || state === 'closed' ? t('cb.manage') : t('cb.connect')}<ArrowRight size={14} aria-hidden="true" /></span></>} />)}
    </div> : <StateSlot kind="empty" scope="row" className="s2-channel-empty" title={t('cb.noMatch')} detail={t('cb.noMatchHint')}
      actions={<Button variant="outline" onClick={() => { setSearch(''); setFilter('all'); searchInput.current?.focus() }}>{t('cb.resetFilters')}</Button>} />}
  </>
  return <>
    {permission !== 401 && <div className="s2-channel-overview">
      {!online && <ConnectionReadProblem scope="row" title={connectionText('无法读取渠道状态', 'Could not read channel status')}
        error={directory.error} online={online} lastSuccessAt={directory.lastSuccessAt} />}
      {online && <div className="s2-directory-read-slot" data-channel-read="directory" data-problem={directory.error != null || undefined}>
        <div><strong>{directory.error != null ? connectionText('无法读取渠道状态', 'Could not read channel status')
          : connectionText('渠道状态', 'Channel status')}</strong>
          <p className="s2-directory-read-message s2-connection-muted" role="status" title={directoryMessage}>{directoryMessage}</p>
        </div>
        <Button variant="outline" className="s2-channel-read-button" busy={showReading} onClick={readDirectory}>
          {directory.error != null ? t('action.retry') : connectionText('刷新', 'Refresh')}
        </Button>
      </div>}
      <div className="s2-channel-band">
        <dl className="s2-channel-totals">
          <div><dt>{t('cb.connectedChannels')}</dt><dd>{canShowDirectory ? counts.connected : '—'}<small> / {counts.all}</small></dd>
            {canShowDirectory && directory.value && counts.unknown > 0 && <span className="s2-connection-muted">
              {counts.unknown} {connectionText('条状态未知', 'with unknown status')}
            </span>}
          </div>
          <div><dt>{partialAccounts ? connectionText('已知本机账号', 'Known local accounts') : t('cb.localAccounts')}</dt><dd>{canShowDirectory ? accountTotal ?? '—' : '—'}</dd></div>
        </dl>
        <DailyCheckin rpc={rpc} online={online} />
      </div>
    </div>}
    {canShowDirectory && <ListDetailLayout list={list} onClose={() => select(null)} fallbackFocus={focusSearch}
      className="s2-channel-layout"
      detail={selectedProvider ? { id: selectedProvider.id, title: providerText(selectedProvider, 'name'),
        content: <ProviderDetail key={selectedProvider.id} provider={selectedProvider} status={directory.value?.[selectedProvider.id]}
          rpc={rpc} online={online} onChanged={onChanged} onRead={onRead} /> } : null} />}
  </>
}
