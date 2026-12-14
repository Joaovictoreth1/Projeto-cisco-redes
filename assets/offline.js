if ('serviceWorker' in navigator && isSecureContext) {
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url), { type: 'module' }).catch(() => {})
}
