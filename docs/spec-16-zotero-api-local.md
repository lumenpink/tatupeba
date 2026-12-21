# Especificação 16 — Leitura pela API local do Zotero (ticket #40)

## Decisão

O Tatupeba lê a biblioteca do Zotero **instalado na mesma máquina**, pela API
local dele, e não mais pela Web API (`api.zotero.org`). Decisão da Lumen em
2026-12-21 (conversa Zotero): o Zotero always-on já roda no obizero
(tulipa-infra#131) e o tatupeba inteiro se concentra nele.

Esta spec **substitui o caminho de acesso** descrito na spec-10 (coleções) e
na spec-13 (download de imagem de anotação): o formato dos dados (API v3) não
muda; muda a base, a autenticação e a origem dos arquivos de anotação.

## Contrato de acesso

- Base padrão: `http://127.0.0.1:23119/api`, configurável por
  `ZOTERO_LOCAL_URL` (env, `.env` ou `~/.config/tatupeba/config.json`, campo
  `zoteroLocalUrl`) para testes e diagnósticos. A porta 23119 é a do servidor
  local do Zotero e **não deve ser exposta na rede**: a API local não tem
  autenticação e é para uso da mesma máquina.
- Biblioteca local é sempre `users/0` (a usuária local do Zotero instalado),
  nos mesmos endpoints v3 de antes: `collections`, `items` (anotações vêm
  como itens do tipo `annotation`).
- **Sem credencial**: nada de `ZOTERO_USER_ID`/`ZOTERO_API_KEY` — os campos
  foram aposentados da configuração e o cliente não envia header
  `Authorization`. Configurações antigas com esses campos são ignoradas.
- Pré-condição na máquina: a preferência do Zotero *"Allow other applications
  on this computer to communicate with Zotero"* (Avançado) precisa estar
  ligada; sem ela, a API local recusa as leituras (ver erros nomeados).

## Arquivos de anotação

A Web API servia o arquivo de imagem de anotação em `/items/{key}/file`; a
API local não tem equivalente. A extração passa a ser **só** a partir do
storage local do Zotero (`ZOTERO_STORAGE_DIR`, o caminho que a spec-15 já
usava para os zips dos PDFs): recorte extraído do PDF guardado, como já era a
via principal. Se o storage não fornecer a imagem, o sync registra o aviso e
segue **sem fallback** para a Web API.

## Erros nomeados (fail-fast, sem fallback)

Um só caminho canônico: falhar alto e nomeado, nunca cair em silêncio para a
rota web.

| Código | Significado | Causa provável |
| --- | --- | --- |
| `ERR_ZOTERO_LOCAL_OFFLINE` | Zotero local inacessível (a conexão nem abre) | Zotero fechado ou não instalado nesta máquina |
| `ERR_ZOTERO_LOCAL_API_DISABLED` | A API local recusou com HTTP 403 | Preferência *"Allow other applications..."* desligada |
| `ERR_ZOTERO_LOCAL_HTTP` | Outro erro HTTP da API local | Resposta inesperada do Zotero local (status no erro) |

## Aceite desta entrega

- Suíte de testes verde com dublê da API local provando: URLs em
  `users/0` na base local, ausência de header de credencial, erros nomeados
  acima e extração de anotação sem nenhuma chamada a `api.zotero.org`.
- A prova viva contra o Zotero real do obizero (sync gerando as mesmas notas
  da rota web) **não** roda na máquina de desenvolvimento: ela acontece no
  deploy da mudança de máquina (tulipa-infra#236), com o tatupeba instalado
  ao lado do Zotero always-on.
- Mutação manual do diff (o `cccp mutate` é Rust-only): 3 mutantes mortos
  pelos testes — `users/0` trocado por outra usuária na URL de itens, erro
  403 classificado com o código errado e base local sem remover a barra
  final. Todos revertidos após a prova.
- Validação do ciclo do #40: suíte completa `node --test` 83/83 verde,
  `biome check` limpo, `cccp check --strict` 23/24 (a única falha é o hook
  `commit-msg` ausente no ambiente de desenvolvimento, pré-existente).
