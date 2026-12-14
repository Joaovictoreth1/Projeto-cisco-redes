import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { device } from './helpers.js'

async function clear(page) {
    await page.getByTitle('Limpar Matriz', { exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Limpar Matriz de Rede' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Confirmar' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.locator('#devices-layer .device')).toHaveCount(0)
}

test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
})

test('an imported export restores the same devices, interfaces and links', async ({ page }) => {
    await page.goto('index.html?lab=mesh_wan')
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByTitle('Exportar Arquivo JSON', { exact: true }).click(),
    ])
    const file = await download.path()
    const topology = JSON.parse(await readFile(file, 'utf8'))
    expect(topology.devices).toHaveLength(4)
    expect(topology.links).toHaveLength(3)
    expect(topology.devices.some(node => node.staticRoutes.some(route => route.nextHop === '10.0.12.2'))).toBe(true)
    await clear(page)
    await page.locator('#import-file-input').setInputFiles(file)
    await expect(device(page, 'Cloud-RJ')).toBeVisible()
    const restored = await page.evaluate(() => JSON.parse(TopologyManager.serialize()))
    expect(restored.devices).toEqual(topology.devices)
    expect(restored.links).toEqual(topology.links)
})

test('browser save and load preserve the local topology across reload and respect cancel', async ({ page }) => {
    await page.goto('index.html?lab=mesh_wan')
    await page.getByTitle('Salvar no Navegador', { exact: true }).click()
    await expect(page.locator('#toast-container')).toContainText('Topologia salva')
    await page.goto('./')
    await expect(device(page, 'Host-01')).toBeVisible()
    const load = page.getByTitle('Carregar do Navegador', { exact: true })
    const dialog = page.getByRole('dialog', { name: 'Carregar Topologia' })
    await load.click()
    await dialog.getByRole('button', { name: 'Cancelar' }).click()
    await expect(device(page, 'Host-01')).toBeVisible()
    await load.click()
    await dialog.getByRole('button', { name: 'Confirmar' }).click()
    await expect(device(page, 'Client-SP')).toBeVisible()
    await expect(device(page, 'Host-01')).toHaveCount(0)
    await expect(page.locator('#cables-layer .link-group')).toHaveCount(3)
})

test('clear can be undone and redone with all four initial links intact', async ({ page }) => {
    await page.goto('./')
    const undo = page.getByRole('button', { name: 'Desfazer' })
    const redo = page.getByRole('button', { name: 'Refazer' })
    const links = page.locator('#cables-layer .link-group')
    await expect(undo).toBeDisabled()
    await expect(redo).toBeDisabled()
    await clear(page)
    await expect(links).toHaveCount(0)
    await undo.click()
    await expect(device(page, 'SW-Dist')).toBeVisible()
    await expect(links).toHaveCount(4)
    await expect(undo).toBeDisabled()
    await redo.click()
    await expect(links).toHaveCount(0)
    await expect(device(page, 'SW-Dist')).toHaveCount(0)
    await expect(redo).toBeDisabled()
})

test('adding a zone changes history without changing devices or cables', async ({ page }) => {
    await page.goto('./')
    const zones = page.locator('#zones-layer .net-zone')
    const devices = page.locator('#devices-layer .device')
    const links = page.locator('#cables-layer .link-group')
    await expect(zones).toHaveCount(1)
    await page.getByRole('button', { name: 'Criar zona' }).click()
    await page.getByRole('main', { name: 'Área de topologia' }).click({ position: { x: 18, y: 18 } })
    await expect(zones).toHaveCount(2)
    await expect(devices).toHaveCount(5)
    await expect(links).toHaveCount(4)
    await page.getByRole('button', { name: 'Desfazer' }).click()
    await expect(zones).toHaveCount(1)
    await page.getByRole('button', { name: 'Refazer' }).click()
    await expect(zones).toHaveCount(2)
    await expect(devices).toHaveCount(5)
    await expect(links).toHaveCount(4)
})

test('malformed JSON reports an error without changing the current board', async ({ page }) => {
    await page.goto('./')
    const input = page.locator('#import-file-input')
    await input.setInputFiles({
        name: 'broken.json',
        mimeType: 'application/json',
        buffer: Buffer.from('{'),
    })
    await expect(page.locator('#toast-container')).toContainText('Arquivo JSON inválido')
    await expect(device(page, 'R1-Core')).toBeVisible()
    await expect(page.locator('#cables-layer .link-group')).toHaveCount(4)
    await expect(input).toHaveValue('')
})
