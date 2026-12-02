import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = relative => fs.readFileSync(new URL('../' + relative, import.meta.url), 'utf8')
const tokens = read('packages/standalone/frontend/system/tokens.css')

function tokensByTheme(css) {
  const light = {}
  const dark = {}
  const root = /^\s*:root(\[data-theme="dark"\])?\s*\{([^{}]*)\}/gm
  const declaration = /(--[\w-]+)\s*:\s*([^;]+);/g
  for (const [, selector, block] of css.matchAll(root)) {
    const theme = selector ? dark : light
    for (const [, name, value] of block.matchAll(declaration)) theme[name] = value.trim()
  }
  return { light, dark: { ...light, ...dark } }
}

const common = {
  '--workspace': '--bg-1',
  '--surface': '--atlas-group',
  '--ink': '--fg-0',
  '--muted': '--fg-1',
  '--line': '--line-2',
  '--accent': '--accent',
  '--font': '--font-sans',
}
const shared = ['--s-1', '--s-2', '--s-4', '--s-5', '--s-6', '--r-1', '--r-4', '--dur-2']
const errorOnly = ['--s-3', '--r-2', '--r-3', '--target', '--focus-size', '--focus-offset']

function comparePage(name, html, reference) {
  const embedded = tokensByTheme(html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '')
  const recovery = name === 'error.html'
  const commonPairs = Object.entries(common)
  const sameNames = recovery ? [...shared, ...errorOnly] : shared
  for (const theme of ['light', 'dark']) {
    const expected = reference[theme]
    const pairs = [...commonPairs, ...sameNames.map(token => [token, token])]
    if (recovery) pairs.push(['--control', theme === 'dark' ? '--bg-3' : '--bg-2'])
    for (const [local, canonical] of pairs) {
      const raw = expected[canonical]
      const alias = raw?.match(/^var\((--[\w-]+)\)$/)?.[1]
      const value = alias ? expected[alias] : raw
      assert.ok(value, 'Main tokens missing ' + theme + ' ' + canonical)
      assert.equal(embedded[theme][local], value, name + ' ' + theme + ' ' + local + ' must match ' + canonical)
    }
  }
}

const reference = tokensByTheme(tokens)
const directory = 'packages/desktop/splash/'
const splash = read(directory + 'splash.html')
comparePage('splash.html', splash, reference)
comparePage('error.html', read(directory + 'error.html'), reference)
assert.throws(() => comparePage('splash.html', splash.replace(/--accent:\s*[^;]+;/, '--accent: transparent;'), reference),
  /splash\.html light --accent must match --accent/)
console.log('desktop-shell-tokens: splash and error in both themes match the standalone tokens; drift probe rejected')
