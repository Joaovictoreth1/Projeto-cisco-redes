import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import { cachePrefix, inScope, sheetFor, version } from '../../assets/offline-model.js'

const file = await readFile(new URL('../../sw.js', import.meta.url), 'utf8')
const source = file.replace(/^import[^\n]*\n/, '')
const scope = 'https://example.invalid/Projeto-cisco-redes/'
const name = cachePrefix(scope) + version

function setup({ offline = false } = {}) {
    const listeners = new Map()
    const storage = new Map()
    const deleted = []
    const cached = new Map()
    const requests = []
    let claims = 0
    const assets = {
        addAll: urls => urls.forEach(url => cached.set(url, new Response(url))),
        match: request => cached.get(request.url ?? request)?.clone(),
        put: (request, response) => cached.set(request.url, response),
    }
    storage.set(name, assets)
    runInNewContext(source, {
        URL, Response, cachePrefix, inScope, sheetFor, version,
        self: {
            registration: { scope },
            addEventListener: (type, callback) => listeners.set(type, callback),
            clients: { claim() { claims += 1 } },
        },
        caches: {
            open: async key => storage.get(key),
            keys: async () => [...storage.keys()],
            delete: async key => { deleted.push(key); storage.delete(key) },
        },
        fetch: async request => {
            requests.push(request.url)
            if (offline) throw Error('offline')
            return new Response(request.url, { status: request.url.endsWith('/missing') ? 404 : 200 })
        },
    })
    function dispatch(type, event = {}) {
        let pending
        const hold = promise => { pending = promise }
        listeners.get(type)({ ...event, waitUntil: hold, respondWith: hold })
        return pending
    }
    function request(path, options = {}) {
        return dispatch('fetch', {
            request: { method: 'GET', mode: 'cors', url: new URL(path, scope).href, ...options },
        })
    }
    return { cached, deleted, dispatch, request, requests, storage, claims: () => claims }
}

test('installation intentionally leaves both 3D assets out of the precache', async () => {
    const worker = setup()
    await worker.dispatch('install')
    assert(worker.cached.has(scope + 'index.html'))
    assert(worker.cached.has(scope + 'assets/rack.svg'))
    assert(worker.cached.has(scope + 'assets/observations.js'))
    assert(!worker.cached.has(scope + 'assets/rack.js'))
    assert(!worker.cached.has(scope + 'assets/rack.css'))
})

test('activation claims clients and removes only old versions in the same deployment', async () => {
    const worker = setup()
    const previous = cachePrefix(scope) + 'old'
    const other = cachePrefix('https://example.invalid/Projeto-cisco-redes-extra/') + 'old'
    worker.storage.set(previous, {})
    worker.storage.set(other, {})
    worker.storage.set('other-app', {})
    await worker.dispatch('activate')
    assert.deepEqual(worker.deleted, [previous])
    assert(worker.storage.has(other))
    assert(worker.storage.has('other-app'))
    assert(worker.storage.has(name))
    assert.equal(worker.claims(), 1)
})

test('requests outside the deployment or using a non-GET method pass through', () => {
    const worker = setup()
    assert.equal(worker.request('https://other.invalid/Projeto-cisco-redes/'), undefined)
    assert.equal(worker.request('/Projeto-cisco-redes-extra/'), undefined)
    assert.equal(worker.request('index.html', { method: 'POST' }), undefined)
    assert.deepEqual(worker.requests, [])
})

test('online navigation does not mask an HTTP 404', async () => {
    const worker = setup()
    const response = await worker.request('missing', { mode: 'navigate' })
    assert.equal(response.status, 404)
    assert.equal(await response.text(), scope + 'missing')
})

test('offline deep links use the cached simulator and nested failures get the base URL', async () => {
    const worker = setup({ offline: true })
    worker.cached.set(scope + 'index.html', new Response('Workbench'))
    worker.cached.set(scope + 'offline.html', new Response('<head><title>Offline</title></head>'))
    const preset = await worker.request('index.html?lab=dhcp_lab', { mode: 'navigate' })
    assert.equal(await preset.text(), 'Workbench')
    const fallback = await worker.request('nested/missing', { mode: 'navigate' })
    assert.equal(fallback.status, 503)
    assert.match(fallback.headers.get('Content-Type'), /text\/html/)
    assert.equal(await fallback.text(), '<head><base href="' + scope + '"><title>Offline</title></head>')
})

test('the optional model is stored only after a successful request and is reused', async () => {
    const worker = setup()
    for (const path of ['assets/rack.css', 'assets/rack.js']) {
        const response = await worker.request(path)
        assert.equal(await response.text(), scope + path)
        assert(worker.cached.has(scope + path))
        const second = await worker.request(path)
        assert.equal(await second.text(), scope + path)
    }
    await worker.request('assets/not-a-model.js')
    assert(!worker.cached.has(scope + 'assets/not-a-model.js'))
    assert.deepEqual(worker.requests, ['assets/rack.css', 'assets/rack.js', 'assets/not-a-model.js'].map(path => scope + path))
})
