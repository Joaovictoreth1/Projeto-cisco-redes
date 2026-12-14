import { expect, test } from '@playwright/test'
import { axe, command, device, doubleType, fits, terminal } from './helpers.js'

for (const [preset, title, devices, links] of [
    ['default', 'Núcleo e WAN', ['R1-Core', 'SW-Dist', 'Host-01'], 4],
    ['dual_lan', 'Roteamento Dual-LAN', ['R-Gateway', 'PC-Admin', 'DB-Server'], 4],
    ['mesh_wan', 'Backbone e rotas', ['R-SP', 'R-RJ', 'Cloud-RJ'], 3],
    ['dhcp_lab', 'Servidor DHCP', ['R-DHCP', 'SW-Access', 'Estacao-2'], 3],
]) {
    test('the ' + title + ' intro card opens its existing topology', async ({ page }) => {
        await page.goto('introducao.html')
        await page.getByRole('link', { name: new RegExp(title) }).click()
        await expect(page.getByRole('combobox', { name: 'Laboratório' })).toHaveValue(preset)
        for (const name of devices) await expect(device(page, name)).toBeVisible()
        await expect.poll(() => page.evaluate(() => State.links.length)).toBe(links)
    })
}

test('the root still launches the simulator and unknown presets default safely', async ({ page }) => {
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('./')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('SwitchLab')
    await expect(device(page, 'R1-Core')).toBeVisible()
    await page.goto('index.html?lab=unknown')
    await expect(page.getByRole('combobox', { name: 'Laboratório' })).toHaveValue('default')
    await expect(device(page, 'R1-Core')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Guia da bancada' })).toHaveAttribute('href', 'introducao.html')
    expect(errors).toEqual([])
})

test('switching presets drops a cable source previously chosen with the interface picker', async ({ page }) => {
    await page.goto('./')
    await page.getByRole('button', { name: 'Conectar cabo' }).click()
    await device(page, 'SW-Dist').click()
    await page.locator('#pp-list button:enabled').first().click()
    await expect(page.locator('#drawing-cable')).not.toHaveClass(/hidden/)
    await page.getByRole('combobox', { name: 'Laboratório' }).selectOption('mesh_wan')
    await expect(page.locator('#drawing-cable')).toHaveClass(/hidden/)
    await expect(page.locator('.cable-src')).toHaveCount(0)
    const pending = await page.evaluate(() => [State.cableSourceDevice, State.cableSourcePortIdx])
    expect(pending).toEqual([null, null])
    await expect(device(page, 'R-SP')).toBeVisible()
})

test('workspace arrows pan the map without native scroll', async ({ page }) => {
    await page.goto('./')
    const workspace = page.getByRole('main', { name: 'Área de topologia' })
    await workspace.focus()
    const read = () => page.evaluate(() => ({
        x: State.viewport.x, y: State.viewport.y,
        left: document.querySelector('#workspace').scrollLeft,
        top: document.querySelector('#workspace').scrollTop,
    }))
    const before = await read()
    await workspace.press('ArrowLeft')
    await workspace.press('ArrowDown')
    expect(await read()).toEqual({ x: before.x + 40, y: before.y - 40, left: 0, top: 0 })
    await expect(workspace).toBeFocused()
})

test('terminal completion, history, unmatched Tab and Escape retain their behavior', async ({ page }) => {
    await page.goto('./')
    const input = await terminal(page, 'R1-Core')
    await input.fill('show ip int')
    await input.press('Tab')
    await expect(input).toHaveValue('show ip interface brief ')
    await expect(input).toBeFocused()
    await input.press('Enter')
    await expect(page.locator('#cli-output')).toContainText('192.168.1.1')
    await input.press('ArrowUp')
    await expect(input).toHaveValue('show ip interface brief')
    await input.press('ArrowDown')
    await expect(input).toHaveValue('')
    await input.press('Tab')
    await expect(input).not.toBeFocused()
    await input.focus()
    await input.press('Escape')
    await expect(page.locator('#properties-panel')).toHaveAttribute('inert', '')
    await expect(device(page, 'R1-Core')).toBeFocused()
})

test('terminal output and input remain reachable together at a short landscape height', async ({ page }) => {
    await page.setViewportSize({ width: 812, height: 375 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('./')
    const input = await terminal(page, 'R1-Core')
    await command(input, 'show ip interface brief')
    const output = page.locator('#cli-output')
    await expect(output).toContainText('192.168.1.1')
    const layout = await page.locator('#tab-cli').evaluate(panel => {
        const output = panel.querySelector('#cli-output')
        const input = panel.querySelector('input')
        return { height: output.clientHeight, clear: output.getBoundingClientRect().bottom <= input.getBoundingClientRect().top }
    })
    expect(layout.height).toBeGreaterThan(32)
    expect(layout.clear).toBe(true)
    await expect(input).toBeInViewport()
})

test('DHCP remains available through the client terminal', async ({ page }) => {
    await page.goto('index.html?lab=dhcp_lab')
    const input = await terminal(page, 'Estacao-1')
    await command(input, 'ipconfig')
    await expect(page.locator('#cli-output')).toContainText('inet 0.0.0.0')
    await command(input, 'ipconfig /renew')
    await expect(page.locator('#cli-output')).toContainText('DHCPACK: bound to 10.10.0.100')
    await command(input, 'ipconfig')
    await expect(page.locator('#cli-output')).toContainText('Default Gateway: 10.10.0.1')
})

test('the board remains within the mobile viewport and its initial controls pass axe', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 820 })
    await page.goto('./')
    await expect(device(page, 'R1-Core')).toBeVisible()
    await axe(page)
    await doubleType(page)
    await fits(page)
})
