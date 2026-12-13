# Especificação Técnica #8: flag `--version` canônica

- **Ticket:** [#8](https://gambi.2lp.in/lumen/tatupeba/issues/8)
- **Branch:** `feat/8-version-canonica`
- **Status:** implementação em DD-TDD (Fases GOST)

## Problema

A CLI já reconhecia `version`/`-v`/`--version`, mas imprimia uma constante
embutida no `bin/tatupeba.js` (`0.1.0-dev.1`), divergente do arquivo
canônico `VERSION` na raiz do repo (fonte usada pela esteira/Banca).
Versão impressa errada é pior que nenhuma: quem confere instalação valida
contra um número que não existe.

## Contrato

- `tatupeba --version`, `tatupeba -v` e `tatupeba version` imprimem no
  **stdout exatamente o conteúdo limpo** (trim) do arquivo `VERSION` da
  raiz do repo — sem prefixo, sem sufixo.
- O processo encerra com código **0** imediatamente, sem inicializar
  servidor, sincronização ou qualquer acesso ao Zotero.
- Arquivo `VERSION` ausente ou ilegível: fallback seguro — imprime a
  versão de fallback `0.0.0-dev` no stdout e um aviso no stderr; nunca
  quebra silenciosamente nem lança exceção.
- A leitura vive em `src/version.js` (`readCanonicalVersion`), testável
  sem spawn; o `bin` só formata a saída. O cabeçalho do `help` usa a
  mesma fonte.

## Árvore de decisões (contexto para Natasha)

- **Por que ler o arquivo em runtime em vez de importar do package.json?**
  Porque o canônico da casa é o arquivo `VERSION` (é dele que a esteira
  deriva tags e artefatos); o `package.json` pode divergir, a constante
  embutida já divergiu.
- **Por que fallback em vez de erro?** `--version` é comando de
  diagnóstico: ele é chamado justamente quando algo está errado na
  instalação. Falhar nele esconde a informação que a pessoa procura.
