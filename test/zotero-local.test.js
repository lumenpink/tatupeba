import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  ERR_ZOTERO_LOCAL_API_DISABLED,
  ERR_ZOTERO_LOCAL_HTTP,
  ERR_ZOTERO_LOCAL_OFFLINE,
  fetchAllCollections,
  fetchAllItems,
  syncAnnotationImages
} from '../src/zotero.js';

function fakeResponse({ status = 200, body = [], headers = {} } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : `HTTP ${status}`,
    headers: {
      get: (name) => headers[name.toLowerCase()] ?? null
    },
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body))
  };
}

describe('Zotero API local (#40)', () => {
  const fastConfig = { retryBaseDelayMs: 1 };

  it('fetchAllItems le de users/0 na base local, sem header de credencial', async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, options) => {
      calls.push({ url, options });
      return fakeResponse({ body: [{ data: { key: 'R1', itemType: 'book' } }] });
    };
    try {
      const items = await fetchAllItems({ ...fastConfig });
      assert.equal(items.length, 1);
      assert.equal(calls.length, 1);
      assert.ok(
        calls[0].url.startsWith('http://127.0.0.1:23119/api/users/0/items?'),
        `URL inesperada: ${calls[0].url}`
      );
      assert.equal(calls[0].options.headers.Authorization, undefined);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('fetchAllCollections le de users/0 na base local, sem header de credencial', async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, options) => {
      calls.push({ url, options });
      return fakeResponse({
        body: [{ data: { key: 'C1', name: 'Raiz', parentCollection: false } }]
      });
    };
    try {
      const map = await fetchAllCollections({ ...fastConfig });
      assert.equal(map.C1, 'Raiz');
      assert.ok(
        calls[0].url.startsWith('http://127.0.0.1:23119/api/users/0/collections?'),
        `URL inesperada: ${calls[0].url}`
      );
      assert.equal(calls[0].options.headers.Authorization, undefined);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('respeita ZOTERO_LOCAL_URL customizada na config', async () => {
    const originalFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url) => {
      calls.push(url);
      return fakeResponse({ body: [] });
    };
    try {
      await fetchAllItems({ ...fastConfig, zoteroLocalUrl: 'http://127.0.0.1:9999/api/' });
      assert.ok(calls[0].startsWith('http://127.0.0.1:9999/api/users/0/items?'));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('falha de conexao vira ERR_ZOTERO_LOCAL_OFFLINE', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new TypeError('fetch failed');
    };
    try {
      await assert.rejects(fetchAllItems({ ...fastConfig }), (err) => {
        assert.equal(err.code, ERR_ZOTERO_LOCAL_OFFLINE);
        return true;
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('HTTP 403 vira ERR_ZOTERO_LOCAL_API_DISABLED, sem retry', async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      return fakeResponse({ status: 403, body: 'Local API is not enabled' });
    };
    try {
      await assert.rejects(fetchAllItems({ ...fastConfig }), (err) => {
        assert.equal(err.code, ERR_ZOTERO_LOCAL_API_DISABLED);
        return true;
      });
      assert.equal(calls, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('HTTP 500 persistente vira ERR_ZOTERO_LOCAL_HTTP', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => fakeResponse({ status: 500, body: 'boom' });
    try {
      await assert.rejects(fetchAllCollections({ ...fastConfig }), (err) => {
        assert.equal(err.code, ERR_ZOTERO_LOCAL_HTTP);
        return true;
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('Zotero API local (#40): imagens de anotacao', () => {
  it('syncAnnotationImages nao chama fetch quando a imagem nao esta em cache nem no storage', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tatupeba-img-test-'));
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls++;
      throw new Error('fetch nao deveria ser chamado');
    };
    try {
      const annotations = [{ key: 'IMG2', annotationType: 'image', parentItem: 'ATT9' }];
      await syncAnnotationImages(annotations, { obsidianRefsDir: tmpDir });
      assert.equal(annotations[0].imageRelativePath, undefined);
      assert.equal(fetchCalls, 0);
    } finally {
      globalThis.fetch = originalFetch;
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

});
