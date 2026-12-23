import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { getConfig } from '../src/config.js';
import { startServer } from '../src/server.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function externalAddress() {
  for (const infos of Object.values(networkInterfaces())) {
    for (const info of infos || []) {
      if (info.family === 'IPv4' && !info.internal) return info.address;
    }
  }
  return null;
}

// http.request direto, sem fetch: nao passa pelo proxy do ambiente
// (NODE_USE_ENV_PROXY) nem segura socket em keep-alive.
function getStatus(base) {
  return new Promise((resolve, reject) => {
    const req = http.get(`${base}/status`, { agent: false, timeout: 5000 }, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

async function assertServes(base) {
  const { status, body } = await getStatus(base);
  assert.equal(status, 200);
  assert.equal(JSON.parse(body).app, 'tatupeba');
}

describe('bind do servidor HTTP (#44, spec-17)', () => {
  const servers = [];
  const children = [];
  const savedHost = process.env.HOST;

  afterEach(async () => {
    if (savedHost === undefined)
      process.env.HOST = ''; // vazio = ausente na resolucao (falsy)
    else process.env.HOST = savedHost;
    while (children.length) children.pop().kill('SIGKILL');
    while (servers.length) {
      const server = servers.pop();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('config: sem HOST configurado, serverHost padrao e 0.0.0.0', () => {
    process.env.HOST = '';
    assert.equal(getConfig().serverHost, '0.0.0.0');
  });

  it('config: HOST do ambiente vira serverHost', () => {
    process.env.HOST = '127.0.0.1';
    assert.equal(getConfig().serverHost, '127.0.0.1');
  });

  it('bind explicito em 127.0.0.1 responde so no local', async (t) => {
    const ext = externalAddress();
    if (!ext) return t.skip('sem interface externa nesta maquina');
    const server = startServer({ port: 3981, host: '127.0.0.1', silent: true });
    servers.push(server);
    await new Promise((resolve) => server.once('listening', resolve));
    assert.equal(server.address().address, '127.0.0.1');
    await assertServes('http://127.0.0.1:3981');
    await assert.rejects(getStatus(`http://${ext}:3981`));
  });

  it('HOST=127.0.0.1 no ambiente amarra o servidor sem opcao explicita', async (t) => {
    const ext = externalAddress();
    if (!ext) return t.skip('sem interface externa nesta maquina');
    process.env.HOST = '127.0.0.1';
    const server = startServer({ port: 3982, silent: true });
    servers.push(server);
    await new Promise((resolve) => server.once('listening', resolve));
    assert.equal(server.address().address, '127.0.0.1');
    await assertServes('http://127.0.0.1:3982');
    await assert.rejects(getStatus(`http://${ext}:3982`));
  });

  it('sem nenhuma opcao, o default segue amarrado em 0.0.0.0 (todas as interfaces)', async () => {
    process.env.HOST = '';
    const server = startServer({ port: 3983, silent: true });
    servers.push(server);
    await new Promise((resolve) => server.once('listening', resolve));
    // O endereco amarrado e a prova portatil do default: 0.0.0.0 escuta em
    // todas as interfaces. (Conectar no proprio IP externo nao serve de
    // prova: ambientes com netns/hairpin resetam ate com bind aberto.)
    assert.equal(server.address().address, '0.0.0.0');
    await assertServes('http://127.0.0.1:3983');
  });

  it('CLI: --host 127.0.0.1 no serve responde so no local', async (t) => {
    const ext = externalAddress();
    if (!ext) return t.skip('sem interface externa nesta maquina');
    const childEnv = { ...process.env, HOST: '' };
    const child = spawn(
      process.execPath,
      ['bin/tatupeba.js', 'serve', '--host', '127.0.0.1', '--port', '3984'],
      { cwd: repoRoot, env: childEnv }
    );
    children.push(child);
    let banner = '';
    child.stdout.on('data', (chunk) => {
      banner += chunk;
    });
    let up = false;
    for (let i = 0; i < 50 && !up; i++) {
      try {
        await assertServes('http://127.0.0.1:3984');
        up = true;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    assert.ok(up, 'servidor da CLI nao subiu em 127.0.0.1:3984');
    // O banner de subida imprime o host realmente amarrado: e ele que prova
    // que a flag chegou ao listen (a recusa pelo IP externo, sozinha, nao
    // discrimina em ambiente com hairpin resetado).
    assert.match(banner, /Escutando em http:\/\/127\.0\.0\.1:3984/);
    await assert.rejects(getStatus(`http://${ext}:3984`));
  });
});
