export const storageKey = 'switchlab.observations.v1'
export const maxLength = 600
export const labs = Object.freeze(['nucleo', 'dual', 'backbone', 'dhcp'])

export function decode(value) {
    const notes = {}
    if (!value || typeof value !== 'object' || Array.isArray(value)) return notes
    for (const id of labs) {
        const note = value[id]
        if (typeof note === 'string' && note.trim()) notes[id] = note.slice(0, maxLength)
    }
    return notes
}

export function read(storage) {
    try {
        const saved = storage.getItem(storageKey)
        return { notes: decode(JSON.parse(saved)), available: true }
    } catch {
        return { notes: {}, available: false }
    }
}

export function save(storage, notes) {
    try {
        storage.setItem(storageKey, JSON.stringify(decode(notes)))
        return true
    } catch {
        return false
    }
}

export function change(notes, id, value) {
    const next = decode(notes)
    if (!labs.includes(id)) return next
    if (typeof value !== 'string' || !value.trim()) delete next[id]
    else next[id] = value.slice(0, maxLength)
    return next
}

export function summary(notes, headings) {
    const cleaned = decode(notes)
    return labs
        .filter(id => cleaned[id])
        .map(id => headings[id] + '\n' + cleaned[id])
        .join('\n\n')
}
