import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildReferenceFrontmatter,
  extractCitekey,
  formatAnnotations,
  formatAuthors,
  formatCollections,
  formatTags,
  generateLiteratureNote,
  getAnnotationSortKey,
  parseFrontmatter,
  renderInkSvg
} from '../src/markdown.js';

const AGORA = new Date('2026-12-13T16:00:00Z');

function referenciaBase() {
  return {
    key: 'ABCD1234',
    version: 42,
    itemType: 'book',
    title: 'Educação popular e território',
    creators: [
      { creatorType: 'author', firstName: 'João Pedro', lastName: 'Silva' },
      { creatorType: 'editor', firstName: 'Maria', lastName: 'Santos' },
      { creatorType: 'translator', name: 'Coletivo Tradutor' },
      { creatorType: 'contributor', firstName: 'Ana', lastName: 'Revisora' }
    ],
    date: '2024-03-01',
    publisher: 'Editora Exemplo',
    place: 'Florianópolis',
    ISBN: '978-85-000-0000-0',
    abstractNote: 'Resumo da obra.',
    collections: ['COL1'],
    tags: [{ tag: 'Educação Popular' }],
    extra: 'Citation Key: silvaEducacaoPopular2024\nTex.totPages: 210',
    campoDesconhecido: 'preservar'
  };
}

describe('Contrato de referências v1 — geração', () => {
  it('extrai citekey do Better BibTeX (nativo e campo extra)', () => {
    assert.equal(extractCitekey({ citationKey: 'latour2012' }), 'latour2012');
    assert.equal(
      extractCitekey({ extra: 'Citation Key: latour2012\nOutra coisa: 123' }),
      'latour2012'
    );
  });

  it('item sem citekey retorna null, nunca chave inventada', () => {
    const data = {
      key: '4H65RQTM',
      title: 'A relação da educação profissional',
      date: '2007-09-01',
      creators: [{ creatorType: 'author', firstName: 'Gaudêncio', lastName: 'Frigotto' }]
    };
    assert.equal(extractCitekey(data), null);
    assert.equal(extractCitekey({}), null);
    assert.throws(() => generateLiteratureNote(data), /sem citekey do Better BibTeX/);
  });

  it('autores estruturados por papel, com author_links derivado', () => {
    const { authors, editors, translators, outros, authorLinks } = formatAuthors(
      referenciaBase().creators
    );
    assert.deepEqual(authors, [{ family: 'Silva', given: 'João Pedro' }]);
    assert.deepEqual(editors, [{ family: 'Santos', given: 'Maria' }]);
    assert.deepEqual(translators, [{ literal: 'Coletivo Tradutor' }]);
    assert.deepEqual(outros, [{ family: 'Revisora', given: 'Ana', role: 'contributor' }]);
    assert.deepEqual(authorLinks, ['[[Silva, João Pedro]]', '[[Santos, Maria]]']);
  });

  it('frontmatter completo do contrato, desconhecido vai para zotero_extra', () => {
    const fm = buildReferenceFrontmatter(referenciaBase(), {
      collectionsMap: { COL1: 'Pesquisa/Educação' },
      attachments: [{ key: 'WXYZ9876', filename: 'silva2024.pdf', contentType: 'application/pdf' }],
      now: AGORA
    });
    assert.equal(fm.type, 'reference');
    assert.equal(fm.referencia_contrato, 1);
    assert.equal(fm.citekey, 'silvaEducacaoPopular2024');
    assert.equal(fm.zotero_key, 'ABCD1234');
    assert.equal(fm.zotero_version, 42);
    assert.equal(fm.year, 2024);
    assert.equal(fm.item_type, 'book');
    assert.equal(fm.isbn, '978-85-000-0000-0');
    assert.deepEqual(fm.collections, ['Pesquisa/Educação']);
    assert.deepEqual(fm.tags, ['referencia_zotero', 'Educação Popular']);
    assert.deepEqual(fm.attachments, [
      { zotero_key: 'WXYZ9876', filename: 'silva2024.pdf', content_type: 'application/pdf' }
    ]);
    assert.equal(fm.modified, '2026-12-13T16:00:00.000Z');
    assert.equal(fm.zotero_extra.campoDesconhecido, 'preservar');
    assert.equal(fm.zotero_extra.extra, 'Tex.totPages: 210');
    assert.deepEqual(fm.zotero_extra.creators, [
      { family: 'Revisora', given: 'Ana', role: 'contributor' }
    ]);
  });

  it('campo vazio é omitido, nunca emitido em branco', () => {
    const fm = buildReferenceFrontmatter(
      { key: 'K1', version: 1, itemType: 'book', title: 'X', extra: 'Citation Key: x2024' },
      { now: AGORA }
    );
    assert.ok(!('authors' in fm));
    assert.ok(!('year' in fm));
    assert.ok(!('publisher' in fm));
    assert.ok(!('zotero_extra' in fm));
  });

  it('tags preservam o nome do Zotero e somam referencia_zotero', () => {
    assert.deepEqual(formatTags([{ tag: 'Educação Popular' }, { tag: 'referencia_zotero' }]), [
      'referencia_zotero',
      'Educação Popular'
    ]);
    assert.deepEqual(formatTags(null), ['referencia_zotero']);
  });

  it('coleções viram caminhos Pai/Filho', () => {
    assert.deepEqual(formatCollections(['COL1', 'COL2'], { COL1: 'Educação' }), [
      'Educação',
      'COL2'
    ]);
  });

  it('nota nova segue o exemplo do contrato, com zonas geradas', () => {
    const note = generateLiteratureNote(
      referenciaBase(),
      [{ key: 'WXYZ9876', filename: 'silva2024.pdf', contentType: 'application/pdf' }],
      {
        WXYZ9876: [
          {
            key: 'EFGH5678',
            annotationType: 'highlight',
            annotationText: 'O território não é cenário da prática educativa, é parte dela.',
            annotationComment: 'Ligar com o capítulo 2.',
            annotationPageLabel: '42',
            annotationColor: '#ffd400',
            annotationPosition: { pageIndex: 42 }
          }
        ]
      },
      { COL1: 'Pesquisa/Educação' },
      { now: AGORA }
    );
    assert.ok(note.startsWith('---\ntype: "reference"\nreferencia_contrato: 1\n'));
    assert.ok(note.includes('citekey: "silvaEducacaoPopular2024"'));
    assert.ok(note.includes('authors:\n  - family: "Silva"\n    given: "João Pedro"'));
    assert.ok(note.includes('author_links:\n  - "[[Silva, João Pedro]]"'));
    assert.ok(note.includes('<!-- gerado:tatupeba:inicio id=resumo -->'));
    assert.ok(note.includes('<!-- gerado:tatupeba:inicio id=extratos -->'));
    assert.ok(
      note.includes(
        '> [!quote]+ Extrato · p. 42 · cor: amarelo · [abrir no PDF](zotero://open-pdf/library/items/WXYZ9876?page=43)'
      )
    );
    assert.ok(note.includes('> O território não é cenário'));
    assert.ok(note.includes('>\n> Ligar com o capítulo 2.'));
    assert.ok(note.includes('\n^extrato-EFGH5678\n'));
    assert.ok(note.includes('## Minhas notas'));
    assert.ok(!note.includes('.bib'));
  });

  it('extrato multilinha, underline, text e note entram no mesmo bloco ancorado', () => {
    const formatted = formatAnnotations(
      [{ key: 'PDF1' }],
      {
        PDF1: [
          {
            key: 'ANN1',
            annotationType: 'underline',
            annotationText: 'linha um\nlinha dois',
            annotationPageLabel: 'xii',
            annotationPosition: { pageIndex: 11 }
          },
          {
            key: 'ANN2',
            annotationType: 'note',
            annotationComment: 'só comentário',
            annotationPosition: { pageIndex: 12 }
          }
        ]
      },
      { now: AGORA }
    );
    assert.ok(
      formatted.includes(
        '> [!quote]+ Extrato · p. xii · [abrir no PDF](zotero://open-pdf/library/items/PDF1?page=12)'
      )
    );
    assert.ok(formatted.includes('> linha um\n> linha dois'));
    assert.ok(formatted.includes('^extrato-ANN1'));
    assert.ok(formatted.includes('> só comentário'));
    assert.ok(formatted.includes('^extrato-ANN2'));
  });

  it('extrato sem página não inventa rótulo nem página no link', () => {
    const formatted = formatAnnotations(
      [{ key: 'PDF1' }],
      { PDF1: [{ key: 'ANN1', annotationType: 'highlight', annotationText: 'texto' }] },
      { now: AGORA }
    );
    assert.ok(
      formatted.includes(
        '> [!quote]+ Extrato · [abrir no PDF](zotero://open-pdf/library/items/PDF1)'
      )
    );
  });

  it('parseFrontmatter preserva campo desconhecido e lê listas', () => {
    const { values, body } = parseFrontmatter(
      '---\ncitekey: "abc2024"\ncitekeys_anteriores:\n  - "velha2020"\nmeu_campo: valor\n---\n\n# Título\n'
    );
    assert.equal(values.citekey, 'abc2024');
    assert.deepEqual(values.citekeys_anteriores, ['velha2020']);
    assert.equal(values.meu_campo, 'valor');
    assert.ok(body.includes('# Título'));
  });

  it('renderiza tracos ink como elemento SVG vetorial', () => {
    const ann = {
      annotationType: 'ink',
      annotationColor: '#ff2200',
      annotationPosition: {
        paths: [
          [
            [10, 20],
            [30, 40],
            [50, 60]
          ],
          [
            [100, 100],
            [120, 130]
          ]
        ]
      }
    };
    const svg = renderInkSvg(ann);
    assert.ok(svg.includes('<svg'));
    assert.ok(svg.includes('stroke="#ff2200"'));
    assert.ok(svg.includes('d="M 10 130 L 30 110 L 50 90"'));
    assert.ok(svg.includes('d="M 100 50 L 120 20"'));
  });

  it('renderiza tracos ink com array linear de coordenadas (padrao real Zotero)', () => {
    const ann = {
      annotationType: 'ink',
      annotationColor: '#ff6666',
      annotationPosition: {
        paths: [[192.364, 208.835, 193.606, 208.695, 194.816, 208.6]]
      }
    };
    const svg = renderInkSvg(ann);
    assert.ok(svg.includes('<svg'));
    assert.ok(svg.includes('stroke="#ff6666"'));
    assert.ok(svg.includes('d="M 192.364 208.6 L 193.606 208.74 L 194.816 208.835"'));
  });

  it('retorna string vazia para ink com json corrompido ou sem caminhos', () => {
    assert.equal(renderInkSvg({ annotationPosition: '{invalido' }), '');
    assert.equal(renderInkSvg({ annotationPosition: { paths: [] } }), '');
    assert.equal(renderInkSvg({ annotationPosition: null }), '');
  });

  it('inclui desenho livre no formatAnnotations com callout e link do PDF', () => {
    const pdfs = [{ key: 'PDFKEY1' }];
    const annotationsByPdf = {
      PDFKEY1: [
        {
          annotationType: 'ink',
          annotationPageLabel: '15',
          annotationColor: '#0055ff',
          annotationPosition: {
            paths: [
              [
                [5, 5],
                [25, 25]
              ]
            ]
          }
        }
      ]
    };
    const formatted = formatAnnotations(pdfs, annotationsByPdf);
    assert.ok(formatted.includes('> [!quote]+ Extrato · p. 15 · cor: #0055ff'));
    assert.ok(formatted.includes('<svg'));
    assert.ok(formatted.includes('stroke="#0055ff"'));
    assert.ok(formatted.includes('zotero://open-pdf/library/items/PDFKEY1?page=15'));
  });

  it('formata imagem como callout padronizado com link do PDF e transclusao', () => {
    const pdfs = [{ key: 'PDFKEY1' }];
    const annotationsByPdf = {
      PDFKEY1: [
        {
          annotationType: 'image',
          annotationPageLabel: '8',
          imageRelativePath: 'attachments/VCUI8KDL.png'
        }
      ]
    };
    const formatted = formatAnnotations(pdfs, annotationsByPdf);
    assert.ok(
      formatted.includes(
        '> [!quote]+ Extrato · p. 8 · [abrir no PDF](zotero://open-pdf/library/items/PDFKEY1?page=8)'
      )
    );
    assert.ok(formatted.includes('> ![[attachments/VCUI8KDL.png]]'));
    assert.ok(!formatted.includes('*Legenda: Imagem'));
  });

  it('formata desenho livre via transclusao quando houver imageRelativePath', () => {
    const pdfs = [{ key: 'PDFKEY1' }];
    const annotationsByPdf = {
      PDFKEY1: [
        {
          key: 'RS2MP6LJ',
          annotationType: 'ink',
          annotationPageLabel: '138',
          imageRelativePath: 'attachments/RS2MP6LJ.svg'
        }
      ]
    };
    const formatted = formatAnnotations(pdfs, annotationsByPdf);
    assert.ok(
      formatted.includes(
        '> [!quote]+ Extrato · p. 138 · [abrir no PDF](zotero://open-pdf/library/items/PDFKEY1?page=138)'
      )
    );
    assert.ok(formatted.includes('> ![[attachments/RS2MP6LJ.svg]]'));
    assert.ok(!formatted.includes('<svg'));
  });

  it('inverte verticalmente coordenadas Y do ink para renderizar SVG desinvertido', () => {
    const ann = {
      annotationType: 'ink',
      annotationColor: '#2ea8e5',
      annotationPosition: {
        // y varia de 100 (base no PDF) a 300 (topo no PDF)
        paths: [[50, 100, 50, 300]]
      }
    };
    const svg = renderInkSvg(ann);
    // No SVG desinvertido:
    // O ponto original y=100 (base no PDF) deve se tornar y=300 (base no SVG)
    // O ponto original y=300 (topo no PDF) deve se tornar y=100 (topo no SVG)
    assert.ok(svg.includes('d="M 50 300 L 50 100"'));
  });

  it('ordena anotacoes por pageIndex crescente e topY decrescente no formatAnnotations', () => {
    const pdfs = [{ key: 'PDFKEY1' }];
    const annotationsByPdf = {
      PDFKEY1: [
        {
          key: 'ANN_P138_BOTTOM',
          annotationType: 'highlight',
          annotationText: 'Texto p138 baixo',
          annotationPageLabel: '138',
          annotationPosition: { pageIndex: 3, rects: [[10, 100, 50, 150]] } // topY = 150
        },
        {
          key: 'ANN_P139',
          annotationType: 'highlight',
          annotationText: 'Texto p139',
          annotationPageLabel: '139',
          annotationPosition: { pageIndex: 4, rects: [[10, 200, 50, 250]] }
        },
        {
          key: 'ANN_P138_TOP',
          annotationType: 'highlight',
          annotationText: 'Texto p138 topo',
          annotationPageLabel: '138',
          annotationPosition: { pageIndex: 3, rects: [[10, 400, 50, 450]] } // topY = 450
        },
        {
          key: 'ANN_P137',
          annotationType: 'highlight',
          annotationText: 'Texto p137',
          annotationPageLabel: '137',
          annotationPosition: { pageIndex: 2, rects: [[10, 100, 50, 150]] }
        }
      ]
    };

    const formatted = formatAnnotations(pdfs, annotationsByPdf);

    const idx137 = formatted.indexOf('Texto p137');
    const idx138Top = formatted.indexOf('Texto p138 topo');
    const idx138Bottom = formatted.indexOf('Texto p138 baixo');
    const idx139 = formatted.indexOf('Texto p139');

    // Ordem esperada: p.137 -> p.138 topo -> p.138 baixo -> p.139
    assert.ok(idx137 < idx138Top, 'p.137 deve vir antes de p.138 topo');
    assert.ok(idx138Top < idx138Bottom, 'p.138 topo deve vir antes de p.138 baixo');
    assert.ok(idx138Bottom < idx139, 'p.138 baixo deve vir antes de p.139');
  });

  describe('Mutantes de Ordenação e Desinversão', () => {
    it('detecta mutante se ordenação vertical for invertida (menor Y primeiro)', () => {
      const anns = [
        { key: 'A', annotationPosition: { pageIndex: 1, rects: [[0, 100, 10, 200]] } }, // topY = 200
        { key: 'B', annotationPosition: { pageIndex: 1, rects: [[0, 300, 10, 400]] } } // topY = 400
      ];
      // B deve vir antes de A pois 400 > 200
      const sorted = [...anns].sort((a, b) => {
        const kA = getAnnotationSortKey(a);
        const kB = getAnnotationSortKey(b);
        return kB.topY - kA.topY;
      });
      assert.equal(sorted[0].key, 'B');
      assert.equal(sorted[1].key, 'A');
    });

    it('garante que renderInkSvg reflete pontos ao redor de maxY + minY', () => {
      const ann = {
        annotationType: 'ink',
        annotationPosition: { paths: [[0, 50, 0, 150]] } // minY=50, maxY=150, sum=200
      };
      const svg = renderInkSvg(ann);
      // y=50 vira 150; y=150 vira 50
      assert.ok(svg.includes('d="M 0 150 L 0 50"'));
    });
  });
});
