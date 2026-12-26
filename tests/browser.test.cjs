const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function run() {
    const browser = await chromium.launch({
        executablePath: process.env.CHROME || undefined,
        args: ['--autoplay-policy=no-user-gesture-required']
    });
    const failures = [];
    try {
        const context = await browser.newContext({
            viewport: { width: 1440, height: 900 },
            acceptDownloads: true,
            ignoreHTTPSErrors: process.env.IGNORE_HTTPS_ERRORS === '1'
        });
        const page = await context.newPage();
        if (process.env.CDN_VIA_CURL === '1') {
            const { execFile } = require('node:child_process');
            const { promisify } = require('node:util');
            const read = promisify(execFile);
            await page.route(/^https:\/\/(cdn\.tailwindcss\.com|unpkg\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//, async route => {
                try {
                    const { stdout: body } = await read('curl', ['-fsSL', '--max-time', '20', route.request().url()], {
                        encoding: 'buffer', maxBuffer: 4 * 1024 * 1024
                    });
                    const type = route.request().resourceType();
                    const contentType = { script: 'application/javascript', stylesheet: 'text/css', font: 'font/woff2' }[type];
                    await route.fulfill({ body, contentType, headers: { 'Access-Control-Allow-Origin': '*' } });
                } catch {
                    await route.abort();
                }
            });
        }
        page.on('pageerror', error => failures.push(error.message));
        page.on('console', message => {
            if (message.type() === 'error') failures.push(message.text());
        });
        const screenshot = async name => {
            if (process.env.CAPTURE === '1') {
                await page.screenshot({
                    path: path.join(__dirname, '..', 'docs', 'capturas', name + '.png'),
                    animations: 'disabled'
                });
            }
        };
        const node = label => page.locator('.device').filter({ has: page.getByText(label, { exact: true }) });
        const openCLI = async label => {
            await page.evaluate(name => {
                const device = State.devices.find(candidate => candidate.name === name);
                PropertiesManager.open(device);
                PropertiesManager.switchTab('cli');
            }, label);
        };
        const cli = async (...commands) => {
            const input = page.locator('#cli-input');
            for (const command of commands) {
                await input.fill(command);
                await input.press('Enter');
            }
        };
        const terminal = () => page.locator('#cli-output').innerText();
        const waitTerminal = text => page.waitForFunction(value =>
            document.getElementById('cli-output').textContent.includes(value), text);
        const checkLab = async expected => {
            await page.locator('#btn-guided').click();
            await page.locator('#guided-verify').click();
            assert.match(await page.locator('#guided-status').innerText(), expected);
        };
        const closeDialog = async () => {
            await page.getByRole('button', { name: 'Fechar', exact: true }).click();
            await page.locator('#custom-modal').waitFor({ state: 'hidden' });
        };
        const startLab = async (name, initial) => {
            await page.locator('#btn-guided').click();
            await page.locator('#guided-select').selectOption(name);
            await page.locator('#guided-start').click();
            await page.locator('#custom-modal').waitFor({ state: 'hidden' });
            if (initial) {
                await checkLab(initial);
                await closeDialog();
            }
        };
        const finishLab = async message => {
            await checkLab(/3 de 3/);
            await closeDialog();
            console.log('OK · Guia ' + message + ' 3/3');
        };
        const diagnose = async (source, dest, protocol, port) => {
            await page.locator('#btn-diagnostics').click();
            await page.locator('[data-diagnostic="flow"]').click();
            const id = await node(source).getAttribute('id');
            await page.locator('#diag-source').selectOption(id);
            await page.locator('#diag-target').fill(dest);
            await page.locator('#diag-protocol').selectOption(protocol);
            if (port) await page.locator('#diag-port').fill(String(port));
            await page.getByRole('button', { name: 'Analisar caminho' }).click();
            return page.locator('#diag-result').innerText();
        };
        await page.goto(process.env.DEMO_URL || pathToFileURL(path.join(__dirname, '..', 'index.html')).href, { waitUntil: 'load' });
        await page.locator('.device').first().waitFor();
        assert.equal(await page.locator('.device').count(), 5);
        await screenshot('topologia');
        await page.locator('#btn-guided').click();
        await page.locator('#guided-select').selectOption('acl');
        await page.locator('#guided-start').click();
        await page.locator('#custom-modal').waitFor({ state: 'hidden' });
        await openCLI('R-Gateway');
        await cli('sh ip int br', 'sh ip ro', 'sh ip ?', 'en', 'conf t', 'access-list 101 deny icmp host 192.168.10.10 host 192.168.20.50', 'access-list 101 permit ip any any', 'int g0/0', 'ip access-group 101 in', 'end', 'sh run');
        assert.match(await terminal(), /GigabitEthernet0\/0/);
        assert.match(await terminal(), /192\.168\.20\.0\/24/);
        assert.match(await terminal(), /show ip arp/);
        assert.match(await terminal(), /ip access-group 101 in/);
        await checkLab(/3 de 3/);
        await screenshot('guias');
        await page.getByRole('button', { name: 'Fechar', exact: true }).click();
        await page.locator('#custom-modal').waitFor({ state: 'hidden' });
        await openCLI('PC-Admin');
        await page.locator('#btn-step-mode').click();
        await cli('ping 192.168.20.50');
        const advance = page.locator('#btn-step-next');
        await page.waitForFunction(() => !document.getElementById('btn-step-next').disabled);
        assert.equal(await page.locator('.svg-packet[cx]').count(), 0);
        await advance.click();
        await page.locator('.svg-packet.arp[cx]').waitFor({ state: 'attached' });
        await screenshot('pacote-arp');
        await page.locator('#btn-step-mode').click();
        await waitTerminal('100% packet loss');
        assert.match(await terminal(), /ACL 101 bloqueou/);
        console.log('OK · Guia ACL 3/3, ajuda e abreviações IOS, ARP em passo manual e ICMP bloqueado');

        await page.locator('#preset-selector').selectOption('mesh_wan');
        await openCLI('Client-SP');
        await cli('traceroute 172.16.2.20');
        await waitTerminal('Cloud-RJ (172.16.2.20)');
        assert.match(await terminal(), /R-SP \(172\.16\.1\.1\)/);
        assert.match(await terminal(), /R-RJ \(10\.0\.12\.2\)/);
        await cli('ping 172.16.2.20');
        await waitTerminal('4 received, 0% packet loss');
        console.log('OK · Roteamento de ida/volta e traceroute com dois roteadores');

        await page.locator('#btn-guided').click();
        await page.locator('#guided-select').selectOption('dhcp');
        await page.locator('#guided-start').click();
        await page.locator('#custom-modal').waitFor({ state: 'hidden' });
        await openCLI('R-DHCP');
        await cli('en', 'conf t', 'ip dhcp pool ESTACOES', 'network 10.10.0.0 255.255.255.0', 'default-router 10.10.0.1', 'end');
        await openCLI('Estacao-1');
        await cli('ipconfig /renew');
        await waitTerminal('DHCPACK: bound to 10.10.0.2');
        await openCLI('Estacao-2');
        await cli('ipconfig /renew');
        await waitTerminal('DHCPACK: bound to 10.10.0.3');
        await checkLab(/3 de 3/);
        await page.getByRole('button', { name: 'Fechar', exact: true }).click();
        await page.locator('#custom-modal').waitFor({ state: 'hidden' });
        console.log('OK · Guia DHCP 3/3');
        await openCLI('SW-Access');
        await cli('en', 'conf t', 'vlan 20', 'name VISITANTES', 'exit', 'int fa0/3', 'switchport access vlan 20', 'end', 'sh vlan');
        assert.match(await terminal(), /20\s+VISITANTES\s+FastEthernet0\/3/);
        await page.locator('#btn-undo').click();
        assert.equal(await page.evaluate(() => State.devices.find(d => d.typeStr === 'switch').interfaces[2].vlan), 1);
        await page.locator('#btn-redo').click();
        assert.equal(await page.evaluate(() => State.devices.find(d => d.typeStr === 'switch').interfaces[2].vlan), 20);
        console.log('OK · DHCP via CLI com duas concessões, VLAN de acesso, desfazer/refazer');

        await page.getByTitle('Salvar no Navegador').click();
        const pendingDownload = page.waitForEvent('download');
        await page.getByTitle('Exportar Arquivo JSON').click();
        const downloaded = await pendingDownload;
        const downloadedPath = await downloaded.path();
        const exported = JSON.parse(await fs.readFile(downloadedPath, 'utf8'));
        assert.equal(exported.devices.length, 4);
        await page.locator('#preset-selector').selectOption('default');
        await page.getByTitle('Carregar do Navegador').click();
        await page.locator('#modal-confirm-btn').click();
        await node('R-DHCP').waitFor();
        const importer = page.locator('#import-file-input');
        await importer.setInputFiles({
            name: 'inválido.json', mimeType: 'application/json',
            buffer: Buffer.from(JSON.stringify({ ...exported, links: [{ ...exported.links[0], tgtIntf: 100 }] }))
        });
        await page.getByText('Arquivo JSON inválido ou corrompido.').waitFor();
        assert.equal(await page.locator('.device').count(), 4);
        await page.locator('#preset-selector').selectOption('default');
        await importer.setInputFiles(downloadedPath);
        await node('R-DHCP').waitFor();
        assert.equal(await page.evaluate(() => State.devices.find(d => d.typeStr === 'switch').interfaces[2].vlan), 20);
        console.log('OK · localStorage, exportação, importação e rejeição sem trocar a topologia');
        await page.locator('#btn-sim-speed').click();

        await startLab('addressing', /0 de 3/);
        await page.evaluate(() => {
            PropertiesManager.open(GuidedLabs.device('PC-Admin'));
            PropertiesManager.switchTab('config');
        });
        await page.locator('#prop-ip').fill('192.168.10.10');
        await page.locator('#prop-ip').press('Tab');
        await page.locator('#prop-gateway').fill('192.168.10.1');
        await page.locator('#prop-gateway').press('Tab');
        await openCLI('PC-Admin');
        await cli('ping 192.168.20.50');
        await waitTerminal('4 received, 0% packet loss');
        await finishLab('endereçamento');

        await startLab('routing', /0 de 3/);
        await openCLI('R-SP');
        await cli('en', 'conf t', 'ip route 172.16.2.0 255.255.255.0 10.0.12.2', 'end');
        await openCLI('R-RJ');
        await cli('en', 'conf t', 'ip route 172.16.1.0 255.255.255.0 10.0.12.1', 'end');
        await openCLI('Client-SP');
        await cli('traceroute 172.16.2.20');
        await waitTerminal('Cloud-RJ (172.16.2.20)');
        await finishLab('rotas estáticas');

        await startLab('vlan', /0 de 3/);
        await openCLI('SW-Access');
        await cli('en', 'conf t', 'vlan 20', 'name VISITANTES', 'exit', 'int fa0/3', 'switchport access vlan 20', 'end');
        await openCLI('Estacao-1');
        await cli('ping 10.10.0.101');
        await waitTerminal('100% packet loss');
        await cli('ping 10.10.0.1');
        await waitTerminal('4 received, 0% packet loss');
        await finishLab('VLAN de acesso');

        await startLab('trunk', /0 de 3/);
        await openCLI('SW-Core');
        await cli('en', 'conf t', 'vlan 10', 'exit', 'vlan 20', 'exit', 'int fa0/3', 'switchport access vlan 10',
            'int fa0/1', 'switchport mode trunk', 'switchport trunk allowed vlan 10', 'switchport trunk allowed vlan add 20',
            'int fa0/2', 'switchport mode trunk', 'switchport trunk allowed vlan 10,20', 'end', 'show interfaces trunk');
        assert.match(await terminal(), /FastEthernet0\/1\s+1\s+10,20/);
        await openCLI('SW-Borda');
        await cli('en', 'conf t', 'vlan 10', 'exit', 'vlan 20', 'exit', 'int fa0/2', 'switchport access vlan 20',
            'int fa0/1', 'switchport mode trunk', 'switchport trunk allowed vlan 10,20', 'end', 'show interfaces switchport fa0/1');
        assert.match(await terminal(), /Modo: trunk.+\n\s+Nativa: 1 · permitidas: 10,20/);
        await openCLI('R-Campus');
        await cli('en', 'conf t', 'int g0/0.10', 'encapsulation dot1q 10', 'ip address 192.168.10.1 255.255.255.0',
            'int g0/0.20', 'encapsulation dot1q 20', 'ip address 192.168.20.1 255.255.255.0', 'end',
            'sh ip int br', 'show ip interface g0/0.20');
        assert.match(await terminal(), /GigabitEthernet0\/0\.20\s+192\.168\.20\.1.+up\s+up/);
        assert.match(await terminal(), /802\.1Q: 20/);
        await cli('conf t', 'no interface g0/0.20', 'end');
        assert.equal(await page.evaluate(() => GuidedLabs.device('R-Campus').subinterfaces.length), 1);
        await page.locator('#btn-undo').click();
        await page.evaluate(() => TopologyManager.restoreFromObject(JSON.parse(TopologyManager.serialize())));
        await openCLI('SW-Borda');
        await cli('conf t', 'int fa0/1', 'switchport trunk allowed vlan remove 20', 'end');
        assert.match(await diagnose('PC-Alunos', '192.168.20.20', 'icmp'), /ARP sem resposta/);
        await closeDialog();
        await openCLI('SW-Borda');
        await cli('conf t', 'int fa0/1', 'switchport trunk allowed vlan add 20', 'end');
        await openCLI('PC-Alunos');
        await cli('ping 192.168.20.20');
        await waitTerminal('4 received, 0% packet loss');
        assert.match(await diagnose('PC-Alunos', '192.168.20.20', 'icmp'), /tag 20/);
        await screenshot('diagnostico-8021q');
        await closeDialog();
        await finishLab('802.1Q entre dois switches e router-on-a-stick');

        await startLab('services', /0 de 3/);
        await openCLI('DB-Server');
        await cli('service http enable 80 Portal', 'service http enable 8080 Legado', 'service dns record 53 portal.lab 192.168.20.50');
        await openCLI('R-Gateway');
        await cli('en', 'conf t', 'access-list 110 permit tcp any host 192.168.20.50 eq http',
            'access-list 110 permit udp any host 192.168.20.50 eq domain', 'int g0/0', 'ip access-group 110 in', 'end');
        await page.evaluate(() => TopologyManager.restoreFromObject(JSON.parse(TopologyManager.serialize())));
        await openCLI('PC-Admin');
        await cli('http 192.168.20.50');
        await waitTerminal('HTTP/1.1 200 OK · Portal');
        await cli('nslookup portal.lab 192.168.20.50');
        await waitTerminal('portal.lab  A  192.168.20.50');
        await cli('nslookup ausente.lab 192.168.20.50');
        await waitTerminal('NXDOMAIN · ausente.lab');
        await cli('http 192.168.20.50 8080');
        await waitTerminal('ACL 110 bloqueou');
        await finishLab('ACL TCP/UDP, HTTP e DNS');

        await startLab('nat', /0 de 3/);
        await openCLI('R-Internet');
        await cli('en', 'conf t', 'int g0/0', 'ip nat inside', 'int g0/1', 'ip nat outside', 'exit',
            'access-list 1 permit 192.168.30.0 0.0.0.255', 'ip nat inside source list 1 interface g0/1 overload', 'end');
        for (const name of ['PC-Um', 'PC-Dois']) {
            await openCLI(name);
            await cli('http 198.51.100.2');
            await waitTerminal('HTTP/1.1 200 OK · Portal externo');
        }
        await openCLI('R-Internet');
        await cli('show ip nat translations', 'show ip nat statistics');
        assert.match(await terminal(), /198\.51\.100\.1:40000\s+192\.168\.30\.10:\d+/);
        assert.match(await terminal(), /198\.51\.100\.1:40001\s+192\.168\.30\.11:\d+/);
        assert.match(await terminal(), /Pacotes traduzidos de saída: 2 · respostas traduzidas: 2/);
        assert.match(await diagnose('PC-Um', '198.51.100.2', 'http', 80), /NAT de entrada/);
        await page.locator('[data-diagnostic="services"]').click();
        assert.match(await page.locator('#modal-message').innerText(), /Traduções PAT ativas/);
        await screenshot('diagnostico-pat');
        await closeDialog();
        await finishLab('NAT/PAT com dois clientes');

        await startLab('rip', /0 de 3/);
        for (const [name, network] of [['R-Oeste', '172.16.0.0'], ['R-Centro'], ['R-Leste', '172.17.0.0']]) {
            await openCLI(name);
            await cli('en', 'conf t', 'router rip', 'version 2', 'no auto-summary', 'network 10.0.0.0');
            if (network) await cli('network ' + network);
            await cli('end');
        }
        await openCLI('R-Oeste');
        await cli('show ip protocols', 'show ip route', 'show ip route 172.17.20.20');
        assert.match(await terminal(), /Convergência: 2 rodada/);
        assert.match(await terminal(), /R\s+172\.17\.20\.0\/24 \[120\/2\] via 10\.0\.12\.2/);
        await page.locator('#btn-diagnostics').click();
        await page.locator('[data-diagnostic="routes"]').click();
        assert.match(await page.locator('#modal-message').innerText(), /172\.17\.20\.0\/24/);
        await closeDialog();
        await openCLI('R-Centro');
        await cli('conf t', 'int g0/1', 'shutdown', 'end');
        await openCLI('PC-Oeste');
        await cli('traceroute 172.17.20.20');
        await waitTerminal('sem rota alcançável');
        await openCLI('R-Centro');
        await cli('conf t', 'int g0/1', 'no shutdown', 'end');
        await openCLI('PC-Oeste');
        await cli('traceroute 172.17.20.20');
        await waitTerminal('Srv-Leste (172.17.20.20)');
        await finishLab('RIPv2, retirada de rota e reconvergência');

        await startLab('stp');
        await openCLI('SW-B');
        await cli('en', 'conf t', 'spanning-tree priority 4096', 'end', 'show spanning-tree vlan 1');
        assert.match(await terminal(), /Raiz: SW-B/);
        await openCLI('SW-C');
        await cli('show spanning-tree vlan 1');
        assert.match(await terminal(), /Alternate BLK/);
        await checkLab(/2 de 3/);
        await closeDialog();
        await page.locator('#btn-diagnostics').click();
        await page.locator('[data-diagnostic="ports"]').click();
        await page.locator('#diag-switch').selectOption(await node('SW-C').getAttribute('id'));
        assert.match(await page.locator('#modal-message').innerText(), /Alternate BLK/);
        await closeDialog();
        await openCLI('SW-B');
        await cli('conf t', 'int fa0/2', 'shutdown', 'end');
        await openCLI('PC-Esquerda');
        await cli('ping 192.168.40.20');
        await waitTerminal('4 received, 0% packet loss');
        await finishLab('STP com bloqueio e recuperação');
        assert.equal(await page.evaluate(() => Object.keys(GuidedLabs.exercises).length), 10);
        console.log('OK · 10 laboratórios percorridos de ponta a ponta');
        assert.deepEqual(failures, []);
        console.log('OK · 0 erros no console ou exceções JavaScript');
    } finally {
        await browser.close();
    }
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
