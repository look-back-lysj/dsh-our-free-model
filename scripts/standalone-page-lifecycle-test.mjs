import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { t, getLocale, numLocale } from '../packages/standalone/frontend/i18n.mjs'

const require = createRequire(new URL('../packages/standalone/package.json', import.meta.url))
let transformSync
try { ({ transformSync } = require('esbuild')) }
catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND' || process.env.OFM_REQUIRE_ESBUILD === '1') throw error
  console.log('ok  standalone-page-lifecycle skipped: esbuild is not installed (the offline job installs nothing)')
  process.exit(0)
}

const read = file => fs.readFileSync(new URL(`../packages/standalone/frontend/${file}`, import.meta.url), 'utf8')
const app = read('app.tsx')
const appCode = app.slice(app.indexOf('const NO_PLUGIN_PAGES'), app.indexOf('createRoot(document'))
const request = read('management.ts')
const requestCode = request.slice(request.indexOf('function redact'), request.indexOf('export function useManagementResource')).replace(/^export /gm, '')
const sessionCode = read('session-events.mjs').replaceAll('export function', 'function')

const slots = [], effects = []
let index = 0
const react = {
  useState(initial) {
    const at = index++
    if (!(at in slots)) slots[at] = typeof initial === 'function' ? initial() : initial
    return [slots[at], value => { slots[at] = typeof value === 'function' ? value(slots[at]) : value }]
  },
  useRef(value) { const at = index++; return slots[at] ??= { current: value } },
  useMemo(factory) { index++; return factory() },
  useEffect(effect, deps) {
    const at = index++, previous = slots[at]
    if (deps && previous?.deps?.length === deps.length && deps.every((value, i) => value === previous.deps[i])) return
    const next = { deps }
    slots[at] = next
    effects.push(() => { previous?.cleanup?.(); next.cleanup = effect() })
  },
}
const summary = { settings: { enabled: true }, catalog: [], networkMode: 'fixture', plugins: { pages: [] } }
const flush = async () => {
  for (const effect of effects.splice(0)) effect()
  await new Promise(resolve => setImmediate(resolve))
}
const makeResponse = (value, status = 200) => ({ ok: status < 400, status, json: async () => value })
const normalFetch = async url => makeResponse(url.endsWith('/summary') ? summary : { models: [], days: [], acknowledged: true })
const location = { hash: '', hostname: '127.0.0.1' }
const assignHash = (_state, _title, hash) => { location.hash = hash }
const window = Object.assign(new EventTarget(), { scrollTo() {}, setInterval() { return 1 }, clearInterval() {} })
const componentNames = ['AppShell', 'SponsorNotice', 'Overview', 'Workspace', 'Connection', 'LoadingScreen', 'LoginScreen',
  'DisclaimerDialog', 'Agents', 'Providers', 'Library', 'Routing', 'Plugins', 'PluginPage', 'InlineNotice', 'LiveRegion', 'PageState', 'Button']
const context = {
  ...react, useLayoutEffect: react.useEffect,
  ...Object.fromEntries(componentNames.map(name => [name, name])),
  h: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }), Fragment: 'fragment',
  t, getLocale, numLocale, location, window, history: { pushState: assignHash, replaceState: assignHash },
  AbortSignal, CustomEvent, URLSearchParams, document: { hidden: false }, navigator: { onLine: true },
  navigationFor: pages => ['overview', 'workspace', 'plugins', 'models', 'usage', 'channels', 'eac', 'settings', 'connection', ...pages.map(page => page.id)],
  pageIdsFor: navigation => navigation, hashPage: hash => hash.slice(2), pageHref: page => '#/' + page,
  permissionMatches: () => false, isCorePage: () => false, fetch: normalFetch,
}
vm.createContext(context)
const compiled = transformSync(sessionCode + requestCode + appCode + '\nglobalThis.testApp = App', {
  loader: 'tsx', jsxFactory: 'h', jsxFragment: 'Fragment',
})
vm.runInContext(compiled.code, context)
const render = () => { index = 0; return context.testApp() }
const all = tree => tree && typeof tree === 'object' ? [tree, ...tree.children.flatMap(all)] : []
render(); await flush()
let tree = render()
const navigate = page => { tree.props.onNavigate(page); tree = render() }
const lazyPage = name => all(tree).find(node => node.type.name === 'LazyPage' && node.props.name === name)

navigate('workspace')
assert.ok(all(tree).some(node => node.type === 'Workspace'), '模型工作台必须可达（#678）')
navigate('settings')
await flush()
assert.equal(lazyPage('settings').props.active, true)
navigate('models')
await flush()
assert.equal(lazyPage('settings').props.active, false, '切页后保留设置草稿，停止非活动页面任务')
assert.equal(lazyPage('models').props.active, true)
navigate('connection')
const keyHost = all(tree).find(node => node.type === 'Connection').props.host
navigate('usage')
assert.equal(lazyPage('models').props.active, false, '模型筛选状态在切页后保留')
assert.ok(!all(tree).some(node => node.type === 'Connection'), '密钥页离开后卸载')
navigate('channels')
assert.equal(all(tree).find(node => node.type.name === 'ChannelMount').props.key, 'channels')
navigate('eac')
assert.equal(all(tree).find(node => node.type.name === 'ChannelMount').props.key, 'eac', '更换渠道容器以隔离嵌套根')

let releaseOldKey
context.fetch = async url => url.endsWith('/key') ? new Promise(resolve => { releaseOldKey = resolve }) : makeResponse({})
const oldKey = keyHost.getApiKey().catch(error => error)
await keyHost.logout()
tree = render()
assert.equal(tree.type, 'LoginScreen')
context.fetch = normalFetch
await tree.props.onLogin('test')
await flush()
tree = render()
assert.equal(tree.type, 'AppShell')
releaseOldKey(makeResponse({ error: '旧会话已过期' }, 401))
await oldKey
tree = render()
assert.equal(tree.type, 'AppShell', '旧会话迟到的 401 不得登出新会话')

console.log('standalone-page-lifecycle: esbuild 已编译真实源码。工作台、草稿、筛选、密钥卸载、嵌套根与迟到 401 断言通过')
