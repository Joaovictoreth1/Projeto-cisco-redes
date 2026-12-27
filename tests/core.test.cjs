const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function scripts(filename) {
    const html = fs.readFileSync(path.join(__dirname, '..', filename), 'utf8');
    return [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(body => body.trim());
}

function boot(filename, symbols) {
    const element = { addEventListener() {} };
    const document = {
        getElementById: () => element,
        addEventListener() {}
    };
    const context = vm.createContext({ document, window: { addEventListener() {} } });
    const body = scripts(filename).at(-1);
    return vm.runInContext(body + '\n({' + symbols.join(',') + '})', context);
}

const names = ['IPv4', 'AccessLists', 'DHCP', 'IOS', 'State', 'TopologySchema', 'NetworkEngine', 'EndDevice',
    'Router', 'Switch', 'Dot1Q', 'LogicalPorts', 'SpanningTree', 'RIP', 'NAT', 'Services'];
const plain = data => JSON.parse(JSON.stringify(data));

test('todos os scripts inline têm sintaxe JavaScript válida', () => {
    for (const source of scripts('index.html')) assert.doesNotThrow(() => new vm.Script(source));
});

test('IPv4 valida octetos, máscaras e alinhamento de rede', () => {
    const { IPv4 } = boot('index.html', names);
    for (const address of ['256.1.0.0', '1.01.1.1', '1.2.3', '1.2.3.4 ', 'x.x.x.x']) assert.equal(IPv4.valid(address), false);
    assert.equal(IPv4.valid('10.50.0.2'), true);
    assert.equal(IPv4.prefix('255.0.255.0'), -1);
    assert.equal(IPv4.prefix('255.255.252.0'), 22);
    assert.equal(IPv4.prefix('0.0.0.0'), 0);
    assert.equal(IPv4.prefix('255.255.255.255'), 32);
    assert.equal(IPv4.validRoute({ dest: '172.17.2.10', mask: '255.255.255.0', nextHop: '192.168.1.1' }), false);
});

test('maior prefixo vence rota padrão e prefixos menos específicos', () => {
    const { IPv4 } = boot('index.html', names);
    const routes = [
        { dest: '0.0.0.0', mask: '0.0.0.0', nextHop: '10.0.0.1' },
        { dest: '10.0.0.0', mask: '255.0.0.0', nextHop: '10.0.0.2' },
        { dest: '10.33.12.0', mask: '255.255.255.0', nextHop: '10.0.0.3' },
        { dest: '10.33.12.1', mask: '255.255.255.0', nextHop: '10.0.0.4' }
    ];
    assert.equal(IPv4.route('10.33.12.10', routes), routes[2]);
    assert.equal(IPv4.route('10.33.99.10', routes), routes[1]);
    assert.equal(IPv4.route('203.0.113.10', routes), routes[0]);
});

test('ACL respeita ordem, wildcard, protocolo e negação implícita', () => {
    const { AccessLists } = boot('index.html', names);
    const deny = AccessLists.parse('101', 'deny icmp 192.168.10.0 0.0.0.255 host 192.168.20.2'.split(' '));
    const permit = AccessLists.parse('101', 'permit ip any any'.split(' '));
    const packet = { source: '192.168.10.8', destination: '192.168.20.2', protocol: 'icmp' };
    assert.equal(AccessLists.decision([deny, permit], packet), 'deny');
    assert.equal(AccessLists.decision([permit, deny], packet), 'permit');
    assert.equal(AccessLists.decision([deny, permit], { ...packet, protocol: 'tcp' }), 'permit');
    assert.equal(AccessLists.decision([], packet), 'deny');
    assert.equal(AccessLists.parse('30', 'permit host 192.168.10.8'.split(' ')).destination, null);
    assert.equal(AccessLists.parse('101', 'deny icmp any'.split(' ')), null);
});

test('DHCP ignora gateway, endereços ocupados e broadcast', () => {
    const { DHCP } = boot('index.html', names);
    const pool = { network: '192.168.100.0', mask: '255.255.255.248', gateway: '192.168.100.1' };
    const hosts = [2, 3, 4, 5].map(last => '192.168.100.' + last);
    assert.equal(DHCP.offer(pool, hosts), '192.168.100.6');
    assert.equal(DHCP.offer(pool, [...hosts, '192.168.100.6']), null);
    assert.equal(DHCP.offer({ ...pool, mask: '255.255.255.254' }, []), null);
});

test('DHCP não volta ao início da rede quando o intervalo configurado acaba', () => {
    const { DHCP } = boot('index.html', names);
    const pool = { startIp: '192.168.100.5', mask: '255.255.255.248', gateway: '192.168.100.1' };
    assert.equal(DHCP.offer(pool, []), '192.168.100.5');
    assert.equal(DHCP.offer(pool, ['192.168.100.5']), '192.168.100.6');
    assert.equal(DHCP.offer(pool, ['192.168.100.5', '192.168.100.6']), null);
});

function topology() {
    const app = boot('index.html', names);
    const a = new app.EndDevice('pc', 'A', 1, 1);
    const b = new app.EndDevice('server', 'B', 2, 2);
    const router = new app.Router('router', 'R', 1, 2);
    const sw = new app.Switch('switch', 'S', 2, 1);
    a.interfaces[0].ip = '192.168.10.2';
    a.gateway = '192.168.10.1';
    b.interfaces[0].ip = '192.168.20.2';
    b.gateway = '192.168.20.1';
    router.interfaces[0].ip = a.gateway;
    router.interfaces[1].ip = b.gateway;
    app.State.devices = [a, b, router, sw];
    const connect = (first, srcIntf, second, tgtIntf) => {
        const id = 'link_' + app.State.links.length;
        first.interfaces[srcIntf].connectedTo = second.interfaces[tgtIntf].connectedTo = id;
        app.State.links.push({ id, sourceId: first.id, targetId: second.id, srcIntf, tgtIntf, type: 'straight' });
    };
    connect(a, 0, sw, 0);
    connect(sw, 1, router, 0);
    connect(router, 1, b, 0);
    return { ...app, a, b, router, sw };
}

test('encaminhamento aplica ACL na direção e na interface corretas', () => {
    const { a, b, router, AccessLists, NetworkEngine } = topology();
    const dst = b.interfaces[0].ip;
    assert.equal(NetworkEngine.traceRouteLogic(a, dst, { learn: true }).success, true);
    assert.equal(a.arpTable['192.168.10.1'], router.interfaces[0].mac);
    assert.equal(a.arpTable[dst], undefined);
    router.accessLists[101] = [
        AccessLists.parse('101', 'deny icmp host 192.168.10.2 host 192.168.20.2'.split(' ')),
        AccessLists.parse('101', 'permit ip any any'.split(' '))
    ];
    router.interfaces[0].acl = { in: '101' };
    assert.match(NetworkEngine.traceRouteLogic(a, dst).error, /ACL 101.*entrada/);
    assert.equal(NetworkEngine.traceRouteLogic(a, dst, { protocol: 'tcp' }).success, true);
    assert.equal(NetworkEngine.traceRouteLogic(b, a.interfaces[0].ip).success, true);
    router.interfaces[0].acl = {};
    router.interfaces[1].acl = { out: '101' };
    assert.match(NetworkEngine.traceRouteLogic(a, dst).error, /ACL 101.*saída/);
});

test('VLAN ou porta desligada impede o salto Ethernet', () => {
    const { a, b, sw, NetworkEngine } = topology();
    sw.vlans[20] = 'VISITANTES';
    sw.interfaces[0].vlan = 20;
    assert.match(NetworkEngine.traceRouteLogic(a, b.interfaces[0].ip).error, /ARP sem resposta/);
    sw.interfaces[1].vlan = 20;
    assert.equal(NetworkEngine.traceRouteLogic(a, b.interfaces[0].ip).success, true);
    sw.interfaces[1].adminUp = false;
    assert.equal(NetworkEngine.traceRouteLogic(a, b.interfaces[0].ip).success, false);
});

test('esquema migra exportações originais e não confia em ligações declaradas na porta', () => {
    const { TopologySchema } = topology();
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'topologia-legada.json'), 'utf8'));
    data.devices[0].interfaces[0].connectedTo = 'link_errado';
    data.devices[0].prompt = 'IGNORAR';
    const saved = TopologySchema.read(data);
    assert.equal(saved.devices[0].interfaces[0].connectedTo, 'link_cabo');
    assert.equal(saved.devices[0].interfaces[0].vlan, 1);
    assert.equal(saved.devices[0].prompt, undefined);
    assert.equal(saved.links.length, 1);
    data.links[0].tgtIntf = 8;
    assert.throws(() => TopologySchema.read(data), /portas livres válidas/);
});

test('abreviações IOS resolve show e nomes de portas sem adivinhar comandos ambíguos', () => {
    const { IOS, router } = topology();
    assert.equal(IOS.show('sh ip int br'), 'show ip interface brief');
    assert.equal(IOS.show('sh ip ar'), 'show ip arp');
    assert.equal(IOS.show('sh ip'), 'sh ip');
    assert.equal(IOS.interfaceIndex(router, 'g0/1'), 1);
    assert.equal(IOS.interfaceIndex(router, '0/1'), -1);
    assert.match(IOS.help('sh ip r'), /show ip route/);
});

test('lista 802.1Q agrupa faixas e rejeita VLANs inválidas', () => {
    const { Dot1Q, sw } = topology();
    assert.equal(Dot1Q.format(Dot1Q.list('20,10,11-12,21')), '10-12,20-21');
    assert.equal(Dot1Q.list('all'), null);
    for (const input of ['0', '4095', '12-10', '15,,16', '12-13-14']) assert.throws(() => Dot1Q.list(input));
    sw.vlans[10] = 'ALUNOS';
    sw.vlans[20] = 'DOCENTES';
    const trunk = { mode: 'trunk', nativeVlan: 10, allowed: [10, 20] };
    assert.equal(Dot1Q.wire(sw, trunk, 10), null);
    assert.equal(Dot1Q.wire(sw, trunk, 20), 20);
    assert.equal(Dot1Q.receive(sw, trunk, null), 10);
    assert.equal(Dot1Q.receive(sw, trunk, 42), undefined);
    assert.equal(Dot1Q.receive(sw, { vlan: 20 }, 20), undefined);
});

test('trunk com lista none não transporta nem a VLAN nativa', () => {
    const { Dot1Q, sw } = topology();
    sw.vlans[10] = 'ALUNOS';
    const trunk = { mode: 'trunk', nativeVlan: 10, allowed: Dot1Q.list('none') };
    assert.equal(Dot1Q.format(trunk.allowed), 'none');
    assert.equal(Dot1Q.wire(sw, trunk, 10), undefined);
    assert.equal(Dot1Q.receive(sw, trunk, null), undefined);
});

test('ACL com eq em origem e destino distingue TCP/UDP, portas e valores inválidos', () => {
    const { AccessLists, TopologySchema, router, State } = topology();
    const permit = AccessLists.parse('110', 'permit tcp any eq 53000 host 192.168.20.2 eq www'.split(' '));
    const packet = { protocol: 'tcp', source: '192.168.10.1', destination: '192.168.20.2', sourcePort: 53000, destinationPort: 80 };
    assert.equal(AccessLists.decision([permit], packet), 'permit');
    assert.equal(AccessLists.decision([permit], { ...packet, sourcePort: 53001 }), 'deny');
    assert.equal(AccessLists.decision([permit], { ...packet, destinationPort: 8080 }), 'deny');
    assert.equal(AccessLists.decision([permit], { ...packet, protocol: 'udp' }), 'deny');
    assert.equal(AccessLists.parse('110', 'permit icmp any any eq 80'.split(' ')), null);
    assert.equal(AccessLists.parse('110', 'permit tcp any any eq 65536'.split(' ')), null);
    router.accessLists[110] = [permit];
    const restored = TopologySchema.read(plain(State)).devices.find(device => device.id === router.id);
    assert.equal(AccessLists.text(restored.accessLists[110][0]), 'permit tcp any eq 53000 host 192.168.20.2 eq 80');
});

test('PAT restaura portas somente para o par remoto da sessão', () => {
    const { NAT, AccessLists, router, a, b } = topology();
    const [inside, outside] = router.interfaces;
    inside.natRole = 'inside';
    outside.natRole = 'outside';
    router.accessLists[1] = [AccessLists.parse('1', 'permit any'.split(' '))];
    router.nat = { acl: '1', outside: outside.name };
    const states = new WeakMap();
    const packet = { source: a.interfaces[0].ip, destination: b.interfaces[0].ip, protocol: 'udp', sourcePort: 50500, destinationPort: 53 };
    const request = NAT.outbound(router, inside, outside, packet, states);
    assert.equal(request.source, outside.ip);
    const reply = { source: packet.destination, destination: request.source, protocol: 'udp', sourcePort: 53, destinationPort: request.sourcePort };
    const accepted = NAT.inbound(router, outside, reply, states);
    assert.equal(accepted.destination, packet.source);
    assert.equal(accepted.destinationPort, packet.sourcePort);
    assert.equal(NAT.inbound(router, outside, { ...reply, sourcePort: 54 }, states), false);
    assert.equal(NAT.inbound(router, outside, { ...reply, source: '198.51.100.2' }, states), false);
});
