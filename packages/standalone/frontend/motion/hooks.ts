import { useEffect, useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'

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
