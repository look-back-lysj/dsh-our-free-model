import { useEffect, useState } from 'react'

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
