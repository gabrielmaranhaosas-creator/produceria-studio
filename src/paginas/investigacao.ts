// Investigação: a reação em cadeia da prospecção. Parte de um ponto (a PRODUCERIA ou qualquer empresa, agência ou
// pessoa do Big Data) e abre as ramificações: quem atende quem, quem trabalha onde, por onde cada um passou, qual
// agência extinta virou qual. Cada ponto ganha uma nota de possibilidade de negócio e pode ir direto para a Captação.
import { esc, dt } from '../lib/formato';
import { hoje as hojeISO, addDias } from '../lib/datas';
import { slug, mesmaEmpresa } from '../lib/nomes';
import { banco, lerBase, type Colecao } from '../lib/db';
import { montarGrafo, NIVEIS, type MercadoBase, type MovimentoBase, type EmpresaMapa, type AgenciaMapa, type PessoaMapa } from '../lib/grafo';
import { semEmpresa, linkedinDoNo, buscaLinkedin, validarLinkedin, coberturaLinkedin, proximaAcao, ROT_ACAO, type ProximaAcao, montarUniverso, reacao, caminho, leads, buscarNo, linhagem, novidades, chegadas, multiverso, ordenarReacao, dadosDoArquivo, ilhas, atalhos, ehEquipe, ORIGEM, TIPOS_LIGACAO, type Novidades, type Ramo, type Universo, type Reacao, type NoU, type PessoaInv, type OrgInv, type Multiverso, type LigacaoInv, type Missao, type TipoLigacao } from '../lib/investigacao';
import { htmlDoMapa, fontesDaPagina } from '../lib/mapa-arquivo';
import { baixarArquivo } from './oficina';
import type { Alvo } from '../lib/tipos';
import { contatoDaOrg, levarPara, focoPendente, FOCO_MV, type ContatoOrg } from '../lib/comercial';
import { seletor, elDe, comId, mensagem } from './dom';
import { kpis, numero, vazio, sugerir, irPara } from '../componentes';

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'fonte'; } };
const link = (u: string | undefined, t: string) => (u && /^https?:/.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)} ↗<span class="sr"> (abre em nova aba)</span></a>` : '');
const curto = (s = '', n = 70) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const ROT: Record<string, string> = Object.fromEntries(NIVEIS.map(([n, t]) => [n, t]));
const TIPO: Record<string, string> = { origem: 'Ponto zero', empresa: 'Anunciante', agencia: 'Agência', pessoa: 'Pessoa' };
const GER = ['Ponto de partida', '1ª ramificação', '2ª ramificação', '3ª ramificação', '4ª ramificação'];
const LIMITES = [10, 14, 18, 14];
/** Nome da ramificação, também além da 4ª (no "Tudo" a reação vai até onde as ligações alcançam). */
const gerRot = (g: number) => GER[g] || `${g}ª ramificação`;
/** "1 pessoa" / "2 pessoas" */
const pl = (n: number, um: string, varios: string) => (n === 1 ? um : varios);
const ROT_MISSAO: Record<Missao['tipo'], string> = { juntar: 'Juntar', trajetoria: 'Trajetória', equipe: 'Equipe', agencia: 'Agência', setor: 'Pista' };

export function montar(root: HTMLElement): () => void {
  root.innerHTML = `<div class="wrap iv">
 <section class="kpis" id="ivK" aria-label="Tamanho da reação"></section>
 <section class="iv-ctl" aria-label="Ponto de partida">
  <div class="iv-eq"><span class="lab">Rastro</span><div class="iv-rastro" id="ivR"></div></div>
  <div class="f iv-busca"><label for="ivQ">Buscar no multiverso</label><input id="ivQ" type="search" placeholder="Digite um nome: o mapa vai até ele" autocomplete="off" aria-controls="ivS"><div class="iv-sug" id="ivS" role="list"></div></div>
  <div class="iv-opc">
   <div class="seg sm" id="ivV" role="group" aria-label="Visão do mapa"><button type="button" data-visao="multiverso" aria-pressed="true">Multiverso</button><button type="button" data-visao="colunas" aria-pressed="false">Colunas</button></div>
   <div class="seg sm" id="ivA" role="group" aria-label="Abertura dos ramos"><button type="button" data-ab="1" aria-pressed="true" title="Os pontos mais fortes de cada ramificação">Essencial</button><button type="button" data-ab="2" aria-pressed="false" title="Quase o dobro de pontos por ramificação">Ampla</button><button type="button" data-ab="3" aria-pressed="false" title="Todos os pontos alcançáveis, sem corte">Tudo</button></div>
   <button type="button" class="iv-fo" id="ivFo" data-fora aria-pressed="false" title="Mostrar no multiverso os pontos sem ligação com o ponto de partida">Fora de alcance <b class="num" id="ivFoN"></b></button>
  </div>
  <button type="button" class="iv-baixar" id="ivB" data-baixar>Baixar o mapa interativo</button>
 </section>
 <p class="note iv-dica" id="ivDica"></p>
 <div class="iv-mesa" id="ivMesa">
  <div class="iv-rd" id="ivRd" role="region" aria-label="Multiverso: o ponto de partida no centro, uma volta por ramificação"><svg class="iv-rd-s" id="ivRdS" role="group" aria-label="Pontos da reação"><g id="ivRdG"></g></svg>
   <div class="iv-rd-z" role="group" aria-label="Zoom"><button type="button" data-zoom="1.4" aria-label="Aproximar">+</button><button type="button" data-zoom="0.7" aria-label="Afastar">−</button><button type="button" data-zoom="0" aria-label="Ver a reação inteira">⌂</button></div>
   <div class="iv-rd-leg" role="group" aria-label="Mostrar no mapa"><span class="iv-rd-lt">Mostrar</span><button type="button" data-tf="ag" aria-pressed="true"><i class="ag"></i>agências</button><button type="button" data-tf="em" aria-pressed="true"><i class="em"></i>anunciantes</button><button type="button" data-tf="pe" aria-pressed="true"><i class="pe"></i>pessoas</button><button type="button" data-tf="ct" aria-pressed="true"><i class="ct"></i>contratam produção</button><button type="button" class="iv-pg" id="ivPg" data-pg aria-pressed="false" title="Mostrar só quem contrata produção gráfica: pessoas pelo cargo (produtor gráfico, trade, PDV, visual merchandising), casas onde elas estão e marcas de ponto de venda. Gráficas são fornecedoras e ficam de fora."><i class="pg"></i>contratam produção gráfica <b class="num" id="ivPgN"></b></button><button type="button" class="iv-pg" id="ivSl" data-semli aria-pressed="false" title="Mostrar só os pontos sem LinkedIn confirmado: a fila do pente fino no mapa"><i class="sl"></i>sem LinkedIn <b class="num" id="ivSlN"></b></button><span class="iv-rd-lt iv-rd-rk"><i aria-hidden="true">1</i>os 10 mais fortes do radar</span></div>
   <div class="iv-tip" id="ivTip" role="tooltip" hidden></div></div>
  <div class="iv-rolo" id="ivRolo" tabindex="0" role="region" aria-label="Quadro da reação em cadeia, rola por dentro"><section class="iv-quadro" id="ivQd"></section></div>
  <aside class="iv-ficha" id="ivFi" aria-live="polite" aria-label="Dossiê do ponto escolhido"></aside>
 </div>
 <p class="sr" id="ivLive" aria-live="polite"></p>
 <section class="iv-hoje" id="ivH" aria-label="O que chegou no mapa" hidden></section>
 <section class="iv-pon" id="ivPt" aria-labelledby="ivPtT"></section>
 <section class="iv-rdr" aria-labelledby="ivLT"><h2 class="iv-h" id="ivLT">Radar de prospecção</h2><p class="note">As possibilidades de negócio desta reação, da mais forte para a mais fraca, cada uma com a próxima ação: pedir apresentação a quem da equipe conhece, abordar direto pelo contato publicado ou, sem nenhum dos dois, achar o contato antes. Pronto quer dizer caminho de contato e um sinal recente (conta nova, troca de agência, notícia).</p>
  <div class="iv-fu" id="ivFu" role="group" aria-label="Funil do radar: clique para filtrar"></div>
  <div class="seg sm" id="ivLF" role="group" aria-label="Mostrar no radar"><button type="button" data-lf="" aria-pressed="true">Tudo</button><button type="button" data-lf="pronto" aria-pressed="false">Prontos</button><button type="button" data-lf="apresentar" aria-pressed="false">Pedir apresentação</button><button type="button" data-lf="abordar" aria-pressed="false">Abordar direto</button><button type="button" data-lf="achar" aria-pressed="false">Achar o contato</button><button type="button" data-lf="novo" aria-pressed="false">Novos</button></div><p class="note" id="ivLE"></p><ol class="iv-radar rel-lista" id="ivL"></ol><p class="iv-radar-mais" id="ivLM"></p></section>
 <section class="iv-li" id="ivLi" aria-labelledby="ivLiT"></section>
</div>`;
  const $ = seletor(root);
  let mercado: MercadoBase | null = null, movs: MovimentoBase[] = [], emp: (EmpresaMapa & OrgInv)[] = [], ags: (AgenciaMapa & OrgInv)[] = [], pes: PessoaInv[] = [], alvos: Alvo[] = [];
  let U: Universo = montarUniverso({ empresas: [], agencias: [], pessoas: [], orgsInv: [] });
  let R: Reacao = reacao(U, ORIGEM), M: Multiverso = multiverso(U, ORIGEM, R), G: Reacao['geracoes'] = ordenarReacao(R), sel = '', ab = 1, lf = '', lim = 10, rastroIds: string[] = [ORIGEM], colAlvos: Colecao<Alvo> | null = null;
  const offs: (() => void)[] = [];
  // pontes: ligações registradas no Studio, a aba do painel e o rascunho do formulário (sobrevive às atualizações)
  let ligs: LigacaoInv[] = [], colLig: Colecao<LigacaoInv> | null = null, ptAba: 'fora' | 'longe' = 'fora', ptLim = 6, ligDe = '';
  let rasc: { tipo: TipoLigacao; q: string; para: string; quem: string; fonte: string; msg: string } = { tipo: 'trabalha', q: '', para: '', quem: '', fonte: '', msg: '' };
  // o que chegou: faixa "Hoje no mapa", etiqueta "novo", linha do tempo e a reação que abre pela troca do dia
  let N: Novidades = novidades(U, []), novos = new Set<string>(), foco = '', janela = 30;
  let vazioAntes = true, ultimaSem = '', animarAte = 0, tAnim = 0;
  // Multiverso: visão radial (padrão) ou colunas; zoom e arraste próprios
  const MODO = 'studio.iv.visao';
  let visao: 'multiverso' | 'colunas' = (() => { try { return localStorage.getItem(MODO) === 'colunas' ? 'colunas' : 'multiverso'; } catch { return 'multiverso'; } })();
  let vk = 1, vx = 0, vy = 0, mvW = 0, mvH = 0, tRot = 0;
  // fora de alcance: uma volta própria, por fora do multiverso; a escolha fica guardada para as próximas visitas
  const FORA = 'studio.iv.fora';
  let foraOn = (() => { try { return localStorage.getItem(FORA) === '1'; } catch { return false; } })();
  const foraSet = () => new Set(foraOn && visao === 'multiverso' ? M.foraIds : []);
  const pos = new Map<string, { x: number; y: number; a: number; g: number; r: number }>();
  // filtros por tipo (a legenda liga e desliga) e contatos publicados (coleção contatos), para o dossiê e o cartão do ponto
  const TIPOS_OFF = 'studio.iv.tipos';
  const tf = new Set<string>((() => { try { const v = JSON.parse(localStorage.getItem(TIPOS_OFF) || '[]'); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } })());
  let contatos: ContatoOrg[] = [], pend = focoPendente(FOCO_MV), pendAte = Date.now() + 20000, hov = '';
  // contratam produção gráfica: mostra só quem compra a atividade (a escolha fica guardada)
  const PG = 'studio.iv.grafica';
  let pgOn = (() => { try { return localStorage.getItem(PG) === '1'; } catch { return false; } })();
  const chaveTipo = (n: NoU) => (n.tipo === 'agencia' ? 'ag' : n.tipo === 'empresa' ? 'em' : n.tipo === 'pessoa' ? (n.nivel === 'contrata' ? 'ct' : 'pe') : '');
  const linkedinDe = (n: NoU) => linkedinDoNo(n) || (n.tipo !== 'pessoa' ? validarLinkedin(contatoDaOrg(contatos, n.nome)?.linkedin || '', n.tipo).url || '' : '');
  /** O LinkedIn do ponto na tela: o perfil confirmado ou a busca pronta, sempre dizendo qual dos dois é. */
  const liHtml = (n: NoU) => { const u = linkedinDe(n); return u ? link(u, 'LinkedIn') : `<a class="iv-li-b" href="${esc(buscaLinkedin(n))}" target="_blank" rel="noopener">Buscar no LinkedIn ↗<span class="sr"> (abre em nova aba; é uma busca, confirme o perfil)</span></a>`; };
  /** O campo para colar e gravar o LinkedIn confirmado de um ponto. */
  const liForm = (n: NoU, curto = false) => `<form class="iv-li-f" data-form-li="${esc(n.id)}" novalidate><label class="sr" for="li-${esc(n.id)}">LinkedIn de ${esc(n.nome)}</label><input id="li-${esc(n.id)}" name="li" type="url" inputmode="url" autocomplete="off" placeholder="${n.tipo === 'pessoa' ? 'linkedin.com/in/…' : 'linkedin.com/company/…'}"><button type="submit" class="${curto ? 'sm' : ''}">Gravar</button>${liMsg[n.id] ? `<span class="note" role="status">${esc(liMsg[n.id])}</span>` : ''}</form>`;
  /** E-mails publicados que alcançam o ponto: os da própria organização ou, para pessoa, os da empresa onde trabalha. */
  const emailsDe = (n: NoU) => { const c = contatoDaOrg(contatos, n.tipo === 'pessoa' ? n.org : n.nome); return { c, emails: (c?.emails || []).filter((e) => !/imprensa/.test(e.tipo) || n.tipo !== 'pessoa') }; };
  const VISTO = 'studio.iv.visto';
  const visto = new Set<string>((() => { try { const v = JSON.parse(localStorage.getItem(VISTO) || '[]'); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } })());
  const guardar = () => { try { localStorage.setItem(VISTO, JSON.stringify([...visto].slice(-3000))); } catch { /* sem armazenamento: vale só nesta visita */ } };
  const novo = (id: string) => novos.has(id) && !visto.has(id);
  const naoVistos = () => [...novos].filter((id) => !visto.has(id)).length;
  const no = (id: string) => U.nos.get(id);
  /** A casa onde a pessoa trabalha hoje (não a conta que ela atende nem por onde passou); para organização, ela mesma. */
  const casaDe = (n: NoU): NoU | undefined => n.tipo !== 'pessoa' ? n : (U.adj.get(n.id) || []).map((a) => (a.rotulo !== 'passou por' ? no(a.b) : undefined)).find((y) => !!y && y.tipo !== 'pessoa' && y.tipo !== 'origem' && y.nome === n.org);
  const ehCliente = (n: NoU) => !!casaDe(n)?.cliente;
  /** A próxima ação do ponto, pelo que o mapa e os contatos publicados já têm. */
  const acaoDe = (n: NoU): ProximaAcao => proximaAcao(U, n, { email: emailsDe(n).emails.length > 0, linkedin: !!linkedinDe(n) });
  /** Os 10 mais fortes do radar ganham número no multiverso e na lista: o mapa e o radar se leem juntos. */
  let topo = new Map<string, number>();
  /** Filtros do radar que não estão nos botões (vêm dos indicadores e do funil). */
  // pente fino do LinkedIn: o tipo em foco, quantos mostrar, o que está sendo gravado e o filtro do mapa (guardado)
  let liTipo: 'pessoa' | 'agencia' | 'empresa' = 'pessoa', liLim = 12, liMsg: Record<string, string> = {};
  const SL = 'studio.iv.semli';
  let slOn = (() => { try { return localStorage.getItem(SL) === '1'; } catch { return false; } })();
  let colPes: Colecao<PessoaInv> | null = null, colAg: Colecao<OrgInv> | null = null, colEm: Colecao<OrgInv> | null = null;
  const ROT_LF: Record<string, string> = { contrata: 'pessoas que contratam produção', caminho: 'com caminho de contato', sinal: 'com sinal recente' };
  const ramos = () => new Map(R.geracoes.flat().map((r) => [r.id, r]));

  /** O que identifica um ponto, em destaque: tipo, cargo e organização (pessoa) ou setor e grupo (organização). */
  const ident = (n: NoU, ger = '') => {
    let h = `<span class="iv-id"><span class="iv-tp t-${n.tipo}">${esc(TIPO[n.tipo])}</span>`;
    if (n.tipo === 'pessoa') { if (n.sub) h += `<b class="iv-cg">${esc(curto(n.sub, 50))}</b>`; if (n.org) h += `<span class="iv-og">${esc(n.org)}</span>`; }
    else if (n.tipo !== 'origem') { const st = n.sub.split(' · ').filter((x) => x && !/^(Agência|Anunciante|Organização)$/.test(x)).join(' · '); if (st) h += `<span class="iv-st">${esc(curto(st, 40))}</span>`; }
    return h + (ger ? `<span class="iv-gr">${esc(ger)}</span>` : '') + '</span>';
  };
  const cartao = (n: NoU, forca: number) => {
    if (n.tipo === 'origem') return `<button type="button" class="iv-c iv-zero" data-n="${esc(n.id)}"><b>PRODUCERIA</b><span class="iv-m">ponto zero · equipe e pontes</span></button>`;
    const pes = n.tipo === 'pessoa', cls = pes ? `iv-fic n-${n.nivel}` : `iv-dos${n.tipo === 'empresa' ? ' emp' : ''}${n.extinta ? ' ext' : ''}`;
    const tipo = pes ? (n.org ? curto(n.org, 34) : 'Pessoa') : TIPO[n.tipo] + (n.sub && !n.extinta ? ' · ' + curto(n.sub, 26) : '');
    const linha = pes ? `<span class="iv-m">${esc(curto(n.sub, 60))}</span>` : n.extinta && n.fatos[0] ? `<span class="iv-m">${esc(curto(n.fatos[0], 60))}</span>` : '';
    const fato = !n.extinta && n.fatos[0] ? `<span class="iv-fato" title="${esc(n.fatos[0])}">${esc(n.fatos[0])}</span>` : '<span class="iv-fato"></span>';
    return `<button type="button" class="iv-c ${cls}${novo(n.id) ? ' novo' : ''}" data-n="${esc(n.id)}" title="${esc(n.nome)}">${novo(n.id) ? '<span class="iv-novo">novo</span>' : ''}<span class="iv-k">${esc(tipo)}</span><b>${esc(n.nome)}</b>${linha}${n.extinta ? '<span class="iv-car">Extinta</span>' : `<span class="iv-rod">${fato}${n.alvo ? '<span class="iv-tag">no radar</span>' : ''}<span class="iv-pt" title="Força na reação">${forca}</span></span>`}</button>`;
  };

  function render() {
    N = novidades(U, movs, foco); novos = new Set([...N.pessoas, ...N.orgs]);
    hoje();
    const L = leads(U, R);
    topo = new Map(L.slice(0, 10).map((x, i) => [x.id, i + 1]));
    const A = L.map((x) => acaoDe(x.no)), portas = L.filter((x) => x.no.nivel === 'contrata').length, cam = A.filter((a) => a.caminho).length, prontos = A.filter((a) => a.pronto).length;
    $('#ivK').innerHTML = kpis([
      { rotulo: 'Possibilidades na reação', kpi: 'radar', acao: 'Ver no radar', valor: numero(String(L.length)), nota: `em ${R.geracoes.length - 1} ${pl(R.geracoes.length - 1, 'ramificação', 'ramificações')} · ${M.fora} pontos fora de alcance` },
      { rotulo: 'Com caminho de contato', kpi: 'caminho', ativo: lf === 'caminho', acao: 'Ver quem tem caminho', valor: numero(String(cam)), nota: `ponte da equipe, e-mail ou LinkedIn · ${L.length - cam} sem contato` },
      { rotulo: 'Prontos para abordar', kpi: 'pronto', ativo: lf === 'pronto', acao: 'Ver os prontos', valor: numero(String(prontos)), nota: 'caminho de contato e sinal recente' },
      { rotulo: 'Portas que contratam', kpi: 'contrata', ativo: lf === 'contrata', acao: 'Ver as pessoas que contratam', valor: numero(String(portas)), nota: `${pl(portas, 'pessoa que pede', 'pessoas que pedem')} orçamento de produção` },
    ]);
    $('#ivR').innerHTML = rastroIds.map((id, i) => { const n = no(id); return n ? `${i ? '<span class="iv-seta" aria-hidden="true">→</span>' : ''}<button type="button" class="chip sm" data-s="${esc(id)}" aria-current="${id === R.semente}">${esc(curto(n.nome, 28))}</button>` : ''; }).join('');
    if (U.nos.size <= 1) {
      $('#ivQd').innerHTML = vazio({ titulo: 'Carregando o mapa', texto: 'Juntando contas, movimentações, empresas, agências e pessoas do Big Data.' });
      $('#ivL').innerHTML = ''; $('#ivFu').innerHTML = ''; $('#ivFi').innerHTML = ''; vazioAntes = true; return;
    }
    // cada ramificação na ordem dos pais: os filhos de um mesmo ponto ficam juntos, sob o nome dele, e os fios não se cruzam
    const col = (g: number) => {
      const l = G[g] || [], alc = M.camadas[g]?.ids.length ?? l.length;
      let ult = '', h = '';
      for (const r of l) { const p = g > 1 ? r.pais[0]?.id || '' : ''; if (p && p !== ult) h += `<p class="iv-grupo" title="${esc(no(p)?.nome || '')}">de ${esc(curto(no(p)?.nome || '', 30))}</p>`; ult = p; h += cartao(no(r.id)!, r.forca); }
      return `<div class="iv-col" style="--g:${g}"><h3 class="iv-ct">${gerRot(g)} <span>${l.length}${g && alc > l.length ? ` de ${alc}` : ''}</span></h3>${h}${g && alc > l.length ? `<p class="iv-m iv-mais">+${alc - l.length} pontos mais fracos nesta ramificação${ab === 1 ? ' · use "Ampla" para abrir mais' : ''}</p>` : ''}</div>`;
    };
    const n = R.geracoes.length;
    $('#ivQd').style.setProperty('--iv-grade', `minmax(0,.7fr) repeat(${Math.max(1, n - 1)},minmax(0,1fr))`);
    $('#ivQd').style.setProperty('--iv-min', `${n > 1 ? 190 + (n - 1) * 230 : 0}px`); // cada ramificação pede ~190px de cartão; o resto rola de lado, dentro do quadro
    $('#ivQd').innerHTML = `<svg class="iv-fios" id="ivF" aria-hidden="true"></svg>${R.geracoes.map((_, g) => col(g)).join('')}${n === 1 ? '<div class="iv-col"><p class="iv-m">Este ponto ainda não tem ligações no Big Data. Pesquise quem trabalha nele e por onde passou, e a reação abre daqui.</p></div>' : ''}`;
    // a reação entra em cascata quando muda o ponto de partida (ou na primeira vez que há dados), não a cada atualização
    const q = $('#ivQd');
    if (vazioAntes || R.semente !== ultimaSem) {
      animarAte = performance.now() + 1500; q.classList.add('entra');
      clearTimeout(tAnim); tAnim = window.setTimeout(() => { q.classList.remove('entra'); $('#ivRd').classList.remove('entra'); redesenhar(); }, 1900);
    } else if (performance.now() >= animarAte) q.classList.remove('entra');
    vazioAntes = false; ultimaSem = R.semente;
    const mv = $('#ivRd');
    if (q.classList.contains('entra')) mv.classList.add('entra'); else mv.classList.remove('entra');
    if (performance.now() < animarAte) { vk = 1; vx = 0; vy = 0; }
    $('#ivFoN').textContent = String(M.fora);
    $('#ivSlN').textContent = String([...U.nos.values()].filter((n) => n.tipo !== 'origem' && !n.extinta && !linkedinDe(n)).length);
    radial(); acender(); desenhar(); ficha(); radar(L); pente(); pontes();
  }

  /** Aplica a visão (multiverso ou colunas) nos controles e na mesa. */
  function aplicarVisao() {
    const m = visao === 'multiverso';
    $('#ivRd').hidden = !m; $('#ivRolo').hidden = m; $('#ivMesa').classList.toggle('mv', m);
    const fo = $('#ivFo'); fo.hidden = !m; fo.setAttribute('aria-pressed', String(foraOn));
    $('#ivV').querySelectorAll<HTMLElement>('[data-visao]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.visao === visao)));
    $('#ivDica').textContent = m ? 'Passe o mouse num ponto para ver quem é e com quem se liga. Clique abre o dossiê com contatos e ações; duplo clique faz a reação partir dele. Arraste para andar; pinça, Ctrl + rolar ou os botões aproximam. A legenda liga e desliga cada tipo.' : 'Clique num ponto para acender o caminho até ele e ver o dossiê ao lado. O quadro rola por dentro, para baixo e para os lados.';
  }

  /** O Multiverso: a semente no centro e uma volta (elipse) por ramificação; cada ponto perto de quem o trouxe. */
  function radial() {
    if (visao !== 'multiverso') return;
    const svg = root.querySelector<SVGSVGElement>('#ivRdS'), g0 = root.querySelector<SVGGElement>('#ivRdG'); if (!svg || !g0) return;
    const B = svg.getBoundingClientRect(); if (!B.width || U.nos.size <= 1) { g0.innerHTML = ''; return; }
    const W = B.width, H = B.height, G = R.geracoes.length - 1, F = foraSet(), Gt = G + (F.size ? 1 : 0); mvW = W; mvH = H;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    // a 1ª volta sai afastada do centro (para o nome da semente respirar); no celular os nomes pedem menos margem
    // com os fora de alcance, a reação fica nos 80% de dentro e eles ocupam só a borda
    const cx = W / 2, cy = H / 2 + 8, mx = W < 600 ? 70 : 150, lim = F.size ? 0.8 : 1, ax = G ? Math.max(40, ((W / 2 - mx) * lim) / (G + 0.6)) : 0, ay = G ? Math.max(30, ((H / 2 - 44) * lim) / (G + 0.6)) : 0;
    const RXf = Math.max(60, W / 2 - mx) * 0.95, RYf = Math.max(50, H / 2 - 44) * 0.95;
    const rx = (g: number) => (F.size && g === Gt ? RXf : (g + 0.6) * ax), ry = (g: number) => (F.size && g === Gt ? RYf : (g + 0.6) * ay);
    pos.clear(); pos.set(R.semente, { x: cx, y: cy, a: -Math.PI / 2, g: 0, r: 24 });
    const tam = (n: NoU, f: number) => (n.tipo === 'pessoa' ? 3.5 + f / 22 : 5.5 + f / 11);
    for (let g = 1; g <= G; g++) {
      const l = R.geracoes[g], n = l.length; if (!n) continue;
      const passo = (2 * Math.PI) / n;
      const pref = (x: Ramo) => pos.get(x.pais[0]?.id || '')?.a ?? -Math.PI / 2;
      const ord = g === 1 ? l.slice() : l.slice().sort((x, y) => pref(x) - pref(y) || y.forca - x.forca);
      // início que mais aproxima cada ponto do ângulo de quem o trouxe (média circular)
      let ini = -Math.PI / 2 + passo / 2;
      if (g > 1) { let ss = 0, cc = 0; ord.forEach((x, i) => { const d = pref(x) - i * passo; ss += Math.sin(d); cc += Math.cos(d); }); ini = Math.atan2(ss, cc); }
      ord.forEach((x, i) => { const a = ini + i * passo; pos.set(x.id, { x: cx + Math.cos(a) * rx(g), y: cy + Math.sin(a) * ry(g), a, g, r: tam(no(x.id)!, x.forca) }); });
    }
    // fora de alcance: agências, anunciantes e pessoas em blocos, em faixas finas quando são muitos
    const TORD: Record<string, number> = { agencia: 0, empresa: 1, pessoa: 2 }, lf = [...F].map((id) => no(id)!).filter(Boolean).sort((a, b) => (TORD[a.tipo] ?? 3) - (TORD[b.tipo] ?? 3) || b.nota - a.nota);
    const faixas = Math.max(1, Math.ceil(lf.length / 160)), pf = (2 * Math.PI) / Math.max(1, lf.length), vf = Math.max(1.4, Math.min(rx(Gt), ry(Gt)) * pf * faixas * 0.42);
    lf.forEach((n, i) => { const a = -Math.PI / 2 + i * pf, k = 1 + (i % faixas) * 0.035; pos.set(n.id, { x: cx + Math.cos(a) * rx(Gt) * k, y: cy + Math.sin(a) * ry(Gt) * k, a, g: -1, r: Math.min(tam(n, n.nota * 0.6) * 0.8, vf) }); });
    let h = '';
    const voltas: [number, string][] = []; for (let g = 1; g <= G; g++) voltas.push([g, `${gerRot(g)} · ${R.geracoes[g].length}${R.ocultos[g] ? ` de ${R.geracoes[g].length + R.ocultos[g]}` : ''}`]);
    if (lf.length) voltas.push([Gt, '']); // a volta de fora não leva nome: os pontos ocupam o topo, e o botão traz a contagem
    // o nome de cada volta alterna entre o topo e a base, para as voltas vizinhas não se encavalarem
    for (let i = voltas.length - 1; i >= 0; i--) { const [g, t] = voltas[i], y = i % 2 ? cy + ry(g) + 14 : cy - ry(g) - 6; h += `<ellipse class="mv-anel${lf.length && g === Gt ? ' fora' : ''}" cx="${cx}" cy="${cy}" rx="${rx(g)}" ry="${ry(g)}"></ellipse>${t ? `<text class="mv-anel-t" data-y="${y.toFixed(1)}" x="${cx}" y="${y.toFixed(1)}">${t}</text>` : ''}`; }
    let fios = '';
    for (const x of R.geracoes.flat()) for (const p of x.pais) {
      const a = pos.get(p.id), b = pos.get(x.id); if (!a || !b) continue;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, qx = mx + (cx - mx) * 0.18, qy = my + (cy - my) * 0.18;
      fios += `<path class="mv-f${novo(x.id) ? ' novo' : ''}" data-de="${esc(p.id)}" data-para="${esc(x.id)}" d="M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${qx.toFixed(1)},${qy.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}" style="--g:${b.g}"><title>${esc(p.rotulo)}</title></path>`;
    }
    let nos = '';
    const forcaR = new Map(R.geracoes.flat().map((x) => [x.id, x.forca]));
    for (const id of [...R.geracoes.flat().map((x) => x.id), ...lf.map((n) => n.id)]) {
      const x = { id, forca: forcaR.get(id) ?? 0 }, n = no(x.id), q = pos.get(x.id); if (!n || !q) continue;
      const dir = Math.cos(q.a) >= 0 || q.g === 0, cls = n.tipo === 'origem' ? 'zero' : n.tipo === 'pessoa' ? `pe${n.nivel === 'contrata' ? ' ct' : ''}` : n.tipo === 'agencia' ? 'ag' : 'em';
      const lab = q.g === 0 ? `<text class="mv-l mostra fixo" x="${q.x}" y="${q.y + q.r + 16}" text-anchor="middle">${esc(n.tipo === 'origem' ? 'PRODUCERIA' : curto(n.nome, 30))}</text>` : `<text class="mv-l" x="${(q.x + (dir ? q.r + 5 : -q.r - 5)).toFixed(1)}" y="${(q.y + 4).toFixed(1)}" text-anchor="${dir ? 'start' : 'end'}">${esc(curto(n.nome, 28))}</text>`;
      nos += `<g data-t="${chaveTipo(n)}" class="mv-n ${cls}${q.g < 0 ? ' longe' : ''}${n.extinta ? ' ext' : ''}${novo(x.id) ? ' novo' : ''}${n.alvo ? ' alvo' : ''}" data-n="${esc(x.id)}" tabindex="0" role="button" aria-label="${esc(`${topo.has(x.id) ? `${topo.get(x.id)}º do radar, ` : ''}${n.nome}, ${TIPO[n.tipo]}${n.tipo === 'pessoa' && n.sub ? ', ' + n.sub : ''}${q.g < 0 ? ', fora de alcance' : q.g ? ', ' + gerRot(q.g) + ', força ' + x.forca : ''}`)}" style="--g:${q.g}">${novo(x.id) ? `<circle class="mv-pulso" cx="${q.x}" cy="${q.y}" r="${q.r + 4}"></circle>` : ''}<circle class="mv-c" cx="${q.x}" cy="${q.y}" r="${q.r}"></circle>${topo.has(x.id) ? `<g class="mv-rk" aria-hidden="true"><circle cx="${(q.x + q.r * 0.75).toFixed(1)}" cy="${(q.y - q.r * 0.75).toFixed(1)}" r="7.5"></circle><text x="${(q.x + q.r * 0.75).toFixed(1)}" y="${(q.y - q.r * 0.75 + 3.2).toFixed(1)}">${topo.get(x.id)}</text></g>` : ''}${lab}</g>`;
    }
    g0.innerHTML = `<g class="mv-aneis">${h}</g><g class="mv-fios">${fios}</g><g class="mv-nos">${nos}</g>`;
    filtrar(); mover(false); rotulos();
  }
  /** Aplica zoom e arraste. */
  function mover(suave: boolean) {
    const g0 = root.querySelector<SVGGElement>('#ivRdG'); if (!g0) return;
    g0.classList.toggle('suave', suave);
    g0.style.transform = `translate(${vx}px,${vy}px) scale(${vk})`; g0.style.setProperty('--k', String(vk));
  }
  /** Esconde os tipos desligados na legenda (e os fios que ficam sem ponta). */
  function filtrar() {
    root.querySelectorAll<HTMLElement>('#ivRd [data-tf]').forEach((b) => b.setAttribute('aria-pressed', String(!tf.has(b.dataset.tf || ''))));
    const fora = new Set<string>();
    const pg = $('#ivPg'); pg.setAttribute('aria-pressed', String(pgOn)); $('#ivSl').setAttribute('aria-pressed', String(slOn));
    $('#ivPgN').textContent = String([...U.nos.values()].filter((n) => n.compraGrafica).length);
    root.querySelectorAll<SVGGElement>('#ivRdG .mv-n').forEach((g) => { const id = g.dataset.n || '', o = (tf.has(g.dataset.t || '') || (pgOn && id !== ORIGEM && !no(id)?.compraGrafica) || (slOn && id !== ORIGEM && (!no(id) || !!no(id)!.extinta || !!linkedinDe(no(id)!)))) && id !== sel; g.classList.toggle('oculto', o); if (o) fora.add(g.dataset.n || ''); });
    root.querySelectorAll<SVGPathElement>('#ivRdG .mv-f').forEach((f) => f.classList.toggle('oculto', fora.has(f.dataset.de || '') || fora.has(f.dataset.para || '')));
  }
  /** Passar o mouse num ponto: acende ele, os vizinhos e os fios, e mostra o cartão com quem é e como chegar. */
  function pairar(id: string, ev?: PointerEvent) {
    const rd = $('#ivRd'), tip = $('#ivTip');
    if (id === hov && ev) { posTip(ev); return; }
    hov = id;
    root.querySelectorAll('#ivRdG .hv').forEach((e) => e.classList.remove('hv'));
    rd.classList.toggle('hov', !!id);
    if (!id) { tip.hidden = true; return; }
    const viz = new Set([id]);
    root.querySelectorAll<SVGPathElement>('#ivRdG .mv-f').forEach((f) => { const de = f.dataset.de || '', pa = f.dataset.para || ''; if (de === id || pa === id) { f.classList.add('hv'); viz.add(de); viz.add(pa); } });
    viz.forEach((v) => root.querySelector(`#ivRdG [data-n="${CSS.escape(v)}"]`)?.classList.add('hv'));
    const n = no(id); if (!n) { tip.hidden = true; return; }
    const r = ramos().get(id), { emails } = emailsDe(n), li = linkedinDe(n);
    const onde = n.tipo === 'origem' ? 'Ponto zero' : r ? gerRot(r.ger) || r.ger + 'ª ramificação' : 'Fora de alcance';
    const quem = n.tipo === 'pessoa' ? [n.sub, n.org].filter(Boolean).join(' · ') : n.sub.split(' · ').filter((x) => x && !/^(Agência|Anunciante|Organização)$/.test(x)).join(' · ');
    tip.innerHTML = `<span class="iv-tip-k">${esc(TIPO[n.tipo])} · ${esc(onde)}${r && r.ger ? ` · força ${r.forca}` : ''}</span><b>${esc(n.nome)}</b>${quem ? `<span>${esc(curto(quem, 70))}</span>` : ''}${n.tipo !== 'origem' ? `<span class="iv-tip-c">${emails.length ? `✉ ${emails.length} e-mail${emails.length > 1 ? 's' : ''}${n.tipo === 'pessoa' ? ' da empresa' : ''}` : 'sem e-mail publicado'}${li ? ' · LinkedIn' : ''} · ${viz.size - 1} ${pl(viz.size - 1, 'ligação', 'ligações')} no mapa</span>` : ''}${r && r.ger && !n.extinta && !n.cliente && !n.naConta && !semEmpresa(n) ? `<span class="iv-tip-c">Próxima ação: ${esc(ROT_ACAO[acaoDe(n).acao])}${acaoDe(n).pronto ? ' · pronto' : ''}</span>` : ''}<span class="iv-tip-a">Clique abre o dossiê · duplo clique parte daqui</span>`;
    tip.hidden = false; if (ev) posTip(ev);
  }
  function posTip(ev: PointerEvent) {
    const tip = $('#ivTip'), B = $('#ivRd').getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let x = ev.clientX - B.left + 16, y = ev.clientY - B.top + 16;
    if (x + w > B.width - 8) x = ev.clientX - B.left - w - 16; if (y + h > B.height - 8) y = ev.clientY - B.top - h - 16;
    tip.style.transform = `translate(${Math.max(8, x)}px,${Math.max(8, y)}px)`;
  }
  /** Leva o mapa até um ponto: abre a volta que falta (Tudo ou fora de alcance), escolhe e centraliza. */
  function localizar(id: string) {
    if (!U.nos.has(id)) return;
    if (visao === 'multiverso' && !pos.has(id)) {
      if (M.foraIds.includes(id)) { foraOn = true; try { localStorage.setItem(FORA, '1'); } catch { /* sem armazenamento */ } aplicarVisao(); render(); }
      else if (M.camadas.some((c) => c.ids.includes(id)) && ab !== 3) { ab = 3; marcarAb(); reabrir(); }
    }
    if (visao === 'multiverso' && !pos.has(id)) { partir(id); return; }
    if (visao !== 'multiverso' && !ramos().has(id)) { partir(id); return; }
    const t = no(id)?.tipo === 'pessoa' ? (no(id)!.nivel === 'contrata' ? 'ct' : 'pe') : no(id)?.tipo === 'agencia' ? 'ag' : 'em';
    if (tf.delete(t)) guardarTipos();
    if (sel !== id) escolher(id); else { acender(); ficha(); }
    const q = pos.get(id);
    if (q && visao === 'multiverso') { const area = innerWidth > 1180 ? mvW - 400 : mvW; vk = Math.max(vk, 1.6); vx = area / 2 - q.x * vk; vy = mvH / 2 - q.y * vk; mover(true); clearTimeout(tRot); tRot = window.setTimeout(rotulos, 380); }
    $('#ivMesa').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const guardarTipos = () => { try { localStorage.setItem(TIPOS_OFF, JSON.stringify([...tf])); } catch { /* sem armazenamento */ } };
  const marcarAb = () => $('#ivA').querySelectorAll<HTMLElement>('[data-ab]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.ab) === ab)));
  /** Mostra os nomes que cabem sem encavalar: caminho aceso primeiro, depois os mais fortes. */
  function rotulos() {
    if (visao !== 'multiverso' || !pos.size) return;
    const viz = acesos(), rm = ramos(), caixas: [number, number, number, number][] = [];
    const bate = (x0: number, y0: number, w: number, h: number) => caixas.some(([x, y, ww, hh]) => x0 < x + ww && x0 + w > x && y0 < y + hh && y0 + h > y);
    const q0 = pos.get(R.semente); if (q0) caixas.push([q0.x * vk + vx - 60, q0.y * vk + vy - q0.r * vk, 120, q0.r * vk * 2 + 22]);
    // prioridade: caminho aceso, 1ª ramificação (as portas da reação), força; os fora de alcance por último
    const peso = (id: string) => { const q = pos.get(id)!; return q.g < 0 ? -1 : (rm.get(id)?.forca || 0) + (q.g === 1 ? 100 : 0); };
    const ids = [...pos.keys()].filter((id) => pos.get(id)!.g !== 0).sort((a, b) => Number(!!viz?.has(b)) - Number(!!viz?.has(a)) || peso(b) - peso(a));
    // os nomes das voltas entram logo depois da 1ª ramificação: o que bater num nome já posto some (os indicadores e o radar trazem as contagens)
    let voltas = false;
    const nomesDasVoltas = () => { voltas = true;
      root.querySelectorAll<SVGTextElement>('#ivRdG .mv-anel-t').forEach((el) => {
        const w = (el.textContent || '').length * 7.4, x0 = (mvW / 2) * vk + vx - w / 2, y0 = Number(el.dataset.y) * vk + vy - 11;
        const ok = !viz && x0 > 0 && x0 + w < mvW && y0 > 0 && y0 + 14 < mvH - 30 && !bate(x0, y0, w, 14);
        el.classList.toggle('some', !ok); if (ok) caixas.push([x0, y0, w, 14]);
      });
      // daqui em diante, os pontos de dentro também viram obstáculo: nome não cobre ponto (os fora de alcance, densos, não contam)
      for (const [id, q] of pos) if (id !== R.semente && q.g > 0) { const r = q.r * vk; caixas.push([q.x * vk + vx - r, q.y * vk + vy - r, 2 * r, 2 * r]); }
    };
    for (const id of ids) {
      if (!voltas && !viz?.has(id) && peso(id) < 100) nomesDasVoltas();
      const q = pos.get(id)!, el = root.querySelector<SVGTextElement>(`#ivRdG [data-n="${CSS.escape(id)}"] .mv-l`); if (!el) continue;
      const w = (el.textContent || '').length * 6.6 + 4, pref = Math.cos(q.a) >= 0, sx = q.x * vk + vx, sy = q.y * vk + vy, r = q.r * vk;
      // lugares, na ordem: o lado de fora do mapa, o outro lado, acima e abaixo do ponto
      const lugares: [number, number, string, number, number][] = [true, false].map((d): [number, number, string, number, number] => {
        const dir = d === pref; return [dir ? sx + r + 5 : sx - r - 5 - w, sy - 9, dir ? 'start' : 'end', q.x + (dir ? q.r + 5 : -q.r - 5), q.y + 4];
      });
      lugares.push([sx - w / 2, sy - r - 18, 'middle', q.x, q.y - q.r - 6 / vk], [sx - w / 2, sy + r + 2, 'middle', q.x, q.y + q.r + 14 / vk]);
      const cabe = (l: (typeof lugares)[number]) => l[0] >= 2 && l[0] + w <= mvW - 2 && l[1] > 0 && l[1] + 16 < mvH && !bate(l[0], l[1], w, 16);
      const achou = lugares.find(cabe), l = achou || lugares[0], livre = !!achou, x0 = l[0], y0 = l[1];
      el.setAttribute('text-anchor', l[2]); el.setAttribute('x', l[3].toFixed(1)); el.setAttribute('y', l[4].toFixed(1));
      const forcado = !!viz?.has(id) && (id === sel || viz.size <= 14);
      const mostra = (livre && (!viz || viz.has(id))) || forcado;
      el.classList.toggle('mostra', mostra); if (mostra) caixas.push([x0, y0, w, 16]);
    }
    if (!voltas) nomesDasVoltas();
  }
  function mvAcender() {
    if (visao !== 'multiverso') return;
    const viz = acesos(), up = sel ? subida() : null;
    root.querySelectorAll<SVGGElement>('#ivRdG .mv-n').forEach((g) => { const id = g.dataset.n || ''; g.classList.toggle('on', id === sel); g.classList.toggle('apaga', !!viz && !viz.has(id)); g.setAttribute('aria-pressed', String(id === sel)); });
    root.querySelectorAll<SVGPathElement>('#ivRdG .mv-f').forEach((f) => { const de = f.dataset.de || '', pa = f.dataset.para || ''; const lig = !!up && (de === sel || (up.has(de) && up.has(pa))); f.classList.toggle('acesa', lig); f.classList.toggle('apaga', !!viz && !lig); });
    filtrar(); rotulos();
  }
  /** Traz o ponto escolhido e o que acende com ele para a parte do palco que o dossiê não cobre. */
  function enquadrar() {
    const viz = acesos(); if (!viz) return;
    const area = innerWidth > 1180 ? mvW - 400 : mvW, pts = [...viz].map((id) => pos.get(id)).filter((q): q is NonNullable<typeof q> => !!q);
    if (!pts.length) return;
    // cada ponto conta com o seu nome, que fica à direita ou à esquerda conforme o lado do mapa
    const lado = [...viz].filter((id) => pos.has(id)).map((id) => {
      const q = pos.get(id)!, x = q.x * vk + vx, el = root.querySelector(`#ivRdG [data-n="${CSS.escape(id)}"] .mv-l`);
      const w = q.g ? (el?.textContent || '').length * 6.6 + q.r * vk + 8 : 60, dir = el?.getAttribute('text-anchor') !== 'end';
      return [q.g ? (dir ? x - q.r * vk : x - w) : x - w, q.g ? (dir ? x + w : x + q.r * vk) : x + w];
    });
    const ys = pts.map((q) => q.y * vk + vy);
    const x0 = Math.min(...lado.map((l) => l[0])), x1 = Math.max(...lado.map((l) => l[1])), y0 = Math.min(...ys), y1 = Math.max(...ys);
    let mudou = false;
    if (x1 > area - 16 || x0 < 16) { vx += area / 2 - (x0 + x1) / 2; mudou = true; }
    if (y1 > mvH - 30 || y0 < 30) { vy += mvH / 2 - (y0 + y1) / 2; mudou = true; }
    if (mudou) { mover(true); clearTimeout(tRot); tRot = window.setTimeout(rotulos, 380); }
  }
  /** Zoom em torno de um ponto da tela (coordenadas do SVG). */
  function zoom(f: number, px = mvW / 2, py = mvH / 2, suave = false) {
    const k = Math.max(0.6, Math.min(4, vk * f)); vx = px - (px - vx) * (k / vk); vy = py - (py - vy) * (k / vk); vk = k; mover(suave);
    clearTimeout(tRot); tRot = window.setTimeout(rotulos, suave ? 380 : 120);
  }

  /** Faixa "Hoje no mapa" e linha do tempo das chegadas. */
  function hoje() {
    const el = $('#ivH'), h = hojeISO();
    if (U.nos.size <= 1 || (!N.diaP && !N.diaM)) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    const nv = naoVistos(), C = chegadas(U, movs, janela, h), max = Math.max(1, ...C.map((c) => c.pessoas));
    const parado = !foco && N.diaP && N.diaP < addDias(h, -2);
    const troca = (t: Novidades['trocas'][number]) => `<button type="button" class="chip sm" ${t.a ? `data-s="${esc(t.a)}"` : 'disabled'} title="${esc(t.tipo || 'troca de conta')}">${esc(curto(t.anunciante, 30))} <span aria-hidden="true">→</span> ${esc(curto(t.agencia, 30))}</button>`;
    const doDia = !!N.semente && R.semente === N.semente;
    el.innerHTML = `<div class="iv-hoje-c">
      <div class="iv-hoje-t"><span class="iv-pulso${nv ? ' vivo' : ''}" aria-hidden="true"></span><span class="lab">${foco ? 'Dia em foco · ' + dt(foco) : 'Hoje no mapa'}</span>${foco ? '<button type="button" class="lnk" data-dia="">voltar ao mais recente</button>' : ''}</div>
      <p class="iv-hoje-n"><span><b class="num">+${N.pessoas.length}</b>pessoas novas ou atualizadas${N.diaP ? ` <span class="note">coleta de ${dt(N.diaP)}</span>` : ''}</span><span><b class="num">${N.trocas.length}</b>troca${N.trocas.length === 1 ? '' : 's'} de conta${N.diaM ? ` <span class="note">notícias de ${dt(N.diaM)}</span>` : ''}</span></p>
      ${N.trocas.length ? `<div class="iv-hoje-tr">${N.trocas.slice(0, 4).map(troca).join('')}${N.trocas.length > 4 ? `<span class="note">e mais ${N.trocas.length - 4}</span>` : ''}</div>` : ''}
      ${parado ? `<p class="note">A coleta diária não traz pessoas desde ${dt(N.diaP)}. Confira em <a href="#rotinas">Rotinas do Claude</a>.</p>` : ''}
      <div class="iv-hoje-a">${N.semente && !doDia ? `<button type="button" data-s="${esc(N.semente)}">Abrir a reação pela troca ${foco ? 'deste dia' : 'do dia'}</button>` : ''}${novos.size ? `<button type="button" class="ghost" data-novos>Ver só o que é novo${nv ? ` · ${nv} não vistos` : ''}</button>` : ''}${nv ? '<button type="button" class="ghost" data-vistos>Marcar tudo como visto</button>' : ''}${doDia ? `<span class="note">A reação abaixo abriu por ${esc(no(N.semente!)?.nome || '')}.</span>` : ''}</div>
    </div>
    <div class="iv-linha"><div class="iv-linha-t"><span class="lab">Chegadas por dia</span><div class="seg sm" role="group" aria-label="Período da linha do tempo"><button type="button" data-jan="7" aria-pressed="${janela === 7}">7 dias</button><button type="button" data-jan="30" aria-pressed="${janela === 30}">30 dias</button></div></div>
      <div class="iv-barras" style="--n:${janela}">${C.map((c) => `<button type="button" class="iv-dia${c.dia === (foco || N.diaP) ? ' on' : ''}" data-dia="${c.dia}" aria-pressed="${c.dia === foco}" title="${dt(c.dia)}: ${c.pessoas} pessoa(s), ${c.contas} troca(s) de conta" aria-label="${dt(c.dia)}: ${c.pessoas} pessoas, ${c.contas} trocas de conta"><i style="height:${c.pessoas ? Math.max(5, Math.round(Math.sqrt(c.pessoas / max) * 100)) : 0}%"></i>${c.contas ? `<s>${c.contas}</s>` : ''}</button>`).join('')}</div>
      <div class="iv-barras-e note"><span>${dt(C[0].dia).slice(0, 5)}</span><span>hoje</span></div>
      <p class="note">Barra: pessoas que a coleta gravou. Selo: trocas de conta noticiadas. Clique num dia para ver o que chegou nele.</p></div>`;
  }

  /** Pente fino do LinkedIn: a cobertura por tipo e a fila de quem ainda não tem perfil confirmado, do mais forte ao mais fraco. */
  function pente() {
    const el = $('#ivLi'); if (U.nos.size <= 1) { el.innerHTML = ''; return; }
    const C = coberturaLinkedin(U), rm = ramos();
    // a cobertura conta também o LinkedIn de página vindo da coleção contatos
    for (const n of U.nos.values()) if (n.tipo !== 'pessoa' && n.tipo !== 'origem' && !n.extinta && !linkedinDoNo(n) && linkedinDe(n)) C[n.tipo].com++;
    const ROT: Record<string, string> = { pessoa: 'Pessoas', agencia: 'Agências', empresa: 'Anunciantes' };
    const fila = [...U.nos.values()].filter((n) => n.tipo === liTipo && !n.extinta && !linkedinDe(n))
      .sort((a, b) => Number(rm.has(b.id)) - Number(rm.has(a.id)) || (rm.get(b.id)?.forca ?? b.nota) - (rm.get(a.id)?.forca ?? a.nota));
    const tot = Object.values(C).reduce((s, c) => s + c.total, 0), com = Object.values(C).reduce((s, c) => s + c.com, 0);
    const linha = (n: NoU) => { const r = rm.get(n.id); return `<li class="iv-li-l"><span class="iv-li-n"><button type="button" class="lnk" data-n="${esc(n.id)}"><b data-tit>${esc(n.nome)}</b></button> ${ident(n, r ? gerRot(r.ger) : '')}</span><span class="iv-li-a sem-rel"><a class="iv-li-b" href="${esc(buscaLinkedin(n))}" target="_blank" rel="noopener">Buscar no LinkedIn ↗<span class="sr"> (abre em nova aba)</span></a>${liForm(n, true)}</span></li>`; };
    el.innerHTML = `<header class="iv-mv-h"><h2 class="iv-h" id="ivLiT">Pente fino do LinkedIn</h2><p class="note">Cada ponto do multiverso precisa de um LinkedIn confirmado: perfil de pessoa (linkedin.com/in/…) ou página de agência e anunciante (linkedin.com/company/…). A busca abre o LinkedIn já com o nome; confira que é a pessoa ou a casa certa, cole o link e grave. Só o link gravado conta como mapeado, e ele vira a fonte do ponto. <b>${com}</b> de ${tot} pontos mapeados (${tot ? Math.round((100 * com) / tot) : 0}%).</p></header>
      <div class="iv-fu iv-li-cob" role="group" aria-label="Cobertura por tipo: clique para ver a fila">${(['pessoa', 'agencia', 'empresa'] as const).map((t) => `<button type="button" class="iv-fu-l" data-litipo="${t}" aria-pressed="${liTipo === t}"><span class="iv-fu-r">${ROT[t]}</span><span class="iv-fu-b" aria-hidden="true"><i style="width:${C[t].total ? ((100 * C[t].com) / C[t].total).toFixed(1) : 0}%"></i></span><b class="num">${C[t].com}</b><span class="note">de ${C[t].total}</span></button>`).join('')}</div>
      <p class="note">${fila.length} ${pl(fila.length, ROT[liTipo].toLowerCase().replace(/s$/, '') + ' sem LinkedIn', ROT[liTipo].toLowerCase() + ' sem LinkedIn')}, primeiro os que estão nesta reação, do mais forte ao mais fraco.</p>
      ${fila.length ? `<ol class="iv-li-lista rel-lista">${fila.slice(0, liLim).map(linha).join('')}</ol>` : '<p class="note">Todos mapeados neste tipo.</p>'}
      ${fila.length > liLim ? `<p class="iv-radar-mais"><button type="button" class="ghost" data-limais>Mostrar mais ${Math.min(12, fila.length - liLim)} (${fila.length - liLim} restantes)</button></p>` : ''}`;
  }
  /** Grava o LinkedIn confirmado no cadastro do ponto: pessoa em mapa_pessoas; agência e anunciante no próprio cadastro (ou num novo, se o ponto só existe no Big Data). */
  async function gravarLinkedin(id: string, valor: string) {
    const n = no(id); if (!n) return;
    const v = validarLinkedin(valor, n.tipo);
    if (!v.url) { liMsg[id] = v.erro || ''; pente(); ficha(); return; }
    const url = v.url;
    try {
      if (n.tipo === 'pessoa') {
        const pid = id.slice(2), p = pes.find((x) => x.id === pid); if (!p) throw new Error('pessoa fora do cadastro');
        if (colPes) await colPes.doc(pid).update({ linkedin: url }); else { pes = pes.map((x) => (x.id === pid ? { ...x, linkedin: url } : x)); }
      } else {
        const ehAg = n.tipo === 'agencia', lista: OrgInv[] = ehAg ? ags : emp, col = ehAg ? colAg : colEm;
        const o = lista.find((x) => mesmaEmpresa(x.nome, n.nome));
        const setor = n.tipo === 'empresa' ? n.sub.split(' · ')[0] : '';
        const novo: OrgInv = { id: (ehAg ? 'ag-' : 'em-') + slug(n.nome), nome: n.nome, linkedin: url, fontes: [url], ...(setor && !/^(Anunciante|Organização)$/.test(setor) ? { setor } : {}) };
        if (col) await (o ? col.doc(o.id).update({ linkedin: url }) : col.doc(novo.id).set({ ...novo, atualizadoEm: new Date().toISOString() }));
        else if (ehAg) ags = o ? ags.map((x) => (x.id === o.id ? { ...x, linkedin: url } : x)) : [...ags, novo as AgenciaMapa & OrgInv];
        else emp = o ? emp.map((x) => (x.id === o.id ? { ...x, linkedin: url } : x)) : [...emp, novo as EmpresaMapa & OrgInv];
      }
      delete liMsg[id]; $('#ivLive').textContent = `LinkedIn de ${n.nome} gravado${colPes ? '' : ' (só nesta sessão)'}.`; agendar();
    } catch (e) { liMsg[id] = 'Não foi possível gravar: ' + mensagem(e); pente(); ficha(); }
  }

  /** Pontes: como ligar as ilhas fora de alcance e encurtar o caminho dos abertos que estão longe. */
  function pontes() {
    const el = $('#ivPt'); if (U.nos.size <= 1) { el.innerHTML = ''; return; }
    const I = ilhas(U, M), A = atalhos(U, R), nome = no(M.semente)?.nome || '';
    const semTraj = [...U.nos.values()].filter((n) => n.tipo === 'pessoa' && !(U.adj.get(n.id) || []).some((a) => a.rotulo === 'passou por')).length;
    const chip = (id: string) => { const y = no(id); return y ? `<button type="button" class="chip sm" data-n="${esc(id)}">${esc(curto(y.nome, 30))}</button>` : ''; };
    const missao = (m: Missao) => `<li><span class="iv-pon-k">${ROT_MISSAO[m.tipo]}</span><span>${esc(m.texto)}${m.link ? ` ${link(m.link, 'LinkedIn')}` : ''}${m.com ? ' ' + chip(m.com) : ''}</span></li>`;
    const tipos = (i: (typeof I)[number]) => [[i.agencias, 'agência', 'agências'], [i.empresas, 'anunciante', 'anunciantes'], [i.pessoas, 'pessoa', 'pessoas']].filter(([n]) => n).map(([n, a, b]) => `${n} ${n === 1 ? a : b}`).join(' · ');
    const cartaoIlha = (i: (typeof I)[number]) => `<li class="iv-pon-c"><div class="iv-pon-t"><b class="num" title="Valor da ilha: a nota do ponto mais forte e o tamanho">${i.valor}</b><span><button type="button" class="lnk" data-n="${esc(i.chefe)}"><b data-tit>${esc(no(i.chefe)?.nome || '')}</b></button> <span class="note">ilha de ${i.ids.length} · ${tipos(i)}</span></span></div>
      ${i.ids.length > 1 ? `<p class="iv-cam">${i.ids.slice(1, 8).map(chip).join(' ')}${i.ids.length > 8 ? ` <span class="note">e mais ${i.ids.length - 8}</span>` : ''}</p>` : ''}
      <ul class="iv-pon-m">${i.missoes.map(missao).join('')}</ul><div class="iv-acoes sem-rel"><button type="button" class="ghost sm" data-ligar="${esc(i.chefe)}">Registrar ligação</button></div></li>`;
    const cartaoAtalho = (a: (typeof A)[number]) => { const n = no(a.id)!; return `<li class="iv-pon-c"><div class="iv-pon-t"><b class="num" title="Força na reação">${a.forca}</b><span><button type="button" class="lnk" data-n="${esc(a.id)}"><b data-tit>${esc(n.nome)}</b></button> ${ident(n, gerRot(a.ger) || a.ger + 'ª ramificação')}</span></div>
      <p class="iv-m">${esc(caminho(R, a.id).map((c) => no(c.id)?.nome || '').join(' → '))}</p><ul class="iv-pon-m">${a.missoes.map(missao).join('')}</ul><div class="iv-acoes sem-rel"><button type="button" class="ghost sm" data-ligar="${esc(a.id)}">Registrar ligação</button></div></li>`; };
    const lista = ptAba === 'fora' ? I.slice(0, ptLim).map(cartaoIlha) : A.slice(0, ptLim).map(cartaoAtalho), total = ptAba === 'fora' ? I.length : A.length;
    el.innerHTML = `<header class="iv-mv-h"><h2 class="iv-h" id="ivPtT">Pontes</h2><p class="note">Como ligar o que está longe de <b>${esc(nome)}</b>. Os fora de alcance formam <b>${I.length}</b> ${pl(I.length, 'ilha', 'ilhas')}: pontos ligados entre si, sem fio até aqui. Cada ilha traz as pistas que o mapa já tem e as missões que buscam a informação que falta. Ligação só entra com fonte: ache, registre com o link, e a ilha entra na reação.</p></header>
      <div class="iv-pon-bar"><div class="seg sm" role="group" aria-label="Mostrar"><button type="button" data-pt="fora" aria-pressed="${ptAba === 'fora'}">Ilhas fora de alcance · ${I.length}</button><button type="button" data-pt="longe" aria-pressed="${ptAba === 'longe'}">Abertos longe · ${A.length}</button></div>
      <p class="note">${semTraj} ${pl(semTraj, 'pessoa', 'pessoas')} sem trajetória no Big Data · ${ligs.length} ${pl(ligs.length, 'ligação registrada', 'ligações registradas')} no Studio</p></div>
      ${ptAba === 'longe' ? '<p class="note">Pontos da reação a partir da 3ª ramificação: uma ponte direta da equipe (ou uma casa da trajetória) os traz para perto.</p>' : ''}
      ${lista.length ? `<ol class="iv-pon-l rel-lista">${lista.join('')}</ol>` : `<p class="note">${ptAba === 'fora' ? 'Nenhum ponto fora de alcance: tudo no mapa se liga a ' + esc(nome) + '.' : 'Nenhum aberto além da 2ª ramificação.'}</p>`}
      ${total > ptLim ? `<p class="iv-radar-mais"><button type="button" class="ghost" data-ptmais>Mostrar mais ${Math.min(6, total - ptLim)} (${total - ptLim} restantes)</button></p>` : ''}`;
  }
  /** O formulário de ligação, dentro do dossiê. */
  function formLigacao(n: NoU): string {
    const eq = pes.filter(ehEquipe).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), ponte = rasc.tipo === 'ponte';
    return `<form class="iv-lig" data-form-lig novalidate><span class="lab">Registrar ligação de ${esc(curto(n.nome, 40))}</span>
      <div class="f"><label for="ivLigT">Tipo</label><select id="ivLigT" name="tipo">${TIPOS_LIGACAO.map(([v, t]) => `<option value="${v}"${v === rasc.tipo ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
      ${ponte ? `<div class="f"><label for="ivLigQ2">Quem da equipe</label><select id="ivLigQ2" name="quem"><option value="">Escolha</option>${eq.map((m) => `<option value="${esc(m.id)}"${m.id === rasc.quem ? ' selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></div>`
        : `<div class="f iv-busca"><label for="ivLigQ">Com</label><input id="ivLigQ" name="q" type="search" autocomplete="off" placeholder="Empresa, agência ou pessoa" value="${esc(rasc.q)}"><div class="iv-sug" id="ivLigS" role="list"></div></div>`}
      <div class="f"><label for="ivLigF">Fonte</label><input id="ivLigF" name="fonte" value="${esc(rasc.fonte)}" placeholder="${ponte ? 'Link ou registro: conversa com a equipe em 18/11' : 'Link: LinkedIn, notícia, site, ficha técnica'}"></div>
      <div class="iv-acoes"><button type="submit">Gravar ligação</button><button type="button" class="ghost" data-ligar-fechar>Cancelar</button></div>
      <p class="note" role="status">${esc(rasc.msg)}</p></form>`;
  }
  async function gravarLigacao(f: HTMLFormElement) {
    const n = no(ligDe); if (!n) return;
    const ponte = rasc.tipo === 'ponte', para = ponte ? ligDe : rasc.para, de = ponte ? ORIGEM : ligDe, fonte = rasc.fonte.trim();
    const erro = ponte ? (!rasc.quem ? 'Escolha quem da equipe conhece.' : !fonte ? 'Diga de onde vem a ponte (link ou registro da conversa).' : '')
      : !para || !no(para) ? 'Escolha com quem é a ligação, na lista que aparece ao digitar.' : para === ligDe ? 'Escolha outro ponto.' : !/^https?:\/\//.test(fonte) ? 'A fonte precisa ser um link (https://…).' : '';
    if (erro) { rasc.msg = erro; ficha(); return; }
    const doc: LigacaoInv = { id: 'lg-' + slug(`${de}-${para}-${rasc.tipo}`).slice(0, 80), de, para, tipo: rasc.tipo, deNome: no(de)?.nome, paraNome: no(para)?.nome, ...(ponte ? { quem: rasc.quem } : {}), fonte, criadoEm: new Date().toISOString() };
    const b = f.querySelector<HTMLButtonElement>('[type=submit]'); if (b) { b.disabled = true; b.textContent = 'Gravando…'; }
    try {
      if (colLig) await colLig.doc(doc.id).set(doc); else ligs = [...ligs.filter((x) => x.id !== doc.id), doc];
      $('#ivLive').textContent = `Ligação gravada: ${doc.deNome} → ${doc.paraNome}${colLig ? '' : ' (só nesta sessão)'}`;
      rasc = { tipo: rasc.tipo, q: '', para: '', quem: '', fonte: '', msg: 'Ligação gravada. O mapa se refaz com ela.' }; agendar();
    } catch (e) { rasc.msg = 'Não foi possível gravar: ' + mensagem(e); ficha(); }
  }

  /** O arquivo do mapa: HTML único, com o multiverso inteiro desenhado e navegável, para guardar ou mandar. */
  async function baixar(btn: HTMLButtonElement) {
    if (U.nos.size <= 1) return;
    const t = btn.textContent; btn.disabled = true; btn.textContent = 'Montando o arquivo…';
    try {
      const agora = new Date(), dados = dadosDoArquivo(U, R, M, { geradoEm: agora.toISOString(), novos });
      const html = await htmlDoMapa(dados, fontesDaPagina());
      const nome = `mapa-investigacao-${slug(no(M.semente)?.nome || 'produceria')}-${agora.toISOString().slice(0, 10)}.html`;
      const msg = await baixarArquivo(nome, html);
      $('#ivLive').textContent = msg || 'Download cancelado.';
      if (msg) { btn.textContent = msg.startsWith('Arquivo salvo') ? 'Mapa baixado' : t; window.setTimeout(() => { btn.textContent = t; }, 2500); } else btn.textContent = t;
    } catch (e) { $('#ivLive').textContent = 'Não foi possível montar o arquivo: ' + mensagem(e); btn.textContent = t; }
    finally { btn.disabled = false; }
  }

  /** O ponto e todos os seus antecessores até a semente. */
  function subida(): Set<string> {
    const rm = ramos(), s = new Set([sel]), fila = [sel];
    while (fila.length) { const r = rm.get(fila.pop()!); for (const p of r?.pais || []) if (!s.has(p.id)) { s.add(p.id); fila.push(p.id); } }
    return s;
  }
  /** Ids acesos: o caminho até a semente e os filhos diretos do ponto. */
  function acesos(): Set<string> | null {
    if (!sel) return null;
    const s = subida(), rm = ramos();
    for (const r of rm.values()) if (r.pais.some((p) => p.id === sel)) s.add(r.id);
    // fora de alcance: acende as ligações próprias que também estão no desenho
    if (!rm.has(sel)) for (const a of U.adj.get(sel) || []) if (pos.has(a.b)) s.add(a.b);
    return s;
  }
  function acender() {
    mvAcender();
    const viz = acesos();
    root.querySelectorAll<HTMLElement>('.iv-quadro [data-n]').forEach((b) => { b.classList.toggle('on', b.dataset.n === sel); b.classList.toggle('apaga', !!viz && !viz.has(b.dataset.n || '')); b.setAttribute('aria-pressed', String(b.dataset.n === sel)); });
  }
  function desenhar() {
    const q0 = root.querySelector<HTMLElement>('#ivQd'), svg = root.querySelector<SVGSVGElement>('#ivF'); if (!q0 || !svg) return;
    const B = q0.getBoundingClientRect(); if (!B.width) return;
    svg.setAttribute('viewBox', `0 0 ${B.width} ${q0.scrollHeight}`); svg.style.height = q0.scrollHeight + 'px';
    const anima = performance.now() < animarAte; svg.classList.toggle('entra', anima);
    const pos = new Map<string, DOMRect>();
    q0.querySelectorAll<HTMLElement>('[data-n]').forEach((b) => pos.set(b.dataset.n || '', b.getBoundingClientRect()));
    const viz = acesos(), up = sel ? subida() : null; let s = '', pontos = '';
    for (const r of G.flat()) for (const [ip, p] of r.pais.entries()) {
      const a = pos.get(p.id), b = pos.get(r.id); if (!a || !b) continue;
      const lig = !up || p.id === sel || (up.has(p.id) && up.has(r.id));
      const x1 = a.right - B.left, y1 = a.top + a.height / 2 - B.top, x2 = b.left - B.left, y2 = b.top + b.height / 2 - B.top, m = (x2 - x1) / 2;
      const cls = p.rotulo === 'virou' ? 'f-sucessao' : p.id === ORIGEM || /^ponte/.test(p.rotulo) ? 'f-ponte' : no(r.id)?.tipo === 'pessoa' || no(p.id)?.tipo === 'pessoa' ? 'f-org-pessoa' : 'f-conta';
      s += `<path class="${cls}${ip ? ' f-extra' : ''}${novo(r.id) ? ' f-novo' : ''}${viz ? (lig ? ' acesa' : ' apaga') : ''}"${anima ? ` pathLength="1" style="--d:${(r.ger * 0.16 + 0.12).toFixed(2)}s"` : ''} d="M${x1},${y1} C${x1 + m},${y1 + 10} ${x2 - m},${y2 + 10} ${x2},${y2}"></path>`;
      if (viz && lig) pontos += `<circle cx="${x1}" cy="${y1}" r="3.5"></circle><circle cx="${x2}" cy="${y2}" r="3.5"></circle>`;
    }
    svg.innerHTML = s + pontos;
  }
  function ficha() {
    const n = sel ? no(sel) : undefined, el = $('#ivFi');
    $('#ivMesa').classList.toggle('com-ficha', !!n);
    if (!n) { el.innerHTML = ''; return; }
    const r = ramos().get(sel), cam = caminho(R, sel);
    const viz = (U.adj.get(sel) || []).slice().sort((a, b) => (no(b.b)?.nota || 0) - (no(a.b)?.nota || 0));
    const chip = (id: string, extra = '') => { const y = no(id); return y ? `<button type="button" class="chip sm" data-n="${esc(id)}">${esc(curto(y.nome, 34))}${extra}</button>` : ''; };
    el.innerHTML = `<article class="iv-dossie"><header><span class="iv-k">Dossiê · ${esc(TIPO[n.tipo])}${r ? ' · ' + esc(gerRot(r.ger) || '') : M.foraIds.includes(sel) ? ' · Fora de alcance' : ''}</span><h3>${esc(n.nome)}</h3>${n.extinta ? '<span class="iv-car">Extinta</span>' : ''}<button type="button" class="iv-fechar" data-fechar aria-label="Fechar o dossiê">×</button></header>
    ${n.tipo !== 'origem' ? `<p class="iv-idd">${ident(n)}${n.nivel ? ` <span class="note">(${esc(ROT[n.nivel] || '')})</span>` : ''}</p>` : ''}
    ${n.tipo !== 'origem' && !n.extinta ? `<div><span class="lab">Possibilidade de negócio</span><div class="iv-forca"><span class="iv-bar" aria-hidden="true"><i style="width:${n.nota}%"></i></span><b class="num">${n.nota}</b></div></div>` : ''}
    ${n.tipo !== 'origem' && !n.extinta && !ehCliente(n) && !semEmpresa(n) ? (() => { const a = acaoDe(n); return `<div class="iv-pa-d"><span class="lab">Próxima ação</span><p><b>${esc(ROT_ACAO[a.acao])}</b>${a.pronto ? ' <span class="tag ok">pronto</span>' : ''}</p><p class="note">${esc(a.texto)}</p></div>`; })() : ''}
    ${trilhaDe(n)}
    ${!r && M.foraIds.includes(sel) ? `<p class="note">Sem ligação com ${esc(no(R.semente)?.nome || '')} no Big Data. Abra a reação a partir daqui para ver o que ele alcança.</p>` : ''}
    ${n.fatos.length ? `<ul class="iv-fatos">${n.fatos.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
    ${cam.length > 1 ? `<div><span class="lab">Caminho</span><p class="iv-cam">${cam.map((c, i) => `${i ? `<span class="iv-seta" aria-hidden="true">→</span><span class="iv-rot" title="${esc(c.rotulo)}">${esc(curto(c.rotulo, 34))}</span>` : ''}${chip(c.id)}`).join(' ')}</p></div>` : ''}
    ${r && r.pais.length > 1 ? `<p class="note">${r.pais.length} caminhos chegam aqui: ${r.pais.map((p) => esc(no(p.id)?.nome || '')).join(', ')}.</p>` : ''}
    ${viz.length ? `<div><span class="lab">Ligações no Big Data (${viz.length})</span><p class="iv-cam">${viz.slice(0, 10).map((a) => chip(a.b, ` <span class="iv-rot">${esc(curto(a.rotulo, 26))}</span>`)).join(' ')}${viz.length > 10 ? ` <span class="note">e mais ${viz.length - 10}</span>` : ''}</p></div>` : ''}
    ${n.tipo !== 'origem' ? contatoHtml(n) : ''}
    ${n.fontes.length ? `<p class="note"><span class="lab">Fontes</span> ${[...new Set(n.fontes)].slice(0, 5).map((u) => link(u, host(u))).filter(Boolean).join(' · ')}</p>` : ''}
    <div class="iv-acoes">${n.tipo !== 'origem' && !n.extinta ? `<button type="button" data-mesa="${esc(sel)}">Escrever pela Mesa comercial</button>` : ''}${sel !== R.semente ? `<button type="button" class="${n.tipo !== 'origem' && !n.extinta ? 'ghost' : ''}" data-s="${esc(sel)}">Abrir a reação a partir daqui</button>` : ''}${n.tipo !== 'origem' && !n.extinta ? (ehCliente(n) ? `<a class="tag ok" href="#captacao">${esc(casaDe(n)!.nome)} já é cliente: expansão na Captação</a>` : semEmpresa(n) ? '<span class="note">Sem empresa registrada: registre onde trabalha para pôr no radar.</span>' : n.alvo ? '<a class="tag ok" href="#captacao">Já está no radar da Captação</a>' : `<button type="button" class="ghost" data-alvo="${esc(sel)}">Pôr no radar da Captação</button>`) : ''}${n.tipo !== 'origem' && ligDe !== sel ? `<button type="button" class="ghost" data-ligar="${esc(sel)}">Registrar ligação</button>` : ''}<a class="lnk" href="#bigdata">Ver no Big Data</a></div>${ligDe === sel && n.tipo !== 'origem' ? formLigacao(n) : ''}</article>`;
  }

  /** A linhagem da agência (extinta → herdeira), quando o ponto faz parte de uma: a reação segue pela casa que herdou. */
  function trilhaDe(n: NoU) {
    if (n.tipo !== 'agencia') return '';
    const l = ags.filter((o) => o.perfil === 'extinta').map((o) => linhagem(o, ags)).filter((x) => x.length > 1 && x.some((y) => y.nome === n.nome)).sort((a, b) => b.length - a.length)[0];
    if (!l) return '';
    const id = (nome: string) => [...U.nos.values()].find((y) => y.nome === nome)?.id || '';
    return `<div><span class="lab">Linhagem</span><div class="iv-trilha">${l.map((y, i) => `<button type="button" class="iv-et${y.perfil === 'extinta' ? ' ext' : ' viva'}" ${id(y.nome) ? `data-s="${esc(id(y.nome))}"` : 'disabled'}>${esc(y.nome)}${y.perfil === 'extinta' ? '<i>extinta</i>' : i ? '<i>hoje</i>' : ''}</button>`).join('<span class="iv-seta" aria-hidden="true">→</span>')}</div></div>`;
  }

  /** Contato publicado do ponto: e-mails com a página de origem, LinkedIn e site. */
  function contatoHtml(n: NoU) {
    const { c, emails } = emailsDe(n), li = linkedinDe(n), site = n.tipo !== 'pessoa' ? c?.site : '';
    const lis = emails.map((e) => `<li><a href="mailto:${esc(e.email)}">${esc(e.email)}</a> <span class="note">${esc(n.tipo === 'pessoa' ? 'da empresa · ' + e.tipo : e.tipo)}${e.fonte ? ` · ${link(e.fonte, 'fonte')}` : ''}</span></li>`).join('');
    const extra = [liHtml(n), site ? link(site, host(site)) : ''].filter(Boolean).join(' · ');
    return `<div class="iv-cto"><span class="lab">Contato</span>${lis ? `<ul class="iv-cto-l">${lis}</ul>` : `<p class="note">Sem e-mail publicado${n.tipo === 'pessoa' ? ' (nem da empresa)' : ''}. ${li ? 'O caminho é o LinkedIn.' : 'Ache o perfil pela busca e grave o link aqui.'}</p>`}<p class="iv-cto-x">${extra}${li ? ' <span class="note">confirmado</span>' : ''}</p>${!li && !n.extinta ? liForm(n) : ''}</div>`;
  }

  /** O funil do radar: das possibilidades às prontas para abordar. Cada degrau filtra a lista. */
  function funil(L: ReturnType<typeof leads>) {
    const A = L.map((x) => acaoDe(x.no)), t = Math.max(1, L.length);
    const degraus: [string, string, number][] = [['', 'Possibilidades', L.length], ['caminho', 'Com caminho de contato', A.filter((a) => a.caminho).length], ['sinal', 'Com sinal recente', A.filter((a) => a.sinal).length], ['pronto', 'Prontos: caminho e sinal', A.filter((a) => a.pronto).length]];
    $('#ivFu').innerHTML = degraus.map(([v, rot, n]) => `<button type="button" class="iv-fu-l" data-lf="${v}" aria-pressed="${lf === v}"><span class="iv-fu-r">${rot}</span><span class="iv-fu-b" aria-hidden="true"><i style="width:${Math.max(n ? 0.8 : 0, (100 * n) / t).toFixed(1)}%"></i></span><b class="num">${n}</b><span class="note">${v ? `${Math.round((100 * n) / t)}%` : ''}</span></button>`).join('');
  }

  function radar(L: ReturnType<typeof leads>) {
    funil(L);
    const ac = new Map<string, ProximaAcao>();
    const aDe = (n: NoU) => { let a = ac.get(n.id); if (!a) { a = acaoDe(n); ac.set(n.id, a); } return a; };
    if (lf === 'novo') { const rm = ramos(); L = [...novos].map((id) => ({ id, no: no(id)!, forca: rm.get(id)?.forca ?? no(id)?.nota ?? 0, pais: [], ger: rm.get(id)?.ger ?? 0 })).filter((x) => x.no && !x.no.extinta && x.no.tipo !== 'origem').sort((a, b) => b.forca - a.forca); }
    else if (lf) L = L.filter((x) => { const a = aDe(x.no); return lf === 'contrata' ? x.no.nivel === 'contrata' : lf === 'caminho' ? a.caminho : lf === 'sinal' ? a.sinal : lf === 'pronto' ? a.pronto : a.acao === lf; });
    $('#ivLE').innerHTML = ROT_LF[lf] ? `Filtro: ${ROT_LF[lf]} · ${L.length} · <button type="button" class="lnk" data-lf="">tirar o filtro</button>` : '';
    const resto = L.length - lim, max = Math.max(1, ...L.map((x) => x.forca));
    // o que a reação abriu e o radar deixa de fora: clientes atuais (expansão) e contatos sem empresa registrada
    const abertos = R.geracoes.slice(1).flat().map((r) => no(r.id)).filter((y): y is NoU => !!y && !y.extinta);
    const cli = abertos.filter((y) => y.cliente || y.naConta), sem = abertos.filter(semEmpresa);
    const chips = (l: NoU[]) => l.slice(0, 6).map((y) => `<button type="button" class="chip sm" data-n="${esc(y.id)}">${esc(curto(y.nome, 30))}</button>`).join(' ') + (l.length > 6 ? ` <span class="note">e mais ${l.length - 6}</span>` : '');
    const fora = lf ? '' : [
      cli.length ? `<p class="note">${cli.length} ${pl(cli.length, 'ponto de cliente atual fica', 'pontos de clientes atuais ficam')} fora do radar: são expansão, não prospecção (veja "Onde crescer" na ficha da Captação). ${chips(cli)}</p>` : '',
      sem.length ? `<p class="note">${sem.length} ${pl(sem.length, 'contato da equipe sem empresa registrada fica', 'contatos da equipe sem empresa registrada ficam')} fora do radar: abra no mapa e registre onde trabalha. ${chips(sem)}</p>` : '',
    ].join('');
    $('#ivLM').innerHTML = (resto > 0 ? `<button type="button" class="ghost" data-rmais>Mostrar mais ${Math.min(10, resto)} (${resto} restantes)</button>` : '') + fora;
    $('#ivL').innerHTML = L.length ? L.slice(0, lim).map((x) => {
      const cam = caminho(R, x.id).map((c) => no(c.id)?.nome || '').join(' → '), cli = ehCliente(x.no), a = cli || semEmpresa(x.no) ? null : aDe(x.no), rk = topo.get(x.id);
      // a ação já diz "pedir apresentação": o fato da ponte não se repete nas etiquetas
      const fts = a?.acao === 'apresentar' ? x.no.fatos.filter((f) => !/ponte com a PRODUCERIA/i.test(f)) : x.no.fatos;
      const prim = !a ? '' : a.acao === 'achar' ? liHtml(x.no) : `<button type="button" class="sm" data-mesa="${esc(x.id)}">${a.acao === 'apresentar' ? 'Pedir apresentação' : 'Escrever'} pela Mesa</button>`;
      return `<li class="iv-ld${x.id === sel ? ' on' : ''}${a?.pronto ? ' pronto' : ''}"><span class="iv-ldn"><b class="num">${x.forca}</b><span class="iv-ldb" aria-hidden="true"><i style="width:${Math.round((100 * x.forca) / max)}%"></i></span></span><span class="iv-ldc"><span>${rk ? `<span class="iv-rk" title="${rk}º mais forte do radar, com o mesmo número no multiverso">${rk}</span> ` : ''}<button type="button" class="lnk" data-n="${esc(x.id)}"><b data-tit>${esc(x.no.nome)}</b></button>${novo(x.id) ? ' <span class="iv-novo">novo</span>' : ''}</span> ${ident(x.no)}${a ? `<span class="iv-pa a-${a.acao}"><b>${esc(ROT_ACAO[a.acao])}</b>${a.pronto ? '<span class="tag ok">pronto</span>' : ''}<span>${esc(a.texto)}</span></span>` : ''}<span class="iv-m">${esc(curto(cam, 140))}</span>${fts.length ? `<span class="iv-fatos-l">${fts.slice(0, 3).map((f) => `<span>${esc(f)}</span>`).join('')}</span>` : ''}</span><span class="iv-lda sem-rel">${prim}${cli ? '<span class="tag">cliente</span>' : x.no.alvo ? '<span class="tag ok">no radar</span>' : `<button type="button" class="ghost sm" data-alvo="${esc(x.id)}">Pôr no radar</button>`}</span></li>`;
    }).join('') : `<li class="note">${lf === 'novo' ? 'Nada novo neste dia.' : lf ? 'Nenhuma possibilidade com este filtro nesta reação.' : 'Nenhuma possibilidade a partir deste ponto ainda.'}</li>`;
  }

  const reabrir = () => {
    lim = 10; const s0 = rastroIds[rastroIds.length - 1];
    // "Tudo": uma ramificação para cada volta do multiverso, sem corte; Essencial e Ampla cortam nas 4 primeiras
    const lims = ab === 3 ? Array<number>(Math.max(1, multiverso(U, s0).camadas.length - 1)).fill(1e6) : LIMITES.map((l) => Math.round(l * (ab === 2 ? 1.8 : 1)));
    R = reacao(U, s0, lims); G = ordenarReacao(R); M = multiverso(U, R.semente, R); if (sel && !ramos().has(sel)) sel = ''; render(); };
  const recalcular = () => {
    const G = montarGrafo({ mercado, movimentos: movs, empresas: emp, agencias: ags, pessoas: pes.filter((p) => p.nome && p.organizacao) as PessoaMapa[] });
    U = montarUniverso({ empresas: G.empresas, agencias: G.agencias, pessoas: pes, orgsInv: [...ags, ...emp], alvos, ligacoes: ligs });
    rastroIds = rastroIds.filter((id) => U.nos.has(id)); if (!rastroIds.length) rastroIds = [ORIGEM];
    // a tela sempre abre pela PRODUCERIA; a troca de conta do dia fica a um clique, na faixa "Hoje no mapa"
    reabrir();
    // veio de outra tela com um ponto em foco (ex.: "Ver no multiverso" da Mesa comercial)
    if (pend && U.nos.has(pend)) { const id = pend; pend = ''; requestAnimationFrame(() => localizar(id)); } else if (pend && Date.now() > pendAte) pend = '';
  };
  let tRe = 0;
  const agendar = () => { clearTimeout(tRe); tRe = window.setTimeout(recalcular, 60); };

  const partir = (id: string) => {
    if (!U.nos.has(id)) return;
    const i = rastroIds.indexOf(id); rastroIds = i >= 0 ? rastroIds.slice(0, i + 1) : [...rastroIds, id].slice(-6);
    sel = ''; reabrir(); $('#ivLive').textContent = `Reação a partir de ${no(id)!.nome}: ${leads(U, R).length} possibilidades`;
    const rolo = $('#ivRolo'); rolo.scrollTo({ top: 0, left: 0 }); if (rolo.getBoundingClientRect().top < 0) rolo.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const escolher = (id: string) => {
    sel = sel === id ? '' : id;
    if (sel && novo(sel)) { visto.add(sel); guardar(); root.querySelectorAll<HTMLElement>(`[data-n="${CSS.escape(sel)}"]`).forEach((b) => { b.classList.remove('novo'); b.querySelector('.iv-novo')?.remove(); b.parentElement?.querySelector('.iv-novo')?.remove(); b.querySelector('.mv-pulso')?.remove(); }); hoje(); }
    acender();
    if (sel && visao === 'multiverso') enquadrar();
    desenhar(); ficha(); radar(leads(U, R)); const n = no(sel); $('#ivLive').textContent = n ? `${n.nome} selecionado` : 'Seleção desfeita'; };

  /** Troca o filtro do radar e marca os botões, o funil e os indicadores. */
  function filtroRadar(v: string) {
    lf = v; lim = 10;
    $('#ivLF').querySelectorAll<HTMLElement>('[data-lf]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.lf || '') === lf)));
    render();
  }

  async function porNoRadar(id: string, btn: HTMLButtonElement) {
    const n = no(id); if (!n) return;
    if (semEmpresa(n)) { $('#ivLive').textContent = `${n.nome} não tem empresa registrada: registre onde trabalha antes de pôr no radar.`; return; }
    const org = casaDe(n) || (n.tipo === 'pessoa' ? [...(U.adj.get(id) || [])].map((a) => no(a.b)).find((y) => y && (y.tipo === 'empresa' || y.tipo === 'agencia')) : undefined);
    const nome = org?.nome || n.org || n.nome;
    if (org?.cliente) { $('#ivLive').textContent = `${nome} já é cliente: a expansão fica na ficha da Captação, em "Onde crescer".`; return; }
    const ja = alvos.find((a) => a.id === 'al-' + slug(nome) || mesmaEmpresa(a.nome, nome));
    if (ja) { $('#ivLive').textContent = `${nome} já está no radar da Captação (${ja.status || 'Mapeado'}).`; return; }
    const cam = caminho(R, id).map((c) => no(c.id)?.nome || '').join(' → ');
    const pessoas = (U.adj.get(org?.id || '') || []).map((a) => no(a.b)).filter((y): y is NoU => !!y && y.tipo === 'pessoa');
    const perfilOrg = org?.tipo === 'agencia' ? ags.find((a) => a.nome === org.nome)?.perfil : '';
    // o "por que agora" só leva sinal real (conta nova, troca de agência, notícia recente); o caminho da reação vai para as notas
    const doc: Alvo = { id: 'al-' + slug(nome), nome, perfil: org?.tipo === 'empresa' ? 'inhouse' : /independente/i.test(perfilOrg || '') ? 'independente' : undefined,
      contato: (n.tipo === 'pessoa' ? [n, ...pessoas.filter((p) => p.id !== id)] : pessoas).slice(0, 4).map((p) => `${p.nome} (${p.sub})`).join('; '),
      gatilho: org?.sinal || (n.tipo !== 'pessoa' ? n.sinal : '') || '', fonte: n.fontes[0] || org?.fontes[0] || '', status: 'Mapeado',
      proximoPasso: n.tipo === 'pessoa' ? `Abordar ${n.nome} pelo caminho mapeado` : 'Achar quem contrata produção e fazer o primeiro contato', prazo: addDias(hojeISO(), 7),
      notas: `Caminho na reação em cadeia: ${cam}.${n.fatos.length ? ` ${n.fatos.slice(0, 3).join('; ')}.` : ''}`, origem: 'Investigação · reação em cadeia', criadoEm: new Date().toISOString() } as Alvo;
    btn.disabled = true; btn.textContent = 'Criando…';
    if (!colAlvos) { alvos = [...alvos, doc]; agendar(); $('#ivLive').textContent = `${nome} entrou no radar (só nesta sessão).`; return; }
    try { await colAlvos.doc(doc.id).set(doc); $('#ivLive').textContent = `${nome} entrou no radar da Captação, coluna Mapeado.`; }
    catch (e) { btn.disabled = false; btn.textContent = 'Tentar de novo'; $('#ivLive').textContent = 'Não foi possível criar o alvo: ' + mensagem(e); }
  }

  root.addEventListener('click', (ev) => {
    const el = elDe(ev);
    const a = el.closest<HTMLButtonElement>('[data-alvo]'); if (a) { ev.preventDefault(); porNoRadar(a.dataset.alvo || '', a); return; }
    const bx = el.closest<HTMLButtonElement>('[data-baixar]'); if (bx) { ev.preventDefault(); baixar(bx); return; }
    if (el.closest('[data-ligar-fechar]')) { ligDe = ''; rasc.msg = ''; ficha(); return; }
    const lg = el.closest<HTMLElement>('[data-ligar]'); if (lg) { const id = lg.dataset.ligar || ''; if (ligDe !== id) rasc = { tipo: no(id)?.tipo === 'pessoa' ? 'passou' : 'atende', q: '', para: '', quem: '', fonte: '', msg: '' }; ligDe = id; if (sel !== id) { sel = id; acender(); desenhar(); } ficha(); $('#ivMesa').scrollIntoView({ behavior: 'smooth', block: 'start' }); root.querySelector<HTMLElement>('#ivLigT')?.focus(); return; }
    const lp = el.closest<HTMLElement>('[data-lig-para]'); if (lp) { rasc.para = lp.dataset.ligPara || ''; rasc.q = no(rasc.para)?.nome || ''; ficha(); return; }
    const pt = el.closest<HTMLElement>('[data-pt]'); if (pt) { ptAba = pt.dataset.pt === 'longe' ? 'longe' : 'fora'; ptLim = 6; pontes(); return; }
    if (el.closest('[data-ptmais]')) { ptLim += 6; pontes(); return; }
    const lt = el.closest<HTMLElement>('[data-litipo]'); if (lt) { liTipo = (lt.dataset.litipo as typeof liTipo) || 'pessoa'; liLim = 12; pente(); return; }
    if (el.closest('[data-limais]')) { liLim += 12; pente(); return; }
    if (el.closest('[data-semli]')) { slOn = !slOn; try { localStorage.setItem(SL, slOn ? '1' : '0'); } catch { /* sem armazenamento */ } filtrar(); rotulos(); $('#ivLive').textContent = slOn ? 'Só os pontos sem LinkedIn no mapa' : 'Todos os pontos de volta ao mapa'; return; }
    if (el.closest('[data-fora]')) { foraOn = !foraOn; try { localStorage.setItem(FORA, foraOn ? '1' : '0'); } catch { /* sem armazenamento */ } if (!foraOn && sel && !ramos().has(sel)) sel = ''; aplicarVisao(); render(); $('#ivLive').textContent = foraOn ? `${M.fora} pontos fora de alcance no multiverso` : 'Fora de alcance escondidos'; return; }
    const vb = el.closest<HTMLElement>('[data-visao]'); if (vb) { visao = vb.dataset.visao === 'colunas' ? 'colunas' : 'multiverso'; try { localStorage.setItem(MODO, visao); } catch { /* sem armazenamento */ } aplicarVisao(); render(); return; }
    const zb = el.closest<HTMLElement>('[data-zoom]'); if (zb) { const f = Number(zb.dataset.zoom); if (f) zoom(f, mvW / 2, mvH / 2, true); else { vk = 1; vx = 0; vy = 0; mover(true); clearTimeout(tRot); tRot = window.setTimeout(rotulos, 380); } return; }
    if (arrastou) { arrastou = false; return; }
    const d = el.closest<HTMLElement>('[data-dia]'); if (d) { const v = d.dataset.dia || ''; foco = foco === v ? '' : v; if (lf === 'novo') lim = 10; render(); $('#ivLive').textContent = foco ? `Dia em foco: ${dt(foco)}` : 'De volta ao mais recente'; return; }
    const j = el.closest<HTMLElement>('[data-jan]'); if (j) { janela = Number(j.dataset.jan) || 30; hoje(); return; }
    if (el.closest('[data-novos]')) { filtroRadar('novo'); $('#ivLT').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (el.closest('[data-vistos]')) { novos.forEach((id) => visto.add(id)); guardar(); render(); $('#ivLive').textContent = 'Tudo marcado como visto'; return; }
    const s = el.closest<HTMLElement>('[data-s]'); if (s) { ev.preventDefault(); $<HTMLInputElement>('#ivQ').value = ''; $('#ivS').innerHTML = ''; partir(s.dataset.s || ''); return; }
    if (el.closest('[data-fechar]')) { const v = sel; escolher(sel); root.querySelector<HTMLElement>(`.iv-quadro [data-n="${CSS.escape(v)}"]`)?.focus(); return; }
    if (el.closest('[data-rmais]')) { lim += 10; radar(leads(U, R)); return; }
    const kk = el.closest<HTMLElement>('[data-kpi]'); if (kk) {
      const k = kk.dataset.kpi || '';
      filtroRadar(k === 'radar' || lf === k ? '' : k); irPara($('#ivLT').parentElement); return;
    }
    const f = el.closest<HTMLElement>('[data-lf]'); if (f) { filtroRadar(f.dataset.lf || ''); if (f.closest('#ivLE')) $('#ivLT').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const k = el.closest<HTMLElement>('[data-ab]'); if (k) { ab = Number(k.dataset.ab) || 1; marcarAb(); vk = 1; vx = 0; vy = 0; reabrir(); return; }
    if (el.closest('[data-pg]')) { pgOn = !pgOn; try { localStorage.setItem(PG, pgOn ? '1' : '0'); } catch { /* sem armazenamento */ } filtrar(); rotulos(); $('#ivLive').textContent = pgOn ? 'Contratam produção gráfica: só eles no mapa' : 'Contratam produção gráfica: todos de volta ao mapa'; return; }
    const tb = el.closest<HTMLElement>('[data-tf]'); if (tb) { const t = tb.dataset.tf || ''; if (!tf.delete(t)) tf.add(t); guardarTipos(); filtrar(); rotulos(); $('#ivLive').textContent = `${tb.textContent?.trim()}: ${tf.has(t) ? 'escondidos' : 'no mapa'}`; return; }
    const em = el.closest<HTMLElement>('[data-mesa]'); if (em) { levarPara('disparos', em.dataset.mesa || ''); return; }
    const b = el.closest<HTMLElement>('[data-n]'); if (!b || !root.contains(b)) return;
    ev.preventDefault(); const id = b.dataset.n || '';
    if (!ramos().has(id) && !(b.closest('#ivRd') && foraSet().has(id)) && !b.closest('#ivPt, #ivFi')) { partir(id); return; }
    if (b.closest('#ivPt')) { if (sel !== id) escolher(id); $('#ivMesa').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; } // ponto fora da reação: abre a partir dele (no multiverso, o fora de alcance abre o dossiê)
    escolher(id); if (b.closest('#ivFi, #ivL')) root.querySelector<HTMLElement>(`.iv-quadro [data-n="${CSS.escape(sel)}"]`)?.focus();
  });
  const tecla = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && sel && !(ev.target as HTMLElement).closest?.('#ivQ')) { const v = sel; escolher(sel); root.querySelector<HTMLElement>(`.iv-quadro [data-n="${CSS.escape(v)}"]`)?.focus(); } };
  document.addEventListener('keydown', tecla);
  // a busca abre com todo o mapa, por categoria; escolher um nome parte a reação dele
  sugerir('ivQ', () => {
    const G0 = (t: string) => [...U.nos.values()].filter((n) => n.tipo === t).map((n) => ({ texto: n.nome, valor: n.id, sub: n.tipo === 'pessoa' ? [n.sub, n.org].filter(Boolean).join(' · ') : n.sub.split(' · ').filter((x) => x && !/^(Agência|Anunciante|Organização)$/.test(x)).join(' · ') || undefined, peso: n.nota + (novos.has(n.id) ? 50 : 0) }));
    return [{ nome: 'Agências', itens: G0('agencia') }, { nome: 'Anunciantes', itens: G0('empresa') }, { nome: 'Pessoas', itens: G0('pessoa') }];
  }, { titulo: 'Todo o mapa · escolha um ponto e o mapa vai até ele', aoEscolher: (it, _g, c) => { c.value = ''; $('#ivS').innerHTML = ''; localizar(it.valor || ''); } });
  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLInputElement; if (!t.closest?.('[data-form-lig]')) return;
    if (t.name === 'fonte') rasc.fonte = t.value;
    if (t.name === 'q') { rasc.q = t.value; rasc.para = ''; const s = root.querySelector('#ivLigS'); if (s) s.innerHTML = buscarNo(U, t.value).filter((n) => n.id !== ligDe && n.id !== ORIGEM).map((n) => `<button type="button" role="listitem" data-lig-para="${esc(n.id)}"><b>${esc(n.nome)}</b>${ident(n)}</button>`).join(''); }
  });
  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLSelectElement; if (!t.closest?.('[data-form-lig]')) return;
    if (t.name === 'tipo') { rasc.tipo = t.value as TipoLigacao; rasc.msg = ''; ficha(); root.querySelector<HTMLElement>('#ivLigT')?.focus(); }
    if (t.name === 'quem') rasc.quem = t.value;
  });
  root.addEventListener('submit', (ev) => { const fl = (ev.target as HTMLElement).closest<HTMLFormElement>('[data-form-li]'); if (fl) { ev.preventDefault(); const b = fl.querySelector<HTMLButtonElement>('[type=submit]'); if (b) { b.disabled = true; b.textContent = 'Gravando…'; } gravarLinkedin(fl.dataset.formLi || '', fl.querySelector<HTMLInputElement>('input')?.value || ''); } });
  root.addEventListener('submit', (ev) => { const f = (ev.target as HTMLElement).closest<HTMLFormElement>('[data-form-lig]'); if (!f) return; ev.preventDefault(); gravarLigacao(f); });
  let quadro = 0, quadroMv = 0;
  const redesenhar = () => { cancelAnimationFrame(quadro); quadro = requestAnimationFrame(desenhar); };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(redesenhar) : null;
  ro?.observe($('#ivQd'));
  // Multiverso: redesenha quando o palco muda de tamanho; arraste anda, pinça (ou Ctrl + rolar) aproxima no cursor
  let arrastou = false;
  const svgMv = root.querySelector('#ivRdS') as SVGSVGElement;
  const roMv = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { const B = svgMv.getBoundingClientRect(); if (Math.abs(B.width - mvW) < 1 && Math.abs(B.height - mvH) < 1) return; cancelAnimationFrame(quadroMv); quadroMv = requestAnimationFrame(() => { radial(); mvAcender(); }); }) : null;
  roMv?.observe(svgMv);
  const ponto = (ev: { clientX: number; clientY: number }) => { const B = svgMv.getBoundingClientRect(); return [ev.clientX - B.left, ev.clientY - B.top]; };
  svgMv.addEventListener('wheel', (ev) => { if (!ev.ctrlKey && !ev.metaKey) return; ev.preventDefault(); const [x, y] = ponto(ev); zoom(Math.exp(-ev.deltaY * 0.01), x, y); }, { passive: false });
  let ini: { x: number; y: number; vx: number; vy: number; id: number } | null = null;
  svgMv.addEventListener('pointerdown', (ev) => { if (ev.button !== 0) return; ini = { x: ev.clientX, y: ev.clientY, vx, vy, id: ev.pointerId }; arrastou = false; });
  svgMv.addEventListener('pointermove', (ev) => {
    if (!ini || ev.pointerId !== ini.id) return;
    const dx = ev.clientX - ini.x, dy = ev.clientY - ini.y;
    if (!arrastou && Math.hypot(dx, dy) < 5) return;
    if (!arrastou) { arrastou = true; svgMv.setPointerCapture(ev.pointerId); svgMv.classList.add('anda'); }
    vx = ini.vx + dx; vy = ini.vy + dy; mover(false);
  });
  const soltar = () => { if (ini && arrastou) { svgMv.classList.remove('anda'); clearTimeout(tRot); tRot = window.setTimeout(rotulos, 60); window.setTimeout(() => { arrastou = false; }, 0); } ini = null; };
  svgMv.addEventListener('pointerup', soltar); svgMv.addEventListener('pointercancel', soltar);
  svgMv.addEventListener('dblclick', (ev) => { const g = (ev.target as Element).closest?.('[data-n]') as HTMLElement | null; if (g) { ev.preventDefault(); pairar(''); partir(g.dataset.n || ''); } });
  svgMv.addEventListener('pointermove', (ev) => { if (ini && arrastou) return; const g = (ev.target as Element).closest?.('[data-n]') as HTMLElement | null; pairar(g?.dataset.n || '', ev); });
  svgMv.addEventListener('pointerleave', () => pairar(''));
  svgMv.addEventListener('focusin', (ev) => { const g = (ev.target as Element).closest?.('[data-n]') as HTMLElement | null; if (g) pairar(g.dataset.n || ''); });
  svgMv.addEventListener('focusout', () => pairar(''));
  svgMv.addEventListener('keydown', (ev) => { const g = (ev.target as Element).closest?.('[data-n]'); if (g && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); g.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
  aplicarVisao();
  document.fonts?.ready.then(redesenhar).catch(() => {});
  render();
  lerBase<MercadoBase>('mercado').then((m) => { mercado = m; agendar(); }).catch(() => {});
  (async () => {
    const db = await banco(); if (!db) return;
    const sub = <T>(nome: string, f: (l: T[]) => void) => offs.push(db.collection<T>(nome).onSnapshot((s) => { f(s.docs.map(comId) as T[]); agendar(); }, () => {}));
    sub<MovimentoBase & { id: string }>('movimentos', (l) => { movs = l; });
    sub<PessoaInv>('mapa_pessoas', (l) => { pes = l; });
    sub<AgenciaMapa & OrgInv>('mapa_agencias', (l) => { ags = l; });
    sub<EmpresaMapa & OrgInv>('mapa_empresas', (l) => { emp = l; });
    colAlvos = db.collection<Alvo>('alvos');
    colPes = db.collection<PessoaInv>('mapa_pessoas'); colAg = db.collection<OrgInv>('mapa_agencias'); colEm = db.collection<OrgInv>('mapa_empresas');
    colLig = db.collection<LigacaoInv>('mapa_ligacoes');
    sub<LigacaoInv>('mapa_ligacoes', (l) => { ligs = l; });
    sub<Alvo>('alvos', (l) => { alvos = l; });
    offs.push(db.collection<ContatoOrg>('contatos').onSnapshot((s) => { contatos = s.docs.map(comId) as ContatoOrg[]; ficha(); }, () => {}));
  })();
  return () => { document.removeEventListener('keydown', tecla); ro?.disconnect(); cancelAnimationFrame(quadro); clearTimeout(tRe); clearTimeout(tAnim); clearTimeout(tRot); roMv?.disconnect(); cancelAnimationFrame(quadroMv); for (const o of offs) { try { o(); } catch { /* já cancelado */ } } };
}
