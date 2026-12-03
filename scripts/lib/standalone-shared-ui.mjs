/** 仅转换独立端承载；渠道业务仍来自原插件页面。 */
import fs from 'node:fs'
import vm from 'node:vm'
let source = fs.readFileSync(new URL('../../client.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
function replaceOnce(from, to) {
  if (source.split(from).length !== 2) throw new Error(`共享页面替换位置改变：${from.slice(0, 90)}`)
  source = source.replace(from, to)
}
const anchor = '    exports.apply = apply'
if (source.split(anchor).length !== 2) throw new Error('共享页面导出位置改变')
source = source.replace(anchor, "    exports.standalone = { ChannelsPage, ChannelCard, EacAuth, useEacLogin, DICT, CSS, Tank, usePool, poolReading, capacityText, CHANNEL_PROVIDERS, LedgerPage, LogsPage, OptionalWorkbenchPanel, NativeExtensionPagesPanel }\n" + anchor)
const api = "try { return new URL('api/our-free-model', document.baseURI).pathname } catch { return '/api/our-free-model' }"
if (source.split(api).length !== 2) throw new Error('共享页面 API 位置改变')
source = source.replace(api, "return '/api/management'")
replaceOnce("api('/pool', { timeout: 25_000 })", "api('/eac/pool', { timeout: 25_000 })")
// 原页面 POST 空 body；独立管理接口要求 JSON 对象。
replaceOnce("...body === undefined ? {} : { body: JSON.stringify(body) },", "body: JSON.stringify(body ?? {}),")
// Keep the plugin hook intact and give its standalone copy the console's session-aware transport.
replaceOnce('    function useEacLogin({ t, summary, onAuth }) {', `    function useEacLogin({ t, summary, onAuth, request, canPoll, onPollForbidden }) {
      const post = (path, body, timeoutMs) => request(path, body ?? {}, undefined, { timeoutMs })`)
replaceOnce(`      const refresh = useCallback(() => {
        api('/eac/status', { timeout: 20_000 }).then(onAuth).catch(() => onAuth({ available: true, authorized: false, login: '', unverified: true }))
      }, [onAuth])`, '      const refresh = onAuth')
replaceOnce(`        if (pending === null) return undefined
        let alive = true
        let timer
        const poll = async () => {`, `        if (pending === null || !canPoll) return undefined
        const controller = new AbortController()
        let alive = true
        let timer
        const poll = async () => {`)
replaceOnce('            const result = await api(`/eac/login/poll?link=${encodeURIComponent(pending.link)}`, { timeout: 22_000 })',
  '            const result = await request(`/eac/login/poll?link=${encodeURIComponent(pending.link)}`, undefined, controller.signal, { timeoutMs: 22_000 })')
replaceOnce(`            const reason = String(error?.message ?? '')
            if (reason === 'cancelled') { updatePending(null); setNotice(''); return }
            // Never render response HTML, URL or credentials as diagnostics.
            const safe = /^gateway-http-\\d{3}$/.test(reason) ? \`HTTP \${reason.slice(-3)}\`
              : ['unreachable', 'malformed', 'not-writable', 'cancelled', 'no-lane', 'bad-link', 'timeout'].includes(reason) ? reason : 'unreachable'
            setNotice(reason === 'not-writable' ? t('eac.saveFailed') : t('eac.pollFailed').replace('{reason}', safe))`, `            if (error?.status === 401 || error?.status === 410) {
              updatePending(null)
              setNotice('')
              return
            }
            if (error?.status === 403) {
              updatePending(null)
              setNotice('')
              onPollForbidden(error)
              return
            }
            setNotice(error?.eacPollNotWritable === true ? t('eac.saveFailed') : t('eac.pollFailed'))`)
replaceOnce(`        return () => { alive = false; clearTimeout(timer) }
      }, [pending, refresh])`, `        return () => {
          alive = false
          clearTimeout(timer)
          controller.abort()
        }
      }, [pending, refresh, request, canPoll, onPollForbidden])`)
replaceOnce("h(PageHero, { t, titleKey: 'dash.title', subKey: 'dash.sub' },",
  "h(PageHero, { title: t('dash.title'), sub: t('dash.sub') },")
// Keep the shared refresh controls, but show failures in both desktop tabs.
const ledgerError = "ledger.status === 'error' ? h('div', { className: 'ofm_callout', role: 'alert' }, ledger.error) : null,"
replaceOnce("        !loaded ? h('div', { className: 'ofm_chanwrap' }",
  "        " + ledgerError + "\n        ledger.status === 'loading' ? h('div', { className: 'ofm_chanwrap' }")
replaceOnce("        ledger.status === 'loading' ? h('div', { className: 'ofm_skel', style: { minHeight: 200 } }) : null,",
  "        " + ledgerError + "\n        ledger.status === 'loading' ? h('div', { className: 'ofm_skel', style: { minHeight: 200 } }) : null,")
let record
vm.runInNewContext(source, { window: { __ModuleLoader__: { load: value => { record = value } } } })
const shared = record.factory(() => ({})).standalone
const css = shared.CSS + `
.ofm_root{
 max-width:none;
}
.ofm_root button,.ofm_root input,.ofm_root select{font-family:inherit}
.ofm_root img{max-width:100%}
.ofm_root input,.ofm_root select{max-width:100%;padding:7px 9px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:white;color:inherit}
.ofm_root input[type=checkbox]{padding:0}
`

export function standaloneSharedUi() {
  return { name: '独立端共享渠道',
    resolveId(id) {
      if (id === 'ofm-shared-client' || id === 'ofm-provider-list') return '\0' + id
      if (id === 'ofm-shared-styles.css') return '\0' + id
    },
    load(id) {
      if (id === '\0ofm-shared-client') return `import * as React from 'react'; export const shared = (${record.factory.toString()})(() => React).standalone;`
      if (id === '\0ofm-shared-styles.css') return css
      if (id === '\0ofm-provider-list') return `export const providers = ${JSON.stringify(shared.CHANNEL_PROVIDERS)}`
    },
  }
}
