import { useEffect, useRef, useState } from 'react'
import { providers } from 'ofm-provider-list'
import { Activity, ArrowRight, ArrowUpRight, Check, ChevronRight, CircleCheck, Copy, Handshake, Network, Pause, RefreshCw, Terminal, Zap } from 'lucide-react'
import { Button, InlineNotice, PageHeader, PageState } from './ui'
import { t, numLocale } from '../i18n.mjs'
import type { Host, Stats, Summary } from '../types'

const number = (value: number) => new Intl.NumberFormat(numLocale()).format(value)
const compact = (value: number) => new Intl.NumberFormat(numLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(value)

function lastWeek(stats: Stats) {
  const today = new Date()
  const totals = new Map(stats.days.map(row => [row.day, row.total]))
  const dates = new Intl.DateTimeFormat(numLocale(), { month: 'numeric', day: 'numeric' })
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today)
    date.setDate(date.getDate() - 6 + index)
    const id = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(value => String(value).padStart(2, '0')).join('-')
    return { id, label: dates.format(date), value: totals.get(id) ?? 0, observed: totals.has(id) }
  })
}

function UsageFigure({ stats, host }: { stats: Stats; host: Host }) {
  const days = lastWeek(stats)
  const total = days.reduce((sum, day) => sum + day.value, 0)
  const peak = Math.max(1, ...days.map(day => day.value))
  const magnitude = 10 ** Math.floor(Math.log10(peak / 3))
  const step = Math.max(1, Math.ceil(peak / (3 * magnitude)) * magnitude)
  const hasRecords = days.some(day => day.observed)
  const axis = [step * 3, step * 2, step, 0]
  const axisLabel = (tick: number) => numLocale() === 'zh-CN' && axis[0] >= 10000
    ? tick === 0 ? '0' : `${(tick / 10000).toFixed(1)}万`
    : compact(tick)

  return <>
    <header className="ov-chart-header">
      <div><h2 id="ov-usage-heading">{t('ov.chartTitle')}</h2><p>{t('ov.chartSub')}</p></div>
      <span className="ov-range">{days[0].label} – {days.at(-1)?.label}</span>
    </header>
    {hasRecords ? <div className="ov-chart-total" title={number(total)}><strong>{compact(total)}</strong><span>Token</span></div>
      : <div className="ov-chart-empty">
        <Activity aria-hidden="true" /><div><h3>{t('ov.chartEmpty')}</h3><p>{t('ov.chartEmptyHint')}</p>
          <Button variant="ghost" size="sm" onClick={() => host.navigate('connection')}>{t('ov.viewConfig')}<ArrowRight aria-hidden="true" /></Button>
        </div>
      </div>}
    <div className="ov-chart" data-empty={!hasRecords || undefined} role="img" aria-label={hasRecords ? t.format('ov.chartAria', {
      days: days.map(day => t.format('ov.dayTitle', { day: day.id, tokens: number(day.value) })).join('；'),
    }) : t('ov.chartEmpty')}>
      {hasRecords && <div className="ov-chart-ticks" aria-hidden="true">{axis.map(tick => <span key={tick}>{axisLabel(tick)}</span>)}</div>}
      <div className="ov-chart-plot" aria-hidden="true">
        {hasRecords && <div className="ov-grid-lines">{axis.map(tick => <i key={tick} />)}</div>}
        {days.map((day, index) => <div className="ov-chart-col" key={day.id} data-today={index === days.length - 1 || undefined}
          title={hasRecords ? t.format('ov.dayTitle', { day: day.id, tokens: number(day.value) }) : undefined}>
          {hasRecords && <div className="ov-chart-bar" data-zero={day.value === 0 || undefined} style={{ height: (day.value / axis[0]) * 100 + '%' }} />}
          <span>{day.label}</span>
        </div>)}
      </div>
    </div>
    <footer className="ov-panel-footer"><span>{t('ov.chartFoot')}</span><Button variant="ghost" size="sm" onClick={() => host.navigate('usage')}>{t('ov.viewAllUsage')}<ArrowRight aria-hidden="true" /></Button></footer>
  </>
}

export function Overview({ summary, stats, statsPermission, paused, host, onRetryUsage, onSwitchLogin, onRefresh }: {
  summary: Summary; stats?: Stats; statsPermission: boolean; paused: boolean; host: Host; onRetryUsage(trigger: HTMLButtonElement): void; onSwitchLogin(): void; onRefresh(): Promise<unknown>
}) {
  const [refreshing, setRefreshing] = useState(false)
  const [copied, setCopied] = useState(false)
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current) }, [])

  const routable = summary.catalog.filter(model => model.routable).length
  const failures = stats ? [...stats.samples].reverse().filter(row => row.ok === false).slice(0, 4) : []
  const unavailable = { value: '—', detail: t('atlas.statsUnavailableValue') }
  const metrics: { name: string; value: string; fullValue?: string; detail: string }[] = [
    { name: t('ov.metricModels'), value: number(routable), detail: t('ov.metricModelsDetail') },
    { name: t('ov.metricTurns'), ...(stats
      ? { value: number(stats.turns), detail: t.format('ov.metricRequests', { n: number(stats.requests) }) } : unavailable) },
    { name: t('ov.metricTokens'), ...(stats
      ? { value: compact(stats.grand.input + stats.grand.output), fullValue: number(stats.grand.input + stats.grand.output),
        detail: t.format('ov.metricTokensDetail', { input: compact(stats.grand.input), output: compact(stats.grand.output) }) } : unavailable) },
    { name: t('ov.metricRecovered'), ...(stats
      ? { value: number(stats.recoveredTurns), detail: t.format('ov.metricRecoveredDetail', { n: number(stats.failedTurns) }) } : unavailable) },
  ]
  const sources = [
    { name: t('ov.sourceAnonymous'), sub: t('ov.sourceAnonymousSub'), icon: Zap, count: summary.catalog.filter(row => row.channel === 'anonymous' || row.channel === 'kilo').length, page: 'models' as const },
    { name: t('ov.sourceChannels'), sub: t.format('ov.sourceChannelsSub', { n: providers.length }), icon: Network, count: summary.catalog.filter(row => !['anonymous', 'kilo', 'eac'].includes(row.channel)).length, page: 'channels' as const },
    { name: t('ov.sourceEac'), sub: summary.eacAuth?.local ? t('ov.sourceEacSaved') : t('ov.sourceEacEmpty'), icon: Handshake, count: summary.catalog.filter(row => row.channel === 'eac').length, page: 'eac' as const },
  ]
  const endpoint = summary.baseUrl + '/v1'
  const copyEndpoint = () => {
    void host.copy(endpoint).then(() => {
      setCopied(true)
      if (copyTimer.current) clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => setCopied(false), 2000)
    }).catch(host.error)
  }

  return <div className="dashboard" data-testid="overview-ready">
    <PageHeader title={t('ov.heading')} description={t('ov.sub')} display actions={
      <Button variant="secondary" busy={refreshing} onClick={() => {
        setRefreshing(true); void onRefresh().finally(() => setRefreshing(false))
      }}><RefreshCw aria-hidden="true" />{t('ov.update')}</Button>
    } />
    {paused && <InlineNotice tone="warning" className="ov-pause-notice"
      actions={<Button variant="ghost" size="sm" onClick={() => host.navigate('settings')}>{t('ov.openSettings')}<ArrowRight aria-hidden="true" /></Button>}>
      <strong>{t('ov.servicePaused')}</strong><p>{t('ov.pausedDetail')}</p>
    </InlineNotice>}

    <dl className="dashboard-metrics" aria-label={t('ov.metricsLabel')}>{metrics.map(metric => <div className="ov-metric" key={metric.name}>
      <dt>{metric.name}</dt><dd className="ov-metric-value" title={metric.fullValue}>{metric.value}</dd><dd className="ov-metric-detail">{metric.detail}</dd>
    </div>)}</dl>

    <div className="dashboard-main-grid">
      <section className="ov-chart-panel" aria-labelledby={stats ? 'ov-usage-heading' : undefined}>
        {stats ? <UsageFigure stats={stats} host={host} /> : <PageState heading="h2" kind={statsPermission ? 'permission' : 'error'}
          context={t('ov.chartTitle')} title={t(statsPermission ? 'atlas.statsPermission' : 'atlas.statsFailed')}
          detail={t(statsPermission ? 'atlas.statsPermissionDetail' : 'atlas.statsDetail')}
          actions={<><Button variant="secondary" onClick={event => onRetryUsage(event.currentTarget)}>{t('action.retry')}</Button>
            {statsPermission && <Button variant="ghost" onClick={onSwitchLogin}>{t('atlas.switchLogin')}</Button>}</>} />}
      </section>

      <aside className="ov-quick" aria-labelledby="ov-api-heading">
        <header className="ov-section-heading"><Terminal aria-hidden="true" /><div><h2 id="ov-api-heading">{t('nav.connection')}</h2><p>{t('ov.quickSub')}</p></div></header>
        <div className="ov-endpoint-group">
          <p>{t('atlas.endpointLabel')}</p>
          <div className="ov-endpoint"><code>{endpoint}</code>
            <Button variant="ghost" size="icon" aria-label={t('ov.copyApiTitle')} onClick={copyEndpoint} title={t('ov.copyApiTitle')}
              className={copied ? 'ov-copied' : undefined}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</Button>
          </div>
        </div>
        <ul className="ov-connect-facts"><li>{t('ov.stepSession')}</li><li>{t('ov.stepAuth')}</li><li>{t('ov.stepBind')}</li></ul>
        <footer className="ov-api-footer"><Button variant="ghost" size="sm" onClick={() => host.navigate('connection')}>{t('ov.viewConfig')}<ArrowUpRight aria-hidden="true" /></Button></footer>
      </aside>
    </div>

    <div className="dashboard-bottom-grid">
      <section className="ov-panel" aria-labelledby="ov-sources-heading">
        <header className="ov-section-heading"><div><h2 id="ov-sources-heading">{t('ov.sourcesTitle')}</h2><p>{t('ov.sourcesSub')}</p></div></header>
        <ul className="ov-source-list">{sources.map(source => <li key={source.name}><button type="button" className="ov-source-row" onClick={() => host.navigate(source.page)}>
          <source.icon aria-hidden="true" /><span><strong>{source.name}</strong><small>{source.sub}</small></span>
          <small className="ov-source-count">{t.format('ov.sourceModels', { n: number(source.count) })}</small><ChevronRight aria-hidden="true" />
        </button></li>)}</ul>
      </section>

      <section className="ov-panel" aria-labelledby="ov-health-heading">
        <header className="ov-section-heading"><div><h2 id="ov-health-heading">{t('ov.checkTitle')}</h2><p>{t('ov.checkSub')}</p></div></header>
        <div className="ov-health">
          <div className="runtime-check"><Activity aria-hidden="true" /><span>{t('ov.checkModule')}</span><strong>{summary.channels.state === 'ready' ? t('ov.moduleReady') : summary.channels.state === 'failed' ? t('ov.moduleFailed') : t('ov.moduleInit')}</strong></div>
          <div className="runtime-check"><RefreshCw aria-hidden="true" /><span>{t('ov.checkRefresh')}</span><strong>{summary.automaticRefresh ? t.format('ov.refreshEvery', { n: summary.settings.probeIntervalMinutes }) : t('ov.refreshPaused')}</strong></div>
          {failures.length ? <ul className="ov-failure-list">{failures.map((row, index) =>
            <li key={row.at + '-' + index} className="ov-failure-row"><strong>{row.model ?? t('ov.failureUnknownModel')}</strong>
              <small>{t.format('ov.failureAt', { time: row.at ? new Date(row.at).toLocaleTimeString(numLocale()) : t('ov.timeUnknown') })}</small></li>)}</ul>
            : stats ? <p className="runtime-check">{stats.samples.length ? <CircleCheck aria-hidden="true" /> : <Pause aria-hidden="true" />}
              <span>{t(stats.samples.length ? 'ov.failureEmpty' : 'ov.samplesEmpty')}</span></p> : null}
        </div>
        <footer className="ov-panel-footer"><span title={summary.dataDir}>{t('ov.dataFoot')}</span><Button variant="ghost" size="sm" onClick={() => host.navigate('settings')}>{t('ov.openSettings')}<ArrowRight aria-hidden="true" /></Button></footer>
      </section>
    </div>
  </div>
}
