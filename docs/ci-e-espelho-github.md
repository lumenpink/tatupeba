# CI e espelho no GitHub

Contrato permanente de como a CI do tatupeba se divide entre as duas
forjas. Desenho fechado da fábrica (correção da Lumen em 2026-12-23,
ticket #43): **tudo roda no GitHub** — checks, build e publicações,
inclusive contêineres e as publicações da Banca; **em casa é só
entrega**, pelo Kombinat sob despacho do Gossnab. Este contrato
aposenta o desenho anterior (onda 2, ticket #34), em que o GitHub era
só espelho de checks e a publicação morava na forja.

## Canônica

A forja canônica é a Gambi (`gambi.2lp.in/lumen/tatupeba`): tickets,
PRs, ciclo cccp e releases nascem e fecham lá. O GitHub
(`github.com/lumenpink/tatupeba`) é espelho público (vitrine) e
executor de toda a CI, alimentado por push mirror da Gambi.

Issues e PRs vivem na Gambi; merge é ato exclusivo da forja.

## Workflows

- `.github/workflows/ci.yml` — workflow único de CI no GitHub, com
  três jobs, todos sob a guarda
  `if: github.server_url == 'https://github.com'` (se a Forgejo ler o
  arquivo pelo fallback, os jobs são pulados sem custo):
  - `test` — os checks: `npm ci`, Format Check
    (`npx biome check . || npx prettier --check .`), `node --test`,
    `bash test/audit_cd_workflow.sh` e a auditoria cccp informativa
    (`cccp hook -i`/`cccp check --strict`, com `|| true`). Roda no
    contêiner hermético `ghcr.io/lumenpink/gost-ci-cross:latest`.
    Logo após o checkout, o passo
    `git config --global --add safe.directory "$GITHUB_WORKSPACE"`
    registra o workspace pro git do contêiner (sem isso ele recusa o
    diretório por *dubious ownership* nos passos que usam git).
  - `publish-image` — build e push da imagem de contêiner do
    tatupeba pro GHCR, nos moldes do gossnab: imagem
    `ghcr.io/${{ github.repository }}`, tags = VERSION do commit e
    `latest`, login com o `GITHUB_TOKEN` do run
    (`permissions: packages: write`) — nenhum segredo de registro e
    nenhum endereço da infra da dona no arquivo. Só roda em push pra
    `main` ou tag `v*` (ou dispatch manual), depois do `test` verde.
  - `notify` — fase final canônica: avisa o Gossnab uma única vez por
    (repo, SHA) com o manifesto `ci_ready`, incluindo o descritor da
    imagem publicada. Autenticação pelo token OIDC efêmero do run
    (`id-token: write`, nenhum segredo de notify) e
    endpoint/audiência por variáveis do repo (`GOSSNAB_URL` /
    `GOSSNAB_AUDIENCE`): sem as variáveis, o job é pulado como verde —
    um clone sem a infra da casa roda verde.
- `.forgejo/workflows/ci.yml` — workflow da Gambi, com três jobs:
  - `test` — os mesmos checks do job `test` do GitHub.
  - `deploy-banca` — build multiarch (bun) e publish de pacotes pra
    Banca via `cccp package upload`, com segredos da fábrica.
  - `version-bump` — bump pós-merge pelo cccp.
  A forja **não publica mais imagem de contêiner**: o job
  `build-and-deploy-docker` (build + push pro Docker Hub) foi removido
  no ticket #43. Publicação de imagem é exclusiva do job
  `publish-image` do GitHub.

Os dois workflows leem a imagem hermética do GHCR
(`ghcr.io/lumenpink/gost-ci-cross:latest`, mesma tag `latest`): o host
muda, a imagem é a mesma.

## Env e o par no_proxy/NO_PROXY

O workflow da forja não declara o par no `env`. No workflow do GitHub
fica **só** o `no_proxy` minúsculo: o compilador de workflows do
GitHub trata chaves de `env` sem distinguir maiúsculas de minúsculas e
rejeita o arquivo inteiro quando `no_proxy` e `NO_PROXY` aparecem no
mesmo mapa.

## Dependências

O tatupeba não tem dependências internas da fábrica: os pacotes npm
vêm do registro público, então o runner do GitHub resolve tudo sem
credencial. No workflow do GitHub, o único segredo é o `GITHUB_TOKEN`
automático do run (login no GHCR e token OIDC do notify); nenhum
segredo nomeado da fábrica é referenciado.

## Actions no espelho

O Actions do espelho precisa estar habilitado no GitHub (repo criado
por espelho nasce com Actions desabilitado; habilitado via API em
2026-12-16, no ticket #34). A prova da CI é o run do Actions disparado
pelo push do espelho após o merge na Gambi, lido até concluir verde —
incluindo, no push pra main, o `publish-image` publicando a imagem e
o `notify` avisando o Gossnab (ou pulado como verde, sem as
variáveis).

## Contrato travado em teste

`test/espelho_github.test.js` (na suíte `node --test`) trava o
contrato: os dois workflows usam a imagem hermética do GHCR (e não a
da Gambi), o espelho tem a guarda de `server_url` e o passo de
`safe.directory`, contém todos os checks do canônico, o
`publish-image` publica pro GHCR com imagem derivada de
`github.repository` e login pelo `GITHUB_TOKEN` (sem Docker Hub e sem
segredos nomeados), o `notify` usa OIDC e variáveis do repo, e o
workflow da forja não contém nenhum passo de publicação de imagem.

Mutação manual do diff (ph7 do ticket #43): 4 mutantes aplicados aos
workflows, todos mortos pelo contrato — guarda de `server_url`
removida do `publish-image`; nome da imagem hardcoded no lugar de
`github.repository`; login com segredo nomeado no lugar do
`GITHUB_TOKEN`; audiência do notify fora das variáveis do repo (este
exigiu fortalecer a asserção: toda referência `vars.*` do job
`notify` deve ser `GOSSNAB_URL` ou `GOSSNAB_AUDIENCE`).

Registro do ciclo (ticket #43): a migração foi entregue em PR na
Gambi; o aceite pleno — a imagem publicada a partir da `main` — só se
cumpre após o merge, quando o primeiro push pra `main` disparar o
`publish-image` e o `notify`. Até lá, a prova deste contrato é o run
do GitHub no head do PR (checks verdes; publish e notify pulados por
desenho fora de push pra `main`/tag).
