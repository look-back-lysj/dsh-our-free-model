import { useState } from 'react'
import { DISCLAIMER, DISCLAIMER_VERSION } from '../../../../src/disclaimer.js'
import { DISCLAIMER_EN } from '../disclaimer-en.mjs'
import { management } from '../management'
import { t, getLocale } from '../i18n.mjs'
import { Button } from './ui'
import { Dialog } from './dialog'
import '../disclaimer.css'

export function DisclaimerDialog({ open, onClose, restoreFocus }: { open: boolean; onClose(): void; restoreFocus(): HTMLElement | null }) {
  const copy = getLocale() === 'en' ? DISCLAIMER_EN : DISCLAIMER
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dismiss = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await management('/disclaimer/ack', {})
      onClose()
    } catch { setError(t('err.saveFailed')) }
    finally { setBusy(false) }
  }
  return <Dialog open={open} title={copy.title} onClose={() => void dismiss()} busy={busy} className="ofm-disclaimer-dialog"
    restoreFocus={restoreFocus}>
    <div className="ofm-disclaimer-body" tabIndex={0}>
      <p>{copy.subtitle}</p><p className="ofm-disclaimer-intro">{copy.intro}</p>
      {copy.sections.map((section: { id: string; heading: string; body: string }) =>
        <section key={section.id}><h3>{section.heading}</h3><p>{section.body}</p></section>)}
    </div>
    <footer className="ofm-disclaimer-actions">
      <span>{t.format('dsc.version', { n: DISCLAIMER_VERSION })}</span>
      {error && <span className="ofm-disclaimer-error" role="alert">{error}</span>}
      <Button variant="primary" className="primary" busy={busy} onClick={() => void dismiss()}>{copy.accept}</Button>
    </footer>
  </Dialog>
}
