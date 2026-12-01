import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Check, CircleAlert, RefreshCw, RotateCw, ShieldCheck } from 'lucide-react'
import { Badge, Button, Card, InlineNotice, LiveRegion, ProgressState } from './components/ui'
import { failureMessage, management } from './management'
import { t, numLocale } from './i18n.mjs'
import './settings.css'
import './desktop-update.css'

interface UpdateStatus {
  currentVersion: string
  supported: boolean
  phase: 'idle' | 'checking' | 'downloading' | 'ready' | 'error'
  latest: { version: string; notes: string; publishedAt: string | null; releaseURL: string; size: number } | null
  available: boolean
  checkedAt: number | null
  received: number
  total: number
  error: string
  errorCode?: string
}
type NativeWindow = Window & { __TAURI__?: { core?: { invoke<T>(command: string): Promise<T> } } }
type UpdateActionError =
  | { action: 'check'; message: string; previousCheckedAt: number | null }
  | { action: 'download' | 'install'; message: string }
export const hasDesktopBridge = () => typeof window !== 'undefined' && typeof (window as NativeWindow).__TAURI__?.core?.invoke === 'function'
const bytes = (value: number) => `${new Intl.NumberFormat(numLocale(), { maximumFractionDigits: 1 }).format(value / 1024 / 1024)} MB`

const errorKeys: Readonly<Record<string, string>> = {
  UPDATE_CONNECTION_INTERRUPTED: 'upd.connectionInterrupted',
  UPDATE_TIMEOUT: 'upd.timeout',
  UPDATE_SOURCE_UNAVAILABLE: 'upd.sourceUnavailable',
  UPDATE_CACHE_UNAVAILABLE: 'upd.cacheUnavailable',
  UPDATE_VERIFICATION_FAILED: 'upd.verificationFailed',
  UPDATE_PREVIOUS_INSTALL_FAILED: 'upd.previousInstallFailed',
  UPDATE_FAILED: 'upd.unknownFailure',
}

function updateErrorMessage(reason: unknown, code?: string, fallback = 'upd.unknownFailure') {
  const text = (reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '').trim()
  const diagnostic = /^(?:TypeError:\s*)?terminated$/i.test(text) ? 'UPDATE_CONNECTION_INTERRUPTED' : code
  const key = diagnostic && Object.hasOwn(errorKeys, diagnostic) ? errorKeys[diagnostic] : undefined
  return key ? `${t(key)} ${t.format('manage.diagnosticCode', { code: diagnostic })}` : t(fallback)
}

export function DesktopUpdate() {
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  const [error, setError] = useState<UpdateActionError>()
  const [loadError, setLoadError] = useState('')
  const [installing, setInstalling] = useState(false)
  const [requesting, setRequesting] = useState<'check' | 'download'>()
  const [pollRevision, setPollRevision] = useState(0)
  const checkButton = useRef<HTMLButtonElement>(null)
  const installButton = useRef<HTMLButtonElement>(null)
  const downloadFocused = useRef(false)
  const live = useRef(true)
  const busyRef = useRef(false)
  const actionRevision = useRef(0)
  const native = hasDesktopBridge()
  useEffect(() => {
    live.current = true
    if (!native) return () => { live.current = false }
    let timer: ReturnType<typeof setTimeout>
    const controller = new AbortController()
    const poll = async () => {
      if (busyRef.current) { timer = setTimeout(() => { void poll() }, 1000); return }
      const revision = actionRevision.current
      try {
        const value = await management<UpdateStatus>('/desktop-update', undefined, controller.signal)
        if (controller.signal.aborted) return
        if (revision === actionRevision.current && !busyRef.current) {
          setStatus(value)
          setLoadError('')
          setError(current => {
            if (current?.action === 'download' && (value.phase === 'downloading' || value.phase === 'ready')) return undefined
            if (current?.action === 'check' && (value.phase === 'checking' ||
              (value.checkedAt !== null && value.checkedAt !== current.previousCheckedAt))) return undefined
            return current
          })
        }
        timer = setTimeout(() => { void poll() }, 1000)
      } catch (reason) {
        if (controller.signal.aborted) return
        if (revision === actionRevision.current && !busyRef.current) setLoadError(failureMessage(reason))
        timer = setTimeout(() => { void poll() }, 5000)
      }
    }
    void poll()
    return () => { controller.abort(); live.current = false; clearTimeout(timer) }
  }, [native, pollRevision])
  const action = async (name: 'check' | 'download') => {
    if (busyRef.current) return
    actionRevision.current++
    busyRef.current = true; setRequesting(name); setError(undefined)
    try {
      const value = await management<UpdateStatus>(`/desktop-update/${name}`, {})
      if (live.current) { setStatus(value); setLoadError('') }
    } catch (reason) {
      if (!live.current) return
      const message = failureMessage(reason)
      setError(name === 'check' ? { action: name, message, previousCheckedAt: status?.checkedAt ?? null } : { action: name, message })
    }
    finally { busyRef.current = false; if (live.current) setRequesting(undefined) }
  }
  const install = async () => {
    if (busyRef.current || status?.phase !== 'ready') return
    busyRef.current = true; setInstalling(true); setError(undefined)
    try { await (window as NativeWindow).__TAURI__!.core!.invoke('install_desktop_update') }
    catch (reason) { if (live.current) { setError({ action: 'install', message: updateErrorMessage(reason, undefined, 'upd.installFailed') }); setInstalling(false); busyRef.current = false } }
  }
  useLayoutEffect(() => {
    if (status?.phase !== 'ready' || !downloadFocused.current) return
    downloadFocused.current = false
    if (document.activeElement === document.body) installButton.current?.focus({ preventScroll: true })
  }, [status?.phase])

  const checking = requesting === 'check' || status?.phase === 'checking'
  const downloading = requesting === 'download' || status?.phase === 'downloading'
  const busy = checking || downloading || installing
  const progress = status?.phase === 'downloading' ? status : undefined
  const received = progress && Number.isFinite(progress.received) ? Math.max(0, progress.received) : 0
  const total = progress?.total ?? 0
  const percentage = Number.isFinite(total) && total > 0 ? Math.min(100, Math.round(received / total * 100)) : undefined
  const currentError = error?.message || loadError || (status && (status.phase === 'error' || status.error)
    ? updateErrorMessage(status.error, status.errorCode) : '')
  const downloadDetail = percentage !== undefined ? `${percentage}% · ${bytes(received)} / ${bytes(total)}`
    : received > 0 ? t.format('upd.receivedUnknown', { received: bytes(received) }) : t('upd.waitingTotal')
  const idleMessage = !currentError && status?.checkedAt && status.phase === 'idle' && !status.available
    ? t(status.latest ? 'upd.upToDate' : 'upd.noRelease') : ''
  const announcedPercent = percentage === undefined ? undefined : Math.floor(percentage / 10) * 10
  const announcement = currentError ? undefined : native && !status ? t('upd.readingStatus') : installing ? t('upd.preparing')
    : downloading ? t.format('upd.downloadAnnouncement', { detail: announcedPercent === undefined ? t('upd.waitingTotal') : `${announcedPercent}%` })
      : checking ? t('upd.checking') : status?.phase === 'ready' ? t('upd.ready') : idleMessage || undefined

  function retryStatus() {
    setLoadError('')
    setPollRevision(revision => revision + 1)
    checkButton.current?.focus({ preventScroll: true })
  }
  return <div className="settings-browser desktop-update-browser" data-testid="desktop-update-ready">
    <header className="dashboard-heading"><div><div className="heading-eyebrow">{t('atlas.system')}</div>
      <h1>{t('nav.updates')}</h1><p>{t('upd.sub')}</p></div>
      <Badge tone={status?.phase === 'ready' ? 'success' : 'neutral'}>{status?.phase === 'ready' ? t('upd.badgeReady') : t('upd.badgeDesktop')}</Badge></header>
    <Card className="settings-card"><div className="settings-card-heading"><RefreshCw size={16} aria-hidden="true" /><div><h2>{t('upd.cardTitle')}</h2><p>{t('upd.cardSub')}</p></div></div>
      <div className="desktop-update-versions"><div><small>{t('upd.current')}</small><strong>{status?.currentVersion ? `v${status.currentVersion}` : '—'}</strong></div>
        <div><small>{t('upd.latest')}</small><strong>{status?.latest ? `v${status.latest.version}` : t('upd.notChecked')}</strong></div>
        <div><small>{t('upd.lastChecked')}</small><span>{status?.checkedAt ? new Date(status.checkedAt).toLocaleString(numLocale()) : t('upd.neverChecked')}</span></div></div>
      {!native ? <p className="settings-note"><CircleAlert size={15} aria-hidden="true" />{t('upd.desktopOnly')}</p>
        : status && !status.supported ? <p className="settings-note"><CircleAlert size={15} aria-hidden="true" />{t('upd.platformOnly')}</p>
          : <div className="desktop-update-actions">
            <Button ref={checkButton} variant="outline" busy={checking} aria-disabled={busy || !status}
              onClick={() => { void action('check') }}><RefreshCw size={15} aria-hidden="true" />{t('upd.check')}</Button>
            {status?.available && status.phase !== 'ready' && <Button busy={downloading} aria-disabled={busy}
              onFocus={() => { downloadFocused.current = true }} onBlur={() => { downloadFocused.current = false }}
              onClick={() => { void action('download') }}>
              <ArrowDownToLine size={15} aria-hidden="true" />{t('upd.download')}{status.latest ? ` · ${bytes(status.latest.size)}` : ''}
            </Button>}
            {status?.phase === 'ready' && <Button ref={installButton} busy={installing} aria-disabled={busy}
              onClick={() => { void install() }}><RotateCw size={15} aria-hidden="true" />{t('upd.install')}</Button>}
          </div>}
      <LiveRegion notice={announcement} alert={currentError || undefined} />
      {native && !status && !currentError && <p className="settings-note">{t('upd.readingStatus')}</p>}
      {checking && <p className="settings-note">{t('upd.checking')}</p>}
      {idleMessage && <p className="settings-note"><Check size={15} aria-hidden="true" />{idleMessage}</p>}
      {downloading && <ProgressState className="desktop-update-progress" title={t('upd.downloading')} label={t('upd.progress')}
        detail={downloadDetail} value={percentage} />}
      {status?.phase === 'ready' && !installing && <p className="settings-note"><ShieldCheck size={15} aria-hidden="true" />{t('upd.ready')}</p>}
      {installing && <p className="settings-note"><RotateCw size={15} aria-hidden="true" />{t('upd.preparing')}</p>}
      {currentError && <InlineNotice tone="error" className="desktop-update-error"
        actions={loadError && !error && <Button variant="ghost" onClick={retryStatus}>{t('upd.retryStatus')}</Button>}>
        <strong>{t(loadError && !error ? 'upd.loadFailed' : 'upd.failedTitle')}</strong><p>{currentError}</p>
        {status?.currentVersion && <p>{t.format('upd.runningVersion', { version: status.currentVersion })}</p>}
      </InlineNotice>}
    </Card>
    {status?.latest && <Card className="settings-card"><div className="settings-card-heading"><ArrowDownToLine size={16} aria-hidden="true" /><div><h2>{t.format('upd.notesTitle', { version: status.latest.version })}</h2><p>{status.latest.publishedAt ? new Date(status.latest.publishedAt).toLocaleDateString(numLocale()) : t('upd.notesDate')}</p></div></div>
      <div className="desktop-update-notes">{status.latest.notes || t('upd.notesEmpty')}</div></Card>}
  </div>
}
