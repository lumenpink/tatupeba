import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

// Contrato do espelho de checks no GitHub (ticket #34, onda 2 da CI
// externa) — ver docs/ci-e-espelho-github.md.
//
// Trava a equivalência entre o workflow canônico
// (.forgejo/workflows/ci.yml) e o espelho (.github/workflows/ci.yml):
// o espelho contém só os checks do job `test`, na imagem hermética
// vinda do GHCR, com a guarda de server_url, sem segredos e sem
// nenhum passo de publicação.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

function canonico() {
  return readFileSync(join(repoRoot, '.forgejo/workflows/ci.yml'), 'utf8');
}

function espelho() {
  return readFileSync(join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
}

describe('espelho de checks no GitHub (ticket #34)', () => {
  it('espelho usa a imagem hermética do GHCR', () => {
    const texto = espelho();
    assert.ok(
      texto.includes('ghcr.io/lumenpink/gost-ci-cross:latest'),
      'espelho deve usar a imagem gost-ci-cross do GHCR'
    );
    assert.ok(
      !texto.includes('gambi.2lp.in/lumen/gost-ci-cross'),
      'espelho não deve apontar pro registro local da Gambi'
    );
  });

  it('canônico usa a imagem hermética do GHCR', () => {
    const texto = canonico();
    assert.ok(
      texto.includes('ghcr.io/lumenpink/gost-ci-cross:latest'),
      'workflow canônico deve ler a imagem gost-ci-cross do GHCR'
    );
    assert.ok(
      !texto.includes('gambi.2lp.in/lumen/gost-ci-cross'),
      'workflow canônico não deve apontar pro registro local da Gambi'
    );
  });

  it('espelho tem a guarda de server_url', () => {
    assert.ok(
      espelho().includes("if: github.server_url == 'https://github.com'"),
      'job do espelho precisa da guarda contra o fallback da Forgejo'
    );
  });

  it('espelho registra o safe.directory pro git do contêiner', () => {
    assert.ok(
      espelho().includes('git config --global --add safe.directory "$GITHUB_WORKSPACE"'),
      'job em contêiner precisa registrar o safe.directory após o checkout'
    );
  });

  it('espelho contém só os checks do job test canônico', () => {
    const texto = espelho();
    for (const comando of [
      'npm ci',
      'npx biome check .',
      'node --test',
      'bash test/audit_cd_workflow.sh'
    ]) {
      assert.ok(texto.includes(comando), `espelho sem o check: ${comando}`);
    }
  });

  it('espelho não publica nem usa segredos', () => {
    const texto = espelho();
    for (const proibido of [
      'secrets.',
      'deploy-banca',
      'build-and-deploy-docker',
      'docker push',
      'docker build',
      'cccp package upload',
      'bun build --compile'
    ]) {
      assert.ok(
        !texto.includes(proibido),
        `espelho não deve conter publicação/segredo: ${proibido}`
      );
    }
  });

  it('espelho não junta no_proxy e NO_PROXY no mesmo mapa env', () => {
    const texto = espelho();
    assert.ok(texto.includes('no_proxy:'), 'espelho deve manter o no_proxy minúsculo');
    assert.ok(
      !texto.includes('NO_PROXY:'),
      'GitHub rejeita o workflow com no_proxy e NO_PROXY no mesmo mapa env'
    );
  });
});
