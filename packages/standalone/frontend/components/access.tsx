import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowRight, Copy, KeyRound, SquareTerminal } from 'lucide-react'
import { t, getLocale, switchLocale } from '../i18n.mjs'
import { BrandMark, SkipLink } from './shell'
import { Button, Field, Input, PageHeader, PageState } from './ui'

const platform = document.getElementById('root')?.dataset.loginPlatform ??
  (/Windows/i.test(navigator.userAgent) ? 'windows' : /Macintosh|Mac OS/i.test(navigator.userAgent) ? 'macos' : 'unsupported')
const loginCommand = platform === 'windows'
  ? '$ofmLogin = Get-Content -LiteralPath "$env:USERPROFILE\\.our-free-model\\settings.json" -Raw -Encoding UTF8 | ConvertFrom-Json; $(if ($ofmLogin.managementKey) { $ofmLogin.managementKey } else { $ofmLogin.forwardKey }) | Set-Clipboard'
  : platform === 'macos'
    ? `node -e 'const fs = require("node:fs"); const {execFileSync} = require("node:child_process"); const settings = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); const key = settings.managementKey ?? settings.forwardKey; if (typeof key !== "string" || !key.trim()) throw new Error("missing login token"); execFileSync("/usr/bin/pbcopy", [], {input: key});' "$HOME/.our-free-model/settings.json"`
    : `node -e 'const fs = require("node:fs"); const settings = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); const key = settings.managementKey ?? settings.forwardKey; if (typeof key !== "string" || !key.trim()) throw new Error("missing login token"); process.stdout.write(key + "\\n");' "$HOME/.our-free-model/settings.json"`

export function AccessLayout({ children }: { children: ReactNode }) {
  return <div className="atlas-access">
    <SkipLink />
    <header className="atlas-access-brand"><BrandMark /><strong>Our Free Model</strong><span>{t('atlas.localConsole')}</span></header>
    <main id="main-content" tabIndex={-1} className="atlas-access-main"><div className="atlas-access-column">{children}</div></main>
  </div>
}

export function LoadingScreen() {
  return <AccessLayout><div id="loading-screen"><PageState kind="loading" title={t('ui.connecting')}
    context={t('atlas.accessContext')} detail={t('atlas.startupDetail')} skeleton="access" /></div></AccessLayout>
}

export function LoginScreen({ reason, onLogin, onTerminal, getError }: {
  reason?: string; onLogin(key: string): Promise<void>; onTerminal(): Promise<void>; getError(error: unknown): string
}) {
  const terminalName = platform === 'windows' ? 'PowerShell' : t('app.terminal')
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [submitBusy, setSubmitBusy] = useState(false)
  const [terminalBusy, setTerminalBusy] = useState(false)
  const tokenRef = useRef<HTMLInputElement>(null)
  const commandRef = useRef<HTMLTextAreaElement>(null)
  const busy = submitBusy || terminalBusy

  useEffect(() => { if (reason || error) tokenRef.current?.focus({ preventScroll: true }) }, [reason, error])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const token = key.trim()
    if (!token) { setError(t('atlas.loginRequired')); tokenRef.current?.focus(); return }
    setSubmitBusy(true)
    setError('')
    setKey('')
    try { await onLogin(token) }
    catch (failure) { setError(getError(failure)) }
    finally { setSubmitBusy(false) }
  }

  async function openTerminal() {
    if (platform === 'unsupported' || busy) return
    setTerminalBusy(true)
    setStatus(t.format('login.opening', { terminal: terminalName }))
    try {
      await onTerminal()
      setStatus(t.format('login.requested', { terminal: terminalName }))
      tokenRef.current?.focus()
    } catch (failure) { setStatus(t.format('login.openFailed', { detail: getError(failure) })) }
    finally { setTerminalBusy(false) }
  }

  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(loginCommand)
      setStatus(t.format('login.commandCopied', { terminal: terminalName }))
    } catch {
      commandRef.current?.focus()
      commandRef.current?.select()
      setStatus(t.format('login.copyNotAllowed', { key: platform === 'macos' ? '⌘ + C' : 'Ctrl + C' }))
    }
  }

  return <AccessLayout><section id="login-screen" className="login-shell" data-testid="login-screen">
    <PageHeader eyebrow={t('atlas.accessContext')} title={t('login.heading')} description={t('login.intro')} display />
    <div className="atlas-access-card">
      {reason && <p className="login-session-row" id="login-session-reason">{reason}</p>}
      <form id="login-form" noValidate onSubmit={event => { void submit(event) }} aria-busy={submitBusy}>
        <Field id="login-key" label={t('login.tokenLabel')} error={error} errorId="login-error"
          describedBy={reason ? 'login-session-reason' : undefined}>{field =>
          <Input {...field} ref={tokenRef} name="key" type="password" autoComplete="off" required readOnly={submitBusy}
            value={key} onChange={event => { setKey(event.target.value); setError('') }} />}</Field>
        <div className="login-submit-row">
          <Button variant="primary" type="submit" busy={submitBusy} disabled={terminalBusy}>
            <span>{t('login.submit')}</span><ArrowRight aria-hidden="true" />
          </Button>
        </div>
      </form>
      <p className={submitBusy ? 'login-progress' : 'ui-sr-only'} role="status" aria-atomic="true">
        {submitBusy ? t('atlas.loginBusy') : ''}
      </p>
    </div>
    <div className="ui-sr-only" role="alert">{error || reason}</div>
    <section className="login-help">
      <div className="login-help-header"><KeyRound aria-hidden="true" /><div><h2>{t('login.noToken')}</h2>
        <p id="login-terminal-help">{platform === 'unsupported' ? t('login.manualHint') : t.format('login.autoHint', { terminal: terminalName })}</p>
      </div></div>
      <Button id="login-terminal" variant="secondary" data-login-platform={platform} aria-describedby="login-terminal-help"
        disabled={platform === 'unsupported' || submitBusy} busy={terminalBusy} onClick={() => void openTerminal()}>
        <SquareTerminal aria-hidden="true" />{t.format('login.openButton', { terminal: terminalName })}
      </Button>
      <p id="login-help-status" role="status">{status}</p>
      <details><summary>{t('login.manualHeading')}</summary>
        <p>{t('login.pathBefore')}<code>.our-free-model/settings.json</code>{t('login.pathAfter')}<code>managementKey</code>{t('login.fieldAfter')}</p>
        <Field id="login-command" label={t('login.commandLabel')}>{field =>
          <textarea {...field} ref={commandRef} readOnly rows={4} spellCheck={false} value={loginCommand} />}</Field>
        <Button id="copy-login-command" variant="ghost" onClick={() => void copyCommand()}><Copy aria-hidden="true" />{t('login.copyCommand')}</Button>
      </details>
    </section>
    <div className="login-footer">
      <p>{t('login.note')}</p>
      <Button variant="ghost" data-testid="login-lang" onClick={() => switchLocale(getLocale() === 'zh' ? 'en' : 'zh')}>
        {getLocale() === 'zh' ? t('nav.switchToEnglish') : t('nav.switchToChinese')}
      </Button>
    </div>
  </section></AccessLayout>
}
