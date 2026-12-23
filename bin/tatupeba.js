#!/usr/bin/env node

import { getConfig } from '../src/config.js';
import { syncAll } from '../src/index.js';
import { writeAllNotes } from '../src/markdown.js';
import { startServer } from '../src/server.js';
import { resolveStorage } from '../src/storage.js';
import { FALLBACK_VERSION, readCanonicalVersion } from '../src/version.js';
import { fetchAllCollections, fetchAllItems, organizeEntities } from '../src/zotero.js';

const VERSION = readCanonicalVersion() ?? FALLBACK_VERSION;

function showHelp() {
  console.log(`
🐾 Tatupeba v${VERSION} - Extrator e Sincronizador Zotero -> notas Markdown de referência
"Assim se constrói."

Uso:
  tatupeba [comando] [opções]

Comandos:
  sync          Sincronização completa (notas Markdown no formato do contrato v1)
  notes         Sincroniza apenas as notas de referência Markdown
  serve         Inicia micro-servidor HTTP para gatilhos remotos (Obsidian/Mobile)
  status        Verifica credenciais e caminhos configurados
  help, -h      Exibe esta ajuda
  version, -v   Exibe a versão do Tatupeba

Opções:
  --refs <dir>        Diretório de referências (pode repetir; o primeiro recebe notas novas)
  --obsidian <dir>    Alias de --refs
  --port <num>        Porta para o comando serve (padrão: 3001)
  --host <endereço>   Host de bind do serve (padrão: 0.0.0.0; 127.0.0.1 = só local)
  --verbose           Modo detalhado de logs

Exemplos:
  tatupeba sync
  tatupeba notes --refs ~/obsidian/03_referencia --refs ~/obsidian/00_autor
  tatupeba serve --port 3001
  tatupeba status
`);
}

function parseArgs() {
  const args = process.argv.slice(2);
  const parsed = { command: 'sync', options: {} };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-h' || arg === '--help' || arg === 'help') {
      parsed.command = 'help';
    } else if (arg === '-v' || arg === '--version' || arg === 'version') {
      parsed.command = 'version';
    } else if (arg === 'sync' || arg === 'notes' || arg === 'serve' || arg === 'status') {
      parsed.command = arg;
    } else if ((arg === '--refs' || arg === '--obsidian') && args[i + 1]) {
      parsed.options.referencesDirs = parsed.options.referencesDirs || [];
      parsed.options.referencesDirs.push(args[++i]);
    } else if (arg === '--port' && args[i + 1]) {
      parsed.options.port = Number.parseInt(args[++i], 10);
    } else if (arg === '--host' && args[i + 1]) {
      parsed.options.host = args[++i];
    } else if (arg === '--verbose') {
      parsed.options.verbose = true;
    }
  }

  return parsed;
}

function relatarErros(errors) {
  for (const erro of errors || []) {
    console.error(`  ⚠ ${erro.message}`);
  }
  return (errors || []).length > 0;
}

async function main() {
  const { command, options } = parseArgs();

  if (command === 'help') {
    showHelp();
    process.exit(0);
  }

  if (command === 'version') {
    // Contrato do #8: stdout é exatamente o conteúdo limpo do VERSION.
    const canonical = readCanonicalVersion();
    if (canonical === null) {
      console.error('⚠ Arquivo VERSION não encontrado; exibindo versão de fallback.');
    }
    console.log(canonical ?? FALLBACK_VERSION);
    process.exit(0);
  }

  const config = { ...getConfig(), ...options };
  if (options.referencesDirs) {
    config.obsidianRefsDir = options.referencesDirs[0];
  }

  if (command === 'status') {
    console.log('🐾 [Tatupeba] Diagnóstico de Configuração:');
    console.log(`  - Zotero local   : ${config.zoteroLocalUrl} (API local, sem chave — spec-16)`);
    console.log(`  - Storage Zotero : ${config.zoteroStorageDir}`);
    console.log(`  - Bind servidor  : ${config.serverHost} (HOST/--host — spec-17)`);
    console.log(`  - Referências    : ${(config.referencesDirs || []).join(', ')}`);
    process.exit(0);
  }

  if (command === 'serve') {
    startServer(config);
    return;
  }

  console.log('🐾 [Tatupeba] Iniciando sincronização...');

  try {
    if (command === 'notes') {
      console.log('📝 Sincronizando notas de referência Markdown...');
      const items = await fetchAllItems(config, (ev) => {
        if (ev.action === 'fetch_items') {
          process.stdout.write(
            `  ⏳ Baixando itens da biblioteca (coletados: ${ev.totalFetched})...\\r`
          );
        }
      });
      console.log(`\\n  📦 ${items.length} itens recebidos da API.`);
      let collectionsMap = {};
      try {
        collectionsMap = await fetchAllCollections(config);
      } catch {
        // Coleções são enriquecimento; sem elas a nota sai sem o campo.
      }
      const organized = organizeEntities(items);
      const resultado = await writeAllNotes(organized, config.referencesDirs, collectionsMap, {
        storage: resolveStorage(config)
      });
      console.log(
        `✔ ${resultado.written.length} notas Markdown salvas em: ${config.referencesDirs[0]}`
      );
      if (relatarErros(resultado.errors)) process.exit(1);
      return;
    }

    const summary = await syncAll(config, (ev) => {
      if (ev.action === 'fetch_items') {
        process.stdout.write(`  ⏳ Baixando acervo Zotero (coletados: ${ev.totalFetched})...\\r`);
      } else if (ev.action === 'notes_written') {
        console.log(`\\n  📝 ${ev.totalNotes} notas de referência escritas em ${ev.obsidianDir}`);
      }
    });

    console.log('\n✔ Sincronização concluída!');
    console.log(`  - Total de Itens Zotero: ${summary.totalItems}`);
    console.log(`  - Referências: ${summary.references}`);
    console.log(`  - Anexos: ${summary.attachments}`);
    console.log(`  - Grifos/Anotações: ${summary.annotations}`);
    console.log(`  - Notas escritas: ${summary.notesWritten}`);
    console.log(`  - Renomeadas: ${summary.renamed.length}`);
    console.log(`  - Órfãs marcadas: ${summary.orphans.length}`);
    if (relatarErros(summary.errors)) process.exit(1);
  } catch (err) {
    console.error(`\n❌ Falha na execução do Tatupeba: ${err.message}`);
    process.exit(1);
  }
}

main();
