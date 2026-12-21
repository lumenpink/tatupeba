# Tatupeba (🐾)

> *"Assim se constrói."*

Extrator e sincronizador contínuo do acervo Zotero para o cofre Obsidian e para o compilador acadêmico Joaju.

O **Tatupeba** escava o acervo do Zotero (via API local v3 do Zotero instalado na mesma máquina — `docs/spec-16-zotero-api-local.md`), extrai referências bibliográficas com chaves Better BibTeX, puxa anotações e grifos de leitura em PDFs e gera uma nota Markdown por referência no formato do contrato de referências bibliográficas v1 (documento no repo `lumen/mandu`, `docs/contrato-referencias-bibliograficas.md`): frontmatter completo, extratos ancorados, zonas geradas que preservam a edição manual e nenhum arquivo `.bib`.

---

## 📋 Conformidade GOST

Este projeto adota a norma **[GOST](https://codeberg.org/lumenpink/gost)** (Gosplan Standard for Technical Software).
- **Versão GOST:** `1.1.0`
- **Linguagens declaradas:** `javascript`
- **Licença:** `Apache-2.0`
- **Zero dependências de runtime:** construído sobre as APIs nativas do Node.js 24 (`fetch`, `node:http`, `node:test`).

---

## 🚀 Como Usar

### 1. Linha de Comando (CLI)

```bash
# Sincronização completa das notas de referência
tatupeba sync

# Sincronização apenas das notas Markdown
tatupeba notes --refs ~/obsidian/03_referencia --refs ~/obsidian/00_autor

# Iniciar servidor HTTP para gatilhos remotos (Obsidian / Mobile)
tatupeba serve --port 3001

# Diagnóstico de caminhos e credenciais
tatupeba status
```

### 2. Automação no Baquara (Systemd)

O Tatupeba opera no `baquara` através de duas unidades `systemd --user`:
- `tatupeba-sync.timer`: executa a sincronização em segundo plano a cada 2 horas de forma silenciosa.
- `tatupeba-web.service`: expõe a API HTTP local na porta `3001` (`http://baquara:3001/sync`) para acionamento a 1 clique.

### 3. Disparo pelo Obsidian (Desktop & Mobile)

Através do template Templater `98_modelo/Sincronizar Zotero.md`:
1. Abra o Obsidian no Desktop, celular (`mclovin`) ou tablet (`trinity`).
2. Dispare o Templater (`Alt+E`) e selecione `Sincronizar Zotero`.
3. Uma notificação visual exibe o total de notas e referências atualizadas.

---

## 🧪 Testes e Qualidade

```bash
# Executar suíte de testes unitários
npm test

# Verificação estrita de estilo e linter (Biome)
npm run lint

# Auditoria de conformidade GOST
cccp check
```

---

## 📄 Licença

Este projeto é software livre desenvolvido em conformidade com a norma técnica [GOST v3.0.0](.gost/GOST.md) e licenciado sob a [GNU General Public License v3.0](LICENSE) (GPL-3.0-or-later).

| Componente | Licença | Arquivo |
| :--- | :--- | :--- |
| **Código-fonte e binários** | GPL-3.0-or-later | [LICENSE](LICENSE) |
| **Logotipos e marcas** | CC-BY-ND-4.0 | [LICENSE-LOGO](LICENSE-LOGO) |
| **Mídias e documentação** | CC-BY-SA-4.0 | [LICENSE-MEDIA](LICENSE-MEDIA) |

---

Feito com amor travesti por [Lumen Pink](https://lumen.pink).
