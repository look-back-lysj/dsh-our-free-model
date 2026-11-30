// 外部模块在 React 挂载前应用偏好，符合管理页 CSP。
let savedTheme, savedMotion
try {
  savedTheme = localStorage.getItem('ofm-theme')
  savedMotion = localStorage.getItem('ofm-motion')
} catch { /* 存储不可用时跟随系统。 */ }
const root = document.documentElement
const colors = window.matchMedia('(prefers-color-scheme: dark)')
const useSavedTheme = savedTheme === 'dark' || savedTheme === 'light'
root.dataset.themeSource = useSavedTheme ? 'user' : 'system'
root.dataset.theme = useSavedTheme ? savedTheme : colors.matches ? 'dark' : 'light'
root.dataset.motion = savedMotion === 'off' ? 'off' : 'on'
colors.addEventListener?.('change', event => {
  if (root.dataset.themeSource === 'system') root.dataset.theme = event.matches ? 'dark' : 'light'
})
