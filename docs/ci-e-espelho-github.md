# CI e espelho no GitHub

Contrato permanente de como a CI do tatupeba se divide entre as duas
forjas. Parte da migração de CI externa (onda 2, ticket #34), no desenho
fechado da fábrica: checks fora de casa, publicação em casa.

## Canônica

A forja canônica é a Gambi (`gambi.2lp.in/lumen/tatupeba`): tickets,
PRs, ciclo cccp e releases nascem e fecham lá. O GitHub
(`github.com/lumenpink/tatupeba`) é espelho público (vitrine) e runner
externo de checks, alimentado por push mirror da Gambi (conferido
sincronizado na main `9b6c869` em 2026-12-16).

Issues e PRs vivem na Gambi; merge é ato exclusivo da forja.

## Workflows

- `.forgejo/workflows/ci.yml` — workflow canônico da Gambi, com três
  jobs:
  - `test` — os checks: `npm ci`, Format Check
    (`npx biome check . || npx prettier --check .`), `node --test`,
    `bash test/audit_cd_workflow.sh` e a auditoria cccp informativa
    (`cccp hook -i`/`cccp check --strict`, com `|| true`). Roda no
    contêiner hermético `gost-ci-cross`.
  - `deploy-banca` — build multiarch (bun) e publish de pacotes pra
    Banca via `cccp package upload`, com segredos da fábrica. Exclusivo
    deste arquivo.
  - `build-and-deploy-docker` — build da imagem Docker e push pro
    Docker Hub (registry backup), com segredos. Exclusivo deste
    arquivo.
- `.github/workflows/ci.yml` — espelho de checks pro GitHub Actions.
  Contém **somente** os passos de verificação do job `test` canônico,
  na mesma ordem e com os mesmos comandos, rodando no contêiner
  `ghcr.io/lumenpink/gost-ci-cross:latest` (a mesma imagem hermética,
  publicada no GHCR pela família gost-ci), sem segredos e sem nenhum
  passo de publicação ou deploy. O job tem a guarda
  `if: github.server_url == 'https://github.com'`: se a Forgejo ler
  este arquivo pelo fallback, o job é pulado sem custo. Logo após o
  checkout, o passo
  `git config --global --add safe.directory "$GITHUB_WORKSPACE"`
  registra o workspace pro git do contêiner (sem isso ele recusa o
  diretório por *dubious ownership* nos passos que usam git).

A imagem do workflow canônico também passa a ser lida do GHCR
(`ghcr.io/lumenpink/gost-ci-cross:latest`, mesma tag `latest`): o host
muda, a imagem é a mesma, e o publish continua em casa.

## Env e o par no_proxy/NO_PROXY

O workflow canônico não declara o par no `env`. No espelho do GitHub
fica **só** o `no_proxy` minúsculo: o compilador de workflows do
GitHub trata chaves de `env` sem distinguir maiúsculas de minúsculas e
rejeita o arquivo inteiro quando `no_proxy` e `NO_PROXY` aparecem no
mesmo mapa.

## Dependências

O tatupeba não tem dependências internas da fábrica: os pacotes npm
vêm do registro público, então o runner do GitHub resolve tudo sem
credencial. Nenhum segredo é declarado no workflow do espelho.

## Actions no espelho

O Actions do espelho precisa estar habilitado no GitHub (repo criado
por espelho nasce com Actions desabilitado; habilitado via API em
2026-12-16, no ticket #34). A prova da migração é o run do Actions
disparado pelo push do espelho após o merge na Gambi, lido até
concluir verde.

## Contrato travado em teste

`test/espelho_github.test.js` (na suíte `node --test`) trava a
equivalência: espelho e canônico usam a imagem do GHCR (e não a da
Gambi), o espelho tem a guarda de `server_url` e o passo de
`safe.directory`, contém todos os checks do canônico e não contém
nenhum passo de publicação nem referência a segredos.
