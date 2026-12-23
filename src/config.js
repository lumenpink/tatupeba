import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return {};
  const content = fs.readFileSync(envPath, 'utf-8');
  const result = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

export function getConfig() {
  const localEnv = loadEnvFile(path.resolve(process.cwd(), '.env'));
  const userConfigPath = path.join(os.homedir(), '.config', 'tatupeba', 'config.json');
  let userConfig = {};
  if (fs.existsSync(userConfigPath)) {
    try {
      userConfig = JSON.parse(fs.readFileSync(userConfigPath, 'utf-8'));
    } catch {
      // Ignora erro de JSON malformado
    }
  }

  // API local do Zotero instalado (spec-16, #40): sem usuária/chave da Web
  // API — os campos ZOTERO_USER_ID/ZOTERO_API_KEY foram aposentados e nem
  // são lidos mais. A base é configurável só pra teste/diagnóstico.
  const zoteroLocalUrl =
    process.env.ZOTERO_LOCAL_URL ||
    localEnv.ZOTERO_LOCAL_URL ||
    userConfig.zoteroLocalUrl ||
    'http://127.0.0.1:23119/api';

  const homeDir = os.homedir();
  const obsidianRefsDir =
    process.env.OBSIDIAN_REFS_DIR ||
    localEnv.OBSIDIAN_REFS_DIR ||
    userConfig.obsidianRefsDir ||
    path.join(homeDir, 'obsidian', '03_referencia');

  const serverToken =
    process.env.TATUPEBA_TOKEN || localEnv.TATUPEBA_TOKEN || userConfig.serverToken || '';

  // Host de bind do servidor HTTP (spec-17, #44): padrao historico 0.0.0.0
  // (todas as interfaces); no obizero a virada usa HOST=127.0.0.1.
  const serverHost = process.env.HOST || localEnv.HOST || userConfig.serverHost || '0.0.0.0';

  const zoteroStorageDir =
    process.env.ZOTERO_STORAGE_DIR ||
    localEnv.ZOTERO_STORAGE_DIR ||
    userConfig.zoteroStorageDir ||
    '/zotero_storage';

  // Diretórios de referências: lista configurável (contrato, seção 3.1).
  // O primeiro é o destino de notas novas; os demais são varridos para
  // localizar notas existentes pela zotero_key.
  const refsDirsBruto =
    process.env.REFERENCES_DIRS ||
    localEnv.REFERENCES_DIRS ||
    process.env.OBSIDIAN_REFS_DIRS ||
    localEnv.OBSIDIAN_REFS_DIRS ||
    '';
  const referencesDirs = (
    Array.isArray(userConfig.referencesDirs) && userConfig.referencesDirs.length > 0
      ? userConfig.referencesDirs
      : refsDirsBruto
        ? refsDirsBruto.split(path.delimiter)
        : [obsidianRefsDir]
  )
    .map((d) => String(d).trim())
    .filter(Boolean);

  // Destino WebDAV genérico (#23): liga quando WEBDAV_URL está definido.
  // Com ele ativo, referencesDirs são caminhos no servidor, relativos à
  // URL base. Credencial nunca é registrada em log.
  const webdavUrl = process.env.WEBDAV_URL || localEnv.WEBDAV_URL || userConfig.webdavUrl || '';
  const webdavUsername =
    process.env.WEBDAV_USERNAME || localEnv.WEBDAV_USERNAME || userConfig.webdavUsername || '';
  const webdavPassword =
    process.env.WEBDAV_PASSWORD || localEnv.WEBDAV_PASSWORD || userConfig.webdavPassword || '';

  return {
    zoteroLocalUrl,
    serverToken,
    serverHost,
    obsidianRefsDir: referencesDirs[0],
    referencesDirs,
    zoteroStorageDir,
    webdavUrl,
    webdavUsername,
    webdavPassword,
    apiVersion: '3'
  };
}
