import { useCallback, useEffect, useRef, useState } from 'react'
import { t, getLocale } from './i18n.mjs'
import { reportAccessFailure, sessionGeneration } from './session-events.mjs'

function redact(value: string, body: unknown): string {
  const secrets: string[] = []
  const collect = (entry: unknown) => {
    if (typeof entry === 'string' && entry) secrets.push(entry)
    else if (entry && typeof entry === 'object') Object.values(entry).forEach(collect)
  }
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>
    collect(record.credentials)
    collect(record.apiKey)
    collect(record.key)
    collect(record.bootstrapToken)
  }
  const marker = t('manage.redacted')
  return secrets.reduce((text, secret) => text.split(secret).join(marker), value)
    .replace(/\b(?:sk-|AIza|Bearer\s+)[\w.-]{8,}/gi, marker)
}

const displayableMessage = Symbol()
const businessFailures = new WeakMap<Error, { ok: false; message?: string }>()

export function businessFailureResult(error: unknown) {
  return error instanceof Error ? businessFailures.get(error) : undefined
}

function withDisplayMessage<T extends Error>(error: T) {
  return Object.assign(error, { [displayableMessage]: true })
}

/** 为前端字典中的校验提示保留原文。 */
export function localizedFailure(key: string, values?: Record<string, string>) {
  return withDisplayMessage(new Error(values ? t.format(key, values) : t(key)))
}

function publicDiagnostic(value: unknown): string | undefined {
  return typeof value === 'string' && value.length <= 64 && /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(value)
    ? value : undefined
}

function diagnosticInText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  return String(value).match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g)?.find(token => publicDiagnostic(token))
}

/**
 * 服务端字段里的自由文本只用于英文界面。中文界面使用本地原因，并保留可公开的诊断码；
 * 不因为句子中碰巧含有汉字就把服务端原文整段透传。
 */
export function localizedServerText(value: unknown, fallbackKey: string) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return ''
  if (getLocale() === 'en') return text
  const summary = t(fallbackKey)
  const code = diagnosticInText(text)
  return code ? `${summary} ${t.format('manage.diagnosticCode', { code })}` : summary
}

function failureText(reason: unknown, fallback: string, code?: string, body?: unknown) {
  // 后端与浏览器的自由文本只用于英文界面。中文原因来自本地字典。
  const summary = getLocale() === 'en' && typeof reason === 'string' && reason.trim() ? redact(reason, body) : fallback
  return code && redact(code, body) === code && !summary.includes(code)
    ? `${summary} ${t.format('manage.diagnosticCode', { code })}` : summary
}

function statusMessage(status: number) {
  return t.format(status >= 500 ? 'manage.serviceUnavailable' : 'manage.requestFailed', { status })
}

function responseFallback(status: number, value: any, path: string | undefined, body: unknown) {
  if (value === undefined) return t.format('manage.invalidResponse', { status })
  if (path === '/session' && status === 401) {
    const usedLink = body && typeof body === 'object' && 'bootstrapToken' in body
    return t(usedLink ? 'login.invalidLink' : 'login.invalidToken')
  }
  if (path === '/login/terminal' && status === 429) return t('login.terminalCooldown')
  if (value?.ok === false && status < 400) return t('manage.failed')
  return statusMessage(status)
}

export function responseFailure(status: number, value: any, body?: unknown, path?: string) {
  const reason = value?.error?.message ?? value?.error ?? value?.message
  const code = publicDiagnostic(value?.error?.code) ?? publicDiagnostic(value?.code) ?? publicDiagnostic(reason)
  const eacPollNotWritable = status === 502 && path === '/eac/login/poll' && value?.error === 'not-writable'
  const detail = typeof reason === 'string' ? reason : ''
  let installKey: string | undefined
  if (status === 400 && path === '/plugins/install') {
    if (code === 'PLUGIN_DIGEST_MISMATCH' || / does not match its signed digest\b/i.test(detail)) installKey = 'px.installDigestFailed'
    else if (code === 'PLUGIN_SIZE_MISMATCH' || / is \d+ (?:bytes|characters), the registry signed \d+$/i.test(detail)) installKey = 'px.installSizeFailed'
    else if (code === 'PLUGIN_SCAN_FAILED' || detail.startsWith('the extension failed its pre-install scan:')) installKey = 'px.installScanFailed'
  }
  const message = installKey
    ? failureText(undefined, t(installKey), code, body)
    : failureText(reason, responseFallback(status, value, path, body), code, body)
  return withDisplayMessage(Object.assign(new Error(message), { status, code, eacPollNotWritable }))
}

/**
 * 请求管理接口。
 *
 * `signOutOn401` 决定 401 是否要踢掉整个控制台会话。默认要（管理会话确实过期了），
 * 但反馈页的 401 是"GitHub 登录失效"，不是"管理会话失效" —— 那种情况踢到登录页会
 * 让用户丢掉已经写好的反馈正文，而重连 GitHub 本来只需要在页面里点一下。
 */
export async function management<T>(path: string, body?: unknown, signal?: AbortSignal, options?: {
  signOutOn401?: boolean; timeoutMs?: number
}): Promise<T> {
  const epoch = sessionGeneration()
  const method = body === undefined ? 'GET' : 'POST'
  const timeout = AbortSignal.timeout(options?.timeoutMs ?? 30000)
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
  const response = await fetch(`/api/management${path}`, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'x-ofm-lang': getLocale(), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: requestSignal,
  }).catch(error => { throw requestFailure(error) })
  const value = await response.json().catch(() => undefined)
  if (requestSignal.aborted) throw requestFailure(requestSignal.reason)
  if (epoch !== sessionGeneration()) throw localizedFailure('err.sessionChanged')
  // Publish the EAC operation without its pending login link.
  const endpoint = path.startsWith('/eac/') ? path.split('?', 1)[0] : path
  if (response.status !== 401 || options?.signOutOn401 !== false) {
    const operation = body && typeof body === 'object' && 'method' in body && typeof body.method === 'string' ? body.method : undefined
    reportAccessFailure(response.status, epoch, { path: endpoint, method, operation })
  }
  if (!response.ok || value === undefined || value?.ok === false) {
    const error = responseFailure(response.status, value, body, endpoint)
    if (response.ok && value?.ok === false) {
      const message = typeof value.message === 'string' ? redact(value.message, body) : undefined
      businessFailures.set(error, { ok: false, message })
    }
    throw error
  }
  return value as T
}

function networkMessage() {
  return t(typeof navigator !== 'undefined' && navigator.onLine === false ? 'manage.networkOffline' : 'manage.networkUnavailable')
}

function requestFailure(reason: unknown) {
  if (reason instanceof TypeError) return withDisplayMessage(new TypeError(networkMessage()))
  return withDisplayMessage(Object.assign(new Error(failureMessage(reason)), { name: reason instanceof Error ? reason.name : 'Error' }))
}

export const failureMessage = (error: unknown) => {
  if (!(error instanceof Error)) return t('manage.failed')
  if (displayableMessage in error) return error.message
  if (error.name === 'TimeoutError') return t('manage.timeout')
  if (error.name === 'AbortError') return t('manage.cancelled')
  if (error instanceof TypeError && /(?:fetch|network|load failed)/i.test(error.message)) {
    return networkMessage()
  }
  const status = 'status' in error && typeof error.status === 'number' ? error.status : undefined
  const code = publicDiagnostic('code' in error ? error.code : undefined) ?? publicDiagnostic(error.message)
  return failureText(error.message, status ? statusMessage(status) : t('manage.failed'), code)
}

export function useManagementResource<T>(path: string, active: boolean) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const controller = useRef<AbortController | undefined>(undefined)
  const live = useRef(false)
  const reload = useCallback(async () => {
    if (!live.current) return
    controller.current?.abort()
    const next = new AbortController()
    controller.current = next
    setLoading(true)
    try {
      const value = await management<T>(path, undefined, next.signal)
      if (!next.signal.aborted && live.current) { setData(value); setError('') }
    } catch (reason) {
      if (!next.signal.aborted && live.current) setError(failureMessage(reason))
    } finally { if (!next.signal.aborted && live.current) setLoading(false) }
  }, [path])
  useEffect(() => {
    live.current = active
    if (active) void reload()
    return () => { live.current = false; controller.current?.abort() }
  }, [active, reload])
  return { data, error, loading, reload }
}
