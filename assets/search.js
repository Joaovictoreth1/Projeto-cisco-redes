export function tokens(text) {
    return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

export function matches(text, query) {
    const words = tokens(text)
    return tokens(query).every(token => words.some(word => word.startsWith(token)))
}
