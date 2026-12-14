const frame = document.querySelector('#rack-frame')
const controls = document.querySelector('#rack-controls')
const toggle = document.querySelector('#rack-toggle')
const rotate = document.querySelector('#rack-rotate')
const status = document.querySelector('#rack-status')
const drawing = frame.querySelector('img')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let revision = 0
let scene

function restore(message) {
    revision += 1
    delete status.dataset.loading
    scene?.remove()
    scene = undefined
    drawing.hidden = false
    toggle.setAttribute('aria-pressed', 'false')
    rotate.hidden = true
    status.textContent = message
}

function available() {
    return !reduced.matches && CSS.supports('transform-style', 'preserve-3d')
}

controls.hidden = !available()
reduced.addEventListener('change', () => {
    controls.hidden = !available()
    if (controls.hidden) restore('Ilustração estática ativa.')
})

toggle.addEventListener('click', async () => {
    if (scene || status.dataset.loading) {
        restore('Ilustração estática ativa.')
        return
    }
    const requested = ++revision
    status.dataset.loading = 'true'
    status.textContent = 'Carregando modelo local.'
    try {
        const { buildRack } = await import('./rack.js')
        if (requested !== revision) return
        const rack = await buildRack()
        if (requested !== revision) return
        scene = rack
        frame.append(scene)
        drawing.hidden = true
        toggle.setAttribute('aria-pressed', 'true')
        rotate.hidden = false
        status.textContent = 'Modelo 3D ativo. Vista frontal em perspectiva.'
    } catch {
        if (requested === revision) restore('Modelo indisponível. Ilustração estática ativa.')
    } finally {
        if (requested === revision) delete status.dataset.loading
    }
})

rotate.addEventListener('click', () => {
    scene.classList.toggle('rack-reverse')
    status.textContent = scene.classList.contains('rack-reverse') ? 'Vista lateral em perspectiva.' : 'Vista frontal em perspectiva.'
})
