import { Bell, ChevronRight, Languages, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Settings2, Sun, Waves } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { t, getLocale, switchLocale } from '../i18n.mjs'
import { pageHref, pageLabel, routeSpace } from '../navigation'
import type { Navigation, NavSpace } from '../navigation'
import type { Page, Summary } from '../types'
import { useMotionSetting } from '../motion/hooks'
import { Button, Kbd, Status, Switch, Tooltip } from './ui'
import { Dialog, Drawer } from './dialog'
import { CommandPalette, commandShortcut } from './command-palette'

export type ServiceState = 'online' | 'paused' | 'offline' | 'local' | 'remote' | 'unreachable'

export function BrandMark() {
  return <span className="atlas-mark" aria-hidden="true">OFM</span>
}

export function SkipLink() {
  return <a className="atlas-skip" href="#main-content" onClick={event => {
    event.preventDefault()
    document.getElementById('main-content')?.focus()
  }}>{t('atlas.skip')}</a>
}

function Preferences({ sheet, loggingOut, onLogout }: { sheet?: boolean; loggingOut: boolean; onLogout(): void }) {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme)
  const [motion, setMotion] = useMotionSetting()
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const sync = () => setTheme(document.documentElement.dataset.theme)
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  const themeLabel = theme === 'dark' ? t('nav.themeLight') : t('nav.themeDark')
  const language = getLocale() === 'zh' ? 'en' : 'zh'
  const languageLabel = t(language === 'en' ? 'nav.switchToEnglish' : 'nav.switchToChinese')
  const motionLabel = t(motion ? 'motion.disable' : 'motion.enable')
  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    document.documentElement.dataset.themeSource = 'user'
    try { localStorage.setItem('ofm-theme', next) } catch { /* 当前页面仍可切换。 */ }
    setTheme(next)
  }
  const ThemeIcon = theme === 'dark' ? Sun : Moon
  if (sheet) return <div className="atlas-preference-list">
    <Button variant="ghost" className="theme-toggle" onClick={toggleTheme}><ThemeIcon aria-hidden="true" />{themeLabel}</Button>
    <Button variant="ghost" className="lang-toggle" onClick={() => switchLocale(language)}><Languages aria-hidden="true" />{languageLabel}</Button>
    <div className="atlas-preference-row"><Waves aria-hidden="true" /><label htmlFor="atlas-motion-switch">{t('atlas.tool.motion')}</label>
      <Switch id="atlas-motion-switch" data-testid="motion-toggle" checked={motion} onCheckedChange={setMotion} /></div>
    <Button variant="ghost" busy={loggingOut} onClick={onLogout}><LogOut aria-hidden="true" />{t('nav.logout')}</Button>
  </div>
  return <div className="atlas-tool-set">
    <Tooltip tip={themeLabel} placement="below"><Button variant="ghost" size="icon" className="theme-toggle" aria-label={themeLabel}
      onClick={toggleTheme}><ThemeIcon aria-hidden="true" /></Button></Tooltip>
    <Tooltip tip={languageLabel} placement="below"><Button variant="ghost" size="icon" className="lang-toggle"
      aria-label={languageLabel} onClick={() => switchLocale(language)}><Languages aria-hidden="true" /></Button></Tooltip>
    <Tooltip tip={motionLabel} placement="below"><Button variant="ghost" size="icon" aria-label={motionLabel}
      aria-pressed={motion} data-testid="motion-toggle" onClick={() => setMotion(!motion)}><Waves aria-hidden="true" /></Button></Tooltip>
    <Tooltip tip={t('nav.logout')} placement="below"><Button variant="ghost" size="icon" aria-label={t('nav.logout')}
      busy={loggingOut} onClick={onLogout}><LogOut aria-hidden="true" /></Button></Tooltip>
  </div>
}

type ChoosePage = (page: Page) => void

function follow(event: MouseEvent<HTMLAnchorElement>, id: Page, choose: ChoosePage) {
  if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  choose(id)
}

function Rail({ navigation, current, onSelect }: { navigation: Navigation; current: NavSpace; onSelect(space: NavSpace): void }) {
  return <nav className="atlas-rail-nav" aria-label={t('atlas.spaces')}>{navigation.map(space =>
    <Button key={space.id} variant="ghost" className="atlas-space-button" data-space={space.id} aria-pressed={space.id === current.id}
      onClick={() => onSelect(space)}><space.icon aria-hidden="true" /><span>{space.name}</span></Button>)}</nav>
}

type ShellNotifications = { title: string; empty: string; messages: readonly string[] }

function ContextLinks({ space, page, models, onChoose, desktop }: {
  space: NavSpace; page: Page; models?: number; onChoose: ChoosePage; desktop?: boolean
}) {
  return <ul className="atlas-context-links">{space.items.map(item => <li key={item.id}>
    <a className={`console-nav-item${item.id === 'sponsor' ? ' ofm-sponsor-nav' : ''}`}
      id={item.id === 'sponsor' && desktop ? 'ofm-sponsor-menu-desktop' : undefined}
      href={pageHref(item.id)} data-page={item.id} aria-current={page === item.id ? 'page' : undefined}
      onClick={event => follow(event, item.id, onChoose)}>
      <item.icon aria-hidden="true" /><span>{item.name}</span>
      {item.id === 'models' && models !== undefined && <span className="atlas-nav-count" aria-hidden="true">{models.toLocaleString()}</span>}
    </a>
  </li>)}</ul>
}

function DisclaimerLink({ onClick }: { onClick(): void }) {
  return <Button variant="ghost" className="atlas-disclaimer-link" onClick={onClick}>{t('nav.disclaimer')}</Button>
}

export function AppShell({ page, summary, navigation, service, notifications, children, onNavigate, onDisclaimer, onLogout, onRefresh, onCopy }: {
  page: Page; summary: Summary; navigation: Navigation; service: ServiceState; children: ReactNode
  notifications?: ShellNotifications
  onNavigate: ChoosePage; onDisclaimer(restoreFocus?: () => HTMLElement | null): void; onLogout(): Promise<void>; onRefresh(): void; onCopy(): void
}) {
  const current = routeSpace(navigation, page)
  const [browsing, setBrowsing] = useState<{ from: Page; space: NavSpace['id'] }>()
  const [contextExpanded, setContextExpanded] = useState(true)
  const [drawer, setDrawer] = useState(false)
  const [drawerBrowse, setDrawerBrowse] = useState<{ from: Page; space: NavSpace['id'] }>()
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [palette, setPalette] = useState(false)
  const [preferences, setPreferences] = useState(false)
  const [compact, setCompact] = useState(() => matchMedia('(max-width: 719px)').matches)
  const [loggingOut, setLoggingOut] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  const routeFocus = useRef<Page | null>(null)
  const menuRef = useRef<HTMLButtonElement>(null)
  const contextRef = useRef<HTMLButtonElement>(null)
  const drawerFocus = useRef<HTMLElement | null>(null)
  const noticeRef = useRef<HTMLButtonElement>(null)
  const commandRef = useRef<HTMLButtonElement>(null)
  const preferencesRef = useRef<HTMLButtonElement>(null)
  const signOut = () => {
    setLoggingOut(true)
    void onLogout().finally(() => setLoggingOut(false))
  }
  const desktopSpace = browsing?.from === page ? navigation.find(space => space.id === browsing.space) ?? current : current
  const choosePage: ChoosePage = next => {
    setBrowsing(undefined)
    routeFocus.current = next === page ? null : next
    onNavigate(next)
  }
  const drawerSpace = drawerBrowse?.from === page ? drawerBrowse.space : current.id
  const browseDrawer = (space: NavSpace['id']) => setDrawerBrowse({ from: page, space })
  const activeDrawerSpace = navigation.find(space => space.id === drawerSpace) ?? current
  const closeDrawer = () => setDrawer(false)
  const navigationFocus = () => menuRef.current?.getClientRects().length ? menuRef.current : contextRef.current
  const openDisclaimerFromDrawer = () => { closeDrawer(); onDisclaimer(navigationFocus) }
  const openDrawer = () => { drawerFocus.current = null; setDrawer(true) }
  const drawerChoose: ChoosePage = next => { closeDrawer(); choosePage(next) }
  const updates = navigation.flatMap(space => space.items).find(item => item.id === 'updates')
  const ContextIcon = contextExpanded ? PanelLeftClose : PanelLeftOpen
  const serviceLabel = service === 'online' ? t('nav.serviceOnline') : service === 'paused' ? t('nav.paused') : t('atlas.state.' + service)

  useEffect(() => {
    const media = window.matchMedia('(max-width: 719px)')
    const sync = () => { setCompact(media.matches); if (!media.matches) setPreferences(false) }
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1200px)')
    const closeDesktopDrawer = () => { if (media.matches) setDrawer(false) }
    media.addEventListener('change', closeDesktopDrawer)
    return () => media.removeEventListener('change', closeDesktopDrawer)
  }, [])
  useLayoutEffect(() => {
    const previous = drawerFocus.current
    if (!drawer || !previous || previous.getClientRects().length) return
    const layout = document.querySelector(compact ? '.atlas-drawer-compact' : '.atlas-drawer-tablet')
    const next = [...(layout?.querySelectorAll<HTMLElement>('[data-space], [data-page], .atlas-disclaimer-link') ?? [])].find(control =>
      previous.dataset.page ? control.dataset.page === previous.dataset.page
        : previous.dataset.space ? control.dataset.space === previous.dataset.space
          : control.matches('.atlas-disclaimer-link'))
    const dialog = layout?.closest('dialog')
    if (dialog?.open) {
      const target = next?.getClientRects().length ? next : dialog.querySelector<HTMLElement>('[data-initial-focus]')
      target?.focus()
    }
  }, [compact, drawer])
  useLayoutEffect(() => {
    const main = mainRef.current
    if (routeFocus.current !== page || !main) return
    let frame = 0
    const cleanup = () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('pointerdown', stop, true)
      window.removeEventListener('keydown', stop, true)
    }
    const stop = () => {
      routeFocus.current = null
      cleanup()
    }
    const moveFocus = () => {
      const heading = [...main.querySelectorAll<HTMLElement>('h1')].find(node =>
        !node.closest('[hidden], [inert], .page-stage-loading') && node.getClientRects().length)
      if (!heading) return
      stop()
      heading.tabIndex = -1
      heading.focus()
    }
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(moveFocus)
    }
    // Lazy pages may only add their real heading after the shell and history have changed.
    const observer = new MutationObserver(schedule)
    observer.observe(main, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'inert'] })
    window.addEventListener('pointerdown', stop, true)
    window.addEventListener('keydown', stop, true)
    schedule()
    return cleanup
  }, [page])
  useEffect(() => {
    const openCommands = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.shiftKey
        || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k'
        || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return
      event.preventDefault()
      setPalette(true)
    }
    window.addEventListener('keydown', openCommands)
    return () => window.removeEventListener('keydown', openCommands)
  }, [])

  return <div id="app" className="app-shell" data-page={page} data-context-collapsed={!contextExpanded || undefined}>
    <SkipLink />
    <aside className="atlas-rail">
      <a className="atlas-home" href={pageHref('overview')} aria-label={t('nav.home')}
        onClick={event => follow(event, 'overview', choosePage)}><BrandMark /></a>
      <Rail navigation={navigation} current={desktopSpace} onSelect={space => { setBrowsing({ from: page, space: space.id }); setContextExpanded(true) }} />
    </aside>
    <aside id="atlas-desktop-context" className="atlas-context" hidden={!contextExpanded}>
      <div className="atlas-context-brand"><strong>Our Free Model</strong><span>{t('nav.subtitle')}</span></div>
      <nav aria-label={t('atlas.pages')} className="atlas-context-nav">
        <p className="atlas-context-title">{desktopSpace.name}</p>
        <ContextLinks space={desktopSpace} page={page} models={summary.catalog.length} onChoose={choosePage} desktop />
        {desktopSpace.id === 'system' && <DisclaimerLink onClick={() => onDisclaimer()} />}
      </nav>
      <div className="atlas-foot-version"><span>{t('atlas.localConsole')}</span><code>v{summary.version}</code></div>
    </aside>
    <div className="atlas-workspace">
      <header className="topbar atlas-topbar"><div className="atlas-topbar-inner">
          <div className="atlas-location">
            <Button ref={contextRef} id="atlas-context-trigger" variant="ghost" size="icon" className="atlas-context-button" aria-label={t('atlas.pages')}
              aria-expanded={contextExpanded} aria-controls="atlas-desktop-context" onClick={() => setContextExpanded(value => !value)}>
              <ContextIcon aria-hidden="true" />
            </Button>
            <Button ref={menuRef} id="atlas-navigation-trigger" variant="ghost" size="icon" className="atlas-menu-button" aria-label={t('atlas.openNavigation')}
              aria-expanded={drawer} aria-haspopup="dialog" aria-controls="atlas-navigation-dialog" onClick={openDrawer}><Menu aria-hidden="true" /></Button>
            <span className="atlas-compact-brand"><BrandMark /></span>
            <div className="atlas-breadcrumb" role="group" aria-label={t('atlas.currentPage')}>
              <span>{current.name}</span><ChevronRight aria-hidden="true" /><strong>{pageLabel(navigation, page)}</strong>
            </div>
          </div>
          <div className="atlas-service" data-testid="service-status">
            <Status tone={service === 'online' ? 'success' : service === 'paused' || service === 'offline' ? 'warning' : 'error'}>{serviceLabel}</Status>
          </div>
          <div className="atlas-tools" role="group" aria-label={t('atlas.consoleTools')}>
            <Tooltip tip={t.format('atlas.commandHint', { shortcut: commandShortcut() })} placement="below">
              <Button ref={commandRef} id="atlas-command-trigger" variant="ghost" className="atlas-search-button" aria-label={t('atlas.openCommands')}
                aria-keyshortcuts="Control+K Meta+K" aria-haspopup="dialog" onClick={() => setPalette(true)}>
                <Search aria-hidden="true" /><span aria-hidden="true">{t('atlas.tool.search')}</span><Kbd aria-hidden="true">{commandShortcut()}</Kbd>
              </Button>
            </Tooltip>
            {notifications && !compact && <Tooltip tip={notifications.title} placement="below">
              <Button ref={noticeRef} id="atlas-notifications-trigger" variant="ghost" size="icon" aria-label={notifications.title}
                aria-expanded={noticeOpen} aria-controls="atlas-notifications-dialog" aria-haspopup="dialog" onClick={() => setNoticeOpen(true)}>
                <Bell aria-hidden="true" />
              </Button>
            </Tooltip>}
            {updates && !compact && <Tooltip tip={updates.name} placement="below">
              <Button variant="ghost" size="icon" aria-label={updates.name} onClick={() => choosePage(updates.id)}>
                <updates.icon aria-hidden="true" />
              </Button>
            </Tooltip>}
            {compact ? <Button ref={preferencesRef} id="atlas-preferences-trigger" variant="ghost" size="icon" aria-label={t('atlas.moreTools')}
              aria-expanded={preferences} aria-haspopup="dialog" onClick={() => setPreferences(true)}><Settings2 aria-hidden="true" /></Button>
              : <Preferences loggingOut={loggingOut} onLogout={signOut} />}
          </div>
      </div></header>
      <main ref={mainRef} id="main-content" tabIndex={-1}>{children}</main>
    </div>
    <Drawer id="atlas-navigation-dialog" title={t('atlas.navigation')} open={drawer} onClose={closeDrawer}
      restoreFocus={navigationFocus}
      footer={<footer className="atlas-foot-version"><span>{t('atlas.localConsole')}</span><code>v{summary.version}</code></footer>}>
      <div className="atlas-drawer-layout" onFocusCapture={event => { drawerFocus.current = event.target }}>
        <div className="atlas-drawer-tablet">
          <Rail navigation={navigation} current={activeDrawerSpace} onSelect={space => browseDrawer(space.id)} />
          <nav className="atlas-drawer-context" aria-label={t('atlas.pages')}>
            <p className="atlas-context-title">{activeDrawerSpace.name}</p>
            <ContextLinks space={activeDrawerSpace} page={page} models={summary.catalog.length} onChoose={drawerChoose} />
            {activeDrawerSpace.id === 'system' && <DisclaimerLink onClick={openDisclaimerFromDrawer} />}
          </nav>
        </div>
        <nav className="atlas-drawer-compact" aria-label={t('atlas.spaces')}>{navigation.map(space => {
          const expanded = space.id === drawerSpace
          return <div key={space.id} className="atlas-compact-space">
            <Button variant="ghost" className="atlas-compact-button" data-space={space.id} aria-expanded={expanded}
              aria-controls={`atlas-compact-${space.id}`} onClick={() => browseDrawer(space.id)}>
              <space.icon aria-hidden="true" /><span>{space.name}</span><ChevronRight aria-hidden="true" />
            </Button>
            <div id={`atlas-compact-${space.id}`} hidden={!expanded}>
              <ContextLinks space={space} page={page} models={summary.catalog.length} onChoose={drawerChoose} />
              {space.id === 'system' && <DisclaimerLink onClick={openDisclaimerFromDrawer} />}
            </div>
          </div>
        })}</nav>
      </div>
    </Drawer>
    <Dialog open={preferences && compact} onClose={() => setPreferences(false)} title={t('atlas.consoleTools')}
      className="atlas-preferences-dialog" busy={loggingOut} restoreFocus={() => preferencesRef.current ?? commandRef.current}>
      {compact && <Preferences sheet loggingOut={loggingOut} onLogout={signOut} />}
      {compact && notifications && <Button variant="ghost" className="atlas-preferences-action"
        onClick={() => { setPreferences(false); setNoticeOpen(true) }}><Bell aria-hidden="true" />{notifications.title}</Button>}
      {compact && updates && <Button variant="ghost" className="atlas-preferences-action"
        onClick={() => { setPreferences(false); choosePage(updates.id) }}><updates.icon aria-hidden="true" />{updates.name}</Button>}
    </Dialog>
    {notifications && <Dialog open={noticeOpen} onClose={() => setNoticeOpen(false)} title={notifications.title}
      id="atlas-notifications-dialog" className="atlas-notifications-dialog" restoreFocus={() => noticeRef.current ?? preferencesRef.current}>
      <div className="atlas-notifications-body">
        {notifications.messages.length ? <ul>{notifications.messages.map((message, index) => <li key={index}>{message}</li>)}</ul>
          : <p>{notifications.empty}</p>}
        {updates && <Button variant="ghost" onClick={() => { setNoticeOpen(false); choosePage(updates.id) }}>
          <updates.icon aria-hidden="true" />{updates.name}
        </Button>}
      </div>
    </Dialog>}
    <CommandPalette navigation={navigation} open={palette} onClose={() => setPalette(false)}
      onNavigate={choosePage} onRefresh={onRefresh} onCopy={onCopy} restoreFocus={() => commandRef.current} />
  </div>
}
