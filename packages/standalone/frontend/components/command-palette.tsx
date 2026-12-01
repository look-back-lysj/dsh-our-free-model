import { ArrowDown, ArrowUp, Cable, RefreshCw, Search, SearchX, X } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { t } from '../i18n.mjs'
import type { Navigation } from '../navigation'
import type { Page } from '../types'
import { Dialog } from './dialog'
import { Button, Input, Kbd } from './ui'

type Command = { id: string; label: string; group: string; icon: LucideIcon; run(): void }

export function commandShortcut() {
  return /Mac|iPhone|iPad/i.test(navigator.platform) ? '⌘ K' : 'Ctrl + K'
}

export function CommandPalette({ navigation, open, onClose, onNavigate, onRefresh, onCopy, restoreFocus }: {
  navigation: Navigation; open: boolean; onClose(): void; onNavigate(page: Page): void
  onRefresh(): void; onCopy(): void; restoreFocus(): HTMLElement | null
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState<string>()
  const composing = useRef(false)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const followSelection = useRef(false)
  const id = useId()
  const commands: Command[] = navigation.flatMap(space => space.items.map(item => ({
    id: item.id, label: item.name, group: space.name, icon: item.icon, run: () => onNavigate(item.id),
  })))
  commands.push(
    { id: '#refresh', label: t('atlas.refresh'), group: t('atlas.actions'), icon: RefreshCw, run: onRefresh },
    { id: '#copy', label: t('atlas.copyEndpoint'), group: t('atlas.actions'), icon: Cable, run: onCopy },
  )
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const results = commands.filter(item => terms.every(term => `${item.label} ${item.group} ${item.id}`.toLocaleLowerCase().includes(term)))
  const groups = new Map<string, { item: Command; index: number }[]>()
  results.forEach((item, index) => {
    const group = groups.get(item.group) ?? []
    group.push({ item, index }); groups.set(item.group, group)
  })
  const index = Math.max(0, results.findIndex(item => item.id === active))
  const activeId = results.length ? `${id}-result-${index}` : undefined
  function setSearch(value: string) {
    setQuery(value)
    setActive(undefined)
    if (list.current) list.current.scrollTop = 0
  }
  function clear() {
    setSearch('')
    input.current?.focus()
  }
  function close() {
    composing.current = false
    onClose()
  }
  useLayoutEffect(() => {
    if (open) setSearch('')
  }, [open])
  function choose(item: Command) {
    close()
    item.run()
  }
  useLayoutEffect(() => {
    if (!followSelection.current) return
    followSelection.current = false
    const scroller = list.current
    const option = scroller?.querySelector('[aria-selected="true"]')
    if (!scroller || !option) return
    const outer = scroller.getBoundingClientRect(), inner = option.getBoundingClientRect()
    const top = inner.top < outer.top ? inner.top - outer.top : Math.max(0, inner.bottom - outer.bottom)
    if (top) scroller.scrollBy({ top, behavior: 'instant' })
  }, [activeId, active])
  return <Dialog open={open} onClose={close} title={t('atlas.commands')} id="atlas-command-dialog"
    className="atlas-command-dialog" blockEscape={() => composing.current} restoreFocus={restoreFocus}>
    <div className="atlas-command-field"><Search aria-hidden="true" />
      <Input ref={input} data-dialog-focus type="text" role="combobox" autoComplete="off" spellCheck={false}
        aria-label={t('atlas.commandSearch')} placeholder={t('atlas.commandSearch')}
        aria-autocomplete="list" aria-controls={results.length ? id : undefined} aria-expanded={open && results.length > 0} aria-activedescendant={activeId}
        value={query} onChange={event => setSearch(event.target.value)}
        onCompositionStart={() => { composing.current = true }} onCompositionEnd={() => { composing.current = false }}
        onKeyDown={event => {
          if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229 || !results.length) return
          if (event.key === 'Enter') { event.preventDefault(); choose(results[index]); return }
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
          event.preventDefault()
          const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
          followSelection.current = index !== next
          setActive(results[next].id)
        }} />
      {query && results.length > 0 && <Button variant="ghost" size="icon" aria-label={t('atlas.clearSearch')} onClick={clear}>
        <X aria-hidden="true" />
      </Button>}
    </div>
    <div className="atlas-command-body">
      {results.length ? <div className="atlas-command-results" ref={list} id={id} role="listbox" aria-label={t('atlas.commandResults')}>
        {[...groups].map(([name, entries]) => <div key={name} role="group" aria-label={name} className="atlas-command-group">
          {entries.map(({ item, index }) => <div key={item.id} id={`${id}-result-${index}`}
            className="atlas-command-option" role="option" aria-selected={`${id}-result-${index}` === activeId}
            onPointerMove={event => { if (event.pointerType === 'mouse') setActive(item.id) }}
            onMouseDown={event => event.preventDefault()} onClick={() => choose(item)}>
            <item.icon aria-hidden="true" /><strong>{item.label}</strong>
            {groups.size > 1 && <span className="atlas-command-category" aria-hidden="true">{name}</span>}
          </div>)}
        </div>)}
      </div> : <div className="atlas-command-empty">
        <span className="atlas-command-empty-mark"><SearchX aria-hidden="true" /></span>
        <div role="status"><h3>{t('atlas.commandEmptyTitle')}</h3><p>{t('atlas.commandEmpty')}</p></div>
        <Button variant="secondary" onClick={clear}>{t('atlas.clearSearch')}</Button>
      </div>}
    </div>
    <div className="atlas-command-keys">
      <span className="atlas-command-desktop-key"><Kbd aria-hidden="true"><ArrowUp /><ArrowDown /></Kbd>{t('atlas.commandMove')}</span>
      <span className="atlas-command-desktop-key"><Kbd>{t('atlas.enterKey')}</Kbd>{t('atlas.commandSelect')}</span><span><Kbd>{t('atlas.escapeKey')}</Kbd>{t('action.close')}</span>
    </div>
  </Dialog>
}
