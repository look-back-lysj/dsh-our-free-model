import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { AlertCircle, Check, ChevronDown, CloudOff, Info, LockKeyhole, PackageOpen, ServerOff, WifiOff, X } from 'lucide-react'
import { t } from '../i18n.mjs'

export const cn = (...values: ClassValue[]) => twMerge(clsx(values))

type ButtonVariant = 'default' | 'outline' | 'ghost' | 'primary' | 'secondary' | 'danger'
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon'

export const Button = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant; size?: ButtonSize; busy?: boolean; asChild?: boolean
}>(function Button({ className, variant = 'default', size, busy = false, asChild = false, children, disabled, onClick, ...props }, ref) {
  const classes = cn('ui-button', `ui-button-${variant}`, size && `ui-button-${size}`, className)
  if (asChild) return <Slot ref={ref} className={classes} aria-disabled={disabled || busy || undefined} aria-busy={busy || undefined}
    onClick={event => {
      if (disabled || busy) event.preventDefault()
      else onClick?.(event as React.MouseEvent<HTMLButtonElement>)
    }} {...props}>{children}</Slot>
  return <button type="button" ref={ref} className={classes} disabled={disabled}
    aria-disabled={busy || undefined} aria-busy={busy || undefined} data-busy={busy || undefined}
    onClick={event => { if (busy) event.preventDefault(); else onClick?.(event) }} {...props}>
    <span className="ui-button-content">{children}</span>
    {busy && <Spinner className="ui-button-spinner" aria-hidden="true" />}
  </button>
})

export const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean }>(
  function Card({ className, interactive = false, ...props }, ref) {
    return <div ref={ref} className={cn('ui-card', interactive && 'ui-card-interactive', className)} {...props} />
  })

type Tone = 'neutral' | 'success' | 'warning' | 'error' | 'blue'

export function Badge({ className, tone = 'neutral', dot = false, children, ...props }:
  React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone; dot?: boolean }) {
  return <span className={cn('ui-badge', `ui-badge-${tone}`, className)} {...props}>
    {dot && <span className="ui-badge-dot" aria-hidden="true" />}{children}
  </span>
}

export function Status({ tone = 'neutral', children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`ui-status ui-status-${tone}`}><span className="ui-badge-dot" aria-hidden="true" />{children}</span>
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className, invalid, ...props }, ref) {
    return <input ref={ref} aria-invalid={invalid || undefined} className={cn('ui-input', className)} {...props} />
  })

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...props }, ref) {
    return <span className="ui-select-frame">
      <select ref={ref} className={cn('ui-select', className)} {...props} />
      <ChevronDown className="ui-select-caret" aria-hidden="true" />
    </span>
  })

export function Field({ id, label, help, error, errorId, children }: {
  id?: string; label: React.ReactNode; help?: React.ReactNode; error?: string; errorId?: string
  children(props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }): React.ReactNode
}) {
  const generated = React.useId()
  const name = id ?? generated
  const helpId = `${name}-help`, messageId = errorId ?? `${name}-error`
  return <div className="ui-field">
    <label htmlFor={name}>{label}</label>
    {children({ id: name, 'aria-describedby': [help && helpId, error && messageId].filter(Boolean).join(' ') || undefined,
      'aria-invalid': error ? true : undefined })}
    {help && <p id={helpId}>{help}</p>}
    {error && <p id={messageId} className="ui-field-error">{error}</p>}
  </div>
}

export function Spinner({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn('ui-spinner', className)} role={props['aria-hidden'] ? undefined : 'status'}
    aria-label={props['aria-hidden'] ? undefined : t('ui.loading')} {...props} />
}

export function Skeleton({ variant = 'lines' }: { variant?: 'lines' | 'access' }) {
  const [visible, setVisible] = React.useState(false)
  React.useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 150)
    return () => window.clearTimeout(timer)
  }, [])
  return <div className={cn('ui-skeleton-layout', `ui-skeleton-${variant}`)} aria-hidden="true">{visible && <>
    <span className="ui-skeleton" /><span className="ui-skeleton" /><span className="ui-skeleton" />
  </>}</div>
}

export function PageHeader({ eyebrow, title, description, actions, display, className }: {
  eyebrow?: React.ReactNode; title: React.ReactNode; description?: React.ReactNode
  actions?: React.ReactNode; display?: boolean; className?: string
}) {
  return <header className={cn('ui-page-header', className)}>
    <div>{eyebrow && <p className="ui-page-kicker">{eyebrow}</p>}
      <h1 className={display ? 'ui-display' : undefined}>{title}</h1>
      {description && <p className="ui-page-description">{description}</p>}
    </div>
    {actions && <div className="ui-page-actions">{actions}</div>}
  </header>
}

const stateIcons = { loading: null, empty: PackageOpen, error: AlertCircle, permission: LockKeyhole, offline: WifiOff,
  local: ServerOff, remote: CloudOff }

export function PageState({ kind, title, detail, actions, heading = 'h1', focus = false, context, layout = 'group', skeleton = 'lines' }: {
  kind: keyof typeof stateIcons; title: string; detail?: React.ReactNode; actions?: React.ReactNode
  heading?: 'h1' | 'h2'; focus?: boolean; context?: React.ReactNode; layout?: 'group' | 'inset'
  skeleton?: 'lines' | 'access'
}) {
  const Heading = heading
  const Icon = stateIcons[kind]
  const titleId = React.useId()
  const titleRef = React.useRef<HTMLHeadingElement>(null)
  React.useEffect(() => { if (focus) titleRef.current?.focus({ preventScroll: true }) }, [focus])
  return <section className={`ui-page-state ui-page-state-${kind} ui-page-state-${layout}`} data-state={kind} aria-labelledby={titleId}>
    <div className="ui-state-body">
      <div className="ui-state-icon" aria-hidden="true">{Icon ? <Icon /> : <Spinner aria-hidden="true" />}</div>
      <div className="ui-state-copy" role={kind === 'error' ? 'alert' : kind === 'loading' ? 'status' : undefined}>
        {context && <p className="ui-state-context">{context}</p>}
        <Heading id={titleId} ref={titleRef} tabIndex={focus ? -1 : undefined}>{title}</Heading>
        {detail && <p className="ui-state-detail">{detail}</p>}
      </div>
    </div>
    {actions && <div className="ui-state-actions">{actions}</div>}
    {kind === 'loading' && <Skeleton variant={skeleton} />}
  </section>
}

export function LiveRegion({ notice, alert }: { notice?: string; alert?: string }) {
  return <div className="ui-sr-only">
    <div role="status" aria-atomic="true">{notice}</div>
    <div role="alert" aria-atomic="true">{alert}</div>
  </div>
}

export function InlineNotice({ tone = 'neutral', children, actions, className, ...props }: {
  tone?: Tone; children: React.ReactNode; actions?: React.ReactNode; className?: string
} & React.HTMLAttributes<HTMLDivElement>) {
  const Icon = tone === 'error' || tone === 'warning' ? AlertCircle : tone === 'success' ? Check : Info
  return <div {...props} className={cn('ui-inline-notice', `ui-inline-${tone}`, className)}>
    <Icon aria-hidden="true" /><div className="ui-inline-message">{children}</div>
    {actions && <div className="ui-inline-actions">{actions}</div>}
  </div>
}

export function Toast({ message, tone = 'success', onClose }: { message: string; tone?: Tone; onClose(): void }) {
  return <div className="ui-toast"><InlineNotice tone={tone}
    actions={<Button variant="ghost" size="icon" aria-label={t('action.close')} onClick={onClose}><X aria-hidden="true" /></Button>}>
    {message}
  </InlineNotice></div>
}

export function Tooltip({ className, tip, children, placement = 'above', ...props }:
  React.HTMLAttributes<HTMLSpanElement> & { tip: string; placement?: 'above' | 'below' }) {
  const id = React.useId()
  const [dismissed, setDismissed] = React.useState(false)
  const root = React.useRef<HTMLSpanElement>(null)
  React.useEffect(() => {
    const dismissHint = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && root.current?.matches(':hover, :focus-within')) setDismissed(true)
    }
    document.addEventListener('keydown', dismissHint, true)
    return () => document.removeEventListener('keydown', dismissHint, true)
  }, [])
  return <span {...props} ref={root} className={cn('ui-tooltip', className)} data-placement={placement}
    data-dismissed={dismissed || undefined}
    onPointerEnter={() => setDismissed(false)}
    onFocus={() => setDismissed(false)}>
    <Slot aria-describedby={id}>{children}</Slot>
    <span className="ui-tooltip-text" id={id} role="tooltip">{tip}</span>
  </span>
}

export function Kbd({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return <kbd className={cn('ui-kbd', className)} {...props} />
}

export function Switch({ className, checked = false, onCheckedChange, disabled, onClick, busy = false, ...props }:
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> & {
    checked?: boolean; onCheckedChange?: (next: boolean) => void; busy?: boolean
  }) {
  return <button type="button" role="switch" aria-checked={checked} disabled={disabled}
    aria-busy={busy || undefined} aria-disabled={busy || undefined} data-busy={busy || undefined}
    className={cn('ui-switch', checked && 'on', className)}
    onClick={event => {
      if (busy) { event.preventDefault(); return }
      onClick?.(event); if (!event.defaultPrevented) onCheckedChange?.(!checked)
    }} {...props}>
    <span className="ui-switch-track" aria-hidden="true" />
  </button>
}

export function SwitchInput({ className, ...props }: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'role'>) {
  return <span className={cn('ui-switch', className)}>
    <input {...props} className="ui-switch-input" type="checkbox" role="switch" />
    <span className="ui-switch-track" aria-hidden="true" />
  </span>
}

type Choice = { id: string; label: React.ReactNode; disabled?: boolean }
type ChoicesProps = {
  options: readonly Choice[]; value: string; onChange(value: string): void; label: string; className?: string
}

function ChoiceList({ options, value, onChange, label, tabs, id, className }: ChoicesProps & { tabs: boolean; id: string }) {
  const enabled = options.filter(option => !option.disabled)
  const entry = enabled.find(option => option.id === value)?.id ?? enabled[0]?.id
  return <div className={cn('ui-choice-list', className)} role={tabs ? 'tablist' : 'group'} aria-label={label}>
    {options.map(option => <Button key={option.id} variant="ghost" size="sm" data-choice={option.id} disabled={option.disabled}
      id={tabs ? `${id}-tab-${option.id}` : undefined} role={tabs ? 'tab' : undefined}
      aria-selected={tabs ? option.id === value : undefined} aria-pressed={!tabs ? option.id === value : undefined}
      aria-controls={tabs ? `${id}-panel-${option.id}` : undefined} tabIndex={entry === option.id ? 0 : -1}
      onClick={() => onChange(option.id)}
      onKeyDown={event => {
        const index = enabled.indexOf(option)
        const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1
          : direction ? (index + direction + enabled.length) % enabled.length : -1
        if (next < 0 || !enabled[next]) return
        event.preventDefault()
        onChange(enabled[next].id)
        event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')[next]?.focus()
      }}>{option.label}</Button>)}
  </div>
}

export function Segmented(props: ChoicesProps) {
  return <ChoiceList {...props} tabs={false} id="" />
}

export function Tabs({ children, adjacent, ...props }: ChoicesProps & {
  children(value: string): React.ReactNode; adjacent?: React.ReactNode
}) {
  const id = React.useId()
  return <>
    <div className="ui-tabs-bar"><ChoiceList {...props} tabs id={id} />{adjacent}</div>
    {props.options.map(option => <div key={option.id} id={`${id}-panel-${option.id}`} role="tabpanel"
      aria-labelledby={`${id}-tab-${option.id}`} hidden={props.value !== option.id} tabIndex={0}>
      {props.value === option.id && children(option.id)}
    </div>)}
  </>
}

export function ProgressState({ title, detail, value, className }: {
  title: string; detail?: string; value?: number; className?: string
}) {
  return <div className={cn('ui-progress', className)}>
    <div><strong>{title}</strong>{detail && <span>{detail}</span>}</div>
    <progress aria-label={title} max={100} value={value} />
  </div>
}
