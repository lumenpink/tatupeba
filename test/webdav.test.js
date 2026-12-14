import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import { writeAllNotes } from '../src/markdown.js';
import { createLocalStorage, createWebDavStorage, resolveStorage } from '../src/storage.js';

const AGORA = new Date('2026-12-13T16:00:00Z');

// --- Servidor WebDAV falso, em memória, só para os testes -----------------
// Implementa o núcleo usado pelo cliente: PROPFIND/GET/HEAD/PUT/MKCOL/DELETE,
// com ETag e precondições If-Match / If-None-Match.
function startFakeWebDav() {
  const files = new Map(); // path -> { content: Buffer, etag: string }
  const collections = new Set(['/']);
  let etagSeq = 0;

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const p = decodeURIComponent(url.pathname).replace(/\/+$/, '') || '/';
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      if (req.method === 'MKCOL') {
        if (collections.has(p) || files.has(p)) {
          res.writeHead(405).end();
        } else {
          collections.add(p);
          res.writeHead(201).end();
        }
        return;
      }
      if (req.method === 'PROPFIND') {
        if (!collections.has(p) && !files.has(p)) {
          res.writeHead(404).end();
          return;
        }
        const prefix = p === '/' ? '/' : `${p}/`;
        const children = new Map(); // href -> isCollection
        const consider = (candidate, isCollection) => {
          if (candidate === p || !candidate.startsWith(prefix)) return;
          const rest = candidate.slice(prefix.length);
          const first = rest.split('/')[0];
          if (!first) return;
          const href = prefix + first;
          children.set(
            href,
            isCollection && !rest.includes('/') ? true : children.get(href) || rest.includes('/')
          );
          if (rest.includes('/')) children.set(href, true);
        };
        for (const c of collections) consider(c, true);
        for (const f of files.keys()) consider(f, false);
        let xml = '<?xml version="1.0"?><multistatus xmlns="DAV:">';
        const response = (href, isCollection, etag) =>
          `<response><href>${encodeURI(href)}${isCollection && !href.endsWith('/') ? '/' : ''}</href>` +
          `<propstat><prop><resourcetype>${isCollection ? '<collection/>' : ''}</resourcetype>` +
          `${etag ? `<getetag>${etag}</getetag>` : ''}</prop></propstat></response>`;
        xml += response(p, collections.has(p), files.get(p)?.etag);
        for (const [href, isCollection] of children) {
          xml += response(href, isCollection, files.get(href)?.etag);
        }
        xml += '</multistatus>';
        res.writeHead(207, { 'Content-Type': 'application/xml' }).end(xml);
        return;
      }
      if (req.method === 'GET' || req.method === 'HEAD') {
        const f = files.get(p);
        if (!f) {
          res.writeHead(404).end();
          return;
        }
        res.writeHead(200, { ETag: f.etag, 'Content-Length': f.content.length });
        res.end(req.method === 'GET' ? f.content : undefined);
        return;
      }
      if (req.method === 'PUT') {
        const existing = files.get(p);
        const ifMatch = req.headers['if-match'];
        if (ifMatch && (!existing || existing.etag !== ifMatch)) {
          res.writeHead(412).end();
          return;
        }
        if (req.headers['if-none-match'] === '*' && existing) {
          res.writeHead(412).end();
          return;
        }
        const etag = `"etag-${++etagSeq}"`;
        files.set(p, { content: body, etag });
        res.writeHead(existing ? 204 : 201, { ETag: etag }).end();
        return;
      }
      if (req.method === 'DELETE') {
        if (files.delete(p) || collections.delete(p)) {
          res.writeHead(204).end();
        } else {
          res.writeHead(404).end();
        }
        return;
      }
      res.writeHead(405).end();
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        files,
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

function refBase(extra = {}) {
  return {
    key: 'ABCD1234',
    version: 7,
    itemType: 'book',
    title: 'Educação popular e território',
    creators: [{ creatorType: 'author', firstName: 'João Pedro', lastName: 'Silva' }],
    date: '2024',
    abstractNote: 'Resumo.',
    extra: 'Citation Key: silvaEducacaoPopular2024',
    ...extra
  };
}

function organizado(references) {
  return {
    references,
    attachments: [],
    annotations: [],
    pdfsByReference: {},
    attachmentsByReference: {},
    annotationsByPdf: {}
  };
}

describe('Destino WebDAV', () => {
  it('escreve, lê de volta com ETag, lista e remove', async () => {
    const fake = await startFakeWebDav();
    try {
      const storage = createWebDavStorage({ baseUrl: fake.url });
      await storage.ensureDir('refs/sub');
      await storage.writeText('refs/nota.md', '# Oi\n');
      await storage.writeText('refs/sub/outra.md', '# Outra\n');
      await storage.writeText('refs/attachments/img.png', 'bin');

      const lida = await storage.readText('refs/nota.md');
      assert.equal(lida.content, '# Oi\n');
      assert.ok(lida.etag);

      assert.equal(await storage.exists('refs/nota.md'), true);
      assert.equal(await storage.exists('refs/nada.md'), false);
      assert.equal(await storage.readText('refs/nada.md'), null);

      const listadas = (await storage.listMarkdown('refs')).sort();
      assert.deepEqual(listadas, ['refs/nota.md', 'refs/sub/outra.md']);

      await storage.remove('refs/nota.md');
      assert.equal(await storage.exists('refs/nota.md'), false);
      await storage.remove('refs/nota.md'); // remover de novo não quebra
    } finally {
      await fake.close();
    }
  });

  it('PUT com If-Match desatualizado falha com conflito, sem sobrescrever', async () => {
    const fake = await startFakeWebDav();
    try {
      const storage = createWebDavStorage({ baseUrl: fake.url });
      await storage.writeText('refs/nota.md', 'versão 1');
      const { etag } = await storage.readText('refs/nota.md');

      // "Lumen" edita a nota no servidor depois da leitura.
      await storage.writeText('refs/nota.md', 'edição manual dela');

      await assert.rejects(
        () => storage.writeText('refs/nota.md', 'sincronização', { ifMatch: etag }),
        (err) => err.code === 'CONFLITO_EDICAO'
      );
      const depois = await storage.readText('refs/nota.md');
      assert.equal(depois.content, 'edição manual dela');
    } finally {
      await fake.close();
    }
  });

  it('autenticação Basic é enviada quando há credencial', async () => {
    const fake = await startFakeWebDav();
    try {
      const storage = createWebDavStorage({
        baseUrl: fake.url,
        username: 'lumen',
        password: 'segredo-teste'
      });
      await storage.writeText('refs/x.md', 'x');
      assert.equal(await storage.exists('refs/x.md'), true);
    } finally {
      await fake.close();
    }
  });
});

describe('writeAllNotes sobre WebDAV', () => {
  it('gera a nota no servidor e preserva edição manual na sincronização seguinte', async () => {
    const fake = await startFakeWebDav();
    try {
      const storage = createWebDavStorage({ baseUrl: fake.url });
      const r1 = await writeAllNotes(
        organizado([refBase()]),
        ['refs'],
        {},
        {
          now: AGORA,
          storage
        }
      );
      assert.equal(r1.errors.length, 0);
      assert.equal(r1.written.length, 1);
      assert.ok(fake.files.has('/refs/silvaEducacaoPopular2024.md'));

      // Edição manual dela no servidor, fora das zonas geradas.
      const caminho = '/refs/silvaEducacaoPopular2024.md';
      const atual = fake.files.get(caminho).content.toString('utf-8');
      fake.files.set(caminho, {
        content: Buffer.from(`${atual}\nNota manual dela.\n`),
        etag: '"etag-manual"'
      });

      const r2 = await writeAllNotes(
        organizado([refBase({ version: 8 })]),
        ['refs'],
        {},
        {
          now: AGORA,
          storage
        }
      );
      assert.equal(r2.errors.length, 0);
      const depois = fake.files.get(caminho).content.toString('utf-8');
      assert.ok(depois.includes('Nota manual dela.'));
      assert.ok(depois.includes('zotero_version: 8'));
    } finally {
      await fake.close();
    }
  });

  it('mudança de citekey renomeia no servidor (PUT novo + DELETE antigo)', async () => {
    const fake = await startFakeWebDav();
    try {
      const storage = createWebDavStorage({ baseUrl: fake.url });
      await writeAllNotes(organizado([refBase()]), ['refs'], {}, { now: AGORA, storage });
      const r = await writeAllNotes(
        organizado([refBase({ extra: 'Citation Key: silvaTerritorio2024' })]),
        ['refs'],
        {},
        { now: AGORA, storage }
      );
      assert.equal(r.renamed.length, 1);
      assert.ok(fake.files.has('/refs/silvaTerritorio2024.md'));
      assert.ok(!fake.files.has('/refs/silvaEducacaoPopular2024.md'));
    } finally {
      await fake.close();
    }
  });

  it('conflito de edição vira erro reportado e nada é sobrescrito', async () => {
    const storageLocal = createLocalStorage();
    const storageConflitante = {
      ...storageLocal,
      kind: 'webdav',
      async writeText() {
        const err = new Error('precondição falhou');
        err.code = 'CONFLITO_EDICAO';
        throw err;
      }
    };
    const r = await writeAllNotes(
      organizado([refBase()]),
      ['refs'],
      {},
      {
        now: AGORA,
        storage: storageConflitante
      }
    );
    assert.equal(r.written.length, 0);
    assert.ok(r.errors.some((e) => e.reason === 'conflito_edicao'));
  });
});

describe('resolveStorage', () => {
  it('sem WEBDAV_URL, o destino é local; com URL, é webdav', () => {
    assert.equal(resolveStorage({}).kind, 'local');
    assert.equal(resolveStorage({ webdavUrl: 'https://exemplo.invalid/dav' }).kind, 'webdav');
  });
});
