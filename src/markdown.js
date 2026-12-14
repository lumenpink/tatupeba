import { CONFLITO_EDICAO, createLocalStorage } from './storage.js';

// Contrato de referências bibliográficas v1 (docs/contrato-referencias-bibliograficas.md
// no repo lumen/mandu, aprovado em 2026-12-13). Uma referência = um MD
// {citekey}.md, citekey sempre do Better BibTeX, tudo no frontmatter,
// extratos ancorados, zonas geradas marcadas, sem .bib.

export const CONTRATO_VERSAO = 1;

// Campos de propriedade do tatupeba no frontmatter (seção 4.3 do contrato).
// Qualquer outro campo é da pessoa e nunca é tocado.
const CAMPOS_PROPRIOS = new Set([
  'type',
  'referencia_contrato',
  'citekey',
  'citekeys_anteriores',
  'zotero_key',
  'zotero_version',
  'title',
  'subtitle',
  'authors',
  'editors',
  'translators',
  'author_links',
  'year',
  'date',
  'item_type',
  'container_title',
  'publisher',
  'place',
  'edition',
  'volume',
  'issue',
  'pages',
  'doi',
  'isbn',
  'issn',
  'url',
  'accessed',
  'language',
  'abstract',
  'collections',
  'tags',
  'attachments',
  'modified',
  'zotero_extra',
  'zotero_orfa_desde'
]);

// Campos do item do Zotero consumidos com campo próprio no contrato.
// O que não está aqui nem em CAMPOS_PROPRIOS vai para zotero_extra.
const CAMPOS_CONSUMIDOS = new Set([
  'key',
  'version',
  'itemType',
  'title',
  'subtitle',
  'creators',
  'date',
  'publicationTitle',
  'bookTitle',
  'proceedingsTitle',
  'publisher',
  'place',
  'edition',
  'volume',
  'issue',
  'number',
  'pages',
  'DOI',
  'ISBN',
  'ISSN',
  'url',
  'accessDate',
  'language',
  'abstractNote',
  'collections',
  'tags',
  'extra',
  'citationKey',
  'parentItem',
  'dateAdded',
  'dateModified'
]);

const CORES = {
  '#ffd400': 'amarelo',
  '#ff6666': 'vermelho',
  '#5fb236': 'verde',
  '#2ea8e5': 'azul',
  '#a28ae5': 'roxo',
  '#e56eee': 'magenta',
  '#f19837': 'laranja',
  '#aaaaaa': 'cinza'
};

function texto(valor) {
  if (valor === undefined || valor === null) return null;
  const s = String(valor).trim();
  return s === '' ? null : s;
}

// A citekey é sempre a do Better BibTeX. Sem ela, retorna null: item sem
// citekey é erro de sincronização a reportar, nunca chave inventada.
export function extractCitekey(data) {
  if (data?.citationKey && typeof data.citationKey === 'string' && data.citationKey.trim()) {
    return data.citationKey.trim();
  }
  if (data?.extra) {
    const match = String(data.extra).match(/^Citation Key:\s*([^\n\r]+)/m);
    if (match?.[1].trim()) {
      return match[1].trim();
    }
  }
  return null;
}

function criadorEstruturado(creator) {
  const family = texto(creator?.lastName);
  const given = texto(creator?.firstName);
  const literal = texto(creator?.name);
  if (family) {
    return given ? { family, given } : { family };
  }
  if (literal) return { literal };
  if (given) return { literal: given };
  return null;
}

function nomeParaLink(estruturado) {
  if (estruturado.literal) return estruturado.literal;
  return estruturado.given ? `${estruturado.family}, ${estruturado.given}` : estruturado.family;
}

export function formatAuthors(creators = []) {
  const authors = [];
  const editors = [];
  const translators = [];
  const outros = [];

  for (const creator of Array.isArray(creators) ? creators : []) {
    const estruturado = criadorEstruturado(creator);
    if (!estruturado) continue;
    const papel = creator.creatorType || 'author';
    if (papel === 'author') authors.push(estruturado);
    else if (papel === 'editor' || papel === 'seriesEditor') editors.push(estruturado);
    else if (papel === 'translator') translators.push(estruturado);
    else outros.push({ ...estruturado, role: papel });
  }

  const authorLinks = [...authors, ...editors].map((a) => `[[${nomeParaLink(a)}]]`);
  return { authors, editors, translators, outros, authorLinks };
}

export function formatTags(rawTags = []) {
  const result = ['referencia_zotero'];
  const seen = new Set(result);
  for (const item of Array.isArray(rawTags) ? rawTags : []) {
    const raw = texto(typeof item === 'string' ? item : item?.tag);
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    result.push(raw);
  }
  return result;
}

export function formatCollections(collectionKeys = [], collectionsMap = {}) {
  const names = [];
  for (const key of Array.isArray(collectionKeys) ? collectionKeys : []) {
    const name = collectionsMap[key] || key;
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

function extraSemCitationKey(extra) {
  if (!extra) return null;
  const linhas = String(extra)
    .split('\n')
    .filter((linha) => !/^Citation Key:/.test(linha.trim()));
  const resto = linhas.join('\n').trim();
  return resto === '' ? null : resto;
}

export function buildReferenceFrontmatter(reference, options = {}) {
  const citekey = extractCitekey(reference);
  if (!citekey) {
    throw new Error(
      `Item do Zotero sem citekey do Better BibTeX (zotero_key=${reference?.key || '?'}): erro de sincronização, chave não inventada`
    );
  }

  const { authors, editors, translators, outros, authorLinks } = formatAuthors(reference.creators);
  const anoMatch = texto(reference.date)?.match(/\b(\d{4})\b/);
  const attachments = (options.attachments || [])
    .map((att) => {
      const item = { zotero_key: att.key };
      const filename = texto(att.filename) || texto(att.title);
      if (filename) item.filename = filename;
      const contentType = texto(att.contentType);
      if (contentType) item.content_type = contentType;
      return item;
    })
    .filter((att) => att.zotero_key);

  const zoteroExtra = {};
  for (const [chave, valor] of Object.entries(reference)) {
    if (CAMPOS_CONSUMIDOS.has(chave)) continue;
    if (valor === undefined || valor === null || valor === '') continue;
    if (Array.isArray(valor) && valor.length === 0) continue;
    zoteroExtra[chave] = valor;
  }
  const extraResto = extraSemCitationKey(reference.extra);
  if (extraResto) zoteroExtra.extra = extraResto;
  if (outros.length > 0) zoteroExtra.creators = outros;
  if (texto(reference.dateAdded)) zoteroExtra.date_added = reference.dateAdded;
  if (texto(reference.dateModified)) zoteroExtra.date_modified = reference.dateModified;

  const fm = {};
  const por = (chave, valor) => {
    if (valor === undefined || valor === null || valor === '') return;
    if (Array.isArray(valor) && valor.length === 0) return;
    if (typeof valor === 'object' && !Array.isArray(valor) && Object.keys(valor).length === 0) {
      return;
    }
    fm[chave] = valor;
  };

  por('type', 'reference');
  por('referencia_contrato', CONTRATO_VERSAO);
  por('citekey', citekey);
  por(
    'citekeys_anteriores',
    [...new Set(options.previousCitekeys || [])].filter((c) => c !== citekey)
  );
  por('zotero_key', reference.key);
  por('zotero_version', reference.version);
  por('title', texto(reference.title));
  por('subtitle', texto(reference.subtitle));
  por('authors', authors);
  por('editors', editors);
  por('translators', translators);
  por('author_links', authorLinks);
  por('year', anoMatch ? Number.parseInt(anoMatch[1], 10) : null);
  por('date', texto(reference.date));
  por('item_type', texto(reference.itemType));
  por(
    'container_title',
    texto(reference.publicationTitle) ||
      texto(reference.bookTitle) ||
      texto(reference.proceedingsTitle)
  );
  por('publisher', texto(reference.publisher));
  por('place', texto(reference.place));
  por('edition', texto(reference.edition));
  por('volume', texto(reference.volume));
  por('issue', texto(reference.issue) || texto(reference.number));
  por('pages', texto(reference.pages));
  por('doi', texto(reference.DOI));
  por('isbn', texto(reference.ISBN));
  por('issn', texto(reference.ISSN));
  por('url', texto(reference.url));
  por('accessed', texto(reference.accessDate));
  por('language', texto(reference.language));
  por('abstract', texto(reference.abstractNote));
  por('collections', formatCollections(reference.collections, options.collectionsMap || {}));
  por('tags', formatTags(reference.tags));
  por('attachments', attachments);
  por('modified', (options.now || new Date()).toISOString());
  por('zotero_extra', zoteroExtra);
  return fm;
}

// --- YAML mínimo, sem dependências -------------------------------------
// Serializa os valores do contrato e preserva verbatim os campos
// desconhecidos de uma nota existente.

function yamlEscalar(valor) {
  if (typeof valor === 'number' || typeof valor === 'boolean') return String(valor);
  return JSON.stringify(String(valor));
}

function yamlLinhas(chave, valor, nivel = 0) {
  const ind = '  '.repeat(nivel);
  if (Array.isArray(valor)) {
    if (valor.length === 0) return [`${ind}${chave}: []`];
    const linhas = [`${ind}${chave}:`];
    for (const item of valor) {
      if (item !== null && typeof item === 'object') {
        const entradas = Object.entries(item);
        entradas.forEach(([k, v], i) => {
          const prefixo = i === 0 ? `${ind}  - ` : `${ind}    `;
          if (v !== null && typeof v === 'object') {
            linhas.push(
              ...yamlLinhas(k, v, nivel + 2).map((l, j) => (j === 0 ? prefixo + l.trimStart() : l))
            );
          } else {
            linhas.push(`${prefixo}${k}: ${yamlEscalar(v)}`);
          }
        });
      } else {
        linhas.push(`${ind}  - ${yamlEscalar(item)}`);
      }
    }
    return linhas;
  }
  if (valor !== null && typeof valor === 'object') {
    const entradas = Object.entries(valor);
    if (entradas.length === 0) return [`${ind}${chave}: {}`];
    const linhas = [`${ind}${chave}:`];
    for (const [k, v] of entradas) {
      linhas.push(...yamlLinhas(k, v, nivel + 1));
    }
    return linhas;
  }
  return [`${ind}${chave}: ${yamlEscalar(valor)}`];
}

export function serializeFrontmatter(fm) {
  const linhas = [];
  for (const [chave, valor] of Object.entries(fm)) {
    linhas.push(...yamlLinhas(chave, valor));
  }
  return linhas.join('\n');
}

// Divide o frontmatter existente em entradas de topo, preservando o texto
// bruto de cada campo para campo desconhecido sobreviver byte a byte.
export function parseFrontmatter(content) {
  const textoOriginal = String(content).replace(/\r\n/g, '\n');
  if (!textoOriginal.startsWith('---\n')) {
    return { entries: [], values: {}, body: textoOriginal, hasFrontmatter: false };
  }
  const fim = textoOriginal.indexOf('\n---\n', 3);
  const fimSemQuebra = textoOriginal.endsWith('\n---') ? textoOriginal.length - 4 : -1;
  let fmTexto;
  let body;
  if (fim !== -1) {
    fmTexto = textoOriginal.slice(4, fim);
    body = textoOriginal.slice(fim + 5);
  } else if (fimSemQuebra > 3) {
    fmTexto = textoOriginal.slice(4, fimSemQuebra);
    body = '';
  } else {
    return { entries: [], values: {}, body: textoOriginal, hasFrontmatter: false };
  }

  const entries = [];
  let atual = null;
  for (const linha of fmTexto.split('\n')) {
    const match = linha.match(/^([A-Za-z0-9_-]+):(.*)$/);
    if (match) {
      atual = { key: match[1], raw: [linha], inline: match[2].trim() };
      entries.push(atual);
    } else if (atual) {
      atual.raw.push(linha);
    } else if (linha.trim() !== '') {
      entries.push({ key: null, raw: [linha], inline: '' });
    }
  }

  const values = {};
  for (const entry of entries) {
    if (!entry.key) continue;
    if (entry.inline !== '') {
      values[entry.key] = desquotar(entry.inline);
    } else {
      const itens = entry.raw
        .slice(1)
        .map((l) => l.match(/^\s+-\s+(.*)$/)?.[1])
        .filter((v) => v !== undefined)
        .map((v) => desquotar(v.trim()));
      if (itens.length > 0) values[entry.key] = itens;
    }
  }
  return { entries, values, body, hasFrontmatter: true };
}

function desquotar(valor) {
  const v = String(valor).trim();
  if (v.startsWith('"') && v.endsWith('"')) {
    try {
      return JSON.parse(v);
    } catch {
      return v.slice(1, -1);
    }
  }
  if (v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  if (v.startsWith('[') && v.endsWith(']')) {
    const dentro = v.slice(1, -1).trim();
    if (dentro === '') return [];
    return dentro.split(',').map((item) => desquotar(item));
  }
  return v;
}

// Novo frontmatter: campos próprios atualizados no lugar onde já estavam,
// campos desconhecidos preservados verbatim, próprios novos ao fim na
// ordem do contrato.
export function mergeFrontmatter(existingContent, fm, options = {}) {
  const { entries } = parseFrontmatter(existingContent || '');
  const linhas = [];
  const emitidos = new Set();
  for (const entry of entries) {
    if (entry.key && CAMPOS_PROPRIOS.has(entry.key)) {
      if (emitidos.has(entry.key)) continue;
      emitidos.add(entry.key);
      if (entry.key in fm) {
        linhas.push(...yamlLinhas(entry.key, fm[entry.key]));
      } else if (options.preserveOwned) {
        linhas.push(...entry.raw);
      }
      // campo próprio ausente no novo FM é removido (ex.: zotero_orfa_desde
      // quando a referência volta ao Zotero), salvo preserveOwned, usado ao
      // marcar órfã sem reconstruir campo estruturado a partir de parse.
    } else {
      linhas.push(...entry.raw);
    }
  }
  for (const [chave, valor] of Object.entries(fm)) {
    if (!emitidos.has(chave)) linhas.push(...yamlLinhas(chave, valor));
  }
  return `---\n${linhas.join('\n')}\n---\n`;
}

export function renderInkSvg(ann) {
  let pos = ann?.annotationPosition;
  if (typeof pos === 'string') {
    try {
      pos = JSON.parse(pos);
    } catch {
      return '';
    }
  }

  const rawPaths = pos?.paths || (Array.isArray(pos) ? pos : null);
  if (!Array.isArray(rawPaths) || rawPaths.length === 0) {
    return '';
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const validPaths = [];
  for (const path of rawPaths) {
    if (!Array.isArray(path) || path.length === 0) continue;
    const points = [];
    if (typeof path[0] === 'number') {
      for (let i = 0; i < path.length; i += 2) {
        if (i + 1 < path.length) {
          const x = Number(path[i]);
          const y = Number(path[i + 1]);
          if (!Number.isNaN(x) && !Number.isNaN(y)) {
            points.push([x, y]);
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
    } else {
      for (const pt of path) {
        if (Array.isArray(pt) && pt.length >= 2) {
          const x = Number(pt[0]);
          const y = Number(pt[1]);
          if (!Number.isNaN(x) && !Number.isNaN(y)) {
            points.push([x, y]);
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
    }
    if (points.length > 0) {
      validPaths.push(points);
    }
  }

  if (validPaths.length === 0 || !Number.isFinite(minX)) {
    return '';
  }

  const padding = 10;
  const vbX = Math.floor(minX - padding);
  const vbY = Math.floor(minY - padding);
  const vbW = Math.max(20, Math.ceil(maxX - minX + padding * 2));
  const vbH = Math.max(20, Math.ceil(maxY - minY + padding * 2));
  const color = ann?.annotationColor || '#000000';

  const sumY = maxY + minY;
  const pathElements = validPaths
    .map((pts) => {
      const d = `M ${pts[0][0]} ${Number((sumY - pts[0][1]).toFixed(3))}${pts
        .slice(1)
        .map((p) => ` L ${p[0]} ${Number((sumY - p[1]).toFixed(3))}`)
        .join('')}`;
      return `  <path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />`;
    })
    .join('\n');

  return `<svg viewBox="${vbX} ${vbY} ${vbW} ${vbH}" width="100%" height="auto" style="max-height: 400px; display: block; margin: 8px 0;" xmlns="http://www.w3.org/2000/svg">\n${pathElements}\n</svg>`;
}

export function getAnnotationSortKey(ann) {
  let pos = ann?.annotationPosition;
  if (typeof pos === 'string') {
    try {
      pos = JSON.parse(pos);
    } catch {
      pos = null;
    }
  }

  let pageIndex = pos?.pageIndex;
  if (typeof pageIndex !== 'number') {
    const parsed = Number.parseInt(ann?.annotationPageLabel, 10);
    pageIndex = Number.isNaN(parsed) ? 0 : parsed;
  }

  let topY = 0;
  let leftX = 0;

  if (Array.isArray(pos?.rects) && pos.rects.length > 0) {
    const r = pos.rects[0];
    if (Array.isArray(r) && r.length >= 4) {
      leftX = Math.min(r[0], r[2]);
      topY = Math.max(r[1], r[3]);
    }
  } else if (Array.isArray(pos?.paths) && pos.paths.length > 0) {
    let maxY = Number.NEGATIVE_INFINITY;
    let minX = Number.POSITIVE_INFINITY;
    for (const path of pos.paths) {
      if (!Array.isArray(path)) continue;
      if (typeof path[0] === 'number') {
        for (let i = 0; i < path.length; i += 2) {
          if (i + 1 < path.length) {
            const x = Number(path[i]);
            const y = Number(path[i + 1]);
            if (!Number.isNaN(x) && x < minX) minX = x;
            if (!Number.isNaN(y) && y > maxY) maxY = y;
          }
        }
      } else {
        for (const pt of path) {
          if (Array.isArray(pt) && pt.length >= 2) {
            const x = Number(pt[0]);
            const y = Number(pt[1]);
            if (!Number.isNaN(x) && x < minX) minX = x;
            if (!Number.isNaN(y) && y > maxY) maxY = y;
          }
        }
      }
    }
    if (Number.isFinite(maxY)) topY = maxY;
    if (Number.isFinite(minX)) leftX = minX;
  } else if (Array.isArray(pos?.point) && pos.point.length >= 2) {
    leftX = Number(pos.point[0]) || 0;
    topY = Number(pos.point[1]) || 0;
  }

  return { pageIndex, topY, leftX };
}

// --- Extratos ------------------------------------------------------------

function paginaFisica(ann) {
  let pos = ann?.annotationPosition;
  if (typeof pos === 'string') {
    try {
      pos = JSON.parse(pos);
    } catch {
      pos = null;
    }
  }
  if (typeof pos?.pageIndex === 'number') return pos.pageIndex + 1;
  const rotulo = Number.parseInt(ann?.annotationPageLabel, 10);
  return Number.isNaN(rotulo) ? null : rotulo;
}

function linhasCallout(textoBruto) {
  return String(textoBruto)
    .replace(/\r\n/g, '\n')
    .trim()
    .split('\n')
    .map((linha) => (linha.trim() === '' ? '>' : `> ${linha}`));
}

export function formatExtrato(ann, pdfKey) {
  const rotulo = texto(ann.annotationPageLabel);
  const fisica = paginaFisica(ann);
  const corBruta = texto(ann.annotationColor)?.toLowerCase();
  const cor = corBruta ? CORES[corBruta] || corBruta : null;

  const partes = ['Extrato'];
  if (rotulo) partes.push(`p. ${rotulo}`);
  if (cor) partes.push(`cor: ${cor}`);
  if (pdfKey) {
    const destino = fisica
      ? `zotero://open-pdf/library/items/${pdfKey}?page=${fisica}`
      : `zotero://open-pdf/library/items/${pdfKey}`;
    partes.push(`[abrir no PDF](${destino})`);
  }

  const linhas = [`> [!quote]+ ${partes.join(' · ')}`];
  const tipo = ann.annotationType;

  if (
    (tipo === 'highlight' || tipo === 'underline' || tipo === 'text') &&
    texto(ann.annotationText)
  ) {
    linhas.push(...linhasCallout(ann.annotationText));
  }
  if (tipo === 'image' || tipo === 'ink') {
    if (ann.imageRelativePath) {
      linhas.push(`> ![[${ann.imageRelativePath}]]`);
    } else if (tipo === 'ink') {
      const svg = renderInkSvg(ann);
      if (svg) linhas.push(...svg.split('\n').map((l) => `> ${l}`));
    }
    if (texto(ann.annotationText)) linhas.push(...linhasCallout(ann.annotationText));
  }
  if (texto(ann.annotationComment)) {
    if (linhas.length > 1) linhas.push('>');
    linhas.push(...linhasCallout(ann.annotationComment));
  }
  if (linhas.length === 1) {
    // Anotação sem texto, imagem nem comentário: registra mesmo assim,
    // nada some em silêncio.
    linhas.push(`> (anotação do tipo ${tipo || 'desconhecido'} sem texto extraível)`);
  }
  linhas.push(`^extrato-${ann.key}`);
  return linhas.join('\n');
}

// Blocos de extrato já presentes numa nota, por chave de anotação.
export function parseExtratosExistentes(body) {
  const blocos = new Map();
  const linhas = String(body).split('\n');
  let bloco = [];
  for (const linha of linhas) {
    const ancora = linha.match(/^\^extrato-([A-Za-z0-9]+)\s*$/);
    if (ancora) {
      blocos.set(ancora[1], [...bloco, linha].join('\n'));
      bloco = [];
    } else if (linha.startsWith('>')) {
      bloco.push(linha);
    } else {
      bloco = [];
    }
  }
  return blocos;
}

function marcarRemovido(blocoAntigo, agora) {
  if (blocoAntigo.includes('Extrato removido no Zotero')) return blocoAntigo;
  const data = agora.toISOString().slice(0, 10);
  const linhas = blocoAntigo.split('\n');
  const cabecalho = linhas[0] || '';
  const pagina = cabecalho.match(/p\.\s*([^·\]]+)/)?.[1]?.trim();
  linhas[0] = `> [!warning]+ Extrato removido no Zotero em ${data}${pagina ? ` · p. ${pagina}` : ''}`;
  return linhas.join('\n');
}

export function formatAnnotations(pdfs, annotationsByPdf, options = {}) {
  const agora = options.now || new Date();
  const todos = [];
  for (const pdf of pdfs || []) {
    for (const ann of annotationsByPdf?.[pdf.key] || []) {
      todos.push({ ann, pdfKey: pdf.key });
    }
  }
  todos.sort((a, b) => {
    const ka = getAnnotationSortKey(a.ann);
    const kb = getAnnotationSortKey(b.ann);
    if (ka.pageIndex !== kb.pageIndex) return ka.pageIndex - kb.pageIndex;
    if (ka.topY !== kb.topY) return kb.topY - ka.topY;
    return ka.leftX - kb.leftX;
  });

  const blocos = todos.map(({ ann, pdfKey }) => formatExtrato(ann, pdfKey));
  const vistos = new Set(todos.map(({ ann }) => ann.key));
  for (const [chave, blocoAntigo] of options.previousExtratos || []) {
    if (!vistos.has(chave)) blocos.push(marcarRemovido(blocoAntigo, agora));
  }
  return blocos.join('\n\n');
}

// --- Zonas geradas ---------------------------------------------------------

function zona(id, conteudo) {
  return `<!-- gerado:tatupeba:inicio id=${id} -->\n${conteudo}\n<!-- gerado:tatupeba:fim id=${id} -->`;
}

function substituirZona(body, id, conteudoNovo) {
  const regex = new RegExp(
    `<!-- gerado:tatupeba:inicio id=${id} -->[\\s\\S]*?<!-- gerado:tatupeba:fim id=${id} -->`
  );
  if (conteudoNovo === null) {
    // Zona sem conteúdo (ex.: resumo que sumiu) sai, preservando o resto.
    return body.replace(new RegExp(`${regex.source}\\n?\\n?`), '');
  }
  if (regex.test(body)) {
    return body.replace(regex, zona(id, conteudoNovo));
  }
  return null; // zona ausente: quem chama decide onde inserir
}

function inserirZonas(body, zonas) {
  const bloco = zonas.join('\n\n');
  const linhas = body.split('\n');
  const idxTitulo = linhas.findIndex((l) => /^#\s+/.test(l));
  if (idxTitulo !== -1) {
    const antes = linhas.slice(0, idxTitulo + 1).join('\n');
    const depois = linhas
      .slice(idxTitulo + 1)
      .join('\n')
      .replace(/^\n+/, '');
    return depois ? `${antes}\n\n${bloco}\n\n${depois}` : `${antes}\n\n${bloco}\n`;
  }
  const corpo = body.replace(/^\n+/, '');
  return corpo ? `${bloco}\n\n${corpo}` : `${bloco}\n`;
}

export function generateLiteratureNote(
  reference,
  pdfs = [],
  annotationsByPdf = {},
  collectionsMap = {},
  options = {}
) {
  const agora = options.now || new Date();
  const fm = buildReferenceFrontmatter(reference, {
    collectionsMap,
    attachments: options.attachments || pdfs,
    previousCitekeys: options.previousCitekeys,
    now: agora
  });
  const title = texto(reference.title) || 'Sem título';
  const resumo = texto(reference.abstractNote);
  const existing = options.existingContent || null;
  const previousExtratos = existing
    ? parseExtratosExistentes(parseFrontmatter(existing).body)
    : new Map();
  const extratos = formatAnnotations(pdfs, annotationsByPdf, {
    previousExtratos,
    now: agora
  });

  const zonaResumo = resumo ? zona('resumo', `## Resumo\n\n${resumo}`) : null;
  const zonaExtratos = zona('extratos', extratos ? `## Extratos\n\n${extratos}` : '## Extratos');

  if (!existing) {
    const zonas = [zonaResumo, zonaExtratos].filter(Boolean);
    return `${mergeFrontmatter(null, fm)}\n# ${title}\n\n${zonas.join('\n\n')}\n\n## Minhas notas\n`;
  }

  const { body } = parseFrontmatter(existing);
  let novoBody = body;
  const inserir = [];

  const resumoSubstituido = substituirZona(
    novoBody,
    'resumo',
    resumo ? `## Resumo\n\n${resumo}` : null
  );
  if (resumoSubstituido === null) {
    if (zonaResumo) inserir.push(zonaResumo);
  } else {
    novoBody = resumoSubstituido;
  }

  const extratosSubstituido = substituirZona(
    novoBody,
    'extratos',
    extratos ? `## Extratos\n\n${extratos}` : '## Extratos'
  );
  if (extratosSubstituido === null) {
    inserir.push(zonaExtratos);
  } else {
    novoBody = extratosSubstituido;
  }

  if (inserir.length > 0) {
    // Nota legada ou manual: adota inserindo as zonas, sem apagar o
    // conteúdo existente (seção 7 do contrato).
    novoBody = inserirZonas(novoBody, inserir);
  }
  if (!novoBody.endsWith('\n')) novoBody += '\n';
  return `${mergeFrontmatter(existing, fm)}\n${novoBody.replace(/^\n+/, '')}`;
}

// --- Escrita no destino ----------------------------------------------------
// O destino (pasta local ou WebDAV genérico) vem de src/storage.js (#23).
// A varredura guarda o etag de cada nota: no WebDAV, a reescrita de nota
// existente vai com If-Match e edição manual posterior à leitura vira
// erro reportado, nunca sobrescrita silenciosa.

export async function scanExistingNotes(dirs, storage = createLocalStorage()) {
  const notas = [];
  for (const dir of dirs) {
    for (const filePath of await storage.listMarkdown(dir)) {
      const lida = await storage.readText(filePath);
      if (!lida) continue;
      const { values } = parseFrontmatter(lida.content);
      notas.push({
        filePath,
        dir,
        stem: storage.basename(filePath, '.md'),
        content: lida.content,
        etag: lida.etag,
        values
      });
    }
  }
  return notas;
}

function ehReferencia(nota) {
  const v = nota.values;
  return (
    v.type === 'reference' ||
    v.tipo === 'referencia' ||
    v.tipo === 'referência' ||
    (v.citekey && v.zotero_key)
  );
}

export async function writeAllNotes(organized, outputDirs, collectionsMap = {}, options = {}) {
  const agora = options.now || new Date();
  const storage = options.storage || createLocalStorage();
  const dirs = (Array.isArray(outputDirs) ? outputDirs : [outputDirs]).filter(Boolean);
  if (dirs.length === 0) throw new Error('Nenhum diretório de referências configurado');
  for (const dir of dirs) await storage.ensureDir(dir);
  const primario = dirs[0];

  const existentes = await scanExistingNotes(dirs, storage);
  const porZoteroKey = new Map();
  const porCitekey = new Map();
  const ambiguas = new Set();
  const registrar = (mapa, chave, nota) => {
    if (!chave) return;
    if (mapa.has(chave) && mapa.get(chave).filePath !== nota.filePath) {
      ambiguas.add(chave);
    } else {
      mapa.set(chave, nota);
    }
  };
  for (const nota of existentes) {
    registrar(porZoteroKey, nota.values.zotero_key, nota);
    registrar(porCitekey, nota.values.citekey, nota);
    registrar(porCitekey, nota.stem, nota);
  }

  const errors = [];
  for (const chave of ambiguas) {
    errors.push({
      reason: 'duplicada',
      message: `Chave duplicada entre notas existentes: ${chave} (nada foi sobrescrito para ela)`
    });
  }

  // Citekey duplicada entre itens do Zotero é erro, nunca "última vence".
  const citekeysVistas = new Map();
  for (const ref of organized.references) {
    const citekey = extractCitekey(ref);
    if (!citekey) continue;
    if (citekeysVistas.has(citekey)) {
      errors.push({
        reason: 'citekey_duplicada',
        citekey,
        message:
          `Citekey duplicada no Zotero: ${citekey} ` +
          `(zotero_key ${citekeysVistas.get(citekey)} e ${ref.key}); nenhuma das duas foi escrita`
      });
    } else {
      citekeysVistas.set(citekey, ref.key);
    }
  }
  const duplicadas = new Set(
    errors.filter((e) => e.reason === 'citekey_duplicada').map((e) => e.citekey)
  );

  const written = [];
  const renamed = [];
  const chavesZoteroAtuais = new Set(organized.references.map((r) => r.key));
  const notasTocadas = new Set();

  for (const ref of organized.references) {
    const citekey = extractCitekey(ref);
    if (!citekey) {
      errors.push({
        reason: 'sem_citekey',
        zotero_key: ref.key,
        title: ref.title || null,
        message:
          `Item sem citekey do Better BibTeX (zotero_key=${ref.key}` +
          `${ref.title ? `, "${ref.title}"` : ''}): nota não gerada, chave não inventada`
      });
      continue;
    }
    if (duplicadas.has(citekey)) continue;
    if (ambiguas.has(ref.key) || ambiguas.has(citekey)) continue;

    // Localiza pela zotero_key; legado de 8 caracteres casa pelo nome do
    // arquivo ou pelo citekey antigo igual à chave interna.
    let existente =
      porZoteroKey.get(ref.key) ||
      existentes.find((n) => n.stem === ref.key || n.values.citekey === ref.key) ||
      null;
    if (!existente) {
      const candidata = porCitekey.get(citekey);
      if (candidata && (!candidata.values.zotero_key || candidata.values.zotero_key === ref.key)) {
        existente = candidata;
      } else if (candidata) {
        errors.push({
          reason: 'citekey_ocupada',
          citekey,
          message:
            `Arquivo ${candidata.filePath} já usa a citekey ${citekey} com outra ` +
            `zotero_key (${candidata.values.zotero_key}); nada foi sobrescrito`
        });
        continue;
      }
    }

    const previousCitekeys = new Set();
    const anteriores = existente?.values.citekeys_anteriores;
    for (const c of Array.isArray(anteriores) ? anteriores : anteriores ? [anteriores] : []) {
      previousCitekeys.add(c);
    }
    if (existente?.values.citekey && existente.values.citekey !== citekey) {
      previousCitekeys.add(existente.values.citekey);
    }
    if (existente && existente.stem === ref.key && existente.stem !== citekey) {
      previousCitekeys.add(existente.stem);
    }

    const destinoDir = existente ? storage.dirname(existente.filePath) : primario;
    const safeCitekey = citekey.replace(/[<>:"/\\|?*]/g, '_');
    const filePath = storage.join(destinoDir, `${safeCitekey}.md`);

    const ocupante = existentes.find(
      (n) => n.filePath === filePath && (!existente || n.filePath !== existente.filePath)
    );
    if (ocupante) {
      errors.push({
        reason: 'arquivo_ocupado',
        citekey,
        message: `Destino ${filePath} já existe e não é a nota desta referência; nada foi sobrescrito`
      });
      continue;
    }

    const pdfs = organized.pdfsByReference?.[ref.key] || [];
    const attachments = organized.attachmentsByReference?.[ref.key] || pdfs;
    const content = generateLiteratureNote(ref, pdfs, organized.annotationsByPdf, collectionsMap, {
      existingContent: existente?.content || null,
      previousCitekeys: [...previousCitekeys],
      attachments,
      now: agora
    });

    try {
      // Mesmo caminho da nota lida: If-Match com o etag da leitura.
      // Caminho novo (nota nova ou renomeação): criação condicional.
      const condicao =
        existente && existente.filePath === filePath
          ? { ifMatch: existente.etag || undefined }
          : { createOnly: true };
      await storage.writeText(filePath, content, condicao);
    } catch (err) {
      if (err.code === CONFLITO_EDICAO) {
        errors.push({
          reason: 'conflito_edicao',
          citekey,
          message: `${err.message} (citekey ${citekey}); nota não sobrescrita`
        });
        continue;
      }
      throw err;
    }
    if (existente && existente.filePath !== filePath) {
      await storage.remove(existente.filePath);
      renamed.push({ from: existente.filePath, to: filePath, citekey });
    }
    notasTocadas.add(filePath);
    if (existente) notasTocadas.add(existente.filePath);
    written.push({ citekey, filePath, title: ref.title || null });
  }

  // Referência que some do Zotero vira órfã marcada, nunca apagada.
  const orphans = [];
  for (const nota of existentes) {
    if (notasTocadas.has(nota.filePath)) continue;
    if (!ehReferencia(nota)) continue;
    const zoteroKey = nota.values.zotero_key;
    if (zoteroKey && chavesZoteroAtuais.has(zoteroKey)) continue;
    if (!zoteroKey) continue;
    if (nota.values.zotero_orfa_desde) {
      orphans.push({ filePath: nota.filePath, citekey: nota.values.citekey || nota.stem });
      continue;
    }
    const { body } = parseFrontmatter(nota.content);
    const fm = {
      zotero_orfa_desde: agora.toISOString().slice(0, 10),
      modified: agora.toISOString()
    };
    const novo = `${mergeFrontmatter(nota.content, fm, { preserveOwned: true })}\n${body.replace(/^\n+/, '')}`;
    try {
      await storage.writeText(nota.filePath, novo, { ifMatch: nota.etag || undefined });
    } catch (err) {
      if (err.code === CONFLITO_EDICAO) {
        errors.push({
          reason: 'conflito_edicao',
          citekey: nota.values.citekey || nota.stem,
          message: `${err.message}; órfã não marcada para não sobrescrever edição manual`
        });
        continue;
      }
      throw err;
    }
    orphans.push({ filePath: nota.filePath, citekey: nota.values.citekey || nota.stem });
  }

  return { written, renamed, orphans, errors };
}
