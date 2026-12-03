// 请求跨会话完成时，旧的响应不能污染新会话或发出 401/403 通知。
let generation = 0

export const eacPendingKey = 'ofm.eac.pending:/api/management'

export function sessionGeneration() { return generation }
export function advanceSession() { return ++generation }

export function reportAccessFailure(status, expected, detail) {
  if (generation === expected && (status === 401 || status === 403)) {
    window.dispatchEvent(new CustomEvent('ofm:access-failure', { detail: { status, ...detail } }))
  }
}
