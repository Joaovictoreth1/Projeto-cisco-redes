import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const source = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1])
    .filter((body) => body.trim())
    .at(-1);
const element = { addEventListener() {} };
const { prefix: maskPrefix, route: selectStaticRoute } = runInNewContext(
    `${source}\n({ prefix: IPv4.prefix.bind(IPv4), route: IPv4.route.bind(IPv4) })`,
    { document: { getElementById: () => element, addEventListener() {} }, window: { addEventListener() {} } }
);
const route = (dest, mask, nextHop) => ({ dest, mask, nextHop });

test('interpreta máscaras IPv4 contíguas, inclusive /0 e /32', () => {
    assert.equal(maskPrefix('0.0.0.0'), 0);
    assert.equal(maskPrefix('255.255.255.255'), 32);
    assert.equal(maskPrefix('255.255.254.0'), 23);
    assert.equal(maskPrefix('255.0.255.0'), -1);
    assert.equal(maskPrefix('255.255.256.0'), -1);
});

test('seleciona a rota mais específica mesmo se a rota padrão vier primeiro', () => {
    const defaultRoute = route('0.0.0.0', '0.0.0.0', '10.0.0.1');
    const subnet = route('192.168.0.0', '255.255.0.0', '10.0.0.2');
    const host = route('192.168.4.2', '255.255.255.255', '10.0.0.3');
    for (const routes of [[defaultRoute, subnet, host], [host, subnet, defaultRoute]]) {
        assert.equal(selectStaticRoute('192.168.4.2', routes), host);
        assert.equal(selectStaticRoute('192.168.4.3', routes), subnet);
        assert.equal(selectStaticRoute('172.16.0.4', routes), defaultRoute);
    }
});

test('ignora máscaras inválidas, redes desalinhadas e falso default', () => {
    const routes = [
        route('0.0.0.0', '255.0.0.0', '10.0.0.1'),
        route('192.168.4.7', '255.255.255.0', '10.0.0.2'),
        route('192.0.4.0', '255.0.255.0', '10.0.0.3'),
        route('192.168.4.0', '255.255.255.0', '256.0.0.4'),
    ];
    assert.equal(selectStaticRoute('192.168.4.5', routes), undefined);
    assert.equal(selectStaticRoute(null, routes), undefined);
});

test('mantém a primeira rota quando duas rotas coincidem com o mesmo prefixo', () => {
    const first = route('192.168.4.0', '255.255.255.0', '10.0.0.1');
    const second = route('192.168.4.0', '255.255.255.0', '10.0.0.2');
    assert.equal(selectStaticRoute('192.168.4.2', [first, second]), first);
    assert.equal(selectStaticRoute('192.168.4.2', [second, first]), second);
});

test('não trata uma rede de endereço zero com /32 como rota padrão', () => {
    const zeroHost = route('0.0.0.0', '255.255.255.255', '10.0.0.1');
    const fallback = route('0.0.0.0', '0.0.0.0', '10.0.0.2');
    assert.equal(selectStaticRoute('0.0.0.0', [fallback, zeroHost]), zeroHost);
    assert.equal(selectStaticRoute('0.0.0.1', [zeroHost, fallback]), fallback);
});

test('mantém a cobertura de uma rota host no maior endereço IPv4', () => {
    const network = route('255.255.255.252', '255.255.255.252', '10.0.0.1');
    const host = route('255.255.255.255', '255.255.255.255', '10.0.0.2');
    assert.equal(selectStaticRoute('255.255.255.255', [network, host]), host);
    assert.equal(selectStaticRoute('255.255.255.254', [network, host]), network);
});
