# Versão canônica na publicação (gost#87)

Contrato permanente de como o tatupeba carimba e publica artefatos.
Regra-mãe: lumen/gost#87 — a versão do artefato é a versão canônica
do commit gerador, a que está no arquivo `VERSION` naquele commit.

## Carimbo único

- O job `deploy-banca` da CI (`.forgejo/workflows/ci.yml`) usa como
  versão de publicação **exatamente** o conteúdo limpo do `VERSION`
  do commit — sem sufixo, sem data, sem hash acrescentados em nenhum
  passo (CI, Kombinat ou curadoria da Banca).
- Exceção: em tag `v*`, a versão é a da tag (sem o `v`), porque a tag
  de release nasce do próprio `VERSION` pelo ciclo cccp.
- Nomes de pacote em `dist/packages` seguem
  `tatupeba-<versão>-<plataforma>[.tar.gz|.zip]`, com `<versão>`
  idêntica ao `VERSION` do commit.

## Fail-fast na borda (gost#87, ponto 4)

- `scripts/check-package-version.sh` compara cada arquivo de
  `dist/packages` com o `VERSION` do commit e **falha** (exit 1,
  `ERR_PACKAGE_VERSION_DIVERGE`) se algum nome não carregar exatamente
  essa versão, ou se o diretório estiver vazio.
- A CI roda esse check no `deploy-banca` depois de empacotar e
  **antes** de publicar: divergência não chega ao registro nem à
  Banca.

## Bump pós-merge

Merge é só pela forja e não roda o cccp local, então o bump mora na
esteira (desenho do lauda#233, provado no quati#31):

- Job `version-bump` na main (push): calcula a próxima versão com
  `cccp gen-version -f dev -w` e, se mudou, commita de volta
  `VERSION` (+ `package.json` sincronizado) com `[skip ci]`.
- Guarda anti-laço: commit de bump ou `[skip ci]` no HEAD encerra o
  job sem novo bump.
- CI hermética: sem `cccp` na imagem `gost-ci-cross`, o job falha
  com `ERR_CCCP_AUSENTE` — o conserto é na imagem, nunca instalar
  em runtime no workflow.
- O push do commit de bump usa a identidade da esteira. Se a branch
  protection da main o rejeitar, o job falha com `ERR_BUMP_PUSH`:
  registra-se o bloqueio para decisão da Lumen, sem contorno
  (precedente: quati#31).

## Árvore de decisões (contexto para Natasha)

- **Por que remover o sufixo em vez de versionar o pacote composto?**
  Porque a versão composta (`<VERSION>-dev.<data>.<sha>`) não é o
  `VERSION` de commit nenhum: conteúdo novo circulou sob identidade
  velha (caso do gossnab#103). Uma versão = um conteúdo = um commit.
- **Por que o check compara nomes de arquivo, não um manifesto?**
  O nome do pacote é o que o registro, o Kombinat e a Banca
  enxergam; é a superfície onde a divergência aconteceu.
- **Por que bump na esteira e não voltar ao merge local?** Merge só
  pela forja é decisão fechada da fábrica; o bump órfão se conserta
  levando o cálculo (regra do cccp) para dentro da esteira.

## Mutação (fase 7, ticket #36)

Mutante aplicado à mão (o `cccp mutate` é Rust-only): enfraquecer
`check-package-version.sh` para aceitar qualquer nome com prefixo
`tatupeba-<VERSION>-`. Resultado: o teste "falha com pacote de
versao divergente (sufixo composto)" mata o mutante (7 pass / 1 fail);
com o script restaurado, 8/8 verdes. O mutante não é hipotético —
foi a primeira versão do check, e o teste o rejeitou.

## Fechamento (ticket #36)

Entregue pelo ciclo DD-TDD do ticket #36; laudo completo (ph9)
no commit de fechamento e no ticket na forja.

Nota: o corpo do commit de fechamento (ph9) menciona o marcador de nao-disparo da esteira usado pelo job de bump; por isso o push de sincronizacao do PR nao gerou run. Este commit posterior, sem o marcador, re-dispara a esteira para o verde ser lido no head exato.
