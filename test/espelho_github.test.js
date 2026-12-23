import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

// Contrato da CI unica no GitHub (ticket #43; desenho fechado da
// fabrica em 2026-12-23) — ver docs/ci-e-espelho-github.md.
//
// Tudo roda no GitHub: checks, publish da imagem e notify; em casa e
// so entrega (Kombinat, sob despacho do Gossnab). O workflow da forja
// mantem checks, deploy-banca e version-bump, mas nao publica imagem.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

function canonico() {
  return readFileSync(join(repoRoot, '.forgejo/workflows/ci.yml'), 'utf8');
}

function espelho() {
  return readFileSync(join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
}

// Recorta o bloco de um job (da linha `  <job>:` ate o proximo job ou
// o fim do arquivo) pra assercoes por job.
function blocoJob(texto, job) {
  const linhas = texto.split('\n');
  const inicio = linhas.findIndex((l) => l === `  ${job}:`);
  assert.notEqual(inicio, -1, `job ${job} ausente no workflow`);
  let fim = linhas.length;
  for (let i = inicio + 1; i < linhas.length; i++) {
    if (/^  [a-z][a-z0-9-]*:\s*$/.test(linhas[i])) {
      fim = i;
      break;
    }
  }
  return linhas.slice(inicio, fim).join('\n');
}

describe('CI unica no GitHub (ticket #43)', () => {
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

  it('todos os jobs do espelho têm a guarda de server_url', () => {
    const texto = espelho();
    for (const job of ['test', 'publish-image', 'notify']) {
      const bloco = blocoJob(texto, job);
      const condicao = bloco.split('\n').find((l) => l.trim().startsWith('if:'));
      assert.ok(condicao, `job ${job} precisa de condição if:`);
      assert.ok(
        condicao.includes("github.server_url == 'https://github.com'"),
        `job ${job} precisa da guarda contra o fallback da Forgejo`
      );
    }
  });

  it('espelho registra o safe.directory pro git do contêiner', () => {
    assert.ok(
      espelho().includes('git config --global --add safe.directory "$GITHUB_WORKSPACE"'),
      'job em contêiner precisa registrar o safe.directory após o checkout'
    );
  });

  it('espelho contém os checks do job test canônico', () => {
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

  it('publish-image publica pro GHCR com a imagem derivada do repo', () => {
    const job = blocoJob(espelho(), 'publish-image');
    assert.ok(job.includes('needs: [test]'), 'publish-image depende do test verde');
    assert.ok(
      job.includes('ghcr.io/${{ github.repository }}'),
      'nome da imagem deriva de github.repository'
    );
    assert.ok(job.includes('packages: write'), 'publish-image pede packages: write');
    assert.ok(
      job.includes('secrets.GITHUB_TOKEN'),
      'login no GHCR usa o GITHUB_TOKEN do run'
    );
    assert.ok(job.includes('docker build'), 'publish-image builda a imagem');
    assert.ok(job.includes('docker push'), 'publish-image empurra a imagem');
    assert.ok(job.includes('VERSION'), 'tags derivam do VERSION do commit');
    assert.ok(job.includes(':latest'), 'publica também a tag latest');
    assert.ok(
      job.includes("github.ref == 'refs/heads/main'"),
      'publish-image só roda da main'
    );
    assert.ok(
      job.includes("startsWith(github.ref, 'refs/tags/v')"),
      'publish-image também roda de tag v*'
    );
  });

  it('notify avisa o Gossnab por OIDC, com o descritor da imagem', () => {
    const job = blocoJob(espelho(), 'notify');
    assert.ok(job.includes('needs: [test, publish-image]'), 'notify é a fase final');
    assert.ok(job.includes('id-token: write'), 'notify pede o token OIDC efêmero');
    assert.ok(job.includes('vars.GOSSNAB_URL'), 'endpoint vem de variável do repo');
    assert.ok(
      job.includes('vars.GOSSNAB_AUDIENCE'),
      'audiência vem de variável do repo'
    );
    const variaveis = job.match(/vars\.[A-Z_]+/g) || [];
    for (const variavel of variaveis) {
      assert.ok(
        ['vars.GOSSNAB_URL', 'vars.GOSSNAB_AUDIENCE'].includes(variavel),
        `variável fora do contrato no notify: ${variavel}`
      );
    }
    assert.ok(job.includes('ci_ready'), 'notify emite o evento ci_ready');
    assert.ok(
      job.includes('type: "image"'),
      'manifesto inclui o descritor da imagem publicada'
    );
    assert.ok(
      job.includes('needs.publish-image.outputs'),
      'descritor vem das saídas do publish-image'
    );
  });

  it('espelho não usa Docker Hub nem segredos nomeados', () => {
    const texto = espelho();
    for (const proibido of [
      'docker.io',
      'lumenpink/tatupeba',
      'DOCKERHUB',
      'DOCKER_PASSWORD',
      'deploy-banca',
      'build-and-deploy-docker',
      'cccp package upload',
      'bun build --compile'
    ]) {
      assert.ok(!texto.includes(proibido), `espelho não deve conter: ${proibido}`);
    }
    const segredos = texto.match(/secrets\.[A-Z_]+/g) || [];
    assert.ok(segredos.length > 0, 'espelho usa ao menos o GITHUB_TOKEN');
    for (const segredo of segredos) {
      assert.equal(segredo, 'secrets.GITHUB_TOKEN', `segredo nomeado proibido: ${segredo}`);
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

  it('canônico não publica imagem (publish é exclusivo do GitHub)', () => {
    const texto = canonico();
    for (const proibido of [
      'build-and-deploy-docker',
      'docker build',
      'docker push',
      'docker.io',
      'lumenpink/tatupeba',
      'DOCKERHUB'
    ]) {
      assert.ok(!texto.includes(proibido), `canônico não deve conter: ${proibido}`);
    }
  });

  it('canônico mantém deploy-banca e version-bump', () => {
    const texto = canonico();
    assert.ok(texto.includes('deploy-banca:'), 'deploy-banca fica na forja');
    assert.ok(texto.includes('cccp package upload'), 'publish da Banca segue via cccp');
    assert.ok(texto.includes('version-bump:'), 'version-bump fica na forja');
  });
});
