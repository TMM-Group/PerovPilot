// Capture once, before React or any application data store is initialized.
// A full document navigation separates temporary state from the saved session.
export const temporary = new URLSearchParams(globalThis.location?.search || '').get('temporary') === '1'

export function switchSession() {
  const next = new URL(location.href)
  if (temporary) next.searchParams.delete('temporary')
  else next.searchParams.set('temporary', '1')
  location.replace(next.href)
}

export function deploymentGuide(lang) {
  return (
    'https://github.com/TMM-Group/PerovPilot/blob/main/docs/' +
    (lang === 'zh' ? 'deploy.zh-CN.md' : 'deploy.md')
  )
}
