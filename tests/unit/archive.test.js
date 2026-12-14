import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { matches, tokens } from '../../assets/search.js'
import { cachePrefix, inScope, sheetFor } from '../../assets/offline-model.js'

const scope = 'https://example.invalid/Projeto-cisco-redes/'
const root = new URL('../../', import.meta.url)
const file = name => readFile(new URL(name, root), 'utf8')

test('search treats accented words and punctuation as equivalent', () => {
    assert.deepEqual(tokens('Configuração, IPv4 / DHCP'), ['configuracao', 'ipv4', 'dhcp'])
    assert(matches('Solicita um endereço ao DHCP simulado.', 'endereco, dhcp'))
    assert(matches('Roteador e switch', 'rot, sw'))
})

test('search requires every word, in any order', () => {
    assert(matches('show ip interface brief', 'brief show'))
    assert(!matches('show ip interface brief', 'brief route'))
    assert(!matches('shutdown', 'down'))
})

test('empty and punctuation-only queries return all entries', () => {
    assert(matches('ipconfig', ''))
    assert(matches('ipconfig', ' / ,. '))
})

test('workers scope storage to their Pages deployment', () => {
    assert.equal(cachePrefix(scope), 'switchlab:/Projeto-cisco-redes/:')
    assert.notEqual(cachePrefix(scope), cachePrefix('https://example.invalid/outro/'))
    assert(inScope(scope, scope + 'assets/archive.css'))
    assert(!inScope(scope, 'https://example.invalid/Projeto-cisco-redes-extra/index.html'))
    assert(!inScope(scope, 'https://other.invalid/Projeto-cisco-redes/'))
})

test('offline navigation preserves the original preset URL but looks up the index shell', () => {
    assert.equal(sheetFor(scope, scope + '?lab=dhcp_lab'), scope + 'index.html')
    assert.equal(sheetFor(scope, scope + 'index.html?lab=mesh_wan#workspace'), scope + 'index.html')
    assert.equal(sheetFor(scope, scope + 'comandos.html?x=1'), scope + 'comandos.html')
    assert.equal(sheetFor(scope, scope + 'assets/archive.css'), null)
    assert.equal(sheetFor(scope, scope + 'nested/lost'), null)
})

test('manifest can launch under the project path without falling through to the domain root', async () => {
    const manifest = JSON.parse(await file('manifest.webmanifest'))
    assert.equal(new URL(manifest.start_url, scope).href, scope)
    assert.equal(new URL(manifest.scope, scope).href, scope)
    assert.equal(new URL(manifest.id, scope).href, scope)
    await Promise.all(manifest.icons.map(icon => file(icon.src)))
})

test('every guide links to an existing preset, and the fixed guided set covers all presets', async () => {
    const index = await file('index.html')
    const options = [...index.matchAll(/<option value="(default|dual_lan|mesh_wan|dhcp_lab)"/g)].map(match => match[1])
    for (const name of ['introducao.html', 'laboratorios.html']) {
        const source = await file(name)
        const links = [...source.matchAll(/href="index.html\?lab=(\w+)"/g)].map(match => match[1])
        assert.deepEqual(links.sort(), [...options].sort(), name)
    }
})

test('the shell precaches guide dependencies but leaves the optional 3D uncached until requested', async () => {
    const worker = await file('sw.js')
    const shell = worker.match(/const shell = \[([\s\S]+?)\]/)[1]
    const paths = [...shell.matchAll(/'([^']+)'/g)].map(match => match[1])
    await Promise.all(paths.filter(path => !path.endsWith('.woff')).map(file))
    assert(paths.includes('assets/rack-view.js'))
    assert(paths.includes('assets/rack.svg'))
    assert(!paths.includes('assets/rack.js'))
    assert(!paths.includes('assets/rack.css'))
})
