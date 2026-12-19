import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const script = join(repoRoot, 'scripts', 'check-package-version.sh');
const workflow = readFileSync(join(repoRoot, '.forgejo', 'workflows', 'ci.yml'), 'utf8');
const versaoCanonica = readFileSync(join(repoRoot, 'VERSION'), 'utf8').trim();

function runCheck(files) {
  const dir = mkdtempSync(join(tmpdir(), 'tatupeba-pkgcheck-'));
  try {
    for (const name of files) writeFileSync(join(dir, name), 'x');
    return spawnSync('bash', [script, dir], { encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('check-package-version.sh (gost#87 ponto 4)', () => {
  it('aceita pacotes carimbados com exatamente o VERSION do commit', () => {
    const r = runCheck([
      `tatupeba-${versaoCanonica}-linux-amd64`,
      `tatupeba-${versaoCanonica}-linux-arm64.tar.gz`,
      `tatupeba-${versaoCanonica}-windows-amd64.zip`
    ]);
    assert.equal(r.status, 0, r.stderr);
  });

  it('falha com pacote de versao divergente (sufixo composto)', () => {
    const r = runCheck([`tatupeba-${versaoCanonica}-dev.20261214.9b6c869-linux-amd64`]);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /ERR_PACKAGE_VERSION_DIVERGE/);
  });

  it('falha com diretorio de pacotes vazio', () => {
    const r = runCheck([]);
    assert.notEqual(r.status, 0);
  });
});

describe('workflow canonico — carimbo unico e bump (gost#87)', () => {
  it('nao acrescenta sufixo -dev.<data>.<sha> a versao publicada', () => {
    assert.ok(!workflow.includes('-dev.${DATE_TAG}'), 'sufixo composto ainda presente');
    assert.ok(!/NIGHTLY_VER/.test(workflow), 'versao nightly composta ainda presente');
  });

  it('publica com a versao lida do VERSION do commit', () => {
    assert.match(workflow, /version=\$\{RAW_VER\}/);
  });

  it('roda o check de pacotes antes de publicar', () => {
    const checkIdx = workflow.indexOf('check-package-version.sh');
    const publishIdx = workflow.indexOf('cccp package upload');
    assert.ok(checkIdx > -1, 'passo de check ausente');
    assert.ok(publishIdx > -1 && checkIdx < publishIdx, 'check deve preceder a publicacao');
  });

  it('tem job de bump pos-merge pela regra do cccp com guarda anti-laco', () => {
    assert.match(workflow, /version-bump:/);
    assert.match(workflow, /cccp gen-version -f dev -w/);
    assert.match(workflow, /\[skip ci\]/);
    assert.match(workflow, /ERR_BUMP_PUSH/);
  });

  it('pacote local de prova: script existe e e executavel', () => {
    const out = execFileSync('bash', ['-c', `test -x "${script}" && echo ok`], {
      encoding: 'utf8'
    });
    assert.equal(out.trim(), 'ok');
  });
});
