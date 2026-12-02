import { useState } from 'react'
import { providers } from 'ofm-provider-list'
import { Activity, ArrowRight, ArrowUpRight, ChartNoAxesCombined, Check, ChevronRight, CircleCheck, Copy, Handshake, Network, Pause, RefreshCw, Terminal, WifiOff, Zap } from 'lucide-react'
import { Button, InlineNotice, PageHeader, PageState } from './ui'
import type { ServiceState } from './shell'
import { t, numLocale } from '../i18n.mjs'
import type { Host, Stats, Summary } from '../types'
import { MotionValue } from './motion'

const number = (value: number) => new Intl.NumberFormat(numLocale()).format(value)
const timeFormat = () => new Intl.DateTimeFormat(numLocale(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

function lastWeek(stats?: Stats) {
  const today = new Date()
  const totals = new Map(stats?.days.map(row => [row.day, row.total]))
  const dates = new Intl.DateTimeFormat(numLocale(), { month: 'numeric', day: 'numeric' })
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today)
    date.setDate(date.getDate() - 6 + index)
    const id = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(value => String(value).padStart(2, '0')).join('-')
    return { id, label: dates.format(date), value: totals.get(id) ?? 0, observed: totals.has(id) }
  })
}

function ReadTime({ value }: { value?: number }) {
  if (!value || !Number.isFinite(value)) return <>{t('ov.timeUnknown')}</>
  return <time dateTime={new Date(value).toISOString()}>{timeFormat().format(value)}</time>
}

type UsageProps = {
  stats?: Stats
  statsPermission: boolean
  checkingUsage: boolean
  cachedUsageNotice?: string
  host: Host
  onRetryUsage(trigger: HTMLButtonElement): void
  onSwitchLogin(): void
}

function UsageFigure({ days, stats, statsPermission, checkingUsage, cachedUsageNotice, host, onRetryUsage, onSwitchLogin }: UsageProps & { days: ReturnType<typeof lastWeek> }) {
  const [picked, setPicked] = useState<string>()
  const selected = days.findIndex(day => day.id === picked)
  const index = selected < 0 ? days.length - 1 : selected
  const day = days[index]
  const hasRecords = days.some(item => item.observed)
  const total = days.reduce((sum, item) => sum + item.value, 0)
  const peak = Math.max(1, ...days.map(item => item.value))
  const magnitude = 10 ** Math.floor(Math.log10(peak / 3))
  const step = Math.max(1, Math.ceil(peak / (3 * magnitude)) * magnitude)
  const axis = [step * 3, step * 2, step, 0]
  const y = (value: number) => 100 * (1 - value / axis[0])
  const path = days.flatMap((item, position) => item.observed ? [
    `${days[position - 1]?.observed ? 'L' : 'M'}${position * 100 + 50},${y(item.value)}`,
  ] : []).join(' ')
  const compact = new Intl.NumberFormat(numLocale(), { notation: 'compact', maximumFractionDigits: 1 })
  const empty = stats && !hasRecords
  const title = t.locale === 'zh' ? '七日用量' : 'Seven-day usage'
  const readDay = (item: typeof day) => item.observed
    ? t.format('ov.dayTitle', { day: item.id, tokens: number(item.value) })
    : `${item.id} · ${t('ov.chartEmpty')}`

  return <section className="ov-chart-panel" aria-labelledby="ov-usage-heading" data-empty={empty || undefined} aria-busy={checkingUsage || undefined}>
    <header className="ov-chart-header">
      <div className="ov-chart-lead"><ChartNoAxesCombined aria-hidden="true" /><div>
        <h2 id="ov-usage-heading">{title}</h2>
        <p className="ov-range">{days[0].label} – {days.at(-1)?.label}</p>
      </div></div>
      {hasRecords && <p className="ov-chart-total"><strong>{number(total)}</strong><span>Token</span></p>}
    </header>
    {cachedUsageNotice && <InlineNotice tone="warning" className="atlas-partial-notice"
      actions={<Button variant="ghost" busy={checkingUsage} onClick={event => onRetryUsage(event.currentTarget)}>{t('action.retry')}</Button>}>
      {cachedUsageNotice}
    </InlineNotice>}
    {!stats ? <PageState heading="h2" layout="inset" announce={!checkingUsage} kind={checkingUsage ? 'loading' : statsPermission ? 'permission' : 'error'}
      title={t(checkingUsage ? 'atlas.statsRetrying' : statsPermission ? 'atlas.statsPermission' : 'atlas.statsFailed')}
      detail={checkingUsage ? undefined : t(statsPermission ? 'atlas.statsPermissionDetail' : 'atlas.statsDetail')}
      actions={<><Button variant="secondary" busy={checkingUsage} onClick={event => onRetryUsage(event.currentTarget)}>{t('action.retry')}</Button>
        {statsPermission && <Button variant="ghost" onClick={onSwitchLogin}>{t('atlas.switchLogin')}</Button>}</>} />
      : empty ? <div className="ov-chart ov-chart-empty" role="img" aria-label={t('ov.chartEmpty')} />
      : <div className="ov-chart-area">
        <div className="ov-chart-ticks" aria-hidden="true">{axis.map(tick => <span key={tick}>{compact.format(tick)}</span>)}</div>
        <div className="ov-chart" role="img" aria-label={t.format('ov.chartAria', { days: days.map(readDay).join('；') })}>
          <div className="ov-grid-lines" aria-hidden="true">{axis.map(tick => <i key={tick} />)}</div>
          <svg viewBox="0 0 700 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={path} vectorEffect="non-scaling-stroke" />
          </svg>
          {days.map((item, position) => <span key={item.id} className={index === position ? 'ov-chart-point' : 'ov-chart-knot'}
            aria-hidden="true" data-observed={item.observed}
            style={{ left: (position + .5) * 100 / days.length + '%', top: y(item.value) + '%' }} />)}
        </div>
        <div className="ov-chart-days" role="radiogroup" aria-labelledby="ov-usage-heading">
          {days.map((item, position) => <button type="button" key={item.id} role="radio" tabIndex={index === position ? 0 : -1}
            aria-checked={index === position} aria-label={readDay(item)} title={readDay(item)} onClick={() => setPicked(item.id)}
            onKeyDown={event => {
              const movement = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
              const next = event.key === 'Home' ? 0 : event.key === 'End' ? days.length - 1
                : movement ? (position + movement + days.length) % days.length : undefined
              if (next === undefined) return
              event.preventDefault()
              setPicked(days[next].id)
              event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus()
            }}><span>{item.label}</span></button>)}
        </div>
      </div>}
    {empty ? <div className="ov-empty-copy"><h3>{t('ov.chartEmpty')}</h3><p>{t('ov.chartEmptyHint')}</p>
      <Button variant="outline" onClick={() => host.navigate('connection')}>{t('ov.viewConfig')}<ArrowUpRight aria-hidden="true" /></Button>
    </div> : hasRecords && <footer className="ov-panel-footer ov-chart-readout">
      <p><time dateTime={day.id}>{day.label}</time><strong>{day.observed ? `${number(day.value)} Token` : t('ov.chartEmpty')}</strong></p>
      <Button variant="ghost" size="sm" onClick={() => host.navigate('usage')}>{t('ov.viewAllUsage')}<ArrowRight aria-hidden="true" /></Button>
    </footer>}
  </section>
}

export function Overview({ summary, summaryReadAt, usageReadAt, service, onRefresh, ...usage }: UsageProps & {
  summary: Summary; summaryReadAt?: number; usageReadAt?: number; service: ServiceState; onRefresh(): Promise<unknown>
}) {
  const { stats, host } = usage
  const days = lastWeek(stats)
  const [refreshing, setRefreshing] = useState(false)
  const routable = summary.catalog.filter(model => model.routable).length
  const failures = stats ? [...stats.samples].reverse().filter(row => row.ok === false).slice(0, 4) : []
  const chinese = t.locale === 'zh'
  const online = service === 'online'
  const paused = service === 'paused'
  const eacConnected = summary.eacAuth?.authorized ?? summary.eacAuth?.local
  const sources = [
    { name: t('ov.sourceAnonymous'), icon: Zap, count: summary.catalog.filter(row => ['anonymous', 'kilo'].includes(row.channel)).length, page: 'models' as const },
    { name: t('ov.sourceChannels'), detail: t.format('ov.sourceChannelsSub', { n: providers.length }), icon: Network, count: summary.catalog.filter(row => !['anonymous', 'kilo', 'eac'].includes(row.channel)).length, page: 'channels' as const },
    { name: t('ov.sourceEac'), detail: eacConnected ? t('ov.sourceEacSaved') : t('ov.sourceEacEmpty'), icon: Handshake, count: summary.catalog.filter(row => row.channel === 'eac').length, page: 'eac' as const },
  ]
  const endpoint = summary.baseUrl + '/v1'

  return <div className="dashboard" data-testid="overview-ready">
    <PageHeader title={t('ov.heading')} display />
    <section className="ov-service-group" aria-labelledby="ov-service-heading" data-service={service}>
      <div className="ov-service-row">
        <h2 id="ov-service-heading"><span className="ov-service-icon" aria-hidden="true">
          {online ? <Check /> : paused ? <Pause /> : <WifiOff />}
        </span>
          {online ? t('nav.serviceOnline') : paused ? t('ov.servicePaused') : t('atlas.state.' + service)}
        </h2>
        <Button className="ov-refresh" variant="secondary" disabled={service === 'offline'} busy={refreshing} onClick={() => {
          setRefreshing(true)
          void onRefresh().finally(() => setRefreshing(false))
        }}><RefreshCw aria-hidden="true" />{t('ov.update')}</Button>
      </div>
      <dl className="dashboard-metrics" aria-label={t('ov.metricsLabel')}>
        <div><dt>{chinese ? '目录同步' : 'Catalog sync'}</dt><dd><ReadTime value={summary.catalogSyncedAt} /></dd></div>
        <div><dt>{t('ov.metricModels')}</dt><dd><MotionValue value={routable} label={number(routable)} /></dd></div>
        <div><dt>{chinese ? '摘要读取' : 'Summary read'}</dt><dd><ReadTime value={summaryReadAt} /></dd></div>
        <div><dt>{chinese ? '用量读取' : 'Usage read'}</dt><dd><ReadTime value={usageReadAt} /></dd></div>
      </dl>
      {paused && <InlineNotice tone="warning" className="ov-pause-notice"
        actions={<Button variant="ghost" size="sm" onClick={() => host.navigate('settings')}>{t('ov.openSettings')}<ArrowRight aria-hidden="true" /></Button>}>
        {t('ov.pausedDetail')}
      </InlineNotice>}
    </section>

    <UsageFigure days={days} {...usage} />

    <div className="dashboard-bottom-grid">
      <section className="ov-panel" aria-labelledby="ov-sources-heading">
        <h2 id="ov-sources-heading">{t('ov.sourcesTitle')}</h2>
        <ul className="ov-source-list">{sources.map(source => <li key={source.page}><button type="button" className="ov-source-row" onClick={() => host.navigate(source.page)}>
          <source.icon aria-hidden="true" /><span><strong>{source.name}</strong>{source.detail && <small>{source.detail}</small>}</span>
          <small className="ov-source-count">{t.format('ov.sourceModels', { n: number(source.count) })}</small><ChevronRight aria-hidden="true" />
        </button></li>)}</ul>
      </section>

      <section className="ov-panel" aria-labelledby="ov-health-heading">
        <h2 id="ov-health-heading">{t('ov.checkTitle')}</h2>
        <div className="ov-health">
          <div className="runtime-check"><Activity aria-hidden="true" /><span>{t('ov.checkModule')}</span><strong>{summary.channels.state === 'ready' ? t('ov.moduleReady') : summary.channels.state === 'failed' ? t('ov.moduleFailed') : t('ov.moduleInit')}</strong></div>
          <div className="runtime-check"><RefreshCw aria-hidden="true" /><span>{t('ov.checkRefresh')}</span><strong>{summary.automaticRefresh ? t.format('ov.refreshEvery', { n: summary.settings.probeIntervalMinutes }) : t('ov.refreshPaused')}</strong></div>
          {failures.length ? <ul className="ov-failure-list">{failures.map((row, position) =>
            <li key={row.at + '-' + position} className="ov-failure-row"><strong>{row.model ?? t('ov.failureUnknownModel')}</strong>
              <small>{t.format('ov.failureAt', { time: row.at ? new Date(row.at).toLocaleTimeString(numLocale()) : t('ov.timeUnknown') })}</small></li>)}</ul>
            : stats ? <p className="runtime-check">{stats.samples.length ? <CircleCheck aria-hidden="true" /> : <Pause aria-hidden="true" />}
              <span>{t(stats.samples.length ? 'ov.failureEmpty' : 'ov.samplesEmpty')}</span></p> : null}
        </div>
        <footer className="ov-panel-footer"><span title={summary.dataDir}>{t('ov.dataFoot')}</span><Button variant="ghost" size="sm" onClick={() => host.navigate('settings')}>{t('ov.openSettings')}<ArrowRight aria-hidden="true" /></Button></footer>
      </section>
    </div>

    <aside className="ov-api-access" aria-labelledby="ov-api-heading">
      <Terminal aria-hidden="true" /><h2 id="ov-api-heading">{t('nav.connection')}</h2><code>{endpoint}</code>
      <Button variant="ghost" size="icon" aria-label={t('ov.copyApiTitle')} onClick={() => void host.copy(endpoint).catch(host.error)} title={t('ov.copyApiTitle')}><Copy aria-hidden="true" /></Button>
      {(!stats || days.some(item => item.observed))
        ? <Button variant="ghost" size="sm" onClick={() => host.navigate('connection')}>{t('ov.viewConfig')}<ArrowUpRight aria-hidden="true" /></Button>
        : null}
    </aside>
  </div>
}
