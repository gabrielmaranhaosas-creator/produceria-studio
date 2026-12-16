// Saídas do Studio: o que está na tela (com os filtros ativos) vira um PDF diagramado na identidade da PRODUCERIA e
// uma planilha Excel (.xlsx) com valores tipados, filtro, totais que respeitam o filtro e links vivos.
// Sem biblioteca: o .xlsx é um zip de XML montado aqui; o PDF é escrito à mão (Helvetica para o texto e os títulos
// em PTYPE desenhados num canvas e embutidos como imagem, porque a fonte da casa só existe em woff2).

import logo from '../casca/logo.svg?raw';
import { ASSINATURA, logoPng } from './marca';

export interface Kpi { rotulo: string; valor: string; nota?: string }
export interface Item { titulo: string; detalhe?: string; link?: string }
export type Bloco =
  | { t: 'secao'; titulo: string }
  | { t: 'tabela'; titulo?: string; colunas: string[]; linhas: string[][]; quebra?: boolean }
  | { t: 'barras'; titulo: string; itens: { rotulo: string; valor: number; texto: string }[] }
  | { t: 'lista'; titulo?: string; itens: Item[] };
export interface Relatorio { titulo: string; olho?: string; descricao?: string; filtros: string[]; kpis: Kpi[]; blocos: Bloco[]; em: Date; versao?: string; endereco?: string; parecer?: Parecer }

// ---------------------------------------------------------------- parecer: análise, diagnóstico, ações e decisões
export type Base = 'CONFIRMADO' | 'HIPÓTESE' | 'FALTA EVIDÊNCIA';
export interface Parecer {
  sintese: string;
  analise: { ponto: string; evidencia: string; base: Base }[];
  diagnostico: { tema: string; situacao: 'Forte' | 'Atenção' | 'Crítico'; porque: string }[];
  acoes: { prioridade: 'Alta' | 'Média' | 'Baixa'; acao: string; responsavel: string; prazo: string; porque: string }[];
  decisoes: { decisao: string; opcoes: string; recomendacao: string; ate: string }[];
}
export const AVISO_PARECER = 'Parecer redigido pelo Claude só com os dados desta tela. É proposta: a equipe confere e decide.';

/** Pedido ao Claude: os dados da tela (enxutos) e o formato do parecer. */
export function pedidoParecer(R: Omit<Relatorio, 'em'>, contexto: string): string {
  const linhas: string[] = [`Tela: ${R.olho || ''} › ${R.titulo}`, R.descricao ? `Para que serve: ${R.descricao}` : '', R.filtros.length ? `Filtros ativos: ${R.filtros.join(', ')}` : 'Sem filtros.'];
  if (R.kpis.length) linhas.push('Indicadores:', ...R.kpis.map((k) => `- ${k.rotulo}: ${k.valor}${k.nota ? ` (${k.nota})` : ''}`));
  for (const b of R.blocos) {
    if (b.t === 'secao') linhas.push(`\n## ${b.titulo}`);
    else if (b.t === 'barras') linhas.push(`${b.titulo}:`, ...b.itens.slice(0, 30).map((i) => `- ${i.rotulo}: ${i.texto}`));
    else if (b.t === 'lista') linhas.push(`${b.titulo || 'Lista'} (${b.itens.length}):`, ...b.itens.slice(0, 40).map((i) => `- ${i.titulo}${i.detalhe ? ' — ' + i.detalhe.slice(0, 220) : ''}`), b.itens.length > 40 ? `… e mais ${b.itens.length - 40}` : '');
    else linhas.push(`${b.titulo || 'Tabela'} (${b.linhas.length} linhas):`, b.colunas.join(' | '), ...b.linhas.slice(0, 60).map((l) => l.join(' | ').slice(0, 300)), b.linhas.length > 60 ? `… e mais ${b.linhas.length - 60} linhas` : '');
  }
  let dados = linhas.filter(Boolean).join('\n');
  if (dados.length > 24000) dados = dados.slice(0, 24000) + '\n… (cortado)';
  return `${contexto}
A PRODUCERIA separa os negócios em dois lados que não se misturam: Privado (marcas e agências) e Público (governo, licitações). A Gestão soma os dois. Fale só do lado desta tela.

Escreva o parecer gerencial desta tela para a diretoria comercial da PRODUCERIA, usando SOMENTE os dados abaixo.
- sintese: 2 a 3 frases com o que a tela mostra e o que mais importa agora.
- analise: 3 a 6 leituras dos números e itens; evidencia cita o dado exato; base = CONFIRMADO (está nos dados), HIPÓTESE (inferência) ou FALTA EVIDÊNCIA.
- diagnostico: 2 a 5 temas, situacao = Forte, Atenção ou Crítico, porque cita o dado.
- acoes: 3 a 6 ações concretas da PRODUCERIA, prioridade = Alta, Média ou Baixa. responsavel só se o nome estiver nos dados; senão "a definir". prazo só se a data estiver nos dados ou for relativa ("esta semana"); nunca invente data.
- decisoes: 1 a 3 decisões que a diretoria precisa tomar, com opcoes, recomendacao e ate (prazo, mesma regra).
Se os dados forem poucos, diga isso na síntese e proponha como completar. Responda só o JSON:
{"sintese":"","analise":[{"ponto":"","evidencia":"","base":""}],"diagnostico":[{"tema":"","situacao":"","porque":""}],"acoes":[{"prioridade":"","acao":"","responsavel":"","prazo":"","porque":""}],"decisoes":[{"decisao":"","opcoes":"","recomendacao":"","ate":""}]}

DADOS DA TELA
${dados}`;
}

/** Confere a resposta do Claude; o que vier fora do formato é descartado. */
export function lerParecer(x: unknown): Parecer | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>, t = (v: unknown, max = 600) => limpo(typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
  const arr = (v: unknown) => (Array.isArray(v) ? v.filter((i) => i && typeof i === 'object').slice(0, 8) as Record<string, unknown>[] : []);
  const um = <T extends string>(v: unknown, ok: readonly T[], pad: T): T => { const s = chaveSimples(t(v)); return ok.find((k) => chaveSimples(k) === s) || pad; };
  const P: Parecer = {
    sintese: t(o.sintese, 900),
    analise: arr(o.analise).map((i) => ({ ponto: t(i.ponto), evidencia: t(i.evidencia), base: um(i.base, ['CONFIRMADO', 'HIPÓTESE', 'FALTA EVIDÊNCIA'] as const, 'HIPÓTESE') })).filter((i) => i.ponto),
    diagnostico: arr(o.diagnostico).map((i) => ({ tema: t(i.tema, 120), situacao: um(i.situacao, ['Forte', 'Atenção', 'Crítico'] as const, 'Atenção'), porque: t(i.porque) })).filter((i) => i.tema),
    acoes: arr(o.acoes).map((i) => ({ prioridade: um(i.prioridade, ['Alta', 'Média', 'Baixa'] as const, 'Média'), acao: t(i.acao), responsavel: t(i.responsavel, 80) || 'a definir', prazo: t(i.prazo, 60) || 'a definir', porque: t(i.porque) })).filter((i) => i.acao),
    decisoes: arr(o.decisoes).map((i) => ({ decisao: t(i.decisao), opcoes: t(i.opcoes), recomendacao: t(i.recomendacao), ate: t(i.ate, 60) || 'a definir' })).filter((i) => i.decisao),
  };
  const ordem = { Alta: 0, Média: 1, Baixa: 2 }, grav = { Crítico: 0, Atenção: 1, Forte: 2 };
  P.acoes.sort((a, b) => ordem[a.prioridade] - ordem[b.prioridade]); P.diagnostico.sort((a, b) => grav[a.situacao] - grav[b.situacao]);
  return P.sintese || P.analise.length || P.acoes.length ? P : null;
}
const chaveSimples = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** O parecer vira seções e tabelas, antes dos dados da tela: o PDF e o Excel saem com ele sem código à parte. */
export function comParecer(R: Relatorio): Relatorio {
  const P = R.parecer;
  if (!P) return R;
  const b: Bloco[] = [{ t: 'secao', titulo: 'Parecer da Produceria' }];
  if (P.analise.length) b.push({ t: 'tabela', quebra: true, titulo: 'Análise', colunas: ['Leitura', 'Evidência', 'Base'], linhas: P.analise.map((i) => [i.ponto, i.evidencia, i.base]) });
  if (P.diagnostico.length) b.push({ t: 'tabela', quebra: true, titulo: 'Diagnóstico', colunas: ['Tema', 'Situação', 'Por quê'], linhas: P.diagnostico.map((i) => [i.tema, i.situacao, i.porque]) });
  if (P.acoes.length) b.push({ t: 'tabela', quebra: true, titulo: 'Ações', colunas: ['Prioridade', 'Ação', 'Responsável', 'Prazo', 'Por quê', 'Feito?'], linhas: P.acoes.map((i) => [i.prioridade, i.acao, i.responsavel, i.prazo, i.porque, '']) });
  if (P.decisoes.length) b.push({ t: 'tabela', quebra: true, titulo: 'Decisões', colunas: ['Decisão', 'Opções', 'Recomendação', 'Até', 'Decidido'], linhas: P.decisoes.map((i) => [i.decisao, i.opcoes, i.recomendacao, i.ate, '']) });
  b.push({ t: 'secao', titulo: 'Dados da tela' });
  return { ...R, blocos: [...b, ...R.blocos] };
}

const limpo = (s: string | null | undefined) => (s || '').replace(/\s+/g, ' ').trim();
const dois = (n: number) => String(n).padStart(2, '0');
export const quando = (d: Date) => `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()} ${dois(d.getHours())}:${dois(d.getMinutes())}`;

// ---------------------------------------------------------------- leitura da tela

/** Lê a tela montada: cabeçalho, filtros ativos, indicadores, seções, tabelas, gráficos de barras e listas. */
export function extrair(raiz: HTMLElement): Omit<Relatorio, 'em' | 'versao' | 'endereco'> {
  const oculto = (el: Element) => {
    if (el.closest('[hidden],.sr,[aria-hidden="true"],dialog:not([open]),.cs-exp')) return true;
    const d = el.closest('details');
    return !!d && !d.open && !el.closest('summary');
  };
  // texto com espaço entre os elementos ("19/11/2026" + "vence" não grudam), sem o que é só para leitor de tela
  const txt = (el: Element | null | undefined): string => {
    const fora = '.sr,.k-seta,.perigo,.sem-rel,[aria-hidden="true"]', p: string[] = [];
    if (!el || el.closest(fora)) return '';
    const ler = (n: Node) => { if (n.nodeType === 3) p.push(n.nodeValue || ''); else if (n.nodeType === 1 && !(n as Element).matches(fora)) n.childNodes.forEach(ler); };
    ler(el);
    return limpo(p.join(' ')).replace(/ ([,.;:)])/g, '$1').replace(/\( /g, '(');
  };
  const rotuloDe = (el: Element) => { const a = el.previousElementSibling; return a?.matches('.lab, h3, h4, .caption, .lc-colh') ? txt(a) : undefined; };
  const cab = raiz.querySelector('.page-head');
  const R: Omit<Relatorio, 'em' | 'versao' | 'endereco'> = {
    titulo: txt(cab?.querySelector('h1')) || limpo(document.title.split('·')[0]) || 'PRODUCERIA Studio',
    olho: txt(cab?.querySelector('.eyebrow')), descricao: txt(cab?.querySelector('.lead')), filtros: [], kpis: [], blocos: [],
  };
  R.filtros = [...new Set([...raiz.querySelectorAll('[aria-pressed="true"]:not([data-cat])')].filter((e) => !oculto(e)).map((e) => e.matches('.k') ? 'Detalhe: ' + txt(e.querySelector('.kl')) : txt(e).replace(/(?:\s*(?:\bde\b|·)?\s*\d[\d.,]*%?)+\s*$/, ''))
    .filter((t) => t && !/^(tod[oa]s?|tudo)\b/i.test(t)))];
  const feitos: Element[] = [];
  const dentro = (el: Element) => feitos.some((f) => f !== el && f.contains(el));
  for (const el of raiz.querySelectorAll('h2, .k, .kpi, table, figure.pn-c, ul.vc-l, ol.cn-leads, .lc-col, ol.rel-lista')) {
    if (oculto(el) || dentro(el) || el.closest('.page-head')) continue;
    if (el.matches('h2')) { const t = txt(el); if (t) R.blocos.push({ t: 'secao', titulo: t }); continue; }
    feitos.push(el);
    if (el.matches('.k, .kpi')) {
      const r = txt(el.querySelector('.kl')), n = txt(el.querySelector('.kn'));
      R.kpis.push({ rotulo: r, valor: txt(el.querySelector('b')) || limpo(txt(el).replace(r, '').replace(n, '')), nota: n });
    } else if (el.matches('table')) {
      const linhas = [...el.querySelectorAll('tr')].filter((tr) => !oculto(tr)).map((tr) => [...tr.children].map(txt));
      const cabeca = el.querySelector('thead tr') ? linhas.shift()! : linhas.length && el.querySelector('tr')?.querySelector('th:not(:first-child), th:only-child') ? linhas.shift()! : [];
      if (linhas.length) R.blocos.push({ t: 'tabela', titulo: txt(el.querySelector('caption')) || rotuloDe(el), colunas: cabeca, linhas });
    } else if (el.matches('figure')) {
      const cap = el.querySelector('figcaption'), titulo = limpo(cap ? [...cap.childNodes].filter((n) => n.nodeName !== 'SMALL').map((n) => n.textContent).join('') : '');
      const itens = el.querySelector('.pn-m')
        ? [...el.querySelectorAll('.pn-m li')].map((li) => { const t = txt(li.querySelector('.pn-v')); return { rotulo: txt(li.querySelector('.pn-x')), valor: numero(t) ?? 0, texto: t || '0' }; })
        : [...el.querySelectorAll('.pn-b li')].map((li) => { const t = txt(li.querySelector('b')), r = li.querySelector('.pn-r'); return { rotulo: limpo(r ? [...r.childNodes].filter((n) => n.nodeName !== 'SMALL').map((n) => n.textContent).join('') : ''), valor: numero(t) ?? 0, texto: t }; });
      if (itens.length) R.blocos.push({ t: 'barras', titulo, itens });
    } else {
      const col = el.matches('.lc-col'), itens = (col ? [...el.querySelectorAll('.lc-card')] : [...el.children].filter((c) => c.tagName === 'LI')).filter((li) => !oculto(li)).map((li) => {
        // [data-tit] marca o título quando o primeiro negrito é um número; sem negrito, o título é o link que abre o item; senão, o começo do texto, sem partir palavra nem endereço
        const tudo = txt(li), l = txt(li.querySelector('a')), a = li.querySelector<HTMLAnchorElement>('a[href^="https://"]');
        const titulo = txt(li.querySelector('[data-tit]')) || txt(li.querySelector('b, strong')) || (l && tudo.startsWith(l) ? l : tudo.length > 120 ? tudo.slice(0, 121).replace(/\s+\S*$/, '') : tudo);
        return { titulo, detalhe: limpo(tudo.replace(titulo, '')), link: a?.href };
      }).filter((i) => i.titulo);
      if (itens.length) R.blocos.push({ t: 'lista', titulo: col ? txt(el.querySelector('.lab, .lc-colh')) : rotuloDe(el), itens });
    }
  }
  return R;
}

// ---------------------------------------------------------------- valores

/** "1.234,56" → 1234.56; texto que não é número → null. */
export function numero(s: string): number | null {
  const t = s.replace(/^R\$\s*/, '').replace(/\s*%$/, '').trim();
  if (!/^-?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/.test(t)) return null;
  return Number(t.replace(/\./g, '').replace(',', '.'));
}
/** Valor tipado para a planilha: número, moeda (R$), porcentagem ou data (dd/mm/aaaa). */
export function tipar(s: string): { v: number; f: 0 | 3 | 4 | 5 } | null {
  const d = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (d) return { v: (Date.UTC(+d[3], +d[2] - 1, +d[1]) - Date.UTC(1899, 11, 30)) / 864e5, f: 5 };
  const n = numero(s);
  if (n == null) return null;
  return /%\s*$/.test(s) ? { v: n / 100, f: 4 } : /^R\$/.test(s.trim()) ? { v: n, f: 3 } : { v: n, f: 0 };
}

// ---------------------------------------------------------------- zip e compressão

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export const crc32 = (b: Uint8Array) => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
async function comprimir(b: Uint8Array, f: 'deflate' | 'deflate-raw'): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream(f))).arrayBuffer()); } catch { return null; }
}
const juntar = (p: Uint8Array[]) => { const r = new Uint8Array(p.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of p) { r.set(x, o); o += x.length; } return r; };

export async function zip(arqs: [string, string | Uint8Array][]): Promise<Uint8Array> {
  const enc = new TextEncoder(), partes: Uint8Array[] = [], central: Uint8Array[] = [];
  let off = 0;
  for (const [nome, texto] of arqs) {
    const dados = typeof texto === 'string' ? enc.encode(texto) : texto, n = enc.encode(nome), c = crc32(dados), z = await comprimir(dados, 'deflate-raw'), corpo = z || dados;
    const h = new Uint8Array(30 + n.length), v = new DataView(h.buffer), e = new Uint8Array(46 + n.length), w = new DataView(e.buffer);
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x800, 2], [8, z ? 8 : 0, 2], [12, 0x21, 2], [14, c, 4], [18, corpo.length, 4], [22, dados.length, 4], [26, n.length, 2]]
      .forEach(([o, x, t]) => (t === 4 ? v.setUint32(o, x, true) : v.setUint16(o, x, true)));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x800, 2], [10, z ? 8 : 0, 2], [14, 0x21, 2], [16, c, 4], [20, corpo.length, 4], [24, dados.length, 4], [28, n.length, 2], [42, off, 4]]
      .forEach(([o, x, t]) => (t === 4 ? w.setUint32(o, x, true) : w.setUint16(o, x, true)));
    h.set(n, 30); e.set(n, 46);
    partes.push(h, corpo); central.push(e); off += h.length + corpo.length;
  }
  const fim = new Uint8Array(22), f = new DataView(fim.buffer);
  f.setUint32(0, 0x06054b50, true); f.setUint16(8, arqs.length, true); f.setUint16(10, arqs.length, true);
  f.setUint32(12, central.reduce((s, x) => s + x.length, 0), true); f.setUint32(16, off, true);
  return juntar([...partes, ...central, fim]);
}

// ---------------------------------------------------------------- Excel

const xe = (s: string) => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const coluna = (i: number) => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
type Cel = string | number | { f: string; v?: string; s?: number } | null;
interface Aba { nome: string; linhas: Cel[][]; estilos?: Record<number, number>; cab?: number; larg: number[]; alturas?: Record<number, number>; desenho?: boolean }

function planilha(a: Aba): string {
  const linhas = a.linhas.map((l, r) => `<row r="${r + 1}"${a.alturas?.[r] ? ` ht="${a.alturas[r]}" customHeight="1"` : ''}>${l.map((c, i) => {
    const ref = coluna(i) + (r + 1), s = a.estilos?.[r];
    if (c == null || c === '') return s === 2 || s === 9 ? `<c r="${ref}" s="${s}"/>` : '';
    if (typeof c === 'object') return `<c r="${ref}" s="${c.s ?? s ?? 0}"${c.v != null ? ' t="str"' : ''}><f>${xe(c.f)}</f>${c.v != null ? `<v>${xe(c.v)}</v>` : ''}</c>`;
    if (typeof c === 'number') return `<c r="${ref}" s="${s ?? 0}"><v>${c}</v></c>`;
    const t = s == null || s === 7 ? tipar(c) : null;
    return t ? `<c r="${ref}" s="${s === 7 ? 7 : t.f}"><v>${t.v}</v></c>` : `<c r="${ref}" t="inlineStr" s="${s ?? 0}"><is><t xml:space="preserve">${xe(c)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const k = a.cab, fim = a.linhas.length, ult = Math.max(...a.linhas.map((l) => l.length), 1);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`
    + '<sheetPr><tabColor rgb="FF000000"/><pageSetUpPr fitToPage="1"/></sheetPr>'
    + `<sheetViews><sheetView workbookViewId="0"${k == null ? '' : '><pane ySplit="' + (k + 1) + '" topLeftCell="A' + (k + 2) + '" activePane="bottomLeft" state="frozen"/></sheetView'}${k == null ? '/>' : '>'}</sheetViews>`
    + `<cols>${a.larg.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${linhas}</sheetData>`
    + (k != null && fim > k + 1 ? `<autoFilter ref="A${k + 1}:${coluna(ult - 1)}${a.linhas[fim - 1]?.some((c) => typeof c === 'object' && c && 'f' in c && /SUBTOTAL/.test(c.f)) ? fim - 1 : fim}"/>` : '')
    + '<pageMargins left="0.5" right="0.5" top="0.7" bottom="0.7" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>'
    + `<headerFooter><oddHeader>&amp;L&amp;"Arial,Bold"PRODUCERIA&amp;"Arial,Regular" Studio&amp;R${xe(a.nome.replace(/&/g, '&&'))}</oddHeader><oddFooter>&amp;LPRODUCERIA · Das ideias à produção.&amp;R&amp;P / &amp;N</oddFooter></headerFooter>${a.desenho ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;
}

/** Uma aba por bloco (tabela, gráfico, lista), mais o resumo com origem, filtros e indicadores. */
export function abas(R: Relatorio): Aba[] {
  const meta = `PRODUCERIA Studio · ${R.titulo} · gerado em ${quando(R.em)}${R.filtros.length ? ' · filtros: ' + R.filtros.join(', ') : ''}`;
  const resumo: Aba = {
    nome: 'Resumo', cab: undefined, larg: [34, R.parecer ? 90 : 22, 60], estilos: { 0: 1, 1: 6 },
    linhas: [['PRODUCERIA', '', ASSINATURA], [], [R.titulo], [R.descricao || ''], [], ['Gerado em', quando(R.em)], ['Tela', (R.olho || '') + (R.endereco ? ` (${R.endereco})` : '')], ['Versão do Studio', R.versao || ''], ['Filtros ativos', R.filtros.join(' · ') || 'nenhum']],
  };
  resumo.estilos = { 0: 2, 2: 1, 3: 6 };
  if (R.parecer) {
    resumo.linhas.push([], ['Síntese', R.parecer.sintese], ['', AVISO_PARECER]);
    resumo.estilos[resumo.linhas.length - 2] = 9; resumo.estilos[resumo.linhas.length - 1] = 6;
  }
  if (R.kpis.length) {
    resumo.linhas.push([], ['Indicador', 'Valor', 'Nota']);
    resumo.estilos![resumo.linhas.length - 1] = 2;
    for (const k of R.kpis) resumo.linhas.push([k.rotulo, k.valor, k.nota || '']);
  }
  const L: Aba[] = [resumo], nomes = new Set(['Resumo']);
  let secao = '';
  const nomeAba = (t: string) => {
    const base = (t || 'Dados').replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Dados';
    let n = base, i = 2;
    while (nomes.has(n.toLowerCase() === n ? n : n) && [...nomes].some((x) => x.toLowerCase() === n.toLowerCase())) n = `${base.slice(0, 26)} ${i++}`;
    nomes.add(n); return n;
  };
  for (const b of R.blocos) {
    if (b.t === 'secao') { secao = b.titulo; continue; }
    const titulo = ('titulo' in b && b.titulo) || secao || 'Dados';
    let cab: string[], dados: Cel[][];
    if (b.t === 'tabela') { const n = Math.max(b.colunas.length, ...b.linhas.map((l) => l.length)); cab = Array.from({ length: n }, (_, i) => b.colunas[i] || `Coluna ${i + 1}`); dados = b.linhas; }
    else if (b.t === 'barras') { cab = ['Item', 'Valor']; dados = b.itens.map((i) => [i.rotulo, i.valor]); }
    else { cab = ['Título', 'Detalhe', 'Link']; dados = b.itens.map((i) => [i.titulo, i.detalhe || '', i.link ? { f: `HYPERLINK("${i.link.replace(/"/g, '""')}","abrir")`, v: 'abrir', s: 8 } : '']); }
    const linhas: Cel[][] = [[titulo], [meta], cab, ...dados], estilos: Record<number, number> = { 0: 1, 1: 6, 2: 2 };
    if (b.t === 'tabela' && b.quebra) dados.forEach((_, i) => { estilos[i + 3] = 10; });
    // totais que respeitam o filtro (SUBTOTAL 109): só nas colunas em que todo valor é número
    const numericas = cab.map((_, c) => dados.length > 1 && dados.every((l) => typeof l[c] === 'number' || (typeof l[c] === 'string' && (l[c] === '' || (tipar(l[c] as string)?.f ?? 5) !== 5))) && dados.some((l) => l[c] !== ''));
    if (numericas.some(Boolean)) {
      linhas.push(cab.map((_, c) => (c === 0 && !numericas[0] ? 'Total (linhas visíveis)' : numericas[c] ? { f: `SUBTOTAL(109,${coluna(c)}4:${coluna(c)}${dados.length + 3})`, s: 7 } : null)));
      estilos[linhas.length - 1] = 7;
    }
    const larg = cab.map((h, c) => Math.min(b.t === 'tabela' && b.quebra ? 48 : 60, Math.max(10, h.length + 2, ...dados.slice(0, 200).map((l) => String(typeof l[c] === 'object' ? 'abrir' : l[c] ?? '').length + 2))));
    L.push({ nome: nomeAba(titulo), linhas, estilos, cab: 2, larg });
  }
  return L;
}

const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>`
  + `<fonts count="5"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="15"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><sz val="9"/><color rgb="FF6B6B68"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font></fonts>`
  + `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF000000"/><bgColor indexed="64"/></patternFill></fill></fills>`
  + `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF000000"/></top><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="11">`
  + [[0, 0, 0, 0], [0, 1, 0, 0], [0, 2, 2, 0], [164, 0, 0, 0], [9, 0, 0, 0], [165, 0, 0, 0], [0, 3, 0, 0], [0, 4, 0, 1], [0, 4, 0, 0], [0, 4, 0, 1, 1], [0, 0, 0, 0, 1]]
    .map(([n, f, p, b, q]) => `<xf numFmtId="${n}" fontId="${f}" fillId="${p}" borderId="${b}" xfId="0"${n ? ' applyNumberFormat="1"' : ''}${f ? ' applyFont="1"' : ''}${p ? ' applyFill="1"' : ''}${b ? ' applyBorder="1"' : ''}${q ? ' applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' : '/>'}`).join('')
  + `</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** O logo na faixa preta do alto da capa: imagem ancorada na célula A1, com 22 pt de altura. */
function desenhoLogo(w: number, h: number): string {
  const EMU = 12700, alt = 22 * EMU, larg = Math.round((alt * w) / h);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`
    + `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>${8 * EMU}</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>${13 * EMU}</xdr:rowOff></xdr:from><xdr:ext cx="${larg}" cy="${alt}"/>`
    + `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="PRODUCERIA" descr="PRODUCERIA"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>`
    + `<xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${larg}" cy="${alt}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`;
}

export async function xlsx(R: Relatorio): Promise<Uint8Array> {
  const A = abas(R), ns = 'http://schemas.openxmlformats.org/', rel = ns + 'officeDocument/2006/relationships';
  // a capa leva o logo (branco sobre a faixa preta); sem navegador para desenhar o PNG, fica o nome escrito
  const png = await logoPng(96, '#fff');
  if (png) { A[0].desenho = true; A[0].alturas = { 0: 48 }; A[0].linhas[0][0] = ''; }
  const extras: [string, string | Uint8Array][] = png ? [
    ['xl/worksheets/_rels/sheet1.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`],
    ['xl/drawings/drawing1.xml', desenhoLogo(png.w, png.h)],
    ['xl/drawings/_rels/drawing1.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/image" Target="../media/logo-produceria.png"/></Relationships>`],
    ['xl/media/logo-produceria.png', png.dados],
  ] : [];
  const tipo = (p: string, t: string) => `<Override PartName="/${p}" ContentType="application/vnd.openxmlformats-${t}"/>`;
  return zip([
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
      + tipo('xl/workbook.xml', 'officedocument.spreadsheetml.sheet.main+xml') + tipo('xl/styles.xml', 'officedocument.spreadsheetml.styles+xml') + tipo('docProps/core.xml', 'package.core-properties+xml')
      + A.map((_, i) => tipo(`xl/worksheets/sheet${i + 1}.xml`, 'officedocument.spreadsheetml.worksheet+xml')).join('')
      + (png ? '<Default Extension="png" ContentType="image/png"/>' + tipo('xl/drawings/drawing1.xml', 'officedocument.drawing+xml') : '') + '</Types>'],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="${ns}package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ['docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="${ns}package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xe(R.titulo)}</dc:title><dc:creator>PRODUCERIA Studio</dc:creator><dc:description>${xe(R.filtros.length ? 'Filtros: ' + R.filtros.join(', ') : 'Sem filtros')}</dc:description><dcterms:created xsi:type="dcterms:W3CDTF">${R.em.toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${ns}spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${A.map((a, i) => `<sheet name="${xe(a.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}package/2006/relationships">${A.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${A.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', ESTILOS],
    ...A.map((a, i) => [`xl/worksheets/sheet${i + 1}.xml`, planilha(a)] as [string, string]),
    ...extras,
  ]);
}

// ---------------------------------------------------------------- PDF

// Larguras da Helvetica e da Helvetica-Bold (1/1000 em), caracteres 32 a 126.
const W1 = '278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584'.split(',').map(Number);
const W2 = '278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584'.split(',').map(Number);
const CP: Record<string, number> = { '€': 128, '‚': 130, '„': 132, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153 };
/** Texto em WinAnsi (o que a Helvetica do PDF entende); setas e sinais viram equivalentes simples. */
export const ansi = (s: string) => limpo(s).replace(/→|↗/g, '->').replace(/←/g, '<-').replace(/✓/g, '+').replace(/✳/g, '*')
  .replace(/./gu, (c) => (CP[c] ? String.fromCharCode(CP[c]) : c.charCodeAt(0) < 256 ? c : ''));
function largura(s: string, tam: number, negrito = false) {
  const W = negrito ? W2 : W1;
  let w = 0;
  for (const c of s) { const k = c.charCodeAt(0); w += k >= 32 && k <= 126 ? W[k - 32] : k >= 192 ? (W[(c.normalize('NFD').charCodeAt(0) || 97) - 32] ?? 556) : 556; }
  return (w * tam) / 1000;
}
function quebrar(s: string, tam: number, max: number, negrito = false): string[] {
  const L: string[] = [];
  let l = '';
  for (const p of ansi(s).split(' ')) {
    let pal = p;
    while (largura(pal, tam, negrito) > max) { let i = pal.length; while (i > 1 && largura(pal.slice(0, i), tam, negrito) > max) i--; if (l) { L.push(l); l = ''; } L.push(pal.slice(0, i)); pal = pal.slice(i); }
    const t = l ? l + ' ' + pal : pal;
    if (largura(t, tam, negrito) > max && l) { L.push(l); l = pal; } else l = t;
  }
  if (l) L.push(l);
  return L.length ? L : [''];
}
const pstr = (s: string) => '(' + s.replace(/[\\()]/g, '\\$&') + ')';
const hex16 = (s: string) => '<FEFF' + [...s].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('') + '>';
const f2 = (n: number) => +n.toFixed(2);

/** O logo do topo do Studio como caminho de PDF (o SVG só tem retas; a cor vem de quem desenha). */
const LOGO = () => (logo.match(/ d="([^"]+)"/)?.[1] || '').split('Z').map((f) => f.match(/[\d.]+/g) || []).filter((n) => n.length)
  .map((n) => n.map((v, i) => (i % 2 ? `${v} ${i === 1 ? 'm' : 'l'}` : v)).join(' ') + ' h').join('\n') + '\nf*';

interface Img { w: number; h: number; dados: Uint8Array; pw: number; ph: number }
/** Título em PTYPE (a fonte da casa, já carregada na página) desenhado em tons de cinza; null fora do navegador. */
async function titulo(s: string, pt: number, max: number, claro: boolean): Promise<Img | null> {
  try {
    if (typeof document === 'undefined' || !document.fonts) return null;
    await document.fonts.load(`${pt * 4}px PTYPE`);
    if (!document.fonts.check(`${pt * 4}px PTYPE`)) return null;
    const cv = document.createElement('canvas'), x = cv.getContext('2d');
    if (!x) return null;
    const E = 4, fonte = `${pt * E}px PTYPE`;
    x.font = fonte;
    const linhas: string[] = [];
    let l = '';
    for (const p of s.toUpperCase().split(/\s+/)) { const t = l ? l + ' ' + p : p; if (l && x.measureText(t).width > max * E) { linhas.push(l); l = p; } else l = t; }
    linhas.push(l);
    const alt = pt * 1.05 * E;
    cv.width = Math.ceil(Math.min(max * E, Math.max(...linhas.map((t) => x.measureText(t).width)) + 2)); cv.height = Math.ceil(alt * linhas.length + pt * 0.25 * E);
    x.fillStyle = claro ? '#000' : '#fff'; x.fillRect(0, 0, cv.width, cv.height);
    x.font = fonte; x.fillStyle = claro ? '#f5f4f0' : '#171717'; x.textBaseline = 'alphabetic';
    linhas.forEach((t, i) => x.fillText(t, 0, alt * (i + 0.85)));
    const px = x.getImageData(0, 0, cv.width, cv.height).data, cinza = new Uint8Array(cv.width * cv.height);
    for (let i = 0; i < cinza.length; i++) cinza[i] = px[i * 4];
    const z = await comprimir(cinza, 'deflate');
    return z ? { w: cv.width, h: cv.height, dados: z, pw: cv.width / E, ph: cv.height / E } : null;
  } catch { return null; }
}

/** Relatório em PDF A4 na identidade da PRODUCERIA: capa preta, títulos em PTYPE, marcadores, links e numeração. */
export async function pdf(R: Relatorio): Promise<Uint8Array> {
  const PW = 595.28, PH = 841.89, M = 48, CW = PW - 2 * M, BASE = 56, INK = 0.09, MUT = 0.42, LIN = 0.85;
  const paginas: { ops: string[]; links: [number, number, number, number, string][] }[] = [];
  const imgs: Img[] = [], marcas: { t: string; p: number; y: number }[] = [];
  let ops: string[] = [], y = 0;
  const T = (x: number, yy: number, s: string, tam: number, o: { b?: boolean; c?: number; tc?: number } = {}) =>
    ops.push(`BT /F${o.b ? 2 : 1} ${tam} Tf ${o.c ?? INK} g ${o.tc ?? 0} Tc ${f2(x)} ${f2(yy)} Td ${pstr(s)} Tj ET`);
  const ret = (x: number, yy: number, w: number, h: number, c: number) => ops.push(`${c} g ${f2(x)} ${f2(yy)} ${f2(w)} ${f2(h)} re f`);
  const linha = (x1: number, yy: number, x2: number, c = LIN, w = 0.5) => ops.push(`${c} G ${w} w ${f2(x1)} ${f2(yy)} m ${f2(x2)} ${f2(yy)} l S`);
  const img = (i: Img, x: number, yy: number) => { imgs.push(i); ops.push(`q ${f2(i.pw)} 0 0 ${f2(i.ph)} ${f2(x)} ${f2(yy)} cm /I${imgs.length} Do Q`); };
  /** Logo com a base das letras em yy e a altura delas em h; devolve a largura. No SVG, as letras vão de x 84 a 5543 e de y 200 a 1000. */
  const marca = (x: number, yy: number, h: number, c: number) => {
    const s = h / 800;
    ops.push(`/Span << /ActualText (PRODUCERIA) >> BDC q ${c} g ${s.toFixed(5)} 0 0 ${(-s).toFixed(5)} ${f2(x - 84 * s)} ${f2(yy + 1000 * s)} cm /L Do Q EMC`);
    return 5460 * s;
  };
  const nova = () => {
    ops = []; paginas.push({ ops, links: [] }); y = PH - M;
    if (paginas.length > 1) { marca(M, PH - 30, 6.5, INK); const t = ansi(R.titulo); T(PW - M - largura(t, 7), PH - 30, t, 7, { c: MUT }); linha(M, PH - 36, PW - M); y = PH - 56; }
  };
  const cabe = (h: number) => { if (y - h < BASE) nova(); };
  const secao = async (s: string) => {
    cabe(60); y -= 14;
    const i = await titulo(s, 13, CW, false);
    marcas.push({ t: s, p: paginas.length - 1, y: y + 4 });
    if (i) { y -= i.ph; img(i, M, y); } else { y -= 12; T(M, y, ansi(s).toUpperCase(), 11, { b: true, tc: 0.4 }); }
    y -= 6; linha(M, y, PW - M, 0, 0.8); y -= 12;
  };

  // capa
  nova();
  const capa = await titulo(R.titulo, 30, CW, true), alt = Math.max(210, 120 + (capa ? capa.ph : 34));
  ret(0, PH - alt, PW, alt, 0);
  marca(M, PH - 48, 15, 0.96);
  T(PW - M - largura('Das ideias à produção.', 7.5), PH - 46, ansi('Das ideias à produção.'), 7.5, { c: 0.72 });
  if (R.olho) T(M, PH - 92, ansi(R.olho).toUpperCase(), 7, { c: 0.72, tc: 0.9 });
  if (capa) img(capa, M, PH - 104 - capa.ph); else T(M, PH - 130, ansi(R.titulo).toUpperCase(), 26, { b: true, c: 0.96 });
  y = PH - alt - 26;
  for (const l of quebrar(R.descricao || '', 10, CW)) { if (!l) break; T(M, y, l, 10, { c: MUT }); y -= 14; }
  y -= 4;
  const meta = [`Gerado em ${quando(R.em)}`, R.versao ? `Studio ${R.versao}` : '', R.endereco || ''].filter(Boolean).join('  ·  ');
  T(M, y, ansi(meta), 7.5, { c: MUT }); y -= 12;
  if (R.filtros.length) for (const l of quebrar('Filtros ativos: ' + R.filtros.join(' · '), 7.5, CW, true)) { T(M, y, l, 7.5, { b: true }); y -= 11; }
  y -= 10;
  if (R.parecer?.sintese) {
    const L = quebrar(R.parecer.sintese, 10.5, CW - 28, true), A = quebrar(AVISO_PARECER, 7, CW - 28), h = 30 + L.length * 14 + A.length * 10;
    cabe(h + 10);
    ret(M, y - h, 3, h, 0); ret(M + 3, y - h, CW - 3, h, 0.96);
    T(M + 16, y - 16, ansi('SÍNTESE DO PARECER'), 6.5, { b: true, c: MUT, tc: 0.9 });
    let yy = y - 32; for (const l of L) { T(M + 16, yy, l, 10.5, { b: true }); yy -= 14; }
    for (const l of A) { T(M + 16, yy, l, 7, { c: MUT }); yy -= 10; }
    y -= h + 16;
  }

  // indicadores
  if (R.kpis.length) {
    const G = 10, n = Math.min(4, R.kpis.length), w = (CW - G * (n - 1)) / n;
    for (let i = 0; i < R.kpis.length; i += n) {
      // o rótulo é medido com folga por causa do espaço entre as letras
      const parte = R.kpis.slice(i, i + n), maior = Math.max(...parte.flatMap((k) => ansi(k.valor).split(' ').map((p) => largura(p, 15, true))));
      const tv = f2(Math.max(8, Math.min(15, (15 * (w - 19)) / maior))); // número comprido encolhe, não parte no meio
      const fila = parte.map((k) => [quebrar(k.rotulo.toUpperCase(), 7.3, w - 18), quebrar(k.valor, tv, w - 18, true), k.nota ? quebrar(k.nota, 7, w - 18) : ['']]);
      const extra = [8.5, 17, 9].map((e, p) => e * (Math.max(...fila.map((c) => c[p].length)) - 1)), h = 62 + extra[0] + extra[1] + extra[2];
      cabe(h + G);
      fila.forEach(([r, v, o], j) => {
        const x = M + j * (w + G);
        ops.push(`${LIN} G 0.5 w ${f2(x)} ${f2(y - h)} ${f2(w)} ${h} re S`);
        r.forEach((l, q) => T(x + 9, y - 15 - q * 8.5, l, 6.5, { c: MUT, tc: 0.5 }));
        v.forEach((l, q) => T(x + 9, y - 37 - extra[0] - q * 17, l, tv, { b: true }));
        o.forEach((l, q) => { if (l) T(x + 9, y - 51 - extra[0] - extra[1] - q * 9, l, 7, { c: MUT }); });
      });
      y -= h + G;
    }
  }

  let resto = 0;
  for (const b of R.blocos) {
    if (b.t === 'secao') { await secao(b.titulo); continue; }
    if ('titulo' in b && b.titulo) { cabe(40); y -= 6; T(M, y, ansi(b.titulo).toUpperCase(), 7, { b: true, c: MUT, tc: 0.8 }); y -= 12; }
    if (b.t === 'barras') {
      const top = Math.max(...b.itens.map((i) => i.valor), 1), lr = CW * 0.38, tw = CW * 0.44;
      for (const it of b.itens) {
        cabe(15);
        T(M, y - 9, quebrar(it.rotulo, 7.5, lr - 8)[0], 7.5);
        ret(M + lr, y - 10, tw, 7, 0.93); ret(M + lr, y - 10, Math.max(0.8, (tw * it.valor) / top), 7, 0);
        const v = ansi(it.texto); T(PW - M - largura(v, 7.5, true), y - 9, v, 7.5, { b: true });
        y -= 15;
      }
      y -= 8;
    } else if (b.t === 'lista') {
      for (const it of b.itens) {
        const tl = quebrar(it.titulo, 8.5, CW, true), dl = it.detalhe ? quebrar(it.detalhe, 7.5, CW) : [], h = tl.length * 11 + dl.length * 10 + 9;
        cabe(h);
        linha(M, y, PW - M);
        let yy = y - 11;
        for (const l of tl) { T(M, yy, l, 8.5, { b: true }); yy -= 11; }
        for (const l of dl) { T(M, yy, l, 7.5, { c: MUT }); yy -= 10; }
        if (it.link) { paginas[paginas.length - 1].links.push([M, y - h, PW - M, y, it.link]); T(PW - M - largura('abrir ->', 7), y - 11, 'abrir ->', 7, { c: MUT }); }
        y -= h;
      }
      y -= 10;
    } else {
      const n = Math.max(b.colunas.length, ...b.linhas.map((l) => l.length));
      const nat = Array.from({ length: n }, (_, c) => Math.min(200, Math.max(28, largura(ansi(b.colunas[c] || ''), 7, true), ...b.linhas.slice(0, 200).map((l) => largura(ansi(l[c] || ''), 7.5))) + 10));
      const k = CW / nat.reduce((s, x) => s + x, 0), cw = nat.map((x) => x * k);
      const num = Array.from({ length: n }, (_, c) => b.linhas.some((l) => l[c]) && b.linhas.every((l) => !l[c] || numero(l[c].replace(/^R\$\s*/, '')) != null || tipar(l[c]) != null));
      const cab = () => {
        if (!b.colunas.length) return;
        const L = b.colunas.map((h, c) => quebrar(h, 7, cw[c] - 8, true)), h = Math.max(...L.map((l) => l.length)) * 9 + 6;
        cabe(h + 14);
        let x = M;
        L.forEach((ls, c) => { ls.forEach((l, i) => T(num[c] ? x + cw[c] - 4 - largura(l, 7, true) : x + 4, y - 9 - i * 9, l, 7, { b: true })); x += cw[c]; });
        y -= h; linha(M, y, PW - M, 0, 0.8);
      };
      cab();
      const max = 400;
      for (const l of b.linhas.slice(0, max)) {
        const L = Array.from({ length: n }, (_, c) => quebrar(l[c] || '', 7.5, cw[c] - 8)), h = Math.max(...L.map((x) => x.length)) * 9.5 + 6;
        if (y - h < BASE) { nova(); cab(); }
        let x = M;
        L.forEach((ls, c) => { ls.forEach((t, i) => T(num[c] ? x + cw[c] - 4 - largura(t, 7.5) : x + 4, y - 10 - i * 9.5, t, 7.5)); x += cw[c]; });
        y -= h; linha(M, y, PW - M);
      }
      if (b.linhas.length > max) { resto += b.linhas.length - max; cabe(14); y -= 11; T(M, y, ansi(`e mais ${b.linhas.length - max} linhas na planilha Excel desta tela`), 7, { c: MUT }); }
      y -= 14;
    }
  }
  void resto;

  // rodapé com numeração (depois de saber o total)
  paginas.forEach((p, i) => {
    ops = p.ops;
    linha(M, 40, PW - M);
    T(M + marca(M, 28, 5, MUT) + 7, 28, ansi(ASSINATURA), 7, { c: MUT });
    const n = `${i + 1} / ${paginas.length}`; T(PW - M - largura(n, 7), 28, n, 7, { c: MUT });
  });

  // montagem dos objetos
  const enc = new TextEncoder(), latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
  const objs: (Uint8Array | string)[] = [];
  const novo = (v: Uint8Array | string = '') => objs.push(v);
  novo(); novo(); novo('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); novo('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  novo(`<< /Title ${hex16(R.titulo)} /Author ${hex16('PRODUCERIA Studio')} /Subject ${hex16(R.filtros.length ? 'Filtros: ' + R.filtros.join(', ') : R.descricao || '')} /Creator (PRODUCERIA Studio) /CreationDate (D:${R.em.toISOString().replace(/\D/g, '').slice(0, 14)}Z) >>`);
  const fluxo = async (dic: string, b: Uint8Array) => {
    const z = await comprimir(b, 'deflate');
    return juntar([enc.encode(`<< ${dic}${z ? ' /Filter /FlateDecode' : ''} /Length ${(z || b).length} >>\nstream\n`), z || b, enc.encode('\nendstream')]);
  };
  const imgIds: number[] = [];
  for (const i of imgs) { imgIds.push(objs.length + 1); novo(juntar([enc.encode(`<< /Type /XObject /Subtype /Image /Width ${i.w} /Height ${i.h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${i.dados.length} >>\nstream\n`), i.dados, enc.encode('\nendstream')])); }
  novo(await fluxo('/Type /XObject /Subtype /Form /BBox [0 0 5628 1100]', latin(LOGO())));
  const recursos = `<< /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /L ${objs.length} 0 R${imgIds.map((id, k) => ` /I${k + 1} ${id} 0 R`).join('')} >> >>`;
  const pagIds: number[] = [];
  for (const p of paginas) {
    const cont = objs.length + 1; novo(await fluxo('', latin(p.ops.join('\n'))));
    const an = p.links.map(([x1, y1, x2, y2, u]) => { novo(`<< /Type /Annot /Subtype /Link /Rect [${f2(x1)} ${f2(y1)} ${f2(x2)} ${f2(y2)}] /Border [0 0 0] /A << /S /URI /URI ${pstr(u.replace(/[^\x20-\x7e]/g, encodeURI))} >> >>`); return objs.length; });
    pagIds.push(objs.length + 1);
    novo(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources ${recursos} /Contents ${cont} 0 R${an.length ? ` /Annots [${an.map((a) => a + ' 0 R').join(' ')}]` : ''} >>`);
  }
  let raiz = '<< /Type /Catalog /Pages 2 0 R';
  if (marcas.length) {
    const ol = objs.length + 1; novo();
    const ids = marcas.map((_, i) => ol + 1 + i);
    marcas.forEach((m, i) => novo(`<< /Title ${hex16(m.t)} /Parent ${ol} 0 R${i ? ` /Prev ${ids[i - 1]} 0 R` : ''}${i < ids.length - 1 ? ` /Next ${ids[i + 1]} 0 R` : ''} /Dest [${pagIds[m.p]} 0 R /XYZ 0 ${f2(m.y)} 0] >>`));
    objs[ol - 1] = `<< /Type /Outlines /First ${ids[0]} 0 R /Last ${ids[ids.length - 1]} 0 R /Count ${ids.length} >>`;
    raiz += ` /Outlines ${ol} 0 R /PageMode /UseOutlines`;
  }
  objs[0] = raiz + ' /Lang (pt-BR) >>';
  objs[1] = `<< /Type /Pages /Kids [${pagIds.map((i) => i + ' 0 R').join(' ')}] /Count ${pagIds.length} >>`;
  const partes: Uint8Array[] = [latin('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')], offs: number[] = [];
  let pos = partes[0].length;
  objs.forEach((o, i) => { const b = juntar([enc.encode(`${i + 1} 0 obj\n`), typeof o === 'string' ? latin(o) : o, enc.encode('\nendobj\n')]); offs.push(pos); partes.push(b); pos += b.length; });
  partes.push(enc.encode(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${pos}\n%%EOF\n`));
  return juntar(partes);
}
