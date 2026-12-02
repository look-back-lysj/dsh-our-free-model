import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { AlertCircle, Check, ChevronDown, CloudOff, Info, LockKeyhole, PackageOpen, ServerOff, WifiOff, X } from 'lucide-react'
import { numLocale, t } from '../i18n.mjs'

export const cn = (...values: ClassValue[]) => twMerge(clsx(values))

type ButtonVariant = 'default' | 'outline' | 'ghost' | 'primary' | 'secondary' | 'danger'
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon'

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant; size?: ButtonSize; busy?: boolean; asChild?: boolean
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'default', size, busy, asChild = false, children, disabled, onClick, onClickCapture,
    'aria-disabled': ariaDisabled, 'aria-busy': ariaBusy, ...props }, ref
) {
  const classes = cn('ui-button', `ui-button-${variant}`, size && `ui-button-${size}`, className)
  const blocked = disabled || busy || ariaDisabled === true || ariaDisabled === 'true'
  const shared = {
    ...props, ref, className: classes, 'data-busy': busy || undefined,
    'aria-disabled': blocked || undefined, 'aria-busy': busy || ariaBusy,
    onClickCapture(event: React.MouseEvent<HTMLButtonElement>) {
      if (blocked) { event.preventDefault(); event.stopPropagation(); return }
      onClickCapture?.(event)
    },
    onClick,
  }
  // Capture runs before the slotted link's click handler and before its default navigation.
  if (asChild) return <Slot {...shared} tabIndex={disabled && !busy ? -1 : props.tabIndex}>{children}</Slot>
  return <button type="button" {...shared} disabled={disabled && !busy}>
    <span className="ui-button-content">{children}</span>
    {busy !== undefined && <Spinner className="ui-button-spinner" aria-hidden="true" />}
  </button>
})

export const IconButton = React.forwardRef<HTMLButtonElement, Omit<ButtonProps, 'size' | 'aria-label'> & {
  'aria-label': string
}>(function IconButton(props, ref) {
  return <Button {...props} ref={ref} size="icon" />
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
  function Input({ className, type = 'text', invalid, 'aria-invalid': ariaInvalid, ...props }, ref) {
    return <input {...props} ref={ref} type={type} aria-invalid={invalid ?? ariaInvalid} className={cn('ui-input', className)} />
  })

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...props }, ref) {
    return <span className="ui-select-frame">
      <select ref={ref} className={cn('ui-select', className)} {...props} />
      <ChevronDown className="ui-select-caret" aria-hidden="true" />
    </span>
  })

export function Field({ id, label, help, error, errorId, describedBy, children }: {
  id?: string; label: React.ReactNode; help?: React.ReactNode; error?: string; errorId?: string; describedBy?: string
  children(props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }): React.ReactNode
}) {
  const generated = React.useId()
  const name = id ?? generated
  const helpId = `${name}-help`, messageId = errorId ?? `${name}-error`
  return <div className="ui-field">
    <label htmlFor={name}>{label}</label>
    {children({ id: name, 'aria-describedby': [error && messageId, help && helpId, describedBy].filter(Boolean).join(' ') || undefined,
      'aria-invalid': error ? true : undefined })}
    {help && <p id={helpId}>{help}</p>}
    {error && <p id={messageId} className="ui-field-error">{error}</p>}
  </div>
}

export function FieldGroup({ label, description, disabled, children, className }: {
  label: React.ReactNode; description?: React.ReactNode; disabled?: boolean
  children: React.ReactNode; className?: string
}) {
  const descriptionId = React.useId()
  return <fieldset disabled={disabled} aria-describedby={description ? descriptionId : undefined}
    className={cn('ui-field-group', className)}>
    <legend>{label}</legend>
    {description && <div id={descriptionId} className="ui-field-group-description">{description}</div>}
    {children}
  </fieldset>
}

export function ListDetailRow({ itemId, title, onSelect, selected = false, summary, meta, status, className }: {
  itemId: string; title: string; onSelect(id: string): void; selected?: boolean
  summary?: React.ReactNode; meta?: React.ReactNode; status?: React.ReactNode; className?: string
}) {
  return <Button variant="ghost" className={cn('ui-list-detail-row', className)} data-detail-source={itemId}
    aria-expanded={selected} onClick={() => onSelect(itemId)}>
    <span className="ui-list-detail-row-copy"><strong>{title}</strong>{summary && <span>{summary}</span>}</span>
    {meta && <span className="ui-list-detail-row-meta">{meta}</span>}
    {status && <span className="ui-list-detail-row-status">{status}</span>}
  </Button>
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
  local: ServerOff, remote: CloudOff, unavailable: ServerOff, timeout: AlertCircle }

export function PageState({ kind, title, detail, actions, heading = 'h1', focus = false, context, layout = 'group', skeleton = 'lines', announce = true }: {
  kind: keyof typeof stateIcons; title: string; detail?: React.ReactNode; actions?: React.ReactNode
  heading?: 'h1' | 'h2'; focus?: boolean; context?: React.ReactNode; layout?: 'group' | 'inset'
  skeleton?: 'lines' | 'access'; announce?: boolean
}) {
  const Heading = heading
  const Icon = stateIcons[kind]
  const titleId = React.useId()
  const titleRef = React.useRef<HTMLHeadingElement>(null)
  React.useLayoutEffect(() => {
    if (focus && titleRef.current?.getClientRects().length) titleRef.current.focus({ preventScroll: true })
  }, [focus, kind, title])
  const urgent = kind === 'error' || kind === 'permission' || kind === 'timeout'
  const role = !announce || focus ? undefined : urgent ? 'alert' : kind === 'loading' ? 'status' : undefined
  return <section className={`ui-page-state ui-page-state-${kind} ui-page-state-${layout}`} data-state={kind} aria-labelledby={titleId}>
    <div className="ui-state-body">
      <div className="ui-state-icon" aria-hidden="true">{Icon ? <Icon /> : <Spinner aria-hidden="true" />}</div>
      <div className="ui-state-copy" role={role} aria-atomic={role ? true : undefined}>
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
    actions={<IconButton variant="ghost" aria-label={t('action.close')} onClick={onClose}><X aria-hidden="true" /></IconButton>}>
    {message}
  </InlineNotice></div>
}

export function Tooltip({ className, tip, children, placement = 'above', ...props }:
  React.HTMLAttributes<HTMLSpanElement> & { tip: string; placement?: 'above' | 'below' }) {
  const id = React.useId()
  const [dismissed, setDismissed] = React.useState(false)
  const [touch, setTouch] = React.useState(false)
  const root = React.useRef<HTMLSpanElement>(null)
  React.useEffect(() => {
    const dismissHint = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && root.current?.matches(':hover, :focus-within, [data-touch]')) setDismissed(true)
    }
    const dismissOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setTouch(false)
    }
    document.addEventListener('keydown', dismissHint, true)
    document.addEventListener('pointerdown', dismissOutside, true)
    return () => {
      document.removeEventListener('keydown', dismissHint, true)
      document.removeEventListener('pointerdown', dismissOutside, true)
    }
  }, [])
  const child = React.isValidElement<{ 'aria-describedby'?: string }>(children) ? children : undefined
  const description = [child?.props['aria-describedby'], id].filter(Boolean).join(' ')
  return <span {...props} ref={root} className={cn('ui-tooltip', className)} data-placement={placement}
    data-dismissed={dismissed || undefined} data-touch={touch || undefined}
    onPointerEnter={event => { setDismissed(false); props.onPointerEnter?.(event) }}
    onPointerUp={event => {
      if (event.pointerType === 'touch') { setTouch(true); setDismissed(false) }
      props.onPointerUp?.(event)
    }}
    onFocus={event => { setDismissed(false); props.onFocus?.(event) }}>
    {child ? React.cloneElement(child, { 'aria-describedby': description }) : children}
    <span className="ui-tooltip-text" id={id} role="tooltip">{tip}</span>
  </span>
}

export function Kbd({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return <kbd className={cn('ui-kbd', className)} {...props} />
}

export function Switch({ className, checked = false, onCheckedChange, disabled, onClick, busy = false,
  readOnly = false, ...props }:
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> & {
    checked?: boolean; onCheckedChange?: (next: boolean) => void; busy?: boolean; readOnly?: boolean
  }) {
  return <button {...props} type="button" role="switch" aria-checked={checked} disabled={disabled}
    aria-busy={busy || undefined} aria-disabled={disabled || busy || readOnly || props['aria-disabled']}
    data-busy={busy || undefined} data-readonly={readOnly || undefined}
    className={cn('ui-switch', checked && 'on', className)}
    onClick={event => {
      if (busy || readOnly || props['aria-disabled'] === true || props['aria-disabled'] === 'true') {
        event.preventDefault()
        return
      }
      onClick?.(event)
      if (!event.defaultPrevented) onCheckedChange?.(!checked)
    }}>
    <span className="ui-switch-track" aria-hidden="true" />
  </button>
}

export function SwitchInput({ className, readOnly = false, onClick, ...props }:
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'role'>) {
  return <span className={cn('ui-switch', className)} data-readonly={readOnly || undefined}>
    <input {...props} className="ui-switch-input" type="checkbox" role="switch" readOnly={readOnly}
      aria-disabled={readOnly || props['aria-disabled']}
      onClick={event => { if (readOnly) event.preventDefault(); else onClick?.(event) }} />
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
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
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

export function ProgressState({ title, detail, value, className, label = title, heading: Title = 'strong' }: {
  title: string; detail?: string; value?: number; className?: string; label?: string; heading?: 'h1' | 'strong'
}) {
  const detailId = React.useId()
  const known = typeof value === 'number' && Number.isFinite(value)
  const percent = known ? Math.max(0, Math.min(100, value)) : undefined
  return <div className={cn('ui-progress', className)} data-indeterminate={!known || undefined}>
    <div><Title>{title}</Title>{detail && <span id={detailId}>{detail}</span>}</div>
    <progress className="ui-sr-only" aria-label={label} aria-describedby={detail ? detailId : undefined}
      max={100} value={percent} />
    <span className="ui-progress-track" aria-hidden="true">
      {percent !== undefined && <span className="ui-progress-fill" style={{ transform: `scaleX(${percent / 100})` }} />}
    </span>
  </div>
}

const slotLabels = {
  loading: 'ui.loadingPage', empty: 's2.state.empty', error: 'atlas.pageFailed',
  permission: 'atlas.permission', offline: 'atlas.state.offline',
  update: 's2.state.update', disabled: 's2.state.disabled',
} as const

type StateSlotProps = { scope?: 'page' | 'section' | 'row'; title?: string; detail?: React.ReactNode
  actions?: React.ReactNode; announce?: boolean; className?: string; ref?: React.Ref<HTMLDivElement> } & (
    | { kind: 'permission'; status?: 401 | 403 }
    | { kind: 'offline'; lastSuccessAt?: string | number | null }
    | { kind: 'update'; value?: number }
    | { kind: 'loading' | 'empty' | 'error' | 'disabled' }
  )

export function StateSlot(props: StateSlotProps) {
  const { kind, scope = 'section', detail, actions, announce = true, className, ref } = props
  const status = kind === 'permission' ? props.status : undefined
  const title = props.title ?? t(status === 401 ? 'err.sessionExpired' : slotLabels[kind])
  const wrapper = { ref, className: cn('ui-state-slot', className), 'data-state': kind, 'data-scope': scope }
  if (kind !== 'offline' && kind !== 'update' && kind !== 'disabled' && scope !== 'row') {
    return <div {...wrapper} data-status={status}>
      <PageState kind={kind} title={title} detail={detail} actions={actions} announce={announce}
        heading={scope === 'page' ? 'h1' : 'h2'} layout={scope === 'page' ? 'group' : 'inset'} />
    </div>
  }

  const role = announce ? (kind === 'error' || kind === 'permission' ? 'alert' : 'status') : undefined
  const tone = kind === 'error' ? 'error' : kind === 'permission' || kind === 'offline' ? 'warning' : 'neutral'
  const stamp = kind === 'offline' && props.lastSuccessAt != null ? new Date(props.lastSuccessAt) : null
  const lastSuccess = stamp && Number.isFinite(stamp.getTime()) ? stamp : null
  const Title = scope === 'page' ? 'h1' : 'strong'
  return <div {...wrapper} data-status={status}>
    <InlineNotice tone={tone} actions={actions}>
      <div role={role} aria-atomic={role ? true : undefined}>
        {kind === 'update' ? <ProgressState title={title} value={props.value} heading={Title} /> : <Title>{title}</Title>}
        {detail && <div>{detail}</div>}
        {kind === 'offline' && <div>{t('s2.state.lastSuccess')}{' '}
          {lastSuccess ? <time dateTime={lastSuccess.toISOString()}>
            {lastSuccess.toLocaleString(numLocale(), { dateStyle: 'medium', timeStyle: 'short' })}
          </time> : t('s2.state.lastSuccessUnknown')}
        </div>}
      </div>
    </InlineNotice>
  </div>
}
