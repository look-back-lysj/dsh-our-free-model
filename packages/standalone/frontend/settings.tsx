import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { CircleAlert, RotateCcw, Save } from 'lucide-react'
import { Badge, Button, InlineNotice, Input, PageHeader, Select, SwitchInput } from './components/ui'
import { getLocale, switchLocale, t } from './i18n.mjs'
import { settingsDraft, settingsChanged, syncSettings, validateSettingsDraft } from './settings-data.mjs'
import { visibilityCopy } from './visibility-data.mjs'
import { failureMessage } from './management'
import type { Host, Summary } from './types'
import './settings.css'

type Draft = ReturnType<typeof settingsDraft>
type NumberField = 'defaultMaxTokens' | 'probeIntervalMinutes' | 'laneMaxTries'
type FieldName = NumberField | 'laneExits'
const groups = ['inference', 'refresh', 'lane', 'appearance'] as const
type Group = typeof groups[number]
const groupId = (group: Group) => `settings-group-${group}`
const connectionError = (reason: unknown) => reason instanceof Error
  ? reason.name === 'TimeoutError' ? t('notice.saveTimeout')
    : reason instanceof TypeError ? t('notice.saveFetchFailed')
    : failureMessage(reason) : t('notice.saveErrorFallback')
const statusOf = (reason: unknown) => (reason as { status?: number } | undefined)?.status

function invalidExit(list: string) {
  return list.split('\n').some(line => {
    const address = line.trim().replace(/^pool\+/i, '').replace(/#pool$/i, '').trim()
    if (!line.trim()) return false
    try { return !['http:', 'https:', 'socks5:', 'socks5h:'].includes(new URL(address).protocol) }
    catch { return true }
  })
}

function SettingsGroup({ group, title, detail, children }: { group: Group; title: string; detail?: string; children: ReactNode }) {
  return <section className="settings-section" aria-labelledby={groupId(group)}>
    <header><h2 id={groupId(group)} tabIndex={-1}>{title}</h2>{detail && <p>{detail}</p>}</header>
    <div className="settings-list">{children}</div>
  </section>
}

export function Settings({ summary, host, active, settingsUnavailable, onSettingsSwitchLogin }: {
  summary: Summary; host: Host; active: boolean; settingsUnavailable?: string; onSettingsSwitchLogin?(): void
}) {
  const visibility = visibilityCopy(document.documentElement.lang)
  const [state, setState] = useState(() => ({ saved: summary.settings, draft: settingsDraft(summary.settings) }))
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({})
  const [errorAttempt, setErrorAttempt] = useState(0)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [forbidden, setForbidden] = useState(false)
  const [exitForbidden, setExitForbidden] = useState(false)
  const [exitNote, setExitNote] = useState('')
  const [clearingExits, setClearingExits] = useState(false)
  const [selectedGroup, setSelectedGroup] = useState<Group>('inference')
  const indexScroll = useRef<number | undefined>(undefined)
  const errorSummary = useRef<HTMLDivElement>(null)
  const savingRef = useRef(false)
  const clearingRef = useRef(false)
  const mounted = useRef(true)
  const activeRef = useRef(active)
  const generation = useRef(0)
  activeRef.current = active
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; generation.current++ }
  }, [])
  useEffect(() => {
    if (!active) { generation.current++; setMessage(''); setError('') }
  }, [active])
  useEffect(() => {
    setState(previous => syncSettings(previous, summary.settings, savingRef.current))
  }, [summary.settings])
  useLayoutEffect(() => {
    if (!errorAttempt) return
    errorSummary.current?.focus()
  }, [errorAttempt])
  const dirty = settingsChanged(state.draft, state.saved)
  useEffect(() => {
    if (!dirty) return
    const keepDraft = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true }
    window.addEventListener('beforeunload', keepDraft)
    return () => window.removeEventListener('beforeunload', keepDraft)
  }, [dirty])
  useEffect(() => {
    if (!active) return
    const followScroll = () => {
      if (indexScroll.current === window.scrollY) return
      indexScroll.current = undefined
      const current = [...groups].reverse().find(group => (document.getElementById(groupId(group))?.getBoundingClientRect().top ?? Infinity) <= 112)
      setSelectedGroup(current ?? groups[0])
    }
    followScroll()
    window.addEventListener('scroll', followScroll, { passive: true })
    window.addEventListener('resize', followScroll)
    return () => {
      window.removeEventListener('scroll', followScroll)
      window.removeEventListener('resize', followScroll)
    }
  }, [active])

  const chinese = t.locale === 'zh'
  const appearance = chinese ? '界面偏好' : 'Interface preferences'
  const lockReason = forbidden ? t('atlas.permission') : settingsUnavailable
  const locked = Boolean(lockReason)
  const languageHelp = dirty ? (chinese ? '保存或撤销修改后可切换语言。' : 'Save or discard your edits before changing languages.')
    : chinese ? '切换后重新载入控制台。' : 'Changing the language reloads the console.'
  const groupTitles = { inference: t('cfg.inferenceTitle'), refresh: t('cfg.refreshTitle'), lane: t('cfg.laneTitle'), appearance }
  const laneExitLabels: string[] = summary.settings.freeLane?.proxies ?? []
  const clearExits = async () => {
    if (locked || exitForbidden || clearingRef.current || savingRef.current || !activeRef.current) return
    clearingRef.current = true
    setClearingExits(true)
    setExitNote('')
    try {
      const cleared = await host.clearLaneExits()
      if (!mounted.current) return
      setExitNote(t.format('cfg.exitCleared', { n: cleared }))
      try { await host.refresh() } catch { /* 写入结果已确认。 */ }
    } catch (reason) {
      if (!mounted.current) return
      if (statusOf(reason) === 403) setExitForbidden(true)
      else setExitNote(connectionError(reason))
    } finally {
      clearingRef.current = false
      if (mounted.current) setClearingExits(false)
    }
  }
  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setState(previous => ({ ...previous, draft: { ...previous.draft, [key]: value } }))
    setErrors(previous => ({ ...previous, [key]: undefined }))
    setMessage(''); setError('')
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!dirty || locked || savingRef.current || clearingRef.current || !activeRef.current) return
    const validation = validateSettingsDraft(state.draft)
    const nextErrors: Partial<Record<FieldName, string>> = { ...validation.errors }
    if (invalidExit(state.draft.laneExits)) {
      nextErrors.laneExits = chinese ? '请检查出口地址。每行填写一个 HTTP、HTTPS、SOCKS5 或 SOCKS5H 地址。'
        : 'Check the exit addresses. Enter one HTTP, HTTPS, SOCKS5 or SOCKS5H URL per line.'
    }
    setErrors(nextErrors); setMessage(''); setError('')
    if (!validation.patch || nextErrors.laneExits) {
      setErrorAttempt(attempt => attempt + 1)
      return
    }
    const started = ++generation.current
    const feedbackCurrent = () => mounted.current && activeRef.current && started === generation.current
    savingRef.current = true
    setSaving(true)
    try {
      const saved = await host.saveSettings(validation.patch)
      if (!mounted.current) return
      setState({ saved, draft: settingsDraft(saved) })
      if (feedbackCurrent()) setMessage(t('notice.saved'))
      try { await host.refresh() } catch {
        if (feedbackCurrent()) setMessage(t('notice.savedRefreshPending'))
      }
    } catch (reason) {
      if (mounted.current && statusOf(reason) === 403) setForbidden(true)
      else if (feedbackCurrent()) setError(statusOf(reason) === 400 ? t('notice.saveErrorFallback') : connectionError(reason))
    } finally {
      savingRef.current = false
      if (mounted.current) setSaving(false)
    }
  }
  const timing = (label: string, help: string) =>
    <span className="settings-timing" title={help}>{label}</span>
  const toggle = (name: 'enabled' | 'exposeRegionModels' | 'streamRecovery' | 'standaloneProbe', label: string, help: string, disabled: boolean, effect: string, effectHelp: string) =>
    <label className="settings-field">
      <span><strong><span id={`setting-${name}-label`}>{label}</span>{timing(effect, effectHelp)}</strong>
        <small id={`setting-${name}-description`}>{help}</small></span>
      <SwitchInput name={name} disabled={disabled} aria-labelledby={`setting-${name}-label`} aria-describedby={`setting-${name}-description`}
        checked={state.draft[name]} onChange={event => update(name, event.target.checked)} />
    </label>
  const numeric = (name: NumberField, label: string, help: string, min: number, max: number, effect: string, effectHelp: string) =>
    <div className="settings-field settings-number-field">
      <label htmlFor={`setting-${name}`}><strong>{label}{timing(effect, effectHelp)}</strong>
        <small id={`setting-help-${name}`}>{help}</small></label>
      <Input id={`setting-${name}`} name={name} type="number" min={min} max={max} step={1} required
        value={state.draft[name]} onChange={event => update(name, event.target.value)} invalid={Boolean(errors[name])}
        aria-describedby={`setting-help-${name}${errors[name] ? ' setting-error-' + name : ''}`} />
      {errors[name] && <p id={`setting-error-${name}`} className="settings-field-error">{errors[name]}</p>}
    </div>

  if (!active) return null
  const fieldErrors = Object.entries(errors).filter((entry): entry is [FieldName, string] => Boolean(entry[1]))
  const saveLabel = t('cfg.save')
  const readOnlyLabel = chinese ? '设置只读' : 'Settings are read-only'
  const formStatus = saving ? t('cfg.saving') : lockReason ? readOnlyLabel
    : error ? (chinese ? '保存失败，已保留草稿' : 'Save failed. Edits kept.')
    : dirty ? t('cfg.unsaved') : message || t('cfg.synced')
  const statusTone = error ? 'error' : lockReason || dirty ? 'warning' : message ? 'success' : 'neutral'
  return <div className="settings-browser settings-form-page" data-testid="settings-ready">
    <div className="settings-layout">
      <PageHeader title={t('cfg.heading')} description={t('cfg.sub')} actions={
        <Badge tone={summary.settings.enabled ? 'success' : 'warning'}>{t(summary.settings.enabled ? 'cfg.serviceEnabled' : 'cfg.servicePaused')}</Badge>
      } />
      <nav className="settings-index" aria-label={chinese ? '设置分组' : 'Settings sections'}>
        {groups.map(group => <Button key={group} variant="ghost" aria-current={selectedGroup === group ? 'location' : undefined} onClick={() => {
          const heading = document.getElementById(groupId(group))
          heading?.scrollIntoView({ block: 'start', behavior: 'instant' })
          heading?.focus({ preventScroll: true })
          indexScroll.current = window.scrollY
          setSelectedGroup(group)
        }}>{groupTitles[group]}</Button>)}
      </nav>

      <form className="settings-form" onSubmit={event => { void submit(event) }} noValidate>
        {!forbidden && locked && <p className="settings-lock settings-offline-lock">
          {readOnlyLabel}{dirty && ' · ' + t('cfg.unsaved')}
        </p>}
        {fieldErrors.length > 0 && <div className="settings-validation" ref={errorSummary} tabIndex={-1}
          role="group" aria-labelledby="settings-validation-heading">
          <h2 id="settings-validation-heading">{chinese ? '请修正以下设置' : 'Correct these settings'}</h2>
          <ul>{fieldErrors.map(([name, detail]) => <li key={name}><Button variant="ghost" aria-disabled={locked || saving} onClick={() => {
            const field = document.getElementById(`setting-${name}`)
            field?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
            field?.focus({ preventScroll: true })
          }}>{detail}</Button></li>)}</ul>
        </div>}
        <fieldset disabled={locked || saving} className="settings-fieldset">
          <SettingsGroup group="inference" title={groupTitles.inference} detail={t('cfg.inferenceSub')}>
            {toggle('enabled', t('cfg.enabled'), t('cfg.enabledHelp'), false, visibility.timingLive, visibility.timingLiveHelp)}
            {toggle('exposeRegionModels', t('cfg.exposeRegion'), t('cfg.exposeRegionHelp'), false, visibility.timingLive, visibility.timingLiveHelp)}
            {toggle('streamRecovery', t('cfg.recovery'), t('cfg.recoveryHelp'), false, visibility.timingNextRequest, visibility.timingNextRequestHelp)}
            {numeric('defaultMaxTokens', t('cfg.maxTokens'), t('cfg.maxTokensHelp'), 512, 131072, visibility.timingNextRequest, visibility.timingNextRequestHelp)}
            <p className="settings-group-note">{visibility.managedInModels}</p>
          </SettingsGroup>
          <SettingsGroup group="refresh" title={groupTitles.refresh} detail={t('cfg.refreshSub')}>
            {numeric('probeIntervalMinutes', t('cfg.interval'), t('cfg.intervalHelp'), 1, 1440, visibility.timingNextCycle, visibility.timingNextCycleHelp)}
            {toggle('standaloneProbe', t('cfg.probe'), t('cfg.probeHelp'), true, visibility.timingNextCycle, visibility.timingNextCycleHelp)}
            <p className="settings-group-note">{t(summary.automaticRefresh ? 'cfg.refreshOn' : 'cfg.refreshOff')}</p>
          </SettingsGroup>
          <SettingsGroup group="lane" title={groupTitles.lane} detail={t('cfg.laneSub')}>
            <div className="settings-field settings-field-stacked">
              <label htmlFor="setting-laneExits"><strong>{t('cfg.laneExitsLabel')}{timing(visibility.timingNextConnection, visibility.timingNextConnectionHelp)}</strong>
                <small id="setting-laneExits-help">{t('cfg.laneExitsHelp')}</small></label>
              <textarea id="setting-laneExits" name="laneExits" rows={3} className="settings-textarea" autoComplete="off" spellCheck={false}
                aria-invalid={Boolean(errors.laneExits)} aria-describedby={`setting-laneExits-help setting-laneExits-hint${errors.laneExits ? ' setting-error-laneExits' : ''}`}
                value={state.draft.laneExits} onChange={event => update('laneExits', event.target.value)} />
              {errors.laneExits && <p className="settings-field-error" id="setting-error-laneExits">{errors.laneExits}</p>}
              <p className="settings-group-note" id="setting-laneExits-hint">{t('cfg.laneExitsHint')}</p>
            </div>
            {numeric('laneMaxTries', t('cfg.laneMaxTries'), t('cfg.laneMaxTriesHelp'), 1, 8, visibility.timingNextConnection, visibility.timingNextConnectionHelp)}
            <div className="settings-field">
              <span><strong>{t('cfg.currentExits')}</strong><small>{t(laneExitLabels.length ? 'cfg.currentExitsHelp' : 'cfg.currentExitsEmpty')}</small></span>
              {laneExitLabels.length > 0 && <ul className="settings-exit-list">
                {laneExitLabels.map((label, index) => <li key={`${label}:${index}`}><code>{label}</code></li>)}
              </ul>}
            </div>
            <div className="settings-field">
              <span><strong>{t('cfg.exitCooldown')}</strong><small>{t('cfg.exitCooldownHelp')}</small></span>
              <Button variant="outline" disabled={exitForbidden} busy={clearingExits} onClick={() => { void clearExits() }}>
                <RotateCcw aria-hidden="true" />{t('cfg.clearCooldown')}
              </Button>
            </div>
            {exitNote && <p className="settings-group-note" role="status">{exitNote}</p>}
          </SettingsGroup>
          <SettingsGroup group="appearance" title={appearance}>
            <div className="settings-field">
              <label htmlFor="setting-language"><strong>{t('atlas.tool.lang')}</strong><small id="settings-language-help">{languageHelp}</small></label>
              <Select id="setting-language" aria-describedby="settings-language-help" value={getLocale()} disabled={dirty || clearingExits}
                onChange={event => switchLocale(event.target.value)}>
                <option value="zh" lang="zh-CN">简体中文</option><option value="en" lang="en">English</option>
              </Select>
            </div>
          </SettingsGroup>
        </fieldset>
        {exitForbidden && <InlineNotice tone="warning" actions={<Button variant="ghost" onClick={onSettingsSwitchLogin}>{t('atlas.switchLogin')}</Button>}>
          {t('cfg.exitCooldown')} · {t('atlas.permission')}
        </InlineNotice>}
        <p className="settings-disclosure">{t('cfg.footnote')} {visibility.externalFileNote}</p>
        <footer className="settings-footer" aria-label={saveLabel}>
          {forbidden && <InlineNotice tone="warning" className="settings-lock" actions={
            <Button variant="ghost" onClick={onSettingsSwitchLogin}>{t('atlas.switchLogin')}</Button>
          }><strong>{t('atlas.permission')}</strong>{dirty && <p>{t('cfg.unsaved')}</p>}</InlineNotice>}
          {error && <p role="alert" className="settings-save-error" title={error}><CircleAlert aria-hidden="true" />{error}</p>}
          <div className="settings-footer-bar">
            <span role="status" data-tone={statusTone}><span className="settings-status-dot" aria-hidden="true" />{formStatus}</span>
            <div className="settings-actions">
              <Button variant="outline" disabled={!dirty || saving} onClick={() => {
                setState(previous => ({ ...previous, draft: settingsDraft(previous.saved) }))
                setErrors({}); setError(''); setMessage('')
              }}><RotateCcw aria-hidden="true" />{t('cfg.discard')}</Button>
              <Button type="submit" busy={saving} aria-disabled={!dirty || locked || clearingExits}
                aria-label={error ? `${t('action.retry')} · ${saveLabel}` : saveLabel}>
                <Save aria-hidden="true" />{saveLabel}
              </Button>
            </div>
          </div>
        </footer>
      </form>
    </div>
  </div>
}
