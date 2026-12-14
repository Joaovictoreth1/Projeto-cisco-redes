import { matches } from './search.js'

const filter = document.querySelector('#reference-search')
const term = document.querySelector('#term')
const status = document.querySelector('#matches')
const entries = [...document.querySelector('#reference-list').children].map(element => ({ element, text: element.textContent }))

function update() {
    let visible = 0
    for (const { element, text } of entries) {
        element.hidden = !matches(text, term.value)
        if (!element.hidden) visible += 1
    }
    status.textContent = visible === 1 ? '1 comando encontrado.' : visible + ' comandos encontrados.'
}

term.addEventListener('input', update)
filter.hidden = false
update()
