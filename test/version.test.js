import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FALLBACK_VERSION, readCanonicalVersion } from '../src/version.js';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const binPath = join(repoRoot, 'bin', 'tatupeba.js');
const versaoCanonica = readFileSync(join(repoRoot, 'VERSION'), 'utf8').trim();

function runCli(args) {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      [binPath, ...args],
      { timeout: 15000 },
      (error, stdout, stderr) => {
        if (error && typeof error.code !== 'number') return reject(error);
        resolve({ code: error ? error.code : 0, stdout, stderr });
      }
    );
  });
}

describe('readCanonicalVersion', () => {
  it('lê e limpa o conteúdo do arquivo VERSION', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tatupeba-version-'));
    try {
      writeFileSync(join(dir, 'VERSION'), '  1.2.3\n');
      assert.equal(readCanonicalVersion(dir), '1.2.3');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('retorna null quando o arquivo não existe, sem lançar', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tatupeba-version-'));
    try {
      assert.equal(readCanonicalVersion(dir), null);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('lê a versão canônica real do repo', () => {
    assert.equal(readCanonicalVersion(), versaoCanonica);
  });

  it('expõe um fallback seguro não vazio', () => {
    assert.equal(typeof FALLBACK_VERSION, 'string');
    assert.ok(FALLBACK_VERSION.length > 0);
  });
});

describe('CLI --version', () => {
  for (const flag of ['--version', '-v', 'version']) {
    it(`${flag} imprime exatamente a versão canônica e sai 0`, async () => {
      const { code, stdout } = await runCli([flag]);
      assert.equal(code, 0);
      assert.equal(stdout.trim(), versaoCanonica);
    });
  }

  it('--version não imprime o banner de sincronização', async () => {
    const { stdout } = await runCli(['--version']);
    assert.ok(!stdout.includes('Iniciando sincronização'));
    assert.ok(!stdout.includes('Uso:'));
  });
});
