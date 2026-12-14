import { createRequire } from 'node:module'
import { expect } from '@playwright/test'

const require = createRequire(import.meta.url)

export async function axe(page) {
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
    const violations = await page.evaluate(async () => {
        const rules = { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
        const { violations } = await window.axe.run({ runOnly: rules })
        return violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))
    })
    expect(violations).toEqual([])
}

export async function doubleType(page) {
    await page.evaluate(() => {
        const nodes = [...document.body.querySelectorAll('*')].filter(node => node instanceof HTMLElement)
        const sizes = nodes.map(node => parseFloat(getComputedStyle(node).fontSize))
        nodes.forEach((node, index) => {
            if (Number.isFinite(sizes[index])) node.style.fontSize = 2 * sizes[index] + 'px'
        })
    })
}

export async function fits(page) {
    const [width, content] = await page.evaluate(() => [
        document.documentElement.clientWidth,
        document.documentElement.scrollWidth,
    ])
    expect(content).toBeLessThanOrEqual(width + 1)
}

export async function readyOffline(page) {
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => null))
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
}

export function device(page, label) {
    return page.locator('#devices-layer .device').filter({ hasText: label })
}

export async function terminal(page, label) {
    const node = device(page, label)
    await node.focus()
    await node.press('Enter')
    await page.getByRole('button', { name: 'Terminal' }).click()
    const input = page.getByRole('textbox', { name: 'Comando do terminal' })
    await expect(input).toBeFocused()
    return input
}

export async function command(input, value) {
    await input.fill(value)
    await input.press('Enter')
}
