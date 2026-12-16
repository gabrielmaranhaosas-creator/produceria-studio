// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
// @ts-expect-error módulo do Node, só nos testes
import { inflateRawSync, inflateSync } from 'node:zlib';
import logoSvg from '../src/casca/logo.svg?raw';
import { extrair, numero, tipar, xlsx, pdf, ansi, coluna, crc32, pedidoParecer, lerParecer, comParecer, type Relatorio } from '../src/lib/saidas';

const R: Relatorio = {
  titulo: 'Semana comercial', olho: 'Comercial · Semana', descricao: 'Meta, previsão e o que travou.', filtros: ['Esta semana'],
  kpis: [{ rotulo: 'Contatos', valor: '12 de 25', nota: 'meta da semana' }, { rotulo: 'Previsão', valor: 'R$ 16.000,00' }],
  blocos: [
    { t: 'secao', titulo: 'Previsão do funil' },
    { t: 'tabela', colunas: ['Estágio', 'Oportunidades', 'Valor'], linhas: [['Proposta', '2', 'R$ 10.000,00'], ['Negociação', '1', 'R$ 20.000,00']] },
    { t: 'barras', titulo: 'Motivos de perda', itens: [{ rotulo: 'Preço', valor: 2, texto: '2' }, { rotulo: 'Prazo', valor: 1, texto: '1' }] },
    { t: 'lista', titulo: 'Sinais esfriando', itens: [{ titulo: 'Troca de agência', detalhe: 'vence em 2 dias', link: 'https://exemplo.com/a' }] },
  ],
  em: new Date('2026-11-23T12:00:00Z'), versao: '121', endereco: '#semana',
};

function unzip(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset), out: Record<string, string> = {};
  let o = 0;
  while (v.getUint32(o, true) === 0x04034b50) {
    const m = v.getUint16(o + 8, true), c = v.getUint32(o + 14, true), n = v.getUint32(o + 18, true), l = v.getUint16(o + 26, true), x = v.getUint16(o + 28, true);
    const nome = new TextDecoder().decode(b.slice(o + 30, o + 30 + l)), corpo = b.slice(o + 30 + l + x, o + 30 + l + x + n);
    const dados = m === 8 ? new Uint8Array(inflateRawSync(corpo)) : corpo;
    expect(crc32(dados)).toBe(c);
    out[nome] = new TextDecoder().decode(dados); o += 30 + l + x + n;
  }
  return out;
}

describe('saídas do Studio', () => {
  it('lê números, moeda, porcentagem e data em pt-BR', () => {
    expect(numero('1.234,56')).toBe(1234.56);
    expect(numero('Contato')).toBeNull();
    expect(tipar('R$ 10.000,00')).toEqual({ v: 10000, f: 3 });
    expect(tipar('25%')).toEqual({ v: 0.25, f: 4 });
    expect(tipar('30/12/1899')).toEqual({ v: 0, f: 5 });
    expect(coluna(0)).toBe('A'); expect(coluna(26)).toBe('AA');
    expect(ansi('Ação → próximo ✓')).toBe('Ação -> próximo +');
  });

  it('lê a tela: cabeçalho, filtros, indicadores, tabela, barras e listas, sem o que está escondido', () => {
    document.body.innerHTML = `<main><header class="page-head"><span class="eyebrow">Comercial</span><h1>Semana</h1><p class="lead">Resumo</p></header>
      <div class="cs-exp"><button aria-pressed="true">PDF</button></div>
      <button class="chip" aria-pressed="true">Esta semana 4</button><button class="chip" aria-pressed="true">Todos</button>
      <div class="kpi"><span class="kl">Contatos</span><b>12</b><span class="kn">de 25</span></div>
      <h2>Funil</h2><table><thead><tr><th>Estágio</th><th>Valor</th></tr></thead><tbody><tr><td>Proposta</td><td>R$ 1.000,00</td></tr><tr hidden><td>X</td><td>1</td></tr></tbody></table>
      <figure class="pn-c"><figcaption>Motivos <small>90 dias</small></figcaption><ol class="pn-b"><li><span class="pn-r">Preço <small>2</small></span><b>2</b></li></ol></figure>
      <ul class="vc-l"><li><b>Marca X</b> contratou <a href="https://exemplo.com">fonte</a></li></ul>
      <div hidden><h2>Escondido</h2></div></main>`;
    const E = extrair(document.querySelector('main')!);
    expect(E.titulo).toBe('Semana');
    expect(E.filtros).toEqual(['Esta semana']);
    expect(E.kpis).toEqual([{ rotulo: 'Contatos', valor: '12', nota: 'de 25' }]);
    expect(E.blocos.map((b) => b.t)).toEqual(['secao', 'tabela', 'barras', 'lista']);
    expect(E.blocos[1]).toMatchObject({ colunas: ['Estágio', 'Valor'], linhas: [['Proposta', 'R$ 1.000,00']] });
    expect(E.blocos[2]).toMatchObject({ titulo: 'Motivos', itens: [{ rotulo: 'Preço', valor: 2 }] });
    expect(E.blocos[3]).toMatchObject({ itens: [{ titulo: 'Marca X', link: 'https://exemplo.com/' }] });
  });

  it('na lista sem negrito, o título é o link que abre o item; nada é cortado no meio da palavra nem do endereço', () => {
    const nome = 'Exemplo: um nome de arquivo bem comprido, com mais de noventa letras, para o corte cair no endereço (página do caso)';
    document.body.innerHTML = `<main><h1>Biblioteca</h1><button class="chip" data-cat="Guia de marca" aria-pressed="true">Guia de marca</button><button class="chip" data-fcat="Outro" aria-pressed="true">Outro</button><ul class="vc-l">
      <li><a href="https://exemplo.com/caso">${nome}<span class="sr"> (abre em nova aba)</span></a> <span class="note">Outro · filme: vimeo.com/123456789</span><button class="lnk perigo">Apagar</button></li>
      <li>${'palavra '.repeat(14)}vimeo.com/987654321 fim</li><li>Uma nota curta <a href="https://exemplo.com/f">fonte</a></li></ul></main>`;
    const E = extrair(document.querySelector('main')!), b = E.blocos[0];
    expect(E.filtros).toEqual(['Outro']); // a escolha do tipo no envio não é filtro
    expect(b.t === 'lista' && b.itens).toEqual([
      { titulo: nome, detalhe: 'Outro · filme: vimeo.com/123456789', link: 'https://exemplo.com/caso' },
      { titulo: 'palavra '.repeat(14).trim(), detalhe: 'vimeo.com/987654321 fim', link: undefined },
      { titulo: 'Uma nota curta fonte', detalhe: '', link: 'https://exemplo.com/f' },
    ]);
  });

  it('listas da Reação em cadeia entram no relatório: título marcado, sem os botões, filtro sem a contagem', () => {
    document.body.innerHTML = `<main><h1>Reação em cadeia</h1>
      <button aria-pressed="true">Pessoas <b class="num">274</b> <span class="note">de 1.234</span></button><button aria-pressed="true">Ilhas fora de alcance · 12</button>
      <h2>Radar de prospecção</h2><ol class="iv-radar rel-lista"><li><span><b class="num">42</b></span><span><button class="lnk"><b data-tit>Agência Y</b></button> <span class="iv-m">PRODUCERIA → Agência Y</span></span><span class="sem-rel"><button>Pôr no radar</button></span></li></ol>
      <h2>Pontes</h2><ol class="rel-lista"><li><b class="num">9</b> <b data-tit>Marca Z</b> <span class="note">ilha de 3</span><div class="sem-rel"><button>Registrar ligação</button></div></li></ol></main>`;
    const E = extrair(document.querySelector('main')!);
    expect(E.filtros).toEqual(['Pessoas', 'Ilhas fora de alcance']);
    expect(E.blocos).toEqual([
      { t: 'secao', titulo: 'Radar de prospecção' },
      { t: 'lista', titulo: undefined, itens: [{ titulo: 'Agência Y', detalhe: '42 PRODUCERIA → Agência Y', link: undefined }] },
      { t: 'secao', titulo: 'Pontes' },
      { t: 'lista', titulo: undefined, itens: [{ titulo: 'Marca Z', detalhe: '9 ilha de 3', link: undefined }] },
    ]);
  });

  it('no quadro de indicador, rótulo, valor e nota quebram linha e saem inteiros', async () => {
    const k = { rotulo: 'Um rótulo de indicador comprido demais para uma linha', valor: 'R$ 1.234.567.890,00 por ano', nota: 'base para desdobramento e reaproveitamento em todas as praças' };
    const b = await pdf({ ...R, kpis: [k, k, k, k] }), t = new TextDecoder('latin1').decode(b);
    const tudo = [...t.matchAll(/\/FlateDecode \/Length (\d+) >>\nstream\n/g)].map((m) => inflateSync(b.slice(m.index! + m[0].length, m.index! + m[0].length + Number(m[1]))).toString('latin1')).join('\n');
    const escrito = [...tudo.matchAll(/\(([^)]*)\) Tj/g)].map((m) => m[1]).join(' ');
    for (const w of [k.rotulo.toUpperCase(), k.valor, k.nota].join(' ').split(' ')) expect(escrito.split(' ').filter((x) => x === w).length, w).toBeGreaterThanOrEqual(4);
  });

  it('gera um .xlsx válido: resumo, uma aba por bloco, valores tipados, totais e links', async () => {
    const z = unzip(await xlsx(R));
    expect(Object.keys(z)).toContain('xl/workbook.xml');
    expect(z['xl/workbook.xml']).toContain('name="Resumo"');
    expect(z['xl/workbook.xml']).toContain('name="Previsão do funil"');
    const s2 = z['xl/worksheets/sheet2.xml'];
    expect(s2).toContain('<v>10000</v>');
    expect(s2).toContain('SUBTOTAL(109,C4:C5)');
    expect(s2).toContain('state="frozen"');
    expect(s2).toContain('<autoFilter ref="A3:C5"/>');
    expect(z['xl/worksheets/sheet4.xml']).toContain('HYPERLINK(&quot;https://exemplo.com/a&quot;,&quot;abrir&quot;)');
    for (const x of Object.values(z)) if (x.startsWith('<?xml')) expect(() => new DOMParser().parseFromString(x, 'application/xml')).not.toThrow();
  });

  it('gera um PDF válido: xref certo, páginas, marcadores, link e texto na identidade', async () => {
    const b = await pdf(R), t = new TextDecoder('latin1').decode(b);
    expect(t.startsWith('%PDF-1.4')).toBe(true);
    expect(t.trimEnd().endsWith('%%EOF')).toBe(true);
    const sx = Number(t.match(/startxref\n(\d+)/)![1]);
    expect(t.slice(sx, sx + 4)).toBe('xref');
    const offs = [...t.slice(sx).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    offs.forEach((o, i) => expect(t.slice(o, o + 12)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
    expect(t).toContain('/URI (https://exemplo.com/a)');
    expect(t).toContain('/Outlines');
    const fluxos = [...t.matchAll(/\/FlateDecode \/Length (\d+) >>\nstream\n/g)].map((m) => inflateSync(b.slice(m.index! + m[0].length, m.index! + m[0].length + Number(m[1]))).toString('latin1'));
    const tudo = fluxos.join('\n') + t;
    // o logo é o do topo do Studio, em vetor: um molde só, desenhado na capa e no rodapé; nunca digitado em Helvetica
    const d = logoSvg.match(/ d="([^"]+)"/)![1], formas = d.split('Z').length - 1;
    expect(d).toMatch(/^[MZ\d.\s-]+$/); // o PDF só converte retas
    const molde = fluxos.find((f) => f.startsWith('179.9 203.1 m'))!;
    expect(molde.match(/ m /g)).toHaveLength(formas);
    expect(molde.match(/ h$/gm)).toHaveLength(formas);
    expect(molde.endsWith('f*')).toBe(true);
    expect(tudo.match(/\/Subtype \/Form /g)).toHaveLength(1);
    expect(tudo.match(/\/L Do/g)).toHaveLength(2);
    expect(tudo).not.toMatch(/\(PRODUCERIA[^)]*\) Tj/);
    expect(tudo).toContain('Filtros ativos: Esta semana');
    expect(tudo).toContain('(1 / 1)');
    expect(tudo).not.toMatch(/1 0 0 rg|0\.72 0\.15/); // nada de vermelho
  });
});

describe('parecer da Produceria nos relatórios', () => {
  const bruto = {
    sintese: 'Previsão de R$ 16.000,00 com 12 de 25 contatos.',
    analise: [{ ponto: 'Metade da meta', evidencia: '12 de 25', base: 'confirmado' }, { ponto: '', evidencia: 'sem ponto' }],
    diagnostico: [{ tema: 'Ritmo', situacao: 'Forte', porque: 'x' }, { tema: 'Perdas por preço', situacao: 'critico', porque: '2 perdas' }],
    acoes: [{ prioridade: 'baixa', acao: 'Revisar tabela', porque: 'preço' }, { prioridade: 'Alta', acao: 'Ligar para os 2 em proposta', responsavel: '', prazo: 'esta semana', porque: 'R$ 10.000,00' }],
    decisoes: [{ decisao: 'Dar desconto?', opcoes: 'sim / não', recomendacao: 'não', ate: '' }],
  };

  it('o pedido leva os dados da tela, a separação dos lados e a regra de não inventar', () => {
    const t = pedidoParecer(R, 'CONTEXTO');
    expect(t).toContain('Tela: Comercial · Semana › Semana comercial');
    expect(t).toContain('- Contatos: 12 de 25 (meta da semana)');
    expect(t).toContain('Proposta | 2 | R$ 10.000,00');
    expect(t).toContain('Privado (marcas e agências) e Público');
    expect(t).toMatch(/nunca invente data/);
  });

  it('confere a resposta: normaliza rótulos, ordena por prioridade e gravidade, preenche "a definir"', () => {
    const P = lerParecer(bruto)!;
    expect(P.analise).toEqual([{ ponto: 'Metade da meta', evidencia: '12 de 25', base: 'CONFIRMADO' }]);
    expect(P.diagnostico.map((d) => d.situacao)).toEqual(['Crítico', 'Forte']);
    expect(P.acoes.map((a) => a.prioridade)).toEqual(['Alta', 'Baixa']);
    expect(P.acoes[0].responsavel).toBe('a definir');
    expect(P.decisoes[0].ate).toBe('a definir');
    expect(lerParecer('texto solto')).toBeNull();
    expect(lerParecer({ analise: [] })).toBeNull();
  });

  it('Excel e PDF saem com síntese, análise, diagnóstico, ações e decisões antes dos dados', async () => {
    const C = comParecer({ ...R, parecer: lerParecer(bruto)! });
    expect(C.blocos.slice(0, 6).map((b) => ('titulo' in b ? b.titulo : ''))).toEqual(['Parecer da Produceria', 'Análise', 'Diagnóstico', 'Ações', 'Decisões', 'Dados da tela']);
    const z = unzip(await xlsx(C)), wb = z['xl/workbook.xml'];
    expect([...wb.matchAll(/name="([^"]+)"/g)].map((m) => m[1]).slice(0, 5)).toEqual(['Resumo', 'Análise', 'Diagnóstico', 'Ações', 'Decisões']);
    expect(z['xl/worksheets/sheet1.xml']).toContain('Previsão de R$ 16.000,00');
    expect(z['xl/worksheets/sheet1.xml']).toContain('PRODUCERIA');
    expect(z['xl/worksheets/sheet4.xml']).toContain('Ligar para os 2 em proposta');
    expect(z['xl/worksheets/sheet4.xml']).toContain('<tabColor rgb="FF000000"/>');
    expect(z['xl/worksheets/sheet4.xml']).toContain('orientation="landscape"');
    const b = await pdf(C), txt = new TextDecoder('latin1').decode(b);
    expect(txt.startsWith('%PDF-1.4')).toBe(true);
    expect(comParecer(R)).toBe(R);
  });
});
