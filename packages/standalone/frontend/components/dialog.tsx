import { useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, X } from 'lucide-react'
import { t } from '../i18n.mjs'
import { Button, cn } from './ui'

type DialogProps = {
  open: boolean; onClose(): void; title: string; children: ReactNode
  busy?: boolean; className?: string; id?: string; drawer?: boolean; detail?: boolean
  blockEscape?(): boolean; restoreFocus?: () => HTMLElement | null
  closeLabel?: string
}

function syncScrollLock() {
  // 原生聚焦和焦点恢复结束后才改根滚动状态，避免在这两处强制布局。
  document.documentElement.classList.toggle('atlas-scroll-locked', Boolean(document.querySelector('.atlas-modal[open]')))
}

export function Dialog({ open, onClose, title, children, busy, className, id, drawer, detail, blockEscape, restoreFocus, closeLabel }: DialogProps) {
  const headingId = useId()
  const ref = useRef<HTMLDialogElement>(null)
  const origin = useRef<HTMLElement | null>(null)
  const pointerOutside = useRef(false)
  const focusFallback = useRef(restoreFocus)
  focusFallback.current = restoreFocus

  const close = (node: HTMLDialogElement) => {
    if (!node.open) return
    node.close()
    syncScrollLock()
    const previous = origin.current
    origin.current = null
    if (previous && previous !== document.body && document.activeElement === previous) return
    const restore = () => {
      if (node.open) return
      const candidate = previous?.isConnected && previous !== document.body
        && !previous.closest('dialog:not([open])') && !previous.matches(':disabled') ? previous : undefined
      candidate?.focus({ preventScroll: true })
      if (document.activeElement !== candidate) focusFallback.current?.()?.focus({ preventScroll: true })
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(restore)
    else restore()
  }

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    if (open && !node.open) {
      origin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      const target = node.querySelector<HTMLElement>('[data-dialog-focus]') ?? node.querySelector<HTMLElement>('[data-initial-focus]')
      if (target) target.autofocus = true
      node.showModal()
      syncScrollLock()
    } else if (!open && node.open) {
      // 在退场开始时同步归还焦点，保留原生按钮的快速反向重开。
      close(node)
    }
  }, [open])

  useLayoutEffect(() => {
    const node = ref.current
    return () => { if (node) close(node) }
  }, [])

  useLayoutEffect(() => {
    const viewport = window.visualViewport, node = ref.current
    if (!open || !viewport || !node || drawer) return
    const sheet = window.matchMedia('(max-width: 719px)')
    const reflowSheet = () => {
      // 这两个尺寸只用于手机底部弹层，不在桌面每次开关时重算子树样式。
      if (!sheet.matches || viewport.scale !== 1) return
      node.style.setProperty('--visual-height', viewport.height + 'px')
      node.style.setProperty('--visual-inset', Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + 'px')
    }
    reflowSheet()
    viewport.addEventListener('resize', reflowSheet)
    viewport.addEventListener('scroll', reflowSheet)
    return () => {
      viewport.removeEventListener('resize', reflowSheet)
      viewport.removeEventListener('scroll', reflowSheet)
    }
  }, [open, drawer])

  return createPortal(<dialog ref={ref} id={id} aria-labelledby={headingId} aria-busy={busy || undefined}
    className={cn('atlas-modal', drawer && 'atlas-drawer', detail && 'atlas-detail-sheet', className)}
    onCancel={event => { event.preventDefault(); if (!busy && !blockEscape?.()) onClose() }}
    onKeyDown={event => {
      if (event.key !== 'Tab') return
      const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('a[href], button, input, textarea, select, summary, iframe, [tabindex]')]
        .filter(item => item.tabIndex >= 0 && !item.matches(':disabled') && item.getClientRects().length > 0)
      const first = stops[0], last = stops.at(-1)
      if (!first || !last) return
      const active = document.activeElement
      if (event.shiftKey ? active === first || !stops.includes(active as HTMLElement) : active === last) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      }
    }}
    onPointerDown={event => { pointerOutside.current = event.target === event.currentTarget }}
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
      {children}
    </div>
  </dialog>, document.body)
}

export function Drawer(props: Omit<DialogProps, 'drawer'>) {
  return <Dialog {...props} drawer />
}
