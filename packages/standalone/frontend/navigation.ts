import { Activity, Boxes, Cable, Coffee, Globe, Handshake, Image, LayoutDashboard, LibraryBig, Monitor,
  Network, PanelsTopLeft, Puzzle, Route, RotateCw, Settings2, ShieldCheck, Terminal, Wrench } from 'lucide-react'
import { t } from './i18n.mjs'
import { hasDesktopBridge } from './desktop-update'
import type { Page, PluginPage } from './types'
import type { LucideIcon } from 'lucide-react'

type SpaceId = 'observe' | 'connect' | 'catalog' | 'extensions' | 'system'
type Definition = {
  id: Page; key: string; icon: LucideIcon; desktop?: boolean
  permission?: string; operation?: string
}
type Space = { id: SpaceId; key: string; icon: LucideIcon; items: Definition[] }

export const FEEDBACK_ENABLED = false
const feedback: Definition[] = FEEDBACK_ENABLED ? [{ id: 'feedback', key: 'nav.feedback', icon: Activity, permission: '/feedback' }] : []

// 链接、命令和白名单共用这份清单。permission 只匹配整页入口的权限失败。
const CORE_NAVIGATION: Space[] = [
  { id: 'observe', key: 'atlas.observe', icon: Activity, items: [
    { id: 'overview', key: 'nav.overview', icon: LayoutDashboard },
    { id: 'usage', key: 'nav.usage', icon: Activity },
    { id: 'agents', key: 'nav.agents', icon: Monitor, permission: '/workbench' },
  ] },
  { id: 'connect', key: 'atlas.connect', icon: Cable, items: [
    { id: 'native', key: 'atlas.native', icon: ShieldCheck, permission: '/native/rpc', operation: 'channels.list' },
    { id: 'channels', key: 'nav.channels', icon: Network },
    { id: 'providers', key: 'nav.providers', icon: PanelsTopLeft, permission: '/providers' },
    { id: 'routing', key: 'nav.routing', icon: Route, permission: '/routing' },
    { id: 'eac', key: 'nav.eac', icon: Handshake },
    { id: 'connection', key: 'nav.connection', icon: Cable },
  ] },
  { id: 'catalog', key: 'atlas.catalog', icon: Boxes, items: [
    { id: 'models', key: 'nav.models', icon: Boxes },
    { id: 'library', key: 'nav.library', icon: LibraryBig, permission: '/library' },
    { id: 'workspace', key: 'nav.workbench', icon: PanelsTopLeft, permission: '/engine/optional' },
  ] },
  { id: 'extensions', key: 'atlas.extensions', icon: Puzzle, items: [
    { id: 'plugins', key: 'nav.plugins', icon: Puzzle, permission: '/plugins' },
  ] },
  { id: 'system', key: 'atlas.system', icon: Settings2, items: [
    { id: 'settings', key: 'nav.settings', icon: Settings2 },
    { id: 'updates', key: 'nav.updates', icon: RotateCw, desktop: true, permission: '/desktop-update' },
    ...feedback,
    { id: 'sponsor', key: 'nav.sponsor', icon: Coffee },
  ] },
]

const pageIcons: Record<string, LucideIcon> = { puzzle: Puzzle, sparkles: Puzzle, chart: Activity, tool: Wrench,
  image: Image, globe: Globe, terminal: Terminal, book: LibraryBig, palette: PanelsTopLeft, activity: Activity, boxes: Boxes, route: Route }

const corePages = CORE_NAVIGATION.flatMap(space => space.items)
const coreIds = new Set(corePages.map(item => item.id))

export function navigationFor(pluginPages: PluginPage[] = [], desktop = hasDesktopBridge()) {
  const seen = new Set(coreIds)
  const plugins = pluginPages.filter(page => {
    if (!page.id || seen.has(page.id)) return false
    seen.add(page.id)
    return true
  }).map(page => ({ id: page.id, name: page.title.trim() || t('nav.pluginPage'), icon: pageIcons[page.icon] ?? Puzzle }))
  return CORE_NAVIGATION.map(space => ({
    id: space.id, name: t(space.key), icon: space.icon,
    items: [...space.items.filter(item => !item.desktop || desktop).map(item => ({
      id: item.id, name: t(item.key), icon: item.icon,
    })), ...(space.id === 'extensions' ? plugins : [])],
  }))
}

export type Navigation = ReturnType<typeof navigationFor>
export type NavSpace = Navigation[number]

export function pageIdsFor(navigation: Navigation): Page[] {
  return navigation.flatMap(space => space.items.map(item => item.id))
}

export function isCorePage(page: Page) { return coreIds.has(page) }

export function permissionMatches(page: Page, path: string, method: string, operation?: string) {
  const item = corePages.find(entry => entry.id === page)
  return item?.permission === path && (item.operation ? method === 'POST' && operation === item.operation : method === 'GET')
}

export function routeSpace(navigation: Navigation, page: Page) {
  return navigation.find(space => space.items.some(item => item.id === page)) ?? navigation[0]
}

export function pageLabel(navigation: Navigation, page: Page) {
  return routeSpace(navigation, page).items.find(item => item.id === page)?.name ?? t('nav.overview')
}

export function pageHref(page: Page) {
  return '#/' + encodeURIComponent(page).replace(/%3A/g, ':')
}

export function hashPage(hash: string): Page | undefined {
  if (!hash.startsWith('#/')) return undefined
  try { return decodeURIComponent(hash.slice(2)) || undefined } catch { return undefined }
}
