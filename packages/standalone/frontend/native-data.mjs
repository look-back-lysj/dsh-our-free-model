/** Native account UI consumes application DTOs, never provider factories or vaults. */
export const channelKey = row => JSON.stringify([row.packageId, row.providerId])
export const accountKey = ref => JSON.stringify([ref.packageId, ref.providerId, ref.accountId])
export const authPending = session => !!session && ['pending', 'waiting'].includes(session.state)
export const sessionParams = session => ({ transactionId: session.transactionId, nonce: session.nonce, ...(session.callbackUri ? { callbackUri: session.callbackUri } : {}) })
export const publicModelId = (scope, model) => 'subscription:native:' + [scope.packageId, scope.providerId, model.id].map(encodeURIComponent).join(':')
export const pageKey = page => JSON.stringify([page.packageId, page.kind, page.id])
export const nativeHttpStatus = reason => typeof reason?.status === 'number' ? reason.status : undefined
export const nativeDiagnostic = reason => {
  const source = typeof reason === 'string' ? reason : reason?.code ?? reason?.message
  return typeof source === 'string' ? source.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g)?.find(code => code.length <= 64) : undefined
}
export const importKindFor = method => (method?.inputSchema?.properties?.selection?.['x-ofm-importKind'] ?? method?.extensions?.importKind) === 'cli' ? 'cli' : 'desktop'

const actionEffectsZh = new Map([
  ['May claim the upstream CodingPlan entitlement using Max, Pro, then Lite order.', '可能按 Max → Pro → Lite 的顺序领取符合条件的 CodingPlan 权益。'],
  ['May claim daily token grants', '可能领取每日 Token 额度。'],
  ['May require an interactive captcha in the ZCode app', '可能需要在 ZCode 应用内完成人机验证。'],
  ['daily-checkin', '提交当日签到。'],
  ['campaign-account-activity', '可能记录活动账户行为。'],
  ['upstream-audio-transcription', '音频将由上游服务转写。'],
  ['claim-campaign-benefit', '领取符合条件的活动权益。'],
  ['May grant daily credits', '可能领取每日积分。'],
  ['May claim a one-time desktop onboarding grant', '可能领取一次性的桌面端新手奖励。'],
  ['claim-daily-credits', '领取每日积分。'],
])

/**
 * @param {string[]} effects
 * @param {string} locale
 * @returns {string[]}
 */
export function actionEffectsForLocale(effects, locale) {
  if (locale === 'en') return effects
  return [...new Set(effects.map(effect => actionEffectsZh.get(effect)
    ?? (/\p{Script=Han}/u.test(effect) ? effect : '此操作还可能产生扩展包声明的影响。')))]
}

export function parseImportSnapshot(source, byteLength) {
  if (!Number.isSafeInteger(byteLength) || byteLength < 1 || byteLength > 192 * 1024) throw new Error('IMPORT_FILE_SIZE_INVALID')
  let value
  try { value = JSON.parse(source.replace(/^\uFEFF/, '')) } catch { throw new Error('IMPORT_JSON_INVALID') }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('IMPORT_JSON_OBJECT_REQUIRED')
  return value
}

export function inputFields(schema = {}) {
  const required = new Set(schema.required ?? [])
  return Object.entries(schema.properties ?? {}).map(([id, value]) => ({
    ...value, id, label: value.title ?? id, required: required.has(id),
    sensitive: value.format === 'password' || /key|token|password|secret|code|selection/i.test(id),
    supported: ['string', 'number', 'integer', 'boolean'].includes(value.type),
  }))
}

export function formInput(schema = {}, values = {}) {
  const result = {}
  for (const field of inputFields(schema)) {
    const raw = values[field.id] ?? field.default
    if (raw === undefined || raw === '') {
      if (field.required) throw new Error(`INPUT_REQUIRED: ${field.label}`)
      continue
    }
    if (!field.supported) throw new Error(`INPUT_UNSUPPORTED: ${field.label}`)
    const value = field.type === 'boolean' ? raw === true || raw === 'true' : field.type === 'string' ? String(raw) : Number(raw)
    if (typeof value === 'number' && (!Number.isFinite(value) || field.type === 'integer' && !Number.isInteger(value))) throw new Error(`INPUT_INVALID: ${field.label}`)
    if (field.enum && !field.enum.includes(value)) throw new Error(`INPUT_INVALID: ${field.label}`)
    result[field.id] = value
  }
  return result
}

export function presentationUrl(value) {
  try {
    const url = new URL(value)
    if (url.username || url.password || !(url.protocol === 'https:' || url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))) return null
    return url.href
  } catch { return null }
}

/** An aborted browser flow cancels its HTTP request; waiting sessions need auth.cancel. */
export async function nativeRpc(request, scope, method, params = {}, signal) {
  try {
    return await request('/native/rpc', { ...(scope ? { packageId: scope.packageId, providerId: scope.providerId } : {}), method, params }, signal, { timeoutMs: method === 'auth.begin' || method === 'auth.step' ? 660000 : 60000 })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    const original = error instanceof Error ? error.message : 'NATIVE_REQUEST_FAILED'
    let message = original
    const redact = value => {
      if (typeof value === 'string' && value) message = message.split(value).join('[redacted]')
      else if (value && typeof value === 'object') Object.values(value).forEach(redact)
    }
    redact(params.input)
    redact(params.value)
    redact(params.nonce)
    redact(params.callbackUri)
    // Keep the management error's HTTP status, localized message and native
    // network error type when its text did not require additional redaction.
    if (error instanceof Error && message === original) throw error
    throw Object.assign(new Error(message), { status: nativeHttpStatus(error), name: error?.name ?? 'Error' })
  }
}
