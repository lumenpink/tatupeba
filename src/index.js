import { getConfig } from './config.js';
import { writeAllNotes } from './markdown.js';
import { resolveStorage } from './storage.js';
import {
  fetchAllCollections,
  fetchAllItems,
  organizeEntities,
  syncAnnotationImages
} from './zotero.js';

export { getConfig } from './config.js';
export {
  buildReferenceFrontmatter,
  CONTRATO_VERSAO,
  extractCitekey,
  formatAnnotations,
  formatAuthors,
  formatCollections,
  formatExtrato,
  formatTags,
  generateLiteratureNote,
  mergeFrontmatter,
  parseExtratosExistentes,
  parseFrontmatter,
  renderInkSvg,
  scanExistingNotes,
  serializeFrontmatter,
  writeAllNotes
} from './markdown.js';
export { startServer } from './server.js';
export { createLocalStorage, createWebDavStorage, resolveStorage } from './storage.js';
export {
  buildCollectionsHierarchy,
  fetchAllCollections,
  fetchAllItems,
  organizeEntities,
  syncAnnotationImages
} from './zotero.js';

export async function syncAll(customConfig = {}, onProgress = null) {
  const config = { ...getConfig(), ...customConfig };
  if (!config.referencesDirs || config.referencesDirs.length === 0) {
    config.referencesDirs = [config.obsidianRefsDir].filter(Boolean);
  }
  config.obsidianRefsDir = config.referencesDirs[0];
  // Destino local ou WebDAV genérico (#23), resolvido uma vez por sync e
  // compartilhado entre imagens de anotação e notas.
  config.storage = resolveStorage(config);

  if (!config.userId || !config.apiKey) {
    throw new Error(
      'Credenciais do Zotero ausentes! Defina ZOTERO_USER_ID e ZOTERO_API_KEY no arquivo .env ou em ~/.config/tatupeba/config.json'
    );
  }

  if (onProgress) {
    onProgress({ action: 'sync_start', userId: config.userId });
  }

  let collectionsMap = {};
  try {
    collectionsMap = await fetchAllCollections(config, onProgress);
  } catch (err) {
    if (onProgress) {
      onProgress({ action: 'collections_warn', message: err.message });
    }
  }

  const items = await fetchAllItems(config, onProgress);
  const organized = organizeEntities(items);

  try {
    await syncAnnotationImages(organized.annotations, config, onProgress);
  } catch (err) {
    if (onProgress) {
      onProgress({ action: 'images_warn', message: err.message });
    }
  }

  // Contrato de referências v1: um MD por referência, sem .bib.
  const resultado = await writeAllNotes(organized, config.referencesDirs, collectionsMap, {
    storage: config.storage
  });

  if (onProgress) {
    onProgress({
      action: 'notes_written',
      totalNotes: resultado.written.length,
      obsidianDir: config.obsidianRefsDir,
      errors: resultado.errors
    });
  }

  const summary = {
    totalItems: items.length,
    references: organized.references.length,
    attachments: organized.attachments.length,
    annotations: organized.annotations.length,
    notesWritten: resultado.written.length,
    renamed: resultado.renamed,
    orphans: resultado.orphans,
    errors: resultado.errors,
    referencesDirs: config.referencesDirs
  };

  if (onProgress) {
    onProgress({ action: 'sync_done', summary });
  }

  return summary;
}
