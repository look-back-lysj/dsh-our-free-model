import * as React from 'react'
import { createPortal } from 'react-dom'
import { createSponsorUI } from '../../../src/sponsor.js'
import image from '../../../docs/images/sponsor-beichen-examples.jpg?inline'
import '../../../src/sponsor.css'

const { SponsorPage, SponsorNotice: SharedSponsorNotice } = createSponsorUI(React, image, createPortal, 'desktop')

export { SponsorPage }

export function SponsorNotice() {
  React.useEffect(() => {
    const dialog = document.querySelector<HTMLDialogElement>('.ofm-sponsor-desktop.ofm-sponsor-dialog')
    if (!dialog) return
    const restoreFocus = () => {
      if (!dialog.isConnected || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return
      const targets = ['#ofm-sponsor-menu-desktop', '.atlas-rail [data-space="system"]', '.atlas-menu-button', '#main-content']
      const target = targets.map(selector => document.querySelector<HTMLElement>(selector))
        .find(element => element?.getClientRects().length)
      target?.focus({ preventScroll: true })
    }
    dialog.addEventListener('close', restoreFocus)
    return () => dialog.removeEventListener('close', restoreFocus)
  }, [])

  // The shared component's fold animation depends on targetId. Focus is restored
  // above to the visible Atlas entry, including when its contextual links are closed.
  return <SharedSponsorNotice targetId="" placement="side" />
}
