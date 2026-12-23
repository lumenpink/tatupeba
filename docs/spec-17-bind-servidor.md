# Especificação 17 — Opção de bind do servidor HTTP (ticket #44)

## Decisão

O servidor HTTP do tatupeba (`tatupeba serve`) ganha uma opção de **host de
bind**. Decisão da Lumen em 2026-12-23 (grill do tulipa-infra#236): no
obizero, o contêiner do tatupeba roda colado na rede da máquina (host
network) para alcançar a API local do Zotero em `127.0.0.1:23119`
(spec-16), e a porta 3001 **só** pode responder no localhost da máquina —
nunca na rede interna.

Até aqui o host era fixo no código (`0.0.0.0`), sem variável nem flag: com
host network, a 3001 ficaria exposta na rede; sem host network, o contêiner
não alcançaria o Zotero. Nenhuma configuração fechava as duas pontas.

## Contrato da opção

- Nome: variável de ambiente `HOST`, flag de linha de comando `--host` e
  campo `serverHost` no `~/.config/tatupeba/config.json` — o mesmo padrão
  das demais opções do projeto (ex.: `ZOTERO_LOCAL_URL` da spec-16, lida de
  env, `.env` ou config de usuária, nessa ordem).
- Precedência: `--host` > `HOST` (env) > `HOST` (`.env`) >
  `serverHost` (config.json) > padrão.
- **Padrão inalterado: `0.0.0.0`.** Quem roda hoje sem configurar nada (o
  contêiner no obitwo) não muda de comportamento.
- A porta segue como já era: `--port` > `PORT` > `3001`.
- No obizero, a configuração da virada é `HOST=127.0.0.1`: o servidor
  responde em `127.0.0.1:3001` e **não** responde pelo IP da rede.

## Aceite desta entrega

- Suíte verde com testes provando: bind explícito em `127.0.0.1` sobe e
  responde só no local (a tentativa pelo IP da rede é recusada); a
  configuração resolve `HOST` de env e o padrão `0.0.0.0` sem nada
  configurado; a flag `--host` chega ao servidor.
- Prova dupla de bind registrada no laudo do ticket: responde em
  `127.0.0.1:3001` e não responde pelo IP da rede, com `HOST=127.0.0.1`.
- Mutação manual do diff (o `cccp mutate` é Rust-only), como nas entregas
  anteriores do repo: 4 mutantes mortos pelos testes — padrão trocado para
  `127.0.0.1`, `HOST` do ambiente ignorado na config, servidor ignorando
  `config.serverHost` e CLI sem o parse do `--host`.

## Entrega

Implementado neste ciclo: `serverHost` em `src/config.js`, resolução em
`src/server.js` e `--host` na CLI, com a suíte em 89/89 e a prova dupla de
bind registrada no laudo do ticket #44.
