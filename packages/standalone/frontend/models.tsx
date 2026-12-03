import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { defaultRangeExtractor, elementScroll, observeElementRect, useVirtualizer, type Range, type Virtualizer } from '@tanstack/react-virtual'
import { ArrowLeft, Check, ChevronRight, CircleCheck, Copy, Eye, EyeOff, LoaderCircle, Play, RefreshCw, Search, SlidersHorizontal, Square, X } from 'lucide-react'
import { providers } from 'ofm-provider-list'
import { Badge, Button, InlineNotice, Input, PageHeader, PageState, Select } from './components/ui'
import { Dialog } from './components/dialog'
import { getLocale, t, numLocale, providerText } from './i18n.mjs'
import { filterModels } from './models-data.mjs'
import { afterMotion, motionEnabled, useDetailIdentityMotion } from './motion/hooks'
import { visibilityCopy } from './visibility-data.mjs'
import type { Host, Model, ModelTestResult, ServiceSettings, Summary, VisibilityLane, VisibilityPolicy } from './types'
import './models.css'

const availabilityStates = ['available', 'listed', 'unknown', 'unavailable', 'throttled', 'region-blocked']
const sourceLabels: Record<string, string> = { anonymous: 'mdl.channel.anonymous', kilo: 'mdl.channel.kilo', eac: 'mdl.channel.eac' }
const channelName = (id: string) => {
  if (Object.hasOwn(sourceLabels, id)) return t(sourceLabels[id])
  const provider = providers.find(row => row.id === id)
  return provider ? providerText(provider, 'name') : id
}
const number = (value: number) => new Intl.NumberFormat(numLocale()).format(value)
const capacity = (value?: number) => value && Number.isFinite(value) && value > 0
  ? value >= 1000 ? `${Number((value / 1000).toFixed(1))}K` : number(value) : t('mdl.unknown')
const VISIBILITY_LANES: VisibilityLane[] = ['free', 'kilo', 'eac', 'aggregate', 'subscription', 'combo', 'account', 'extension']
const emptyPolicy: VisibilityPolicy = { mode: 'blocklist', hiddenLanes: [], visibleIds: [] }
const initialFilters = { search: '', channel: 'all', capability: 'all', availability: 'all', access: 'all' }
type ModelLayout = 'desktop' | 'tablet' | 'compact'
const modelLayout = (): ModelLayout => window.innerWidth >= 1200 ? 'desktop' : window.innerWidth >= 720 ? 'tablet' : 'compact'
const MODEL_ROW_HEIGHT = 68
const MODEL_CARD_HEIGHT = 92

function modelStatus(model: Model) {
  const state = model.availabilitySource === 'listing' ? 'listed' : model.availability ?? 'unknown'
  const manual = model.availabilitySource === 'manual'
  const failed = manual && state === 'unknown'
  const label = failed ? t('mdl.status.manualFailed') : manual && state === 'available'
    ? t('mdl.status.manualOk') : availabilityStates.includes(state) ? t('mdl.status.' + state) : t('mdl.status.unknownState')
  const tone = state === 'available' ? 'success' : failed || ['unavailable', 'throttled', 'region-blocked'].includes(state) ? 'warning' : 'neutral'
  return { label, tone, detail: manual && state !== 'available' ? model.detail : undefined } as const
}

const observeModelViewport: typeof observeElementRect<HTMLDivElement> = (instance, update) => {
  const element = instance.scrollElement
  if (!element) return
  if (typeof ResizeObserver !== 'function') return observeElementRect(instance, update)
  const observer = new ResizeObserver(([entry]) => {
    const box = entry?.borderBoxSize[0]
    if (box?.inlineSize && box.blockSize) update({ width: Math.round(box.inlineSize), height: Math.round(box.blockSize) })
  })
  observer.observe(element, { box: 'border-box' })
  return () => observer.disconnect()
}
type Operation = 'refresh' | 'probe' | 'test'
type TestState = { model: Model; state: 'pending' | 'success' | 'error' | 'cancelled'; result?: ModelTestResult; error?: string }

export function Models({ summary, host, active, preparing }: { summary: Summary; host: Host; active: boolean; preparing?: boolean }) {
  const visibility = visibilityCopy(document.documentElement.lang)
  const [filters, setFilters] = useState(initialFilters)
  const [operation, setOperation] = useState<Operation>()
  const [test, setTest] = useState<TestState>()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [failureStatus, setFailureStatus] = useState<number>()
  const [layout, setLayout] = useState(modelLayout)
  const [selection, setSelection] = useState<string | null>()
  const [closingModel, setClosingModel] = useState<Model>()
  const detailHeading = useRef<HTMLHeadingElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const detailTestButton = useRef<HTMLButtonElement>(null)
  const origin = useRef<{ id: string; layout: ModelLayout; listTop: number; pageTop: number; title?: DOMRect } | null>(null)
  const moveTitle = useDetailIdentityMotion()
  const returning = useRef(false)
  const previousDetail = useRef<{ id?: string; layout: ModelLayout } | null>(null)
  const lastCatalogOperation = useRef<'refresh' | 'probe' | undefined>(undefined)
  const [copied, setCopied] = useState<string>()
  const [focusedId, setFocusedId] = useState<string>()
  const [visibilitySaving, setVisibilitySaving] = useState(false)
  const visibilityPending = useRef(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const initializedScroller = useRef<HTMLDivElement | null>(null)
  const pending = useRef<AbortController | undefined>(undefined)
  const activeRef = useRef(active)
  activeRef.current = active
  const models = useMemo<Model[]>(() => filterModels(summary.catalog, filters), [summary.catalog, filters])
  const policy = summary.settings.visibilityPolicy ?? emptyPolicy
  const laneRows = useMemo(() => Object.fromEntries(VISIBILITY_LANES.map(lane => [
    lane, summary.catalog.filter(model => model.visibilityLane === lane),
  ])) as Record<VisibilityLane, Model[]>, [summary.catalog])
  const knownPolicy = useMemo<VisibilityPolicy>(() => ({
    mode: policy.mode === 'allowlist' ? 'allowlist' : 'blocklist',
    hiddenLanes: VISIBILITY_LANES.filter(lane => (policy.hiddenLanes ?? []).includes(lane)),
    visibleIds: [...new Set((policy.visibleIds ?? []).filter(id => typeof id === 'string' && id !== ''))],
  }), [policy])
  const visibleCount = summary.catalog.filter(model => model.routable).length
  const channels = useMemo(() => [...new Set(['anonymous', 'kilo', 'eac', ...summary.catalog.map(model => model.channel), filters.channel])]
    .filter(id => id !== 'all'), [summary.catalog, filters.channel])
  const selected = typeof selection === 'string' ? models.find(model => model.id === selection)
    : selection === undefined && layout === 'desktop' ? models[0] : undefined
  const compactDetail = layout === 'compact' && !!selected
  const rowHeight = layout === 'compact' ? MODEL_CARD_HEIGHT : MODEL_ROW_HEIGHT
  const focusedModel = origin.current?.id ?? focusedId
  const focusedIndex = focusedModel ? models.findIndex(model => model.id === focusedModel) : -1
  const rangeExtractor = useCallback((range: Range) => {
    const visible = defaultRangeExtractor(range)
    return focusedIndex >= 0 ? [...new Set([...visible, focusedIndex])].sort((a, b) => a - b) : visible
  }, [focusedIndex])
  const scrollToOffset = useCallback((offset: number, options: { adjustments?: number; behavior?: ScrollBehavior },
    instance: Virtualizer<HTMLDivElement, Element>) => {
    if (initializedScroller.current !== instance.scrollElement) {
      initializedScroller.current = instance.scrollElement
      // 新节点天然位于顶部；此时调用 scrollTo 会强制计算整个新页面的布局。
      if (offset === 0 && !options.adjustments) return
    }
    elementScroll(offset, options, instance)
  }, [])
  const virtual = useVirtualizer({
    count: models.length, getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight, overscan: 2, enabled: active,
    initialRect: { width: 0, height: Math.min(models.length * rowHeight, 560, window.innerHeight * .66) },
    observeElementRect: observeModelViewport, scrollToFn: scrollToOffset,
    getItemKey: index => models[index].id, rangeExtractor,
  })
  const changeFilters = (patch: Partial<typeof initialFilters>) => {
    // 使用原生滚动归零，避免动态测量时平滑滚动的目标高度变化。
    if (scrollRef.current) scrollRef.current.scrollTop = 0
    setFilters(previous => ({ ...previous, ...patch }))
    setFocusedId(undefined)
    setSelection(undefined)
    origin.current = null
  }

  useLayoutEffect(() => {
    const sync = () => setLayout(modelLayout())
    window.addEventListener('resize', sync)
    return () => window.removeEventListener('resize', sync)
  }, [])

  useLayoutEffect(() => { if (active) virtual.measure() }, [active, rowHeight, virtual])

  const sourceButton = () => {
    const id = origin.current?.id
    return (id ? scrollRef.current?.querySelector<HTMLButtonElement>(`[data-model-id="${CSS.escape(id)}"] .model-entry`) : null) ?? searchRef.current
  }
  const openModel = (model: Model) => {
    const title = scrollRef.current?.querySelector(`[data-model-id="${CSS.escape(model.id)}"] .model-identity > strong`)
    origin.current = { id: model.id, layout, listTop: scrollRef.current?.scrollTop ?? 0, pageTop: window.scrollY,
      title: title?.getBoundingClientRect() }
    setSelection(model.id)
    if (selected?.id === model.id && layout === 'desktop') detailHeading.current?.focus()
  }
  const closeDetail = () => {
    if (selected && layout === 'tablet' && motionEnabled()) setClosingModel(selected)
    returning.current = true
    setSelection(null)
  }
  useEffect(() => {
    if (!closingModel) return
    if (!active || selected || layout !== 'tablet') { setClosingModel(undefined); return }
    return afterMotion(document.getElementById('model-detail-sheet'), () =>
      setClosingModel(current => current === closingModel ? undefined : current))
  }, [active, closingModel, layout, selected])

  useLayoutEffect(() => {
    if (!active) {
      previousDetail.current = null
      moveTitle()
      return
    }
    if (returning.current || (typeof selection === 'string' && !selected)) {
      moveTitle()
      const source = origin.current
      if (source?.layout === layout) {
        if (scrollRef.current) scrollRef.current.scrollTop = source.listTop
        window.scrollTo({ top: source.pageTop, behavior: 'instant' })
      }
      const button = sourceButton()
      button?.focus({ preventScroll: true })
      if (button) {
        const rect = button.getBoundingClientRect()
        const list = scrollRef.current?.getBoundingClientRect()
        const top = document.querySelector('.atlas-topbar')?.getBoundingClientRect().bottom ?? 0
        if (rect.top - 4 < Math.max(top, list && button !== searchRef.current ? list.top : 0)
          || rect.bottom + 4 > Math.min(window.innerHeight, list && button !== searchRef.current ? list.bottom : window.innerHeight)) {
          button.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
        }
      }
      origin.current = null
      returning.current = false
      if (selection !== null) setSelection(null)
    } else if (selected && origin.current && (previousDetail.current?.id !== selected.id || previousDetail.current.layout !== layout)) {
      if (layout !== 'tablet') detailHeading.current?.focus()
      const heading = layout === 'tablet' ? document.getElementById('model-detail-sheet') : detailHeading.current
      const source = previousDetail.current?.id === selected.id ? undefined : origin.current.title
      moveTitle(heading?.querySelector<HTMLElement>('.atlas-detail-title'), source)
    }
    previousDetail.current = { id: selected?.id, layout }
  }, [active, layout, selected?.id, selection, moveTitle])

  useEffect(() => {
    if (!active) {
      origin.current = null
      returning.current = false
      setSelection(undefined)
      pending.current?.abort()
      pending.current = undefined
      setOperation(undefined)
      setTest(previous => previous?.state === 'pending' ? { ...previous, state: 'cancelled' } : previous)
    }
    return () => { pending.current?.abort(); pending.current = undefined }
  }, [active])

  const run = async (kind: Operation, model?: Model) => {
    if (pending.current || !activeRef.current) return
    const controller = new AbortController()
    pending.current = controller
    setOperation(kind); setError(''); setMessage('')
    if (model) setTest({ model, state: 'pending' })
    const isCurrent = () => pending.current === controller && !controller.signal.aborted && activeRef.current
    try {
      if (kind === 'test' && model) {
        const result = await host.testModel(model.id, controller.signal)
        if (!isCurrent()) return
        setTest({ model, state: 'success', result })
        try {
          await host.refresh()
        } catch (reason) {
          if (!isCurrent()) return
          const detail = reason instanceof Error ? reason.name === 'TimeoutError' ? t('mdl.timeoutRetry') : reason.message : t('err.requestFailed')
          setError(t.format('mdl.testRefreshFailed', { detail }))
        }
      } else {
        const failedSources = await host.refreshModels(kind === 'probe', controller.signal)
        if (!isCurrent()) return
        if (failedSources.length > 0) {
          const labels = failedSources.map(id => channelName(id === 'free' ? 'anonymous' : id === 'sealed' ? 'eac' : id))
          setError(t.format('mdl.refreshIncomplete', { sources: new Intl.ListFormat(numLocale()).format(labels) }))
        } else setMessage(kind === 'probe' ? t('mdl.probeDone') : t('mdl.refreshDone'))
      }
    } catch (reason) {
      if (!isCurrent()) return
      const paused = reason instanceof Error && 'code' in reason && reason.code === 'INFERENCE_PAUSED'
      const detail = paused ? t('mdl.pausedDuringTest')
        : reason instanceof Error ? reason.name === 'TimeoutError' ? t('mdl.timeoutRetry') : reason.message : t('err.operationFailed')
      if (kind === 'test' && model) setTest({ model, state: 'error', error: detail })
      else {
        if (reason instanceof Error && 'status' in reason && typeof reason.status === 'number') setFailureStatus(reason.status)
        setError(detail)
      }
    } finally {
      if (isCurrent()) { pending.current = undefined; setOperation(undefined) }
    }
  }

  const runCatalog = (kind: 'refresh' | 'probe') => {
    lastCatalogOperation.current = kind
    setFailureStatus(undefined)
    void run(kind)
  }

  const cancel = () => {
    pending.current?.abort()
    pending.current = undefined
    detailTestButton.current?.focus({ preventScroll: true })
    setOperation(undefined)
    setTest(previous => previous ? { ...previous, state: 'cancelled' } : previous)
  }

  const copyModelId = (model: Model) => {
    void host.copy(model.id).then(() => {
      if (activeRef.current) {
        setCopied(model.id)
        setTimeout(() => { if (activeRef.current) setCopied(undefined) }, 1800)
      }
    }).catch(host.error)
  }

  const saveVisibility = async (patch: Partial<ServiceSettings>) => {
    if (visibilityPending.current || !activeRef.current) return
    visibilityPending.current = true
    lastCatalogOperation.current = undefined
    setVisibilitySaving(true); setFailureStatus(undefined); setError(''); setMessage('')
    try {
      await host.saveSettings(patch)
      if (activeRef.current) setMessage(visibility.saved)
      try { await host.refresh() } catch (reason) { if (activeRef.current) host.error(reason as Error) }
    } catch (reason) {
      if (activeRef.current) setError(reason instanceof Error ? reason.message : t('err.saveFailed'))
    } finally {
      visibilityPending.current = false
      setVisibilitySaving(false)
    }
  }
  const savePolicy = (next: VisibilityPolicy, extra: Partial<ServiceSettings> = {}) => {
    const visibleIds = [...new Set(next.visibleIds)]
    if (visibleIds.length > 1000) {
      setError(visibility.allowlistTooLarge)
      return Promise.resolve()
    }
    return saveVisibility({
      visibilityPolicy: {
        mode: next.mode,
        hiddenLanes: VISIBILITY_LANES.filter(lane => next.hiddenLanes.includes(lane)),
        visibleIds,
      },
      ...extra,
    })
  }
  const selectedIdsWithinLimit = (ids: string[]) => {
    if (new Set(ids).size <= 1000) return true
    setError(visibility.allowlistTooLarge)
    return false
  }
  const enterAllowlist = () => {
    if (knownPolicy.mode === 'allowlist') return
    const ids = [...new Set(summary.catalog
      .filter(model => model.routable)
      .map(model => model.id))]
    if (ids.length > 1000) {
      setError(visibility.allowlistTooLarge)
      return
    }
    const accepted = typeof window.confirm !== 'function'
      || window.confirm(visibility.allowlistConfirm.replace('{n}', number(ids.length)))
    if (accepted) void savePolicy({ ...knownPolicy, mode: 'allowlist', visibleIds: ids })
  }
  const setPolicyMode = (mode: VisibilityPolicy['mode']) => {
    if (mode === 'allowlist') enterAllowlist()
    else void savePolicy({ ...knownPolicy, mode })
  }
  const toggleLane = (lane: VisibilityLane) => {
    const hidden = knownPolicy.hiddenLanes.includes(lane)
    const legacy = lane === 'free' || lane === 'kilo'
      ? (summary.settings.hideFreeModels === true ? { hideFreeModels: false } : {})
      : lane === 'eac' ? (summary.settings.hideEacModels === true ? { hideEacModels: false } : {}) : {}
    void savePolicy({
      ...knownPolicy,
      hiddenLanes: hidden ? knownPolicy.hiddenLanes.filter(value => value !== lane) : [...knownPolicy.hiddenLanes, lane],
    }, legacy)
  }
  const onlyLane = (lane: VisibilityLane) => {
    const ids = [...new Set(laneRows[lane].map(model => model.id))]
    if (ids.length === 0) return
    if (ids.length > 1000) {
      setError(visibility.allowlistTooLarge)
      return
    }
    const accepted = typeof window.confirm !== 'function'
      || window.confirm(visibility.laneOnlyConfirm
        .replace('{lane}', visibility.lanes[lane])
        .replace('{n}', number(ids.length)))
    if (accepted) void savePolicy(
      {
        ...knownPolicy,
        mode: 'allowlist',
        hiddenLanes: knownPolicy.hiddenLanes.filter(value => value !== lane),
        visibleIds: ids,
      },
      {
        ...(lane === 'free' || lane === 'kilo' ? (summary.settings.hideFreeModels === true ? { hideFreeModels: false } : {}) : {}),
        ...(lane === 'eac' ? (summary.settings.hideEacModels === true ? { hideEacModels: false } : {}) : {}),
      },
    )
  }
  const resetBroadRules = () => {
    void savePolicy({ ...emptyPolicy, visibleIds: [] }, {
      ...(summary.settings.hideFreeModels === true ? { hideFreeModels: false } : {}),
      ...(summary.settings.hideEacModels === true ? { hideEacModels: false } : {}),
    })
  }
  const toggleModel = (model: Model) => {
    const ids = summary.settings.hiddenModelIds ?? []
    if (model.hiddenByUser) {
      const hidden = new Set(model.hiddenIds?.length ? model.hiddenIds : [model.id])
      void saveVisibility({ hiddenModelIds: ids.filter(id => !hidden.has(id)) })
      return
    }
    if (knownPolicy.mode === 'allowlist') {
      const toggleIds = model.visibleIds?.length ? model.visibleIds : [model.id]
      const selected = model.hiddenByAllowlist !== true
      const next = selected
        ? knownPolicy.visibleIds.filter(id => !toggleIds.includes(id))
        : [...knownPolicy.visibleIds, ...toggleIds]
      if (selectedIdsWithinLimit(next)) void savePolicy({ ...knownPolicy, visibleIds: [...new Set(next)] })
      return
    }
    void saveVisibility({ hiddenModelIds: ids.includes(model.id) ? ids : [...ids, model.id] })
  }

  if (!active && !preparing) return null
  const filtered = Object.entries(filters).some(([key, value]) => value !== initialFilters[key as keyof typeof initialFilters])
  const routable = summary.catalog.filter(model => model.routable).length
  const english = getLocale() === 'en'
  const catalogRecord = english ? 'Catalog record' : '目录记录'
  const backToList = english ? 'Back to models' : '返回模型清单'
  const testResult = test && <section className={`model-test-result model-test-${test.state}`} aria-label={t('mdl.testAria')} aria-live="polite">
      <div className="model-test-heading"><div><strong>
        {test.state === 'pending' ? t('mdl.testPending') : test.state === 'success' ? t('mdl.testSuccess') : test.state === 'cancelled' ? t('mdl.testCancelled') : t('mdl.testFailed')}
      </strong><span>{test.model.name}{test.result && ` · ${number(test.result.latencyMs)} ms`}</span></div>
        {test.state === 'pending' ? <Button variant="outline" onClick={cancel}><Square size={14} />{t('mdl.testCancel')}</Button>
          : <Button variant="ghost" aria-label={t('mdl.closeTest')} title={t('mdl.closeTest')} onClick={() => { setTest(undefined); (detailTestButton.current ?? searchRef.current)?.focus() }}><X size={15} /></Button>}
      </div>
      {test.state === 'success' && <><pre>{test.result?.text}</pre>{test.result?.persisted === false && <p role="status">{t('mdl.testNotPersisted')}</p>}</>}
      {test.state === 'error' && <p>{test.error}</p>}
    </section>
  const renderStatus = (model: Model) => {
    const { label, tone, detail } = modelStatus(model)
    return <span className="model-state">
      <Badge tone={tone}>{label}</Badge>
      {detail && <small className="model-row-diagnostic" title={detail}>{detail}</small>}
    </span>
  }
  const renderDetail = (model: Model) => {
    const { detail, label, tone } = modelStatus(model)
    const SectionTitle = layout === 'compact' ? 'h2' : 'h3'
    const hiddenForDisplay = model.hiddenByUser || model.hiddenByGroup || model.hiddenByLane || model.hiddenByAllowlist
    const selectedBlocked = knownPolicy.mode === 'allowlist' && model.hiddenByUser === true
      && (model.visibleIds?.some(id => knownPolicy.visibleIds.includes(id)) || knownPolicy.visibleIds.includes(model.id))
    const visibilityReason = selectedBlocked ? visibility.selectedBlocked : model.hiddenByGroup ? visibility.groupHidden
      : model.hiddenByLane ? visibility.laneHidden : model.hiddenByAllowlist ? visibility.allowlistHidden
        : model.hiddenByUser ? visibility.hidden : ''
    const disabledReason = !summary.settings.enabled ? t('mdl.pausedReason')
      : !model.routable && !hiddenForDisplay ? t('mdl.notPublicReason') : operation ? t('mdl.waitReason') : ''
    const hidden = knownPolicy.mode === 'allowlist' ? model.hiddenByAllowlist : model.hiddenByUser
    const detailCapacity = (value?: number) => value && Number.isFinite(value) && value > 0 ? `${number(value)} Token` : t('mdl.unknown')
    return <div className="model-detail-body">
      <div className="model-detail-id">
        <div><span>{t('mdl.colModel')}</span><code>{model.id}</code></div>
        <Button variant="outline" size="icon" title={t.format('mdl.copyIdTitle', { id: model.id })}
          aria-label={t.format('mdl.copyIdAria', { id: model.id })} onClick={() => copyModelId(model)}>
          {copied === model.id ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </Button>
      </div>
      <section aria-label={t('mdl.colLimits')}>
        <SectionTitle>{t('mdl.colLimits')}</SectionTitle>
        <dl><div><dt>{t('mdl.context')}</dt><dd>{detailCapacity(model.contextWindow)}</dd></div>
          <div><dt>{t('mdl.output')}</dt><dd>{detailCapacity(model.maxOutput)}</dd></div></dl>
      </section>
      <section aria-label={catalogRecord}>
        <SectionTitle>{catalogRecord}</SectionTitle>
        <dl>
          <div><dt>{t('mdl.filterChannel')}</dt><dd>{channelName(model.channel)}</dd></div>
          <div><dt>{t('mdl.colCapability')}</dt><dd>{model.vision ? t('mdl.badgeVision') : t('mdl.badgeText')}{model.reasoning && ` · ${t('mdl.badgeThinking')}`}</dd></div>
          <div><dt>{t('mdl.colState')}</dt><dd><Badge tone={tone}>{label}</Badge></dd></div>
          <div><dt>{t('mdl.filterAccess')}</dt><dd>{model.routable ? t('mdl.accessRoutable') : visibilityReason || t('mdl.accessHidden')}</dd></div>
          {model.ttftMs != null && <div><dt>TTFT</dt><dd>{number(model.ttftMs)} ms</dd></div>}
        </dl>
      </section>
      {detail && <InlineNotice tone="warning">{detail}</InlineNotice>}
      <div className="model-detail-actions">
        <Button ref={detailTestButton} variant="outline" aria-disabled={!!disabledReason} title={disabledReason || t.format('mdl.testModelTitle', { name: model.name })}
          aria-label={t.format('mdl.testModelAria', { id: model.id })}
          onClick={() => {
            lastCatalogOperation.current = undefined
            setFailureStatus(undefined)
            void run('test', model)
          }}>
          {operation === 'test' && test?.model.id === model.id ? <LoaderCircle className="spinning" aria-hidden="true" /> : <Play aria-hidden="true" />}
          {t('mdl.testButton')}
        </Button>
        {model.visibilityLane !== undefined && <Button variant="ghost"
          disabled={visibilitySaving || (knownPolicy.mode === 'blocklist' && (model.hiddenByGroup === true || model.hiddenByLane === true))}
          title={visibilityReason || (knownPolicy.mode === 'allowlist' ? visibility.allowlist : visibility.blocklist)}
          aria-label={t.format('mdl.visibilityTitle', { action: hidden ? visibility.show : visibility.hide, id: model.id })}
          onClick={() => toggleModel(model)}>
          {hidden ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}{hidden ? visibility.show : visibility.hide}
        </Button>}
      </div>
      {test?.model.id === model.id && testResult}
    </div>
  }
  return <div className="model-browser" data-testid="models-ready">
    <div className="model-list-view" hidden={compactDetail}>
      {!preparing && <PageHeader title={t('mdl.heading')}
        description={t.format('mdl.countLine', { total: number(summary.catalog.length), routable: number(routable) })}
        actions={<>
          <Button variant="outline" busy={operation === 'refresh'} disabled={!!operation && operation !== 'refresh'} onClick={() => runCatalog('refresh')}>
            <RefreshCw aria-hidden="true" />{operation === 'refresh' ? t('mdl.refreshing') : t('mdl.refresh')}
          </Button>
          <Button busy={operation === 'probe'} disabled={!!operation && operation !== 'probe' || !summary.settings.enabled}
            title={t('mdl.probeTitle')} onClick={() => runCatalog('probe')}>
            <CircleCheck aria-hidden="true" />{operation === 'probe' ? t('mdl.probing') : t('mdl.probe')}
          </Button>
        </>} />}
      <div className="model-summary">
        <span><span className={`status-dot ${summary.settings.enabled ? '' : 'paused'}`} aria-hidden="true" />{summary.settings.enabled ? t('mdl.enabled') : t('mdl.paused')}</span>
        <span>{t.format('mdl.syncedAt', { at: summary.catalogSyncedAt ? new Date(summary.catalogSyncedAt).toLocaleString(numLocale(), { hour12: false }) : t('mdl.neverSynced') })}</span>
      </div>
      <div className="model-filters">
        <div className="model-search"><Search aria-hidden="true" /><Input ref={searchRef} type="search" aria-label={t('mdl.searchLabel')} placeholder={t('mdl.searchPlaceholder')}
          value={filters.search} onChange={event => changeFilters({ search: event.target.value })} /></div>
        <Select className="model-source-filter" aria-label={t('mdl.filterChannel')} value={filters.channel} onChange={event => changeFilters({ channel: event.target.value })}>
          <option value="all"><span>{t('mdl.allChannels')}</span></option>
          {channels.map(id => <option value={id} key={id}><span>{channelName(id)}</span></option>)}
        </Select>
        <Select aria-label={t('mdl.filterCapability')} value={filters.capability} onChange={event => changeFilters({ capability: event.target.value })}>
          <option value="all">{t('mdl.allCapabilities')}</option><option value="text">{t('mdl.capabilityText')}</option><option value="vision">{t('mdl.capabilityVision')}</option><option value="reasoning">{t('mdl.capabilityReasoning')}</option>
        </Select>
        <Select aria-label={t('mdl.filterAvailability')} value={filters.availability} onChange={event => changeFilters({ availability: event.target.value })}>
          <option value="all">{t('mdl.allAvailability')}</option>{availabilityStates.map(id => <option value={id} key={id}>{t('mdl.status.' + id)}</option>)}
        </Select>
      </div>
      <div className="model-list-toolbar">
        <div className="channel-filters" role="group" aria-label={t('mdl.filterAccess')}>
          {([['all', t('mdl.allModels')], ['routable', t('mdl.accessRoutable')], ['hidden', t('mdl.accessHidden')]] as const).map(([id, name]) =>
            <button key={id} aria-pressed={filters.access === id} onClick={() => changeFilters({ access: id })}>{name}</button>)}
        </div>
        <span role="status" data-testid="model-result-count">{t.format('mdl.resultCount', { shown: number(models.length), total: number(summary.catalog.length) })}</span>
      </div>
      {error && <InlineNotice tone={failureStatus === 403 ? 'warning' : 'error'} role="alert"
        actions={<>
          {failureStatus !== 403 && lastCatalogOperation.current && <Button variant="outline" size="sm" onClick={() => {
            const kind = lastCatalogOperation.current
            if (kind) runCatalog(kind)
          }}>{t('action.retry')}</Button>}
          <Button variant="ghost" size="icon" aria-label={t('mdl.closeError')} onClick={() => { setError(''); searchRef.current?.focus() }}><X aria-hidden="true" /></Button>
        </>}>
        {failureStatus === 403 ? <><strong>{t('atlas.permission')}</strong><div>{t('atlas.permissionDetail')}</div></> : error}
      </InlineNotice>}
      {message && <p className="model-feedback" role="status"><Check aria-hidden="true" />{message}</p>}
      {test && test.model.id !== selected?.id && testResult}
      {models.length ? <div className="model-directory" data-inspecting={layout === 'desktop' && !!selected}>
        <div className="model-table" role={layout === 'compact' ? 'list' : 'table'} aria-label={t('mdl.listAria')}
          aria-rowcount={layout === 'compact' ? undefined : models.length + 1} aria-colcount={layout === 'compact' ? undefined : 4}>
          {layout !== 'compact' && <div className="model-table-header" role="row">
            <span role="columnheader">{t('mdl.colModel')}</span><span role="columnheader">{t('mdl.filterChannel')}</span>
            <span role="columnheader">{t('mdl.colLimits')}</span><span role="columnheader">{t('mdl.colState')}</span>
          </div>}
          <div ref={scrollRef} className="model-scroll" role={layout === 'compact' ? 'group' : 'rowgroup'} tabIndex={0}
            aria-label={t('mdl.scrollAria')} onKeyDown={event => {
              if (event.target === event.currentTarget && (event.key === 'Home' || event.key === 'End')) {
                event.preventDefault()
                virtual.scrollToIndex(event.key === 'Home' ? 0 : models.length - 1, { align: event.key === 'Home' ? 'start' : 'end' })
              }
            }}>
            <div className="model-virtual-content" role="presentation" style={{ height: virtual.getTotalSize() }}>
              {virtual.getVirtualItems().map(item => {
                const model = models[item.index]
                const entry = <button type="button" className="model-entry" aria-current={selected?.id === model.id ? 'true' : undefined}
                  aria-haspopup={layout === 'tablet' ? 'dialog' : undefined} onClick={() => openModel(model)}>
                  <span className="model-identity"><strong>{model.name}</strong><code>{model.id}</code></span>
                  {layout === 'compact' && <><ChevronRight aria-hidden="true" />
                    <span className="model-card-meta"><span>{channelName(model.channel)} · {capacity(model.contextWindow)}</span>{renderStatus(model)}</span>
                  </>}
                </button>
                return <div key={item.key} data-index={item.index} data-model-id={model.id}
                  data-selected={selected?.id === model.id || undefined}
                  className="model-table-row" style={{ transform: `translateY(${item.start}px)` }}
                  role={layout === 'compact' ? 'listitem' : 'row'}
                  aria-rowindex={layout === 'compact' ? undefined : item.index + 2}
                  onClick={event => {
                    if (layout !== 'compact' && !(event.target as Element).closest('.model-entry')) openModel(model)
                  }}
                  onFocusCapture={() => setFocusedId(model.id)} onBlurCapture={event => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setFocusedId(undefined)
                  }}>
                  {layout === 'compact' ? entry : <>
                    <div role="cell">{entry}</div>
                    <div role="cell" className="model-source">{channelName(model.channel)}</div>
                    <div role="cell" className="model-limits">{capacity(model.contextWindow)} / {capacity(model.maxOutput)}</div>
                    <div role="cell">{renderStatus(model)}</div>
                  </>}
                </div>
              })}
            </div>
          </div>
        </div>
        {layout === 'desktop' && selected && <aside className="model-inspector" aria-labelledby="model-detail-title"
          onKeyDown={event => { if (event.key === 'Escape') closeDetail() }}>
          <header className="model-detail-heading"><h2 ref={detailHeading} id="model-detail-title" tabIndex={-1}><span className="atlas-detail-title">{selected.name}</span></h2>
            <Button variant="ghost" size="icon" aria-label={t('action.close')} onClick={closeDetail}><X aria-hidden="true" /></Button>
          </header>
          {renderDetail(selected)}
        </aside>}
      </div> : <PageState kind={!summary.catalog.length && error ? failureStatus === 403 ? 'permission' : 'error' : 'empty'}
        heading="h2" layout="inset" announce={false}
        title={summary.catalog.length ? t('mdl.emptyMatched') : error ? failureStatus === 403 ? t('atlas.permission') : error : t('mdl.emptyCatalog')}
        detail={summary.catalog.length ? t('mdl.emptyMatchedHint') : error ? undefined : t('mdl.emptyCatalogHint')}
        actions={filtered ? <Button variant="outline" onClick={() => { changeFilters(initialFilters); searchRef.current?.focus() }}>
          <SlidersHorizontal aria-hidden="true" />{t('mdl.clearFilters')}
        </Button> : !error && <Button variant="outline" onClick={() => runCatalog('refresh')} busy={operation === 'refresh'}>
          <RefreshCw aria-hidden="true" />{t('mdl.refresh')}
        </Button>} />}
    <details className="visibility-policy" aria-labelledby="visibility-policy-title" data-testid="visibility-policy">
      <summary id="visibility-policy-title">{visibility.policyTitle}</summary>
      <div className="visibility-policy-heading">
        <div><p>{visibility.policyHelp}</p></div>
        <div className="visibility-policy-modes" role="group" aria-label={visibility.policyTitle}>
          <button type="button" aria-pressed={knownPolicy.mode === 'blocklist'} disabled={visibilitySaving}
            onClick={() => setPolicyMode('blocklist')}>{visibility.blocklist}</button>
          <button type="button" aria-pressed={knownPolicy.mode === 'allowlist'} disabled={visibilitySaving}
            onClick={() => setPolicyMode('allowlist')}>{visibility.allowlist}</button>
        </div>
      </div>
      <p className="visibility-policy-summary" role="status">
        {knownPolicy.mode === 'allowlist'
          ? visibility.summaryAllowlist.replace('{visible}', number(visibleCount))
          : visibility.summaryBlocklist.replace('{lanes}', number(knownPolicy.hiddenLanes.length)).replace('{visible}', number(visibleCount))}
      </p>
      <div className="visibility-lanes" role="group" aria-label={visibility.lanesTitle}>
        {VISIBILITY_LANES.map(lane => {
          const count = laneRows[lane].length
          const hidden = knownPolicy.hiddenLanes.includes(lane)
          return <div className="visibility-lane" key={lane} aria-label={visibility.laneAria.replace('{lane}', visibility.lanes[lane])}>
            <span><strong>{visibility.lanes[lane]}</strong><small>{number(count)}</small></span>
            <button type="button" aria-pressed={hidden} disabled={visibilitySaving || count === 0}
              title={hidden ? visibility.laneShow.replace('{lane}', visibility.lanes[lane]) : visibility.laneHide.replace('{lane}', visibility.lanes[lane])}
              onClick={() => toggleLane(lane)}>{hidden ? visibility.show : visibility.hide}</button>
            <button type="button" disabled={visibilitySaving || count === 0}
              title={visibility.laneOnly.replace('{lane}', visibility.lanes[lane])}
              onClick={() => onlyLane(lane)}>{visibility.laneOnly.replace('{lane}', visibility.lanes[lane])}</button>
          </div>
        })}
      </div>
      <div className="visibility-policy-reset">
        <Button variant="ghost" disabled={visibilitySaving
          || (knownPolicy.mode === 'blocklist' && knownPolicy.hiddenLanes.length === 0
            && summary.settings.hideFreeModels !== true && summary.settings.hideEacModels !== true)}
          title={visibility.resetHelp} onClick={resetBroadRules}>{visibility.reset}</Button>
        <small>{visibility.resetHelp}</small>
      </div>
    </details>

      <p className="footnote">{t('mdl.footnote')}</p>
    </div>
    {compactDetail && selected && <section className="model-compact-detail" aria-labelledby="model-detail-title"
      onKeyDown={event => { if (event.key === 'Escape') closeDetail() }}>
      <Button variant="ghost" onClick={closeDetail}><ArrowLeft aria-hidden="true" />{backToList}</Button>
      <header className="model-detail-heading"><h1 ref={detailHeading} id="model-detail-title" tabIndex={-1}><span className="atlas-detail-title">{selected.name}</span></h1></header>
      {renderDetail(selected)}
    </section>}
    {layout === 'tablet' && <Dialog id="model-detail-sheet" open={!!selected} onClose={closeDetail}
      title={(selected ?? closingModel)?.name ?? t('mdl.heading')} className="model-sheet" detail restoreFocus={sourceButton}>
      {selected ? renderDetail(selected) : closingModel && renderDetail(closingModel)}
    </Dialog>}
  </div>
}
