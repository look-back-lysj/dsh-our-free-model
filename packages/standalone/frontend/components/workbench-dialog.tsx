import type { ReactNode } from 'react'
import { Dialog } from './dialog'
import { t } from '../i18n.mjs'

export function WorkbenchDialog({ title, onClose, busy, children, detail, open = true, restoreFocus }: {
  title: string; onClose(): void; busy?: boolean; children: ReactNode; detail?: boolean; open?: boolean; restoreFocus?: () => HTMLElement | null
}) {
  return <Dialog open={open} title={title} busy={busy} onClose={onClose} detail={detail} className="wb-dialog"
    closeLabel={detail ? t('atlas.backToList') : undefined}
    restoreFocus={restoreFocus ?? (() => document.querySelector<HTMLElement>('#main-content h1[tabindex]')
      ?? document.getElementById('main-content'))}>{children}</Dialog>
}
