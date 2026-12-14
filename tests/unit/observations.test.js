import assert from 'node:assert/strict'
import test from 'node:test'
import { change, decode, labs, maxLength, read, save, storageKey, summary } from '../../assets/observations-model.js'

function memory() {
    const entries = new Map()
    return {
        getItem: key => entries.get(key) ?? null,
        setItem: (key, value) => entries.set(key, String(value)),
    }
}

test('the journal has one distinct field per existing study guide', () => {
    assert.deepEqual(labs, ['nucleo', 'dual', 'backbone', 'dhcp'])
    assert(Object.isFrozen(labs))
})

test('malformed or inappropriate note collections cannot produce fields', () => {
    assert.deepEqual(decode(null), {})
    assert.deepEqual(decode('text'), {})
    assert.deepEqual(decode([{ nucleo: 'text' }]), {})
    assert.deepEqual(decode({ nucleo: true, dual: [], dhcp: 12, extra: 'ignored' }), {})
})

test('only non-blank strings are kept and untrusted lengths are bounded', () => {
    const source = { nucleo: 'A'.repeat(maxLength + 10), dual: '  ', dhcp: '\ntexto literal ' }
    const notes = decode(source)
    assert.equal(notes.nucleo.length, maxLength)
    assert.equal(notes.dhcp, '\ntexto literal ')
    assert.equal(notes.dual, undefined)
    assert.equal(source.nucleo.length, maxLength + 10)
})

test('editing one observation does not change the others', () => {
    const original = { nucleo: 'Enlace', dhcp: 'Endereço inicial' }
    const next = change(original, 'dhcp', 'Novo endereço')
    assert.deepEqual(next, { nucleo: 'Enlace', dhcp: 'Novo endereço' })
    assert.equal(original.dhcp, 'Endereço inicial')
    assert.notEqual(next, original)
})

test('clearing an observation deletes only its key, not the rest of the journal', () => {
    assert.deepEqual(change({ dual: 'Roteador', backbone: 'Rota' }, 'dual', '  '), { backbone: 'Rota' })
    assert.deepEqual(change({ dual: 'Roteador' }, 'unknown', 'Texto'), { dual: 'Roteador' })
    assert.deepEqual(change({ dual: 'Roteador' }, 'dual', null), {})
})

test('successful storage contains only recognized and bounded fields', () => {
    const storage = memory()
    assert.deepEqual(read(storage), { notes: {}, available: true })
    assert(save(storage, { dual: 'Roteador', invalid: 'Não guardar', dhcp: 'B'.repeat(maxLength + 2) }))
    assert.deepEqual(JSON.parse(storage.getItem(storageKey)), { dual: 'Roteador', dhcp: 'B'.repeat(maxLength) })
    assert.deepEqual(read(storage), { notes: { dual: 'Roteador', dhcp: 'B'.repeat(maxLength) }, available: true })
    assert(save(storage, {}))
    assert.deepEqual(read(storage).notes, {})
})

test('unavailable storage and invalid JSON fail closed without throwing', () => {
    const storage = memory()
    storage.setItem(storageKey, '{')
    assert.deepEqual(read(storage), { notes: {}, available: false })
    const blocked = { getItem() { throw Error() }, setItem() { throw Error() } }
    assert.deepEqual(read(blocked), { notes: {}, available: false })
    assert.equal(save(blocked, { dual: 'Texto' }), false)
    assert.equal(save(null, {}), false)
})

test('exports follow reading order, omit blanks and preserve literal text', () => {
    const headings = { dhcp: 'Servidor DHCP', nucleo: 'Núcleo e WAN', dual: 'Dual-LAN' }
    const notes = { dhcp: '<ip>\nmais texto', nucleo: 'SW-Dist', dual: '   ' }
    assert.equal(summary(notes, headings), 'Núcleo e WAN\nSW-Dist\n\nServidor DHCP\n<ip>\nmais texto')
    assert.equal(summary({}, headings), '')
})
