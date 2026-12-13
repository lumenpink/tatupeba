// Destinos de escrita do tatupeba (ticket #23, ADR-006 da Lumen).
//
// A geração de conteúdo já era separada da escrita; esta camada torna o
// destino trocável: pasta local (padrão, comportamento histórico) ou um
// servidor WebDAV genérico (PUT/MKCOL/PROPFIND/HEAD/DELETE), sem nada
// específico de um servidor concreto além de URL e credencial.
//
// Interface comum (caminhos são opacos para quem chama):
//   join/dirname/basename  - junção de caminhos no formato do destino
//   ensureDir(dir)         - garante a coleção/pasta
//   listMarkdown(dir)      - .md recursivo, pulando attachments/ e dotdirs
//   readText(path)         - { content, etag } ou null se não existe
//   writeText(path, txt, { ifMatch }) - escrita; com ifMatch, condicional
//   writeBinary(path, buf) - idem para binário
//   exists(path)           - boolean
//   remove(path)           - apagar; ausência não é erro
//
// No WebDAV, writeText com ifMatch manda If-Match: se o arquivo mudou no
// servidor desde a leitura (edição manual), o servidor responde 412 e o
// erro sobe com code CONFLITO_EDICAO — quem chama reporta e não sobrescreve.
// Com createOnly, manda If-None-Match: * (arquivo novo não pode atropelar
// um homônimo criado entretanto). O etag da leitura só vale para o mesmo
// caminho: renomeação é criação no caminho novo, nunca If-Match cruzado.

import fs from 'node:fs/promises';
import path from 'node:path';

export const CONFLITO_EDICAO = 'CONFLITO_EDICAO';

function erroConflito(mensagem) {
  const err = new Error(mensagem);
  err.code = CONFLITO_EDICAO;
  return err;
}

// --- Destino local ---------------------------------------------------------

export function createLocalStorage() {
  return {
    kind: 'local',
    join: (...partes) => path.join(...partes),
    dirname: (p) => path.dirname(p),
    basename: (p, ext) => path.basename(p, ext),

    async ensureDir(dir) {
      await fs.mkdir(dir, { recursive: true });
    },

    async listMarkdown(dir) {
      const encontrados = [];
      let entradas;
      try {
        entradas = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return encontrados;
      }
      for (const entrada of entradas) {
        const caminho = path.join(dir, entrada.name);
        if (entrada.isDirectory()) {
          if (entrada.name === 'attachments' || entrada.name.startsWith('.')) continue;
          encontrados.push(...(await this.listMarkdown(caminho)));
        } else if (entrada.isFile() && entrada.name.endsWith('.md')) {
          encontrados.push(caminho);
        }
      }
      return encontrados;
    },

    async readText(filePath) {
      try {
        return { content: await fs.readFile(filePath, 'utf-8'), etag: null };
      } catch {
        return null;
      }
    },

    async writeText(filePath, content) {
      await fs.writeFile(filePath, content, 'utf-8');
    },

    async writeBinary(filePath, buffer) {
      await fs.writeFile(filePath, buffer);
    },

    async exists(filePath) {
      try {
        await fs.access(filePath);
        return true;
      } catch {
        return false;
      }
    },

    async remove(filePath) {
      await fs.unlink(filePath).catch(() => {});
    }
  };
}

// --- Destino WebDAV --------------------------------------------------------

function decodeHref(href, basePath) {
  let p = href;
  try {
    p = new URL(href).pathname;
  } catch {
    // href já é caminho
  }
  p = decodeURIComponent(p);
  if (basePath && p.startsWith(basePath)) p = p.slice(basePath.length);
  return p.replace(/^\/+|\/+$/g, '');
}

// Extrai respostas de um multistatus PROPFIND sem parser XML: o formato é
// regular o bastante (response/href/resourcetype/getetag por item).
function parsePropfind(xml) {
  const itens = [];
  const blocos = xml.split(/<(?:\w+:)?response[\s>]/).slice(1);
  for (const bloco of blocos) {
    const href = bloco.match(/<(?:\w+:)?href>([^<]+)<\/(?:\w+:)?href>/)?.[1];
    if (!href) continue;
    const ehColecao = /<(?:\w+:)?resourcetype>[\s\S]*?<(?:\w+:)?collection\s*\//.test(bloco);
    const etag = bloco.match(/<(?:\w+:)?getetag>([^<]+)<\/(?:\w+:)?getetag>/)?.[1] || null;
    itens.push({ href, ehColecao, etag });
  }
  return itens;
}

export function createWebDavStorage({ baseUrl, username = '', password = '', fetchImpl = fetch }) {
  if (!baseUrl) throw new Error('Destino WebDAV exige baseUrl');
  const base = new URL(baseUrl);
  const basePath = base.pathname.replace(/\/+$/, '');
  const headers = {};
  if (username) {
    headers.Authorization = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  }

  const urlPara = (caminho) => {
    const limpo = String(caminho).replace(/^\/+/, '');
    const segmentos = limpo.split('/').filter(Boolean).map(encodeURIComponent);
    return `${base.origin}${basePath}/${segmentos.join('/')}`;
  };

  async function request(method, caminho, { body, extraHeaders = {} } = {}) {
    return fetchImpl(urlPara(caminho), {
      method,
      headers: { ...headers, ...extraHeaders },
      body
    });
  }

  const storage = {
    kind: 'webdav',
    join: (...partes) => path.posix.join(...partes.map((p) => String(p).replace(/\/+$/, ''))),
    dirname: (p) => path.posix.dirname(p),
    basename: (p, ext) => path.posix.basename(p, ext),

    async ensureDir(dir) {
      const segmentos = String(dir).replace(/^\/+/, '').split('/').filter(Boolean);
      let atual = '';
      for (const seg of segmentos) {
        atual = atual ? `${atual}/${seg}` : seg;
        const res = await request('MKCOL', atual);
        // 201 criou; 405 já existe (coleção ou arquivo no caminho).
        if (res.status !== 201 && res.status !== 405 && res.status !== 301) {
          throw new Error(`MKCOL ${atual} falhou: HTTP ${res.status}`);
        }
      }
    },

    async listMarkdown(dir) {
      const encontrados = [];
      const listar = async (atual) => {
        const res = await request('PROPFIND', atual, { extraHeaders: { Depth: '1' } });
        if (res.status === 404) return;
        if (res.status !== 207) throw new Error(`PROPFIND ${atual} falhou: HTTP ${res.status}`);
        const itens = parsePropfind(await res.text());
        for (const item of itens) {
          const caminho = decodeHref(item.href, basePath);
          if (!caminho || caminho === atual) continue;
          if (item.ehColecao) {
            const nome = path.posix.basename(caminho);
            if (nome === 'attachments' || nome.startsWith('.')) continue;
            await listar(caminho);
          } else if (caminho.endsWith('.md')) {
            encontrados.push(caminho);
          }
        }
      };
      await listar(String(dir).replace(/^\/+|\/+$/g, ''));
      return encontrados;
    },

    async readText(filePath) {
      const res = await request('GET', filePath);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`GET ${filePath} falhou: HTTP ${res.status}`);
      return { content: await res.text(), etag: res.headers.get('etag') };
    },

    async writeText(filePath, content, { ifMatch, createOnly } = {}) {
      const extraHeaders = { 'Content-Type': 'text/markdown; charset=utf-8' };
      if (ifMatch) extraHeaders['If-Match'] = ifMatch;
      if (createOnly) extraHeaders['If-None-Match'] = '*';
      const res = await request('PUT', filePath, { body: content, extraHeaders });
      if (res.status === 412) {
        throw erroConflito(
          `Arquivo ${filePath} mudou no servidor desde a leitura; escrita recusada para não sobrescrever edição manual`
        );
      }
      if (!res.ok && res.status !== 204) {
        throw new Error(`PUT ${filePath} falhou: HTTP ${res.status}`);
      }
    },

    async writeBinary(filePath, buffer) {
      const res = await request('PUT', filePath, { body: buffer });
      if (!res.ok && res.status !== 204) {
        throw new Error(`PUT ${filePath} falhou: HTTP ${res.status}`);
      }
    },

    async exists(filePath) {
      const res = await request('HEAD', filePath);
      return res.status === 200;
    },

    async remove(filePath) {
      const res = await request('DELETE', filePath);
      if (res.status !== 404 && !res.ok && res.status !== 204) {
        throw new Error(`DELETE ${filePath} falhou: HTTP ${res.status}`);
      }
    }
  };
  return storage;
}

// --- Escolha do destino ------------------------------------------------------

export function resolveStorage(config = {}) {
  if (config.webdavUrl) {
    return createWebDavStorage({
      baseUrl: config.webdavUrl,
      username: config.webdavUsername || '',
      password: config.webdavPassword || ''
    });
  }
  return createLocalStorage();
}
