import { defineConfig } from '@playwright/test'

const port = Number(process.env.PORT || 19514)
const origin = 'http://127.0.0.1:' + port

export default defineConfig({
    testDir: './tests/e2e',
    fullyParallel: true,
    workers: 3,
    use: {
        baseURL: origin + '/Projeto-cisco-redes/',
        trace: 'retain-on-failure',
    },
    webServer: {
        command: 'node tests/serve.js ' + port,
        url: origin + '/Projeto-cisco-redes/',
        reuseExistingServer: false,
    },
})
