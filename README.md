# Projeto Cisco Redes — SwitchLab Enterprise

Simulador didático de redes em português, executado no navegador. Abra `index.html` no Chrome ou, para usar HTTP local, execute `python3 -m http.server 8000` na raiz e acesse `http://localhost:8000/`. Não há backend.

**Demo:** [GitHub Pages](https://joaovictoreth1.github.io/Projeto-cisco-redes/) — pode retornar 404 até que o primeiro deploy funcione. Use a execução local enquanto isso.

![Topologia no SwitchLab](docs/capturas/topologia.png)

[Guias](docs/capturas/guias.png) · [Diagnóstico 802.1Q](docs/capturas/diagnostico-8021q.png) · [Diagnóstico PAT](docs/capturas/diagnostico-pat.png)

## Primeiro exercício

1. Abra **Guias**, selecione **Política com ACL estendida** e clique em **Carregar cenário**.
2. Clique com o botão direito no R-Gateway e abra o terminal. No roteador:

   ```text
   enable
   configure terminal
   access-list 101 deny icmp host 192.168.10.10 host 192.168.20.50
   access-list 101 permit ip any any
   interface g0/0
   ip access-group 101 in
   end
   show access-lists
   ```

3. Abra o terminal do PC-Admin e execute `ping 192.168.20.50`. Use **Passos** e **Avançar** para inspecionar cada enlace. As sondas ARP aparecem em âmbar. No painel **Sniffer PDU**, clique num registro para inspecionar as camadas.
4. Reabra **Guias** e clique em **Verificar topologia atual**. O verificador examina a configuração e o resultado do encaminhamento, sem exigir que você siga uma única sequência de comandos.

## Referência rápida

| Onde | Comandos ou ações |
|---|---|
| Terminal de roteador ou switch | `?`, `show ip ?`, `sh run`, `sh ip int br`, `show arp` |
| Configuração do roteador | `ip route <rede> <máscara> <próximo-salto>`, `ip dhcp pool <nome>`, `access-list` |
| Configuração de pool | `network <rede> <máscara>`, `default-router <endereço>` |
| Configuração de interface | `ip address <ip> <máscara>`, `ip access-group <acl> in\|out`, `shutdown`, `no shutdown` |
| Switch | `vlan <id>`, `name <nome>`, `switchport access vlan <id>`, `show vlan brief` |
| Trunk 802.1Q | `switchport mode trunk`, `switchport trunk allowed vlan 10,20-22`, `switchport trunk native vlan 10`, `show interfaces trunk`, `show interfaces switchport` |
| Router-on-a-stick | `interface g0/0.10`, `encapsulation dot1q 10`, `ip address 192.168.10.1 255.255.255.0` |
| ACL TCP/UDP | `access-list 110 permit tcp any host 192.168.20.50 eq 80`, `access-list 110 permit udp any host 192.168.20.50 eq domain` |
| Servidor simulado | `service http enable 80 Portal`, `service dns record 53 portal.lab 192.168.20.50`, `show services` |
| Cliente simulado | `http 192.168.20.50 [porta]`, `nslookup portal.lab 192.168.20.50 [porta]` |
| PAT | `ip nat inside` / `ip nat outside` na interface, `ip nat inside source list 1 interface g0/1 overload` no modo global, `show ip nat translations`, `show ip nat statistics` |
| RIPv2 | `router rip`, `version 2`, `network 10.0.0.0`, `passive-interface g0/1`, `show ip protocols`, `show ip route [IPv4]` |
| STP | `spanning-tree priority 4096`, `show spanning-tree vlan 1`, `shutdown` para testar a recuperação |
| Terminal da estação | `ping <ip>`, `traceroute <ip>`, `arp -a`, `ipconfig /renew` |
| Persistência | **Salvar/Carregar** no navegador ou **Exportar/Importar** JSON; **Ctrl+Z/Ctrl+Y** para desfazer/refazer |

Ao verificar um trunk, compare a VLAN nativa e a lista de VLANs permitidas
nos dois lados com `show interfaces trunk`. Uma VLAN nativa também deve
estar permitida para que seus quadros atravessem a porta.

## Laboratórios guiados

Abra **Guias**, carregue o cenário, cumpra os três objetivos e clique em **Verificar topologia atual**. As dicas podem ser abertas individualmente.

| Laboratório | O que verificar |
|---|---|
| Endereçamento e gateway | Configuração da estação e ida/volta entre LANs |
| Rotas estáticas entre filiais | Próximo salto em cada filial e traceroute |
| Servidor DHCP para estações | Duas concessões distintas com gateway |
| Política com ACL estendida | ICMP bloqueado e outro protocolo autorizado |
| Isolamento por VLAN de acesso | Estação isolada, sem perder acesso da outra ao roteador |
| 802.1Q e router-on-a-stick | Trunks entre switches, VLANs permitidas e roteamento por subinterfaces |
| ACL TCP/UDP com HTTP e DNS | HTTP/80 e DNS/53 permitidos; HTTP/8080 bloqueado |
| PAT: dois clientes, um endereço público | Sessões com portas públicas diferentes e caminho de retorno |
| RIPv2 em três roteadores | Duas rodadas para aprender a LAN remota, sem rotas estáticas |
| STP | Eleição da raiz, uma porta alternada bloqueada e recuperação após desligar um enlace |

Ao comparar rotas estáticas, consulte `show ip route <IPv4>` para o destino
do teste. Quando mais de uma rota se aplica, o próximo salto mostrado é o
da rota com o prefixo mais específico.

Use **Diagnóstico** para seguir decisões de ida e volta (rotas, tags, ACL e PAT) sem gravar traduções ou gerar tráfego. As outras abas exibem portas/STP, tabelas de rotas e sessões PAT. Configurações de trunk, subinterfaces, ACLs, serviços, PAT e RIP vão no JSON; traduções PAT são temporárias.

## Verificação

Com Node.js 22 ou superior:

```sh
node --test tests/ipv4.test.mjs tests/core.test.cjs
npm install --no-save playwright
npx playwright install chromium
node tests/browser.test.cjs
```

`CHROME` pode apontar para um executável já instalado; `DEMO_URL` aponta o teste para uma URL HTTP em vez do arquivo local. `CAPTURE=1` grava imagens em `docs/capturas/`. O roteiro Playwright carrega, configura, exercita e verifica os dez laboratórios. Também verifica importação/exportação, undo/redo, o diagnóstico e a ausência de erros JavaScript no console durante a execução.

Para reproduzir uma falha do simulador sem o navegador, execute apenas
`node --test tests/core.test.cjs`. Para isolar a seleção de rotas IPv4,
execute `node --test tests/ipv4.test.mjs`.

## Publicar no GitHub Pages

1. No GitHub, abra **Settings → Pages → Build and deployment → Source** e selecione **GitHub Actions**. Essa configuração precisa ser feita por alguém com acesso administrativo.
2. Após integrar as mudanças à `main`, abra **Actions → Deploy to GitHub Pages**. O push na `main` inicia a publicação; para publicar manualmente, escolha **Run workflow** na `main`.
3. As suítes Node rodam antes da publicação. O workflow empacota `index.html` na raiz de `_site`. Abra a URL indicada na execução somente após o job `deploy` ficar verde.

Se **Setup Pages** falhar com `Get Pages site failed` ou `HttpError: Not Found`, verifique a configuração do passo 1. Essa falha acontece antes do envio do HTML; mudar o endereço ou a pasta do arquivo não resolve esse caso.

## Limites

O simulador não executa IOS real nem envia pacotes pela rede. HTTP retorna uma resposta lógica e DNS consulta registros A locais; não há sockets, TLS ou resolução recursiva. ACL por porta aceita `eq` em origem e/ou destino. PAT usa o IP da interface externa, sem pools ou redirecionamento estático. RIPv2 calcula rodadas de convergência no estado atual, sem temporizadores, redistribuição ou tráfego RIP no enlace. STP calcula a árvore por VLAN e aplica o bloqueio de imediato, sem temporizadores, BPDUs ou MSTP. DHCP é local à LAN, sem relay. Traceroute mostra o caminho simulado, sem sondas individuais de TTL crescente. Tailwind, ícones e fontes continuam dependendo de CDNs para o visual completo.
