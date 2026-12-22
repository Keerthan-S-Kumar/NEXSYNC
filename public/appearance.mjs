// A classic head script so the saved palette is applied before the first paint.
(() => {
  const key = 'nexa-appearance-v1'
  const system = window.matchMedia('(prefers-color-scheme: dark)')
  const valid = value => ['system', 'light', 'dark'].includes(value)
  let mode = 'dark'
  try {
    const saved = localStorage.getItem(key)
    if (valid(saved)) mode = saved
  } catch { /* Private previews can disable browser storage. */ }

  function refresh() {
    const prefersDark = window.NexsyncDevice?.systemDark?.() ?? system.matches
    const dark = mode === 'dark' || (mode === 'system' && prefersDark)
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.querySelectorAll('select[data-appearance]').forEach(select => { select.value = mode })
    window.NexsyncDevice?.setDarkBars?.(dark)
  }
  function set(value, persist = true) {
    if (!valid(value) || value === mode) return
    mode = value
    if (persist) {
      try { localStorage.setItem(key, mode) } catch { /* Keep the session preference. */ }
    }
    refresh()
    window.dispatchEvent(new Event('nexsync-appearance'))
  }
  window.NexsyncAppearance = { get mode() { return mode }, set, refresh }
  refresh()
  document.addEventListener('DOMContentLoaded', refresh, { once: true })
  window.addEventListener('change', event => {
    if (event.target.matches?.('select[data-appearance]')) set(event.target.value)
  })
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) set(valid(event.newValue) ? event.newValue : 'dark', false)
  })
  system.addEventListener('change', refresh)
})()
