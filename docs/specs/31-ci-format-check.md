# Especificação Técnica #31: Format Check da CI verde de novo

- **Ticket:** [#31](https://gambi.2lp.in/lumen/tatupeba/issues/31)
- **Branch:** `fix/31-ci-format-check`
- **Status:** implementação entregue em PR

---

## 1. Defeito

O passo **Format Check** do job `JavaScript — Tests & Audit`
(`npx biome check . || npx prettier --check .`) falha desde o run do
PR #24. Evidência: log do job 13193 (run 25) com o Prettier acusando 32
arquivos; log do job 13581 (run 32, merge do PR #30) com 37 arquivos.
Como `deploy-banca` declara `needs: [test]`, a publicação do pacote do
#29 é pulada em todo push para a main.

Reprodução local na main (`22850a5`): `npm ci && npx biome check .`
termina com exit 1, 7 erros — formato em `src/config.js`,
`src/markdown.js`, `test/contrato.test.js`, `test/markdown.test.js`,
`test/version.test.js`, `test/webdav.test.js` e o lint corrigível
`lint/style/useTemplate` em `src/markdown.js:191`. A suíte
`node --test` está verde (61/61): nenhum defeito de comportamento,
apenas merges sem a rodada do formatador.

## 2. Correção

- Rodar o comando que o próprio repo declara, `npm run lint:fix`
  (`biome check --write .`), e commitar o resultado.
- Nenhuma mudança de lógica: só formatação e a troca de concatenação
  por template literal que o lint fixável aplica em `src/markdown.js`.
- Sem tocar o workflow: a regra do Format Check fica como está e
  nenhum passo de instalação é adicionado.

## 3. Aceite

- `npx biome check .` com exit 0.
- `node --test` verde (61/61) e `bash test/audit_cd_workflow.sh` verde.
- Diff restrito a formatação + o lint fixável, conferido arquivo a
  arquivo antes do PR.
