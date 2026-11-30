import type { ReactNode } from 'react'
import { Dialog } from './dialog'
import { t } from '../i18n.mjs'

export function WorkbenchDialog({ title, onClose, busy, children, detail, open = true }: {
  title: string; onClose(): void; busy?: boolean; children: ReactNode; detail?: boolean; open?: boolean
}) {
  return <Dialog open={open} title={title} busy={busy} onClose={onClose} detail={detail} className="wb-dialog"
    closeLabel={detail ? t('atlas.backToList') : undefined}
    restoreFocus={() => document.getElementById('main-content')}>{children}</Dialog>
}
