import { cachePrefix, inScope, sheetFor, version } from './assets/offline-model.js'

const scope = self.registration.scope
const prefix = cachePrefix(scope)
const name = prefix + version
const shell = [
    'index.html', 'introducao.html', 'laboratorios.html', 'comandos.html', 'inspector.html',
    'acessibilidade.html', 'offline.html', 'manifest.webmanifest', 'assets/mark.svg',
    'assets/archive.css', 'assets/switchlab.css', 'assets/utilities.css', 'assets/icons.css',
    'assets/icons-fill.woff', 'assets/icons-regular.woff', 'assets/rack.svg', 'assets/rack-view.js',
    'assets/reference.js', 'assets/search.js', 'assets/offline.js',
    'assets/observations.js', 'assets/observations-model.js',
]

self.addEventListener('install', event => {
    event.waitUntil(caches.open(name).then(cache => cache.addAll(shell.map(path => new URL(path, scope).href))))
})

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const keys = await caches.keys()
        await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== name).map(key => caches.delete(key)))
        await self.clients.claim()
    })())
})

async function navigation(request, cache) {
    try {
        return await fetch(request)
    } catch {
        const sheet = sheetFor(scope, request.url)
        if (sheet) {
            const entry = await cache.match(sheet)
            if (entry) return entry
        }
        const fallback = await cache.match(new URL('offline.html', scope).href)
        if (!fallback) return Response.error()
        const html = (await fallback.text()).replace('<head>', '<head><base href="' + scope + '">')
        return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
    }
}

self.addEventListener('fetch', event => {
    const { request } = event
    if (request.method !== 'GET' || !inScope(scope, request.url)) return
    event.respondWith((async () => {
        const cache = await caches.open(name)
        if (request.mode === 'navigate') return navigation(request, cache)
        const hit = await cache.match(request)
        if (hit) return hit
        const response = await fetch(request)
        if (response.ok && ['/assets/rack.js', '/assets/rack.css'].some(path => new URL(request.url).pathname === new URL('.' + path, scope).pathname)) {
            await cache.put(request, response.clone())
        }
        return response
    })())
})
