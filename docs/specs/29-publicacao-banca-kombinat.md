# Especificação do Ticket #29: Publicação na Banca via Kombinat/Gossnab (delivery.toml)

- **Ticket:** [#29](https://gambi.2lp.in/lumen/tatupeba/issues/29)
- **Branch:** `feat/29-publicacao-banca-kombinat`
- **Decisão da Lumen (2026-12-14):** a publicação na Banca ocorre **pelo
  Kombinat, acionado pelo Gossnab através das instruções do
  `.gost/delivery.toml`** — não por script avulso de dispatch/upload no CI.

---

## 1. O mecanismo real da casa (evidência)

1. O repo declara as frentes de entrega em `.gost/delivery.toml`
   (convenção de presença ativa, spec-27 do Gossnab). O tatupeba já
   declara `[binaries] target = "banca"` e `[services]` (stack tatupeba
   no obitwo).
2. A CI publica os artefatos nos Generic Packages da Gambi via
   `cccp package upload` — e **só isso**: a auditoria
   `test/audit_cd_workflow.sh` proíbe `wrangler`, clone da `banca.git`,
   SSH direto e afins no workflow (doutrina da spec-20 deste repo:
   delegar entregas ao Kombinat).
3. O webhook `package: created` da Gambi aciona o `gossnabd`, que
   despacha `kn delivery <repo> --channel <canal> --version <versão>`
   (spec-26 do Gossnab).
4. O Kombinat (`src/cd/banca.rs::deliver_binaries_from_gambi`) lista os
   arquivos do pacote genérico `lumen/tatupeba@<versão>`, baixa todos
   (exceto `.apk`, `site.tar.gz`, `book.tar.gz`, `dist.tar.gz`), sobe
   para o R2 em `downloads/tatupeba/<canal>/<arquivo>` e no alias
   `downloads/tatupeba/<canal>-latest/<arquivo>`, atualiza o
   `downloads/catalog.json` do R2 e aplica a retenção da seção
   `[binaries]` (padrão: 5 stable / 10 nightly).
5. Prova viva: o `catalog.json` do R2 contém entradas do tatupeba até
   `0.1.0-dev.88+20261124` (nightly, 2026-11-28), entregues por esse
   caminho a partir dos pacotes atuais.

## 2. O que falta (este ticket)

1. **Binários puros no pacote.** Hoje o job `deploy-banca` só inclui os
   bundles `.tar.gz`/`.zip` em `dist/packages`. O contrato v1 de
   manifesto de canal da Banca (banca#73) só enxerga artefatos
   `type: "binary"`, `format: "raw"` — bundles são `archive`. Sem
   binário puro no pacote, não há artefato `raw` para o Kombinat
   entregar nem para o manifesto de canal.
   - Correção: o passo de empacotamento passa a copiar os binários de
     `dist/bin` para `dist/packages` com os nomes do contrato v1
     (mesmo padrão do mocambo):
     - `tatupeba-<versão>-linux-amd64` ← `dist/bin/tatupeba-linux-amd64`
     - `tatupeba-<versão>-linux-arm64` ← `dist/bin/tatupeba-linux-arm64`
     - `tatupeba-<versão>-windows-amd64` ← `dist/bin/tatupeba.exe`
   - Os bundles continuam sendo publicados (consumidores e histórico
     do catálogo apontam para eles); nada é removido.
2. **Verbete na Banca.** A descrição do tatupeba nos geradores da Banca
   (`DEFAULT_APPS` de `scripts/banca_catalog.py` e
   `scripts/rotate-downloads.py`, e o campo `description` de
   `site/downloads/tatupeba/index.json`) diz "Blindagem e firewall de
   borda com regras atômicas" — errado. O correto, conforme
   `data/projects.json` da própria Banca: "Extrator e sincronizador
   contínuo do acervo Zotero para o cofre Obsidian e base de
   conhecimento", categoria `pesquisa`. Correção no repo `lumen/banca`,
   em ticket próprio.
3. **Manifesto `<canal>.json`.** É gerado pelo mecanismo genérico da
   Banca (`scripts/banca_channel_manifest.py::sync_channel_manifests`)
   a partir do catálogo unificado, selecionando os binários puros da
   última versão de cada canal. Com (1) entregue, a primeira release
   com binários puros curada no catálogo gera
   `site/downloads/tatupeba/nightly.json` (e `stable.json` na primeira
   tag), servido em `banca.2lp.in/downloads/tatupeba/<canal>.json`.
   A cobertura do mecanismo para o tatupeba é provada por teste com
   fixture no repo da Banca.

## 3. Fora de escopo

- Qualquer script de upload/dispatch no CI (proibido pela auditoria).
- O updater (`tatupeba update`/`check-update`) — é a fatia seguinte
  do #2, que consome o manifesto gerado por este caminho.
- Alterar o Kombinat ou o Gossnab: o mecanismo já suporta o tatupeba;
  nenhuma mudança é necessária neles.

## 4. Árvore de Decisão Técnica (Natasha)

- **Por que binário puro com nome `tatupeba-<versão>-<plataforma>`?**
  É o nome que o contrato v1 da Banca e os updaters da casa (mocambo,
  `fux`) consomem: plataforma explícita, sem extensão, `sha256` e
  `size` deriváveis do objeto no R2. Inventar outro nome quebraria a
  convenção já provada.
- **Por que manter os bundles?** O catálogo e os aliases históricos
  apontam para eles; presença ativa não é remoção. O binário puro é
  uma frente adicional do mesmo pacote.
- **Por que não corrigir a descrição só no `catalog.json`?** Ele é
  gerado: a fonte são o `DEFAULT_APPS` dos geradores e o
  `index.json` do app. Corrigir na fonte e regenerar.

## 5. Validação

- `test/audit_cd_workflow.sh` estendido (Fase 4, vermelho antes):
  exige `[binaries] target = "banca"` no `delivery.toml` e os três
  binários puros preparados em `dist/packages` no workflow.
- `node --test` verde; `bash test/audit_cd_workflow.sh` verde.
- Prova final (posterior, não bloqueia): a primeira release real
  passando por Gossnab/Kombinat, com os binários puros visíveis em
  `bucket.2lp.in/downloads/tatupeba/<canal>/` e no `catalog.json` do R2.
