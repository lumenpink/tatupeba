# Especificação 18 — Padrão de manifesto de submissão do Cafofo v1 (ticket #49)

## Decisão

Toda entrega de material bibliográfico pra biblioteca da Lumen viaja como um
**pacote de manifesto**: uma pasta com um `manifest.json` e os arquivos que ele
declara, largada numa **fila por arquivo no Cafofo**. Quem envia converte a
origem (BibTeX, formulário, outra ferramenta) pro manifesto; quem consome —
o tatupeba é o primeiro consumidor (ticket #50) — lê **só** o manifesto.

Decisões da Lumen no ticket #48 (2026-12-25), que esta spec fixa:

- Transporte é arquivo no Cafofo; **nenhuma porta nova** em consumidor nenhum.
- O manifesto é **padrão do Cafofo**, não formato privado de um consumidor:
  vai haver outros conversores e outros gatilhos consumindo o mesmo envelope.
- Coleção organiza por contexto (uma por concurso/edital); tags são recorte
  transversal em camadas, **sem economia** (contexto, tipo, lugar, assuntos).
- Item que já existe na biblioteca **não duplica**: soma coleções e tags.
- A spec é do **formato** — agnóstica de consumidor e de destino. O primeiro
  destino é o Zotero local (API local, spec-16), mas o manifesto não carrega
  nada específico dele além das keys devolvidas no relatório.

## O pacote

Um pacote é uma pasta na fila com exatamente:

```text
<pacote>/
  manifest.json      ← o envelope (esta spec)
  <arquivos...>      ← cada arquivo declarado num item, pelo nome exato
  relatorio.json     ← escrito pelo consumidor ao processar (ver Relatório)
```

- O nome da pasta do pacote é livre; a identidade do pacote é o
  `submissionId` do envelope, não o nome da pasta.
- Arquivo presente na pasta e **não declarado** em nenhum item (fora
  `manifest.json` e `relatorio.json`) invalida o pacote
  (`ERR_MANIFEST_ARQUIVO_NAO_DECLARADO`): pacote limpo, sem sobra silenciosa.
- Processado, o pacote **é movido, nunca apagado** (desenho das automações
  via Cafofo): o consumidor move a pasta pra área de processados da fila,
  com o `relatorio.json` dentro.

## Envelope

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `manifestVersion` | string | sim | Versão do padrão: `"1"` nesta spec. |
| `submissionId` | string (UUID) | sim | Identidade única do pacote; é a chave de idempotência. |
| `submittedBy` | string | sim | Quem submete (ex.: `"blau"`). |
| `converter` | objeto | sim | Quem produziu o manifesto: `{ "name": string, "version": string }` (ex.: o conversor BibTeX → manifesto do cafofo#145). |
| `submittedAt` | string (ISO 8601 com fuso) | sim | Quando o pacote foi montado. |
| `items` | array de itens | sim | Ao menos 1 item. |

Campo desconhecido no envelope ou no item é erro
(`ERR_MANIFEST_CAMPO_DESCONHECIDO`): nada de extensão silenciosa — campo novo
só entra por nova versão do padrão (ver Versionamento).

## Item

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `id` | string | sim | Rótulo local do item dentro do pacote (ex.: a citekey de origem); único no pacote. |
| `type` | string | sim | Um dos tipos da tabela abaixo. |
| `title` | string | sim | Título como deve constar na biblioteca. |
| `creators` | array de strings | sim (≥1) | Autoria na forma literal em que deve aparecer (pessoa ou entidade, ex.: `"Brasil"`, `"Prefeitura Municipal de Santo Amaro da Imperatriz"`). |
| `year` | inteiro | não | Ano de publicação/edição. |
| `date` | string | não | Data mais precisa quando houver (ISO 8601, parcial aceita: `"2026-01"`). |
| `publisher` | string | não | Editora, órgão ou veículo emissor. |
| `isbn` | string | não | ISBN como impresso (a normalização do dedup ignora hífens e espaços). |
| `doi` | string | não | DOI sem prefixo de URL (`10.xxxx/...`). |
| `url` | string | não | Fonte canônica do documento. |
| `language` | string | não | Idioma principal (ex.: `"pt-BR"`). |
| `abstract` | string | não | Resumo. |
| `note` | string | não | Nota livre de proveniência/curadoria. |
| `files` | array de arquivos | sim (≥1) | Arquivos do item, ver abaixo. |
| `collections` | array de strings | sim (≥1) | Nomes das coleções (criadas pelo consumidor se faltarem). |
| `tags` | array de strings | sim (≥1) | Tags em camadas, sem economia. |
| `raw` | objeto | não | Entrada crua de origem preservada: `{ "format": string, "entry": string }` (ex.: `format: "bibtex"` com a entrada original verbatim). Conversão nunca perde a origem. |

### Tipos de item

Vocabulário fechado da v1, mapeado pros tipos do destino (Zotero):

| `type` no manifesto | Tipo no Zotero |
| --- | --- |
| `livro` | `book` |
| `documento` | `document` |
| `pagina-web` | `webpage` |
| `artigo` | `journalArticle` |
| `capitulo` | `bookSection` |
| `relatorio` | `report` |
| `legislacao` | `statute` |

Tipo fora da tabela é erro (`ERR_MANIFEST_ITEM_TIPO_DESCONHECIDO`). Tipo novo
só entra por nova versão do padrão.

### Arquivo do item

| Campo | Tipo | Obrigatório | Significado |
| --- | --- | --- | --- |
| `file` | string | sim | Nome exato do arquivo dentro da pasta do pacote (sem subpastas). |
| `role` | string | sim | `principal` (o documento do item; exatamente 1 por item) ou `complemento`. |
| `sizeBytes` | inteiro | sim | Tamanho exato em bytes. |
| `sha256` | string | sim | SHA-256 do arquivo, hexadecimal minúsculo (64 caracteres). |
| `contentType` | string | não | Tipo de mídia quando conhecido (ex.: `application/pdf`). |

## Coleções e tags

- **Coleção = conjunto fechado de um contexto** (o edital, o artigo, o
  projeto): ao escrever/referenciar, seleciona-se o que está nela. Um item
  pode estar em **várias coleções sem duplicar** — a LDB entra na coleção de
  todo concurso em que aparece, como item único.
- **Tag = recorte transversal por assunto** (`matemática` chama tudo da área,
  de qualquer contexto). Tags em camadas: contexto (`act-santo-amaro-2026`),
  tipo (`concurso`, `edital`, `legislacao`), lugar (`santo-amaro`) e assuntos
  (`ldb`, `educacao`, `inclusao`...). **Não se economiza tag.**
- A jusante (Mandu), coleção e tag são **o mesmo mecanismo de seleção** —
  a diferença é só o prefixo no consumo: `coleção:` × `tag:`. Por isso o
  manifesto carrega as duas como listas de nomes do mesmo tipo.
- Validação: item sem coleção (`ERR_MANIFEST_ITEM_SEM_COLECAO`) ou sem
  nenhuma tag (`ERR_MANIFEST_ITEM_SEM_TAGS`) é recusado — o conjunto mínimo
  é 1 coleção e 1 tag, e a camada de contexto é responsabilidade de quem
  monta o pacote (o conversor injeta as do lote).

## Validação fail-fast

O consumidor valida o pacote **inteiro antes de ingerir qualquer item**.
Pacote inválido = **nada ingerido, nenhum item parcial**, e o motivo vai no
relatório. Erro é objeto `{ "code", "field", "item", "message" }` — código
nomeado, campo violado, item (quando for de item) e mensagem legível.

| Código | Campo violado | Significado |
| --- | --- | --- |
| `ERR_MANIFEST_JSON_INVALIDO` | `manifest.json` | O arquivo não é JSON válido. |
| `ERR_MANIFEST_VERSAO_NAO_SUPORTADA` | `manifestVersion` | Versão do padrão que o consumidor não implementa. |
| `ERR_MANIFEST_CAMPO_DESCONHECIDO` | (o campo) | Campo fora desta spec, no envelope ou no item. |
| `ERR_MANIFEST_CAMPO_AUSENTE` | (o campo) | Campo obrigatório ausente ou vazio (envelope ou item). |
| `ERR_MANIFEST_SUBMISSION_ID_INVALIDO` | `submissionId` | Não é um UUID. |
| `ERR_MANIFEST_SEM_ITENS` | `items` | Lista de itens vazia. |
| `ERR_MANIFEST_ITEM_ID_DUPLICADO` | `items[].id` | Dois itens com o mesmo `id` no pacote. |
| `ERR_MANIFEST_ITEM_TIPO_DESCONHECIDO` | `items[].type` | Tipo fora do vocabulário da v1. |
| `ERR_MANIFEST_ITEM_SEM_COLECAO` | `items[].collections` | Item sem nenhuma coleção. |
| `ERR_MANIFEST_ITEM_SEM_TAGS` | `items[].tags` | Item sem nenhuma tag. |
| `ERR_MANIFEST_ITEM_SEM_PRINCIPAL` | `items[].files` | Item sem exatamente 1 arquivo `principal`. |
| `ERR_MANIFEST_ITEM_DUPLICADO_NO_PACOTE` | `items[]` | Dois itens do mesmo pacote casam no dedup (mesmo DOI/ISBN/título normalizado). |
| `ERR_MANIFEST_ARQUIVO_AUSENTE` | `items[].files[].file` | Arquivo declarado não está na pasta do pacote. |
| `ERR_MANIFEST_ARQUIVO_TAMANHO_DIVERGENTE` | `items[].files[].sizeBytes` | Tamanho real ≠ declarado. |
| `ERR_MANIFEST_ARQUIVO_HASH_DIVERGENTE` | `items[].files[].sha256` | SHA-256 real ≠ declarado. |
| `ERR_MANIFEST_ARQUIVO_NAO_DECLARADO` | (o arquivo) | Arquivo na pasta fora do manifesto. |

## Idempotência e dedup

- **Idempotência por pacote:** consumidor que já processou um `submissionId`
  com sucesso **não reprocessa** — reenvio do mesmo pacote devolve o relatório
  original, sem tocar na biblioteca.
- **Dedup por item**, nesta ordem de precedência: **DOI → ISBN → título
  normalizado + ano**. Normalização: DOI em minúsculas e sem prefixo de URL;
  ISBN sem hífens nem espaços; título em minúsculas, sem acentos (NFD), sem
  pontuação, espaços colapsados.
- Item que casa com um já existente **não é criado de novo**: o consumidor
  soma no item existente as **coleções novas** e as **tags que faltarem**, e
  anexa arquivo cujo `sha256` ainda não esteja entre os anexos dele. No
  relatório, o item consta como `mesclado`, com a key do item existente.
- Zotero fechado ou destino inacessível **não é erro do pacote**: o pacote
  espera na fila e o processamento retoma quando o destino responder.

## Relatório por pacote

Ao processar (ou recusar) um pacote, o consumidor escreve `relatorio.json`
**na pasta do pacote**, neste formato:

| Campo | Significado |
| --- | --- |
| `submissionId` | O do envelope processado. |
| `consumer` | Quem processou: `{ "name": string, "version": string }`. |
| `processedAt` | ISO 8601 com fuso. |
| `status` | `aceito` (tudo ingerido/mesclado), `recusado` (validação falhou, nada ingerido) ou `parcial` (falha de destino no meio — itens já ingeridos constam, o pacote volta pra fila pros restantes). |
| `items` | Por item: `{ "id", "status", "zoteroKey", "attachmentKeys", "errors" }` — `status` ∈ `ingerido` \| `mesclado` \| `recusado`; `zoteroKey`/`attachmentKeys` quando ingerido ou mesclado; `errors` com os objetos de erro nomeados quando recusado. |
| `errors` | Erros de pacote (validação do envelope), quando `status: recusado`. |

## Versionamento do padrão

- `manifestVersion` é a versão **deste padrão** (não de um consumidor):
  string inteira, `"1"` nesta spec.
- Consumidor **recusa** versão que não implementa
  (`ERR_MANIFEST_VERSAO_NAO_SUPORTADA`) — sem fallback silencioso pra
  interpretação aproximada.
- Mudança incompatível (campo removido/ressignificado, vocabulário alterado)
  sobe a versão do padrão e exige migração declarada em documento de upgrade
  do próprio padrão. Campo novo, mesmo opcional, só entra por nova versão —
  a v1 recusa campo desconhecido justamente pra nenhum dialeto nascer.

## Exemplo completo e válido

Pacote real do lote ACT Santo Amaro (Edital 074/2026), convertido do
`act-santo-amaro-2026.bib` — 3 dos 21 itens do lote, com tamanho e SHA-256
reais dos arquivos. (A conversão do lote inteiro é o aceite do conversor,
cafofo#145; a ingestão deste pacote é o aceite do consumidor, tatupeba#50.)

```json
{
  "manifestVersion": "1",
  "submissionId": "c335f628-1a7c-4cf1-a9f4-0569903e8758",
  "submittedBy": "blau",
  "converter": { "name": "bib2manifesto", "version": "0.1.0" },
  "submittedAt": "2026-12-25T12:00:00-03:00",
  "items": [
    {
      "id": "edital0742026",
      "type": "documento",
      "title": "Edital do Processo Seletivo nº 074/2026 - Santo Amaro da Imperatriz (Educação)",
      "creators": ["Prefeitura Municipal de Santo Amaro da Imperatriz", "Instituto Fucap"],
      "year": 2026,
      "url": "https://anexos-r2.selecao.net.br/uploads/728/concursos/210/anexos/cc946277-b003-46bf-bf59-2fcaa66f91e6.pdf",
      "language": "pt-BR",
      "files": [
        {
          "file": "edital-074-2026-santo-amaro.pdf",
          "role": "principal",
          "sizeBytes": 355495,
          "sha256": "76d3c13e58d89ac3c69e64b4c3e1aa0f24753b845ccecc89dc2603687feb50b6",
          "contentType": "application/pdf"
        }
      ],
      "collections": ["ACT Santo Amaro 2026 — Edital 074/2026"],
      "tags": ["act-santo-amaro-2026", "concurso", "santo-amaro", "educacao", "edital", "processo-seletivo", "act", "fucap"],
      "raw": {
        "format": "bibtex",
        "entry": "@misc{edital0742026,\n  title = {Edital do Processo Seletivo nº 074/2026 - Santo Amaro da Imperatriz (Educação)},\n  author = {{Prefeitura Municipal de Santo Amaro da Imperatriz} and {Instituto Fucap}},\n  year = {2026},\n  url = {https://anexos-r2.selecao.net.br/uploads/728/concursos/210/anexos/cc946277-b003-46bf-bf59-2fcaa66f91e6.pdf},\n  keywords = {act-santo-amaro-2026, concurso, Santo Amaro, educação, edital, processo seletivo, ACT, Fucap},\n  file = {edital-074-2026-santo-amaro.pdf}\n}"
      }
    },
    {
      "id": "ldb9394",
      "type": "legislacao",
      "title": "Lei nº 9.394/1996 - Lei de Diretrizes e Bases da Educação Nacional (LDB)",
      "creators": ["Brasil"],
      "year": 1996,
      "url": "https://www.planalto.gov.br/ccivil_03/leis/l9394.htm",
      "language": "pt-BR",
      "files": [
        {
          "file": "lei-9394-1996-ldb-planalto.html",
          "role": "principal",
          "sizeBytes": 385461,
          "sha256": "924627dbd9d7db156c6163319daf2d41809ac24f3b2e2d378e9771d091ecdc75",
          "contentType": "text/html"
        }
      ],
      "collections": ["ACT Santo Amaro 2026 — Edital 074/2026"],
      "tags": ["act-santo-amaro-2026", "concurso", "educacao", "legislacao-educacional", "ldb", "temas-da-educacao", "santo-amaro"],
      "raw": {
        "format": "bibtex",
        "entry": "@misc{ldb9394,\n  title = {Lei nº 9.394/1996 - Lei de Diretrizes e Bases da Educação Nacional (LDB)},\n  author = {{Brasil}},\n  year = {1996},\n  url = {https://www.planalto.gov.br/ccivil_03/leis/l9394.htm},\n  keywords = {act-santo-amaro-2026, concurso, educação, legislação educacional, LDB, temas da educação},\n  file = {lei-9394-1996-ldb-planalto.html}\n}"
      }
    },
    {
      "id": "curriculosc2019",
      "type": "livro",
      "title": "Currículo Base da Educação Infantil e do Ensino Fundamental do Território Catarinense",
      "creators": ["Santa Catarina. Secretaria de Estado da Educação"],
      "year": 2019,
      "publisher": "SED/SC",
      "isbn": "978-85-66172-36-2",
      "url": "https://undime-sc.org.br/wp-content/uploads/2019/11/Curr%C3%ADculo-Base-da-Educa%C3%A7%C3%A3o-Infantil-e-Ensino-Fundamental-do-Territ%C3%B3rio-Catarinense-vers%C3%A3o-final-diagramada.pdf",
      "language": "pt-BR",
      "note": "Documento oficial SED/SC 2019, 492 p.; cópia no portal UNDIME-SC (parceira do regime de colaboração)",
      "files": [
        {
          "file": "curriculo-base-territorio-catarinense-ei-ef-2019.pdf",
          "role": "principal",
          "sizeBytes": 4314595,
          "sha256": "99a87a0271d50bc67503b9678b62b839ec5d5369362e2d1fc8aa2c4c38e809e1",
          "contentType": "application/pdf"
        }
      ],
      "collections": ["ACT Santo Amaro 2026 — Edital 074/2026"],
      "tags": ["act-santo-amaro-2026", "concurso", "matematica", "educacao", "curriculo", "santa-catarina", "ensino-fundamental", "santo-amaro"],
      "raw": {
        "format": "bibtex",
        "entry": "@book{curriculosc2019,\n  title = {Currículo Base da Educação Infantil e do Ensino Fundamental do Território Catarinense},\n  author = {{Santa Catarina. Secretaria de Estado da Educação}},\n  year = {2019},\n  publisher = {SED/SC},\n  isbn = {978-85-66172-36-2},\n  url = {https://undime-sc.org.br/wp-content/uploads/2019/11/Curr%C3%ADculo-Base-da-Educa%C3%A7%C3%A3o-Infantil-e-Ensino-Fundamental-do-Territ%C3%B3rio-Catarinense-vers%C3%A3o-final-diagramada.pdf},\n  note = {Documento oficial SED/SC 2019, 492 p.; cópia no portal UNDIME-SC (parceira do regime de colaboração)},\n  keywords = {act-santo-amaro-2026, concurso, matemática, educação, currículo, Santa Catarina, ensino fundamental},\n  file = {curriculo-base-territorio-catarinense-ei-ef-2019.pdf}\n}"
      }
    }
  ]
}
```

## Entrega

Entregue neste ciclo: esta spec como documento permanente do padrão.
Consumidores e conversores passam a referenciá-la: o consumidor de
referência é o tatupeba (ticket #50) e o primeiro conversor é o
BibTeX → manifesto (cafofo#145), cujo aceite é o lote ACT 074/2026
inteiro convertido neste formato.

Nota sobre o exemplo: as tags foram normalizadas pra minúsculas sem acentos
e com hífen no lugar de espaços (a forma que a biblioteca usa na busca); as
`keywords` originais do BibTeX ficam preservadas verbatim no `raw` de cada
item. Os hashes são os dos arquivos do lote em
`~/workspace/act-santo-amaro-2026/zotero-import/` na data da conversão.
