// Versão canônica do tatupeba: o arquivo VERSION na raiz do repo é a
// fonte única (dele a esteira deriva tags e artefatos). Nada de constante
// embutida nem leitura do package.json, que já divergiram no passado.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FALLBACK_VERSION = '0.0.0-dev';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

// Lê o conteúdo limpo do VERSION. Retorna null quando o arquivo não
// existe ou está vazio: quem chama decide o fallback, sem exceção.
export function readCanonicalVersion(baseDir = repoRoot) {
  try {
    const raw = readFileSync(join(baseDir, 'VERSION'), 'utf8').trim();
    return raw || null;
  } catch {
    return null;
  }
}
