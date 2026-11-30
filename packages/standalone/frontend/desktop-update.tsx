import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Check, CircleAlert, RefreshCw, RotateCw, ShieldCheck } from 'lucide-react'
import { Badge, Button, Card, ProgressState } from './components/ui'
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
const bytes = (value: number) => `${(value / 1024 / 1024).toFixed(1)} MB`

function updateErrorMessage(reason: unknown, code?: string, fallback = 'upd.unknownFailure') {
  const text = (reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '').trim()
  const interrupted = code === 'UPDATE_CONNECTION_INTERRUPTED' || /^(?:TypeError:\s*)?terminated$/i.test(text)
  const diagnostic = interrupted ? 'UPDATE_CONNECTION_INTERRUPTED' : code === 'UPDATE_FAILED' ? code : undefined
  if (diagnostic) {
    return `${t(interrupted ? 'upd.connectionInterrupted' : 'upd.unknownFailure')} ${t.format('manage.diagnosticCode', { code: diagnostic })}`
  }
  if (/\p{Script=Han}/u.test(text)) return text
  return t(fallback)
}

export function DesktopUpdate() {
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  const [error, setError] = useState<UpdateActionError>()
  const [loadError, setLoadError] = useState('')
  const [installing, setInstalling] = useState(false)
  const [requesting, setRequesting] = useState(false)
  const live = useRef(true)
  const busyRef = useRef(false)
  const actionRevision = useRef(0)
  const native = hasDesktopBridge()
  useEffect(() => {
    live.current = true
    if (!native) return () => { live.current = false }
    let timer: ReturnType<typeof setTimeout>
    let cancelled = false
    const poll = async () => {
      if (busyRef.current) { timer = setTimeout(() => { void poll() }, 1000); return }
      const revision = actionRevision.current
      try {
        const value = await management<UpdateStatus>('/desktop-update')
        if (cancelled) return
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
        if (cancelled) return
        if (revision === actionRevision.current && !busyRef.current) setLoadError(failureMessage(reason))
        timer = setTimeout(() => { void poll() }, 5000)
      }
    }
    void poll()
    return () => { cancelled = true; live.current = false; clearTimeout(timer) }
  }, [native])
  const action = async (name: 'check' | 'download') => {
    if (busyRef.current) return
    actionRevision.current++
    busyRef.current = true; setRequesting(true); setError(undefined)
    try {
      const value = await management<UpdateStatus>(`/desktop-update/${name}`, {})
      if (live.current) { setStatus(value); setLoadError('') }
    } catch (reason) {
      if (!live.current) return
      const message = failureMessage(reason)
      setError(name === 'check' ? { action: name, message, previousCheckedAt: status?.checkedAt ?? null } : { action: name, message })
    }
    finally { busyRef.current = false; if (live.current) setRequesting(false) }
  }
  const install = async () => {
    if (busyRef.current || status?.phase !== 'ready') return
    busyRef.current = true; setInstalling(true); setError(undefined)
    try { await (window as NativeWindow).__TAURI__!.core!.invoke('install_desktop_update') }
    catch (reason) { if (live.current) { setError({ action: 'install', message: updateErrorMessage(reason, undefined, 'upd.installFailed') }); setInstalling(false); busyRef.current = false } }
  }
  const busy = requesting || installing || status?.phase === 'checking' || status?.phase === 'downloading'
  const percentage = status?.total && status.total > 0 && Number.isFinite(status.received)
    ? Math.min(100, Math.max(0, Math.round(status.received / status.total * 100))) : undefined
  const currentError = error?.message || loadError || (status && (status.phase === 'error' || status.error)
    ? updateErrorMessage(status.error, status.errorCode) : '')
  const downloadDetail = status?.phase === 'downloading' && percentage !== undefined
    ? `${percentage}% · ${bytes(status.received)} / ${bytes(status.total)}` : t('upd.waitingTotal')
  const idleMessage = status?.checkedAt && status.phase === 'idle' && !status.available
    ? t(status.latest ? 'upd.upToDate' : 'upd.noRelease') : ''
  const announcement = currentError ? '' : installing ? t('upd.preparing')
    : status?.phase === 'downloading' ? t.format('upd.downloadAnnouncement', { detail: downloadDetail })
      : status?.phase === 'ready' ? t('upd.ready') : idleMessage
  return <div className="settings-browser desktop-update-browser" data-testid="desktop-update-ready">
    <header className="dashboard-heading"><div><div className="heading-eyebrow">{t('atlas.system')}</div>
      <h1>{t('nav.updates')}</h1><p>{t('upd.sub')}</p></div>
      <Badge tone={status?.phase === 'ready' ? 'success' : 'neutral'}>{status?.phase === 'ready' ? t('upd.badgeReady') : t('upd.badgeDesktop')}</Badge></header>
    <Card className="settings-card"><div className="settings-card-heading"><RefreshCw size={16} /><div><h2>{t('upd.cardTitle')}</h2><p>{t('upd.cardSub')}</p></div></div>
      <div className="desktop-update-versions"><div><small>{t('upd.current')}</small><strong>{status?.currentVersion ? `v${status.currentVersion}` : '—'}</strong></div>
        <div><small>{t('upd.latest')}</small><strong>{status?.latest ? `v${status.latest.version}` : t('upd.notChecked')}</strong></div>
        <div><small>{t('upd.lastChecked')}</small><span>{status?.checkedAt ? new Date(status.checkedAt).toLocaleString(numLocale()) : t('upd.neverChecked')}</span></div></div>
      {!native ? <p className="settings-note"><CircleAlert size={15} />{t('upd.desktopOnly')}</p>
        : status && !status.supported ? <p className="settings-note"><CircleAlert size={15} />{t('upd.platformOnly')}</p>
          : <div className="desktop-update-actions"><Button variant="outline" busy={requesting || status?.phase === 'checking'} disabled={!!busy || !status} onClick={() => { void action('check') }}><RefreshCw size={15} />{t('upd.check')}</Button>
            {status?.available && status.phase !== 'ready' && <Button busy={status.phase === 'downloading'} disabled={!!busy} onClick={() => { void action('download') }}><ArrowDownToLine size={15} />{t('upd.download')}{status.latest ? ` · ${bytes(status.latest.size)}` : ''}</Button>}
            {status?.phase === 'ready' && <Button busy={installing} disabled={!!busy} onClick={() => { void install() }}><RotateCw size={15} />{t('upd.install')}</Button>}</div>}
      <div className="ui-sr-only" role="status" aria-atomic="true">{announcement}</div>
      {idleMessage && <p className="settings-note"><Check size={15} />{idleMessage}</p>}
      {status?.phase === 'downloading' && <ProgressState className="desktop-update-progress" title={t('upd.downloading')}
        detail={downloadDetail} value={percentage} />}
      {status?.phase === 'ready' && <p className="settings-note"><ShieldCheck size={15} />{t('upd.ready')}</p>}
      {installing && <p className="settings-note"><RotateCw size={15} />{t('upd.preparing')}</p>}
      {currentError && <p className="settings-save-error" role="alert"><CircleAlert size={15} /><span>{currentError}</span></p>}
    </Card>
    {status?.latest && <Card className="settings-card"><div className="settings-card-heading"><ArrowDownToLine size={16} /><div><h2>{t.format('upd.notesTitle', { version: status.latest.version })}</h2><p>{status.latest.publishedAt ? new Date(status.latest.publishedAt).toLocaleDateString(numLocale()) : t('upd.notesDate')}</p></div></div>
      <div className="desktop-update-notes">{status.latest.notes || t('upd.notesEmpty')}</div></Card>}
  </div>
}
