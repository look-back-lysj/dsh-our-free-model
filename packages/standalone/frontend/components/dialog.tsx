import { useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, X } from 'lucide-react'
import { t } from '../i18n.mjs'
import { useOverlayViewport } from '../motion/hooks'
import { Button, cn } from './ui'

type DialogProps = {
  open: boolean; onClose(): void; title: string; children: ReactNode
  busy?: boolean; className?: string; id?: string; drawer?: boolean; detail?: boolean
  blockEscape?(): boolean; restoreFocus?: () => HTMLElement | null
  closeLabel?: string; footer?: ReactNode
}

const tabStops = 'a[href], button, input, textarea, select, summary, iframe, [contenteditable], [tabindex]'

function visible(element: HTMLElement | null | undefined): element is HTMLElement {
  return !!element?.isConnected && !element.matches(':disabled')
    && !element.closest('[inert], dialog:not([open])')
    && (element.checkVisibility?.({ visibilityProperty: true }) ?? (
      element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible'
    ))
}

function syncScrollLock() {
  document.documentElement.classList.toggle('atlas-scroll-locked', Boolean(document.querySelector('.atlas-modal[open]')))
}

function revealSource(source: HTMLElement) {
  const rect = source.getBoundingClientRect()
  const pageTop = document.querySelector('.atlas-topbar')?.getBoundingClientRect().bottom ?? 0
  const top = source.closest('.atlas-topbar, .atlas-rail, .atlas-context') ? 0 : pageTop
  const inset = 4 // 焦点边框与边距各 2px。
  if (rect.top - inset < top || rect.bottom + inset > window.innerHeight) {
    source.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
  }
}

export function Dialog({ open, onClose, title, children, busy, className, id, drawer, detail, blockEscape, restoreFocus, closeLabel, footer }: DialogProps) {
  const headingId = useId()
  const ref = useRef<HTMLDialogElement>(null)
  const origin = useRef<{ element: HTMLElement | null; width: number } | null>(null)
  const pointerOutside = useRef(false)
  const focusFallback = useRef(restoreFocus)
  focusFallback.current = restoreFocus
  useOverlayViewport(ref, open && !drawer)

  function close(node: HTMLDialogElement) {
    if (!node.open) return
    const previous = origin.current
    origin.current = null
    pointerOutside.current = false
    node.close()
    syncScrollLock()

    const active = document.activeElement
    const resized = previous?.width !== window.innerWidth
    if (previous?.element && previous.element === active) {
      if (resized) revealSource(previous.element)
      return
    }
    const activeDialog = active?.closest('dialog[open]')
    if (activeDialog && !activeDialog.contains(previous?.element ?? null)) return
    const source = visible(previous?.element) ? previous.element : focusFallback.current?.()
    if (!visible(source)) return
    source.focus({ preventScroll: true })
    if (resized && document.activeElement === source) revealSource(source)
  }

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    if (open && !node.open) {
      const active = document.activeElement
      const source = active instanceof HTMLElement && active !== document.body && !active.closest('[inert], dialog:not([open])')
        ? active : focusFallback.current?.() ?? null
      origin.current = { element: source, width: window.innerWidth }
      if (source) {
        const sourceId = source.id || (source.dataset.atlasFocusSource ??= headingId)
        node.dataset.focusSource = sourceId
      } else delete node.dataset.focusSource
      const preferred = node.querySelector<HTMLElement>('[data-dialog-focus]')
        ?? node.querySelector<HTMLElement>('[data-initial-focus]')
      if (preferred && !preferred.autofocus) preferred.autofocus = true
      document.documentElement.classList.add('atlas-scroll-locked')
      node.showModal()
      if (preferred && document.activeElement !== preferred) preferred.focus({ preventScroll: true })
    } else if (!open) {
      // 同步退出原生模态，视觉退场仍可在原节点上反向。
      close(node)
    }
  }, [open])

  useLayoutEffect(() => {
    const node = ref.current
    return () => { if (node) close(node) }
  }, [])

  return createPortal(<dialog ref={ref} id={id} aria-labelledby={headingId} aria-busy={busy || undefined} inert={!open}
    className={cn('atlas-modal', drawer && 'atlas-drawer', detail && 'atlas-detail-sheet', className)}
    onCancel={event => { event.preventDefault(); if (!busy && !blockEscape?.()) onClose() }}
    onKeyDown={event => {
      if (event.key !== 'Tab' || !event.currentTarget.contains(event.target as Node)) return
      const stops = [...event.currentTarget.querySelectorAll<HTMLElement>(tabStops)]
        .filter(item => item.tabIndex >= 0 && visible(item))
      const first = stops[0], last = stops.at(-1)
      if (!first || !last) { event.preventDefault(); return }
      const active = document.activeElement
      if (event.shiftKey ? active === first || !stops.includes(active as HTMLElement) : active === last) {
        event.preventDefault()
        const next = event.shiftKey ? last : first
        next.focus()
      }
    }}
    onPointerDown={event => { pointerOutside.current = event.target === event.currentTarget }}
    onPointerCancel={() => { pointerOutside.current = false }}
    onClick={event => {
      if (pointerOutside.current && event.target === event.currentTarget && !busy) onClose()
      pointerOutside.current = false
    }}>
    <div className="atlas-modal-surface">
      <header className="atlas-modal-heading">
        <h2 id={headingId} tabIndex={-1} data-initial-focus>{title}</h2>
        <Button variant="ghost" size={closeLabel ? 'sm' : 'icon'} aria-label={closeLabel ?? t('action.close')} title={closeLabel ?? t('action.close')} disabled={busy}
          onClick={onClose}>{closeLabel ? <><ArrowLeft aria-hidden="true" />{closeLabel}</> : <X aria-hidden="true" />}</Button>
      </header>
      {drawer ? <div className="atlas-drawer-scroll">{children}</div> : children}
      {footer}
    </div>
  </dialog>, document.body)
}

export function Drawer(props: Omit<DialogProps, 'drawer'>) {
  return <Dialog {...props} drawer />
}
