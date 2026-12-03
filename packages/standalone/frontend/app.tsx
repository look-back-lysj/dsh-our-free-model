import { createRoot } from 'react-dom/client'
import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { AppShell } from './components/shell'
import type { ServiceState } from './components/shell'
import { AccessLayout, LoadingScreen, LoginScreen } from './components/access'
import { Button, InlineNotice, LiveRegion, PageState, StateSlot, Toast } from './components/ui'
import { Overview } from './components/overview'
import { Connection } from './connection'
import { t, numLocale } from './i18n.mjs'
import { Agents } from './agents'
import { Providers } from './providers'
import { Library } from './library'
import { Routing } from './routing'
import { Workspace } from './workspace'
import { Plugins } from './plugins'
import { PluginPage } from './plugin-page'
import { DisclaimerDialog } from './components/disclaimer-dialog'
import { DesktopUpdate } from './desktop-update'
import { SponsorPage, SponsorNotice } from './sponsor'
import { Feedback } from './feedback'
import { FEEDBACK_ENABLED, hashPage, isCorePage, navigationFor, pageHref, pageIdsFor, pageLabel, permissionMatches } from './navigation'
import { businessFailureResult, failureMessage, localizedFailure, management } from './management'
import { advanceSession, eacPendingKey, sessionGeneration } from './session-events.mjs'
import type { Host, ModelTestResult, Page, PluginPage as PluginPageRecord, RefreshOutcome, ServiceSettings, Stats, StatsIssue, Summary } from './types'
import './app.css'
import './workbench.css'
import './plugins.css'
import './plugin-page.css'
import './feedback.css'

const NO_PLUGIN_PAGES: PluginPageRecord[] = []
const CACHED_PAGES = ['models', 'usage', 'settings'] as const
type CachedPage = typeof CACHED_PAGES[number]
type CachedPageProps = {
  summary: Summary; stats?: Stats; host: Host; active: boolean; statsStale: boolean; preparing?: boolean
  settingsUnavailable?: string; onSettingsSwitchLogin?(): void
}
type CachedComponent = (props: CachedPageProps) => ReactNode
const cachedPageImports: Record<CachedPage, () => Promise<CachedComponent>> = {
  models: () => import('./models').then(value => value.Models),
  // 用量页只有在统计数据存在时才会进入缓存渲染。
  usage: () => import('./usage').then(value => value.Usage as CachedComponent),
  settings: () => import('./settings').then(value => value.Settings),
}
const cachedComponents: Partial<Record<CachedPage, CachedComponent>> = {}
const pendingComponents: Partial<Record<CachedPage, Promise<CachedComponent>>> = {}

function loadCachedPage(name: CachedPage) {
  return pendingComponents[name] ??= cachedPageImports[name]().then(Component => {
    cachedComponents[name] = Component
    return Component
  }).finally(() => { delete pendingComponents[name] })
}

type Unavailable = Exclude<ServiceState, 'online' | 'paused'>
type UsageResult = { stats: Stats; readAt: number } | { issue: StatsIssue }

function statusOf(error: unknown) {
  return (error as { status?: number } | undefined)?.status
}

function connectionFailure(error: unknown): Unavailable {
  if (navigator.onLine === false) return 'offline'
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  const status = statusOf(error)
  if (error instanceof TypeError) return local ? 'local' : 'remote'
  if (!local && (status === 502 || status === 504)) return 'remote'
  return 'unreachable'
}

function BrokenPage({ title, detail, retry }: { title: string; detail: string; retry(): void }) {
  return <StateSlot scope="page" kind="error" title={title} detail={detail} actions={<Button onClick={retry}>{t('action.retry')}</Button>} />
}

function useRouteModule<T>(load: () => Promise<T>) {
  const [module, setModule] = useState<T>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    void load().then(value => { if (alive) setModule(() => value) }, () => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [load])
  return { module, failed }
}

const loadNative = () => import('./native')
const loadChannels = () => import('./channels.mjs')

function NativeMount({ host }: { host: Host }) {
  const { module, failed } = useRouteModule(loadNative)
  useLayoutEffect(() => {
    if ((module || failed) && document.activeElement === document.body) focusPageHeading()
  }, [module, failed])
  if (failed) return <BrokenPage title={t('atlas.pageFailed')} detail={t('atlas.pageFailedDetail')} retry={() => location.reload()} />
  if (!module) return <StateSlot scope="page" kind="loading" title={t('ui.loadingPage')} />
  return <module.NativeAccounts host={host} />
}

function ChannelMount({ kind, summary }: { kind: 'channels' | 'eac'; summary: Summary & { reload(): void } }) {
  const { module, failed } = useRouteModule(loadChannels)
  const summaryRef = useRef(summary)
  const channelRoot = useRef<HTMLDivElement>(null)
  const hadLoadingFocus = useRef(false)
  const loadingRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return
    return () => {
      // 读取卸载瞬间的焦点，避免把早已离开的用户带回页面。
      hadLoadingFocus.current = node.contains(document.activeElement)
    }
  }, [])
  summaryRef.current = summary
  useLayoutEffect(() => {
    const root = channelRoot.current
    if (!module || !root || !hadLoadingFocus.current) return
    hadLoadingFocus.current = false
    if (document.activeElement !== document.body) return
    function stop() {
      observer.disconnect()
      document.removeEventListener('focusin', stop)
    }
    // 渠道模块使用独立的 React 根节点，标题在其自身提交时出现。
    const observer = new MutationObserver(() => {
      const title = root.querySelector('h1')
      if (!title) return
      stop()
      if (document.activeElement !== document.body) return
      title.tabIndex = -1
      title.focus({ preventScroll: true })
    })
    observer.observe(root, { childList: true, subtree: true })
    document.addEventListener('focusin', stop)
    return stop
  }, [module])
  useEffect(() => {
    if (!module) return
    module.show(kind, summaryRef.current)
    return () => module.hide()
  }, [module, kind])
  if (failed) return <BrokenPage title={t('atlas.pageFailed')} detail={t('atlas.pageFailedDetail')} retry={() => location.reload()} />
  return <div id="channel-root" className="ofm_root" ref={channelRoot}>
    {!module && <StateSlot ref={loadingRef} scope="page" kind="loading" title={t('ui.loadingChannels')} />}
  </div>
}

function LazyPage({ name, onContentReady, ...props }: CachedPageProps & { name: CachedPage; onContentReady?(): void }) {
  const [Component, setComponent] = useState(() => cachedComponents[name])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (Component) return
    let alive = true
    void loadCachedPage(name).then(value => { if (alive) setComponent(() => value) }, () => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [name, Component])
  useLayoutEffect(() => {
    if (props.active && (Component || failed)) onContentReady?.()
  }, [props.active, Component, failed, onContentReady])
  // 不在加载提示上提前消耗内容的进场时间。
  const className = props.active ? Component || failed ? 'page-stage' : 'page-stage page-stage-loading'
    : props.preparing ? 'page-stage-preparing' : undefined
  return <div className={className} hidden={!props.active && !props.preparing} inert={props.preparing}>
    {Component ? <Component {...props} /> : failed
      ? <BrokenPage title={t('atlas.pageFailed')} detail={t('atlas.pageFailedDetail')} retry={() => location.reload()} />
      : <PageState kind="loading" title={t('ui.loadingPage')} />}
  </div>
}

function focusPageHeading() {
  const main = document.getElementById('main-content')
  const heading = main?.querySelector<HTMLElement>('.page-stage h1')
  if (heading) {
    heading.tabIndex = -1
    heading.focus()
  } else main?.focus()
}

function App() {
  const [mode, setMode] = useState<'loading' | 'login' | 'disconnected' | 'ready'>('loading')
  const [summary, setSummary] = useState<Summary>()
  const [stats, setStats] = useState<Stats>()
  const [statsIssue, setStatsIssue] = useState<StatsIssue>()
  const [connection, setConnection] = useState<Unavailable>()
  const [connectionTimedOut, setConnectionTimedOut] = useState(false)
  const [reconnecting, setReconnecting] = useState(false)
  const [checkingUsage, setCheckingUsage] = useState(false)
  const [lastSync, setLastSync] = useState<number>()
  const [usageReadAt, setUsageReadAt] = useState<number>()
  const [requestedPage, setRequestedPage] = useState<Page | undefined>(() => hashPage(location.hash))
  const [visited, setVisited] = useState<Page[]>([])
  const [modelsPrepared, setModelsPrepared] = useState(false)
  const [loginReason, setLoginReason] = useState('')
  const [notice, setNotice] = useState<{ message: string; tone?: 'warning'; refreshSuccess?: true; source?: Element | null }>()
  const [error, setError] = useState('')
  const [permission, setPermission] = useState<Page>()
  const [accessDenied, setAccessDenied] = useState(false)
  const [disclaimerOpen, setDisclaimerOpen] = useState(false)
  const disclaimerReturnFocus = useRef<(() => HTMLElement | null) | undefined>(undefined)
  const loadInFlight = useRef<Promise<RefreshOutcome | undefined> | undefined>(undefined)
  const usageInFlight = useRef<Promise<UsageResult> | undefined>(undefined)
  const authenticated = useRef(false)
  const settingsRevision = useRef(0)
  const catalogRevision = useRef(0)
  const scrollPositions = useRef(new Map<Page, number>())
  const visibleScrollKey = useRef<Page | undefined>(undefined)
  const lastHash = useRef(location.hash)
  const recoveryFocus = useRef(false)
  const usageRetryFocus = useRef<{ page: Page; trigger: HTMLButtonElement } | undefined>(undefined)
  const returningToPlugins = useRef(false)
  const pluginPages = summary?.plugins?.pages ?? NO_PLUGIN_PAGES
  const navigation = useMemo(() => navigationFor(pluginPages), [pluginPages])
  const pageIds = useMemo(() => pageIdsFor(navigation), [navigation])
  const missingPlugin = requestedPage?.startsWith('plugin:') === true && !pageIds.includes(requestedPage)
  const page = missingPlugin ? 'plugins' : requestedPage && pageIds.includes(requestedPage) ? requestedPage : 'overview'
  const pageRef = useRef(page)
  pageRef.current = page
  const modelsVisited = visited.includes('models')

  function enterLogin(reason = '') {
    advanceSession()
    try { sessionStorage.removeItem(eacPendingKey) } catch { /* browser storage is unavailable */ }
    loadInFlight.current = undefined
    usageInFlight.current = undefined
    authenticated.current = false
    scrollPositions.current.clear()
    visibleScrollKey.current = undefined
    setSummary(undefined)
    setStats(undefined)
    setStatsIssue(undefined)
    setAccessDenied(false)
    setConnection(undefined)
    setConnectionTimedOut(false)
    setCheckingUsage(false)
    setReconnecting(false)
    recoveryFocus.current = false
    usageRetryFocus.current = undefined
    setLastSync(undefined)
    setUsageReadAt(undefined)
    setVisited([])
    setModelsPrepared(false)
    setPermission(undefined)
    setDisclaimerOpen(false)
    setLoginReason(reason)
    setNotice(undefined)
    setError('')
    setMode('login')
  }

  function readUsage() {
    if (usageInFlight.current) return usageInFlight.current
    const pending = management<Stats>('/stats', undefined, undefined, { timeoutMs: 10000 }).then(
      (stats): UsageResult => ({ stats, readAt: Date.now() }),
      (reason): UsageResult => ({ issue: statusOf(reason) === 403 ? 'permission' : 'read' }),
    ).finally(() => { if (usageInFlight.current === pending) usageInFlight.current = undefined })
    usageInFlight.current = pending
    return pending
  }

  function applyUsage(result: UsageResult): RefreshOutcome {
    if ('stats' in result) {
      setStats(result.stats)
      setUsageReadAt(result.readAt)
      setStatsIssue(undefined)
      return 'complete'
    }
    if (result.issue === 'permission') {
      setStats(undefined)
      setUsageReadAt(undefined)
    }
    setStatsIssue(result.issue)
    setNotice(previous => previous?.refreshSuccess ? undefined : previous)
    return result.issue
  }

  function loadData() {
    if (loadInFlight.current) return loadInFlight.current
    const epoch = sessionGeneration()
    const settingsAtRead = settingsRevision.current
    const catalogAtRead = catalogRevision.current
    const summaryRead = management<Summary>('/summary', undefined, undefined, { timeoutMs: 10000 }).then(
      data => ({ data, readAt: Date.now() } as const), reason => ({ reason } as const),
    )
    const summaryReady = summaryRead.then(summaryResult => {
      if (epoch !== sessionGeneration()) return
      if ('reason' in summaryResult) {
        setNotice(previous => previous?.refreshSuccess ? undefined : previous)
        if (statusOf(summaryResult.reason) === 403) {
          setAccessDenied(true)
          setConnection(undefined)
          setSummary(undefined)
          setStats(undefined)
          setStatsIssue(undefined)
          setLastSync(undefined)
          setUsageReadAt(undefined)
          setVisited([])
          setNotice(undefined)
          setError('')
          setDisclaimerOpen(false)
          setMode('disconnected')
        } else {
          setAccessDenied(false)
          setConnectionTimedOut(summaryResult.reason?.name === 'TimeoutError')
          setConnection(connectionFailure(summaryResult.reason))
          if (!authenticated.current) setMode('disconnected')
        }
        throw summaryResult.reason
      }
      authenticated.current = true
      const latest = summaryResult.data
      setSummary(previous => {
        if (!previous) return latest
        return {
          ...latest,
          ...(settingsAtRead !== settingsRevision.current && { settings: previous.settings }),
          ...(catalogAtRead !== catalogRevision.current && {
            catalog: previous.catalog, catalogSyncedAt: previous.catalogSyncedAt,
          }),
        }
      })
      setLastSync(summaryResult.readAt)
      setAccessDenied(false)
      setConnection(undefined)
      setConnectionTimedOut(false)
      setMode('ready')
      return true
    })
    // Only usage-dependent views wait for statistics. The local management shell
    // is available as soon as its authenticated summary is ready.
    const pending = Promise.all([summaryReady, readUsage()]).then(([ready, statsResult]) =>
      ready && epoch === sessionGeneration() ? applyUsage(statsResult) : undefined,
    ).finally(() => { if (loadInFlight.current === pending) loadInFlight.current = undefined })
    loadInFlight.current = pending
    return pending
  }

  function recover() {
    void loadData().catch(() => { /* 当前连接状态由 loadData 更新。 */ })
  }

  function retryConnection(event: MouseEvent<HTMLButtonElement>) {
    if (reconnecting) return
    recoveryFocus.current = document.activeElement === event.currentTarget
    const epoch = sessionGeneration()
    setReconnecting(true)
    void loadData().catch(() => undefined).finally(() => {
      if (epoch === sessionGeneration()) setReconnecting(false)
    })
  }

  function retryUsage(trigger: HTMLButtonElement) {
    const epoch = sessionGeneration()
    setCheckingUsage(true)
    const retry = document.activeElement === trigger ? { page, trigger } : undefined
    usageRetryFocus.current = retry
    const pending = page === 'overview'
      ? loadInFlight.current ?? readUsage().then(result => epoch === sessionGeneration() ? applyUsage(result) : undefined)
      : loadData()
    void pending.catch(() => undefined).then(result => {
      if (result !== 'complete' && usageRetryFocus.current === retry) usageRetryFocus.current = undefined
      if (epoch === sessionGeneration()) setCheckingUsage(false)
    })
  }

  function restoreUsageRetryFocus() {
    const retry = usageRetryFocus.current
    if (!retry || retry.page !== page || !stats || statsIssue || connection || retry.trigger.isConnected) return
    usageRetryFocus.current = undefined
    if (document.activeElement === document.body) focusPageHeading()
  }

  async function refresh() {
    const source = document.activeElement
    setNotice(undefined)
    try {
      const result = await loadData()
      if (result === 'complete') setNotice({ message: t('atlas.refreshed'), refreshSuccess: true, source })
    } catch { /* 连接或权限状态会在画布中呈现。 */ }
  }

  function rememberScrollPosition() {
    const key = visibleScrollKey.current
    if (key !== undefined) scrollPositions.current.set(key, window.scrollY)
  }

  function navigate(next: Page) {
    if (!pageIds.includes(next)) return
    if (location.hash !== pageHref(next)) {
      rememberScrollPosition()
      history.pushState(null, '', pageHref(next))
      lastHash.current = location.hash
    }
    setRequestedPage(next)
    setPermission(undefined)
    setNotice(undefined)
    setError('')
  }

  function backToPlugins() {
    returningToPlugins.current = true
    navigate('plugins')
  }

  function closeNotice() {
    const source = notice?.source
    if (source instanceof HTMLElement && source !== document.body && source.isConnected &&
      source.getClientRects().length && !source.closest('[inert]')) source.focus()
    else focusPageHeading()
    setNotice(undefined)
  }

  function reportError(reason: unknown) {
    setError(failureMessage(reason))
  }

  async function copy(value: string) {
    const source = document.activeElement
    try { await navigator.clipboard.writeText(value) }
    catch { throw localizedFailure('atlas.clipboardUnavailable') }
    setNotice({ message: t('notice.copied'), source })
  }

  async function logout(reason = t('notice.signedOut')) {
    await management('/logout', {})
    enterLogin(reason)
  }

  function switchLogin() {
    void logout(t('atlas.loginOwner')).catch(reportError)
  }

  const host = useMemo<Host>(() => ({
    navigate, refresh: loadData, copy, logout,
    getApiKey: async () => (await management<{ key: string }>('/key')).key,
    rotateKey: async () => (await management<{ key: string }>('/key/rotate', { confirm: true })).key,
    error: reportError,
    async testModel(model, signal) {
      try { return await management<ModelTestResult>('/models/test', { model }, signal, { timeoutMs: 330000 }) }
      catch (reason) {
        if (!signal.aborted && reason instanceof Error && 'code' in reason && reason.code === 'INFERENCE_PAUSED') recover()
        throw reason
      }
    },
    refreshModels: async (probe, signal) => {
      const result = await management<Pick<Summary, 'catalog' | 'catalogSyncedAt'> & {
        sources?: Record<string, { ok: boolean; skipped?: boolean | string }>
      }>('/models/refresh', { probe }, signal, { timeoutMs: 300000 })
      signal.throwIfAborted()
      if (!Array.isArray(result?.catalog) || !Number.isFinite(result.catalogSyncedAt)) {
        throw localizedFailure('manage.invalidResponse', { status: '200' })
      }
      // The mutation already returned the updated catalog. An older summary or
      // an unrelated usage request must not decide when those models appear.
      catalogRevision.current++
      setSummary(previous => previous ? {
        ...previous, catalog: result.catalog, catalogSyncedAt: result.catalogSyncedAt,
      } : previous)
      return Object.entries(result.sources ?? {}).filter(([, source]) => source.ok === false && !source.skipped).map(([id]) => id)
    },
    saveSettings: async (settings: Partial<ServiceSettings>) => {
      const value = await management<{ settings: ServiceSettings }>('/settings', settings)
      settingsRevision.current++
      setSummary(previous => previous ? { ...previous, settings: value.settings } : previous)
      return value.settings
    },
    clearLaneExits: async () => Number((await management<{ exits: number }>('/lane/clear', {}))?.exits) || 0,
    async request<T>(path: string, body?: unknown, timeoutMs?: number) {
      try {
        return await management<T>(path, body, undefined, { timeoutMs })
      } catch (error) {
        // 插件中心把自检业务结果和请求失败展示成两种状态。
        const verdict = path === '/plugins/self-test' ? businessFailureResult(error) : undefined
        if (verdict) return verdict as T
        throw error
      }
    },
  }), [pageIds])

  useEffect(() => {
    function onAccessFailure(event: Event) {
      const { status, path, method, operation } = (event as CustomEvent<{
        status: number; path: string; method: string; operation?: string
      }>).detail
      if (status === 401) enterLogin(authenticated.current ? t('err.sessionExpired') : '')
      else if (permissionMatches(pageRef.current, path, method, operation)) setPermission(pageRef.current)
    }
    function onHashChange() {
      if (lastHash.current !== location.hash) {
        // popstate/hashchange can arrive before the last scroll event, and can both fire for one change.
        rememberScrollPosition()
        lastHash.current = location.hash
      }
      setRequestedPage(hashPage(location.hash))
      setPermission(undefined)
      setNotice(undefined)
      setError('')
    }
    window.addEventListener('ofm:access-failure', onAccessFailure)
    window.addEventListener('hashchange', onHashChange)
    window.addEventListener('popstate', onHashChange)
    const previousScrollRestoration = history.scrollRestoration
    history.scrollRestoration = 'manual'
    return () => {
      window.removeEventListener('ofm:access-failure', onAccessFailure)
      window.removeEventListener('hashchange', onHashChange)
      window.removeEventListener('popstate', onHashChange)
      history.scrollRestoration = previousScrollRestoration
    }
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(location.hash.slice(1))
    if (!params.has('login')) { recover(); return }
    const bootstrapToken = params.get('login')
    history.replaceState(null, '', location.pathname + location.search)
    void management('/session', { bootstrapToken }, undefined, { signOutOn401: false }).then(() => {
      advanceSession()
      recover()
    }).catch(reason => {
      if (statusOf(reason) === 401) enterLogin(failureMessage(reason))
      else {
        const forbidden = statusOf(reason) === 403
        setAccessDenied(forbidden)
        if (!forbidden) setConnection(connectionFailure(reason))
        setMode('disconnected')
      }
    })
  }, [])

  useEffect(() => {
    if (mode !== 'ready') return
    setVisited(previous => previous.includes(page) ? previous : [...previous, page])
    if (location.hash && !missingPlugin && !pageIds.includes(requestedPage ?? '')) {
      history.replaceState(null, '', pageHref('overview'))
      lastHash.current = location.hash
      setRequestedPage('overview')
    }
  }, [mode, page, pageIds, requestedPage, missingPlugin])

  useLayoutEffect(() => {
    if (mode !== 'ready') return
    const scrollKey = missingPlugin ? requestedPage! : page
    visibleScrollKey.current = scrollKey
    const restore = scrollPositions.current.get(scrollKey) ?? 0
    if (window.scrollY !== restore) window.scrollTo({ top: restore, behavior: 'instant' })
    const remember = () => scrollPositions.current.set(scrollKey, window.scrollY)
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [mode, page, missingPlugin, requestedPage])

  useLayoutEffect(() => {
    if (mode !== 'ready' || connection || !recoveryFocus.current) return
    recoveryFocus.current = false
    if (document.activeElement === document.body) {
      const command = document.querySelector<HTMLElement>('.atlas-search-button')
      if (command?.getClientRects().length) command.focus({ preventScroll: true })
      else focusPageHeading()
    }
  }, [connection, mode])

  useLayoutEffect(() => {
    const retry = usageRetryFocus.current
    if (!retry) return
    const focused = document.activeElement
    if (mode !== 'ready' || retry.page !== page || (focused !== retry.trigger && focused !== document.body)) {
      usageRetryFocus.current = undefined
    } else if (page === 'overview') restoreUsageRetryFocus()
  })

  useLayoutEffect(() => {
    if (!returningToPlugins.current || mode !== 'ready' || page !== 'plugins' || missingPlugin) return
    returningToPlugins.current = false
    focusPageHeading()
  }, [mode, page, missingPlugin])

  useEffect(() => {
    if (mode === 'login') return
    const offline = () => setConnection('offline')
    window.addEventListener('online', recover)
    window.addEventListener('offline', offline)
    const timer = mode === 'ready' || mode === 'disconnected'
      ? window.setInterval(() => { if (!document.hidden) recover() }, 15000) : undefined
    return () => {
      window.removeEventListener('online', recover)
      window.removeEventListener('offline', offline)
      if (timer !== undefined) window.clearInterval(timer)
    }
  }, [mode])

  useEffect(() => {
    if (mode !== 'ready' || page !== 'overview' || modelsVisited || modelsPrepared
      || typeof window.requestIdleCallback !== 'function') return
    let active = true
    let task = window.requestIdleCallback(() => {
      void loadCachedPage('models').then(() => {
        if (active) task = window.requestIdleCallback(() => startTransition(() => setModelsPrepared(true)))
      }).catch(() => { /* 进入页面时仍可尝试按需加载。 */ })
    })
    return () => {
      active = false
      window.cancelIdleCallback(task)
    }
  }, [mode, page, modelsVisited, modelsPrepared])

  useEffect(() => {
    if (mode !== 'ready') return
    let alive = true
    void management<{ acknowledged?: boolean }>('/disclaimer').then(value => {
      if (alive && value.acknowledged !== true) {
        disclaimerReturnFocus.current = undefined
        setDisclaimerOpen(true)
      }
    }).catch(() => {})
    return () => { alive = false }
  }, [mode])

  if (mode === 'loading') return <LoadingScreen />
  if (mode === 'login') return <LoginScreen reason={loginReason} getError={failureMessage}
    onTerminal={() => management('/login/terminal', {}, undefined, { timeoutMs: 15000, signOutOn401: false })}
    onLogin={async key => {
      await management('/session', { key }, undefined, { signOutOn401: false })
      advanceSession()
      setLoginReason('')
      setMode('loading')
      recover()
    }} />
  if (mode === 'disconnected' || !summary) {
    const unavailable = connection ?? 'unreachable'
    const timedOut = connectionTimedOut && unavailable === 'unreachable'
    const unavailableKind = timedOut ? 'timeout' : unavailable === 'unreachable' ? 'unavailable' : unavailable
    const reconnectAnnouncement = reconnecting ? t('atlas.reconnecting') : undefined
    return <AccessLayout><LiveRegion notice={reconnectAnnouncement} />{accessDenied
      ? <PageState kind="permission" context={t('atlas.accessContext')} title={t('atlas.permission')} detail={t('atlas.bootPermissionDetail')} focus
        actions={<>
          <Button onClick={() => enterLogin(t('atlas.loginOwner'))}>{t('atlas.switchLogin')}</Button>
          <Button variant="outline" busy={reconnecting} onClick={retryConnection}>{t('atlas.checkPermission')}</Button>
        </>} />
      : <PageState kind={unavailableKind} context={t('atlas.accessContext')}
        title={t(timedOut ? 'atlas.connectionTimeout' : 'atlas.state.' + unavailable)} detail={t(timedOut ? 'manage.timeout' : 'atlas.detail.' + unavailable)}
        actions={<Button busy={reconnecting} onClick={retryConnection}>{t('atlas.reconnect')}</Button>} />}</AccessLayout>
  }

  const pluginPage = !missingPlugin && !isCorePage(page) && pluginPages.find(entry => entry.id === page)
  const statsPage = page === 'overview' || page === 'usage'
  const usageUnavailable = page === 'usage' && !stats
  const blockedPage = missingPlugin || permission === page || usageUnavailable
  const statsPermission = statsIssue === 'permission'
  const loadingInitialUsage = !stats && !statsIssue && !connection
  const loadingUsage = checkingUsage || loadingInitialUsage
  const statsStale = Boolean(statsIssue || connection)
  const cachedUsageNotice = statsIssue === 'read' && stats && statsPage && !connection ? t('atlas.statsCached') : undefined
  const usageRetryLabel = checkingUsage ? t('atlas.statsRetrying') : cachedUsageNotice
  const service = connection ?? (summary.settings.enabled === false ? 'paused' : 'online')
  let content: ReactNode
  if (missingPlugin) content = <PageState kind="empty" context={t('nav.plugins')} title={t('atlas.pluginGone')} detail={t('atlas.pluginGoneDetail')} focus
    actions={<Button onClick={backToPlugins}>{t('atlas.backPlugins')}</Button>} />
  else if (permission === page) content = <PageState kind="permission" context={pageLabel(navigation, page)} title={t('atlas.permission')} detail={t('atlas.permissionDetail')} focus
    actions={<><Button onClick={switchLogin}>{t('atlas.switchLogin')}</Button><Button variant="ghost" onClick={() => navigate('overview')}>{t('atlas.backOverview')}</Button></>} />
  else if (usageUnavailable) content = loadingInitialUsage
    ? <PageState kind="loading" context={t('nav.usage')} title={t('ui.loadingPage')} />
    : <PageState kind={statsPermission ? 'permission' : 'error'}
      context={t('nav.usage')} title={t(statsPermission ? 'atlas.statsPermission' : 'atlas.statsFailed')}
      detail={t(statsPermission ? 'atlas.statsPermissionDetail' : 'atlas.statsDetail')}
      actions={<><Button busy={checkingUsage} onClick={event => retryUsage(event.currentTarget)}>{t('action.retry')}</Button>
        {statsPermission && <Button variant="ghost" onClick={switchLogin}>{t('atlas.switchLogin')}</Button>}</>} />
  else if (pluginPage) content = <PluginPage key={page} page={pluginPage} onNotice={message => setNotice({ message })} onBack={backToPlugins} />
  else switch (page) {
    case 'overview': content = <Overview summary={summary} stats={stats} statsPermission={statsPermission}
      service={service} summaryReadAt={lastSync} usageReadAt={usageReadAt} checkingUsage={loadingUsage} cachedUsageNotice={cachedUsageNotice} host={host}
      onRetryUsage={retryUsage} onSwitchLogin={switchLogin} onRefresh={refresh} />; break
    case 'native': content = <NativeMount host={host} />; break
    case 'plugins': content = <Plugins summary={summary} host={host} active />; break
    case 'updates': content = <DesktopUpdate />; break
    case 'routing': content = <Routing active host={host} />; break
    case 'workspace': content = <Workspace active />; break
    case 'library': content = <Library active />; break
    case 'agents': content = <Agents summary={summary} active host={host} />; break
    case 'providers': content = <Providers active host={host} />; break
    case 'feedback': if (FEEDBACK_ENABLED) content = <Feedback version={summary.version} active />; break
    case 'sponsor': content = <SponsorPage />; break
    case 'connection': content = <Connection summary={summary} host={host} active />; break
    case 'channels':
    case 'eac': content = <ChannelMount key={page} kind={page} summary={{ ...summary, reload: recover }} />; break
  }

  const timedOut = connectionTimedOut && connection === 'unreachable'
  const networkNotice = connection ? t(timedOut ? 'atlas.connectionTimeout' : 'atlas.state.' + connection) : ''
  const connectionDetail = connection ? t(timedOut ? 'manage.timeout' : 'atlas.detail.' + connection) : ''
  const syncNote = lastSync === undefined ? undefined : t.format('atlas.syncAt', {
    time: new Intl.DateTimeFormat(numLocale(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(lastSync),
  })

  // B 批壳层从现有状态接收通知，当前分支也可以独立构建。
  const shellNotifications = {
    notifications: {
      title: t('atlas.notifications'), empty: t('atlas.notificationsEmpty'),
      messages: [networkNotice, error, cachedUsageNotice].filter((message): message is string => Boolean(message)),
    },
  }
  const visibleNotice = missingPlugin && notice?.refreshSuccess ? undefined : notice

  return <AppShell {...shellNotifications} page={page} summary={summary} navigation={navigation} service={service}
    onNavigate={navigate} onDisclaimer={returnFocus => {
      disclaimerReturnFocus.current = returnFocus
      setDisclaimerOpen(true)
    }}
    onLogout={() => logout().catch(reportError)}
    onRefresh={() => void refresh()}
    onCopy={() => void copy(`${summary.baseUrl}/v1`).catch(reportError)}>
    <LiveRegion notice={reconnecting ? t('atlas.reconnecting') : visibleNotice?.message ?? usageRetryLabel}
      alert={error || networkNotice} />
    <div className="page">
      {visibleNotice && <Toast message={visibleNotice.message} tone={visibleNotice.tone} onClose={closeNotice} />}
      {connection && <InlineNotice tone="warning" className="atlas-connection-notice"
        onFocusCapture={() => { recoveryFocus.current = true }}
        onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) recoveryFocus.current = false }}
        data-connection={connection} actions={<Button variant="ghost" busy={reconnecting} onClick={retryConnection}>{t('atlas.reconnect')}</Button>}>
        <strong>{networkNotice}</strong><p>{connectionDetail}{syncNote && <> · {syncNote}</>}</p>
      </InlineNotice>}
      {summary.networkMode === 'fixture' && <InlineNotice className="test-mode-notice">{t('notice.fixtureMode')}</InlineNotice>}
      {error && <InlineNotice tone="error" className="error-notice"
        actions={<Button variant="ghost" onClick={() => { focusPageHeading(); setError('') }}>{t('action.close')}</Button>}>{error}</InlineNotice>}
      {page === 'usage' && cachedUsageNotice && <InlineNotice tone="warning" className="atlas-partial-notice"
        actions={<Button variant="ghost" busy={checkingUsage} onClick={event => retryUsage(event.currentTarget)}>{t('action.retry')}</Button>}>{cachedUsageNotice}</InlineNotice>}
      {content && <div className="page-stage" key={missingPlugin ? requestedPage : page}>{content}</div>}
      {CACHED_PAGES.map(name => {
        const active = name === page && !blockedPage
        const preparing = name === 'models' && modelsPrepared && !modelsVisited && !active
        if (!active && !preparing && (!visited.includes(name) || name === 'usage' && !stats)) return null
        return <LazyPage key={name} name={name} summary={summary} stats={stats} host={host} active={active} statsStale={statsStale} preparing={preparing}
          settingsUnavailable={name === 'settings' && connection ? networkNotice : undefined}
          onSettingsSwitchLogin={name === 'settings' ? switchLogin : undefined}
          onContentReady={name === 'usage' ? restoreUsageRetryFocus : undefined} />
      })}
    </div>
    <SponsorNotice />
    <DisclaimerDialog open={disclaimerOpen} onClose={() => setDisclaimerOpen(false)}
      restoreFocus={() => disclaimerReturnFocus.current?.() ?? document.getElementById('main-content')} />
  </AppShell>
}

createRoot(document.getElementById('root')!).render(<App />)
