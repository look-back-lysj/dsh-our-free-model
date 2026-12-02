import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Check, ExternalLink, KeyRound, RefreshCw, ShieldCheck } from 'lucide-react'
import { Badge, Button, Field, FieldGroup, InlineNotice, Input, ListDetailRow, PageHeader, Select, StateSlot } from './components/ui'
import { Dialog } from './components/dialog'
import { ListDetailLayout, WorkbenchDialog } from './components/workbench-dialog'
import { management, failureMessage, localizedServerText } from './management'
import { getLocale } from './i18n.mjs'
import { accountKey, actionEffectsForLocale, authPending, channelKey, formInput, importKindFor, inputFields, nativeDiagnostic, nativeHttpStatus, nativeRpc, pageKey, parseImportSnapshot, presentationUrl, publicModelId, sessionParams } from './native-data.mjs'
import type { Host, ModelTestResult } from './types'
import type { NativeAccount, NativeAction, NativeChannel, NativeExtensionPage, NativeHostStatus, NativeImportSelection, NativeMethod, NativeMethodAvailability, NativeModel, NativePageView, NativePresentation, NativeSchema, NativeSession, NativeUsage } from './native-types'
import './native.css'
import 'ofm-shared-styles.css'

const text = (zh: string, en: string) => getLocale() === 'en' ? en : zh

const stateName = (state: string) => ({
  ready: text('已就绪', 'Ready'), pending: text('等待登录', 'Sign-in needed'), disabled: text('已停用', 'Disabled'),
  error: text('发生错误', 'Error'), 'logged-out': text('已退出', 'Signed out'), expired: text('已过期', 'Expired'),
  waiting: text('等待授权', 'Waiting for authorization'), completed: text('登录完成', 'Signed in'),
  cancelled: text('已取消', 'Cancelled'), failed: text('操作失败', 'Failed'),
}[state] ?? text('状态未知', 'Unknown'))

function operationFailure(reason: unknown) {
  if (nativeHttpStatus(reason) === 403) return text('当前身份无权执行此操作。', 'Your current role cannot perform this action.')
  return failureMessage(reason)
}

const issueState = (denied?: boolean) => denied ? { kind: 'permission', status: 403 } as const : { kind: 'error' } as const

type NativeConnection = { offline: boolean; recovery: number }

function useNativeConnection() {
  const [connection, setConnection] = useState<NativeConnection>(() => ({ offline: !navigator.onLine, recovery: 0 }))
  useEffect(() => {
    const update = () => {
      const offline = !navigator.onLine
      setConnection(current => current.offline === offline ? current : {
        offline, recovery: offline ? current.recovery : current.recovery + 1,
      })
    }
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [])
  return connection
}

const reconnectTitle = (failed: boolean) => failed
  ? text('重连尚未成功，保留上次读取', 'Reconnect unsuccessful. Keeping the last read.')
  : text('正在重新连接，核对上次读取', 'Reconnecting. Verifying the last read.')

const call = <T,>(scope: NativeChannel | undefined, method: string, params?: object, signal?: AbortSignal): Promise<T> =>
  nativeRpc(management, scope, method, params, signal)
const pagesRequest = <T,>(path: string, body?: unknown, signal?: AbortSignal) =>
  management<T>(path, body, signal, { timeoutMs: 35000 })

const middlewareNames: Record<string, string> = {
  'middleware-nowledge-mem': 'Nowledge', 'middleware-aelios': 'Aelios', 'middleware-respire-memory': 'Respire',
}

function packageInventory(status?: NativeHostStatus) {
  const inventory = new Map((status?.packages ?? []).map(row => [row.id, {
    id: row.id, version: row.version, enabled: row.state === 'disabled' ? false : undefined as boolean | undefined, running: true,
  }]))
  const manager = status?.packagesManager
  if (manager?.enabled === true && Array.isArray(manager.packages)) {
    for (const row of manager.packages) {
      if (typeof row?.id !== 'string') continue
      const running = inventory.get(row.id)
      inventory.set(row.id, {
        id: row.id, version: row.version ?? running?.version, enabled: running?.enabled === false ? false : row.enabled,
        running: Boolean(running),
      })
    }
  }
  return inventory
}

function canDiscover(status: NativeHostStatus | undefined, id: string) {
  return Boolean(status?.packages.some(row => row.id === id && row.state !== 'disabled') &&
    !(status.packagesManager?.enabled === true && Array.isArray(status.packagesManager.packages) &&
      status.packagesManager.packages.some(row => row?.id === id && row.enabled === false)))
}

interface PageViewerProps {
  page: NativeExtensionPage; lifetime?: AbortSignal; allowed(): boolean; canStart(): boolean
  onProblem(issue?: AccountIssue): void; onLoaded(loading: boolean): void; onExpired(): void
}

const IsolatedNativePage = lazy(() => import('ofm-shared-client').then(({ shared }) => ({
  default: function IsolatedNativePage({ page, lifetime, allowed, canStart, onProblem, onLoaded, onExpired }: PageViewerProps) {
    const root = useRef<HTMLDivElement>(null)
    const closed = useRef(false)
    const t = (key: string): string => shared.DICT[getLocale()][key] ?? ({
      'nativePages.connecting': text('正在连接隔离设置页…', 'Connecting to the isolated settings page…'),
      'nativePages.connected': text('隔离设置页已连接。', 'The isolated settings page is connected.'),
      'nativePages.expired': text('设置页授权已过期，请重新打开。', 'The settings page authorization expired. Reopen it.'),
      'nativePages.reopen': text('重新打开设置页', 'Reopen settings page'),
    }[key] ?? '')
    const request = async (path: string, body?: unknown, signal?: AbortSignal) => {
      // Shared owner controller only needs the descriptor the user already chose.
      // The real inventory, entries and per-package retries are owned by this page.
      if (path === '/native/status') return { packages: [{ id: page.packageId }] }
      if (path === '/native/rpc') return [page]
      if (path !== '/native/pages/open') return pagesRequest(path, body, signal)
      try {
        if (!allowed() || !canStart()) throw new Error('NATIVE_PAGE_OPEN_UNAVAILABLE')
        onProblem(); onLoaded(true)
        // Leaving the native page or losing the session aborts the HTTP
        // request so the host can release it. Closing one view or disabling
        // its package leaves the page alive and explicitly releases late views.
        const opened = await pagesRequest<NativePageView>('/native/pages/open', body, lifetime)
        if (closed.current || signal?.aborted || !allowed()) {
          if (opened?.viewId && opened?.token) void pagesRequest('/native/pages/close', { viewId: opened.viewId, token: opened.token }).catch(() => {})
          throw new Error('NATIVE_PAGE_OPEN_STALE')
        }
        return opened
      } catch (reason) {
        if (!closed.current && !signal?.aborted && allowed() && nativeHttpStatus(reason) !== 401) onProblem(accountIssue(reason))
        throw reason
      } finally {
        if (!closed.current && !signal?.aborted && allowed()) onLoaded(false)
      }
    }
    useLayoutEffect(() => {
      closed.current = false
      const view = root.current
      if (!view) return
      let started = false, expiryReported = false
      const launch = () => {
        const panel = view.querySelector('[data-testid="native-extension-pages"]')
        if (!expiryReported && panel?.querySelector(':scope > button')) {
          // The shared controller has revoked an expired view and rendered its
          // direct recovery button. The surrounding page owns visible recovery.
          expiryReported = true
          onExpired()
        }
        const error = panel?.querySelector(':scope > [role="alert"]')?.textContent
        if (error === 'PAGE_RESPONSE_INVALID') onProblem(accountIssue(new Error(error)))
        if (started) return
        // With a one-entry projection the only list action is the selected
        // descriptor. Select the shared list slot without using translated text.
        const entry = panel?.querySelector<HTMLButtonElement>(':scope > .ofm_row:nth-of-type(2) > button')
        if (!entry) return
        started = true
        entry.click()
      }
      const observer = new MutationObserver(launch)
      observer.observe(view, { childList: true, subtree: true })
      launch()
      return () => { closed.current = true; observer.disconnect() }
    }, [])
    return <div className="ofm_root native-page-bridge" ref={root}><shared.NativeExtensionPagesPanel t={t} request={request} uiBase="/api/management" /></div>
  },
})))

type PackagePages = { pages: NativeExtensionPage[]; loading: boolean; error?: string; denied?: boolean; readAt?: number }

function restoreNativeFocus(element: HTMLElement | null | undefined, reveal = false) {
  if (!element?.isConnected) return
  element.focus({ preventScroll: true })
  const rect = element.getBoundingClientRect()
  const top = document.querySelector('.atlas-topbar')?.getBoundingClientRect().bottom ?? 0
  if (reveal || rect.top < top + 4 || rect.bottom > window.innerHeight - 4) {
    element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
  }
}

function NativeMiddlewareStatus({ host, connection }: { host: Host; connection: NativeConnection }) {
  const { offline, recovery } = connection
  const recoveryRef = useRef(recovery)
  recoveryRef.current = recovery
  const [verifiedRecovery, setVerifiedRecovery] = useState(0)
  const reconnecting = !offline && recovery !== verifiedRecovery
  const [status, setStatus] = useState<NativeHostStatus>()
  const [statusAt, setStatusAt] = useState<number>()
  const [statusIssue, setStatusIssue] = useState<{ message: string; denied: boolean }>()
  const [discoveryIssue, setDiscoveryIssue] = useState('')
  const [readingStatus, setReadingStatus] = useState(true), [readingPages, setReadingPages] = useState(true)
  const [packages, setPackages] = useState<Record<string, PackagePages>>({})
  const [view, setView] = useState<NativeExtensionPage>()
  const [viewError, setViewError] = useState<AccountIssue>(), [viewNotice, setViewNotice] = useState('')
  const [viewAttempt, setViewAttempt] = useState(0), [viewLoading, setViewLoading] = useState(false)
  const [viewExpired, setViewExpired] = useState(false)
  const scope = useRef<AbortController | undefined>(undefined), latest = useRef<NativeHostStatus | undefined>(undefined)
  const statusOrder = useRef(0), appliedStatus = useRef(0)
  const discovering = useRef(false), discoveryQueued = useRef(false)
  const packageReads = useRef(new Map<string, { epoch: number | undefined }>()), packageEpoch = useRef(new Map<string, number>())
  const opened = useRef<NativeExtensionPage | undefined>(undefined), origin = useRef<HTMLElement | null>(null)
  const restore = useRef<{ packageId: string; element: HTMLElement | null } | undefined>(undefined)
  const rows = useRef(new Map<string, HTMLElement>()), heading = useRef<HTMLHeadingElement>(null)
  const viewerHeading = useRef<HTMLHeadingElement>(null)

  const closeView = useCallback((reason = '') => {
    if (!opened.current) return
    restore.current = { packageId: opened.current.packageId, element: origin.current }
    opened.current = undefined
    setView(undefined); setViewError(undefined); setViewExpired(false); setViewNotice(reason)
  }, [])

  const readStatus = useCallback(async (signal: AbortSignal) => {
    const order = ++statusOrder.current
    const readRecovery = recoveryRef.current
    try {
      const value = await pagesRequest<NativeHostStatus>('/native/status', undefined, signal)
      if (!Array.isArray(value?.packages) || value.packages.some(row => typeof row?.id !== 'string')) throw new Error('PAGE_RESPONSE_INVALID')
      if (signal.aborted || order < appliedStatus.current) return latest.current
      appliedStatus.current = order
      const previous = packageInventory(latest.current), next = packageInventory(value)
      latest.current = value
      for (const id of new Set([...previous.keys(), ...next.keys()])) {
        const before = previous.get(id), after = next.get(id)
        if (Boolean(before?.running && before.enabled !== false) === Boolean(after?.running && after.enabled !== false)) continue
        packageEpoch.current.set(id, (packageEpoch.current.get(id) ?? 0) + 1)
      }
      setPackages(current => Object.fromEntries(Object.entries(current).filter(([id]) => canDiscover(value, id))))
      if (opened.current && !canDiscover(value, opened.current.packageId)) {
        closeView(text('此包已停用或移除，设置页已关闭。', 'The package was disabled or removed. Its settings page was closed.'))
      }
      setStatus(value); setStatusAt(Date.now()); setStatusIssue(undefined); setVerifiedRecovery(readRecovery)
      return value
    } catch (reason) {
      if (signal.aborted || order < appliedStatus.current || nativeHttpStatus(reason) === 401) return
      appliedStatus.current = order
      const denied = nativeHttpStatus(reason) === 403
      if (denied) {
        for (const id of packageInventory(latest.current).keys()) packageEpoch.current.set(id, (packageEpoch.current.get(id) ?? 0) + 1)
        latest.current = undefined
        setPackages({}); setStatus(undefined); setStatusAt(undefined)
        closeView(text('设置页访问受限，已关闭。', 'Access to the settings page was denied. It was closed.'))
      }
      setStatusIssue({ denied, message: operationFailure(reason) })
      throw reason
    }
  }, [closeView])

  const readPackage = useCallback(async (id: string, signal: AbortSignal) => {
    if (signal.aborted || !canDiscover(latest.current, id)) return
    const epoch = packageEpoch.current.get(id)
    const previousRead = packageReads.current.get(id)
    if (previousRead && previousRead.epoch === epoch) return
    const read = { epoch }
    packageReads.current.set(id, read)
    const currentRead = () => !signal.aborted && packageEpoch.current.get(id) === epoch && canDiscover(latest.current, id)
    setPackages(current => ({ ...current, [id]: { ...current[id], pages: current[id]?.pages ?? [], loading: true } }))
    try {
      const value = await pagesRequest<NativeExtensionPage[]>('/native/rpc', { packageId: id, method: 'pages.list', params: {} }, signal)
      if (!Array.isArray(value)) throw new Error('PAGE_RESPONSE_INVALID')
      const pages = value.filter(row => ['pages', 'panels'].includes(row?.kind) && row.packageId === id &&
        typeof row.id === 'string' && !!row.descriptor?.entry && typeof row.descriptor.title === 'string')
      if (currentRead()) setPackages(current => ({ ...current, [id]: { pages, loading: false, readAt: Date.now() } }))
    } catch (reason) {
      if (!currentRead() || nativeHttpStatus(reason) === 401) return
      const denied = nativeHttpStatus(reason) === 403
      setPackages(current => ({ ...current, [id]: {
        pages: denied ? [] : current[id]?.pages ?? [], readAt: denied ? undefined : current[id]?.readAt,
        loading: false, denied, error: operationFailure(reason),
      } }))
      if (denied && opened.current?.packageId === id) closeView(text('此包的设置页访问受限，已关闭。', 'Access to this package’s settings page was denied. It was closed.'))
    } finally { if (packageReads.current.get(id) === read) packageReads.current.delete(id) }
  }, [closeView])

  const refreshPages = useCallback(async () => {
    const signal = scope.current?.signal
    if (!signal || signal.aborted) return
    if (discovering.current) { discoveryQueued.current = true; return }
    discovering.current = true; setReadingPages(true)
    try {
      do {
        discoveryQueued.current = false; setDiscoveryIssue('')
        try {
          const snapshot = await readStatus(signal)
          const candidates = [...packageInventory(snapshot).values()].filter(row => row.running && row.enabled !== false)
          // Each package publishes its own result. The batch only tracks refresh
          // completion and must not hold healthy entries behind a slower package.
          await Promise.all(candidates.map(({ id }) => readPackage(id, signal)))
        } catch (reason) {
          if (!signal.aborted) setDiscoveryIssue(operationFailure(reason))
        }
      } while (discoveryQueued.current && !signal.aborted)
    } finally {
      discovering.current = false
      if (!signal.aborted) setReadingPages(false)
    }
  }, [readPackage, readStatus])

  const refreshStatus = useCallback(async (readPages = true) => {
    const signal = scope.current?.signal
    if (!signal || signal.aborted) return
    setReadingStatus(true)
    try {
      await readStatus(signal)
      if (readPages) void refreshPages()
    } catch { /* readStatus keeps the error and any authorized snapshot. */ }
    finally { if (!signal.aborted) setReadingStatus(false) }
  }, [readStatus, refreshPages])

  useLayoutEffect(() => {
    const controller = new AbortController()
    scope.current = controller
    void refreshStatus(false)
    void refreshPages()
    return () => controller.abort()
  }, [refreshPages, refreshStatus])
  useEffect(() => {
    if (!offline && recovery) void refreshStatus()
  }, [offline, recovery, refreshStatus])

  useLayoutEffect(() => {
    if (view) { restoreNativeFocus(viewerHeading.current, true); return }
    const source = restore.current
    restore.current = undefined
    if (source) restoreNativeFocus(source.element?.isConnected && !source.element.matches(':disabled') ? source.element : rows.current.get(source.packageId) ?? heading.current)
  }, [view, viewAttempt])

  const canOpen = (page: NativeExtensionPage) =>
    navigator.onLine && !offline && !reconnecting && scope.current?.signal.aborted === false &&
    canDiscover(latest.current, page.packageId) &&
    Boolean(packages[page.packageId]?.pages.some(entry => pageKey(entry) === pageKey(page)))

  const openView = (page: NativeExtensionPage, element: HTMLElement) => {
    if (!canOpen(page)) return
    const sameEntry = opened.current && pageKey(opened.current) === pageKey(page)
    if (sameEntry && !viewExpired && !viewError) return
    opened.current = page; origin.current = element
    restore.current = undefined; setViewError(undefined); setViewNotice(''); setViewExpired(false)
    setViewLoading(true); setView(page)
    if (sameEntry) setViewAttempt(value => value + 1)
  }
  const allowed = (page: NativeExtensionPage) => scope.current?.signal.aborted === false &&
    opened.current === page && canDiscover(latest.current, page.packageId)
  const cachedStatus = statusIssue && !statusIssue.denied && !offline && !reconnecting && statusAt !== undefined
    ? new Date(statusAt) : undefined
  const manager = status?.packagesManager
  const inventory = packageInventory(status)
  const entries = [...inventory.values()].filter(({ id }) => middlewareNames[id] || packages[id]?.pages.length || packages[id]?.error)
  const market = () => host.navigate('plugins')
  return <section className="native-middleware-status" aria-labelledby="native-middleware-status-title">
    <div className="native-section-heading">
      <h2 ref={heading} tabIndex={-1} id="native-middleware-status-title">{text('中间件状态', 'Middleware status')}</h2>
      <div className="native-actions">
        <Button variant="outline" disabled={readingStatus} onClick={() => void refreshStatus()}>
          <span className="native-status-refresh-text">{text('刷新状态', 'Refresh status')}</span>
        </Button>
        <Button variant="ghost" disabled={readingPages} onClick={() => void refreshPages()}>{text('刷新扩展页面', 'Refresh extension pages')}</Button>
      </div>
    </div>
    {(offline || reconnecting) && !statusIssue?.denied && <StateSlot kind="offline" className="native-middleware-connection"
      title={offline ? text('中间件连接离线', 'Middleware connection is offline') : reconnectTitle(Boolean(statusIssue) && !readingStatus)}
      lastSuccessAt={statusAt} />}
    {readingStatus && !status && <StateSlot kind="loading" title={text('正在读取宿主状态…', 'Reading host status…')} />}
    {statusIssue && <StateSlot {...issueState(statusIssue.denied)}
      title={text('无法读取中间件状态', 'Middleware status could not be read')} detail={<>
        {statusIssue.message}
        {cachedStatus && <span className="native-status-cache">
          {text('正在显示缓存状态。上次成功读取：', 'Showing cached status. Last successful read:')}{' '}
          <time dateTime={cachedStatus.toISOString()}>{cachedStatus.toLocaleString(getLocale() === 'en' ? 'en' : 'zh-CN', {
            dateStyle: 'medium', timeStyle: 'short',
          })}</time>
        </span>}
      </>}
      actions={<Button variant="outline" disabled={readingStatus} onClick={() => void refreshStatus()}>{text('重试状态', 'Retry status')}</Button>} />}
    {status && manager?.enabled === false && <p className="native-note">{text('宿主未启用包管理器。可用入口以宿主实际发现结果为准。', 'The package manager is off. Available entries reflect what the host discovers.')}</p>}
    {status && manager?.enabled !== false && !Array.isArray(manager?.packages) && <p className="native-note">{text('宿主未提供安装清单，版本和启停状态可能未知。', 'The host did not provide an installation list. Versions and enablement may be unknown.')}</p>}
    {Array.isArray(manager?.packages) && !manager.packages.some(row => row?.id && middlewareNames[row.id]) &&
      <p className="native-note">{text('安装清单未列出 Nowledge、Aelios 或 Respire。', 'Nowledge, Aelios and Respire are absent from the installation list.')}</p>}
    {discoveryIssue && !statusIssue && <StateSlot kind="error" title={text('无法刷新扩展页面', 'Extension pages could not be refreshed')} detail={discoveryIssue} />}
    {entries.length > 0 && <ul className="native-middleware-list" aria-label={text('已发现的扩展包', 'Discovered extension packages')}>
      {entries.map(row => {
        const snapshot = packages[row.id]
        const discoverable = canDiscover(status, row.id)
        const retry = async (button: HTMLElement) => {
          const signal = scope.current?.signal
          if (!signal) return
          await readPackage(row.id, signal)
          requestAnimationFrame(() => {
            if (document.activeElement === button || document.activeElement === document.body) restoreNativeFocus(rows.current.get(row.id))
          })
        }
        return <li className="native-middleware-row" key={row.id} data-native-package={row.id}>
          <div className="native-package-summary">
            <div>
              <h3 tabIndex={-1} ref={node => { if (node) rows.current.set(row.id, node); else rows.current.delete(row.id) }}>{middlewareNames[row.id] ?? row.id}</h3>
              <code>{row.id}</code>
            </div>
            <span className="native-package-version">{text('版本', 'Version')} {row.version ?? text('未知', 'Unknown')}</span>
            <Badge tone={row.enabled === false ? 'neutral' : row.enabled ? 'success' : 'warning'}>{row.enabled === false ? stateName('disabled') :
              row.enabled ? text('已启用', 'Enabled') : stateName('unknown')}</Badge>
          </div>
          <div className="native-package-readout" aria-busy={snapshot?.loading || undefined}>
            <div className="native-package-feedback">
              {discoverable && snapshot?.error ? <StateSlot {...issueState(snapshot.denied)} scope="row"
                title={text('设置入口读取失败', 'Settings entries could not be read')}
                detail={snapshot.denied ? text('当前身份无法查看此包。', 'Your role cannot view this package.')
                  : snapshot.readAt ? text('保留上次读取的入口。', 'Showing previously loaded entries.')
                    : text('请检查宿主后重试。', 'Check the native host and retry.')} />
                : <p className="native-note">{!discoverable ? text('当前没有可用的设置入口。', 'No settings entries are currently available.')
                  : snapshot?.loading || readingPages && !snapshot ? text('正在读取设置入口…', 'Loading settings entries…')
                    : snapshot?.pages.length ? text('设置页在隔离视图中打开。', 'Settings open in an isolated view.')
                      : text('此包未提供设置入口。', 'This package has no settings entries.')}</p>}
            </div>
            {discoverable && <div className="native-package-actions">
              <div className="native-package-links">
                {snapshot?.pages.map(page => <Button key={pageKey(page)} variant="outline" disabled={!canOpen(page)} data-native-entry={pageKey(page)}
                  aria-label={text('打开设置页', 'Open settings page') + ' · ' + row.id + ' / ' + page.descriptor.title}
                  onClick={event => openView(page, event.currentTarget)}>
                  <span className="native-entry-label">{page.descriptor.title}</span><ExternalLink size={14} aria-hidden="true" />
                </Button>)}
              </div>
              {snapshot?.error && <Button className="native-package-retry" variant="outline" title={snapshot.error}
                aria-describedby={`native-package-error-${row.id}`} busy={snapshot.loading} onClick={event => void retry(event.currentTarget)}>
                {text('重试此包', 'Retry')}
              </Button>}
              {snapshot?.error && <span className="ui-sr-only" id={`native-package-error-${row.id}`}>{snapshot.error}</span>}
            </div>}
          </div>
        </li>
      })}
    </ul>}
    {viewNotice && <InlineNotice tone="warning" role="status">{viewNotice}</InlineNotice>}
    {view && <section className="native-extension-view" data-native-view={view.packageId} aria-labelledby="native-extension-title"
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); closeView() } }}>
      <div className="native-section-heading">
        <h3 ref={viewerHeading} tabIndex={-1} id="native-extension-title">{view.descriptor.title}</h3>
        <Button variant="outline" onClick={() => closeView()}>{text('关闭设置页', 'Close settings page')}</Button>
      </div>
      {viewError && <StateSlot {...issueState(viewError.denied)} scope="section" title={text('无法打开隔离设置页', 'The isolated settings page could not be opened')} detail={viewError.message}
        actions={<Button disabled={!canOpen(view)} onClick={event => openView(view, origin.current ?? event.currentTarget)}>
          {text('重试打开', 'Try opening again')}</Button>} />}
      {viewLoading && <p role="status">{text('正在打开隔离设置页…', 'Opening the isolated settings page…')}</p>}
      <Suspense fallback={null}>
        <IsolatedNativePage key={pageKey(view) + ':' + viewAttempt} page={view} lifetime={scope.current?.signal}
          allowed={() => allowed(view)} canStart={() => canOpen(view)} onProblem={setViewError} onLoaded={setViewLoading}
          onExpired={() => setViewExpired(true)} />
      </Suspense>
      {viewExpired && !viewError && <div className="native-actions">
        <Button variant="outline" disabled={!canOpen(view)} onClick={event => openView(view, origin.current ?? event.currentTarget)}>
          {text('重新打开设置页', 'Reopen settings page')}
        </Button>
      </div>}
    </section>}
    {status && !readingPages && !entries.length && <StateSlot kind="empty" title={text('暂无中间件或扩展设置入口', 'No middleware or extension settings entries')} />}
    {status && <div className="native-actions"><Button variant="ghost" onClick={market}>
      {text('在扩展市场查看安装与更新', 'See installation and updates in the extension marketplace')}</Button></div>}
  </section>
}

interface NativeTool {
  name: string
  packageId: string
  id: string
  version: string
  descriptor: { name: string; description: string; inputSchema: NativeSchema; accountRequired: boolean }
}

interface NativeToolResult { isError: boolean; result?: unknown; error?: { code?: string; message?: string } }

function methodName(method: NativeMethod) {
  if (getLocale() === 'en' || /\p{Script=Han}/u.test(method.label)) return method.label
  const names: Record<string, string> = { 'api-key': 'API 密钥', browser: '浏览器授权', 'device-code': '设备码授权',
    form: '表单登录', manual: '手动导入', oauth: '浏览器授权', 'oauth-pkce': '浏览器授权', import: '导入快照' }
  return names[method.kind] ?? `登录方式（${method.id}）`
}

function AuthMethodsStatus({ methods }: { methods: NativeMethodAvailability[] }) {
  if (!methods.length) return <StateSlot kind="disabled" scope="row"
    title={text('此渠道未提供登录方式。', 'This channel does not provide a sign-in method.')} />
  return <ul className="native-auth-methods" aria-label={text('登录方式可用状态', 'Sign-in method availability')}>
    {methods.map(row => <li className="native-auth-method" key={row.method.id}>
      <span>{methodName(row.method)}</span>
      <Badge tone={row.available ? 'success' : 'warning'}>{row.available ? text('可用', 'Available') : text('不可用', 'Unavailable')}</Badge>
      {!row.available && <small>{row.reason && getLocale() === 'en' ? row.reason : row.missingCapabilities?.length
        ? text('缺少宿主能力：', 'Missing host capabilities: ') + row.missingCapabilities.join(', ')
        : text('当前环境无法使用此登录方式。', 'This sign-in method is unavailable in the current environment.')}</small>}
    </li>)}
  </ul>
}

type SnapshotImporter = {
  fileName?: string; kind: 'desktop' | 'cli'; setKind(value: 'desktop' | 'cli'): void; choose(file: File): Promise<void>; error?: string
}

function schemaLabel(id: string, label: string, sensitive?: boolean) {
  if (getLocale() === 'en' || /\p{Script=Han}/u.test(label)) return label
  const labels: Record<string, string> = { key: 'API 密钥', apiKey: 'API 密钥', token: '访问令牌', phone: '手机号', code: '验证码',
    url: '地址', email: '邮箱', password: '密码', selection: 'JSON 快照', query: '搜索关键词',
    includeSites: '限定网站', excludeSites: '排除网站', baseUrl: '服务地址', model: '模型', locale: '语言' }
  return labels[id] ?? `${sensitive ? '机密字段' : '输入字段'}（${id}）`
}

function Fields({ schema, values, onChange, disabled, importer, stringArrays = false }: {
  schema: NativeSchema; values: Record<string, any>; onChange(value: Record<string, any>): void
  disabled: boolean; importer?: SnapshotImporter; stringArrays?: boolean
}) {
  return <div className="native-fields">{inputFields(schema).map(field => {
    const setValue = (value: unknown) => onChange({ ...values, [field.id]: value })
    const stringArray = stringArrays && field.type === 'array' && field.items?.type === 'string'
    if (field.id === 'selection' && importer) return <div className="native-snapshot-import" key={field.id}>
      <Field label={text('JSON 快照来源', 'JSON snapshot source')}>{props =>
        <Select {...props} value={importer.kind} disabled={disabled} onChange={event => importer.setKind(event.target.value as 'desktop' | 'cli')}>
          <option value="desktop">{text('桌面账户快照', 'Desktop account snapshot')}</option>
          <option value="cli">{text('CLI 账户快照', 'CLI account snapshot')}</option>
        </Select>}</Field>
      <Field label={text('选择 JSON 快照', 'Choose JSON snapshot')} error={importer.error}
        help={importer.fileName ?? text('选择不超过 192 KiB 的 JSON 快照。桌面账户变更或服务重启后，请重新选择。', 'Choose a JSON snapshot up to 192 KiB. Select it again after account changes or a service restart.')}>
        {props => <Input {...props} type="file" accept=".json,application/json" required={field.required && !values.selection}
          disabled={disabled} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void importer.choose(file) }} />}
      </Field>
    </div>
    return <Field key={field.id} label={schemaLabel(field.id, field.label, field.sensitive) + (field.required ? ' *' : '')}
      help={stringArray ? text('每行一项，也可以用逗号分隔。', 'Enter one item per line or separate items with commas.') : undefined}>
      {props => {
        const value = values[field.id] ?? field.default
        if (stringArray) return <textarea {...props} rows={3} value={Array.isArray(value) ? value.join('\n') : String(value ?? '')}
          disabled={disabled} required={field.required}
          maxLength={field.maxItems ? field.maxItems * (field.items.maxLength ?? 253) + field.maxItems : undefined}
          onChange={event => setValue(event.target.value)} />
        if (!field.supported) return <span id={props.id} className="native-note">{text('当前宿主需要提供专用控件。', 'This field needs a dedicated host control.')}</span>
        if (field.enum) return <Select {...props} value={value ?? ''} disabled={disabled} required={field.required}
          onChange={event => setValue(event.target.value)}><option value="">{text('请选择', 'Select')}</option>
          {field.enum.map((option: unknown) => <option key={String(option)} value={String(option)}>{String(option)}</option>)}
        </Select>
        if (field.type === 'boolean') return <input {...props} type="checkbox" checked={value ?? false} disabled={disabled}
          onChange={event => setValue(event.target.checked)} />
        return <Input {...props} type={field.sensitive ? 'password' : field.type === 'string' ? 'text' : 'number'}
          autoComplete="off" spellCheck={false} value={value ?? ''} required={field.required} minLength={field.minLength}
          maxLength={field.maxLength} min={field.minimum} max={field.maximum} step={field.type === 'integer' ? 1 : 'any'}
          disabled={disabled} onChange={event => setValue(event.target.value)} />
      }}
    </Field>
  })}</div>
}

function toolInput(schema: NativeSchema, values: Record<string, any>) {
  const result: Record<string, any> = {}, required = new Set(schema.required ?? [])
  for (const [id, descriptor] of Object.entries(schema.properties ?? {}) as [string, any][]) {
    if (descriptor.type === 'array' && descriptor.items?.type === 'string') {
      let items = values[id] ?? descriptor.default
      if (typeof items === 'string') items = items.split(/[\r\n,，、]+/).map((value: string) => value.trim()).filter(Boolean)
      if (items === undefined) {
        if (required.has(id) || descriptor.minItems > 0) throw new Error(`INPUT_REQUIRED: ${descriptor.title ?? id}`)
        continue
      }
      if (!Array.isArray(items) || descriptor.minItems !== undefined && items.length < descriptor.minItems || descriptor.maxItems !== undefined && items.length > descriptor.maxItems || items.some((item: unknown) => typeof item !== 'string' || descriptor.items.minLength !== undefined && item.length < descriptor.items.minLength || descriptor.items.maxLength !== undefined && item.length > descriptor.items.maxLength || descriptor.items.enum && !descriptor.items.enum.includes(item))) throw new Error(`INPUT_INVALID: ${descriptor.title ?? id}`)
      if (items.length === 0) {
        if (required.has(id) || descriptor.minItems > 0) throw new Error(`INPUT_REQUIRED: ${descriptor.title ?? id}`)
        continue
      }
      result[id] = items
    } else {
      Object.assign(result, formInput({ properties: { [id]: descriptor }, required: required.has(id) ? [id] : [] }, values))
    }
  }
  return result
}

function NativeLogin({ channel, account, offline, onClose, onChanged }: {
  channel: NativeChannel; account?: NativeAccount; offline: boolean; onClose(): void; onChanged(): Promise<void>
}) {
  const firstMethod = channel.authMethods.find(row => row.available)?.method
  const [methodId, setMethod] = useState(firstMethod?.id ?? '')
  const [values, setValues] = useState<Record<string, any>>({})
  const [session, setSession] = useState<NativeSession>()
  const [presentation, setPresentation] = useState<NativePresentation>()
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [importKind, setImportKind] = useState<'desktop' | 'cli'>(() => importKindFor(firstMethod))
  const [snapshot, setSnapshot] = useState<(NativeImportSelection & { name: string })>()
  const [snapshotError, setSnapshotError] = useState('')
  const [deadlineReached, setDeadlineReached] = useState(false)
  const live = useRef(true), pending = useRef<AbortController | undefined>(undefined)
  const sessionRef = useRef<NativeSession | undefined>(undefined)
  const selectedMethod = channel.authMethods.find(row => row.method.id === methodId)
  const schema = session ? presentation?.inputSchema ?? {} : selectedMethod?.method.inputSchema ?? {}
  const active = authPending(session)
  const url = presentationUrl(presentation?.url)

  useLayoutEffect(() => {
    live.current = true
    return () => {
      live.current = false
      pending.current?.abort()
      const current = sessionRef.current
      if (current && authPending(current)) void call(channel, 'auth.cancel', sessionParams(current)).catch(() => {})
    }
  }, [])

  const receive = async (next: NativeSession, signal: AbortSignal) => {
    if (!live.current || signal.aborted) return
    const previousState = sessionRef.current?.state
    sessionRef.current = next
    setSession(next); setValues({}); setSnapshot(undefined); setSnapshotError('')
    if (authPending(next)) {
      const value = await call<NativePresentation>(channel, 'auth.presentation', sessionParams(next), signal)
      if (live.current && !signal.aborted) setPresentation(value)
    } else {
      setPresentation(undefined)
      if (next.state === 'completed' && previousState !== 'completed') await onChanged()
    }
  }
  const snapshotExpired = text('所选快照已失效，请重新选择文件。', 'The selected snapshot expired. Choose the file again.')
  useEffect(() => {
    if (!snapshot) return
    const timer = setTimeout(() => {
      setSnapshot(undefined); setSnapshotError(snapshotExpired)
    }, Math.max(0, snapshot.expiresAt - Date.now()))
    return () => clearTimeout(timer)
  }, [snapshot, snapshotExpired])

  const chooseSnapshot = async (file: File) => {
    if (pending.current || offline) return
    const controller = new AbortController()
    pending.current = controller; setBusy(true); setError(''); setSnapshot(undefined); setSnapshotError('')
    try {
      // Check size before reading. Only the opaque reference and file name
      // survive this operation in UI memory.
      if (file.size < 1 || file.size > 192 * 1024) throw new Error('IMPORT_FILE_SIZE_INVALID')
      const value = parseImportSnapshot(await file.text(), file.size)
      if (controller.signal.aborted) return
      const result = await call<NativeImportSelection>(channel, 'imports.select', { kind: importKind, value }, controller.signal)
      if (typeof result?.selection !== 'string' || !result.selection || !Number.isSafeInteger(result.expiresAt)) throw new Error('IMPORT_SELECTION_INVALID')
      if (result.expiresAt <= Date.now()) throw new Error('NATIVE_AUTH_IMPORT_SELECTION_REQUIRED')
      if (live.current && !controller.signal.aborted) setSnapshot({ ...result, name: file.name })
    } catch (reason) {
      if (live.current && !controller.signal.aborted) {
        const code = nativeDiagnostic(reason)
        setSnapshotError(code === 'IMPORT_FILE_SIZE_INVALID'
          ? text('请选择不超过 192 KiB 的非空 JSON 文件。', 'Choose a nonempty JSON file no larger than 192 KiB.')
          : code?.startsWith('IMPORT_JSON_') ? text('文件必须是有效的 JSON 对象。', 'The file must contain a valid JSON object.')
            : code === 'NATIVE_AUTH_IMPORT_SELECTION_REQUIRED' ? snapshotExpired : operationFailure(reason))
      }
    } finally {
      if (pending.current === controller) { pending.current = undefined; if (live.current) setBusy(false) }
    }
  }

  const run = async (operation: 'begin' | 'step' | 'cancel' | 'get', event?: FormEvent) => {
    event?.preventDefault()
    const current = sessionRef.current
    if (!live.current || offline || operation === 'begin' && !selectedMethod?.available ||
        operation !== 'begin' && (!current || !authPending(current))) return
    if (operation === 'step' && current && current.expiresAt <= Date.now()) return
    if (pending.current && operation !== 'get') return
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller; setBusy(true); setError('')
    const { signal } = controller
    try {
      let input
      if (operation === 'begin' || operation === 'step') {
        if (snapshot && snapshot.expiresAt <= Date.now()) {
          setSnapshot(undefined); setSnapshotError(snapshotExpired); return
        }
        input = formInput(schema, { ...values, ...(snapshot ? { selection: snapshot.selection } : {}) })
        setValues({}); setSnapshot(undefined)
      }
      const next = await call<NativeSession>(channel, `auth.${operation}`, operation === 'begin'
        ? { methodId, input, ...(account ? { accountRef: account.accountRef, expectedRevision: account.revision } : {}) }
        : { ...sessionParams(current!), ...(operation === 'step' ? { input } : {}) }, signal)
      await receive(next, signal)
    } catch (reason) {
      if (!live.current || signal.aborted || nativeHttpStatus(reason) === 401) return
      if (nativeDiagnostic(reason) === 'NATIVE_AUTH_IMPORT_SELECTION_REQUIRED') setSnapshotError(snapshotExpired)
      else setError(operationFailure(reason))
      // A rejected step can already have ended the transaction on the host.
      if (operation !== 'get' && ![401, 403].includes(nativeHttpStatus(reason) ?? 0) && sessionRef.current) try {
        const current = await call<NativeSession>(channel, 'auth.get', sessionParams(sessionRef.current), signal)
        await receive(current, signal)
      } catch { /* The original operation error stays visible if reconciliation also fails. */ }
    } finally {
      if (pending.current === controller) { pending.current = undefined; if (live.current) setBusy(false) }
    }
  }

  useEffect(() => {
    if (!active || !session || deadlineReached || !Number.isSafeInteger(session.expiresAt)) return
    const timer = setTimeout(() => {
      setDeadlineReached(true)
      if (offline) pending.current?.abort()
      else void run('get')
    }, Math.max(0, session.expiresAt - Date.now()))
    return () => clearTimeout(timer)
  }, [session, active, offline, deadlineReached])

  useEffect(() => {
    if (!active || !deadlineReached || offline) return
    // Recheck after reconnecting if the deadline passed while disconnected.
    if (!pending.current) void run('get')
  }, [offline])

  useEffect(() => {
    if (!active || busy || offline || deadlineReached || !presentation?.pollIntervalMs || inputFields(schema).some(field => field.required)) return
    const timer = setTimeout(() => void run('step'), Math.max(1000, Math.min(presentation.pollIntervalMs!, 30000)))
    return () => clearTimeout(timer)
  }, [session, presentation, busy, offline, deadlineReached])

  const restart = () => {
    sessionRef.current = undefined
    setSession(undefined); setPresentation(undefined); setValues({}); setSnapshot(undefined); setSnapshotError('')
    setError(''); setDeadlineReached(false)
  }
  const changeMethod = (value: string) => {
    setMethod(value); setValues({}); setSnapshot(undefined); setSnapshotError(''); setError('')
    setImportKind(importKindFor(channel.authMethods.find(row => row.method.id === value)?.method))
  }
  return <WorkbenchDialog title={`${text('登录', 'Sign in to')} ${channel.name}`} onClose={onClose}>
    <div className="native-dialog-body" data-native-login-state={session?.state ?? (busy ? 'starting' : 'input')}>
      <p className="native-note"><ShieldCheck size={16} aria-hidden="true" />
        {text('登录凭据由本机宿主管理。', 'Credentials are managed by the local host.')}</p>
      {offline && <StateSlot kind="offline" title={text('连接恢复后可继续授权', 'Authorization can continue when the connection returns')} />}
      {session && <p role="status" className="native-login-phase">
        <Badge tone={session.state === 'completed' ? 'success' : 'neutral'}>{stateName(session.state)}</Badge>
        {active && Number.isFinite(new Date(session.expiresAt).getTime()) && <time dateTime={new Date(session.expiresAt).toISOString()}>{text('截止', 'Expires')} {new Date(session.expiresAt).toLocaleTimeString()}</time>}
      </p>}
      {active && !deadlineReached && <>
        {presentation?.message && <p className="native-note">{getLocale() === 'en' || /\p{Script=Han}/u.test(presentation.message)
          ? presentation.message : text('请按所选登录方式完成授权。', 'Follow the instructions for the selected sign-in method.')}</p>}
        {url && <a className="ui-button ui-button-outline" href={url} target="_blank" rel="noopener noreferrer">{text('打开授权页面', 'Open authorization page')}<ExternalLink size={14} aria-hidden="true" /></a>}
        {presentation?.userCode && <p>{text('在授权页面输入', 'Enter on the authorization page')} <code className="native-user-code">{presentation.userCode}</code></p>}
      </>}
      {active && deadlineReached && <StateSlot kind="disabled" title={text('已到授权截止时间', 'Authorization deadline reached')}
        detail={text('重新查询宿主可确认本次授权结果。', 'Check with the host to confirm the result.')}
        actions={<Button variant="outline" busy={busy} disabled={offline} onClick={() => void run('get')}>{text('查询结果', 'Check result')}</Button>} />}
      {(session?.error || error) && <InlineNotice tone="error" role="alert">
        {error || localizedServerText(session?.error?.code || session?.error?.message, 'manage.failed')}
      </InlineNotice>}
      {session?.state === 'expired' && <p className="native-note">{text('本次授权已过期，可以重新开始登录。', 'This authorization expired. You can start sign-in again.')}</p>}
      {!session || active && !deadlineReached ? <form onSubmit={event => void run(session ? 'step' : 'begin', event)}>
        <FieldGroup label={session ? text('授权信息', 'Authorization details') : text('登录信息', 'Sign-in details')} disabled={busy || offline}>
          {!session && <Field label={text('登录方式', 'Sign-in method')}>{props =>
            <Select {...props} value={methodId} onChange={event => changeMethod(event.target.value)}>
              {channel.authMethods.map(row => <option key={row.method.id} value={row.method.id} disabled={!row.available}>{methodName(row.method)}</option>)}
            </Select>}</Field>}
          <Fields schema={schema} values={{ ...values, ...(snapshot ? { selection: snapshot.selection } : {}) }}
            onChange={setValues} disabled={busy || offline} importer={{ fileName: snapshot?.name, kind: importKind, error: snapshotError,
              setKind: value => { setImportKind(value); setSnapshot(undefined); setSnapshotError('') }, choose: chooseSnapshot }} />
        </FieldGroup>
        <div className="native-actions">
          <Button type="submit" busy={busy} disabled={offline || !selectedMethod?.available || inputFields(schema).some(field => !field.supported)}>
            {session ? text('继续 / 检查授权', 'Continue / check authorization') : text('开始登录', 'Start sign-in')}
          </Button>
          {active && !busy && <Button variant="outline" disabled={offline} onClick={() => void run('cancel')}>{text('取消登录', 'Cancel sign-in')}</Button>}
          {busy && <Button variant="outline" onClick={onClose}>{text('取消当前登录', 'Cancel current sign-in')}</Button>}
        </div>
      </form> : <div className="native-actions">
        {session?.state !== 'completed' && !active && <Button variant="outline" onClick={restart}>{text('重新开始登录', 'Start sign-in again')}</Button>}
        <Button onClick={onClose}>{text('关闭', 'Close')}</Button>
      </div>}
    </div>
  </WorkbenchDialog>
}

type AccountIssue = { message: string; denied: boolean }
type ReadStage = 'loading' | 'ready' | 'empty' | 'error' | 'unavailable'

function accountIssue(reason: unknown): AccountIssue {
  return { message: operationFailure(reason), denied: nativeHttpStatus(reason) === 403 }
}

function IssueSlot({ title, issue }: { title: string; issue: AccountIssue }) {
  return <StateSlot {...issueState(issue.denied)} scope="row"
    title={title} detail={issue.message} />
}

function AuthCapabilities({ channel, offline, busy, account, onLogin }: {
  channel: NativeChannel; offline: boolean; busy?: boolean; account?: NativeAccount; onLogin(account?: NativeAccount): void
}) {
  const missing = !channel.authMethods.some(row => row.available)
  const blocked = ['disabled', 'error'].includes(channel.state)
  return <section className="native-detail-section">
    <h3>{text('登录能力', 'Sign-in capabilities')}</h3>
    <AuthMethodsStatus methods={channel.authMethods} />
    {(blocked || missing || offline) && <p className="native-note" id="native-login-unavailable">{offline
      ? text('连接恢复后可登录。', 'Sign-in is available when the connection returns.')
      : blocked ? text('渠道恢复后可登录。', 'Sign-in is available when the channel is restored.')
        : text('当前宿主没有可用的登录方式。', 'The current host has no available sign-in method.')}</p>}
    <div className="native-actions">
      <Button disabled={busy || blocked || missing || offline} aria-describedby={blocked || missing || offline ? 'native-login-unavailable' : undefined}
        onClick={() => onLogin()}><KeyRound size={14} aria-hidden="true" />{text('添加账户', 'Add account')}</Button>
      {account && <Button variant="outline" disabled={busy || blocked || missing || offline || !account.enabled}
        aria-describedby={!account.enabled ? 'native-account-availability' : undefined}
        onClick={() => onLogin(account)}>{text('重新登录', 'Sign in again')}</Button>}
    </div>
  </section>
}

function usageNumber(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString(getLocale() === 'en' ? 'en' : 'zh-CN') : text('未知', 'Unknown')
}

function UsageReadout({ usage }: { usage: NativeUsage }) {
  return <div className="native-usage" role="status" aria-label={text('额度结果', 'Usage result')}>
    {usage.state === 'known' ? <dl>
      <div><dt>{text('余额', 'Credits')}</dt><dd>{usageNumber(usage.credits)}</dd></div>
      <div><dt>{text('调用', 'Calls')}</dt><dd>{usageNumber(usage.calls)}</dd></div>
    </dl> : <p className="native-note">{text('额度未知，请以官方账户页面为准。', 'Usage is unknown. Check the official account page.')}</p>}
    {usage.windows.map(window => <p key={window.id}><code>{window.id}</code> · {window.state === 'known'
      ? `${usageNumber(window.remaining)} / ${usageNumber(window.limit)} ${window.unit}` : text('未知', 'Unknown')}</p>)}
    {typeof usage.fetchedAt === 'number' && Number.isFinite(new Date(usage.fetchedAt).getTime()) &&
      <small><time dateTime={new Date(usage.fetchedAt).toISOString()}>{new Date(usage.fetchedAt).toLocaleString()}</time></small>}
  </div>
}

function actionName(action: NativeAction) {
  if (getLocale() === 'en' || /\p{Script=Han}/u.test(action.label)) return action.label
  return action.kind === 'checkin' ? '签到' : `账户操作（${action.id}）`
}

function operationName(kind: string) {
  if (getLocale() === 'en') return kind
  const names: Record<string, string> = { chat: '对话', responses: '响应', messages: '消息', embedding: '向量嵌入', rerank: '重排序',
    decision: '决策', image: '图像', video: '视频', audio: '音频', action: '操作', tool: '工具' }
  return names[kind] ?? text('未知能力', 'Unknown capability')
}

function toolName(tool: NativeTool) {
  if (getLocale() === 'en' || /\p{Script=Han}/u.test(tool.descriptor.name)) return tool.descriptor.name
  if (tool.id === 'search') return '搜索'
  return `工具（${tool.id}）`
}

function AccountIdentity({ account }: { account: NativeAccount }) {
  const available = account.enabled && account.state === 'ready'
  return <>
    <div className="native-section-heading native-account-identity">
      <div><h4>{account.label}</h4>{account.maskedHint && <p>{account.maskedHint}</p>}</div>
      <Badge tone={available ? 'success' : 'neutral'}>{account.enabled ? stateName(account.state) : stateName('disabled')}</Badge>
    </div>
    {account.error && <InlineNotice tone="error" role="alert">{localizedServerText(account.error.code || account.error.message, 'manage.failed')}</InlineNotice>}
    {!available && <p className="native-note" id="native-account-availability">{!account.enabled
      ? text('启用账户后可登录、读取模型和额度。', 'Enable this account to sign in and load models and usage.')
      : text('账户就绪后可读取模型、工具和额度。', 'Models, tools and usage are available when the account is ready.')}</p>}
  </>
}

function NativeAccountPanel({ channel, account, host, offline, onChanged, onLogin, onAccountFilter, accountFilterRef }: {
  channel: NativeChannel; account: NativeAccount; host: Host; offline: boolean; onChanged(): Promise<void>
  onLogin(account?: NativeAccount): void; onAccountFilter(value: string): void; accountFilterRef: { current: HTMLSelectElement | null }
}) {
  const [models, setModels] = useState<NativeModel[]>([]), [usage, setUsage] = useState<NativeUsage>()
  const [mode, setMode] = useState(account.modelAllowlist?.length ? 'selected' : 'all'), [selected, setSelected] = useState(account.modelAllowlist ?? [])
  const [label, setLabel] = useState(account.label), [busy, setBusy] = useState(''), [message, setMessage] = useState('')
  const [error, setError] = useState<(AccountIssue & { section: 'models' | 'usage' | 'tools' | 'maintenance' })>()
  const [result, setResult] = useState<ModelTestResult>(), [confirm, setConfirm] = useState<'logout' | 'remove'>(), [action, setAction] = useState<NativeAction>()
  const [actionResult, setActionResult] = useState(''), [actionValues, setActionValues] = useState<Record<string, any>>({})
  const live = useRef(true), pending = useRef<{ controller: AbortController; requiresProvider?: boolean } | undefined>(undefined)
  const modelPending = useRef<AbortController | undefined>(undefined), toolPending = useRef<AbortController | undefined>(undefined)
  const activeAccountKey = accountKey(account.accountRef)
  const providerDisabled = channel.state === 'disabled'
  const providerRestriction = providerDisabled ? 'native-provider-disabled' : undefined
  const available = !providerDisabled && account.enabled && account.state === 'ready'
  const writable = !busy && !offline
  const modelControlsDisabled = providerDisabled || !writable
  const isSearch1Api = channel.packageId === 'tools-search1api'
  const [modelState, setModelState] = useState<ReadStage>(available ? 'loading' : 'unavailable')
  const [modelError, setModelError] = useState<AccountIssue>()
  const [tools, setTools] = useState<NativeTool[]>([]), [toolState, setToolState] = useState<ReadStage>(available ? 'loading' : 'unavailable')
  const [toolError, setToolError] = useState<AccountIssue>(), [activeTool, setActiveTool] = useState<NativeTool>()
  const [toolValues, setToolValues] = useState<Record<string, any>>({}), [toolResult, setToolResult] = useState('')

  useEffect(() => {
    setLabel(account.label); setSelected(account.modelAllowlist ?? []); setMode(account.modelAllowlist?.length ? 'selected' : 'all')
  }, [account.revision])
  useLayoutEffect(() => {
    live.current = true
    return () => {
      live.current = false
      pending.current?.controller.abort(); modelPending.current?.abort(); toolPending.current?.abort()
    }
  }, [])
  useLayoutEffect(() => {
    if (providerDisabled && pending.current?.requiresProvider) pending.current.controller.abort()
  }, [providerDisabled])

  const loadModels = useCallback(async (method: 'models.list' | 'models.refresh') => {
    if (!available || offline) return
    modelPending.current?.abort()
    const controller = new AbortController(), { signal } = controller
    modelPending.current = controller
    setModelState('loading'); setModelError(undefined)
    try {
      const value = await call<NativeModel[]>(channel, method, { accountRef: account.accountRef }, signal)
      if (!Array.isArray(value)) throw new Error('NATIVE_MODELS_RESPONSE_INVALID')
      if (live.current && !signal.aborted) {
        setModels(value); setModelState(value.length ? 'ready' : 'empty')
      }
    } catch (reason) {
      if (live.current && !signal.aborted && nativeHttpStatus(reason) !== 401) {
        const issue = accountIssue(reason)
        if (issue.denied) setModels([])
        setModelError(issue); setModelState('error')
      }
      throw reason
    } finally {
      if (modelPending.current === controller) modelPending.current = undefined
    }
  }, [activeAccountKey, channel.packageId, channel.providerId, available, offline])

  const loadTools = useCallback(async () => {
    if (!available || offline) return
    toolPending.current?.abort()
    const controller = new AbortController(), { signal } = controller
    toolPending.current = controller
    setToolState('loading'); setToolError(undefined)
    try {
      const value = await call<NativeTool[]>(channel, 'tools.list', { accountRef: account.accountRef }, signal)
      if (!Array.isArray(value)) throw new Error('NATIVE_TOOLS_RESPONSE_INVALID')
      if (live.current && !signal.aborted) {
        setTools(value); setToolState(value.length ? 'ready' : 'empty')
      }
    } catch (reason) {
      if (live.current && !signal.aborted && nativeHttpStatus(reason) !== 401) {
        const issue = accountIssue(reason)
        if (issue.denied) { setTools([]); setActiveTool(undefined); setToolValues({}); setToolResult('') }
        setToolError(issue); setToolState('error')
      }
    } finally {
      if (toolPending.current === controller) toolPending.current = undefined
    }
  }, [activeAccountKey, channel.packageId, channel.providerId, available, offline])

  useEffect(() => {
    if (!available) {
      setModelState('unavailable'); setModels([]); setModelError(undefined); setResult(undefined); setUsage(undefined)
      setToolState('unavailable'); setTools([]); setActiveTool(undefined); setToolValues({}); setToolResult('')
      setAction(undefined); setActionValues({}); setActionResult('')
    } else if (!offline) {
      void loadModels('models.list').catch(() => {})
      if (isSearch1Api) void loadTools()
    }
    return () => { modelPending.current?.abort(); toolPending.current?.abort() }
  }, [available, offline, isSearch1Api, loadModels, loadTools])

  const run = async (operation: string, section: NonNullable<typeof error>['section'], job: (signal: AbortSignal) => Promise<unknown>,
    options: { changed?: boolean; success?: string; localError?: boolean; requiresProvider?: boolean } = {}) => {
    if (pending.current || offline || providerDisabled && options.requiresProvider) return
    const controller = new AbortController(), { signal } = controller
    pending.current = { controller, requiresProvider: options.requiresProvider }
    setBusy(operation); setError(undefined); setMessage(''); setConfirm(undefined)
    try {
      await job(signal)
      if (!live.current || signal.aborted) return
      setMessage(options.success ?? text('操作完成', 'Operation completed'))
      if (options.changed) await onChanged()
    } catch (reason) {
      if (live.current && !signal.aborted && nativeHttpStatus(reason) !== 401 && !options.localError) {
        setError({ ...accountIssue(reason), section })
        if (section === 'usage' && nativeHttpStatus(reason) === 403) setUsage(undefined)
      }
    } finally {
      if (pending.current?.controller === controller) pending.current = undefined
      if (live.current) setBusy('')
    }
  }
  const update = (patch: Partial<Pick<NativeAccount, 'label' | 'enabled' | 'modelAllowlist'>>, section: NonNullable<typeof error>['section'] = 'maintenance') =>
    run('save', section, signal => call(channel, 'accounts.update', { accountRef: account.accountRef, patch: { expectedRevision: account.revision, ...patch } }, signal),
      { changed: true, requiresProvider: patch.enabled === true || patch.modelAllowlist !== undefined })
  const problem = (section: NonNullable<typeof error>['section']) => error?.section === section
    ? <IssueSlot title={text('无法完成操作', 'The operation could not be completed')} issue={error} /> : null

  const modelPermissions = (model: NativeModel) => !account.modelAllowlist?.length || account.modelAllowlist.includes(model.id) ||
    Boolean(model.upstreamId && account.modelAllowlist.includes(model.upstreamId))

  return <>
    <AuthCapabilities channel={channel} offline={offline} busy={!!busy} account={account} onLogin={onLogin} />
    <section className="native-detail-section native-models" aria-labelledby="native-models-title">
      <h3 id="native-models-title">{text('模型与额度', 'Models and usage')}</h3>
      {providerDisabled && <p className="native-note" id={providerRestriction}>
        {text('此原生提供方已关闭。重新启用后可读取额度、管理模型和刷新授权。',
          'This native provider is disabled. Re-enable it to read quotas, manage models, or refresh authorization.')}
      </p>}
      <FieldGroup label={text('账户模型', 'Account models')}>
        <Field label={text('筛选账号', 'Filter by account')} describedBy={providerRestriction}>{props =>
          <Select {...props} ref={accountFilterRef} aria-label={text('按账号筛选模型', 'Filter models by account')}
            disabled={providerDisabled} aria-disabled={providerDisabled || undefined}
            value={activeAccountKey} onChange={event => { if (!providerDisabled) onAccountFilter(event.target.value) }}>
            {channel.accounts.map(row => <option key={accountKey(row.accountRef)} value={accountKey(row.accountRef)}>{row.label}</option>)}
          </Select>}</Field>
        <div className="native-actions">
          <Button variant="outline" disabled={!writable || !available} busy={!providerDisabled && busy === 'models'}
            aria-describedby={providerRestriction}
            onClick={() => void run('models', 'models', () => loadModels('models.refresh'), { changed: true, localError: true, requiresProvider: true })}>
            <RefreshCw size={14} aria-hidden="true" />{text('刷新模型', 'Refresh models')}
          </Button>
          <Button variant="ghost" onClick={() => host.navigate('models')}>{text('打开模型总览', 'Open model catalog')}</Button>
        </div>
        {modelState === 'loading' && available && !offline && <StateSlot kind="loading" scope="row" title={text('正在读取此账户的模型…', 'Loading models for this account…')} />}
        {modelState === 'empty' && <StateSlot kind="empty" scope="row" title={text('此账户当前没有可用模型。', 'This account has no available models.')} />}
        {modelState === 'error' && modelError && <IssueSlot title={text('读取此账户的模型失败', 'Could not load this account’s models')} issue={modelError} />}
        <div className="native-actions native-model-mode">
          <label><input type="radio" name="native-model-mode" checked={mode === 'all'} disabled={modelControlsDisabled} aria-describedby={providerRestriction} onChange={() => setMode('all')} />
            {text('全部模型（包括以后新增）', 'All models, including future additions')}</label>
          <label><input type="radio" name="native-model-mode" checked={mode === 'selected'} disabled={modelControlsDisabled} aria-describedby={providerRestriction} onChange={() => setMode('selected')} />
            {text('仅所选模型', 'Selected models only')}</label>
        </div>
        {mode === 'selected' && selected.length === 0 && <p className="native-note" id="native-model-selection-note">
          {text('请至少选择一个模型。如需停用所有模型，请停用账户。', 'Select at least one model. Disable the account to stop all requests.')}</p>}
        {models.map(model => <div className="native-model-row" key={model.id}>
          <label><input type="checkbox" checked={mode === 'all' || selected.includes(model.id) || !!model.upstreamId && selected.includes(model.upstreamId)}
            disabled={modelControlsDisabled || mode === 'all'} aria-describedby={providerRestriction}
            onChange={event => setSelected(current => event.target.checked ? [...new Set([...current, model.id])] : current.filter(id => id !== model.id && id !== model.upstreamId))} />
            <span><strong>{model.name ?? model.id}</strong><code>{model.id}</code>
              <small>{model.operationKinds.map(operationName).join(' · ')}
                {typeof model.contextWindow === 'number' && <> · {text('上下文', 'Context')} {usageNumber(model.contextWindow)}</>}</small>
            </span></label>
          <Button variant="ghost"
            disabled={!writable || !available || !model.operationKinds.includes('chat') || !modelPermissions(model)}
            aria-describedby={providerRestriction}
            title={!model.operationKinds.includes('chat') ? text('此模型未声明对话调用。', 'This model does not declare chat support.')
              : !modelPermissions(model) ? text('先保存包含此模型的选择。', 'Save a selection that includes this model first.') : undefined}
            onClick={() => void run('test', 'models', async signal => {
              setResult(undefined)
              const value = await host.testModel(publicModelId(channel, model), signal)
              if (!signal.aborted) setResult(value)
            }, { success: text('调用已结束', 'Request finished'), requiresProvider: true })}>{text('测试调用', 'Test request')}</Button>
        </div>)}
        <div className="native-actions">
          <Button disabled={modelControlsDisabled || mode === 'selected' && selected.length === 0}
            aria-describedby={providerRestriction ?? (mode === 'selected' && !selected.length ? 'native-model-selection-note' : undefined)}
            onClick={() => void update({ modelAllowlist: mode === 'all' ? [] : selected }, 'models')}>{text('保存模型选择', 'Save model selection')}</Button>
        </div>
        {models.some(model => model.operationKinds.includes('chat')) && <p className="native-note">
          {text('测试使用统一路由，可能选择同渠道的其他就绪账户。', 'Tests use the shared route and may choose another ready account in this channel.')}</p>}
        {problem('models')}
        {result && <div className="native-test-result" role="status"><strong>{result.ok ? text('调用成功', 'Request succeeded') : text('调用失败', 'Request failed')}</strong>
          <pre>{result.ok ? result.text : localizedServerText(result.text, 'manage.failed')}</pre><small>{result.latencyMs} ms</small></div>}
      </FieldGroup>
      <FieldGroup label={text('额度', 'Usage')}>
        <Button variant="outline" disabled={!writable || !available} busy={!providerDisabled && busy === 'usage'}
          aria-describedby={providerRestriction}
          onClick={() => void run('usage', 'usage', async signal => {
            const value = await call<NativeUsage>(channel, 'usage.read', { accountRef: account.accountRef }, signal)
            if (!Array.isArray(value?.windows)) throw new Error('NATIVE_USAGE_RESPONSE_INVALID')
            if (!signal.aborted) setUsage(value)
          }, { requiresProvider: true })}>{text('读取额度', 'Read usage')}</Button>
        {usage && <UsageReadout usage={usage} />}
        {problem('usage')}
      </FieldGroup>
    </section>
    {isSearch1Api && <section className="native-detail-section native-tools" aria-busy={toolState === 'loading' && !offline}>
      <div className="native-section-heading">
        <h3>{text('Search1API 工具', 'Search1API tools')}</h3>
        <Button variant="outline" disabled={!writable || !available || toolState === 'loading'}
          aria-describedby={providerRestriction} onClick={() => void loadTools()}>
          <RefreshCw size={14} aria-hidden="true" />{text('刷新工具', 'Refresh tools')}</Button>
      </div>
      {toolState === 'loading' && available && !offline && <StateSlot kind="loading" scope="row" title={text('正在读取此账户可用的工具…', 'Loading tools available to this account…')} />}
      {toolState === 'empty' && <StateSlot kind="empty" scope="row" title={text('宿主返回的工具列表为空。', 'The host returned no tools for this account.')} />}
      {toolState === 'error' && toolError && <IssueSlot title={text('读取工具失败', 'Could not load tools')} issue={toolError} />}
      {tools.map(row => <article className="native-tool-row" key={row.name}>
        <div><h4>{toolName(row)}</h4><code>{row.name}</code>
          {(getLocale() === 'en' || /\p{Script=Han}/u.test(row.descriptor.description)) && <p>{row.descriptor.description}</p>}</div>
        <Button variant="outline" disabled={!writable || !available} onClick={() => {
          setActiveTool(row); setToolValues({}); setToolResult(''); setError(undefined)
        }}>{text('使用工具', 'Use tool')}</Button>
      </article>)}
      {activeTool && <form className="native-tool-form" onSubmit={event => {
        event.preventDefault()
        void run('tool', 'tools', async signal => {
          setToolResult('')
          const response = await call<NativeToolResult>(channel, 'tools.call', {
            name: activeTool.name, input: toolInput(activeTool.descriptor.inputSchema, toolValues), accountRef: account.accountRef,
          }, signal)
          if (response.isError) throw new Error(response.error?.code ?? 'TOOL_CALL_FAILED')
          if (!signal.aborted) { setToolResult(JSON.stringify(response.result ?? null, null, 2).slice(0, 8192)); setActiveTool(undefined); setToolValues({}) }
        }, { success: text('工具调用已完成', 'Tool call completed'), requiresProvider: true })
      }}>
        <FieldGroup label={toolName(activeTool)} disabled={!writable || providerDisabled}>
          <Fields schema={activeTool.descriptor.inputSchema} values={toolValues} onChange={setToolValues} disabled={!writable} stringArrays />
          <div className="native-actions">
            <Button type="submit" disabled={!writable || inputFields(activeTool.descriptor.inputSchema).some(field => !field.supported && !(field.type === 'array' && field.items?.type === 'string'))}>{text('执行工具', 'Run tool')}</Button>
            <Button variant="ghost" onClick={() => { setActiveTool(undefined); setToolValues({}) }}>{text('取消', 'Cancel')}</Button>
          </div>
        </FieldGroup>
      </form>}
      {problem('tools')}
      {toolResult && <div className="native-test-result" role="status" aria-label={text('工具调用结果', 'Tool call result')}><pre>{toolResult}</pre></div>}
    </section>}
    <section className="native-detail-section">
      <h3>{text('维护', 'Maintenance')}</h3>
      <FieldGroup label={text('账户设置', 'Account settings')} disabled={!writable}>
        <Field label={text('账户名称', 'Account name')}>{props =>
          <span className="native-account-name-control">
            <Input {...props} value={label} maxLength={128} onChange={event => setLabel(event.target.value)} />
          </span>}</Field>
        <div className="native-actions">
          <Button variant="outline" disabled={!label.trim() || label.trim() === account.label}
            onClick={() => void update({ label: label.trim() })}>{text('保存名称', 'Save name')}</Button>
          <Button variant="outline" disabled={providerDisabled && !account.enabled}
            aria-describedby={!account.enabled ? providerRestriction : undefined} onClick={() => void update({ enabled: !account.enabled })}>
            {account.enabled ? text('停用账户', 'Disable account') : text('启用账户', 'Enable account')}</Button>
          <Button variant="outline" disabled={providerDisabled || !account.enabled || account.state === 'logged-out'}
            aria-describedby={providerRestriction} onClick={() => void run('refresh', 'maintenance',
              signal => call(channel, 'accounts.refresh', { accountRef: account.accountRef, expectedRevision: account.revision }, signal),
              { changed: true, requiresProvider: true })}>
            {text('刷新授权', 'Refresh authorization')}</Button>
          <Button variant="ghost" disabled={account.state === 'logged-out'} onClick={() => setConfirm('logout')}>{text('退出登录', 'Sign out')}</Button>
          <Button variant="ghost" onClick={() => setConfirm('remove')}>{text('移除账户', 'Remove account')}</Button>
        </div>
      </FieldGroup>
      {channel.actions.length > 0 && <FieldGroup label={text('渠道操作', 'Channel actions')}>
        <div className="native-actions">
          {channel.actions.map(row => <Button key={row.id} data-native-action={row.id} variant="outline"
            disabled={!writable || !available} onClick={() => { setAction(row); setActionValues({}); setActionResult('') }}>
            {actionName(row)}</Button>)}
        </div>
        {action && <form onSubmit={event => {
          event.preventDefault()
          void run('action', 'maintenance', async signal => {
            const id = crypto.randomUUID()
            const response = await call<{ state: string; result?: unknown; error?: { code?: string } }>(channel, 'actions.invoke', {
              requestId: id, idempotencyKey: id, actionId: action.id, accountRef: account.accountRef, input: formInput(action.inputSchema, actionValues), state: 'pending',
            }, signal)
            if (response.state !== 'succeeded') throw new Error(response.error?.code ?? 'NATIVE_ACTION_FAILED')
            if (!signal.aborted) { setAction(undefined); setActionValues({}); setActionResult(JSON.stringify(response.result ?? null, null, 2).slice(0, 8192)) }
          }, { changed: true, requiresProvider: true, success: text('请求已完成，请核对返回结果。', 'Request completed. Check the returned result.') })
        }}>
          {action.sideEffects.length ? <ul className="native-action-effects" aria-label={text('操作影响', 'Side effects')}>
            {actionEffectsForLocale(action.sideEffects, getLocale()).map(effect => <li key={effect}>{effect}</li>)}
          </ul> : <p className="native-note">{text('此操作未声明额外影响。', 'This action declares no additional effects.')}</p>}
          <Fields schema={action.inputSchema} values={actionValues} onChange={setActionValues} disabled={!writable || providerDisabled} />
          <div className="native-actions">
            <Button type="submit" disabled={!writable || providerDisabled || inputFields(action.inputSchema).some(field => !field.supported)}>{text('确认执行', 'Confirm action')}</Button>
            <Button variant="ghost" onClick={() => { setAction(undefined); setActionValues({}) }}>{text('取消', 'Cancel')}</Button>
          </div>
        </form>}
        {actionResult && <pre className="native-test-result" role="status">{actionResult}</pre>}
      </FieldGroup>}
      {problem('maintenance')}
    </section>
    {confirm && <Dialog open title={confirm === 'remove' ? text('移除账户', 'Remove account') : text('退出登录', 'Sign out')} onClose={() => setConfirm(undefined)}>
      <div className="native-dialog-body">
        <p>{confirm === 'remove' ? text('移除后，此账户及本机凭据会被删除。', 'Removing this account deletes it and its local credentials.')
          : text('退出后需要重新登录才能继续调用。', 'Sign in again to make requests after signing out.')}</p>
        <div className="native-actions">
          <Button variant="outline" data-dialog-focus onClick={() => setConfirm(undefined)}>{text('取消', 'Cancel')}</Button>
          <Button variant="danger" disabled={offline} onClick={() => void run(confirm, 'maintenance',
            signal => call(channel, `accounts.${confirm}`, { accountRef: account.accountRef, expectedRevision: account.revision }, signal), { changed: true })}>{text('确认', 'Confirm')}</Button>
        </div>
      </div>
    </Dialog>}
    <div className="native-operation-feedback" aria-live="polite" aria-atomic="true">
      {busy ? text('正在执行…', 'Working…') : message && <span className="native-success"><Check size={15} aria-hidden="true" />{message}</span>}
    </div>
  </>
}

export function NativeAccounts({ host }: { host: Host }) {
  const [channels, setChannels] = useState<NativeChannel[]>()
  const [lastRead, setLastRead] = useState<number>()
  const [selected, setSelected] = useState(''), [selectedAccount, setSelectedAccount] = useState('')
  const [login, setLogin] = useState<{ account?: NativeAccount }>()
  const [loading, setLoading] = useState(true), [issue, setIssue] = useState<(AccountIssue & { hostUnavailable?: boolean })>()
  const [catalogIssue, setCatalogIssue] = useState('')
  const connection = useNativeConnection()
  const { offline, recovery } = connection
  const recoveryRef = useRef(recovery)
  recoveryRef.current = recovery
  const [verifiedRecovery, setVerifiedRecovery] = useState(0)
  const reconnecting = !offline && recovery !== verifiedRecovery
  const accountFilterRef = useRef<HTMLSelectElement>(null), restoreAccountFilterFocus = useRef(false)
  const listHeading = useRef<HTMLHeadingElement>(null)
  const alive = useRef(false), outstanding = useRef<AbortController | undefined>(undefined)

  const reload = useCallback(async () => {
    if (!alive.current) return false
    outstanding.current?.abort()
    const readRecovery = recoveryRef.current
    const controller = new AbortController(), { signal } = controller
    outstanding.current = controller
    setLoading(true)
    try {
      const value = await call<{ channels: NativeChannel[] }>(undefined, 'channels.list', {}, signal)
      if (!Array.isArray(value?.channels)) throw new Error('NATIVE_CHANNELS_RESPONSE_INVALID')
      if (signal.aborted) return false
      setChannels(value.channels); setLastRead(Date.now()); setIssue(undefined); setVerifiedRecovery(readRecovery)
      return true
    } catch (reason) {
      if (signal.aborted) return false
      const status = nativeHttpStatus(reason)
      if (status === 401 || status === 403) {
        setChannels(undefined); setLastRead(undefined); setLogin(undefined); setSelected(''); setSelectedAccount(''); setCatalogIssue('')
      }
      if (status !== 401) setIssue({ ...accountIssue(reason), hostUnavailable: nativeDiagnostic(reason) === 'NATIVE_CANDIDATE_NOT_ENABLED' })
      return false
    } finally {
      if (outstanding.current === controller) outstanding.current = undefined
      if (!signal.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    alive.current = true
    void reload()
    return () => { alive.current = false; outstanding.current?.abort() }
  }, [reload])
  useEffect(() => {
    if (!offline && recovery) void reload()
  }, [offline, recovery, reload])

  const refreshCatalog = async () => {
    setCatalogIssue('')
    try { await host.refresh() }
    catch (reason) {
      if (alive.current && nativeHttpStatus(reason) !== 401) setCatalogIssue(operationFailure(reason))
    }
  }
  const changed = async () => { await reload(); if (alive.current) await refreshCatalog() }

  const channel = channels?.find(row => channelKey(row) === selected)
  const account = channel?.accounts.find(row => accountKey(row.accountRef) === selectedAccount) ?? channel?.accounts[0]
  const changeAccountFilter = (value: string) => {
    // Only the select calls this handler. Its picker may still have option focus
    // while the account change replaces the select with the next account panel.
    restoreAccountFilterFocus.current = true
    setSelectedAccount(value)
  }
  const closeDetail = () => { setLogin(undefined); setSelected(''); setSelectedAccount('') }
  const openDetail = (id: string) => { setLogin(undefined); setSelectedAccount(''); setSelected(id) }
  const startLogin = (account?: NativeAccount) => setLogin({ account })
  useLayoutEffect(() => {
    if (!restoreAccountFilterFocus.current) return
    restoreAccountFilterFocus.current = false
    restoreNativeFocus(accountFilterRef.current)
  }, [selectedAccount])

  useEffect(() => {
    if (selected && !channel) closeDetail()
  }, [selected, channel])

  const reloadAction = <Button variant="outline" busy={loading} onClick={() => void reload()}>{text('重试读取', 'Retry reading')}</Button>
  const marketAction = <Button variant="outline" onClick={() => host.navigate('plugins')}>{text('打开扩展市场', 'Open extension marketplace')}</Button>
  const accountChooser = channel?.accounts.length ? <ul className="native-account-list" aria-label={text('本机账户', 'Local accounts')}>
    {channel.accounts.map(row => {
      const key = accountKey(row.accountRef), active = !!account && key === accountKey(account.accountRef)
      return <li key={key}><button type="button" className="native-account-link" data-native-account={key} aria-pressed={active} onClick={() => setSelectedAccount(key)}>
        <strong>{row.label}</strong><span>{row.enabled ? stateName(row.state) : stateName('disabled')}</span>
      </button></li>
    })}
  </ul> : null

  const detail = channel ? {
    id: channelKey(channel), title: channel.name,
    content: <div className="native-detail-content" data-native-channel={channelKey(channel)}>
      <div className="native-detail-meta">
        <code>{channel.packageId} / {channel.providerId}</code>
        <span>{text('版本', 'Version')} {channel.packageVersion}</span>
        <Badge tone={channel.state === 'ready' ? 'success' : 'neutral'}>{stateName(channel.state)}</Badge>
      </div>
      {channel.error && <InlineNotice tone="error" role="alert">{localizedServerText(channel.error.code || channel.error.message, 'manage.failed')}</InlineNotice>}
      <section className="native-detail-section">
        <h3>{text('当前账号', 'Current account')}</h3>
        {accountChooser}
        {account ? <AccountIdentity account={account} /> : <StateSlot kind="empty" title={text('先添加一个账户', 'Add an account to begin')}
          detail={channel.actions.length || channel.packageId === 'tools-search1api'
            ? text('登录后可以查看并使用此渠道提供的工具。', 'Sign in to view and use tools provided by this channel.')
            : text('登录后可以查看此账户可用的模型和额度。', 'Sign in to see models and usage for this account.')} />}
      </section>
      {account ? <NativeAccountPanel key={accountKey(account.accountRef)} channel={channel} account={account}
        offline={offline || reconnecting} host={host} onChanged={changed} onLogin={startLogin} onAccountFilter={changeAccountFilter} accountFilterRef={accountFilterRef} />
        : <AuthCapabilities channel={channel} offline={offline || reconnecting} onLogin={startLogin} />}
      {login && <NativeLogin key={login.account ? accountKey(login.account.accountRef) : channelKey(channel)} channel={channel}
        account={login.account} offline={offline || reconnecting} onClose={() => setLogin(undefined)} onChanged={changed} />}
    </div>,
  } : null

  return <div className="native-page" data-testid="native-accounts">
    <PageHeader eyebrow={text('连接', 'Connection')} title={text('原生账户与模型', 'Native accounts and models')}
      actions={<Button variant="outline" busy={loading} onClick={() => void reload()}>
        <RefreshCw size={15} aria-hidden="true" />{text('刷新', 'Refresh')}</Button>} />
    {(offline || reconnecting) && !issue?.denied && <StateSlot kind="offline" className="native-channels-connection"
      title={offline ? lastRead ? text('当前离线，显示缓存的渠道', 'You are offline. Showing cached channels.')
        : text('当前离线，尚无可读渠道缓存', 'You are offline. There are no cached channels.')
        : reconnectTitle(Boolean(issue) && !loading)} lastSuccessAt={lastRead} actions={reloadAction} />}
    {issue && !offline && <StateSlot {...issueState(issue.denied)}
      title={issue.denied ? text('无法访问原生账户', 'Access to native accounts was denied')
        : issue.hostUnavailable ? text('原生宿主尚未启用', 'The native host is not enabled') : text('无法读取原生渠道', 'Native channels could not be read')}
      detail={channels ? text('保留上次成功读取的渠道。', 'Previously loaded channels remain available.') + ' ' + issue.message : issue.message}
      actions={reloadAction} />}
    {catalogIssue && <StateSlot kind="error" title={text('账户操作已完成，模型总览刷新失败', 'Account operation completed. Model catalog refresh failed.')}
      detail={catalogIssue} actions={<Button variant="outline" onClick={() => void refreshCatalog()}>{text('重试总览刷新', 'Retry catalog refresh')}</Button>} />}
    {loading && !channels && !offline && <StateSlot kind="loading" title={text('正在读取原生渠道…', 'Loading native channels…')} />}
    {!loading && !issue && !offline && channels?.length === 0 && <StateSlot kind="empty"
      title={text('尚无已安装的原生渠道。', 'No native channels are installed.')}
      detail={text('可前往扩展市场安装渠道或查看已有扩展的更新。', 'Visit the extension marketplace to install a channel or check installed extensions for updates.')}
      actions={marketAction} />}
    {channels && channels.length > 0 && <ListDetailLayout className="native-browser" detail={detail} onClose={closeDetail}
      fallbackFocus={() => listHeading.current}
      list={<section className="native-channel-list" aria-labelledby="native-list-title">
        <h2 ref={listHeading} tabIndex={-1} id="native-list-title">{text('原生渠道', 'Native channels')}</h2>
        <ul>{channels.map(row => {
          const id = channelKey(row)
          return <li key={id}><ListDetailRow itemId={id} title={row.name} selected={id === selected} onSelect={openDetail}
            summary={text(`${row.accounts.length} 个本机账户`, `${row.accounts.length} local accounts`)}
            status={<Badge tone={row.state === 'ready' ? 'success' : 'neutral'}>{stateName(row.state)}</Badge>} /></li>
        })}</ul>
      </section>} />}
    {!issue?.denied && <NativeMiddlewareStatus host={host} connection={connection} />}
  </div>
}
