// Casca própria do Studio: menu lateral (Privado, Público e Gestão), rotas por hash, busca Ctrl K, avisos,
// tema e aviso de conexão. Substitui o shell React do legado; cada tela é montada pelo registro de páginas.
import logo from './logo.svg?raw';
import { esc, brl } from '../lib/formato';
import { banco, type Banco } from '../lib/db';
import { buscar, rotulo } from '../lib/servicos';
import { nomeProprio } from '../lib/arquivos';
import { abrirDialogo, devolverFoco, type DialogoComRetorno } from '../componentes';
import { ouvirHistorico, desfazerUltimo, refazerUltimo, podeDesfazer, podeRefazer } from '../lib/historico';
import type { Montar } from '../paginas/dom';
import { extrair, pdf, xlsx, pedidoParecer, lerParecer, comParecer, type Parecer } from '../lib/saidas';
import { perguntar, CONTEXTO } from '../lib/ia';
const AJUDA_PARECER = 'O Claude lê os dados desta tela e escreve síntese, análise, diagnóstico, ações e decisões, sem inventar nada. Leva de 10 a 60 segundos. Sem marcar, sai só o que está na tela.';

export interface Item { h: string; l: string; rotas: string[]; abas?: [string, string][] }
export interface Nicho { id: string; l: string; d: string; home: string; itens: Item[] }
/** Item de menu: uma tela só, ou várias reunidas em abas (a primeira é a de entrada). */
const it = (l: string, ...abas: [string, string][]): Item => ({ h: abas[0][0], l, rotas: abas.map((a) => a[0]), abas: abas.length > 1 ? abas : undefined });
/** Três frentes separadas: o negócio com marcas e agências (quem assina é empresa), o negócio com governo
 * (quem assina é órgão público) e a gestão, que soma as duas. Nenhuma tela de um lado mostra dado do outro. */
export const NICHOS: Nicho[] = [
  { id: 'privado', l: 'Privado', d: 'marcas e agências', home: 'alertas', itens: [
    it('Sinais do mercado', ['alertas', 'Alertas do dia'], ['central', 'Notícias e trocas de conta']),
    it('Mercado', ['bigdata', 'Anunciantes e pessoas'], ['mercado', 'Agências e contas'], ['contas', 'Contas cadastradas']),
    it('Prospecção', ['captacao', 'Captação'], ['agenda', 'Agenda de contatos'], ['disparos', 'Mesa comercial'], ['investigacao', 'Reação em cadeia']),
  ] },
  { id: 'publico', l: 'Público', d: 'governo', home: 'alertas-publicos', itens: [
    it('Alertas do governo', ['alertas-publicos', 'Alertas do governo']),
    it('Licitações', ['b2g', 'Radar, PCA e carteira']),
    it('Contratos públicos', ['vencedores', 'Vencedores'], ['contas-publicas', 'Contas públicas']),
  ] },
  { id: 'gestao', l: 'Gestão', d: 'os dois lados', home: 'semana', itens: [
    it('Semana comercial', ['semana', 'Semana comercial']),
    it('Funil e estratégia', ['funil', 'Funil e receita'], ['estrategia', 'SWOT e frentes']),
    it('Oferta da casa', ['tabela', 'Tabela de serviços'], ['casos', 'Casos'], ['biblioteca', 'Biblioteca']),
    it('Rotinas do Claude', ['rotinas', 'Rotinas do Claude']),
    it('Ajustes', ['ajustes', 'Ajustes e dados'], ['lixeira', 'Lixeira']),
  ] },
];
/** Rota → página registrada. */
export const PAGINA: Record<string, string> = {
  painel: 'inicio', central: 'central', alertas: 'alertas', 'alertas-publicos': 'alertas', bigdata: 'bigdata', investigacao: 'investigacao', agenda: 'agenda', casos: 'casos', captacao: 'captacao', disparos: 'disparos', mercado: 'mercado', b2g: 'licitacoes', vencedores: 'vencedores',
  contas: 'contas', 'contas-publicas': 'contas', estrategia: 'estrategia', funil: 'funil', rotinas: 'rotinas', tabela: 'tabela', ajustes: 'ajustes',
  biblioteca: 'biblioteca', lixeira: 'lixeira', semana: 'semana',
  sid: 'sid',
};
const APELIDOS: Record<string, string> = { diversificacao: 'funil', mapa: 'funil', frentes: 'estrategia', swot: 'estrategia', ia: 'estrategia', agencias: 'mercado', receitas: 'funil', pca: 'b2g' };
/** Cabeçalho das telas do Comercial que não trazem o próprio. */
export const CABECALHOS: Record<string, { e: string; t: string; d: string }> = {
  alertas: { e: 'Privado · Sinais do mercado', t: 'Alertas do dia', d: 'O que mudou entre marcas e agências e o que a Produceria faz a respeito: contas, verbas, pessoas e negócios, cada alerta com as pessoas envolvidas, a ação comercial proposta e a fonte. Chega todo dia de manhã, para o Sid.' },
  central: { e: 'Privado · Sinais do mercado', t: 'Notícias e trocas de conta', d: 'O que se move entre marcas e agências: quem ganhou conta, quem montou estrutura interna, notícias de negócio. Cada sinal pode virar alvo da Prospecção com um clique.' },
  bigdata: { e: 'Privado · Mercado', t: 'Quem anuncia, quem atende, quem decide', d: 'Os anunciantes que mais investem, as agências que atendem cada um e as pessoas responsáveis dos dois lados, ligados entre si e com a fonte de cada ligação. Clique num nome para ver a rede dele.' },
  mercado: { e: 'Privado · Mercado', t: 'Agências e contas', d: 'Agências, contas e movimentações do mercado publicitário, cada linha com a fonte. Quem acabou de ganhar conta precisa de capacidade de produção: é a hora de abordar.' },
  contas: { e: 'Privado · Mercado', t: 'Contas cadastradas', d: 'Quem atende cada marca, das trocas de conta da imprensa e das contas que a equipe cadastra ou importa, com serviço, valor e vigência quando divulgados.' },
  captacao: { e: 'Privado · Prospecção', t: 'Novos negócios', d: 'Quem procurar, por que agora e o que dizer. Os sinais saem dos seus dados; os alvos, de textos reais que você cola; a abordagem, da IA com as provas da casa. Nada é enviado sem você.' },
  agenda: { e: 'Privado · Prospecção', t: 'Quem contatar hoje', d: 'A cadência de cada alvo em ordem de prazo e prioridade. Registre cada contato aqui: a etapa avança sozinha, o próximo toque é sugerido pela cadência e a conversão por origem passa a ser medida.' },
  disparos: { e: 'Privado · Prospecção', t: 'Mesa comercial', d: 'Os contatos de todo o multiverso num lugar só: e-mail publicado (com fonte) e LinkedIn. A diretora comercial da casa escolhe a porta, a ponte e a oferta, escreve cada e-mail sob medida e, depois que você revisa e aprova, deixa o rascunho pronto no Gmail da PRODUCERIA. Por enquanto, nada é enviado pelo Studio.' },
  investigacao: { e: 'Privado · Prospecção', t: 'Reação em cadeia', d: 'O mapa da prospecção: parta da PRODUCERIA ou de qualquer empresa, agência ou pessoa e siga as ramificações (quem atende quem, quem trabalha onde, por onde passou, qual extinta virou qual). Cada ponto ganha uma força de possibilidade de negócio e vai direto para os Alvos.' },
  'alertas-publicos': { e: 'Público · Alertas do governo', t: 'Alertas do governo', d: 'O que mudou em governo, estatais e licitações e o que a Produceria faz a respeito, cada alerta com a fonte e a ação proposta. Mesma rotina diária dos alertas do lado privado, separada pelo lado do negócio.' },
  b2g: { e: 'Público · Licitações', t: 'Contratos com o governo', d: 'Radar do PNCP filtrado pelas atividades do hub, o que os órgãos planejam contratar (PCA), carteira de certames e habilitação das três empresas.' },
  vencedores: { e: 'Público · Contratos públicos', t: 'Quem já ganhou contrato público', d: 'Todos os contratos publicados no PNCP nos últimos 24 meses que tocam o que a Produceria faz: vencedor, valor, vigência e link. Daqui saem os órgãos com contrato vencendo, os preços de referência e as empresas vencedoras.' },
  'contas-publicas': { e: 'Público · Contratos públicos', t: 'Contas públicas', d: 'Quem detém cada contrato público, por órgão, serviço, valor e vigência, com os vencimentos dos próximos 12 meses. Inclui as contas públicas que a equipe cadastra ou importa.' },
  semana: { e: 'Gestão · Semana comercial', t: 'A semana em uma página', d: 'O ritual de segunda, somando os dois lados: meta e realizado, o que entrou, avançou e travou, sinais que esfriam, previsão do funil, ganhos e perdas e clientes parados.' },
  funil: { e: 'Gestão · Funil e estratégia', t: 'De onde vem a receita', d: 'Receita orçada por eixo (privado, público, internacional), concentração por cliente e o funil de oportunidades. Filtre por eixo para ver cada lado em separado.' },
  estrategia: { e: 'Gestão · Funil e estratégia', t: 'SWOT e frentes', d: 'Forças e fraquezas do hub, oportunidades e ameaças do mercado, cada item com evidência. Os cruzamentos viram frentes de receita.' },
  casos: { e: 'Gestão · Oferta da casa', t: 'Casos da casa', d: 'O portfólio que vira argumento de venda. Cada caso diz o que a Produceria fez, para quem e com que resultado.' },
  lixeira: { e: 'Gestão · Ajustes', t: 'O que foi apagado', d: 'Tudo o que é apagado no Studio fica aqui e pode ser restaurado por qualquer pessoa da equipe.' },
};

/** Hash → rota conhecida (ou o Início). */
export function rotaDe(hash: string): string {
  const h = hash.replace(/^#/, '').split(/[/?]/)[0];
  const r = APELIDOS[h] || h;
  return PAGINA[r] ? r : 'painel';
}
export const nichoDe = (rota: string) => NICHOS.find((n) => n.itens.some((i) => i.rotas.includes(rota)));

/** Atalhos da busca: o Início, cada tela do menu (com o lado a que pertence) e a ajuda. Sai do próprio menu, para nunca ficar desatualizado. */
const IR = [
  { tipo: 'Ir', titulo: 'Início · o que fazer agora', href: '#painel' },
  ...NICHOS.flatMap((n) => n.itens.flatMap((i) => (i.abas || [[i.h, i.l]]).map(([h, l]) => ({ tipo: 'Ir', titulo: `${n.l} · ${i.abas && l !== i.l ? i.l + ' › ' + l : l}`, href: '#' + h })))),
  { tipo: 'Ir', titulo: 'Atalhos de teclado', href: '#?' },
];
const sem = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const casa = (q: string, ...t: unknown[]) => { const termos = sem(q).split(/\s+/).filter(Boolean), alvo = sem(t.join(' ')); return termos.length > 0 && termos.every((x) => alvo.includes(x)); };
export interface Achado { tipo: string; titulo: string; sub?: string; href: string }
type Doc = Record<string, unknown> & { id: string };

/** Resultados da busca Ctrl K: telas, serviços da tabela, alvos, licitações, frentes e itens da SWOT. */
export function buscarTudo(q: string, d: { alvos: Doc[]; b2g: Doc[]; frentes: Doc[]; swot: Doc[] }): Achado[] {
  // sem texto: as telas e uma amostra de cada base, por categoria, para mostrar tudo o que dá para procurar
  if (!q.trim()) return [
    ...[...d.alvos].filter((a) => a.status !== 'Descartado').slice(0, 6).map((a) => ({ tipo: 'Alvo', titulo: String(a.nome), sub: String(a.status || ''), href: '#captacao' })),
    ...[...d.b2g].filter((o) => o.triagem !== 'Descartar').sort((x, y) => Number(y.score || 0) - Number(x.score || 0)).slice(0, 6).map((o) => ({ tipo: 'Licitação', titulo: String(o.objeto || '').slice(0, 100), sub: String(o.orgao || ''), href: '#b2g' })),
    ...d.frentes.slice(0, 6).map((f) => ({ tipo: 'Frente', titulo: String(f.nome), href: '#estrategia' })),
    ...d.swot.slice(0, 4).map((s) => ({ tipo: 'SWOT', titulo: String(s.texto), href: '#estrategia' })), ...IR];
  const r: Achado[] = IR.filter((x) => casa(q, x.titulo));
  for (const s of buscar(q, 6)) r.push({ tipo: 'Serviço', titulo: rotulo(s), sub: `ID ${s.id} · ${brl(s.ref)}`, href: '#tabela' });
  for (const a of d.alvos) if (casa(q, a.nome, a.contato, a.gatilho)) r.push({ tipo: 'Alvo', titulo: String(a.nome), sub: String(a.status || ''), href: '#captacao' });
  for (const o of d.b2g) if (casa(q, o.objeto, o.orgao)) r.push({ tipo: 'Licitação', titulo: String(o.objeto || '').slice(0, 100), sub: String(o.orgao || ''), href: '#b2g' });
  for (const f of d.frentes) if (casa(q, f.nome)) r.push({ tipo: 'Frente', titulo: String(f.nome), href: '#estrategia' });
  for (const s of d.swot) if (casa(q, s.texto)) r.push({ tipo: 'SWOT', titulo: String(s.texto), href: '#estrategia' });
  return r.slice(0, 30);
}

const VISTO = 'studio.avisos.visto';
const lerVisto = () => { try { return localStorage.getItem(VISTO) || ''; } catch { return ''; } };
export const quandoAviso = (em: string, agora = Date.now()) => { const m = (agora - new Date(em).getTime()) / 6e4; return m < 1 ? 'agora' : m < 60 ? `há ${Math.floor(m)} min` : m < 1440 ? `há ${Math.floor(m / 60)} h` : new Date(em).toLocaleDateString('pt-BR'); };

export function iniciarCasca(raiz: HTMLElement, paginas: Record<string, Montar>, estilos: () => void) {
  try { const t = localStorage.getItem('studio-tema'); if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t); } catch { /* sem armazenamento */ }
  estilos();
  raiz.innerHTML = `<div class="topbar"><a class="mark" href="#painel" aria-label="PRODUCERIA, Início">${logo}</a><button type="button" class="btn ghost sm" id="csMenu" aria-expanded="false" aria-controls="csRail">Menu</button></div>
  <div class="shell"><aside class="rail" id="csRail" aria-label="Navegação">
    <a class="mark" href="#painel" aria-label="PRODUCERIA, Início">${logo}</a>
    <span class="caption">PRODUCERia Studio · Das ideias à produção.</span>
    <button type="button" class="rail-avisos" id="csAv" aria-haspopup="dialog"></button>
    <a class="rail-inicio" href="#painel" id="csIni">Início <span class="caption">o que fazer agora</span></a>
    <div class="nichos" role="tablist" aria-label="Lado do negócio" id="csN"></div><span class="caption nichos-d" id="csND"></span>
    <nav id="csNav" aria-label="Telas"></nav>
    <button type="button" class="rail-busca" id="csBusca"><span>Buscar ou ir para…</span><span class="k">Ctrl K</span></button>
    <button type="button" class="rail-busca cs-ajuda-b" id="csAjB"><span>Atalhos e como voltar</span><span class="k">?</span></button>
    <div class="cs-pe"><span class="caption" id="csDados">Conectando…</span><button type="button" class="btn ghost sm" id="csFechar" hidden>Fechar menu</button></div>
  </aside><main class="main" id="conteudo" tabindex="-1"></main></div>
  <div class="mc cs-camadas"><dialog id="csAvD" class="cs-avisos" aria-labelledby="csAvT"></dialog></div>
  <div class="undo-bar" role="status" aria-live="polite" id="csUndo" hidden><span class="undo-ok" aria-hidden="true">✓</span><span id="csUndoT"></span><button type="button" id="csDesf">Desfazer</button><button type="button" id="csRef" hidden>Refazer</button><button type="button" class="x" id="csUndoX" aria-label="Fechar">×</button></div>
  <div class="mc cs-camadas"><dialog id="csAjuda" aria-labelledby="csAjT"><div class="dh"><div><span class="lab">Studio</span><h2 class="d d-sub" id="csAjT">Atalhos e como voltar</h2></div><button type="button" class="x" id="csAjX" aria-label="Fechar">×</button></div>
    <table class="vc-t cs-atalhos"><tbody>
      <tr><th scope="row"><kbd>Ctrl</kbd> <kbd>K</kbd></th><td>Buscar ou ir para qualquer tela</td></tr>
      <tr><th scope="row"><kbd>Ctrl</kbd> <kbd>Z</kbd></th><td>Desfazer a última alteração (fora de um campo de texto)</td></tr>
      <tr><th scope="row"><kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>Z</kbd></th><td>Refazer</td></tr>
      <tr><th scope="row">← Voltar <span class="muted">ou</span> <kbd>Alt</kbd> <kbd>←</kbd></th><td>Volta para a tela ou aba anterior. O botão fica no topo de toda tela e diz para onde volta</td></tr>
      <tr><th scope="row"><kbd>Esc</kbd></th><td>Fecha janela, busca ou menu</td></tr>
      <tr><th scope="row"><kbd>?</kbd></th><td>Mostra esta ajuda</td></tr>
    </tbody></table>
    <p class="note">Apagou algo sem querer? Use Desfazer logo em seguida, ou abra <a class="cn-f" href="#lixeira">Gestão › Ajustes › Lixeira</a>: tudo o que é apagado fica lá e pode ser restaurado. Descartes (alvos, licitações, oportunidades perdidas) não apagam: aparecem nos filtros "Descartados" ou "Perdidas" de cada tela, com Reabrir.</p></dialog></div>
  <div class="toast" role="status" id="csToast" hidden></div><div class="aviso-fixo" role="alert" id="csOff" hidden>Sem conexão. As alterações não serão salvas até voltar.</div>
  <div class="paleta-fundo" id="csPal" hidden><div class="paleta" role="dialog" aria-modal="true" aria-label="Buscar e ir"><input class="paleta-inp" id="csPalQ" placeholder="Buscar serviço, alvo, licitação, frente… ou ir para uma tela" aria-label="Buscar" aria-controls="csPalL" role="combobox" aria-expanded="true" autocomplete="off"><div class="paleta-lista" role="listbox" id="csPalL"></div><div class="paleta-pe caption">↑↓ escolher · Enter abrir · Esc fechar</div></div></div>`;
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => raiz.querySelector(s) as T;
  const main = $('#conteudo'), rail = $('#csRail'), D = $<DialogoComRetorno>('#csAvD');
  let desmontar: (() => void) | void | null = null, rotaAtual = '', nicho = (() => { try { return localStorage.getItem('studio.nicho') || 'privado'; } catch { return 'comercial'; } })();
  let db: Banco | null = null, avisos: Doc[] = [], visto = lerVisto(), soMeus = false, meuNome = '', inicio = new Date().toISOString(), toastT: ReturnType<typeof setTimeout> | null = null;
  const vistos = new Set<string>();
  const dados = { alvos: [] as Doc[], b2g: [] as Doc[], frentes: [] as Doc[], swot: [] as Doc[] };
  let achados: Achado[] = [], sel = 0, voltarFoco: HTMLElement | null = null;
  const pilha: { h: string; t: string }[] = [];
  let cacheParecer: { chave: string; p: Parecer; em: number } | null = null;
  const comPar = () => { try { return localStorage.getItem('studio.parecer') !== '0'; } catch { return true; } };
  devolverFoco(D, () => $('#csAv'));

  function toast(t: string) { const el = $('#csToast'); el.textContent = t; el.hidden = false; if (toastT) clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 3600); }
  function menu(aberto: boolean) { rail.classList.toggle('open', aberto); $('#csMenu').setAttribute('aria-expanded', String(aberto)); $('#csFechar').hidden = !aberto; if (aberto) $<HTMLElement>('#csRail a, #csRail button').focus(); }

  function navegar() {
    const rota = rotaDe(location.hash), n = nichoDe(rota);
    if (n) { nicho = n.id; try { localStorage.setItem('studio.nicho', n.id); } catch { /* sem armazenamento */ } }
    const atual = NICHOS.find((x) => x.id === nicho) || NICHOS[0], item = atual.itens.find((i) => i.rotas.includes(rota));
    $('#csN').innerHTML = NICHOS.map((x) => `<button type="button" role="tab" aria-selected="${x.id === atual.id}" class="${x.id === atual.id ? 'on' : ''}" data-nicho="${x.id}" title="${x.l}: ${x.d}">${x.l}</button>`).join('');
    $('#csND').textContent = `${atual.l}: ${atual.d}`;
    $('#csNav').innerHTML = atual.itens.map((i) => `<a href="#${i.h}"${i.rotas.includes(rota) ? ' aria-current="page"' : ''}><span style="flex:1">${i.l}</span></a>`).join('');
    const ini = $('#csIni'); ini.classList.toggle('on', rota === 'painel'); if (rota === 'painel') ini.setAttribute('aria-current', 'page'); else ini.removeAttribute('aria-current');
    menu(false);
    if (rota === rotaAtual) return;
    rotaAtual = rota;
    try { if (typeof desmontar === 'function') desmontar(); } catch { /* a tela já saiu */ }
    const cab = CABECALHOS[rota], titulo = cab?.t || (rota === 'sid' ? 'Alerta B2B do Sid' : '') || item?.l || 'Início';
    if (pilha.length > 1 && pilha[pilha.length - 2].h === rota) pilha.pop(); else pilha.push({ h: rota, t: titulo });
    if (pilha.length > 30) pilha.splice(0, pilha.length - 30);
    const ant = pilha.length > 1 ? pilha[pilha.length - 2] : null, casa = rota === atual.home ? 'painel' : atual.home;
    const volta = ant ? `<button type="button" class="cs-volta" id="csVolta" title="Voltar para ${esc(ant.t)} (Alt ←)"><span aria-hidden="true">←</span> Voltar<span class="cs-volta-t"> · ${esc(ant.t)}</span></button>`
      : rota !== 'painel' ? `<a class="cs-volta" href="#${casa}"><span aria-hidden="true">←</span> ${casa === 'painel' ? 'Início' : `${esc(atual.l)} › ${esc(CABECALHOS[casa]?.t || atual.itens[0].l)}`}</a>` : '';
    main.innerHTML = volta + (item?.abas ? `<nav class="tabs cs-abas" aria-label="${esc(item.l)}">${item.abas.map(([h, l]) => `<a class="tab${h === rota ? ' on' : ''}" href="#${h}"${h === rota ? ' aria-current="page"' : ''}>${esc(l)}</a>`).join('')}</nav>` : '')
      + (cab ? `<header class="page-head"><span class="eyebrow">${esc(cab.e)}</span><h1 class="d d-title">${esc(cab.t)}</h1><p class="lead measure muted">${esc(cab.d)}</p></header>` : '')
      + `<div class="cs-exp" role="group" aria-label="Relatório desta tela"><span class="caption muted">Relatório desta tela, com os filtros</span><label class="cs-par caption" title="${esc(AJUDA_PARECER)}"><input type="checkbox" id="csPar"${comPar() ? ' checked' : ''}> com parecer: análise, diagnóstico, ações e decisões</label><span class="cs-exp-b"><button type="button" class="chip" data-exp="pdf">PDF</button><button type="button" class="chip" data-exp="xlsx">Excel</button></span></div>`
      + '<div class="mc cn" id="csPag"></div>';
    const alvo = $('#csPag'), m = paginas[PAGINA[rota]];
    alvo.dataset.th = document.documentElement.getAttribute('data-theme') || '';
    try { desmontar = m ? m(alvo) : null; }
    catch (e) { console.error(e); alvo.innerHTML = '<div class="wrap"><div class="empty"><h2 class="d d-sub">Esta página não carregou</h2><p class="note">Recarregue o Studio. Se continuar, avise quem cuida do sistema.</p></div></div>'; }
    window.scrollTo(0, 0);
    document.title = `${titulo} · PRODUCERia Studio`;
  }

  // ---------------------------------------------------------------- saídas: PDF e Excel do que está na tela
  async function parecerDe(R: ReturnType<typeof extrair>): Promise<Parecer | null> {
    const chave = rotaAtual + '|' + JSON.stringify(R);
    if (cacheParecer && cacheParecer.chave === chave && Date.now() - cacheParecer.em < 15 * 6e4) return cacheParecer.p;
    const p = lerParecer(await perguntar(pedidoParecer(R, CONTEXTO), { json: true, tier: 'complex' }));
    if (p) cacheParecer = { chave, p, em: Date.now() };
    return p;
  }
  async function exportar(b: HTMLButtonElement, tipo: 'pdf' | 'xlsx') {
    const base = extrair(main);
    let R: Parameters<typeof pdf>[0] = { ...base, em: new Date(), versao: (window as { __studio?: { versao: string } }).__studio?.versao, endereco: '#' + rotaAtual };
    if (!R.kpis.length && !R.blocos.some((x) => x.t !== 'secao')) { toast('Esta tela ainda não tem dados para exportar.'); return; }
    const botoes = [...main.querySelectorAll<HTMLButtonElement>('[data-exp]')];
    botoes.forEach((x) => { x.disabled = true; }); const txt = b.textContent;
    try {
      if ($<HTMLInputElement>('#csPar')?.checked) {
        b.textContent = 'Analisando…';
        try { const p = await parecerDe(base); if (p) R = comParecer({ ...R, parecer: p }); else toast('O parecer não veio completo; o relatório sai só com os dados.'); }
        catch (e) { toast(((e as Error).message || 'Sem parecer agora.') + ' O relatório sai só com os dados.'); }
      }
      b.textContent = 'Gerando…';
      const d = (await window.claude?.use('downloads')) as { save(o: { filename: string; data: Uint8Array }): Promise<{ status?: string } | void> } | undefined;
      if (!d) { toast('Download disponível só com o Studio aberto no Claude.'); return; }
      const dados = tipo === 'pdf' ? await pdf(R) : await xlsx(R);
      const nome = `produceria-${rotaAtual}-${R.em.toISOString().slice(0, 10)}.${tipo}`;
      const r = await d.save({ filename: nome, data: dados });
      if (r && r.status === 'saved') toast('Arquivo salvo: ' + nome);
    } catch (e) {
      const c = (e as { code?: string })?.code;
      if (c !== 'declined') toast(c === 'rate_limited' ? 'Já há um download esperando confirmação.' : c === 'extension_not_enabled' || c === 'rejected_extension' ? 'Este formato não está liberado nesta janela.' : 'Não foi possível gerar o arquivo agora.');
    } finally { botoes.forEach((x) => { x.disabled = false; }); b.textContent = txt; }
  }
  main.addEventListener('click', (ev) => { const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-exp]'); if (b) exportar(b, b.dataset.exp as 'pdf' | 'xlsx'); });
  main.addEventListener('change', (ev) => { const t = ev.target as HTMLInputElement; if (t.id === 'csPar') try { localStorage.setItem('studio.parecer', t.checked ? '1' : '0'); } catch { /* sem armazenamento */ } });

  // ---------------------------------------------------------------- avisos
  const naoLidos = () => avisos.filter((a) => String(a.em) > visto && (!a.para || !meuNome || a.para === meuNome)).length;
  function botaoAvisos() {
    const n = naoLidos(), b = $('#csAv');
    b.className = 'rail-avisos' + (n ? ' novo' : '');
    b.setAttribute('aria-label', `Avisos: ${n} não lido(s)`);
    b.innerHTML = `<span>Avisos</span>${n ? `<span class="badge num">${n > 99 ? '99+' : n}</span>` : '<span class="caption">em dia</span>'}`;
  }
  function listaAvisos() {
    const L = [...avisos].sort((a, b) => String(b.em).localeCompare(String(a.em))).filter((a) => !soMeus || !a.para || a.para === meuNome).slice(0, 60);
    const corpo = D.querySelector('#csAvL'); if (!corpo) return;
    corpo.innerHTML = L.length ? `<ul class="vc-l">${L.map((a) => `<li><a class="cs-aviso${String(a.em) > visto ? ' novo' : ''}" href="${esc(a.link || '#painel')}" data-fecha="1"><span class="aviso-tipo">${a.tipo === 'rotina' ? 'Rotina' : a.tipo === 'equipe' ? 'Equipe' : 'Studio'}</span><span class="vc-c"><b>${esc(a.titulo)}</b>${a.texto ? `<span class="note cs-pre">${esc(a.texto)}</span>` : ''}<span class="note">${quandoAviso(String(a.em))}${a.de ? ' · ' + esc(a.de) : ''}${a.para ? ' · para ' + esc(a.para) : ''}</span></span></a></li>`).join('')}</ul>`
      : '<p class="note">Nenhum aviso ainda. As rotinas do Claude e as ações da equipe (proposta, novo cliente, rotina acionada) aparecem aqui.</p>';
  }
  function abrirAvisos() {
    abrirDialogo(D, `<div class="dh"><div><span class="lab">Rotinas do Claude e equipe</span><h2 class="d d-sub" id="csAvT">Avisos</h2></div><button type="button" class="x" id="csAvX" aria-label="Fechar">×</button></div>
    <div class="acts"><button type="button" class="chip" data-meus="0" aria-pressed="${!soMeus}">Todos</button>${meuNome ? `<button type="button" class="chip" data-meus="1" aria-pressed="${soMeus}">Para ${esc(meuNome)}</button>` : ''}<button type="button" class="lnk" id="csAvLido">Marcar como lidos</button></div><div id="csAvL"></div>`, $('#csAv'), '#csAvX');
    listaAvisos();
  }
  function marcarLidos() { visto = new Date().toISOString(); try { localStorage.setItem(VISTO, visto); } catch { /* sem armazenamento */ } botaoAvisos(); listaAvisos(); }
  D.addEventListener('close', marcarLidos);
  D.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t.closest('#csAvX')) { D.close(); return; }
    if (t.closest('#csAvLido')) { marcarLidos(); return; }
    const m = t.closest<HTMLElement>('[data-meus]'); if (m) { soMeus = m.dataset.meus === '1'; D.querySelectorAll('[data-meus]').forEach((b) => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.meus === m.dataset.meus))); listaAvisos(); return; }
    if (t.closest('[data-fecha]')) D.close();
  });

  // ---------------------------------------------------------------- desfazer
  let undoT: ReturnType<typeof setTimeout> | null = null;
  function barra(texto: string) {
    $('#csUndoT').textContent = texto;
    $<HTMLButtonElement>('#csDesf').disabled = !podeDesfazer();
    $('#csRef').hidden = !podeRefazer();
    $('#csUndo').hidden = false;
    if (undoT) clearTimeout(undoT);
    undoT = setTimeout(() => { $('#csUndo').hidden = true; }, 8000);
  }
  ouvirHistorico((p, tipo) => barra(tipo === 'novo' ? p!.rotulo : tipo === 'desfeito' ? `Desfeito: ${p!.rotulo}` : `Refeito: ${p!.rotulo}`));
  async function voltar(refaz = false) {
    try { const p = refaz ? await refazerUltimo() : await desfazerUltimo(); if (!p) barra(refaz ? 'Nada para refazer' : 'Nada para desfazer nesta sessão. Veja a Lixeira.'); }
    catch { barra('Não foi possível desfazer agora. Tente de novo.'); }
  }
  $('#csDesf').addEventListener('click', () => voltar());
  $('#csRef').addEventListener('click', () => voltar(true));
  $('#csUndoX').addEventListener('click', () => { $('#csUndo').hidden = true; });
  const A = $<DialogoComRetorno>('#csAjuda');
  devolverFoco(A, () => $('#csAjB'));
  const ajuda = () => abrirDialogo(A, A.innerHTML, document.activeElement as HTMLElement, '#csAjX');
  A.addEventListener('click', (ev) => { const t = ev.target as HTMLElement; if (t.closest('#csAjX') || t.closest('a')) A.close(); });

  // ---------------------------------------------------------------- busca
  function paleta(aberta: boolean) {
    const p = $('#csPal');
    if (aberta) { voltarFoco = document.activeElement as HTMLElement; p.hidden = false; const q = $<HTMLInputElement>('#csPalQ'); q.value = ''; sel = 0; resultados(); q.focus(); }
    else { p.hidden = true; voltarFoco?.focus?.(); }
  }
  function resultados() {
    achados = buscarTudo($<HTMLInputElement>('#csPalQ').value, dados);
    const q = $<HTMLInputElement>('#csPalQ').value;
    const GRUPO: Record<string, [string, number]> = { Ir: ['Telas', IR.length], Serviço: ['Serviços da tabela', 0], Alvo: ['Alvos da Captação', dados.alvos.length], Licitação: ['Licitações', dados.b2g.length], Frente: ['Frentes', dados.frentes.length], SWOT: ['Estratégia', dados.swot.length] };
    const cab = (a: Achado, i: number) => { if (i && achados[i - 1].tipo === a.tipo) return ''; const [nome, total] = GRUPO[a.tipo] || [a.tipo, 0], n = achados.filter((x) => x.tipo === a.tipo).length; return `<p class="paleta-g" role="presentation">${esc(nome)} <span>${!q && total > n ? `${n} de ${total} · digite para achar o resto` : n}</span></p>`; };
    $('#csPalL').innerHTML = achados.length ? achados.map((a, i) => cab(a, i) + `<button type="button" role="option" id="csOp${i}" aria-selected="${i === sel}" class="paleta-item${i === sel ? ' on' : ''}" data-i="${i}"><span class="paleta-tipo">${esc(a.tipo)}</span><span style="min-width:0"><span class="small" style="display:block;font-weight:500">${esc(a.titulo)}</span>${a.sub ? `<span class="caption">${esc(a.sub)}</span>` : ''}</span></button>`).join('') : `<p class="caption" style="padding:16px">Nada com “${esc(q)}”.</p>`;
    $('#csPalQ').setAttribute('aria-activedescendant', achados.length ? 'csOp' + sel : '');
    $(`#csOp${sel}`)?.scrollIntoView({ block: 'nearest' });
  }
  const ir = (a: Achado) => { paleta(false); if (a.href === '#?') { ajuda(); return; } location.hash = a.href.slice(1); };
  $('#csPalQ').addEventListener('input', () => { sel = 0; resultados(); });
  $('#csPalQ').addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { ev.preventDefault(); paleta(false); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); sel = Math.min(achados.length - 1, sel + 1); resultados(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); sel = Math.max(0, sel - 1); resultados(); }
    else if (ev.key === 'Enter' && achados[sel]) { ev.preventDefault(); ir(achados[sel]); }
  });
  $('#csPal').addEventListener('mousedown', (ev) => { if (ev.target === ev.currentTarget) paleta(false); });
  $('#csPalL').addEventListener('click', (ev) => { const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-i]'); if (b) ir(achados[Number(b.dataset.i)]); });
  $('#csPalL').addEventListener('mousemove', (ev) => { const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-i]'); if (b && Number(b.dataset.i) !== sel) { sel = Number(b.dataset.i); resultados(); } });

  // ---------------------------------------------------------------- eventos gerais
  raiz.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    const n = t.closest<HTMLElement>('[data-nicho]');
    if (n) { const x = NICHOS.find((y) => y.id === n.dataset.nicho)!; nicho = x.id; location.hash = x.home; return; }
    if (rail.classList.contains('open') && !t.closest('#csRail') && !t.closest('#csMenu')) { menu(false); return; }
    if (t.closest('#csMenu')) { menu(true); return; }
    if (t.closest('#csFechar')) { menu(false); $('#csMenu').focus(); return; }
    if (t.closest('#csBusca')) { paleta(true); return; }
    if (t.closest('#csAjB')) { ajuda(); return; }
    if (t.closest('#csVolta')) { history.back(); return; }
    if (t.closest('#csAv')) abrirAvisos();
  });
  window.addEventListener('hashchange', navegar);
  window.addEventListener('keydown', (ev) => {
    const alvo = ev.target as HTMLElement, digitando = !!alvo && (alvo.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(alvo.tagName));
    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); paleta($('#csPal').hidden); }
    else if (ev.altKey && ev.key === 'ArrowLeft' && !digitando && pilha.length > 1) { ev.preventDefault(); history.back(); }
    else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z' && !digitando) { ev.preventDefault(); voltar(ev.shiftKey); }
    else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'y' && !digitando) { ev.preventDefault(); voltar(true); }
    else if (ev.key === '?' && !digitando && !ev.metaKey && !ev.ctrlKey) { ev.preventDefault(); ajuda(); }
    else if (ev.key === 'Escape' && rail.classList.contains('open')) { menu(false); $('#csMenu').focus(); }
  });
  const conexao = () => { $('#csOff').hidden = navigator.onLine !== false; };
  window.addEventListener('online', conexao); window.addEventListener('offline', conexao); conexao();

  botaoAvisos(); navegar();
  (async () => {
    db = await banco();
    $('#csDados').textContent = db ? 'Dados compartilhados com a equipe' : 'Dados só nesta sessão';
    meuNome = await nomeProprio();
    // O Sid abre o Studio direto no alerta dele (só quando chega sem endereço de tela).
    if (!location.hash && /^sid\b/i.test(meuNome)) location.hash = '#sid';
    if (!db) return;
    db.collection<Doc>('notificacoes').onSnapshot((s) => {
      avisos = s.docs.map((d) => ({ ...d.data(), id: d.id }));
      for (const a of avisos) if (String(a.em) > inicio && !vistos.has(a.id)) { vistos.add(a.id); if (!a.para || !meuNome || a.para === meuNome) toast(`🔔 ${a.titulo}`); }
      botaoAvisos(); if (D.open) listaAvisos();
    }, () => {});
    for (const c of ['alvos', 'b2g', 'frentes', 'swot'] as const) db.collection<Doc>(c).onSnapshot((s) => { dados[c] = s.docs.map((d) => ({ ...d.data(), id: d.id })); }, () => {});
  })();
  return { navegar };
}
