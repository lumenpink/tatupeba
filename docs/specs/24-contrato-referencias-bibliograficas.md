# Especificação Técnica #24: Contrato de Referências Bibliográficas v1

- **Ticket:** [#24](https://gambi.2lp.in/lumen/tatupeba/issues/24)
- **Branch:** `feat/24-contrato-referencias`
- **Fonte da verdade:** `docs/contrato-referencias-bibliograficas.md` no repo
  `lumen/mandu` (versão 1, aprovada pela Lumen em 2026-12-13)
- **Status:** implementação entregue em PR para revisão

---

## 1. O que mudou

- Uma referência = um MD `{citekey}.md`. A citekey é sempre a do Better
  BibTeX (`citationKey` ou `Citation Key:` no campo `extra`); item sem
  citekey é erro reportado no resumo da sincronização, nunca chave
  inventada. A geração de citekey própria (`buildBbtCitekey`) foi removida.
- Frontmatter completo da seção 4 do contrato, em inglês com
  `referencia_contrato` de exceção: `type: reference`, `zotero_key`,
  `zotero_version`, autores/editores/tradutores estruturados por papel,
  `author_links` derivado, campos bibliográficos, `collections` como
  caminhos, `tags` com os nomes do Zotero mais `referencia_zotero`,
  `attachments`, `modified` em RFC 3339 e `zotero_extra` com qualquer
  campo do item sem campo próprio. Campo vazio é omitido.
- Campo desconhecido do frontmatter existente é preservado verbatim;
  campo próprio é atualizado no lugar onde já estava.
- Extratos ancorados `^extrato-{chave-da-anotação}` em callout
  `[!quote]+ Extrato · p. {rótulo} · cor: {cor} · [abrir no PDF](…)`,
  com página física no link, texto multilinha, comentário no mesmo bloco
  e tipos highlight, underline, text, note, image e ink. Extrato removido
  na origem vira bloco `[!warning]+ Extrato removido no Zotero em {data}`,
  mantendo texto e âncora.
- Zonas geradas marcadas (`resumo`, `extratos`): a sincronização só
  reescreve dentro delas e os campos próprios do frontmatter. Nota legada
  sem marcadores é adotada inserindo as zonas sem apagar o conteúdo.
- Renomeação por mudança de citekey localizada pela `zotero_key`, com a
  chave antiga em `citekeys_anteriores`. Nota legada nomeada pela chave
  interna de 8 caracteres é migrada do mesmo jeito, com alias registrado.
- Referência que some do Zotero vira órfã marcada com
  `zotero_orfa_desde`, nunca apagada; se volta, a marca sai.
- Citekey duplicada (no Zotero ou entre notas) é erro reportado e nada é
  sobrescrito para aquela chave.
- Diretórios de referências em lista configurável (`REFERENCES_DIRS`
  separado por `:` no ambiente, `referencesDirs` no config, `--refs`
  repetível na CLI). O primeiro recebe notas novas; os demais são
  varridos para localizar notas existentes.
- Imagens de anotação passam a viver em `attachments/` no diretório de
  referências, como no exemplo do contrato.
- BibTeX abandonado: `src/bibtex.js`, comando `bib`, endpoint `/bib`,
  `fetchBibTeX` e `joajuBibPath` removidos. Nenhum `referencias.bib` é
  gerado.

## 2. Árvore de decisões (contexto para Natasha)

- **Por que não gerar citekey quando o Better BibTeX não deu uma?**
  Porque a citekey é a identidade de citação nos documentos; chave
  inventada aqui diverge da que o Zotero mostra e quebra a citação em
  silêncio. Erro barulhento força corrigir na origem.
- **Por que preservar campo desconhecido verbatim em vez de parsear e
  reemitir?** Porque o frontmatter é também da pessoa (maturidade,
  confiança, campos do jardim). Parsear YAML inteiro sem dependência
  arriscaria reordenar ou deformar o que não é nosso; preservar o texto
  bruto do campo é a garantia mais forte com zero dependência nova.
- **Por que extrato removido continua na nota?** Porque documento pode
  estar citando aquele extrato pela âncora. Apagar quebraria a citação;
  marcar como removido mantém a resolução com aviso, e apagar de vez é
  decisão manual.
- **Por que a escrita via WebDAV/Mocambo não entrou aqui?** É a frente do
  tatupeba#23. Este PR muda o formato gerado; o destino da escrita
  continua sendo diretório local, e a lista de diretórios é o ponto de
  extensão óbvio para o #23.

## 3. Quebras declaradas

- Notas existentes são regeneradas no formato novo na próxima
  sincronização; edição manual fora das zonas e campo desconhecido são
  preservados, mas o corpo gerado antigo (resumo e anotações sem âncora)
  permanece abaixo das zonas novas até a pessoa apagar.
- `authors` deixa de ser lista de wikilinks e vira lista estruturada; os
  wikilinks vivem em `author_links`. Consulta Dataview de nota de autor
  precisa apontar para `author_links`.
- Tags perdem o prefixo `zot_` e a sanitização: passam a ser os nomes do
  Zotero como estão.
- `writeAllNotes` retorna `{ written, renamed, orphans, errors }` em vez
  de array; CLI sai com código 1 quando há erro de sincronização.
- A base real não foi regenerada nesta entrega: só código, testes e
  fixtures sintéticas.
