import { change, labs, maxLength, read, save, storageKey, summary } from './observations-model.js'

const panel = document.querySelector('#observations')
const fields = [...panel.querySelectorAll('textarea')]
const status = document.querySelector('#notes-status')
const download = document.querySelector('#notes-download')
const reset = panel.querySelector('dialog')
const headings = Object.fromEntries(labs.map(id => [id, document.querySelector('#' + id + ' h2').textContent]))
let storage
try {
    storage = window.localStorage
} catch {
    storage = null
}
let { notes, available } = read(storage)
let changed = false

function render() {
    for (const field of fields) {
        if (field.value !== (notes[field.name] ?? '')) field.value = notes[field.name] ?? ''
    }
    const count = Object.keys(notes).length
    download.disabled = count === 0
    status.textContent = (count === 1 ? '1 roteiro anotado.' : count + ' roteiros anotados.')
        + (!available ? ' Armazenamento indisponível; exporte antes de sair.' : '')
}

function persist(id, text) {
    const latest = read(storage)
    notes = change(latest.available ? latest.notes : notes, id, text)
    available = save(storage, notes)
    changed = true
    render()
}

for (const field of fields) {
    field.maxLength = maxLength
    field.addEventListener('input', () => persist(field.name, field.value))
}

document.querySelector('#notes-reset').addEventListener('click', () => reset.showModal())
reset.addEventListener('close', () => {
    if (reset.returnValue !== 'clear') return
    reset.returnValue = ''
    notes = {}
    available = save(storage, notes)
    render()
})

download.addEventListener('click', () => {
    const body = summary(notes, headings)
    if (!body) return
    const url = URL.createObjectURL(new Blob(['SwitchLab — observações\n\n' + body + '\n'], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'switchlab-observacoes.txt'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
})

window.addEventListener('storage', event => {
    if (event.key !== storageKey && event.key !== null) return
    const latest = read(storage)
    if (!latest.available && changed) return
    notes = latest.notes
    available = latest.available
    render()
})

render()
panel.hidden = false
