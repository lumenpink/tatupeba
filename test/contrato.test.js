import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { writeAllNotes } from '../src/markdown.js';

const AGORA = new Date('2026-12-13T16:00:00Z');

function organizado(references, annotationsByPdf = {}, pdfsByReference = {}) {
  return {
    references,
    attachments: [],
    annotations: [],
    pdfsByReference,
    attachmentsByReference: pdfsByReference,
    annotationsByPdf
  };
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

async function comDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tatupeba-contrato-'));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

describe('Contrato de referências v1 — sincronização', () => {
  it('gera nota {citekey}.md e reporta item sem citekey sem inventar chave', async () => {
    await comDir(async (dir) => {
      const semChave = refBase({ key: 'SEMCHAVE', extra: '' });
      const resultado = await writeAllNotes(
        organizado([refBase(), semChave]),
        dir,
        {},
        {
          now: AGORA
        }
      );
      assert.equal(resultado.written.length, 1);
      assert.equal(resultado.errors.length, 1);
      assert.equal(resultado.errors[0].reason, 'sem_citekey');
      const arquivos = await fs.readdir(dir);
      assert.deepEqual(arquivos, ['silvaEducacaoPopular2024.md']);
    });
  });

  it('preserva edição manual fora das zonas e campo desconhecido do FM', async () => {
    await comDir(async (dir) => {
      await writeAllNotes(organizado([refBase()]), dir, {}, { now: AGORA });
      const caminho = path.join(dir, 'silvaEducacaoPopular2024.md');
      let conteudo = await fs.readFile(caminho, 'utf-8');
      conteudo = conteudo.replace(
        'modified:',
        'maturidade: broto\nmeu_campo:\n  aninhado: sim\nmodified:'
      );
      conteudo += '\nAnotação minha, intocável.\n';
      await fs.writeFile(caminho, conteudo, 'utf-8');

      const atualizada = refBase({ version: 8, abstractNote: 'Resumo novo.' });
      const resultado = await writeAllNotes(organizado([atualizada]), dir, {}, { now: AGORA });
      assert.equal(resultado.errors.length, 0);
      const depois = await fs.readFile(caminho, 'utf-8');
      assert.ok(depois.includes('maturidade: broto'));
      assert.ok(depois.includes('meu_campo:\n  aninhado: sim'));
      assert.ok(depois.includes('Anotação minha, intocável.'));
      assert.ok(depois.includes('Resumo novo.'));
      assert.ok(depois.includes('zotero_version: 8'));
    });
  });

  it('extrato removido na origem vira bloco marcado, nunca some', async () => {
    await comDir(async (dir) => {
      const pdfs = { ABCD1234: [{ key: 'PDF1' }] };
      const comExtrato = {
        PDF1: [
          {
            key: 'ANN1',
            annotationType: 'highlight',
            annotationText: 'Texto citado.',
            annotationPageLabel: '42',
            annotationPosition: { pageIndex: 41 }
          }
        ]
      };
      await writeAllNotes(organizado([refBase()], comExtrato, pdfs), dir, {}, { now: AGORA });
      const resultado = await writeAllNotes(
        organizado([refBase()], {}, pdfs),
        dir,
        {},
        {
          now: AGORA
        }
      );
      assert.equal(resultado.errors.length, 0);
      const conteudo = await fs.readFile(path.join(dir, 'silvaEducacaoPopular2024.md'), 'utf-8');
      assert.ok(
        conteudo.includes('> [!warning]+ Extrato removido no Zotero em 2026-12-13 · p. 42')
      );
      assert.ok(conteudo.includes('> Texto citado.'));
      assert.ok(conteudo.includes('^extrato-ANN1'));

      // Segunda sincronização não muda a data da marca.
      await writeAllNotes(
        organizado([refBase()], {}, pdfs),
        dir,
        {},
        {
          now: new Date('2027-01-01T00:00:00Z')
        }
      );
      const depois = await fs.readFile(path.join(dir, 'silvaEducacaoPopular2024.md'), 'utf-8');
      assert.ok(depois.includes('Extrato removido no Zotero em 2026-12-13'));
    });
  });

  it('mudança de citekey renomeia pela zotero_key e registra alias', async () => {
    await comDir(async (dir) => {
      await writeAllNotes(organizado([refBase()]), dir, {}, { now: AGORA });
      const renomeada = refBase({ extra: 'Citation Key: silvaTerritorio2024' });
      const resultado = await writeAllNotes(organizado([renomeada]), dir, {}, { now: AGORA });
      assert.equal(resultado.renamed.length, 1);
      const arquivos = await fs.readdir(dir);
      assert.deepEqual(arquivos, ['silvaTerritorio2024.md']);
      const conteudo = await fs.readFile(path.join(dir, 'silvaTerritorio2024.md'), 'utf-8');
      assert.ok(conteudo.includes('citekeys_anteriores:\n  - "silvaEducacaoPopular2024"'));
    });
  });

  it('migra nota legada com chave interna de 8 caracteres', async () => {
    await comDir(async (dir) => {
      await fs.writeFile(
        path.join(dir, 'ABCD1234.md'),
        '---\ntitle: "Educação popular e território"\ncitekey: ABCD1234\n---\n\n# Educação popular e território\n\nTexto legado da pessoa.\n',
        'utf-8'
      );
      const resultado = await writeAllNotes(organizado([refBase()]), dir, {}, { now: AGORA });
      assert.equal(resultado.errors.length, 0);
      assert.equal(resultado.renamed.length, 1);
      const arquivos = await fs.readdir(dir);
      assert.deepEqual(arquivos, ['silvaEducacaoPopular2024.md']);
      const conteudo = await fs.readFile(path.join(dir, 'silvaEducacaoPopular2024.md'), 'utf-8');
      assert.ok(conteudo.includes('citekeys_anteriores:\n  - "ABCD1234"'));
      assert.ok(conteudo.includes('Texto legado da pessoa.'));
      assert.ok(conteudo.includes('<!-- gerado:tatupeba:inicio id=extratos -->'));
    });
  });

  it('nota legada sem marcadores é adotada sem apagar conteúdo', async () => {
    await comDir(async (dir) => {
      await fs.writeFile(
        path.join(dir, 'silvaEducacaoPopular2024.md'),
        '---\ncitekey: silvaEducacaoPopular2024\nzotero_key: ABCD1234\n---\n\n# Meu título\n\nConteúdo manual antigo.\n',
        'utf-8'
      );
      await writeAllNotes(organizado([refBase()]), dir, {}, { now: AGORA });
      const conteudo = await fs.readFile(path.join(dir, 'silvaEducacaoPopular2024.md'), 'utf-8');
      assert.ok(conteudo.includes('# Meu título'));
      assert.ok(conteudo.includes('Conteúdo manual antigo.'));
      assert.ok(conteudo.includes('type: "reference"'));
      assert.ok(conteudo.includes('<!-- gerado:tatupeba:inicio id=resumo -->'));
    });
  });

  it('referência sumida do Zotero vira órfã marcada, nunca apagada', async () => {
    await comDir(async (dir) => {
      await writeAllNotes(organizado([refBase()]), dir, {}, { now: AGORA });
      const resultado = await writeAllNotes(organizado([]), dir, {}, { now: AGORA });
      assert.equal(resultado.orphans.length, 1);
      const conteudo = await fs.readFile(path.join(dir, 'silvaEducacaoPopular2024.md'), 'utf-8');
      assert.ok(conteudo.includes('zotero_orfa_desde: "2026-12-13"'));
      assert.ok(conteudo.includes('authors:\n  - family: "Silva"\n    given: "João Pedro"'));

      // Se volta ao Zotero, a marca sai.
      await writeAllNotes(organizado([refBase()]), dir, {}, { now: AGORA });
      const depois = await fs.readFile(path.join(dir, 'silvaEducacaoPopular2024.md'), 'utf-8');
      assert.ok(!depois.includes('zotero_orfa_desde'));
    });
  });

  it('citekey duplicada no Zotero é erro e nenhuma das duas é escrita', async () => {
    await comDir(async (dir) => {
      const outra = refBase({ key: 'WXYZ9876', title: 'Outra obra' });
      const resultado = await writeAllNotes(
        organizado([refBase(), outra]),
        dir,
        {},
        {
          now: AGORA
        }
      );
      assert.equal(resultado.written.length, 0);
      assert.equal(resultado.errors.length, 1);
      assert.equal(resultado.errors[0].reason, 'citekey_duplicada');
      assert.deepEqual(await fs.readdir(dir), []);
    });
  });

  it('localiza nota existente em diretório secundário da lista', async () => {
    await comDir(async (dir) => {
      const primario = path.join(dir, 'refs');
      const secundario = path.join(dir, 'autor');
      await fs.mkdir(primario);
      await fs.mkdir(secundario);
      await writeAllNotes(organizado([refBase()]), [secundario], {}, { now: AGORA });
      const resultado = await writeAllNotes(
        organizado([refBase({ version: 9 })]),
        [primario, secundario],
        {},
        { now: AGORA }
      );
      assert.equal(resultado.written.length, 1);
      assert.equal(
        resultado.written[0].filePath,
        path.join(secundario, 'silvaEducacaoPopular2024.md')
      );
      assert.deepEqual(await fs.readdir(primario), []);
    });
  });
});
