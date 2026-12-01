import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button, PageHeader, PageState, Skeleton } from './components/ui'
import { t } from './i18n.mjs'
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
type FrameState = 'loading' | 'ready' | 'failed'

export function PluginPage({ page, onNotice, onBack }: PluginPageProps) {
  const [generation, setGeneration] = useState(0)
  const [status, setStatus] = useState<{ frameId: string; view: FrameState }>()
  const refreshButton = useRef<HTMLButtonElement>(null)
  const focusRefresh = useRef(false)
  const frameId = JSON.stringify([page.pluginId, page.pageId, page.url, generation])
  const view = status?.frameId === frameId ? status.view : 'loading'
  const updateView = useCallback((next: FrameState) => setStatus({ frameId, view: next }), [frameId])
  const retry = () => {
    focusRefresh.current = true
    setGeneration(current => current + 1)
  }
  useLayoutEffect(() => {
    if (!focusRefresh.current) return
    focusRefresh.current = false
    refreshButton.current?.focus({ preventScroll: true })
  }, [generation])
  return <section className="plugin-page" data-testid="plugin-page">
    <PageHeader title={page.title.trim() || t('nav.pluginPage')}
      description={page.description || `${page.pluginId} · v${page.version}`}
      actions={<Button ref={refreshButton} variant="ghost" busy={view === 'loading'}
        aria-busy={view === 'loading'} onClick={retry}><RefreshCw aria-hidden="true" />{t('action.refresh')}</Button>} />
    <p className={view === 'loading' ? 'plugin-page-pending' : 'ui-sr-only'} role="status" aria-atomic="true">
      {view === 'loading' ? t('atlas.pluginWaiting') : view === 'ready' ? t('atlas.pluginReady') : ''}
    </p>
    <div aria-busy={view === 'loading'} data-testid="plugin-page-content">
      {view === 'loading' && <div className="plugin-page-placeholder" aria-hidden="true"><Skeleton /></div>}
      <PluginFrame key={frameId} page={page} onNotice={onNotice} onBack={onBack} onStateChange={updateView} />
    </div>
  </section>
}

function PluginFrame({ page, onNotice, onBack, onStateChange }: PluginPageProps & {
  onStateChange(state: FrameState): void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const notify = useRef(onNotice)
  notify.current = onNotice
  const [height, setHeight] = useState(640)
  const [state, setState] = useState<FrameState>('loading')
  const failed = state === 'failed'

  useLayoutEffect(() => {
    const target = frame.current?.contentWindow
    if (failed || !target) return
    const lifetime = new AbortController()
    const post = (message: unknown) => { if (!lifetime.signal.aborted) target.postMessage(message, '*') }

    // A successful iframe load can still be an HTTP 404 document. Only the page bridge
    // can confirm it is ready. Reset this deadline and the RPC lifetime for each frame.
    const deadline = window.setTimeout(() => {
      setState('failed')
      onStateChange('failed')
    }, 10_000)
    const onMessage = async (event: MessageEvent) => {
      if (lifetime.signal.aborted || event.source !== target) return
      const data = event.data
      if (data === null || typeof data !== 'object' || data.__ofm !== 1) return
      if (data.type === 'ready') {
        window.clearTimeout(deadline)
        setState('ready')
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
  }, [failed, page.pluginId, page.pageId, onStateChange])

  return <>
    {failed ? <PageState heading="h2" layout="inset" kind="error" title={t('atlas.pluginLoadFailed')} detail={t('atlas.pluginLoadDetail')}
      actions={<Button variant="ghost" onClick={onBack}>{t('atlas.backPlugins')}</Button>} />
    : <div className="plugin-page-frame" data-state={state}>
    <iframe
      ref={frame}
      title={page.title.trim() || t('nav.pluginPage')}
      src={page.url}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      style={{ height: `${height}px` }}
      hidden={state !== 'ready'}
      onLoad={event => event.currentTarget.contentWindow?.postMessage(themeMessage(), '*')}
      onError={() => { setState('failed'); onStateChange('failed') }}
    />
    </div>}
  </>
}
