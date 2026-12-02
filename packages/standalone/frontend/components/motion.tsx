import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { motionEnabled, useMotionAnimations } from '../motion/hooks'

type Stage = 'loading' | 'empty' | 'error' | 'ready'

export function MotionState({ stage, children }: { stage: Stage; children: ReactNode }) {
  const currentLayer = useRef<HTMLDivElement>(null)
  const exitLayer = useRef<HTMLDivElement>(null)
  const previous = useRef<{ stage: Stage; node: HTMLDivElement } | null>(null)
  const { play, cancel } = useMotionAnimations()
  useLayoutEffect(() => {
    const current = currentLayer.current
    const exit = exitLayer.current
    if (!current || !exit) return
    const before = previous.current
    previous.current = { stage, node: current }
    cancel()
    exit.replaceChildren()
    if (!before || before.stage === stage || !motionEnabled()) return
    play(current, [
      { opacity: .70, transform: 'translateY(4px)' },
      { opacity: 1, transform: 'none' },
    ], 'enter')
    // Retain only transient UI paint; old results leave the document with their state.
    if (before.stage === 'ready') return
    const ghost = before.node.cloneNode(true) as HTMLDivElement
    for (const item of ghost.querySelectorAll('[id]')) item.removeAttribute('id')
    exit.append(ghost)
    const animation = play(ghost, [
      { opacity: .80, transform: 'none' },
      { opacity: 0, transform: 'translateY(-3px)' },
    ], 'leave')
    if (!animation) { ghost.remove(); return }
    const remove = () => ghost.remove()
    void animation.finished.then(remove, remove)
  }, [stage, play, cancel])
  return <div className="atlas-motion-state">
    <div ref={currentLayer} key={stage} data-motion-state={stage}>{children}</div>
    <div className="atlas-motion-previous" ref={exitLayer} aria-hidden="true" inert />
  </div>
}

export function MotionValue({ value, label }: { value: number; label: string }) {
  const text = useRef<HTMLSpanElement>(null)
  const outgoing = useRef<HTMLSpanElement>(null)
  const previous = useRef({ value, label })
  const { play, cancel } = useMotionAnimations()
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = { value, label }
    if (before.label === label) return
    cancel()
    if (!text.current || !outgoing.current || !motionEnabled()) return
    const shift = value < before.value ? -5 : 5
    outgoing.current.dataset.value = before.label
    play(outgoing.current, [
      { opacity: .72, transform: 'translateZ(0)' },
      { opacity: 0, transform: `translate3d(0, ${-shift}px, 0)` },
    ], 'value')
    play(text.current, [
      { opacity: .72, transform: `translate3d(0, ${shift}px, 0)` },
      { opacity: 1, transform: 'translateZ(0)' },
    ], 'value')
  }, [value, label, play, cancel])
  return <span className="atlas-motion-value">
    <span ref={text}>{label}</span>
    <span ref={outgoing} aria-hidden="true" />
  </span>
}
