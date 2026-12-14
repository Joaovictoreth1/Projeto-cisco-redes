const ready = new Promise((resolve, reject) => {
    const css = document.createElement('link')
    css.rel = 'stylesheet'
    css.href = new URL('./rack.css', import.meta.url)
    css.addEventListener('load', resolve, { once: true })
    css.addEventListener('error', reject, { once: true })
    document.head.append(css)
})

export async function buildRack() {
    await ready
    const rack = document.createElement('div')
    rack.className = 'rack-object'
    rack.setAttribute('aria-hidden', 'true')
    for (const name of ['front', 'back', 'top', 'bottom', 'left', 'right']) {
        const face = document.createElement('div')
        face.className = 'rack-face rack-' + name
        if (name === 'front') {
            for (let i = 0; i < 8; i += 1) {
                const port = document.createElement('span')
                port.className = 'rack-port'
                face.append(port)
            }
        }
        rack.append(face)
    }
    return rack
}
