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
  detailLayout?: 'desktop' | 'tablet' | 'compact'
}

const tabStops = 'a[href], button, input, textarea, select, summary, iframe, [contenteditable], [tabindex]'

export function visibleFocusTarget(element: HTMLElement | null | undefined): element is HTMLElement {
  return !!element?.isConnected && !element.matches(':disabled')
    && !element.closest('[inert], dialog:not([open])')
    && (element.checkVisibility?.({ visibilityProperty: true }) ?? (
      element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible'
    ))
}

function syncScrollLock() {
  document.documentElement.classList.toggle('atlas-scroll-locked', Boolean(document.querySelector('.atlas-modal:modal')))
}

export function revealFocusTarget(source: HTMLElement, list?: HTMLElement) {
  const rect = source.getBoundingClientRect()
  const pageTop = document.querySelector('.atlas-topbar')?.getBoundingClientRect().bottom ?? 0
  const top = source.closest('.atlas-topbar, .atlas-rail, .atlas-context') ? 0 : pageTop
  const bounds = list?.getBoundingClientRect()
  const inset = 4 // 焦点边框与边距各 2px。
  if (rect.top - inset < Math.max(top, bounds?.top ?? 0) || rect.bottom + inset > Math.min(window.innerHeight, bounds?.bottom ?? Infinity)) {
    source.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
  }
}

export function Dialog({ open, onClose, title, children, busy, className, id, drawer, detail, blockEscape, restoreFocus, closeLabel, footer, detailLayout }: DialogProps) {
  const headingId = useId()
  const ref = useRef<HTMLDialogElement>(null)
  const origin = useRef<{ element: HTMLElement | null; width: number } | null>(null)
  const presentedLayout = useRef<DialogProps['detailLayout']>(undefined)
  const pointerOutside = useRef(false)
  const focusFallback = useRef(restoreFocus)
  focusFallback.current = restoreFocus
  const inline = detailLayout === 'desktop' || detailLayout === 'compact'
  useOverlayViewport(ref, open && !drawer)

  function close(node: HTMLDialogElement) {
    if (!node.open) return
    const previous = origin.current
    origin.current = null
    pointerOutside.current = false
    node.close()
    syncScrollLock()
    if (detailLayout) return

    const active = document.activeElement
    const resized = previous?.width !== window.innerWidth
    if (previous?.element && previous.element === active) {
      if (resized) revealFocusTarget(previous.element)
      return
    }
    const activeDialog = active?.closest('dialog[open]')
    if (activeDialog && !activeDialog.contains(previous?.element ?? null)) return
    const source = visibleFocusTarget(previous?.element) ? previous.element : focusFallback.current?.()
    if (!visibleFocusTarget(source)) return
    source.focus({ preventScroll: true })
    if (resized && document.activeElement === source) revealFocusTarget(source)
  }

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    if (!open) {
      // 同步退出原生模态，视觉退场仍可在原节点上反向。
      close(node)
      return
    }
    const syncPresentation = () => {
      const active = document.activeElement
      const activeModal = detailLayout ? active?.closest('dialog:modal') : null
      // 详情内的确认框仍在最上层时，等其退出后再切换详情形态。
      if (activeModal && activeModal !== node) return
      const switchPresentation = !node.open || node.matches(':modal') === inline
      const focusedInside = active instanceof HTMLElement && node.contains(active) ? active : null
      const enteredCompact = detailLayout === 'compact' && presentedLayout.current !== 'compact'
      presentedLayout.current = detailLayout
      const hasVisibleFocus = enteredCompact && active !== document.body && active instanceof HTMLElement && visibleFocusTarget(active)
      if (!switchPresentation && (!enteredCompact || hasVisibleFocus)) return
      if (node.open && switchPresentation) {
        node.close()
        pointerOutside.current = false
      }
      if (!detailLayout) {
        const source = active instanceof HTMLElement && active !== document.body && !active.closest('[inert], dialog:not([open])')
          ? active : focusFallback.current?.() ?? null
        origin.current = { element: source, width: window.innerWidth }
        if (source) {
          const sourceId = source.id || (source.dataset.atlasFocusSource ??= headingId)
          node.dataset.focusSource = sourceId
        } else delete node.dataset.focusSource
      }
      const preferred = node.querySelector<HTMLElement>('[data-dialog-focus]')
        ?? node.querySelector<HTMLElement>('[data-initial-focus]')
      if (!detailLayout && preferred && !preferred.autofocus) preferred.autofocus = true
      if (switchPresentation) {
        if (inline) node.show()
        else {
          document.documentElement.classList.add('atlas-scroll-locked')
          node.showModal()
        }
        if (detailLayout) {
          node.dataset.detailPresentation = inline ? 'inline' : 'modal'
          syncScrollLock()
        }
      }
      const focus = visibleFocusTarget(focusedInside) ? focusedInside : preferred
      if (focus && document.activeElement !== focus) focus.focus({ preventScroll: true })
      if (inline && focus) revealFocusTarget(focus)
    }
    syncPresentation()
    if (!detailLayout) return
    function afterOtherDialog(event: Event) {
      if (event.target !== node && event.target instanceof HTMLDialogElement) syncPresentation()
    }
    document.addEventListener('close', afterOtherDialog, true)
    return () => document.removeEventListener('close', afterOtherDialog, true)
  }, [open, inline, detailLayout])

  useLayoutEffect(() => {
    const node = ref.current
    return () => { if (node) close(node) }
  }, [])

  const dialog = <dialog ref={ref} id={id} aria-labelledby={headingId} aria-busy={busy || undefined} inert={!open}
    className={cn('atlas-modal', drawer && 'atlas-drawer', detail && 'atlas-detail-sheet', className)}
    onCancel={event => {
      if (event.target !== event.currentTarget) return
      event.preventDefault()
      if (!busy && !blockEscape?.()) onClose()
    }}
    onKeyDown={event => {
      if (!event.currentTarget.contains(event.target as Node)) return
      if (!event.currentTarget.matches(':modal')) {
        if (detailLayout && event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          if (!busy && !blockEscape?.()) onClose()
        }
        return
      }
      if (event.key !== 'Tab') return
      const stops = [...event.currentTarget.querySelectorAll<HTMLElement>(tabStops)]
        .filter(item => item.tabIndex >= 0 && visibleFocusTarget(item))
      const first = stops[0], last = stops.at(-1)
      if (!first || !last) { event.preventDefault(); return }
      const active = document.activeElement
      if (event.shiftKey ? active === first || !stops.includes(active as HTMLElement) : active === last) {
        event.preventDefault()
        const next = event.shiftKey ? last : first
        next.focus()
      }
    }}
    onPointerDown={event => { pointerOutside.current = event.target === event.currentTarget && event.currentTarget.matches(':modal') }}
    onPointerCancel={() => { pointerOutside.current = false }}
    onClick={event => {
      if (pointerOutside.current && event.target === event.currentTarget && !busy) onClose()
      pointerOutside.current = false
    }}>
    <div className="atlas-modal-surface">
      <header className="atlas-modal-heading">
        <h2 id={headingId} tabIndex={-1} data-initial-focus>
          {detail ? <span className="atlas-detail-title">{title}</span> : title}
        </h2>
        <Button variant="ghost" size={closeLabel ? 'sm' : 'icon'} aria-label={closeLabel ?? t('action.close')} title={closeLabel ?? t('action.close')} disabled={busy}
          onClick={onClose}>{closeLabel ? <><ArrowLeft aria-hidden="true" />{closeLabel}</> : <X aria-hidden="true" />}</Button>
      </header>
      {drawer ? <div className="atlas-drawer-scroll">{children}</div> : children}
      {footer}
    </div>
  </dialog>
  return detailLayout ? dialog : createPortal(dialog, document.body)
}

export function Drawer(props: Omit<DialogProps, 'drawer'>) {
  return <Dialog {...props} drawer />
}
