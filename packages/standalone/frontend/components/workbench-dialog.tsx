import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Dialog, revealFocusTarget, visibleFocusTarget } from './dialog'
import { cn } from './ui'
import { t } from '../i18n.mjs'
import { afterMotion, motionEnabled, useDetailIdentityMotion } from '../motion/hooks'

export function WorkbenchDialog({ title, onClose, busy, children, detail, open = true, restoreFocus }: {
  title: string; onClose(): void; busy?: boolean; children: ReactNode; detail?: boolean; open?: boolean; restoreFocus?: () => HTMLElement | null
}) {
  return <Dialog open={open} title={title} busy={busy} onClose={onClose} detail={detail} className="wb-dialog"
    closeLabel={detail ? t('atlas.backToList') : undefined}
    restoreFocus={restoreFocus ?? (() => document.querySelector<HTMLElement>('#main-content h1[tabindex]')
      ?? document.getElementById('main-content'))}>{children}</Dialog>
}

type DetailLayout = 'desktop' | 'tablet' | 'compact'
type ListDetail = { id: string; title: string; content: ReactNode; busy?: boolean }
type RowOrigin = { id: string; layout: DetailLayout; listTop: number; pageTop: number; title?: DOMRect }
const detailLayout = (): DetailLayout => window.innerWidth >= 1200 ? 'desktop' : window.innerWidth >= 720 ? 'tablet' : 'compact'

export function ListDetailLayout({ list, detail, onClose, fallbackFocus, active = true, className }: {
  list: ReactNode; detail?: ListDetail | null; onClose(): void
  fallbackFocus?: () => HTMLElement | null; active?: boolean; className?: string
}) {
  const [layout, setLayout] = useState(detailLayout)
  const [instance, setInstance] = useState(0)
  const [closing, setClosing] = useState<{ detail: ListDetail; instance: number } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const origin = useRef<RowOrigin | null>(null)
  const lastId = useRef<string | undefined>(undefined)
  const moveTitle = useDetailIdentityMotion()
  const selection = active ? detail : null
  const selectedId = selection?.id
  const rendered = selection ?? (active && layout === 'tablet' ? closing?.detail : null)
  const renderedInstance = selection ? instance : closing?.instance

  useLayoutEffect(() => {
    const onResize = () => setLayout(detailLayout())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (!closing) return
    if (!active || layout !== 'tablet' || selectedId !== undefined) { setClosing(null); return }
    // Native dismissal returns focus immediately. Keep only the exiting paint.
    return afterMotion(listRef.current?.nextElementSibling, () => setClosing(current => current === closing ? null : current))
  }, [active, closing, layout, selectedId])

  function rememberRow(event: MouseEvent<HTMLDivElement>) {
    const target = event.target as Element
    const row = target.closest<HTMLElement>('[data-detail-source]')
    const id = row?.dataset.detailSource
    if (id !== undefined) origin.current = {
      id, layout, listTop: event.currentTarget.scrollTop, pageTop: window.scrollY,
      title: row?.querySelector('.ui-list-detail-row-copy strong')?.getBoundingClientRect(),
    }
  }

  function dismiss() {
    if (!selection || selection.busy) return
    if (layout === 'tablet' && motionEnabled()) setClosing({ detail: selection, instance })
    onClose()
  }

  useLayoutEffect(() => {
    const previousId = lastId.current
    lastId.current = selectedId
    if (previousId !== selectedId && selectedId === undefined) moveTitle()
    // 重开时使用新实例，即使旧画面仍在退场。
    if (previousId !== undefined && selectedId === undefined) setInstance(value => value + 1)
    if (!active) { origin.current = null; return }
    const listNode = listRef.current
    if (!listNode) return
    if (selectedId !== undefined) {
      origin.current ??= { id: selectedId, layout, listTop: listNode.scrollTop, pageTop: window.scrollY }
      if (previousId !== selectedId) moveTitle(listNode.nextElementSibling?.querySelector<HTMLElement>('.atlas-detail-title'),
        origin.current.id === selectedId ? origin.current.title : undefined)
      if (previousId !== undefined && previousId !== selectedId) {
        const pane = listNode.nextElementSibling
        const heading = pane?.querySelector<HTMLElement>('[data-initial-focus]')
        if (visibleFocusTarget(heading)) {
          heading.focus({ preventScroll: true })
          revealFocusTarget(heading)
        }
      }
      return
    }
    if (previousId === undefined) return
    const source = origin.current
    origin.current = null
    if (source?.layout === layout) {
      listNode.scrollTop = source.listTop
      window.scrollTo({ top: source.pageTop, behavior: 'instant' })
    }
    const row = [...listNode.querySelectorAll<HTMLButtonElement>('[data-detail-source]')]
      .find(button => button.dataset.detailSource === (source?.id ?? previousId))
    const fallback = fallbackFocus?.()
    const target = visibleFocusTarget(row) ? row : visibleFocusTarget(fallback) ? fallback : listNode
    target.focus({ preventScroll: true })
    revealFocusTarget(target, target === row ? listNode : undefined)
  }, [active, selectedId, layout, fallbackFocus, moveTitle])

  return <div className={cn('ui-list-detail', className)} data-layout={layout} data-has-detail={!!selection || undefined}>
    <div ref={listRef} className="ui-list-detail-list" tabIndex={-1}
      hidden={layout === 'compact' && !!selection} onClickCapture={rememberRow}>{list}</div>
    <Dialog open={!!selection} onClose={dismiss} title={rendered?.title ?? ''} busy={rendered?.busy}
      closeLabel={layout === 'compact' ? t('atlas.backToList') : undefined}
      detail detailLayout={layout} className="ui-detail-dialog">
      {rendered && <div className="ui-list-detail-content" key={`${renderedInstance}:${rendered.id}`}>{rendered.content}</div>}
    </Dialog>
  </div>
}
