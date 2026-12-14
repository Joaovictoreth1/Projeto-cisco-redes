export const version = 'v1'

export function cachePrefix(scope) {
    return 'switchlab:' + new URL(scope).pathname + ':'
}

export function inScope(scope, url) {
    const root = new URL(scope)
    const target = new URL(url)
    return target.origin === root.origin && target.pathname.startsWith(root.pathname)
}

export function sheetFor(scope, url) {
    const root = new URL(scope)
    const target = new URL(url)
    const path = target.pathname.slice(root.pathname.length)
    if (!path || path === 'index.html') return new URL('index.html', root).href
    if (!['introducao.html', 'laboratorios.html', 'comandos.html', 'inspector.html', 'acessibilidade.html', 'offline.html'].includes(path)) return null
    return new URL(path, root).href
}
