import { expect, test } from '@playwright/test'
import { axe, doubleType, fits, readyOffline } from './helpers.js'

const pages = [
    ['introducao.html', 'Do enlace ao pacote.'],
    ['laboratorios.html', 'Laboratórios guiados'],
    ['comandos.html', 'Comandos da bancada'],
    ['inspector.html', 'Ler uma PDU'],
    ['acessibilidade.html', 'Usar com teclado'],
    ['offline.html', 'Você está offline'],
    ['404.html', 'Página não encontrada'],
]

for (const [path, title] of pages) {
    test(path + ' has accessible landmarks and fits enlarged text', async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 850 })
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
        await axe(page)
        await doubleType(page)
        await fits(page)
        await page.keyboard.press('Tab')
        const skip = page.getByRole('link', { name: 'Pular para o conteúdo' })
        await expect(skip).toBeFocused()
        await skip.press('Enter')
        await expect(page.getByRole('main')).toBeFocused()
    })
}

for (const width of [390, 414, 600, 768, 1024, 1280, 1440, 1920]) {
    test('intro fits standard and enlarged text at ' + width, async ({ page }) => {
        await page.setViewportSize({ width, height: 850 })
        await page.goto('introducao.html')
        await fits(page)
        await doubleType(page)
        await fits(page)
    })
}

test('the command reference combines accent-insensitive tokens and recovers from no matches', async ({ page }) => {
    await page.goto('comandos.html')
    const search = page.getByRole('searchbox')
    const results = page.locator('#reference-list > div:visible')
    await expect(results).toHaveCount(18)
    await search.fill('endereco, dhcp')
    await expect(page.getByRole('status')).toHaveText('1 comando encontrado.')
    await expect(results).toContainText('ipconfig /renew')
    await search.fill('nao-existe')
    await expect(page.getByRole('status')).toHaveText('0 comandos encontrados.')
    await expect(results).toHaveCount(0)
    await search.clear()
    await expect(results).toHaveCount(18)
    await expect(search).toBeFocused()
})

test('guided DHCP and its answer remain readable without JavaScript', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, javaScriptEnabled: false })
    try {
        const page = await context.newPage()
        await page.goto('laboratorios.html#dhcp')
        const guide = page.getByRole('region', { name: 'Servidor DHCP' })
        await expect(guide).toContainText('ipconfig /renew')
        await guide.getByText('O que observar', { exact: true }).press('Enter')
        await expect(guide.getByText(/endereços das estações são diferentes/)).toBeVisible()
        await expect(guide.getByRole('link', { name: 'Praticar DHCP' })).toHaveAttribute('href', 'index.html?lab=dhcp_lab')
        await page.goto('comandos.html')
        await expect(page.getByText('show running-config', { exact: true })).toBeVisible()
        await expect(page.getByRole('searchbox')).toHaveCount(0)
        await page.goto('introducao.html')
        await expect(page.getByRole('img', { name: /Esquema frontal/ })).toBeVisible()
        await expect(page.getByRole('button', { name: 'Modelo 3D' })).toHaveCount(0)
    } finally {
        await context.close()
    }
})

test('offline keeps preset deep links and uses the fallback only for unknown routes', async ({ page, context }) => {
    await page.goto('introducao.html')
    await readyOffline(page)
    await context.setExtraHTTPHeaders({ 'x-test-offline': 'yes' })
    await context.setOffline(true)
    await page.goto('laboratorios.html#dhcp')
    await page.getByRole('link', { name: 'Praticar DHCP' }).click()
    await expect(page.getByRole('combobox', { name: 'Laboratório' })).toHaveValue('dhcp_lab')
    await expect(page.locator('#devices-layer')).toContainText('R-DHCP')
    const offline = await page.goto('nested/missing.html')
    expect(offline.status()).toBe(503)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Você está offline')
    await page.getByRole('link', { name: 'Abrir introdução' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Do enlace ao pacote.')
})

test('a missing online URL stays a 404 under the Pages mount', async ({ page }) => {
    await page.goto('introducao.html')
    await readyOffline(page)
    const missing = await page.goto('nested/missing.html')
    expect(missing.status()).toBe(404)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Página não encontrada')
    await page.getByRole('link', { name: 'Abrir introdução' }).click()
    await expect(page).toHaveURL(/\/Projeto-cisco-redes\/introducao\.html$/)
})

test('the compact intro keeps whole words visible with doubled text', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 850 })
    await page.goto('introducao.html')
    await doubleType(page)
    const title = page.getByRole('heading', { level: 1 })
    const words = await title.evaluate(heading => {
        const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT)
        const words = []
        while (walker.nextNode()) {
            const node = walker.currentNode
            for (const match of node.textContent.matchAll(/\S+/g)) {
                const range = document.createRange()
                range.setStart(node, match.index)
                range.setEnd(node, match.index + match[0].length)
                const boxes = [...range.getClientRects()]
                words.push({
                    word: match[0],
                    fragments: boxes.length,
                    withinPage: boxes.every(box => box.left >= 0 && box.right <= document.documentElement.clientWidth),
                })
            }
        }
        return words
    })
    expect(words).toEqual(['Do', 'enlace', 'ao', 'pacote.'].map(word => ({ word, fragments: 1, withinPage: true })))
    await fits(page)
})
