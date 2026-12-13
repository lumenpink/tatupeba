# Especificação Técnica #23: Destino WebDAV genérico

- **Ticket:** [#23](https://gambi.2lp.in/lumen/tatupeba/issues/23)
- **Branch:** `feat/23-destino-webdav`
- **Origem:** decisão da Lumen (ADR-006): acessar direto o Mocambo via
  WebDAV genérico, sem amarra, em vez da pasta do cofre montada via Docker.
- **Status:** implementação em DD-TDD (Fases GOST)

## Problema

Toda a saída era `fs.writeFile` em caminho local (`writeAllNotes` em
`src/markdown.js`, imagens de anotação em `src/zotero.js`), o que obrigava
a montar a pasta do cofre no container via Docker. A geração de conteúdo
já é separada da escrita; faltava o destino ser trocável.

## Desenho

Nova camada `src/storage.js` com dois destinos atrás da mesma interface:

- **Local** (`createLocalStorage`): comportamento atual, byte a byte.
  É o padrão e continua funcionando isolado, sem nenhuma configuração.
- **WebDAV** (`createWebDavStorage`): cliente WebDAV genérico, zero
  dependências (só `fetch`), nada específico do Mocambo além de URL e
  credencial — qualquer servidor WebDAV serve.

Interface do destino (caminhos são opacos para quem chama):

| Método | Local | WebDAV |
|---|---|---|
| `join/dirname/basename` | `node:path` | `node:path/posix` |
| `ensureDir(dir)` | `mkdir -p` | `MKCOL` por segmento (405 = já existe) |
| `listMarkdown(dir)` | `readdir` recursivo | `PROPFIND Depth: 1` recursivo |
| `readText(path)` | `readFile` | `GET` (404 → `null`), devolve também o `ETag` |
| `writeText(path, texto, { ifMatch })` | `writeFile` | `PUT`; com `ifMatch`, manda `If-Match` |
| `writeBinary(path, buffer)` | `writeFile` | `PUT` |
| `exists(path)` | `access` | `HEAD` |
| `remove(path)` | `unlink` | `DELETE` (404 = ok) |

Regras de concorrência (o coração do ticket):

- A varredura (`scanExistingNotes`) guarda o `ETag` de cada nota lida.
- Ao reescrever nota existente via WebDAV, o `PUT` vai com
  `If-Match: <ETag da leitura>`. Se a Lumen editou a nota entre a leitura
  e a escrita, o servidor responde **412** e o tatupeba **não sobrescreve**:
  registra erro `conflito_edicao` no resumo e segue para as outras notas.
- Nota nova é criada com `PUT` + `If-None-Match: *` (criação condicional:
  homônimo surgido entretanto vira conflito reportado, não sobrescrita).
  O `ETag` da leitura só acompanha escrita **no mesmo caminho** —
  renomeação é criação no caminho novo, nunca `If-Match` cruzado (bug
  pego pelos testes desta entrega). Renomeação por citekey é `PUT` no
  novo caminho + `DELETE` no antigo (genérico; `MOVE` varia demais
  entre servidores para ser o caminho padrão).
- Imagem de anotação que já existe no destino é pulada via `HEAD`
  (equivalente ao `fs.access` atual), sem baixar nem extrair de novo.

## Configuração

WebDAV liga quando `WEBDAV_URL` está definido (ambiente, `.env` ou
`webdavUrl` no `config.json` do usuário):

- `WEBDAV_URL`: URL base do servidor (ex.: `https://mocambo.exemplo/dav`).
- `WEBDAV_USERNAME` / `WEBDAV_PASSWORD`: credencial (Basic). Nunca
  registrada em log.
- Com WebDAV ativo, os diretórios de referências (`REFERENCES_DIRS`,
  `referencesDirs`, `--refs`) são caminhos **no servidor**, relativos à
  URL base (ex.: `03_referencia`). Sem WebDAV, seguem caminhos locais.

## Fora de escopo

- A **entrada** de imagens (extração de recortes dos PDFs do storage do
  Zotero, spec-15) continua local: é leitura de PDF com ferramentas de
  sistema, não destino. No modo WebDAV, a extração roda em diretório
  temporário local e só o PNG final é enviado ao destino.
- Servidor HTTP do tatupeba (`serve`) não muda: ele dispara a mesma
  sincronização, que resolve o destino pela configuração.

## Árvore de decisões (contexto para Natasha)

- **Por que interface de destino em vez de `if (webdav)` espalhado?**
  Porque `writeAllNotes` mistura varredura, decisão e escrita; um `if`
  por chamada duplicaria a lógica do contrato v1 em dois caminhos que
  divergem com o tempo. A interface mantém um único caminho de decisão.
- **Por que `If-Match` e não "última escrita vence"?** Porque a nota é
  editada à mão pela Lumen no Obsidian/Mandu; sincronização que atropela
  edição manual destrói exatamente o que o contrato v1 promete preservar.
  Conflito vira erro barulhento, nunca perda silenciosa.
- **Por que não usar `MOVE` na renomeação?** Servidores WebDAV variam no
  suporte e nas precondições do `MOVE`; `PUT`+`DELETE` usa só o núcleo
  garantido do protocolo e, se o `DELETE` falhar, a nota antiga sobra
  marcada — nada se perde.
