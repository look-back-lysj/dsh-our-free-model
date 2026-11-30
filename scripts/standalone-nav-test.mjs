import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = file => fs.readFileSync(new URL(`../packages/standalone/frontend/${file}`, import.meta.url), 'utf8')
const descriptor = read('navigation.ts')
const shell = read('components/shell.tsx')
const command = read('components/command-palette.tsx')
const app = read('app.tsx')

const block = /const CORE_NAVIGATION: Space\[\] = \[([\s\S]*?)\n\]/.exec(descriptor)
assert.ok(block, '导航空间有一个登记入口')
const ids = [...block[1].matchAll(/\bid:\s*'([a-z-]+)',\s*key:\s*'nav\.[^']+'|\bid:\s*'(native)',\s*key:/g)]
  .map(match => match[1] ?? match[2])
assert.equal(new Set(ids).size, ids.length, '页面 ID 不得重复')
for (const id of ['overview', 'workspace', 'models', 'usage', 'settings', 'connection', 'agents', 'library',
  'channels', 'native', 'eac', 'providers', 'routing', 'plugins', 'sponsor', 'updates']) assert.ok(ids.includes(id), `保留已有页面 ${id}`)
for (const space of ['observe', 'connect', 'catalog', 'extensions', 'system']) assert.match(block[1], new RegExp(`id: '${space}', key: 'atlas\\.${space}'`))
assert.match(descriptor, /return navigation\.flatMap\(space => space\.items\.map\(item => item\.id\)\)/)
assert.match(descriptor, /const plugins = pluginPages\.filter/)
assert.match(descriptor, /space\.id === 'extensions' \? plugins/)
assert.match(app, /summary\?\.plugins\?\.pages/)
assert.match(app, /navigationFor\(pluginPages\)/)
assert.match(app, /pageIdsFor\(navigation\)/)
assert.match(app, /pageIds\.includes\(next\)/)
assert.match(app, /pluginPages\.find\(entry => entry\.id === page\)/)
assert.match(app, /<PluginPage key=\{page\} page=\{pluginPage\}/)
assert.match(shell, /space\.items\.map/)
assert.match(command, /navigation\.flatMap\(space => space\.items\.map/)
assert.match(descriptor, /FEEDBACK_ENABLED = false/)
assert.match(descriptor, /FEEDBACK_ENABLED \? \[\{ id: 'feedback'/)
assert.ok(!block[1].includes("id: 'feedback'"))
assert.match(app, /case 'feedback': if \(FEEDBACK_ENABLED\)/)
assert.match(read('plugin-page.tsx'), /sandbox="allow-scripts"/)
console.log('standalone-nav: 五空间、稳定页面 ID、单一白名单、摘要插件页、沙箱与反馈隐藏通过')
