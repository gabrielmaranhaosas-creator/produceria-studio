/**
 * O arquivo do mapa da Investigação: um HTML único, sem rede, com o multiverso desenhado e navegável (zoom, arrasto,
 * busca, dossiê, radar, ramificações). As fontes da casa vão embutidas quando a página do Studio as tem.
 */
import type { MapaArquivo } from './investigacao';
import { logoSvg, ASSINATURA } from './marca';
import visorGz from './mapa-visor.js?minigz';
import estiloGz from './mapa-visor.css?minigz';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Nos títulos (PTYPE em caixa alta), o nome PRODUCERIA vira o logo do Studio, com o i minúsculo. */
const LOGO_NOME = logoSvg({ rotulo: false });
const comLogo = (s: string) => esc(s).replace(/\bPRODUCERIA\b/gi, `<span class="nm-logo" role="img" aria-label="PRODUCERIA">${LOGO_NOME}</span>`);
/** JSON que pode morar dentro de <script>: nada de "</script>" nem "<!--" no meio. */
const jsonSeguro = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

/** As @font-face da PTYPE e da ABC Whyte que a página do Studio carrega (em data: URI), para o arquivo levar junto. A itálica fica de fora: no
 * claude.ai ela é um arquivo ao lado da página (fontes/) e o caminho não existiria no arquivo baixado. */
export function fontesDaPagina(doc: Document = document): string {
  const out: string[] = [];
  doc.querySelectorAll('style').forEach((s) => { for (const m of (s.textContent || '').matchAll(/@font-face\s*\{[^}]*\}/g)) if (/PTYPE|ABC Whyte/.test(m[0]) && !/url\(fontes\//.test(m[0]) && !out.includes(m[0])) out.push(m[0]); });
  return out.join('\n');
}

/** O visor e o estilo vêm comprimidos (gzip em base64) para não pesar no Studio publicado; abrem só ao montar o arquivo. */
async function abrir(base64: string): Promise<string> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

export async function htmlDoMapa(d: MapaArquivo, fontes = ''): Promise<string> {
  const [visor, estilo] = await Promise.all([abrir(visorGz), abrir(estiloGz)]);
  const titulo = `Multiverso · ${d.sementeNome}`;
  const leg = (c: string, r: number, t: string) => `<span><svg viewBox="-7 -7 14 14" aria-hidden="true"><circle r="${r}" class="${c}"></circle></svg>${t}</span>`;
  return `<!doctype html>
<html lang="pt-BR" data-tema="escuro">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)} · PRODUCERIA</title>
<meta name="description" content="Mapa da prospecção da PRODUCERIA: ${d.alcance} pontos alcançados a partir de ${esc(d.sementeNome)}, em ${d.camadas.length - 1} ramificações.">
<style>${fontes}
${estilo}</style>
</head>
<body>
<template id="logoTpl">${LOGO_NOME}</template>
<div class="app">
 <header class="topo">
  <div class="marca"><p class="logo">${logoSvg({ classe: 'logo-svg' })}<span>${ASSINATURA}</span></p><p class="sobre">Multiverso, o mapa de prospecção a partir de</p><h1>${comLogo(d.sementeNome)}</h1></div>
  <ul class="numeros" id="num" aria-label="O mapa em números. Cada número mostra no mapa o que conta"></ul>
  <button type="button" class="btn forte" id="comoLer" data-tour="1" aria-keyshortcuts="?">Como ler o mapa</button>
 </header>
 <main class="palco" aria-label="Mapa: o ponto de partida no centro, uma volta por ramificação">
  <div class="ferr">
   <div class="busca"><label class="sr" for="q">Buscar um ponto</label><input id="q" type="search" placeholder="Buscar agência, anunciante ou pessoa" autocomplete="off" aria-keyshortcuts="/"><kbd aria-hidden="true">/</kbd><div class="sug" id="sug"></div></div>
   <div class="filtros" role="group" aria-label="Filtrar o mapa">
    <button type="button" class="ft" data-tipo="agencia" aria-pressed="true"><svg viewBox="-7 -7 14 14" aria-hidden="true"><circle r="5" class="lg-ag"></circle></svg>Agências <span></span></button>
    <button type="button" class="ft" data-tipo="empresa" aria-pressed="true"><svg viewBox="-7 -7 14 14" aria-hidden="true"><circle r="4.6" class="lg-em"></circle></svg>Anunciantes <span></span></button>
    <button type="button" class="ft" data-tipo="pessoa" aria-pressed="true"><svg viewBox="-7 -7 14 14" aria-hidden="true"><circle r="3" class="lg-pe"></circle></svg>Pessoas <span></span></button>
    <button type="button" class="ft" id="fPortas" aria-pressed="false" title="Só as pessoas que contratam produção">Só quem contrata produção</button>
    <label class="fmin"><span>Força mínima <output id="fminV" for="fmin">0</output></span><input type="range" id="fmin" min="0" max="90" step="5" value="0"></label>
   </div>
   <div class="ferr2">
    <div class="seg" role="group" aria-label="O que mostrar"><button type="button" data-modo="abertos" aria-pressed="true">Só a reação aberta</button><button type="button" data-modo="todos" aria-pressed="false">Multiverso inteiro</button></div>
    <button type="button" class="btn" id="todas" aria-pressed="false" title="Mostra, tracejadas, as ligações que não são o caminho principal">Outras ligações</button>
    <button type="button" class="btn" id="tema">Tema claro</button>
   </div>
  </div>
  <p class="contagem"><span id="contagem"></span> <button type="button" class="lnk" id="limpaFiltro" hidden>Limpar filtros</button></p>
  <svg id="tela" role="group" aria-label="Pontos do multiverso" preserveAspectRatio="xMidYMid meet"></svg>
  <div class="cartao" id="cartao" hidden aria-hidden="true"></div>
  <div class="vazio" id="vazio" hidden></div>
  <p class="legenda" aria-label="Legenda">${leg('lg-zero', 5.5, 'Ponto de partida')}${leg('lg-ag', 5, 'Agência')}${leg('lg-em', 4.6, 'Anunciante')}${leg('lg-pe', 3, 'Pessoa')}${leg('lg-ct', 3.6, 'Contrata produção')}<span>Tamanho = força</span></p>
  <div class="zoom" role="group" aria-label="Zoom"><button type="button" id="zmais" aria-label="Aproximar" aria-keyshortcuts="+">+</button><button type="button" id="zmenos" aria-label="Afastar" aria-keyshortcuts="-">−</button><button type="button" id="zinicio" aria-label="Ver o mapa inteiro" aria-keyshortcuts="0">⌂</button></div>
  <section class="tour" id="tour" hidden role="dialog" aria-modal="false" aria-labelledby="tourT">
   <div class="tour-b"><i id="tourBarra"></i></div>
   <p class="tour-n" id="tourN"></p>
   <h2 id="tourT"></h2>
   <p class="tour-h" id="tourH"></p>
   <div class="tour-a"><button type="button" class="btn" id="tourVolta">Voltar</button><button type="button" class="btn forte" id="tourSegue">Próximo</button><button type="button" class="lnk" id="tourFecha">Pular a visita</button></div>
  </section>
 </main>
 <aside class="painel" aria-label="Painel">
  <nav class="abas" role="tablist" aria-label="Seções do painel">
   <button type="button" role="tab" id="t-ponto" data-aba="ponto" aria-controls="p-ponto" aria-selected="true">Ponto</button>
   <button type="button" role="tab" id="t-radar" data-aba="radar" aria-controls="p-radar" aria-selected="false" tabindex="-1">Radar</button>
   <button type="button" role="tab" id="t-ramos" data-aba="ramos" aria-controls="p-ramos" aria-selected="false" tabindex="-1">Ramificações</button>
   <button type="button" role="tab" id="t-entenda" data-aba="entenda" aria-controls="p-entenda" aria-selected="false" tabindex="-1">Entenda</button>
  </nav>
  <section class="aba dossie" id="p-ponto" role="tabpanel" aria-labelledby="t-ponto" aria-live="polite"></section>
  <section class="aba" id="p-radar" role="tabpanel" aria-labelledby="t-radar" hidden><div class="listas" id="listas" role="group" aria-label="Listas"></div><p class="nota" id="listaDesc"></p><ol class="radar" id="radar"></ol></section>
  <section class="aba" id="p-ramos" role="tabpanel" aria-labelledby="t-ramos" hidden>
   <h2>Ramificações</h2>
   <p class="nota">Cada volta do mapa. Clique para mostrar ou esconder. A barra mostra a composição: agências, anunciantes e pessoas.</p>
   <p class="legc"><span><i class="c-ag"></i>Agências</span><span><i class="c-em"></i>Anunciantes</span><span><i class="c-pe"></i>Pessoas</span></p>
   <ol class="camadas" id="voltas"></ol>
  </section>
  <section class="aba entenda" id="p-entenda" role="tabpanel" aria-labelledby="t-entenda" hidden></section>
 </aside>
</div>
<p class="sr" id="vivo" aria-live="polite"></p>
<script type="application/json" id="dados">${jsonSeguro(d)}</script>
<script>${visor.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>`;
}
