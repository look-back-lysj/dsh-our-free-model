import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

const reducedMotion = '(prefers-reduced-motion: reduce)'
const timings = {
  enter: ['--motion-enter-time', '--motion-settle'],
  leave: ['--motion-leave-time', '--motion-away'],
  list: ['--motion-list-time', '--motion-settle'],
  detail: ['--motion-detail-time', '--motion-settle'],
  value: ['--motion-release-time', '--motion-settle'],
} as const

export function motionEnabled() {
  return document.documentElement.dataset.motion !== 'off' && !window.matchMedia(reducedMotion).matches
}

export function useMotionAnimations() {
  const active = useRef(new Set<Animation>())
  const cancel = useCallback(() => {
    for (const animation of active.current) animation.cancel()
    active.current.clear()
  }, [])
  useLayoutEffect(() => {
    const preference = window.matchMedia(reducedMotion)
    const sync = () => { if (!motionEnabled()) cancel() }
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] })
    preference.addEventListener('change', sync)
    return () => {
      preference.removeEventListener('change', sync)
      observer.disconnect()
      cancel()
    }
  }, [cancel])
  const play = useCallback((node: HTMLElement, frames: Keyframe[], timing: keyof typeof timings, delay = 0) => {
    if (!motionEnabled() || typeof node.animate !== 'function') return
    const [durationToken, easing] = timings[timing]
    const style = getComputedStyle(document.documentElement)
    // The production CSS minifier can serialize 220ms as .22s.
    const time = style.getPropertyValue(durationToken).trim()
    const duration = Number.parseFloat(time) * (time.endsWith('ms') ? 1 : 1000)
    if (!Number.isFinite(duration) || duration <= 0) return
    const animation = node.animate(frames, {
      duration,
      easing: style.getPropertyValue(easing).trim(),
      delay,
      fill: 'backwards',
    })
    active.current.add(animation)
    const release = () => { active.current.delete(animation) }
    void animation.finished.then(release, release)
    return animation
  }, [])
  return { play, cancel }
}

export function useDetailIdentityMotion() {
  const { play, cancel } = useMotionAnimations()
  return useCallback((title?: HTMLElement | null, source?: DOMRect) => {
    cancel()
    if (!title || !source || !motionEnabled()) return
    const target = title.getBoundingClientRect()
    const x = Math.max(-24, Math.min(24, source.left - target.left))
    const y = Math.max(-16, Math.min(16, source.top - target.top))
    play(title, [
      { transform: `translate3d(${x}px, ${y}px, 0)`, opacity: .75 },
      { transform: 'translateZ(0)', opacity: 1 },
    ], 'detail')
  }, [cancel, play])
}

export function afterMotion(node: Element | null | undefined, settle: () => void) {
  const animations = node?.getAnimations?.() ?? []
  let cancelled = false
  void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
    if (!cancelled) settle()
  })
  return () => { cancelled = true }
}

type RowPaint = { ink: HTMLElement; top: number; shift: number }
type ListPaint = { group: string; width: number; ids: Set<string>; rows: Map<string, RowPaint> }

/** Resolve row positions once, then move the identity within each settled hit box. */
export function useListMotion(list: RefObject<HTMLElement | null>, group: string, ids: readonly string[]) {
  const previous = useRef<ListPaint | null>(null)
  const { play, cancel } = useMotionAnimations()
  useLayoutEffect(() => {
    const node = list.current
    if (!node || !motionEnabled()) {
      previous.current = null
      cancel()
      return
    }
    const bounds = node.getBoundingClientRect()
    const rows = new Map<string, RowPaint>()
    const anchors = node.querySelectorAll<HTMLElement>('[data-motion-row]')
    let first = 0
    let past = anchors.length
    while (first < past) {
      const middle = Math.floor((first + past) / 2)
      if (anchors[middle].getBoundingClientRect().bottom < 0) first = middle + 1
      else past = middle
    }
    for (let index = first; index < anchors.length && rows.size < 12; index++) {
      const row = anchors[index]
      const id = row.dataset.motionRow
      const box = row.getBoundingClientRect()
      if (box.top > innerHeight + 24) break
      const ink = row.querySelector<HTMLElement>('[data-motion-ink]')
      if (id === undefined || !ink) continue
      const transform = getComputedStyle(ink).transform
      const shift = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42
      rows.set(id, { ink, top: box.top - bounds.top, shift })
    }
    const before = previous.current
    previous.current = { group, width: bounds.width, ids: new Set(ids), rows }
    if (!before || before.group !== group || before.width !== bounds.width) {
      cancel()
      return
    }
    const changed = before.ids.size !== ids.length || ids.some(id => !before.ids.has(id))
      || [...rows].some(([id, row]) => Math.abs(row.top - (before.rows.get(id)?.top ?? row.top)) > .5)
    if (!changed) return
    cancel()
    let entering = 0
    for (const [id, row] of rows) {
      const from = before.rows.get(id)
      if (from) {
        const gap = Math.max(-6, Math.min(6, from.top - row.top + row.shift))
        if (Math.abs(gap) > .5) play(row.ink, [{ transform: `translateY(${gap}px)` }, { transform: 'none' }], 'list')
      } else if (!before.ids.has(id)) {
        play(row.ink, [{ transform: 'translateY(5px)', opacity: .68 }, { transform: 'none', opacity: 1 }],
          'list', Math.min(entering++, 4) * 14)
      }
    }
  })
}

export function useMotionSetting(): [boolean, (next: boolean) => void] {
  const [on, setOn] = useState(() => document.documentElement.dataset.motion !== 'off')
  useEffect(() => {
    document.documentElement.dataset.motion = on ? 'on' : 'off'
  }, [on])
  return [on, next => {
    setOn(next)
    try { localStorage.setItem('ofm-motion', next ? 'on' : 'off') } catch { /* 当前页面仍可切换。 */ }
  }]
}

export function useOverlayViewport(ref: RefObject<HTMLElement | null>, open: boolean) {
  useLayoutEffect(() => {
    const node = ref.current
    const viewport = window.visualViewport
    if (!open || !node || !viewport) return
    const compact = window.matchMedia('(max-width: 719px)')
    const reset = () => {
      node.style.removeProperty('--visual-height')
      node.style.removeProperty('--visual-inset')
    }
    const sync = () => {
      if (!compact.matches || viewport.scale !== 1) { reset(); return }
      const height = viewport.height
      const inset = Math.max(0, window.innerHeight - height - viewport.offsetTop)
      if (height === window.innerHeight && inset === 0) { reset(); return }
      node.style.setProperty('--visual-height', height + 'px')
      node.style.setProperty('--visual-inset', inset + 'px')
    }
    sync()
    compact.addEventListener('change', sync)
    viewport.addEventListener('resize', sync)
    viewport.addEventListener('scroll', sync)
    return () => {
      compact.removeEventListener('change', sync)
      viewport.removeEventListener('resize', sync)
      viewport.removeEventListener('scroll', sync)
    }
  }, [open, ref])
}
