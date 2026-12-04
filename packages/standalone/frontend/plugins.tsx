import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { AlertCircle, Boxes, Check, Download, ExternalLink, Eye, Loader2, Lock, Network, Puzzle, RefreshCw, Search, ShieldAlert, ShieldCheck, Trash2, Upload, X } from 'lucide-react'
import { Button, Field, InlineNotice, PageHeader, PageState, Select, Segmented, Status, Tabs } from './components/ui'
import { Dialog } from './components/dialog'
import { t } from './i18n.mjs'
import { failureMessage, localizedServerText } from './management'
import { marketConnection, marketFreshness, withMarketStat } from './market-stats-data.mjs'
import type { Host, PluginMarketStat, PluginMarketStats, PluginPage, PluginRecord, PluginRegistryEntry, PluginUpdate, PluginVersion, RegistryMeta, Summary } from './types'

interface Marketplace {
  installed: PluginRecord[]
  registry: { generatedAt: string; plugins: PluginRegistryEntry[] } | null
  registryError: string
  marketStats?: PluginMarketStats
  pages: PluginPage[]
  audit: { at: string; action: string; id: string; version?: string; enabled?: boolean; key?: string }[]
  updates?: PluginUpdate[]
  registryMeta?: RegistryMeta
  settings: { developerPlugins: boolean; autoUpdateExtensions: boolean }
}

type Tab = 'installed' | 'discover' | 'builtin'
type KindFilter = 'all' | 'channel' | 'enhancement' | 'page'
type MarketSort = 'registry' | 'name' | 'likes' | 'downloads' | 'weekDownloads' | 'weekUses'

const KIND_LABEL: Record<string, string> = {
  channel: '渠道插件',
  enhancement: '增强插件',
  page: '页面插件',
  bundle: '组合插件',
}

const AUDIT_LABEL: Record<string, string> = {
  install: '安装',
  'install-local': '本地安装',
  uninstall: '卸载',
  'set-enabled': '启停',
  config: '配置',
  secret: '密钥',
  'self-test': '自检',
  'registry-refresh': '刷新市场',
  'auto-update': '自动更新',
  pin: '固定版本',
  rollback: '回滚版本',
}

function selfTestFailure(message: unknown) {
  const reason = typeof message === 'string' ? message.trim().replace(/[。.!]$/, '').toLowerCase() : ''
  if (/^the extension did not answer (?:call|selftest) within \d+s$/.test(reason)) return t('px.selfTestTimedOut')
  switch (reason) {
    case '请先在插件配置中保存服务地址':
    case 'please save the service address in the plugin settings first':
      return t('px.selfTestServiceAddress')
    case 'the extension is disabled':
      return t('px.selfTestDisabled')
    case 'the extension is not running':
      return t('px.selfTestNotRunning')
    default:
      return t('px.selfTestFailed')
  }
}

function kindLabel(record: { kinds?: string[]; kind?: string }): string {
  const kinds = record.kinds ?? []
  if (kinds.includes('channel') && kinds.includes('page')) return '渠道 + 页面'
  if (kinds.includes('enhancement') && kinds.includes('page')) return '增强 + 页面'
  return KIND_LABEL[kinds[0] ?? record.kind ?? ''] ?? '插件'
}

function kindOf(record: { kinds?: string[]; kind?: string; type?: string }): KindFilter {
  const kinds = record.kinds ?? []
  if (kinds.includes('channel')) return 'channel'
  if (kinds.includes('enhancement')) return 'enhancement'
  if (kinds.includes('page')) return 'page'
  const type = record.type ?? record.kind ?? ''
  return type === 'channel' || type === 'enhancement' || type === 'page' ? type : 'all'
}

function stateLabel(state: string): string {
  return ({ ready: '运行中', starting: '启动中', stopped: '已停止', disabled: '已停用', pending: '等待依赖', failed: '失败' } as Record<string, string>)[state] ?? state
}

function sourceLabel(source: string | undefined, builtin = false): string {
  if (builtin || source === 'builtin') return '主程序内置'
  if (source === 'registry' || source === 'market') return '签名市场'
  if (source === 'local') return '本地目录'
  if (source === undefined || source === '') return '来源未知'
  return source
}

function verificationLabel(verified: boolean | undefined): string {
  if (verified === true) return '签名已核验'
  if (verified === false) return '未通过签名核验'
  return '签名状态未知'
}

function freshnessLabel(value: number | undefined): string {
  if (!Number.isFinite(value) || value === undefined || value <= 0) return '更新时间未知'
  const age = Date.now() - value
  if (age < 60_000) return '刚刚更新'
  if (age < 3_600_000) return `${Math.max(1, Math.floor(age / 60_000))} 分钟前更新`
  if (age < 86_400_000) return `${Math.max(1, Math.floor(age / 3_600_000))} 小时前更新`
  return `${Math.max(1, Math.floor(age / 86_400_000))} 天前更新`
}

function permissionsText(record: { permissions?: { network?: string[]; secrets?: string[]; storage?: boolean } }): string {
  const permissions = record.permissions ?? {}
  const parts = []
  if ((permissions.network ?? []).length > 0) parts.push(`${permissions.network?.length} 个网络域`)
  if ((permissions.secrets ?? []).length > 0) parts.push(`${permissions.secrets?.length} 个密钥`)
  if (permissions.storage === true) parts.push('本地存储')
  return parts.length === 0 ? '无额外权限' : parts.join(' · ')
}

function permissionList(record: { permissions?: { network?: string[]; secrets?: string[]; storage?: boolean } }): string[] {
  const permissions = record.permissions ?? {}
  const rows: string[] = []
  for (const origin of permissions.network ?? []) rows.push(`网络：${origin}`)
  for (const key of permissions.secrets ?? []) rows.push(`密钥：${key}`)
  if (permissions.storage === true) rows.push('本地存储：读写该插件自己的键值空间')
  return rows
}

function dependencyList(record: { requires?: string[]; provides?: string[] }): string[] {
  const rows: string[] = []
  for (const requirement of record.requires ?? []) rows.push(`依赖：${requirement}`)
  for (const capability of record.provides ?? []) rows.push(`提供：${capability}`)
  return rows
}

function compatibilityLabel(entry: PluginRegistryEntry): string {
  if (entry.installable) return '当前主机兼容'
  if (entry.apiCompatible === false) return `需要插件 API ${entry.apiVersion || '兼容版本'}`
  if (entry.minHost) return `需要主机 ≥ ${entry.minHost}`
  return '当前主机不兼容'
}

function defaultsOf(record: PluginRecord): Record<string, unknown> {
  const values: Record<string, unknown> = {}
  for (const field of record.config) values[field.key] = field.default
  return { ...values, ...record.values }
}

/** 签名市场的封面横幅。服务端按摘要校验字节；加载失败只是没有横幅，卡片照常。
 *  字节到位后淡入 —— 一张慢图不应该把卡片骨架撕开一个洞。 */
function PluginCover({ id, kind }: { id: string; kind: string }) {
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  if (failed) return null
  return <div className={`plugin-cover ${kind}${loaded ? ' loaded' : ''}`}>
    <img src={`/api/management/plugins/cover?id=${encodeURIComponent(id)}`} alt="" loading="lazy" decoding="async"
      onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
  </div>
}

/** soak 倒计时的一句话：就绪的更新与仍在窗口里的更新读法不同。 */
function soakHint(update: PluginUpdate | undefined): string {
  if (update === undefined) return ''
  if (update.ready) return '已过观察窗口，点「全部更新」或单个「更新」立即安装'
  const hours = Math.max(1, Math.ceil(update.soakRemainingMs / 3_600_000))
  return `观察窗口还剩约 ${hours} 小时（新版本上线后先沉淀，防供应链投毒）；也可手动立即更新`
}

function canInstallVersion(entry: PluginRegistryEntry) {
  return entry.installable === true || entry.versions?.some(version => version.installable === true) === true
}

export function Plugins({ summary, host, active }: { summary: Summary; host: Host; active: boolean }) {
  const [data, setData] = useState<Marketplace>()
  const [tab, setTab] = useState<Tab>('installed')
  const [search, setSearch] = useState('')
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [marketSort, setMarketSort] = useState<MarketSort>('registry')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<string | { message: string; source: HTMLButtonElement }>('')
  const pageRef = useRef<HTMLElement>(null)
  const activeTab = () => pageRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? null
  const [installTarget, setInstallTarget] = useState<PluginRegistryEntry>()
  const [installOpen, setInstallOpen] = useState(false)
  const [installVersion, setInstallVersion] = useState('')
  const [installError, setInstallError] = useState('')
  const [versionTarget, setVersionTarget] = useState<PluginRecord>()
  const [versionOpen, setVersionOpen] = useState(false)
  const historyHeading = useRef<HTMLHeadingElement>(null)
  const [history, setHistory] = useState<PluginVersion[]>()
  const [historyError, setHistoryError] = useState('')
  const [historyAttempt, setHistoryAttempt] = useState(0)
  const [versionError, setVersionError] = useState('')
  const [rollbackVersion, setRollbackVersion] = useState('')
  const mutationBusy = useRef(false)
  const loadSequence = useRef(0)
  const loadingDirectory = useRef(false)
  const [openConfig, setOpenConfig] = useState('')
  const [drafts, setDrafts] = useState<Record<string, Record<string, unknown>>>({})
  const [secretDrafts, setSecretDrafts] = useState<Record<string, string>>({})
  const [developerPath, setDeveloperPath] = useState('')
  const [developerAck, setDeveloperAck] = useState(false)
  const [updateProgress, setUpdateProgress] = useState<{ done: number; total: number } | null>(null)

  const openInstall = (entry: PluginRegistryEntry) => {
    if (busy !== '' || entry.pinnedVersion) return
    setInstallTarget(entry)
    setInstallOpen(true)
    setInstallVersion(entry.installable === true ? entry.version : entry.versions?.find(version => version.installable === true)?.version ?? entry.version)
    setInstallError('')
  }

  const load = async (quiet = false) => {
    if (!quiet && loadingDirectory.current) return false
    const sequence = ++loadSequence.current
    if (!quiet) {
      loadingDirectory.current = true
      setBusy(current => current === '' ? 'load' : current)
    }
    try {
      const value = await host.request<Marketplace>('/plugins', undefined, 30_000)
      if (sequence !== loadSequence.current) return false
      setData(value)
      if (!quiet) setError('')
      return true
    } catch (reason) {
      if (sequence === loadSequence.current) setError(reason instanceof Error ? reason.message : '插件中心加载失败')
      return false
    } finally {
      if (!quiet) {
        loadingDirectory.current = false
        setBusy(current => current === 'load' ? '' : current)
      }
    }
  }

  useEffect(() => { if (active) void load() }, [active])
  useEffect(() => { if (notice === '' || typeof notice !== 'string') return; const timer = window.setTimeout(() => setNotice(''), 5000); return () => window.clearTimeout(timer) }, [notice])

  const act = async (path: string, body: unknown, key: string, inlineError?: (message: string) => void): Promise<boolean> => {
    if (busy !== '' || mutationBusy.current) return false
    mutationBusy.current = true
    ++loadSequence.current // Invalidate reads started before this mutation.
    setBusy(key)
    setError('')
    setNotice('')
    inlineError?.('')
    try {
      const result = await host.request<{ record?: PluginRecord; installed?: PluginRecord[]; registry?: Marketplace['registry'] }>(path, body, 120_000)
      // Apply the authoritative mutation response even when the follow-up GET
      // fails. Never show an old pin/version as if the operation did not happen.
      setData(current => current === undefined ? current : {
        ...current,
        installed: result.installed ?? current.installed,
        registry: result.registry ?? (current.registry === null ? null : {
          ...current.registry,
          plugins: current.registry.plugins.map(row => row.id !== result.record?.id ? row : {
            ...row, installed: true, installedVersion: result.record.version,
            pinnedVersion: result.record.pinnedVersion,
            updateAvailable: !result.record.pinnedVersion && result.record.version !== row.version,
          }),
        }),
      })
      const loaded = await load(true)
      try { await host.refresh() } catch { setError('操作已完成，但导航状态刷新失败；请点击刷新，不必重复操作。') }
      if (!loaded) setError('操作已完成，但列表刷新失败；当前版本已按服务端响应同步，请点击刷新重试。')
      return true
    } catch (reason) {
      // A timeout may occur after the server committed. Reconcile without
      // closing the dialog or losing the user's selection/error.
      await load(true)
      const message = failureMessage(reason)
      if (inlineError) inlineError(message)
      else setError(message)
      return false
    } finally {
      mutationBusy.current = false
      setBusy('')
    }
  }

  const managedRecord = versionTarget === undefined ? undefined : data?.installed.find(record => record.id === versionTarget.id)
  useEffect(() => {
    if (!versionOpen || versionTarget === undefined) return
    let cancelled = false
    setHistory(undefined)
    setHistoryError('')
    void host.request<{ id: string; versions: PluginVersion[] }>(`/plugins/history?id=${encodeURIComponent(versionTarget.id)}`, undefined, 30_000)
      .then(result => { if (!cancelled) setHistory(result.versions) })
      .catch(reason => { if (!cancelled) setHistoryError(reason instanceof Error ? reason.message : '版本历史加载失败') })
    return () => { cancelled = true }
  }, [versionOpen, versionTarget?.id, historyAttempt])

  const openVersions = (record: PluginRecord) => {
    if (busy !== '') return
    setVersionTarget(record)
    setVersionOpen(true)
    setRollbackVersion('')
    setVersionError('')
    setHistory(undefined)
    setHistoryError('')
  }

  const pinVersion = async (record: PluginRecord) => {
    const version = record.pinnedVersion ? null : record.version
    if (await act('/plugins/pin', { id: record.id, version }, `pin:${record.id}`, versionOpen ? setVersionError : undefined)) {
      setNotice(version === null ? '已取消固定；现在可手动更新，自动更新将重新经过观察窗口。' : `已固定 v${version}；单独、批量和自动更新均跳过此插件。`)
      setHistoryAttempt(current => current + 1)
    }
  }

  const rollback = async (record: PluginRecord) => {
    const selected = history?.find(candidate => candidate.version === rollbackVersion && candidate.rollbackAvailable === true)
    if (!selected) return
    if (await act('/plugins/rollback', { id: record.id, version: selected.version }, `rollback:${record.id}`, setVersionError)) {
      setNotice(`已回滚并固定到 v${selected.version}；需要更新时请先取消固定。`)
      // The confirm button leaves the tree on success. Return to the stable history heading.
      if (document.activeElement?.closest('#plugin-version-dialog')) historyHeading.current?.focus()
      setRollbackVersion('')
      setHistoryAttempt(current => current + 1)
    }
  }

  const needle = search.trim().toLowerCase()
  const matches = (record: { name?: string; id?: string; description?: string; summary?: string; author?: string; tags?: string[] }) =>
    needle === '' || [record.name, record.id, record.description, record.summary, record.author, ...(record.tags ?? [])]
      .some(value => String(value ?? '').toLowerCase().includes(needle))

  const installed = useMemo(() => (data?.installed ?? []).filter(record => record.builtin !== true && matches(record)), [data, needle])
  const builtins = useMemo(() => (data?.installed ?? []).filter(record => record.builtin === true && matches(record)), [data, needle])
  const registryRows = data?.registry?.plugins ?? []
  const kindCounts = useMemo(() => {
    const counts: Record<KindFilter, number> = { all: registryRows.length, channel: 0, enhancement: 0, page: 0 }
    for (const entry of registryRows) counts[kindOf(entry)] += 1
    return counts
  }, [registryRows])
  const statsById = useMemo(() => new Map((data?.marketStats?.items ?? []).map(stat => [stat.itemId, stat])), [data])
  const registry = useMemo(() => {
    const rows = registryRows.filter(entry => matches(entry) && (kindFilter === 'all' || kindOf(entry) === kindFilter))
    if (marketSort === 'registry') return rows
    return rows.sort((left, right) => {
      if (marketSort === 'name') return left.name.localeCompare(right.name, 'zh-Hans-CN') || left.id.localeCompare(right.id)
      const metric = marketSort === 'likes' ? 'likeCount' : marketSort
      const leftValue = statsById.get(left.id)?.[metric]
      const rightValue = statsById.get(right.id)?.[metric]
      const a = typeof leftValue === 'number' ? leftValue : Number.NEGATIVE_INFINITY
      const b = typeof rightValue === 'number' ? rightValue : Number.NEGATIVE_INFINITY
      return b - a || left.id.localeCompare(right.id)
    })
  }, [registryRows, needle, kindFilter, marketSort, statsById])

  const updatesById = useMemo(() => new Map((data?.updates ?? []).map(update => [update.id, update])), [data])
  const registryMeta = data?.registryMeta
  const updateCandidates = useMemo(() => (data?.installed ?? [])
    .filter(record => record.builtin !== true && !record.pinnedVersion)
    .filter(record => {
      const entry = registryRows.find(item => item.id === record.id)
      return entry !== undefined && !entry.pinnedVersion && entry.installed && entry.updateAvailable && entry.installable
    }), [data, registryRows])
  const installChoices = installTarget === undefined ? [] : [...new Map([
    { version: installTarget.version, installable: installTarget.installable, permissions: installTarget.permissions, requires: installTarget.requires, provides: installTarget.provides, minHost: installTarget.minHost, apiVersion: installTarget.apiVersion },
    ...(installTarget.versions ?? []),
  ].map(candidate => [candidate.version, candidate])).values()]
  const installSelection = installChoices.find(candidate => candidate.version === installVersion)
  const selectedInstallable = installSelection?.installable === true && !installTarget?.pinnedVersion
  const installDisclosure = installSelection ?? {}
  const rollbackChoices = history?.filter(candidate => candidate.rollbackAvailable === true) ?? []
  const rollbackSelection = rollbackChoices.find(candidate => candidate.version === rollbackVersion)

  const openPluginPage = (record: PluginRecord, page: PluginRecord['pages'][number]) => {
    host.navigate(`plugin:${record.id}:${page.id}`)
  }

  const saveConfig = async (record: PluginRecord) => {
    const values = drafts[record.id] ?? defaultsOf(record)
    if (await act('/plugins/config', { id: record.id, values }, `config:${record.id}`)) {
      setOpenConfig('')
      setNotice('配置已保存')
    }
  }

  const saveSecret = async (record: PluginRecord, key: string) => {
    const value = secretDrafts[`${record.id}:${key}`] ?? ''
    if (await act('/plugins/secret', { id: record.id, key, value }, `secret:${record.id}:${key}`)) {
      setSecretDrafts(current => ({ ...current, [`${record.id}:${key}`]: '' }))
      setNotice('密钥已保存')
    }
  }

  const selfTest = async (record: PluginRecord, source: HTMLButtonElement) => {
    if (busy !== '') return
    setBusy(`self:${record.id}`)
    setError('')
    setNotice('')
    try {
      const result = await host.request<{ ok: boolean; message?: string }>('/plugins/self-test', { id: record.id }, 60_000)
      if (result.ok === true) setNotice({ message: t('px.selfTestPassed'), source })
      else setError(selfTestFailure(result.message))
    } catch (reason) {
      setError(t.format('px.selfTestRequestFailed', { detail: failureMessage(reason) }))
    } finally {
      setBusy('')
    }
  }

  const closeNotice = (button: HTMLButtonElement) => {
    if (typeof notice !== 'string' && document.activeElement === button) {
      const { source } = notice
      let target: HTMLElement | null = pageRef.current?.querySelector('h1') ?? null
      if (source.isConnected && source.getClientRects().length && !source.closest('[inert]')) {
        target = source.disabled ? source.closest('article')?.querySelector('.plugin-title strong') ?? target : source
      }
      if (target) {
        if (target !== source) target.tabIndex = -1
        target.focus()
      }
    }
    setNotice('')
  }

  const toggleLike = async (itemId: string, liked: boolean) => {
    if (busy !== '') return
    setBusy(`like:${itemId}`)
    setError('')
    try {
      const result = await host.request<PluginMarketStat>(`/plugins/market-stats/${liked ? 'unlike' : 'like'}`, {
        id: itemId,
        idempotencyKey: `market-${crypto.randomUUID()}`,
      })
      if (!result.known) throw new Error(`市场统计服务暂不可用（${result.reason ?? '状态未知'}）`)
      setData(current => current === undefined ? current : {
        ...current,
        marketStats: withMarketStat(current.marketStats, result),
      })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '点赞状态更新失败')
    } finally {
      setBusy('')
    }
  }

  const installLocal = async () => {
    if (developerPath.trim() === '' || !developerAck) return
    if (await act('/plugins/install-local', { path: developerPath.trim(), acknowledgeUnsigned: true }, 'install-local')) {
      setDeveloperPath('')
      setDeveloperAck(false)
    }
  }

  const toggleDeveloper = async () => {
    if (data === undefined || busy !== '') return
    setBusy('developer')
    try {
      await host.saveSettings({ developerPlugins: data.settings.developerPlugins !== true })
      await load(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '设置保存失败')
    } finally {
      setBusy('')
    }
  }

  const toggleAutoUpdate = async () => {
    if (data === undefined || busy !== '') return
    setBusy('autoupdate')
    try {
      await host.saveSettings({ autoUpdateExtensions: data.settings.autoUpdateExtensions !== true })
      await load(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '设置保存失败')
    } finally {
      setBusy('')
    }
  }

  const refreshRegistry = async () => {
    if (busy !== '') return
    setBusy('refresh')
    setError('')
    setNotice('')
    try {
      await host.request('/plugins/registry/refresh', {}, 60_000)
      if (await load(true)) setNotice('插件市场已刷新')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '市场刷新失败')
    } finally {
      setBusy('')
    }
  }

  /** 迁移助手：导出已安装清单（id、版本、启停、配置；密钥永不导出）。 */
  const exportShelf = () => {
    const installedAll = data?.installed ?? []
    if (installedAll.length === 0) { setNotice('还没有可导出的插件'); return }
    const shelf = {
      version: 1,
      exportedAt: new Date().toISOString(),
      host: summary?.version ?? '',
      plugins: installedAll.filter(record => record.builtin !== true).map(record => ({
        id: record.id,
        version: record.version,
        enabled: record.enabled === true,
        config: record.values ?? {},
      })),
    }
    const blob = new Blob([JSON.stringify(shelf, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `ofm-plugins-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
    setNotice('插件清单已导出（JSON，不含密钥）')
  }

  /** 迁移助手：按清单逐个从签名市场重装并恢复配置；一个失败不拖累其余。 */
  const importShelf = async (file: File) => {
    if (busy !== '') return
    let shelf: { plugins?: { id?: unknown; enabled?: unknown; config?: unknown }[] }
    try { shelf = JSON.parse(await file.text()) } catch { setError('清单文件不是有效的 JSON'); return }
    const entries = Array.isArray(shelf?.plugins)
      ? shelf.plugins.filter(row => row !== null && typeof row === 'object' && typeof row.id === 'string')
      : []
    if (entries.length === 0) { setError('清单里没有可安装的插件'); return }
    setBusy('import')
    setError('')
    let restored = 0
    let failed = 0
    try {
      for (const entry of entries) {
        try {
          await host.request('/plugins/install', { id: entry.id }, 120_000)
          if (entry.config !== null && typeof entry.config === 'object' && !Array.isArray(entry.config)) {
            await host.request('/plugins/config', { id: entry.id, values: entry.config }, 30_000)
          }
          if (entry.enabled === true) await host.request('/plugins/toggle', { id: entry.id, enabled: true }, 60_000)
          restored += 1
        } catch {
          failed += 1
        }
      }
      await load(true)
      await host.refresh()
      setNotice(`已恢复 ${restored} 个插件${failed > 0 ? `，${failed} 个失败（可能已下架或不兼容）` : ''}`)
    } finally {
      setBusy('')
    }
  }

  /** 全部更新：逐个装，一个被拒绝不拖累其余 —— 与 DSH 控制台同一契约。 */
  const updateAll = async () => {
    if (busy !== '' || mutationBusy.current || updateCandidates.length === 0) return
    mutationBusy.current = true
    ++loadSequence.current
    setBusy('update-all')
    setError('')
    setNotice('')
    setUpdateProgress({ done: 0, total: updateCandidates.length })
    const failed: string[] = []
    try {
      let done = 0
      for (const record of updateCandidates) {
        try {
          await host.request('/plugins/install', { id: record.id }, 120_000)
        } catch (reason) {
          failed.push(`${record.name}：${reason instanceof Error ? reason.message : '更新失败'}`)
        }
        done += 1
        setUpdateProgress({ done, total: updateCandidates.length })
      }
      await load(true)
      try { await host.refresh() } catch { setError('更新已处理，但导航状态刷新失败；请点击刷新。') }
      setNotice(`已更新 ${updateCandidates.length - failed.length} 个插件${failed.length > 0 ? `，${failed.length} 个失败或已固定` : ''}`)
      if (failed.length > 0) setError(failed.join('；'))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '更新失败')
    } finally {
      mutationBusy.current = false
      setBusy('')
      setUpdateProgress(null)
    }
  }

  const renderConfig = (record: PluginRecord) => {
    const values = drafts[record.id] ?? defaultsOf(record)
    const set = (key: string, value: unknown) => setDrafts(current => ({ ...current, [record.id]: { ...values, [key]: value } }))
    return <div className="plugin-config">
      {record.config.length === 0 && <p className="plugin-muted">这个插件没有可配置项。</p>}
      {record.config.map(field => <label className="plugin-field" key={field.key}>
        <span>{field.label}{field.description ? <small>{field.description}</small> : null}</span>
        {field.type === 'toggle'
          ? <input type="checkbox" checked={values[field.key] === true} onChange={event => set(field.key, event.target.checked)} />
          : field.type === 'select'
            ? <Select value={String(values[field.key] ?? '')} onChange={event => set(field.key, event.target.value)}>
              {(field.options ?? []).map(option => <option value={option} key={option}>{option}</option>)}
            </Select>
            : <input type={field.type === 'number' ? 'number' : field.type === 'password' ? 'password' : 'text'}
              value={String(values[field.key] ?? '')} onChange={event => set(field.key, field.type === 'number' ? Number(event.target.value) : event.target.value)} />}
      </label>)}
      <div className="plugin-actions"><Button onClick={() => { void saveConfig(record) }} disabled={busy !== ''}>{busy === `config:${record.id}` ? '保存中…' : '保存配置'}</Button>
        <Button variant="ghost" onClick={() => setOpenConfig('')}>收起</Button></div>
    </div>
  }

  const renderSecrets = (record: PluginRecord) => record.secrets.length === 0 ? null : <div className="plugin-secrets">
    {record.secrets.map(secret => <label className="plugin-field" key={secret.key}>
      <span>{secret.key}<small>{secret.hasValue ? `已保存 ${secret.hint}` : '尚未设置'}</small></span>
      <div className="plugin-secret-row">
        <input type="password" autoComplete="off" placeholder={secret.hasValue ? '输入新值以替换' : '输入密钥'}
          value={secretDrafts[`${record.id}:${secret.key}`] ?? ''}
          onChange={event => setSecretDrafts(current => ({ ...current, [`${record.id}:${secret.key}`]: event.target.value }))} />
        <Button onClick={() => { void saveSecret(record, secret.key) }} disabled={busy !== ''}>保存</Button>
      </div>
    </label>)}
  </div>

  const renderInstalledCard = (record: PluginRecord, index: number) => {
    const update = data?.registry?.plugins.find(entry => entry.id === record.id)
    const marketStat = statsById.get(record.id)
    const pages = record.pages ?? []
    const kind = kindOf(record)
    return <article className={`plugin-card kind-${kind}`} key={record.id} style={{ '--i': String(index) } as CSSProperties}>
      {update?.cover !== undefined && <PluginCover id={record.id} kind={kind} />}
      <header>
        <span className="plugin-icon"><Puzzle size={18} /></span>
        <div className="plugin-title"><strong>{record.name}</strong>
          <span className="plugin-sub">{record.id} · v{record.version} · {kindLabel(record)}</span>
        </div>
        <span className={`plugin-state ${record.state}`}>{record.builtin ? '内置' : stateLabel(record.state)}</span>
      </header>
      {record.description && <p className="plugin-description">{record.description}</p>}
      <div className="plugin-meta">
        <span>{permissionsText(record)}</span>
        <span className="plugin-provenance">来源：{sourceLabel(record.source, record.builtin)}</span>
        <span className={record.verified === false ? 'plugin-provenance warning' : 'plugin-provenance'}>{verificationLabel(record.verified)}</span>
        {(record.requires ?? []).length > 0 && <span>依赖 {record.requires.length}</span>}
        {(record.provides ?? []).length > 0 && <span>提供 {record.provides.length}</span>}
        {record.modelCount !== undefined && <span>{record.modelCount} 个模型</span>}
        {record.pageCount > 0 && <span>{record.pageCount} 个页面</span>}
        {record.source === 'local' && <span className="plugin-badge warning">开发者包</span>}
        {record.verified === false && <span className="plugin-badge warning">未验证</span>}
        {record.pinnedVersion && <span className="plugin-badge warning"><Lock size={12} />已固定 v{record.pinnedVersion}</span>}
      </div>
      {renderMarketStats(record.id, marketStat)}
      {record.error && <p className="plugin-error"><AlertCircle size={14} />{localizedServerText(record.error,
        record.state === 'pending' ? 'px.pluginStartupFailed' : 'px.pluginRuntimeFailed')}</p>}
      <div className="plugin-actions">
        {pages.map(page => <Button key={page.id} onClick={() => openPluginPage(record, page)}><ExternalLink size={14} />打开 {page.title}</Button>)}
        {!record.builtin && <Button variant={record.enabled ? 'ghost' : 'default'} onClick={() => { void act('/plugins/toggle', { id: record.id, enabled: !record.enabled }, `toggle:${record.id}`) }} disabled={busy !== ''}>
          {record.enabled ? '停用' : '启用'}
        </Button>}
        {record.config.length > 0 && <Button variant="ghost" onClick={() => setOpenConfig(openConfig === record.id ? '' : record.id)}>{openConfig === record.id ? '收起配置' : '配置'}</Button>}
        {record.selfTestAvailable && <Button variant="ghost" onClick={event => { void selfTest(record, event.currentTarget) }} disabled={busy !== ''}>{busy === `self:${record.id}` ? '自检中…' : '自检'}</Button>}
        {!record.builtin && <Button variant="ghost" onClick={() => openVersions(record)} disabled={busy !== ''}>版本管理</Button>}
        {!record.builtin && <Button variant="ghost" onClick={() => void pinVersion(record)} disabled={busy !== ''}>{busy === `pin:${record.id}` ? '保存中…' : record.pinnedVersion ? '取消固定' : '固定当前版本'}</Button>}
        {!record.pinnedVersion && update?.updateAvailable && update.installable && <Button onClick={() => openInstall(update)} disabled={busy !== ''}>更新到 v{update.version}</Button>}
        {record.pinnedVersion ? <p className="plugin-soak">已固定，单独、批量与自动更新均跳过；取消固定后才能更新。</p>
          : update?.updateAvailable && <p className="plugin-soak">{(update.changelog ?? [])[0] ?? ''}{(update.changelog ?? []).length > 0 ? ' · ' : ''}{soakHint(updatesById.get(record.id))}</p>}
        {!record.builtin && <Button variant="ghost" className="danger" onClick={() => { if (window.confirm(`卸载 ${record.name}？它的配置、密钥与本地存储会一起删除。`)) void act('/plugins/uninstall', { id: record.id }, `uninstall:${record.id}`) }} disabled={busy !== ''}>
          <Trash2 size={14} />卸载
        </Button>}
      </div>
      {openConfig === record.id && renderConfig(record)}
      {renderSecrets(record)}
    </article>
  }

  const renderRegistryCard = (entry: PluginRegistryEntry, index: number) => {
    const kind = kindOf(entry)
    const marketStat = statsById.get(entry.id)
    return <article className={`plugin-card kind-${kind}`} key={entry.id} style={{ '--i': String(index) } as CSSProperties}>
      {entry.cover !== undefined && <PluginCover id={entry.id} kind={kind} />}
      <header>
        <span className="plugin-icon"><Puzzle size={18} /></span>
        <div className="plugin-title"><strong>{entry.name}</strong>
          <span className="plugin-sub">{entry.id} · v{entry.version} · {kindLabel(entry)}</span>
        </div>
        {entry.installed && <span className="plugin-state ready">{entry.updateAvailable ? '可更新' : '已安装'}</span>}
      </header>
      {entry.summary && <p className="plugin-description">{entry.summary}</p>}
      <div className="plugin-meta">
        <span>{permissionsText(entry)}</span>
        <span className="plugin-provenance">来源：{sourceLabel(entry.source)}</span>
        <span className={entry.verified === false ? 'plugin-provenance warning' : 'plugin-provenance'}>{verificationLabel(entry.verified)}</span>
        {(entry.requires ?? []).length > 0 && <span>依赖 {entry.requires.length}</span>}
        {(entry.provides ?? []).length > 0 && <span>提供 {entry.provides.length}</span>}
        {entry.pages.length > 0 && <span>{entry.pages.length} 个页面</span>}
        {entry.author && <button type="button" className="plugin-meta-btn" title={`查看 ${entry.author} 的其他插件`} onClick={() => { setTab('discover'); setSearch(entry.author ?? '') }}>{entry.author}</button>}
        {(entry.tags ?? []).slice(0, 3).map(tag => <button type="button" className="plugin-tag" key={tag} onClick={() => { setTab('discover'); setSearch(tag) }}>{tag}</button>)}
      </div>
      {renderMarketStats(entry.id, marketStat)}
      <div className="plugin-actions">
        {!entry.installed && <Button onClick={() => openInstall(entry)} disabled={!canInstallVersion(entry) || busy !== ''}>{canInstallVersion(entry) ? <><Download size={14} />安装</> : '当前版本不兼容'}</Button>}
        {entry.installed && !entry.pinnedVersion && entry.updateAvailable && <Button onClick={() => openInstall(entry)} disabled={!canInstallVersion(entry) || busy !== ''}>更新到 v{entry.version}</Button>}
        {entry.installed && entry.pinnedVersion ? <span className="plugin-muted"><Lock size={14} />已固定 v{entry.pinnedVersion}，更新已暂停</span>
          : entry.installed && !entry.updateAvailable && <span className="plugin-muted"><Check size={14} />已是最新</span>}
        {entry.installed && <Button variant="ghost" onClick={() => { const record = data?.installed.find(item => item.id === entry.id); if (record) openVersions(record) }} disabled={busy !== ''}>版本管理</Button>}
      </div>
    </article>
  }

  const renderMarketStats = (itemId: string, stat: PluginMarketStat | undefined) => {
    const freshness = marketFreshness(data?.marketStats, stat)
    return <div className="plugin-market-stats" data-known={stat?.known === true ? 'true' : 'false'}>
    {stat?.known === true
      ? <span className="plugin-market-counts">喜欢 {stat.likeCount?.toLocaleString() ?? '未知'} · 下载 {stat.downloads?.toLocaleString() ?? '未知'} · 周下载 {stat.weekDownloads?.toLocaleString() ?? '未知'} · 周使用 {stat.weekUses?.toLocaleString() ?? '未知'} · 推荐 {stat.recommendedAt ? new Date(stat.recommendedAt).toLocaleDateString() : '未知'} · 更新 {stat.updatedAt ? new Date(stat.updatedAt).toLocaleDateString() : '未知'} · 外部 Magpie 热度 {stat.externalMagpieUsers?.toLocaleString() ?? '未知'} · {freshness === 'stale' ? '缓存数据' : freshness === 'fresh' ? '实时数据' : '更新时间未知'}{stat.sampledAt ? `（${new Date(stat.sampledAt).toLocaleString()}）` : ''}</span>
      : <span className="plugin-market-counts unknown">市场统计未知{stat?.reason ? `：${stat.reason}` : ''}</span>}
    <Button variant="ghost" className="plugin-like" onClick={() => { if (stat?.known === true && typeof stat.liked === 'boolean') void toggleLike(itemId, stat.liked) }} disabled={busy !== '' || stat?.known !== true || typeof stat.liked !== 'boolean'}>
      {stat?.liked === true ? '取消喜欢' : '喜欢'}{stat?.known === true && stat.likeCount !== null ? ` · ${stat.likeCount.toLocaleString()}` : ''}
    </Button>
  </div>
  }

  const renderBuiltinCard = (record: PluginRecord, index: number) => <article className="plugin-card builtin" key={record.id} style={{ '--i': String(index) } as CSSProperties}>
    <header>
      <span className="plugin-icon"><Boxes size={18} /></span>
      <div className="plugin-title"><strong>{record.name}</strong><span className="plugin-sub">{record.id} · {kindLabel(record)}</span></div>
      <span className="plugin-state ready">内置</span>
    </header>
    {record.description && <p className="plugin-description">{record.description}</p>}
    <div className="plugin-meta">
      <span className="plugin-provenance">来源：{sourceLabel(record.source, true)}</span>
      {record.modelCount !== undefined && record.modelCount > 0 && <span>{record.modelCount} 项贡献</span>}
      <span>{record.provides?.join(' · ') || '内核组成'}</span>
    </div>
  </article>

  const skeleton = (count = 6) => <div className="plugin-grid" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <div className="plugin-skel" key={index} style={{ '--i': String(index) } as CSSProperties}>
      <i style={{ width: '44%' }} /><i style={{ width: '72%' }} /><i style={{ width: '88%' }} /><i style={{ width: '56%' }} />
    </div>)}
  </div>

  const clearFilters = () => { setSearch(''); setKindFilter('all') }
  const filtersActive = needle !== '' || kindFilter !== 'all'
  const statsConnection = marketConnection(data?.marketStats)

  return <section ref={pageRef} className="plugins-page" data-testid="plugins-page" aria-busy={data === undefined && busy === 'load'}>
    <PageHeader title={t('nav.plugins')} description="管理扩展的安装、权限和版本。" actions={<>
        <Button variant="ghost" onClick={() => void load()} busy={busy === 'load'} disabled={busy !== '' && busy !== 'load'}><RefreshCw size={14} />刷新</Button>
        <Button variant="ghost" onClick={() => void refreshRegistry()} disabled={busy !== ''}>{busy === 'refresh' ? <Loader2 className="spin" size={14} /> : <RefreshCw size={14} />}刷新市场</Button>
        <label className="plugin-import" title="从清单文件恢复插件（不含密钥）">
          <input type="file" accept="application/json,.json" disabled={busy !== ''}
            onChange={event => { const file = event.target.files?.[0]; if (file !== undefined) void importShelf(file); event.target.value = '' }} />
          <Upload size={14} />导入清单
        </label>
        <Button variant="ghost" onClick={exportShelf} disabled={busy !== ''} title="导出已安装插件与配置（不含密钥）"><Download size={14} />导出清单</Button>
        <Button onClick={() => void updateAll()} disabled={busy !== '' || updateProgress !== null || updateCandidates.length === 0} title={updateCandidates.length === 0 ? '没有可更新的插件' : undefined}>
          {updateProgress !== null ? `更新中 ${updateProgress.done}/${updateProgress.total}` : `全部更新${updateCandidates.length > 0 ? `（${updateCandidates.length}）` : ''}`}
        </Button>
    </>} />
      <div className="plugins-subrow">
        <label className="plugin-switch" title="注册表定时刷新时，自动安装已过观察窗口且处于启用状态的更新；已固定的插件始终跳过">
          <input type="checkbox" checked={data?.settings.autoUpdateExtensions === true} onChange={() => void toggleAutoUpdate()} disabled={busy !== ''} /><span>自动更新插件</span>
        </label>
        {registryMeta?.source ? <span className="plugin-source" title={`索引来源：${registryMeta.source} · 生成于 ${registryMeta.generatedAt || '—'}`}>
          索引来源 {registryMeta.source === 'bundled' ? '本地内置快照' : (() => { try { return new URL(registryMeta.source).hostname } catch { return registryMeta.source } })()}
          <small>{freshnessLabel(registryMeta.fetchedAt)}</small>
        </span> : <span className="plugin-source stale">索引来源未知 · 更新时间未知</span>}
      </div>

    {data !== undefined && error && <InlineNotice tone="error" role="alert">{error}</InlineNotice>}
    {notice && <div className="notice" role="status">{typeof notice === 'string' ? notice : notice.message}
      <button className="text-button" onClick={event => closeNotice(event.currentTarget)}>关闭</button></div>}
    {data?.registryError && <div className="notice" role="status"><ShieldAlert size={16} />
      <span>{localizedServerText(data.registryError, 'px.registryWarning')}</span></div>}

    {data && <div className="plugin-market-connection" role="status" data-state={statsConnection.state}><strong>{statsConnection.title}</strong><span>{statsConnection.detail}</span></div>}

    <Tabs className="plugin-tabs" label={t('px.marketTabs')} value={tab} onChange={value => setTab(value as Tab)}
      options={[{ id: 'installed', label: `已安装 ${installed.length}` }, { id: 'discover', label: '发现' }, { id: 'builtin', label: `内置 ${builtins.length}` }]}
      adjacent={<label className="plugin-search"><Search aria-hidden="true" /><input type="search" aria-label={t('px.marketSearch')}
        placeholder="搜索插件（名称、ID、作者、标签）" value={search} onChange={event => setSearch(event.target.value)} /></label>}>
      {view => <>
        {view === 'discover' && <div className="plugin-kindbar">
          <Segmented label={t('px.kindFilter')} value={kindFilter} onChange={value => setKindFilter(value as KindFilter)}
            options={([['all', '全部'], ['channel', '渠道'], ['enhancement', '增强'], ['page', '页面']] as const).map(([id, label]) => ({
              id, label: <>{label}<span className="plugin-kindcount">{kindCounts[id]}</span></>,
            }))} />
          {filtersActive && <Button variant="ghost" size="sm" onClick={clearFilters}><X aria-hidden="true" />清除筛选</Button>}
          <label className="plugin-market-sort">排序
            <Select value={marketSort} onChange={event => setMarketSort(event.target.value as MarketSort)} aria-label="市场排序">
              <option value="registry">市场默认</option>
              <option value="name">名称</option>
              <option value="likes">喜欢数</option>
              <option value="downloads">下载数</option>
              <option value="weekDownloads">本周下载</option>
              <option value="weekUses">本周使用</option>
            </Select>
          </label>
        </div>}
        {data === undefined ? (error
          ? <PageState heading="h2" layout="inset" kind="error" title="插件中心加载失败" detail={error}
            actions={<Button variant="outline" busy={busy === 'load'} disabled={busy !== '' && busy !== 'load'} onClick={() => {
              pageRef.current?.querySelector<HTMLButtonElement>('.ui-page-actions button')?.focus()
              void load()
            }}><RefreshCw aria-hidden="true" />{t('action.retry')}</Button>} />
          : <><p className="ui-sr-only" role="status">正在读取插件目录…</p>{skeleton()}</>) : <div className="plugin-grid">
          {view === 'installed' ? (installed.length ? installed.map(renderInstalledCard)
            : <PageState heading="h2" layout="inset" kind="empty" title={needle ? '没有匹配的插件' : '还没有安装插件'}
              detail={needle ? undefined : '可以从市场安装，或用开发者模式安装本地包。'}
              actions={<Button variant="outline" onClick={() => {
                if (needle) clearFilters()
                else setTab('discover')
                requestAnimationFrame(() => activeTab()?.focus())
              }}>{needle ? '清除筛选' : '发现插件'}</Button>} />)
            : view === 'discover' ? (registry.length ? registry.map(renderRegistryCard)
              : <PageState heading="h2" layout="inset" kind="empty" title={filtersActive ? '没有匹配的插件' : '市场暂无插件'}
                actions={filtersActive && <Button variant="outline" onClick={() => { clearFilters(); pageRef.current?.querySelector<HTMLInputElement>('.plugin-search input')?.focus() }}>清除筛选</Button>} />)
              : builtins.length ? builtins.map(renderBuiltinCard) : <PageState heading="h2" layout="inset" kind="empty" title="没有匹配的内置能力"
                actions={needle && <Button variant="outline" onClick={() => { clearFilters(); pageRef.current?.querySelector<HTMLInputElement>('.plugin-search input')?.focus() }}>清除筛选</Button>} />}
        </div>}
      </>}
    </Tabs>

    <section className="plugin-developer">
      <header><div><h2>开发者模式</h2><p>从本机目录安装未签名的插件包，用于自研与调试。安装后仍运行在同一沙箱里，但会显示“未验证”。</p></div>
        <label className="plugin-switch"><input type="checkbox" checked={data?.settings.developerPlugins === true} onChange={() => void toggleDeveloper()} disabled={busy !== ''} /><span>允许本地未签名插件</span></label>
      </header>
      {data?.settings.developerPlugins === true && <div className="plugin-developer-form">
        <label className="plugin-field"><span>插件目录<small>目录内必须有 ofm-plugin.json，并在 files 中列出全部文件</small></span>
          <input type="text" placeholder="D:\\plugins\\my-plugin" value={developerPath} onChange={event => setDeveloperPath(event.target.value)} /></label>
        <label className="plugin-check"><input type="checkbox" checked={developerAck} onChange={event => setDeveloperAck(event.target.checked)} /><span>我理解未签名插件不受市场审核与签名保护，仅安装我信任的代码。</span></label>
        <Button onClick={() => void installLocal()} disabled={busy !== '' || developerPath.trim() === '' || !developerAck}><Upload size={14} />安装本地插件</Button>
      </div>}
    </section>

    <section className="plugin-audit">
      <h2>最近操作</h2>
      {data === undefined || data.audit.length === 0 ? <p className="plugin-muted">暂无记录。</p> : <ul>{data.audit.slice().reverse().slice(0, 20).map((entry, index) =>
        <li key={`${entry.at}-${index}`}><span>{new Date(entry.at).toLocaleString()}</span><strong>{AUDIT_LABEL[entry.action] ?? entry.action}</strong><code>{entry.id}</code>{entry.version && <span>v{entry.version}</span>}{entry.enabled !== undefined && <span>{entry.enabled ? '启用' : '停用'}</span>}</li>)}</ul>}
    </section>

    {versionTarget !== undefined && <Dialog open={versionOpen} id="plugin-version-dialog"
      title={`版本管理 · ${versionTarget.name}`} className="atlas-install-dialog" busy={busy !== ''}
      restoreFocus={activeTab} onClose={() => setVersionOpen(false)}
      footer={<footer className="plugin-install-footer">
        {busy.startsWith('rollback:') && <p role="status">正在回滚并固定插件版本…</p>}
        <Button variant="ghost" onClick={() => setVersionOpen(false)} disabled={busy !== ''}>{t('action.close')}</Button>
        {managedRecord && rollbackSelection && <Button variant="primary" busy={busy.startsWith('rollback:')}
          disabled={busy !== '' && !busy.startsWith('rollback:')} onClick={() => void rollback(managedRecord)}>确认回滚</Button>}
      </footer>}>
      <div className="plugin-install-body" data-testid="plugin-version-dialog">
        {managedRecord === undefined ? <InlineNotice tone="warning" role="alert">插件已卸载，请关闭此窗口并刷新列表。</InlineNotice> : <>
          {versionError && <InlineNotice className="plugin-dialog-error" tone="error" role="alert">{versionError}</InlineNotice>}
          <section className="plugin-install-identity">
            <div className="plugin-install-mark"><Puzzle aria-hidden="true" /></div>
            <div><h3>{managedRecord.name}</h3><p><code>{managedRecord.id}</code> · 当前 v{managedRecord.version}{managedRecord.pinnedVersion ? ` · 已固定 v${managedRecord.pinnedVersion}` : ' · 未固定'}</p></div>
          </section>
          <section className="plugin-install-disclosures">
            <section><h3><Lock aria-hidden="true" />{t('px.permissions')}</h3>
              {permissionList(managedRecord).length
                ? <ul>{permissionList(managedRecord).map(row => <li key={row}>{row}</li>)}</ul>
                : <p>{t('px.noPermissions')}</p>}
            </section>
          </section>
          <div className="plugin-version-pin">
            <p>固定后将跳过插件更新。回滚会固定目标版本，保留配置、密钥和启停状态。</p>
            <Button variant="outline" onClick={() => void pinVersion(managedRecord)} busy={busy.startsWith('pin:')}
              disabled={busy !== '' && !busy.startsWith('pin:')}>{managedRecord.pinnedVersion ? '取消固定' : '固定当前版本'}</Button>
          </div>
          <section className="plugin-history">
            <h3 ref={historyHeading} tabIndex={-1}>签名版本历史</h3>
            {historyError && <InlineNotice tone="error" role="alert" actions={<Button variant="outline" onClick={() => {
              historyHeading.current?.focus()
              setHistoryAttempt(value => value + 1)
            }} disabled={busy !== ''}>重试历史</Button>}>{historyError}</InlineNotice>}
            {history === undefined && !historyError && <p className="plugin-muted" role="status">正在加载签名版本历史…</p>}
            {history !== undefined && <ul className="plugin-version-list" aria-label="签名版本历史">{history.map(candidate => <li key={candidate.version}>
              <strong>v{candidate.version}</strong>
              <span>{candidate.current ? '当前版本' : candidate.source === 'registry' ? '签名市场' : '本地记录'}{candidate.pinned ? ' · 已固定' : ''}{candidate.installable === false && !candidate.current ? ` · 不兼容或不可安装${candidate.minHost ? `（需要主机 ≥ ${candidate.minHost}）` : ''}` : ''}</span>
              {candidate.publishedAt && <small>{new Date(candidate.publishedAt).toLocaleString()}</small>}
            </li>)}</ul>}
          </section>
          {history !== undefined && (rollbackChoices.length ? <>
            <Field label="回滚版本" help="旧版本可能缺少后来发布的修复。">{field =>
              <Select {...field} value={rollbackVersion} onChange={event => { setRollbackVersion(event.target.value); setVersionError('') }} disabled={busy !== ''}>
                <option value="">请选择签名旧版本</option>
                {rollbackChoices.map(candidate => <option key={candidate.version} value={candidate.version}>{candidate.version}</option>)}
              </Select>}
            </Field>
            {rollbackSelection && <section className="plugin-install-disclosures">
              <section><h3><Lock aria-hidden="true" />v{rollbackVersion} · {t('px.permissions')}</h3>
                {permissionList(rollbackSelection).length ? <ul>{permissionList(rollbackSelection).map(row => <li key={row}>{row}</li>)}</ul> : <p>{t('px.noPermissions')}</p>}
              </section>
              <section><h3><Boxes aria-hidden="true" />{t('px.dependencies')}</h3>
                {dependencyList(rollbackSelection).length ? <ul>{dependencyList(rollbackSelection).map(row => <li key={row}>{row}</li>)}</ul> : <p>{t('px.noDependencies')}</p>}
              </section>
            </section>}
          </> : <p className="plugin-muted">签名目录中没有可回滚的兼容旧版本。</p>)}
        </>}
      </div>
    </Dialog>}

    {installTarget !== undefined && <Dialog open={installOpen} className="atlas-install-dialog"
      title={t(installTarget.installed ? 'px.update' : 'px.install')} busy={busy !== ''} onClose={() => setInstallOpen(false)}
      restoreFocus={activeTab}
      footer={<footer className="plugin-install-footer">
        {busy.startsWith('install:') && <p role="status">{t(installTarget.installed ? 'px.updating' : 'px.installing')}</p>}
        <Button variant="ghost" onClick={() => setInstallOpen(false)} disabled={busy !== ''}>{t('px.cancel')}</Button>
        <Button variant="primary" busy={busy.startsWith('install:')} disabled={!selectedInstallable || (busy !== '' && !busy.startsWith('install:'))}
          onClick={async () => {
            if (await act('/plugins/install', { id: installTarget.id, version: installVersion }, 'install:' + installTarget.id, setInstallError)) {
              setInstallOpen(false)
            }
          }}>
          <Download aria-hidden="true" />{t(installTarget.installed ? 'px.updateConfirm' : 'px.installConfirm')}
        </Button>
      </footer>}>
      <div className="plugin-install-body">
        {installError && <InlineNotice className="plugin-dialog-error" tone="error" role="alert">{installError}</InlineNotice>}
        <section className="plugin-install-identity">
          <div className="plugin-install-mark"><Puzzle aria-hidden="true" /></div>
          <div><p>{t(installTarget.verified === true ? 'px.installSource' : 'px.installSourceUnknown')} · {KIND_LABEL[kindOf(installTarget)]}</p><h3>{installTarget.name}</h3>
            <p><code>{installTarget.id}</code> · {installTarget.author || t('px.unknownAuthor')}</p></div>
          {installTarget.cover !== undefined && <img className="plugin-modal-cover" src={`/api/management/plugins/cover?id=${encodeURIComponent(installTarget.id)}`} alt="" />}
        </section>
        {installTarget.summary && <p className="plugin-install-summary">{installTarget.summary}</p>}
        {installChoices.length > 0 && <section className="plugin-install-version">
          <Field label={t('px.installVersion')} help={t('px.installHelp')}>{field =>
            <Select {...field} value={installVersion} onChange={event => { setInstallVersion(event.target.value); setInstallError('') }} disabled={busy !== ''}>
              {installChoices.map(candidate => <option value={candidate.version} key={candidate.version} disabled={candidate.installable !== true}>
                {candidate.version}{candidate.version === installTarget.version ? '（最新）' : ''}{candidate.installable !== true ? '（不兼容或兼容性未知）' : ''}
              </option>)}
            </Select>}
          </Field>
          <div className="plugin-install-facts">
            <Status tone={selectedInstallable ? 'success' : 'warning'}>{selectedInstallable ? '所选版本与当前主机兼容' : '所选版本不兼容或兼容性未知'}</Status>
            {installTarget.installedVersion && <span>已安装 v{installTarget.installedVersion}</span>}
            {installTarget.pinnedVersion && <span>已固定 v{installTarget.pinnedVersion}</span>}
            {installSelection?.apiVersion && <span>插件 API {installSelection?.apiVersion}</span>}
            {installSelection?.minHost && <span>主程序 ≥ {installSelection?.minHost}</span>}
          </div>
        </section>}
        <div className="plugin-install-disclosures">
          <section><h3><Lock aria-hidden="true" />{t('px.permissions')}</h3>
            {permissionList(installDisclosure).length ? <ul>{permissionList(installDisclosure).map(row => <li key={row}>{row}</li>)}</ul>
              : <p>{t('px.noPermissions')}</p>}
          </section>
          <section><h3><Boxes aria-hidden="true" />{t('px.dependencies')}</h3>
            {dependencyList(installDisclosure).length ? <ul>{dependencyList(installDisclosure).map(row => <li key={row}>{row}</li>)}</ul>
              : <p>{t('px.noDependencies')}</p>}
          </section>
          <section><h3><ShieldCheck aria-hidden="true" />{t('px.installPolicy')}</h3><p>{t('px.installVerification')}</p></section>
        </div>
        {(installTarget.tags ?? []).length > 0 && <div className="plugin-meta">{(installTarget.tags ?? []).map(tag => <span className="plugin-tag" key={tag}>{tag}</span>)}</div>}
        <div className="plugin-install-facts">
          {installTarget.license && <span>{installTarget.license}</span>}
          {typeof installTarget.publishedAt === 'string' && installTarget.publishedAt !== '' && <span>发布于 {new Date(installTarget.publishedAt).toLocaleDateString()}</span>}
          {(installTarget.models?.length ?? 0) > 0 && <span>{installTarget.models?.length} 个模型</span>}
          {installTarget.pages.length > 0 && <span>{installTarget.pages.length} 个页面</span>}
        </div>
        {(installTarget.models ?? []).length > 0 && <div className="plugin-models">
          {installTarget.models?.slice(0, 12).map(model => <span className="plugin-model" key={model.id} title={model.id}>{model.name ?? model.id}</span>)}
          {(installTarget.models?.length ?? 0) > 12 && <span className="plugin-muted">+{installTarget.models!.length - 12}</span>}
        </div>}
        {(installTarget.changelog ?? []).length > 0 && <div className="plugin-changelog">
          <h3>{t('px.releaseNotes')}</h3><ul>{installTarget.changelog?.map((row, index) => <li key={index} className={index === 0 ? 'latest' : ''}>{row}</li>)}</ul>
        </div>}
        {(installTarget.homepage || installTarget.repository || installTarget.sourceUrl) && <div className="plugin-actions">
          {installTarget.sourceUrl && <Button asChild variant="ghost" size="sm"><a href={installTarget.sourceUrl} target="_blank" rel="noopener noreferrer">{t('px.sourceCode')}<ExternalLink aria-hidden="true" /></a></Button>}
          {installTarget.homepage && <Button asChild variant="ghost" size="sm"><a href={installTarget.homepage} target="_blank" rel="noopener noreferrer">{t('px.homepage')}<ExternalLink aria-hidden="true" /></a></Button>}
          {installTarget.repository && <Button asChild variant="ghost" size="sm"><a href={installTarget.repository} target="_blank" rel="noopener noreferrer">{t('px.repository')}<ExternalLink aria-hidden="true" /></a></Button>}
        </div>}
      </div>
    </Dialog>}
  </section>
}
