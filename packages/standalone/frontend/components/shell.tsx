import { ChevronRight, Languages, LogOut, Menu, Moon, Search, Settings2, Sun, Waves } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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

export function AppShell({ page, summary, navigation, service, children, onNavigate, onDisclaimer, onLogout, onRefresh, onCopy }: {
  page: Page; summary: Summary; navigation: Navigation; service: ServiceState; children: ReactNode
  onNavigate: ChoosePage; onDisclaimer(restoreFocus?: () => HTMLElement | null): void; onLogout(): Promise<void>; onRefresh(): void; onCopy(): void
}) {
  const current = routeSpace(navigation, page)
  const [browsing, setBrowsing] = useState<{ from: Page; space: NavSpace['id'] }>()
  const [drawer, setDrawer] = useState(false), [drawerSpace, setDrawerSpace] = useState(current.id)
  const [palette, setPalette] = useState(false)
  const [preferences, setPreferences] = useState(false)
  const [compact, setCompact] = useState(() => matchMedia('(max-width: 719px)').matches)
  const [loggingOut, setLoggingOut] = useState(false)
  const menuRef = useRef<HTMLButtonElement>(null)
  const commandRef = useRef<HTMLButtonElement>(null)
  const preferencesRef = useRef<HTMLButtonElement>(null)
  const signOut = () => {
    setLoggingOut(true)
    void onLogout().finally(() => setLoggingOut(false))
  }
  const desktopSpace = browsing?.from === page ? navigation.find(space => space.id === browsing.space) ?? current : current
  const choosePage: ChoosePage = next => { setBrowsing(undefined); onNavigate(next) }
  const activeDrawerSpace = navigation.find(space => space.id === drawerSpace) ?? current
  const closeDrawer = () => setDrawer(false)
  const navigationFocus = () => menuRef.current?.getClientRects().length
    ? menuRef.current : document.querySelector<HTMLElement>('.atlas-home')
  const openDisclaimerFromDrawer = () => { closeDrawer(); onDisclaimer(navigationFocus) }
  const openDrawer = () => { setDrawerSpace(current.id); setDrawer(true) }
  const drawerChoose: ChoosePage = next => { closeDrawer(); choosePage(next) }
  const serviceLabel = service === 'online' ? t('nav.serviceOnline') : service === 'paused' ? t('nav.paused') : t('atlas.state.' + service)

  useEffect(() => {
    const media = window.matchMedia('(max-width: 719px)')
    const sync = () => { setCompact(media.matches); if (!media.matches) setPreferences(false) }
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1200px)')
    const closeDesktopDrawer = () => { if (media.matches) setDrawer(false) }
    media.addEventListener('change', closeDesktopDrawer)
    return () => media.removeEventListener('change', closeDesktopDrawer)
  }, [])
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

  return <div id="app" className="app-shell">
    <SkipLink />
    <aside className="atlas-rail">
      <a className="atlas-home" href={pageHref('overview')} aria-label={t('nav.home')}
        onClick={event => follow(event, 'overview', choosePage)}><BrandMark /></a>
      <Rail navigation={navigation} current={desktopSpace} onSelect={space => setBrowsing({ from: page, space: space.id })} />
    </aside>
    <aside className="atlas-context">
      <div className="atlas-context-brand"><strong>Our Free Model</strong><span>{t('nav.subtitle')}</span></div>
      <nav aria-label={t('atlas.pages')} className="atlas-context-nav">
        <p className="atlas-context-title">{desktopSpace.name}</p>
        <ContextLinks space={desktopSpace} page={page} models={summary.catalog.length} onChoose={choosePage} desktop />
        {desktopSpace.id === 'system' && <DisclaimerLink onClick={() => onDisclaimer()} />}
      </nav>
      <div className="atlas-foot-version"><span>{t('atlas.localConsole')}</span><code>v{summary.version}</code></div>
    </aside>
    <div className="atlas-workspace">
      <header className="topbar atlas-topbar">
        <div className="atlas-location">
          <Button ref={menuRef} variant="ghost" size="icon" className="atlas-menu-button" aria-label={t('atlas.openNavigation')}
            aria-expanded={drawer} aria-controls="atlas-navigation-dialog" onClick={openDrawer}><Menu aria-hidden="true" /></Button>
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
            <Button ref={commandRef} variant="ghost" className="atlas-search-button" aria-label={t('atlas.openCommands')}
              aria-keyshortcuts="Control+K Meta+K" aria-haspopup="dialog" onClick={() => setPalette(true)}>
              <Search aria-hidden="true" /><span aria-hidden="true">{t('atlas.tool.search')}</span><Kbd aria-hidden="true">{commandShortcut()}</Kbd>
            </Button>
          </Tooltip>
          {compact ? <Button ref={preferencesRef} variant="ghost" size="icon" aria-label={t('atlas.moreTools')}
            aria-expanded={preferences} aria-haspopup="dialog" onClick={() => setPreferences(true)}><Settings2 aria-hidden="true" /></Button>
            : <Preferences loggingOut={loggingOut} onLogout={signOut} />}
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>{children}</main>
    </div>
    <Drawer id="atlas-navigation-dialog" title={t('atlas.navigation')} open={drawer} onClose={closeDrawer}
      restoreFocus={navigationFocus}>
      <div className="atlas-drawer-tablet">
        <Rail navigation={navigation} current={activeDrawerSpace} onSelect={space => setDrawerSpace(space.id)} />
        <nav className="atlas-drawer-context" aria-label={t('atlas.pages')}>
          <p className="atlas-context-title">{activeDrawerSpace.name}</p>
          <ContextLinks space={activeDrawerSpace} page={page} models={summary.catalog.length} onChoose={drawerChoose} />
          {activeDrawerSpace.id === 'system' && <DisclaimerLink onClick={openDisclaimerFromDrawer} />}
        </nav>
      </div>
      <nav className="atlas-drawer-compact" aria-label={t('atlas.spaces')}>{navigation.map(space => {
        const expanded = space.id === drawerSpace
        return <div key={space.id} className="atlas-compact-space">
          <Button variant="ghost" className="atlas-compact-button" aria-expanded={expanded}
            aria-controls={`atlas-compact-${space.id}`} onClick={() => setDrawerSpace(space.id)}>
            <space.icon aria-hidden="true" /><span>{space.name}</span><ChevronRight aria-hidden="true" />
          </Button>
          <div id={`atlas-compact-${space.id}`} hidden={!expanded}>
            <ContextLinks space={space} page={page} models={summary.catalog.length} onChoose={drawerChoose} />
            {space.id === 'system' && <DisclaimerLink onClick={openDisclaimerFromDrawer} />}
          </div>
        </div>
      })}</nav>
      <footer className="atlas-foot-version"><span>{t('atlas.localConsole')}</span><code>v{summary.version}</code></footer>
    </Drawer>
    {compact && <Dialog open={preferences} onClose={() => setPreferences(false)} title={t('atlas.consoleTools')}
      className="atlas-preferences-dialog" busy={loggingOut} restoreFocus={() => preferencesRef.current}>
      <Preferences sheet loggingOut={loggingOut} onLogout={signOut} />
    </Dialog>}
    <CommandPalette navigation={navigation} open={palette} onClose={() => setPalette(false)}
      onNavigate={choosePage} onRefresh={onRefresh} onCopy={onCopy} restoreFocus={() => commandRef.current} />
  </div>
}
