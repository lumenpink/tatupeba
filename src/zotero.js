import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { processAnnotationImage, saveInkAsSvg } from './extractor.js';
import { renderInkSvg } from './markdown.js';
import { createLocalStorage } from './storage.js';

const RETRY_MAX = 3;
const RETRY_BASE_DELAY_MS = 1000;

async function fetchWithRetry(url, options, attempt = 1) {
  try {
    const res = await fetch(url, options);
    if (res.status === 429 || res.status >= 500) {
      if (attempt <= RETRY_MAX) {
        const retryAfter = Number.parseInt(res.headers.get('retry-after') || '0', 10);
        const delay = retryAfter > 0 ? retryAfter * 1000 : RETRY_BASE_DELAY_MS * 2 ** (attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
        return fetchWithRetry(url, options, attempt + 1);
      }
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Zotero API erro ${res.status} (${res.statusText}): ${body}`);
    }
    return res;
  } catch (err) {
    if (attempt <= RETRY_MAX) {
      const delay = RETRY_BASE_DELAY_MS * 2 ** (attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delay));
      return fetchWithRetry(url, options, attempt + 1);
    }
    throw err;
  }
}

export function buildCollectionsHierarchy(rawCollections = []) {
  const byKey = {};
  for (const col of rawCollections) {
    const data = col.data || col;
    byKey[data.key] = {
      name: data.name || data.key,
      parent: data.parentCollection || false
    };
  }

  const result = {};
  function getPath(key, visited = new Set()) {
    if (visited.has(key)) return byKey[key]?.name || key;
    visited.add(key);

    const item = byKey[key];
    if (!item) return key;
    if (!item.parent || !byKey[item.parent]) {
      return item.name;
    }
    return `${getPath(item.parent, visited)}/${item.name}`;
  }

  for (const key of Object.keys(byKey)) {
    result[key] = getPath(key);
  }

  return result;
}

export async function fetchAllCollections(config, onProgress) {
  const { userId, apiKey, apiVersion = '3' } = config;
  const headers = {
    'Zotero-API-Version': apiVersion,
    Authorization: `Bearer ${apiKey}`
  };

  let allCols = [];
  let start = 0;
  const limit = 100;
  let hasMore = true;

  while (hasMore) {
    const url = `https://api.zotero.org/users/${userId}/collections?limit=${limit}&start=${start}`;
    if (onProgress) {
      onProgress({ action: 'fetch_collections', start, limit });
    }
    const res = await fetchWithRetry(url, { headers });
    const chunk = await res.json();
    allCols = allCols.concat(chunk);

    const linkHeader = res.headers.get('link');
    if (linkHeader?.includes('rel="next"')) {
      start += limit;
    } else if (chunk.length >= limit) {
      start += limit;
    } else {
      hasMore = false;
    }
  }

  return buildCollectionsHierarchy(allCols);
}

export async function syncAnnotationImages(annotations = [], config = {}, onProgress = null) {
  if (!config || !config.obsidianRefsDir || !config.userId || !config.apiKey) {
    return;
  }

  // Destino das imagens: pasta local ou WebDAV genérico (#23). A extração
  // de recortes (spec-15) é local por natureza; no WebDAV ela roda em
  // diretório temporário e só o PNG final é enviado ao destino.
  const storage = config.storage || createLocalStorage();
  const attachDir = storage.join(config.obsidianRefsDir, 'attachments');
  await storage.ensureDir(attachDir);

  const headers = {
    'Zotero-API-Version': config.apiVersion || '3',
    Authorization: `Bearer ${config.apiKey}`
  };

  for (const ann of annotations) {
    if (ann.annotationType === 'ink') {
      const fileName = `${ann.key}.svg`;
      const destPath = storage.join(attachDir, fileName);
      const relPath = `attachments/${fileName}`;

      if (await storage.exists(destPath)) {
        ann.imageRelativePath = relPath;
        continue;
      }

      try {
        if (onProgress) {
          onProgress({ action: 'save_ink_svg', key: ann.key });
        }
        if (storage.kind === 'webdav') {
          const svg = renderInkSvg(ann);
          if (svg) {
            await storage.writeText(destPath, svg);
            ann.imageRelativePath = relPath;
          }
        } else {
          const savedRelPath = await saveInkAsSvg(ann, attachDir);
          if (savedRelPath) {
            ann.imageRelativePath = savedRelPath;
          }
        }
      } catch (err) {
        if (onProgress) {
          onProgress({ action: 'ink_save_warn', key: ann.key, message: err.message });
        }
      }
      continue;
    }

    if (ann.annotationType !== 'image') continue;

    const fileName = `${ann.key}.png`;
    const destPath = storage.join(attachDir, fileName);
    const relPath = `attachments/${fileName}`;

    if (await storage.exists(destPath)) {
      ann.imageRelativePath = relPath;
      continue;
    }

    // 1. Tenta extrair diretamente do volume do Zotero com sobreposição de inks
    const storageDir = config.zoteroStorageDir || process.env.ZOTERO_STORAGE_DIR;
    if (storageDir) {
      let tmpDir = null;
      try {
        if (onProgress) {
          onProgress({ action: 'extract_annotation_image', key: ann.key });
        }
        const outputDir =
          storage.kind === 'webdav'
            ? await fs.mkdtemp(path.join(os.tmpdir(), 'tatupeba-webdav-')).then((d) => {
                tmpDir = d;
                return d;
              })
            : attachDir;
        const extractedRelPath = await processAnnotationImage(ann, annotations, {
          storageDir,
          outputDir,
          dpi: 150
        });
        if (extractedRelPath) {
          if (storage.kind === 'webdav') {
            const bytes = await fs.readFile(path.join(outputDir, fileName));
            await storage.writeBinary(destPath, bytes);
          }
          ann.imageRelativePath = extractedRelPath;
          continue;
        }
      } catch (err) {
        if (onProgress) {
          onProgress({ action: 'annotation_extract_warn', key: ann.key, message: err.message });
        }
      } finally {
        if (tmpDir) await fs.rm(tmpDir, { recursive: true, force: true });
      }
    }

    // 2. Fallback: tenta baixar o arquivo da API do Zotero
    const url = `https://api.zotero.org/users/${config.userId}/items/${ann.key}/file`;
    try {
      if (onProgress) {
        onProgress({ action: 'fetch_annotation_image', key: ann.key });
      }
      const res = await fetchWithRetry(url, { headers });
      if (res.ok) {
        const buffer = await res.arrayBuffer();
        await storage.writeBinary(destPath, Buffer.from(buffer));
        ann.imageRelativePath = relPath;
      }
    } catch (err) {
      if (onProgress) {
        onProgress({ action: 'annotation_image_warn', key: ann.key, message: err.message });
      }
    }
  }
}

export async function fetchAllItems(config, onProgress) {
  const { userId, apiKey, apiVersion = '3' } = config;
  const headers = {
    'Zotero-API-Version': apiVersion,
    Authorization: `Bearer ${apiKey}`
  };

  let allData = [];
  let start = 0;
  const limit = 100;
  let hasMore = true;

  while (hasMore) {
    const url = `https://api.zotero.org/users/${userId}/items?limit=${limit}&start=${start}`;
    if (onProgress) {
      onProgress({ action: 'fetch_items', start, limit, totalFetched: allData.length });
    }
    const res = await fetchWithRetry(url, { headers });
    const chunk = await res.json();
    allData = allData.concat(chunk);

    const linkHeader = res.headers.get('link');
    if (linkHeader?.includes('rel="next"')) {
      start += limit;
    } else if (chunk.length >= limit) {
      start += limit;
    } else {
      hasMore = false;
    }
  }

  return allData;
}

export function organizeEntities(items) {
  const references = [];
  const attachments = [];
  const annotations = [];

  for (const item of items) {
    const type = item.data?.itemType;
    if (type === 'attachment') {
      attachments.push(item.data);
    } else if (type === 'annotation') {
      annotations.push(item.data);
    } else {
      references.push(item.data);
    }
  }

  const pdfsByReference = {};
  const attachmentsByReference = {};
  for (const att of attachments) {
    const parentKey = att.parentItem;
    if (!parentKey) continue;
    if (!attachmentsByReference[parentKey]) {
      attachmentsByReference[parentKey] = [];
    }
    attachmentsByReference[parentKey].push(att);
    if (!pdfsByReference[parentKey]) {
      pdfsByReference[parentKey] = [];
    }
    pdfsByReference[parentKey].push(att);
  }

  const annotationsByPdf = {};
  for (const ann of annotations) {
    const parentKey = ann.parentItem;
    if (!parentKey) continue;
    if (!annotationsByPdf[parentKey]) {
      annotationsByPdf[parentKey] = [];
    }
    annotationsByPdf[parentKey].push(ann);
  }

  return {
    references,
    attachments,
    annotations,
    pdfsByReference,
    attachmentsByReference,
    annotationsByPdf
  };
}
