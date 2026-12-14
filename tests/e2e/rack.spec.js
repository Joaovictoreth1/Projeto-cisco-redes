import { expect, test } from '@playwright/test'
import { fits, readyOffline } from './helpers.js'

test.describe('on-demand rendering', () => {
    test.use({ serviceWorkers: 'block' })

    test('the rack and its stylesheet load only when asked and views can be changed', async ({ page, baseURL }) => {
        const requests = []
        page.on('request', request => requests.push(request.url()))
        await page.setViewportSize({ width: 390, height: 850 })
        await page.goto('introducao.html')
        const drawing = page.getByRole('img', { name: /Esquema frontal/ })
        const button = page.getByRole('button', { name: 'Modelo 3D' })
        await expect(drawing).toBeVisible()
        expect(requests.some(url => /\/rack\.(css|js)$/.test(url))).toBe(false)
        await button.press('Enter')
        const rack = page.locator('.rack-object')
        await expect(rack.locator('.rack-face')).toHaveCount(6)
        await expect(rack.locator('.rack-port')).toHaveCount(8)
        await expect(rack).toBeVisible()
        await expect(button).toBeFocused()
        await expect(drawing).toBeHidden()
        const rotate = page.getByRole('button', { name: 'Girar vista' })
        await rotate.press('Enter')
        await expect(rack).toHaveClass(/rack-reverse/)
        await expect(page.getByRole('status')).toHaveText('Vista lateral em perspectiva.')
        await fits(page)
        await button.press('Enter')
        await expect(rack).toHaveCount(0)
        await expect(drawing).toBeVisible()
        expect(requests.filter(url => /\/rack\.(css|js)$/.test(url))).toHaveLength(2)
        expect(requests.every(url => new URL(url).origin === new URL(baseURL).origin)).toBe(true)
    })

    for (const extension of ['js', 'css']) {
        test('a blocked rack ' + extension + ' keeps the illustrated fallback', async ({ page }) => {
            await page.route('**/rack.' + extension, route => route.abort())
            await page.goto('introducao.html')
            await page.getByRole('button', { name: 'Modelo 3D' }).click()
            await expect(page.getByRole('status')).toContainText('Modelo indisponível.')
            await expect(page.getByRole('img', { name: /Esquema frontal/ })).toBeVisible()
            await expect(page.locator('.rack-object')).toHaveCount(0)
        })
    }

    test('changing the motion preference restores the fallback while viewing the model', async ({ page }) => {
        await page.goto('introducao.html')
        await page.getByRole('button', { name: 'Modelo 3D' }).click()
        await expect(page.locator('.rack-object')).toBeVisible()
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await expect(page.locator('.rack-object')).toHaveCount(0)
        await expect(page.getByRole('img', { name: /Esquema frontal/ })).toBeVisible()
        await expect(page.getByRole('button', { name: 'Modelo 3D' })).toBeHidden()
    })
})

test('a cold offline visit preserves the rack illustration if the model was never requested', async ({ page, context }) => {
    await page.goto('introducao.html')
    await readyOffline(page)
    await context.setExtraHTTPHeaders({ 'x-test-offline': 'yes' })
    await context.setOffline(true)
    await page.reload()
    await expect(page.getByRole('img', { name: /Esquema frontal/ })).toBeVisible()
    await page.getByRole('button', { name: 'Modelo 3D' }).click()
    await expect(page.getByRole('status')).toContainText('Modelo indisponível.')
    await expect(page.getByRole('img', { name: /Esquema frontal/ })).toBeVisible()
})
