import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button, PageHeader, PageState, Skeleton } from './components/ui'
import { getLocale, t } from './i18n.mjs'
import { failureMessage, management } from './management'
import type { PluginPage as PluginPageRecord } from './types'

interface ThemeMessage {
  __ofm: 1
  type: 'theme'
  theme: 'light' | 'dark'
  tokens: Record<string, string>
}

function themeMessage(): ThemeMessage {
  const root = getComputedStyle(document.documentElement)
  const body = getComputedStyle(document.body)
  const read = (name: string) => root.getPropertyValue(name).trim()
  return {
    __ofm: 1,
    type: 'theme',
    theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    tokens: {
      '--ofm-bg': body.backgroundColor,
      '--ofm-panel': read('--dsw-alias-bg-layer-2'),
      '--ofm-text': body.color,
      '--ofm-muted': read('--dsw-alias-label-secondary'),
      '--ofm-accent': read('--accent'),
      '--ofm-border': read('--dsw-alias-border-l1'),
      '--ofm-radius': read('--r-3'),
    },
  }
}

type PluginPageProps = {
  page: PluginPageRecord
  onNotice?: (message: string) => void
  onBack(): void
}
type FrameFailure = 'failed' | 'missing' | 'denied' | 'incompatible'
const loadingSteps = ['checking', 'opening', 'initializing'] as const
type FrameState = typeof loadingSteps[number] | 'ready' | FrameFailure

const pageCopy = {
  zh: {
    checking: '检查页面文件',
    opening: '打开插件页面',
    initializing: '等待插件初始化',
    denied: '没有权限打开插件页面',
    deniedDetail: '请使用有权限的账号重新登录，或返回插件中心检查插件权限。',
    incompatible: '插件页面与当前版本不兼容',
    incompatibleDetail: '请在插件中心选择与当前主程序兼容的版本，然后重新打开。',
  },
  en: {
    checking: 'Check page files',
    opening: 'Open the plugin page',
    initializing: 'Wait for the plugin to initialize',
    denied: 'Permission denied',
    deniedDetail: 'Sign in with an authorized account or check the plugin permissions in Plugin center.',
    incompatible: 'This plugin page is incompatible',
    incompatibleDetail: 'In Plugin center, select a version compatible with this host, then reopen the page.',
  },
}

function failureForAsset(status: number): FrameFailure {
  if (status === 404 || status === 410) return 'missing'
  if (status === 401 || status === 403) return 'denied'
  if (status === 426) return 'incompatible'
  return 'failed'
}

export function PluginPage({ page, onNotice, onBack }: PluginPageProps) {
  const [generation, setGeneration] = useState(0)
  const [status, setStatus] = useState<{ frameId: string; view: FrameState }>()
  const refreshButton = useRef<HTMLButtonElement>(null)
  const loadingBack = useRef<HTMLButtonElement>(null)
  const failedBack = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<string | null>(null)
  const frameId = JSON.stringify([page.pluginId, page.pageId, page.url, generation])
  const view = status?.frameId === frameId ? status.view : 'checking'
  const current = useRef(frameId)
  current.current = frameId
  const updateView = useCallback((next: FrameState) => {
    if (current.current !== frameId) return
    if (!loadingSteps.some(phase => phase === next) && document.activeElement === loadingBack.current) {
      returnFocus.current = frameId
    }
    setStatus(previous => previous?.frameId === frameId && previous.view === 'ready' && next === 'initializing'
      ? previous : { frameId, view: next })
  }, [frameId])
  const retry = () => {
    refreshButton.current?.focus({ preventScroll: true })
    setGeneration(value => value + 1)
  }
  const step = loadingSteps.findIndex(phase => phase === view)
  const loading = step >= 0
  const copy = getLocale() === 'en' ? pageCopy.en : pageCopy.zh

  useLayoutEffect(() => {
    if (loading || returnFocus.current !== frameId) return
    returnFocus.current = null
    // The loading action has unmounted. Keep focus if the user already moved elsewhere.
    if (document.activeElement === document.body) {
      (view === 'ready' ? refreshButton.current : failedBack.current)?.focus()
    }
  }, [frameId, loading, view])

  useEffect(() => {
    const lifetime = new AbortController()
    async function prepare() {
      try {
        const asset = new URL(page.url, window.location.href)
        if (asset.origin === window.location.origin && asset.pathname.startsWith('/api/management/plugins/assets/')) {
          // The management host supports HEAD. A cross-origin sandboxed frame cannot
          // tell the parent whether its load event represents a missing document.
          const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(10_000)])
          const response = await fetch(asset, { method: 'HEAD', signal, cache: 'no-store', referrerPolicy: 'no-referrer' })
          if (!lifetime.signal.aborted && !response.ok && response.status !== 405 && response.status !== 501) {
            updateView(failureForAsset(response.status))
            return
          }
        }
        if (!lifetime.signal.aborted) updateView('opening')
      } catch {
        if (!lifetime.signal.aborted) updateView('failed')
      }
    }
    void prepare()
    return () => lifetime.abort()
  }, [page.url, updateView])

  const showFrame = view === 'opening' || view === 'initializing' || view === 'ready'
  const title = view === 'denied' ? copy.denied : view === 'incompatible' ? copy.incompatible : t('atlas.pluginLoadFailed')
  const detail = view === 'missing' ? t('atlas.pluginGoneDetail') : view === 'denied' ? copy.deniedDetail
    : view === 'incompatible' ? copy.incompatibleDetail : t('atlas.pluginLoadDetail')

  return <section className="plugin-page" data-testid="plugin-page">
    <PageHeader title={page.title.trim() || t('nav.pluginPage')}
      description={page.description || `${page.pluginId} · v${page.version}`}
      actions={<Button ref={refreshButton} variant={loading || view === 'ready' ? 'ghost' : 'outline'} busy={loading} aria-busy={loading}
        onClick={retry}><RefreshCw aria-hidden="true" />{t('action.refresh')}</Button>} />
    <p className={loading ? 'plugin-page-status' : 'ui-sr-only'} role="status" aria-atomic="true">
      {loading ? <>{t('atlas.pluginWaiting')}<span className="ui-sr-only"> {copy[loadingSteps[step]]}</span></>
        : view === 'ready' ? t('atlas.pluginReady') : ''}
    </p>
    {loading && <div className="plugin-page-pending">
      <ol>{loadingSteps.map((phase, index) =>
        <li key={phase} aria-current={index === step ? 'step' : undefined} data-complete={index < step || undefined}>{copy[phase]}</li>
      )}</ol>
      <Button ref={loadingBack} variant="ghost" onClick={onBack}>{t('atlas.backPlugins')}</Button>
    </div>}
    <div aria-busy={loading} data-testid="plugin-page-content">
      {loading && <div className="plugin-page-placeholder" aria-hidden="true"><Skeleton /></div>}
      {showFrame && <PluginFrame key={frameId} page={page} onNotice={onNotice} onBack={onBack} onStateChange={updateView} />}
      {!loading && view !== 'ready' && <PageState heading="h2" layout="inset" kind={view === 'denied' ? 'permission' : 'error'}
        title={title} detail={detail} actions={<Button ref={failedBack} variant="outline" onClick={onBack}>{t('atlas.backPlugins')}</Button>} />}
    </div>
  </section>
}

function PluginFrame({ page, onNotice, onStateChange }: PluginPageProps & {
  onStateChange(state: FrameState): void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const notify = useRef(onNotice)
  notify.current = onNotice
  const [height, setHeight] = useState(640)
  const [ready, setReady] = useState(false)

  useLayoutEffect(() => {
    const target = frame.current?.contentWindow
    if (!target) return
    const lifetime = new AbortController()
    const post = (message: unknown) => { if (!lifetime.signal.aborted) target.postMessage(message, '*') }

    // A successful iframe load can still be an HTTP 404 document. Only the page bridge
    // can confirm it is ready. Reset this deadline and the RPC lifetime for each frame.
    const deadline = window.setTimeout(() => {
      onStateChange('failed')
    }, 10_000)
    const onMessage = async (event: MessageEvent) => {
      if (lifetime.signal.aborted || event.source !== target) return
      const data = event.data
      if (data === null || typeof data !== 'object' || data.__ofm !== 1) return
      if (data.type === 'ready') {
        window.clearTimeout(deadline)
        setReady(true)
        onStateChange('ready')
        post(themeMessage())
        return
      }
      if (data.type === 'resize') {
        const next = Number(data.height)
        if (Number.isFinite(next) && next > 0) setHeight(Math.max(320, Math.min(2400, Math.round(next))))
        return
      }
      if (data.type === 'notify') {
        notify.current?.(String(data.message ?? '').slice(0, 200))
        return
      }
      if (data.type !== 'rpc') return
      const id = Number(data.id)
      if (!Number.isInteger(id)) return
      try {
        const value = await management<{ result?: unknown }>('/plugins/page-rpc', {
          pluginId: page.pluginId,
          pageId: page.pageId,
          method: String(data.method ?? ''),
          params: data.params !== null && typeof data.params === 'object' ? data.params : {},
        }, lifetime.signal)
        post({ __ofm: 1, type: 'rpc-reply', id, ok: true, result: value.result ?? null })
      } catch (reason) {
        post({ __ofm: 1, type: 'rpc-reply', id, ok: false, error: failureMessage(reason) })
      }
    }
    window.addEventListener('message', onMessage)
    const observer = new MutationObserver(() => post(themeMessage()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      lifetime.abort()
      window.clearTimeout(deadline)
      window.removeEventListener('message', onMessage)
      observer.disconnect()
    }
  }, [page.pluginId, page.pageId, onStateChange])

  return <div className="plugin-page-frame" data-state={ready ? 'ready' : 'loading'}>
    <iframe
      ref={frame}
      title={page.title.trim() || t('nav.pluginPage')}
      src={page.url}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      style={{ height: `${height}px` }}
      hidden={!ready}
      onLoad={event => {
        onStateChange('initializing')
        event.currentTarget.contentWindow?.postMessage(themeMessage(), '*')
      }}
      onError={() => onStateChange('failed')}
    />
  </div>
}
