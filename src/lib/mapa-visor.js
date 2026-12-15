/* Visor do arquivo do mapa da Investigação (HTML baixado). Roda sozinho, sem rede: lê os dados de #dados e desenha o
 * multiverso com o desenho do Studio (o ponto de partida no centro, uma volta por ramificação, cada ponto perto de quem
 * o trouxe). Feito para quem nunca viu a ferramenta: abre com uma visita guiada em que o próprio mapa se move e acende,
 * mostra uma ficha ao passar o mouse, e o clique acende o caminho até a PRODUCERIA (com uma luz que o percorre) e abre
 * o dossiê completo. Painel em abas: Ponto, Radar, Ramificações e Entenda. Filtros por tipo, por quem contrata produção
 * e por força mínima. Teclado: / busca, ? visita, + − 0 zoom, Esc desfaz. */
(function () {
  'use strict';
  var D = JSON.parse(document.getElementById('dados').textContent);
  var NOS = D.nos, por = {}, raiz = D.semente;
  NOS.forEach(function (n) { por[n.id] = n; });
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  // nos títulos (fonte da casa, em caixa alta), o nome PRODUCERIA vira o logo do Studio, com o i minúsculo
  var LOGO = (function () { var t = document.getElementById('logoTpl'); return t ? t.innerHTML : ''; })();
  var comLogo = function (s) { var h = esc(s); return LOGO ? h.replace(/\bPRODUCERIA\b/gi, '<span class="nm-logo" role="img" aria-label="PRODUCERIA">' + LOGO + '</span>') : h; };
  var norm = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  var curto = function (s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  var fmt = function (v) { return Number(v).toLocaleString('pt-BR'); };
  var GER = function (g) { return g < 0 ? 'Fora de alcance' : g ? g + 'ª ramificação' : 'Ponto de partida'; };
  var TIPO = { origem: 'Ponto de partida', empresa: 'Anunciante', agencia: 'Agência', pessoa: 'Pessoa' };
  var NIVEL = { contrata: 'Contrata produção', aprova: 'Aprova fornecedor', lidera: 'Alta liderança', executa: 'Executa' };
  var host = function (u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'fonte'; } };
  var seguro = function (u) { return /^https:\/\//.test(String(u || '')); };
  var dt = function (iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
  var forcaDe = function (n) { return n.f != null ? n.f : Math.round(n.nota * 0.6); };
  var cssEsc = function (s) { return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'); };
  var semMov = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var guarda = { ler: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, por: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento: vale só nesta visita */ } } };

  var abertos = NOS.filter(function (n) { return n.f != null && n.id !== raiz; });
  var fora = NOS.filter(function (n) { return n.g < 0; });
  var conta = function (f) { return NOS.filter(f).length; };
  var QT = { agencia: conta(function (n) { return n.t === 'agencia'; }), empresa: conta(function (n) { return n.t === 'empresa'; }), pessoa: conta(function (n) { return n.t === 'pessoa'; }) };
  var nPortas = conta(function (n) { return n.nv === 'contrata'; }), nAlvos = conta(function (n) { return n.alvo; }), nNovos = conta(function (n) { return n.novo; });
  var nRam = D.camadas.length - 1;
  // a árvore original (quem trouxe quem) e as outras ligações de cada ponto, para o dossiê
  var traz = {}, outras = {};
  NOS.forEach(function (n) { if (n.p && por[n.p]) (traz[n.p] = traz[n.p] || []).push(n.id); });
  D.extras.forEach(function (e) { if (!por[e[0]] || !por[e[1]]) return; (outras[e[0]] = outras[e[0]] || []).push([e[1], e[2]]); (outras[e[1]] = outras[e[1]] || []).push([e[0], e[2]]); });

  var svg = $('#tela'), mundo = null, modo = abertos.length < D.alcance ? 'abertos' : 'todos', escondidas = {}, sel = '';
  var foraOn = guarda.ler('mapa.fora') === '1';
  var filt = { agencia: true, empresa: true, pessoa: true }, soPortas = false, fmin = 0;
  var W = 0, H = 0, V = { x: 0, y: 0, k: 1 }, pos = {}, pai = {}, filhos = {}, vis = [], Q = null;

  /* ── quem aparece e de quem descende (na reação aberta, o pai é o antecessor aberto mais próximo) ── */
  function montar() {
    vis = NOS.filter(function (n) { return n.id === raiz || (n.g < 0 ? foraOn : (modo === 'todos' || n.f != null) && !escondidas[n.g]); });
    var on = {}; vis.forEach(function (n) { on[n.id] = 1; });
    pai = {}; filhos = {};
    vis.forEach(function (n) {
      if (n.id === raiz) return;
      if (n.g < 0) { pai[n.id] = ''; return; }
      var p = n.p; while (p && !on[p] && por[p]) p = por[p].p;
      pai[n.id] = p && on[p] ? p : raiz; (filhos[pai[n.id]] = filhos[pai[n.id]] || []).push(n.id);
    });
  }

  /* ── geometria: elipses por ramificação, cada volta começa onde mais aproxima os pontos dos seus pais ── */
  function geometria() {
    var B = svg.getBoundingClientRect(); W = B.width || 800; H = B.height || 600;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var gs = {}; vis.forEach(function (n) { if (n.id !== raiz) (gs[n.g] = gs[n.g] || []).push(n); });
    var Gs = Object.keys(gs).map(Number).sort(function (a, b) { return (a < 0 ? 1e3 : a) - (b < 0 ? 1e3 : b); });
    var cx = W / 2, cy = H / 2 + 20, mx = W < 600 ? 30 : 130, o0 = W < 600 ? 1.5 : 0.6;
    var peso = Gs.map(function (g) { return g < 0 ? 0 : Math.max(1, Math.sqrt(gs[g].length) / 3); }), tot = o0 + peso.reduce(function (a, b) { return a + b; }, 0), acum = o0;
    var lim = gs[-1] ? 0.8 : 1, fr = Gs.map(function (g, i) { if (g < 0) return 0.95; acum += peso[i]; return (acum / tot) * lim; });
    var RX = Math.max(60, W / 2 - mx), RY = Math.max(50, H / 2 - 76);
    var esc0 = Math.max(0.55, Math.min(1, W / 760));
    pos = {}; pos[raiz] = { x: cx, y: cy, a: -Math.PI / 2, v: 0, r: 22 * Math.max(0.7, esc0) };
    var aneis = [];
    Gs.forEach(function (g, i) {
      var v = i + 1, rx = fr[i] * RX, ry = fr[i] * RY, l = gs[g], n = l.length, passo = 2 * Math.PI / n;
      aneis.push({ g: g, rx: rx, ry: ry, n: n });
      var pref = function (x) { var q = pos[pai[x.id]]; return q ? q.a : -Math.PI / 2; };
      var TORD = { agencia: 0, empresa: 1, pessoa: 2 };
      var ord = g < 0 ? l.slice().sort(function (a, b) { return TORD[a.t] - TORD[b.t] || b.nota - a.nota; })
        : v === 1 ? l.slice().sort(function (a, b) { return forcaDe(b) - forcaDe(a); }) : l.slice().sort(function (a, b) { return pref(a) - pref(b) || forcaDe(b) - forcaDe(a); });
      var ini = -Math.PI / 2 + passo / 2;
      if (v > 1 && g > 0) { var ss = 0, cc = 0; ord.forEach(function (x, j) { var d = pref(x) - j * passo; ss += Math.sin(d); cc += Math.cos(d); }); ini = Math.atan2(ss, cc); }
      var faixas = g < 0 ? Math.max(1, Math.ceil(n / 160)) : 1, vao = Math.max(g < 0 ? 1.4 : 2.2, Math.min(rx, ry) * passo * faixas * 0.42);
      ord.forEach(function (x, j) {
        var a = ini + j * passo, f = forcaDe(x), r = (x.t === 'pessoa' ? 3.5 + f / 22 : 5.5 + f / 11) * esc0 * (g < 0 ? 0.8 : 1), k = 1 + (j % faixas) * 0.035;
        pos[x.id] = { x: cx + Math.cos(a) * rx * k, y: cy + Math.sin(a) * ry * k, a: a, v: v, r: Math.min(r, vao) };
      });
    });
    return { cx: cx, cy: cy, aneis: aneis };
  }
  // o fio entre dois pontos: uma curva que puxa de leve para o centro
  function curva(a, b, f) { var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; return ' Q' + (mx + (Q.cx - mx) * f).toFixed(1) + ',' + (my + (Q.cy - my) * f).toFixed(1) + ' ' + b.x.toFixed(1) + ',' + b.y.toFixed(1); }

  /* ── desenho ── */
  function desenhar() {
    montar(); Q = geometria(); var cx = Q.cx, cy = Q.cy, h = '', fios = '', ext = '', nos = '';
    for (var i = Q.aneis.length - 1; i >= 0; i--) {
      var A = Q.aneis[i], c = A.g < 0 ? { n: D.fora } : D.camadas[A.g] || { n: A.n }, baixo = i % 2 === 1, ya = baixo ? cy + A.ry + 14 : cy - A.ry - 6;
      h += '<ellipse class="anel' + (A.g < 0 ? ' fora' : '') + '" data-g="' + A.g + '" cx="' + cx + '" cy="' + cy + '" rx="' + A.rx.toFixed(1) + '" ry="' + A.ry.toFixed(1) + '"></ellipse>' + (A.g < 0 ? '' : '<text class="anel-t" data-g="' + A.g + '" data-y="' + ya.toFixed(1) + '" x="' + cx + '" y="' + ya.toFixed(1) + '">' + esc(GER(A.g)) + ', ' + fmt(A.n) + (A.n < c.n ? ' de ' + fmt(c.n) : '') + '</text>');
    }
    vis.forEach(function (n) {
      if (n.id === raiz || !pai[n.id]) return;
      var a = pos[pai[n.id]], b = pos[n.id]; if (!a || !b) return;
      var cls = 'fio' + (n.t === 'pessoa' ? ' pessoa' : '') + (n.f == null ? ' fechado' : '') + (n.novo ? ' novo' : '');
      fios += '<path class="' + cls + '" data-a="' + esc(pai[n.id]) + '" data-b="' + esc(n.id) + '" style="--v:' + b.v + '" d="M' + a.x.toFixed(1) + ',' + a.y.toFixed(1) + curva(a, b, 0.18) + '"></path>';
    });
    D.extras.forEach(function (e) {
      var a = pos[e[0]], b = pos[e[1]]; if (!a || !b) return;
      ext += '<path class="extra" data-a="' + esc(e[0]) + '" data-b="' + esc(e[1]) + '" d="M' + a.x.toFixed(1) + ',' + a.y.toFixed(1) + curva(a, b, 0.4) + '"></path>';
    });
    vis.forEach(function (n) {
      var q = pos[n.id]; if (!q) return;
      var z = n.id === raiz, dir = Math.cos(q.a) >= 0;
      var cls = 'no ' + (z ? 'zero' : n.t === 'pessoa' ? 'pe' + (n.nv === 'contrata' ? ' ct' : '') : n.t === 'agencia' ? 'ag' : 'em') + (n.x ? ' ext' : '') + (n.f == null && !z ? ' fechado' : '') + (n.g < 0 ? ' longe' : '') + (n.novo ? ' novo' : '') + (n.alvo ? ' alvo' : '');
      var lab = z ? '<text class="rot mostra" x="' + q.x + '" y="' + (q.y + q.r + 18) + '" text-anchor="middle">' + esc(curto(n.t === 'origem' ? 'PRODUCERIA' : n.n, 30)) + '</text>'
        : '<text class="rot" x="' + (q.x + (dir ? q.r + 5 : -q.r - 5)).toFixed(1) + '" y="' + (q.y + 4).toFixed(1) + '" text-anchor="' + (dir ? 'start' : 'end') + '">' + esc(curto(n.n, 28)) + '</text>';
      nos += '<g class="' + cls + '" data-id="' + esc(n.id) + '" tabindex="0" role="button" style="--v:' + q.v + '" aria-label="' + esc(n.n + ', ' + TIPO[n.t] + (n.t === 'pessoa' && n.s ? ', ' + n.s : '') + (q.v ? ', ' + GER(n.g) + ', força ' + forcaDe(n) : '')) + '">' +
        (n.novo ? '<circle class="pulso" cx="' + q.x.toFixed(1) + '" cy="' + q.y.toFixed(1) + '" r="' + (q.r + 4).toFixed(1) + '"></circle>' : '') + '<circle class="c" cx="' + q.x.toFixed(1) + '" cy="' + q.y.toFixed(1) + '" r="' + q.r.toFixed(1) + '"></circle>' + lab + '</g>';
    });
    svg.innerHTML = '<g id="mundo"><g>' + h + '</g><g>' + fios + '</g><g>' + ext + '</g><path id="luz" d=""></path><g>' + nos + '</g></g>';
    mundo = $('#mundo'); mover(false); filtrar(true); acender(); vazio();
  }

  /* ── zoom e arrasto ── */
  var tRot = 0;
  function mover(suave) {
    if (!mundo) return;
    mundo.classList.toggle('suave', !!suave && !semMov);
    mundo.style.transform = 'translate(' + V.x.toFixed(1) + 'px,' + V.y.toFixed(1) + 'px) scale(' + V.k.toFixed(3) + ')';
    mundo.style.setProperty('--k', V.k.toFixed(3));
    clearTimeout(tRot); tRot = setTimeout(rotulos, suave ? 460 : 90);
  }
  function zoom(f, px, py, suave) {
    if (px == null) { px = W / 2; py = H / 2; }
    var k = Math.max(0.6, Math.min(8, V.k * f)); V.x = px - (px - V.x) * (k / V.k); V.y = py - (py - V.y) * (k / V.k); V.k = k; mover(suave);
  }
  /** Enquadra um grupo de pontos (coordenadas do desenho), deixando espaço para o cartão da visita quando ele está aberto. */
  function focar(ids, kMax) {
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, n = 0;
    ids.forEach(function (id) { var q = pos[id]; if (!q) return; n++; x0 = Math.min(x0, q.x - q.r); x1 = Math.max(x1, q.x + q.r); y0 = Math.min(y0, q.y - q.r); y1 = Math.max(y1, q.y + q.r); });
    if (!n) { V = { x: 0, y: 0, k: 1 }; mover(true); return; }
    var lado = tourAberto() && W > 900 ? 380 : 0, w = W - lado, pad = 70;
    var k = Math.max(0.6, Math.min(kMax || 3, (w - pad * 2) / Math.max(1, x1 - x0), (H - pad * 2) / Math.max(1, y1 - y0)));
    V = { k: k, x: lado + w / 2 - ((x0 + x1) / 2) * k, y: H / 2 - ((y0 + y1) / 2) * k }; mover(true);
  }
  var local = function (e) { var B = svg.getBoundingClientRect(); return [e.clientX - B.left, e.clientY - B.top]; };
  svg.addEventListener('wheel', function (e) {
    e.preventDefault(); var p = local(e);
    if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY * 0.01), p[0], p[1]);
    else { V.x -= e.deltaX; V.y -= e.deltaY; mover(false); }
  }, { passive: false });
  var toques = {}, arr = null, moveu = false, pinca = 0;
  svg.addEventListener('pointerdown', function (e) { toques[e.pointerId] = local(e); arr = { x: e.clientX, y: e.clientY, vx: V.x, vy: V.y }; moveu = false; });
  svg.addEventListener('pointermove', function (e) {
    if (!toques[e.pointerId]) return;
    toques[e.pointerId] = local(e);
    var ids = Object.keys(toques);
    if (ids.length === 2) {
      var o = toques[ids[0]], p = toques[ids[1]], d = Math.hypot(o[0] - p[0], o[1] - p[1]);
      if (pinca) zoom(d / pinca, (o[0] + p[0]) / 2, (o[1] + p[1]) / 2); pinca = d; moveu = true; arr = null; return;
    }
    if (!arr) return;
    var dx = e.clientX - arr.x, dy = e.clientY - arr.y;
    if (!moveu && Math.abs(dx) + Math.abs(dy) > 4) { moveu = true; svg.classList.add('arrasta'); cartao(null); try { svg.setPointerCapture(e.pointerId); } catch (x) { /* sem captura */ } }
    if (moveu) { V.x = arr.vx + dx; V.y = arr.vy + dy; mover(false); }
  });
  var solta = function (e) { delete toques[e.pointerId]; pinca = 0; if (!Object.keys(toques).length) { arr = null; svg.classList.remove('arrasta'); } };
  svg.addEventListener('pointerup', solta); svg.addEventListener('pointercancel', solta);
  $('#zmais').onclick = function () { zoom(1.4, null, null, true); };
  $('#zmenos').onclick = function () { zoom(1 / 1.4, null, null, true); };
  $('#zinicio').onclick = function () { V = { x: 0, y: 0, k: 1 }; mover(true); };
  var tRes = 0;
  if (window.ResizeObserver) new ResizeObserver(function () { clearTimeout(tRes); tRes = setTimeout(desenhar, 120); }).observe(svg);
  else window.addEventListener('resize', function () { clearTimeout(tRes); tRes = setTimeout(desenhar, 120); });

  /* ── nomes: o caminho aceso primeiro, depois os mais fortes, só onde não encavalam ── */
  function rotulos() {
    if (!mundo) return;
    var viz = acesos(), caixas = [], q0 = pos[raiz];
    if (q0) caixas.push([q0.x * V.k + V.x - 60, q0.y * V.k + V.y - q0.r * V.k, 120, q0.r * V.k * 2 + 26]);
    var bate = function (x0, y0, w, h) { return caixas.some(function (c) { return x0 < c[0] + c[2] && x0 + w > c[0] && y0 < c[1] + c[3] && y0 + h > c[1]; }); };
    var voltas = false, nomesDasVoltas = function () {
      voltas = true;
      mundo.querySelectorAll('.anel-t').forEach(function (el) {
        var w = (el.textContent || '').length * 6.6, x0 = (W / 2) * V.k + V.x - w / 2, y0 = Number(el.getAttribute('data-y')) * V.k + V.y - 11;
        var ok = !viz && x0 > 0 && x0 + w < W && y0 > 60 && y0 + 14 < H - 30 && !bate(x0, y0, w, 14);
        el.classList.toggle('some', !ok); if (ok) caixas.push([x0, y0, w, 14]);
      });
      Object.keys(pos).forEach(function (id) { var q = pos[id]; if (id === raiz || por[id].g < 0 || !passa(por[id])) return; var r = q.r * V.k; caixas.push([q.x * V.k + V.x - r, q.y * V.k + V.y - r, 2 * r, 2 * r]); });
    };
    var peso = function (id) { var n = por[id], q = pos[id]; return forcaDe(n) + (q.v === 1 ? 100 : 0) - (n.g < 0 ? 60 : 0); };
    var ids = Object.keys(pos).filter(function (id) { return id !== raiz; }).sort(function (a, b) { return (viz && viz[b] ? 1 : 0) - (viz && viz[a] ? 1 : 0) || (realce[b] ? 1 : 0) - (realce[a] ? 1 : 0) || (por[b].alvo ? 1 : 0) - (por[a].alvo ? 1 : 0) || peso(b) - peso(a); });
    var nv = viz ? Object.keys(viz).length : 0, nr = Object.keys(realce).length, temRealce = nr > 0;
    ids.forEach(function (id) {
      if (!voltas && !(viz && viz[id]) && peso(id) < 100) nomesDasVoltas();
      var el = mundo.querySelector('[data-id="' + cssEsc(id) + '"] .rot'); if (!el) return;
      if (!passa(por[id]) || (temRealce && !realce[id])) { el.classList.remove('mostra'); return; }
      var q = pos[id], w = (el.textContent || '').length * 6.6 + 4, pref = Math.cos(q.a) >= 0, sx = q.x * V.k + V.x, sy = q.y * V.k + V.y, r = q.r * V.k;
      var lugares = [pref, !pref].map(function (dir) { return [dir ? sx + r + 5 : sx - r - 5 - w, sy - 9, dir ? 'start' : 'end', q.x + (dir ? q.r + 5 : -q.r - 5), q.y + 4]; });
      lugares.push([sx - w / 2, sy - r - 18, 'middle', q.x, q.y - q.r - 6 / V.k], [sx - w / 2, sy + r + 2, 'middle', q.x, q.y + q.r + 14 / V.k]);
      var cabe = function (l) { return l[0] >= 2 && l[0] + w <= W - 2 && l[1] > 54 && l[1] + 16 < H && !bate(l[0], l[1], w, 16); };
      var achou = null; for (var i = 0; i < lugares.length && !achou; i++) if (cabe(lugares[i])) achou = lugares[i];
      var l = achou || lugares[0];
      el.setAttribute('text-anchor', l[2]); el.setAttribute('x', l[3].toFixed(1)); el.setAttribute('y', l[4].toFixed(1));
      var forcado = !!(viz && viz[id]) && (id === sel || nv <= 14) || (temRealce && nr <= 14);
      var mostra = !!((achou && (!viz || viz[id])) || forcado);
      el.classList.toggle('mostra', mostra); if (mostra) caixas.push([l[0], l[1], w, 16]);
    });
    if (!voltas) nomesDasVoltas();
  }

  /* ── filtros: tipo, quem contrata produção, força mínima. Quem não passa fica apagado (o desenho não muda de lugar). ── */
  function passa(n) { return n.id === raiz || (filt[n.t] !== false && (!soPortas || n.nv === 'contrata') && forcaDe(n) >= fmin); }
  function filtrar(semRotulos) {
    var ok = {}, n = 0, ativo = !filt.agencia || !filt.empresa || !filt.pessoa || soPortas || fmin > 0;
    vis.forEach(function (x) { if (passa(x)) { ok[x.id] = 1; if (x.id !== raiz) n++; } });
    svg.classList.toggle('filtrando', ativo);
    svg.querySelectorAll('.no').forEach(function (el) { el.classList.toggle('filtrado', !ok[el.getAttribute('data-id')]); });
    svg.querySelectorAll('.fio,.extra').forEach(function (el) { el.classList.toggle('filtrado', !ok[el.getAttribute('data-b')] || !ok[el.getAttribute('data-a')]); });
    $('#contagem').textContent = ativo ? fmt(n) + ' de ' + fmt(vis.length - 1) + ' pontos passam no filtro' : fmt(vis.length - 1) + ' pontos à mostra';
    $('#limpaFiltro').hidden = !ativo;
    $$('[data-tipo]').forEach(function (b) { b.setAttribute('aria-pressed', String(filt[b.getAttribute('data-tipo')])); });
    $('#fPortas').setAttribute('aria-pressed', String(soPortas));
    if (!semRotulos) rotulos();
  }

  /* ── escolher um ponto: o caminho até o centro, os filhos e as outras ligações acendem; uma luz percorre o caminho ── */
  function subida(id) { var s = {}, x = id; while (x) { s[x] = 1; x = x === raiz ? '' : pai[x]; } return s; }
  function acesos() {
    if (!sel || !pos[sel]) return null;
    var s = subida(sel); (filhos[sel] || []).forEach(function (c) { s[c] = 1; });
    (outras[sel] || []).forEach(function (o) { if (pos[o[0]]) s[o[0]] = 1; });
    return s;
  }
  function luz() {
    var el = $('#luz'); if (!el) return;
    if (!sel || !pos[sel] || !pai[sel]) { el.setAttribute('d', ''); el.classList.remove('corre'); return; }
    var c = [], x = sel; while (x) { c.unshift(x); x = x === raiz ? '' : pai[x]; }
    var d = 'M' + pos[c[0]].x.toFixed(1) + ',' + pos[c[0]].y.toFixed(1);
    for (var i = 1; i < c.length; i++) d += curva(pos[c[i - 1]], pos[c[i]], 0.18);
    el.setAttribute('d', d); el.setAttribute('pathLength', '1');
    el.classList.remove('corre'); void el.getBoundingClientRect(); el.classList.add('corre');
  }
  function acender() {
    var viz = acesos(), up = sel && pos[sel] ? subida(sel) : null;
    svg.classList.toggle('foco', !!viz);
    svg.querySelectorAll('.no').forEach(function (el) { var i = el.getAttribute('data-id'); el.classList.toggle('on', i === sel); el.classList.toggle('apaga', !!viz && !viz[i]); el.classList.toggle('realce', !!realce[i]); el.setAttribute('aria-pressed', String(i === sel)); });
    svg.querySelectorAll('.fio').forEach(function (el) { var a = el.getAttribute('data-a'), b = el.getAttribute('data-b'), lig = !!(up && (a === sel || (up[a] && up[b]))); el.classList.toggle('acesa', lig); el.classList.toggle('apaga', !!viz && !lig); });
    svg.querySelectorAll('.extra').forEach(function (el) { var a = el.getAttribute('data-a'), b = el.getAttribute('data-b'); el.classList.toggle('acesa', !!sel && (a === sel || b === sel)); });
    svg.querySelectorAll('.anel').forEach(function (el) { el.classList.toggle('realce', !!anelRealce[el.getAttribute('data-g')]); });
    svg.classList.toggle('realcando', Object.keys(realce).length > 0);
    luz(); rotulos();
  }
  function enquadrar() {
    var viz = acesos(); if (!viz) return;
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    Object.keys(viz).forEach(function (id) {
      var q = pos[id]; if (!q) return;
      var x = q.x * V.k + V.x, y = q.y * V.k + V.y, w = id === raiz ? 60 : curto(por[id].n, 28).length * 6.6 + q.r * V.k + 8, dir = Math.cos(q.a) >= 0;
      x0 = Math.min(x0, id === raiz ? x - w : dir ? x - q.r * V.k : x - w); x1 = Math.max(x1, id === raiz ? x + w : dir ? x + w : x + q.r * V.k);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    });
    var lado = tourAberto() && W > 900 ? 380 : 0, mudou = false;
    if (x1 > W - 16 || x0 < 16 + lado) { V.x += lado / 2 + W / 2 - (x0 + x1) / 2; mudou = true; }
    if (y1 > H - 40 || y0 < 70) { V.y += H / 2 - (y0 + y1) / 2; mudou = true; }
    if (mudou) mover(true);
  }
  function escolher(id, alternar, semAba) {
    sel = alternar && sel === id ? '' : id;
    if (sel && !pos[sel]) {
      if (por[sel].g < 0) { foraOn = true; guarda.por('mapa.fora', '1'); } else { escondidas = {}; if (por[sel].f == null) modo = 'todos'; }
      marcarModo(); voltas(); desenhar();
    }
    if (sel && !passa(por[sel])) { filt = { agencia: true, empresa: true, pessoa: true }; soPortas = false; fmin = 0; $('#fmin').value = 0; $('#fminV').textContent = '0'; filtrar(true); }
    acender(); dossie(); radar();
    if (sel) { enquadrar(); if (!semAba) aba('ponto'); }
    cartao(null);
    $('#vivo').textContent = sel ? por[sel].n + ' selecionado' : 'Seleção desfeita';
  }

  /* ── ficha ao passar o mouse ── */
  var elCartao = $('#cartao');
  function cartao(alvo) {
    if (!alvo) { elCartao.hidden = true; return; }
    var n = por[alvo.getAttribute('data-id')]; if (!n) { elCartao.hidden = true; return; }
    var q = pos[n.id], B = svg.getBoundingClientRect(), x = q.x * V.k + V.x, y = q.y * V.k + V.y;
    elCartao.innerHTML = '<b>' + comLogo(n.n) + '</b>' + ident(n, false) +
      (n.id !== raiz ? '<span class="cf"><span class="mini"><i style="width:' + Math.min(100, forcaDe(n)) + '%"></i></span>força ' + forcaDe(n) + ' de 100, ' + esc(GER(n.g).toLowerCase()) + '</span>' : '<span class="cf">O ponto de partida do mapa</span>') +
      (n.fa && n.fa[0] ? '<span class="cx">' + esc(curto(n.fa[0], 90)) + '</span>' : '') + '<span class="cc">Clique para abrir o dossiê</span>';
    elCartao.hidden = false;
    var w = elCartao.offsetWidth, h = elCartao.offsetHeight, r = q.r * V.k;
    var left = x + r + 14 + w > B.width - 8 ? x - r - 14 - w : x + r + 14, top = Math.max(60, Math.min(B.height - h - 8, y - h / 2));
    elCartao.style.left = Math.max(8, left) + 'px'; elCartao.style.top = top + 'px';
  }
  svg.addEventListener('pointerover', function (e) { if (e.pointerType === 'touch' || arr && moveu) return; var g = e.target.closest && e.target.closest('.no'); if (g) cartao(g); });
  svg.addEventListener('pointerout', function (e) { var g = e.target.closest && e.target.closest('.no'); if (g && (!e.relatedTarget || !g.contains(e.relatedTarget))) cartao(null); });
  svg.addEventListener('focusin', function (e) { var g = e.target.closest && e.target.closest('.no'); if (g) cartao(g); });
  svg.addEventListener('focusout', function () { cartao(null); });

  /* ── abas do painel ── */
  function aba(nome) {
    $$('[role=tab]').forEach(function (b) { var on = b.getAttribute('data-aba') === nome; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    $$('[role=tabpanel]').forEach(function (p) { p.hidden = p.id !== 'p-' + nome; });
    var p = $('#p-' + nome); if (p) p.scrollTop = 0;
  }
  $('.abas').addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    var t = $$('[role=tab]'), i = t.indexOf(document.activeElement); if (i < 0) return;
    var j = (i + (e.key === 'ArrowRight' ? 1 : t.length - 1)) % t.length; aba(t[j].getAttribute('data-aba')); t[j].focus(); e.preventDefault();
  });

  /* ── números do topo: cada um é um botão que mostra no mapa o que conta ── */
  function nums() {
    var esc0 = D.camadas.slice(1).filter(function (c) { return escondidas[c.ger]; }).length;
    var on = { total: modo === 'todos' && foraOn && !esc0 && !soPortas, alcance: !foraOn && !esc0 && !soPortas, fora: foraOn && esc0 === nRam, portas: soPortas };
    $('#num').innerHTML = [
      ['total', D.total, 'pontos no mapa', 'Mostra todos os pontos, inclusive os fora de alcance'],
      ['alcance', D.alcance, 'ao alcance', 'Mostra só os pontos ligados à ' + D.sementeNome + ' por algum caminho'],
      ['fora', D.fora, 'fora de alcance', 'Mostra só os pontos que ainda não têm ligação'],
      ['ram', nRam, 'ramificações', 'Abre a lista de ramificações'],
      ['portas', nPortas, 'contratam produção', 'Acende só as pessoas que contratam produção'],
      ['alvos', nAlvos, 'no radar', 'Abre o radar com os alvos']
    ].filter(function (x) { return x[0] !== 'fora' || x[1]; })
      .map(function (x) { return '<li><button type="button" data-num="' + x[0] + '" aria-pressed="' + !!on[x[0]] + '" title="' + esc(x[3]) + '"><b>' + fmt(x[1]) + '</b><span>' + x[2] + '</span></button></li>'; }).join('');
  }
  function porNumero(k) {
    if (k === 'ram') { aba('ramos'); pisca('#voltas'); return; }
    if (k === 'alvos') { lista = 'alvos'; limite = 20; radar(); aba('radar'); return; }
    if (k === 'portas') { soPortas = !soPortas; if (soPortas) { modo = 'todos'; escondidas = {}; } filtrar(); nums(); return; }
    soPortas = false; escondidas = {}; modo = 'todos'; foraOn = k === 'total' || k === 'fora'; guarda.por('mapa.fora', foraOn ? '1' : '0');
    if (k === 'fora') D.camadas.slice(1).forEach(function (c) { escondidas[c.ger] = true; });
    marcarModo(); voltas(); desenhar(); V = { x: 0, y: 0, k: 1 }; mover(true);
    $('#vivo').textContent = { total: D.total + ' pontos no mapa', alcance: D.alcance + ' pontos ao alcance', fora: D.fora + ' pontos fora de alcance' }[k];
  }
  function pisca(s) { var v = $(s); if (!v) return; v.classList.remove('pisca'); void v.offsetWidth; v.classList.add('pisca'); }

  /* ── aba Ramificações: mostrar ou esconder cada volta, com a composição de cada uma ── */
  var maxN = Math.max.apply(null, D.camadas.slice(1).map(function (c) { return c.n; }).concat([1]));
  function voltas() {
    var barra = function (c, tot) {
      var p = function (v) { return (v / maxN * 100).toFixed(2) + '%'; };
      return '<span class="comp" title="' + fmt(c.agencias || 0) + ' agências, ' + fmt(c.empresas || 0) + ' anunciantes, ' + fmt(c.pessoas || 0) + ' pessoas"><i class="c-ag" style="width:' + p(c.agencias || 0) + '"></i><i class="c-em" style="width:' + p(c.empresas || 0) + '"></i><i class="c-pe" style="width:' + p(c.pessoas || 0) + '"></i>' + (tot ? '<i class="c-to" style="width:' + p(tot) + '"></i>' : '') + '</span>';
    };
    var foraC = { agencias: fora.filter(function (n) { return n.t === 'agencia'; }).length, empresas: fora.filter(function (n) { return n.t === 'empresa'; }).length, pessoas: fora.filter(function (n) { return n.t === 'pessoa'; }).length };
    $('#voltas').innerHTML = D.camadas.slice(1).map(function (c) {
      return '<li><button type="button" data-g="' + c.ger + '" aria-pressed="' + !escondidas[c.ger] + '"><span class="nm">' + esc(GER(c.ger)) + '</span>' + barra(c) + '<b>' + fmt(c.n) + '</b><small>' + fmt(c.agencias) + ' agências, ' + fmt(c.empresas) + ' anunciantes, ' + fmt(c.pessoas) + ' pessoas</small></button></li>';
    }).join('') + (fora.length ? '<li><button type="button" id="fora" class="fora" aria-pressed="' + foraOn + '"><span class="nm">Fora de alcance</span>' + barra({ agencias: Math.min(foraC.agencias, maxN), empresas: Math.min(foraC.empresas, Math.max(0, maxN - foraC.agencias)), pessoas: Math.min(foraC.pessoas, Math.max(0, maxN - foraC.agencias - foraC.empresas)) }) + '<b>' + fmt(D.fora) + '</b><small>' + fmt(foraC.agencias) + ' agências, ' + fmt(foraC.empresas) + ' anunciantes, ' + fmt(foraC.pessoas) + ' pessoas sem ligação</small></button></li>' : '');
  }

  /* ── aba Ponto: o dossiê completo ── */
  function caminho(id) { var c = [], x = por[id], visto = {}; while (x && !visto[x.id]) { visto[x.id] = 1; c.unshift(x); x = x.p ? por[x.p] : null; } return c; }
  function chip(id, extra) { var n = por[id]; return n ? '<button type="button" class="chip' + (extra ? ' lin' : '') + '" data-ir="' + esc(id) + '" title="' + esc(TIPO[n.t] + (n.s ? ', ' + n.s : '')) + '"><span class="pt pt-' + esc(n.t) + (n.nv === 'contrata' ? ' pt-ct' : '') + '"></span>' + esc(curto(n.n, 32)) + (extra ? '<em>' + esc(curto(extra, 40)) + '</em>' : '') + '</button>' : ''; }
  function ident(n, comGer) {
    var s = '<span class="ident"><span class="tp tp-' + esc(n.t) + '">' + esc(TIPO[n.t]) + '</span>';
    if (n.t === 'pessoa') { if (n.s) s += '<b class="cg">' + esc(curto(n.s, 48)) + '</b>'; if (n.o) s += '<span class="og">em ' + esc(n.o) + '</span>'; }
    else if (n.t !== 'origem') { var st = String(n.s || '').split(' · ').filter(function (x) { return x && !/^(Agência|Anunciante|Organização)$/.test(x); }).join(', '); if (st) s += '<span class="st">' + esc(curto(st, 44)) + '</span>'; }
    return s + (comGer && n.id !== raiz ? '<span class="gr">' + esc(GER(n.g)) + '</span>' : '') + '</span>';
  }
  function inicioDossie() {
    var top = abertos.filter(function (n) { return !n.x; }).sort(function (a, b) { return forcaDe(b) - forcaDe(a); }).slice(0, 6);
    return '<div class="vaz"><h2>Escolha um ponto</h2><p>Clique em qualquer ponto do mapa, use a busca ou comece por um destes, os mais fortes da reação. O dossiê mostra quem é, por que importa, o caminho até a ' + esc(D.sementeNome) + ' e por onde começar a conversa.</p><div class="chips">' + top.map(function (n) { return chip(n.id); }).join('') + '</div><button type="button" class="lnk" data-tour="1">Primeira vez aqui? Faça a visita guiada</button></div>';
  }
  function dossie() {
    var el = $('#p-ponto'), n = sel && por[sel];
    if (!n) { el.innerHTML = inicioDossie(); return; }
    var c = caminho(sel), forca = forcaDe(n), tr = (traz[sel] || []).slice().sort(function (a, b) { return forcaDe(por[b]) - forcaDe(por[a]); }), ou = outras[sel] || [];
    var comeco = '';
    if (n.id !== raiz && n.g > 0) {
      var p1 = c[1];
      comeco = n.g === 1 ? 'Ligação direta com a ' + esc(D.sementeNome) + (n.r ? ': ' + esc(n.r) + '.' : '.')
        : p1 ? 'Comece por <button type="button" class="lnk" data-ir="' + esc(p1.id) + '">' + esc(p1.n) + '</button> e siga ' + (c.length - 2) + (c.length - 2 === 1 ? ' passo' : ' passos') + ' até ' + esc(n.n) + '.' + (p1.r ? '<small>Ligação de ' + esc(p1.n) + ' com a ' + esc(D.sementeNome) + ': ' + esc(p1.r) + '</small>' : '') : '';
    } else if (n.g < 0) comeco = 'Ainda sem ligação com a ' + esc(D.sementeNome) + ' no Big Data. O próximo passo é descobrir quem do time conhece alguém aqui, ou por onde essas pessoas passaram.';
    el.innerHTML =
      '<header class="dh"><p class="onde">' + esc(TIPO[n.t]) + (n.id !== raiz ? ', ' + esc(GER(n.g).toLowerCase()) : '') + '</p><h2>' + comLogo(n.n) + '</h2>' +
      '<p class="tags">' + (n.alvo ? '<span class="tag">No radar</span>' : '') + (n.novo ? '<span class="tag">Novo</span>' : '') + (n.x ? '<span class="tag">Extinta</span>' : '') + (n.nv ? '<span class="tag">' + esc(NIVEL[n.nv] || n.nv) + '</span>' : '') + '</p>' + ident(n, false) + '</header>' +
      (n.id !== raiz && !n.x ? '<div class="forca"><div class="fx"><b>' + forca + '</b><span>de 100 de força</span></div><span class="fb"><i style="width:' + Math.min(100, forca) + '%"></i></span><p>Quanto maior, melhor como oportunidade: soma quem contrata produção, conta nova ou troca de agência, encaixe com o que a PRODUCERIA faz e ponte com o time.</p></div>' : '') +
      (comeco ? '<section class="bloco comeco"><h3>Por onde começar</h3><p>' + comeco + '</p></section>' : '') +
      (n.fa.length ? '<section class="bloco"><h3>O que sabemos</h3><ul class="fatos">' + n.fa.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul></section>' : '') +
      (c.length > 1 ? '<section class="bloco"><h3>Caminho até ' + (n.id === raiz ? 'aqui' : 'a ' + esc(D.sementeNome)) + '</h3><ol class="trilha">' + c.map(function (x, i) { return '<li>' + (i ? '<span class="rel">' + esc(x.r || 'ligado a') + '</span>' : '') + chip(x.id) + '</li>'; }).join('') + '</ol></section>' : '') +
      (tr.length ? '<section class="bloco"><h3>Quem ' + esc(curto(n.n, 30)) + ' traz para o mapa <span>' + fmt(tr.length) + '</span></h3><div class="chips">' + tr.slice(0, 14).map(function (id) { return chip(id, por[id].r); }).join('') + '</div>' + (tr.length > 14 ? '<p class="mais">e mais ' + fmt(tr.length - 14) + '. Os mais fortes aparecem primeiro.</p>' : '') + '</section>' : '') +
      (ou.length ? '<section class="bloco"><h3>Outras ligações <span>' + fmt(ou.length) + '</span></h3><p class="nota">Tracejadas no mapa: ligações que não são o caminho principal, mas também abrem portas.</p><div class="chips">' + ou.slice(0, 14).map(function (o) { return chip(o[0], o[1]); }).join('') + '</div>' + (ou.length > 14 ? '<p class="mais">e mais ' + fmt(ou.length - 14) + '.</p>' : '') + '</section>' : '') +
      (n.fo.length ? '<section class="bloco"><h3>Fontes</h3><p class="fontes">' + n.fo.filter(seguro).map(function (u) { return '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(host(u)) + '</a>'; }).join('') + '</p></section>' : '') +
      '<p class="acoes"><button type="button" class="btn" id="centraliza">Centralizar no mapa</button>' + (n.id !== raiz && pai[n.id] ? '<button type="button" class="btn" data-ir="' + esc(pai[n.id]) + '">Subir para quem trouxe</button>' : '') + '<button type="button" class="btn" id="limpaSel">Limpar seleção</button></p>';
  }

  /* ── aba Radar: listas prontas para começar ── */
  var limite = 20, lista = 'fortes';
  var LISTAS = {
    fortes: ['Mais fortes', function () { return abertos.filter(function (n) { return !n.x; }); }, 'Os pontos da reação com mais força, de quem mais vale a conversa para baixo.'],
    portas: ['Contratam produção', function () { return NOS.filter(function (n) { return n.nv === 'contrata'; }); }, 'Pessoas cujo cargo decide a compra de produção: a porta mais curta para um orçamento.'],
    alvos: ['No radar', function () { return NOS.filter(function (n) { return n.alvo; }); }, 'Alvos que o time já marcou no radar comercial do Studio.'],
    novos: ['Novos', function () { return NOS.filter(function (n) { return n.novo; }); }, 'Pontos que entraram no mapa desde o último arquivo.']
  };
  function radar() {
    var L = LISTAS[lista][1]().sort(function (a, b) { return forcaDe(b) - forcaDe(a) || a.n.localeCompare(b.n, 'pt-BR'); });
    $('#listas').innerHTML = Object.keys(LISTAS).filter(function (k) { return k !== 'novos' || nNovos; }).map(function (k) { return '<button type="button" data-lista="' + k + '" aria-pressed="' + (k === lista) + '">' + LISTAS[k][0] + ' <span>' + fmt(LISTAS[k][1]().length) + '</span></button>'; }).join('');
    $('#listaDesc').textContent = LISTAS[lista][2];
    $('#radar').innerHTML = L.slice(0, limite).map(function (n, i) {
      return '<li><button type="button" data-ir="' + esc(n.id) + '" aria-pressed="' + (n.id === sel) + '"><span class="pos">' + (i + 1) + '</span><span class="tx"><b>' + esc(n.n) + '</b>' + ident(n, true) + (n.fa[0] ? '<small>' + esc(curto(n.fa[0], 110)) + '</small>' : '') + '</span><span class="fz" title="Força de 0 a 100"><b>' + forcaDe(n) + '</b><i style="--f:' + Math.min(100, forcaDe(n)) + '"></i></span></button></li>';
    }).join('') + (L.length > limite ? '<li class="rm"><button type="button" id="rmais">Mostrar mais ' + Math.min(20, L.length - limite) + ' (' + fmt(L.length - limite) + ' restantes)</button></li>' : '');
  }

  /* ── aba Entenda: para que serve, o funil, a narrativa, o glossário e os atalhos ── */
  (function () {
    var tem = function (re) { return function (n) { return (n.fa || []).some(function (x) { return re.test(x); }); }; };
    var pontes = conta(tem(/ponte/i)), novas = conta(tem(/^Conta nova/)), trocas = conta(tem(/^Mudou de agência/));
    var funil = [['total', D.total, 'pontos no mapa', 'agências, anunciantes e pessoas do mercado'], ['alcance', D.alcance, 'ao alcance', 'ligados à ' + D.sementeNome + ' por algum caminho'], ['alvos', nAlvos, 'no radar', 'alvos marcados pelo time'], ['portas', nPortas, 'contratam produção', 'pessoas que decidem a compra']];
    var max = funil[0][1] || 1;
    var termos = [
      ['Ponto', 'Uma agência, um anunciante ou uma pessoa do mercado de publicidade.'],
      ['Ponto de partida', 'A ' + D.sementeNome + ', no centro. Todo o resto é medido pela distância até ela.'],
      ['Ramificação', 'Cada volta em torno do centro. A 1ª reúne quem tem ligação direta; a 2ª, quem a 1ª traz; e assim por diante. Quanto mais perto do centro, mais curto o caminho.'],
      ['Ligação', 'O motivo que une dois pontos: alguém trabalha lá, aprovou uma campanha, atende a conta, passou por lá, conhece alguém do time.'],
      ['Ponte', 'Ligação com uma pessoa da equipe da PRODUCERIA. É a forma mais quente de chegar.'],
      ['Força', 'Nota de 0 a 100 de cada ponto como oportunidade de negócio. O tamanho do círculo segue a força.'],
      ['Contrata produção', 'Pessoa cujo cargo decide a compra de produção. No mapa, é um ponto de cor cheia, como as agências, só que menor.'],
      ['Aprova fornecedor, alta liderança', 'Quem aprova a escolha ou comanda a empresa: influencia a decisão, mas não costuma ser o primeiro contato.'],
      ['Fora de alcance', 'Ponto do Big Data que ainda não tem caminho até a ' + D.sementeNome + '. Aparece na borda quando você pede.'],
      ['Radar', 'Lista dos alvos comerciais: os pontos que o time escolheu perseguir.']
    ];
    $('#p-entenda').innerHTML =
      '<section class="bloco"><h2>O que é este mapa</h2><p>Um retrato de quem, no mercado de publicidade, pode virar cliente da ' + esc(D.sementeNome) + ' e de qual é o caminho mais curto até cada um. Ele foi montado a partir do Big Data do Studio: notícias, rankings de novos negócios, fichas técnicas de campanhas, Cenp e LinkedIn.</p><button type="button" class="btn forte" data-tour="1">Fazer a visita guiada</button></section>' +
      '<section class="bloco"><h3>Do mercado à conversa</h3><ol class="funil">' + funil.map(function (f) { return '<li><button type="button" data-num="' + f[0] + '"><span class="fb2"><i style="width:' + Math.max(1.5, f[1] / max * 100).toFixed(1) + '%"></i></span><b>' + fmt(f[1]) + '</b><span class="fl">' + f[2] + ', ' + esc(f[3]) + '</span></button></li>'; }).join('') + '</ol></section>' +
      '<section class="bloco"><h3>Por que ele existe</h3><dl class="narr"><dt>O problema</dt><dd>A ' + esc(D.sementeNome) + ' não tinha um funil de vendas com receita previsível: clientes novos não entravam de forma organizada, e não dava para projetar o crescimento.</dd>' +
      '<dt>O tratamento</dt><dd>Mapeamos o perfil de cliente ideal; os ' + fmt(QT.agencia) + ' agências, ' + fmt(QT.empresa) + ' anunciantes e ' + fmt(QT.pessoa) + ' pessoas envolvidos; as conexões (' + fmt(pontes) + ' pontos com ponte do time); e os sinais de compra (' + fmt(novas) + ' contas novas e ' + fmt(trocas) + ' trocas de agência recentes).</dd>' +
      '<dt>A solução</dt><dd>Com o mapa, o time sabe por onde começar (o radar), com quem falar (quem contrata produção) e como chegar (o caminho e a ponte certa para cada conversa).</dd></dl></section>' +
      '<section class="bloco"><h3>Termos</h3><dl class="glos">' + termos.map(function (t) { return '<dt>' + esc(t[0]) + '</dt><dd>' + esc(t[1]) + '</dd>'; }).join('') + '</dl></section>' +
      '<section class="bloco"><h3>Como mexer</h3><dl class="teclas"><dt>Clique num ponto</dt><dd>acende o caminho e abre o dossiê</dd><dt>Arrastar</dt><dd>anda pelo mapa</dd><dt>Ctrl + rolar, pinça, + e −</dt><dd>aproxima e afasta</dd><dt><kbd>/</kbd></dt><dd>abre a busca</dd><dt><kbd>?</kbd></dt><dd>abre a visita guiada</dd><dt><kbd>0</kbd></dt><dd>volta a ver tudo</dd><dt><kbd>Esc</kbd></dt><dd>desfaz a seleção</dd></dl></section>' +
      '<p class="rodape">Gerado pelo PRODUCERia Studio em ' + esc(dt(D.geradoEm)) + '. Cada ponto aparece na primeira ramificação em que é alcançado. O arquivo funciona sem internet; os links das fontes abrem na web.</p>';
  })();

  /* ── visita guiada: o próprio mapa se move e acende a cada passo ── */
  var realce = {}, anelRealce = {}, passo = -1, antes = null;
  var tourAberto = function () { return passo >= 0; };
  var porForca = function (L) { return L.slice().sort(function (a, b) { return forcaDe(b) - forcaDe(a); }); };
  var ids = function (L) { return L.map(function (n) { return n.id; }); };
  function marca(L, aneis) { realce = {}; anelRealce = {}; (L || []).forEach(function (id) { realce[id] = 1; }); (aneis || []).forEach(function (g) { anelRealce[g] = 1; }); }
  var c1 = D.camadas[1] || { n: 0 };
  var PASSOS = [
    { t: 'Este é o mapa de prospecção da ' + D.sementeNome, h: 'Num só desenho, ' + fmt(D.total) + ' agências, anunciantes e pessoas do mercado de publicidade, e o caminho da ' + D.sementeNome + ' até cada um. Em oito passos curtos você aprende a ler e a usar.', ir: function () { marca(); V = { x: 0, y: 0, k: 1 }; mover(true); } },
    { t: 'No centro, a ' + D.sementeNome, h: 'Tudo no mapa é medido pela distância até o centro. Quanto mais perto, mais curto o caminho para uma conversa.', ir: function () { marca([raiz].concat(ids(vis.filter(function (n) { return n.g === 1; })))); focar([raiz].concat(ids(vis.filter(function (n) { return n.g === 1; }))), 1.7); } },
    { t: 'Cada volta é uma ramificação', h: 'A 1ª volta, acesa, reúne os ' + fmt(c1.n) + ' pontos com ligação direta: clientes atuais, pessoas que o time conhece, contas recém-conquistadas. A 2ª volta é quem esses trazem, e assim até a ' + nRam + 'ª.', ir: function () { var u = ids(vis.filter(function (n) { return n.g === 1; })); marca(u, [1]); focar([raiz].concat(ids(vis.filter(function (n) { return n.g === 2; }))), 1.5); } },
    { t: 'Três tipos de ponto', h: '<span class="lg"><svg viewBox="-7 -7 14 14"><circle r="5.5" class="lg-ag"></circle></svg>Agência, ' + fmt(QT.agencia) + '</span><span class="lg"><svg viewBox="-7 -7 14 14"><circle r="5" class="lg-em"></circle></svg>Anunciante, ' + fmt(QT.empresa) + '</span><span class="lg"><svg viewBox="-7 -7 14 14"><circle r="3" class="lg-pe"></circle></svg>Pessoa, ' + fmt(QT.pessoa) + '</span><span class="lg"><svg viewBox="-7 -7 14 14"><circle r="3.6" class="lg-ct"></circle></svg>Pessoa que contrata produção, ' + fmt(nPortas) + '</span>Acesas agora: as agências.', html: true, ir: function () { marca(ids(vis.filter(function (n) { return n.t === 'agencia'; }))); V = { x: 0, y: 0, k: 1 }; mover(true); } },
    { t: 'O tamanho é a força', h: 'Cada ponto tem uma força de 0 a 100: soma quem contrata produção, conta nova ou troca de agência recente, encaixe com o que a PRODUCERIA faz e ponte com o time. Acesos: os 12 mais fortes da 2ª ramificação em diante.', ir: function () { var t = ids(porForca(vis.filter(function (n) { return n.id !== raiz && n.g > 1 && !n.x; })).slice(0, 12)); marca(t); V = { x: 0, y: 0, k: 1 }; mover(true); } },
    { t: 'Clique e veja o caminho', h: 'Ao clicar num ponto, uma luz percorre o caminho desde a ' + D.sementeNome + ' e o painel ao lado abre o dossiê: quem é, o que sabemos, por onde começar e quem ele traz. Este é o ponto mais forte do mapa.', ir: function () { marca(); var t = porForca(vis.filter(function (n) { return n.id !== raiz && n.g > 1 && !n.x; }))[0] || porForca(abertos)[0]; if (t) { escolher(t.id, false); var c = caminho(t.id); focar(ids(c), 2.4); } } },
    { t: 'Fora de alcance, a próxima fronteira', h: fora.length ? 'Na borda, os ' + fmt(D.fora) + ' pontos que ainda não têm caminho até a ' + D.sementeNome + '. Descobrir quem do time conhece alguém ali transforma cada um em oportunidade. Eles ficam escondidos até você pedir, na aba Ramificações.' : 'Todos os pontos do mapa têm caminho até a ' + D.sementeNome + '.', ir: function () { if (fora.length && !foraOn) { foraOn = true; voltas(); desenhar(); } marca(ids(fora), [-1]); V = { x: 0, y: 0, k: 1 }; mover(true); } },
    { t: 'Comece pelo radar', h: 'O radar, ao lado, ordena por onde começar. Use a busca para achar qualquer nome e os filtros acima do mapa para ver só agências, anunciantes, pessoas ou quem contrata produção. A aba Entenda guarda os termos e esta visita.', ir: function () { marca(); lista = 'fortes'; radar(); aba('radar'); V = { x: 0, y: 0, k: 1 }; mover(true); } }
  ];
  function irPasso(i) {
    if (passo === 6 && i !== 6 && antes && !antes.fora && foraOn) { foraOn = false; voltas(); desenhar(); }
    if (sel) { sel = ''; dossie(); radar(); }
    passo = i; var P = PASSOS[i];
    $('#tourN').textContent = (i + 1) + ' de ' + PASSOS.length;
    $('#tourT').innerHTML = comLogo(P.t);
    if (P.html) $('#tourH').innerHTML = P.h; else $('#tourH').textContent = P.h;
    $('#tourBarra').style.width = ((i + 1) / PASSOS.length * 100) + '%';
    $('#tourVolta').disabled = i === 0;
    $('#tourSegue').textContent = i === PASSOS.length - 1 ? 'Começar a usar' : 'Próximo';
    P.ir(); acender();
    $('#vivo').textContent = 'Passo ' + (i + 1) + ' de ' + PASSOS.length + ': ' + P.t;
  }
  function abrirTour() {
    if (tourAberto()) return;
    antes = { fora: foraOn }; $('#tour').hidden = false; document.body.classList.add('em-tour'); irPasso(0); $('#tourSegue').focus({ preventScroll: true });
    if (window.innerWidth <= 860) svg.scrollIntoView({ block: 'start', behavior: semMov ? 'auto' : 'smooth' });
  }
  function fecharTour() {
    if (!tourAberto()) return;
    if (antes && !antes.fora && foraOn) { foraOn = false; voltas(); desenhar(); }
    passo = -1; marca(); $('#tour').hidden = true; document.body.classList.remove('em-tour'); guarda.por('mapa.tour', '1'); acender(); rotulos();
    var b = $('#comoLer'); if (b) b.focus();
  }
  $('#tourVolta').onclick = function () { if (passo > 0) irPasso(passo - 1); };
  $('#tourSegue').onclick = function () { if (passo < PASSOS.length - 1) irPasso(passo + 1); else fecharTour(); };
  $('#tourFecha').onclick = fecharTour;

  /* ── mapa sem nenhum ponto à mostra: diz por quê e oferece a saída ── */
  function vazio() {
    var el = $('#vazio'); if (!el) return;
    if (vis.length > 1) { el.hidden = true; return; }
    var todas = D.camadas.slice(1).every(function (c) { return escondidas[c.ger]; });
    el.innerHTML = todas ? '<p>Todas as ramificações estão escondidas.</p><button type="button" id="vertodas">Mostrar todas</button>'
      : '<p>Nenhum ponto aberto na reação nas ramificações escolhidas.</p><button type="button" data-modo="todos">Ver o multiverso inteiro</button>';
    el.hidden = false;
  }
  function marcarModo() { $$('[data-modo]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-modo') === modo)); }); nums(); }

  /* ── cliques e teclado ── */
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target : e.target.parentElement; if (!t || !t.closest) return;
    var ir = t.closest('[data-ir]'); if (ir) { $('#sug').innerHTML = ''; escolher(ir.getAttribute('data-ir'), false); return; }
    if (t.closest('[data-tour]')) { abrirTour(); return; }
    var nb = t.closest('[data-num]'); if (nb) { porNumero(nb.getAttribute('data-num')); return; }
    var tb = t.closest('[role=tab]'); if (tb) { aba(tb.getAttribute('data-aba')); return; }
    var ls = t.closest('[data-lista]'); if (ls) { lista = ls.getAttribute('data-lista'); limite = 20; radar(); return; }
    var tp = t.closest('[data-tipo]'); if (tp) { var k0 = tp.getAttribute('data-tipo'); filt[k0] = !filt[k0]; filtrar(); return; }
    if (t.closest('#fPortas')) { soPortas = !soPortas; filtrar(); nums(); return; }
    if (t.closest('#limpaFiltro')) { filt = { agencia: true, empresa: true, pessoa: true }; soPortas = false; fmin = 0; $('#fmin').value = 0; $('#fminV').textContent = '0'; filtrar(); nums(); return; }
    var sm = t.closest('[data-sugmais]'); if (sm) { var gg = sm.getAttribute('data-sugmais'); sugMais[gg] = !sugMais[gg]; sugerir(); $('#q').focus(); return; }
    if (t.closest('#rmais')) { limite += 20; radar(); return; }
    if (t.closest('#centraliza')) { if (sel) { var cc = caminho(sel); focar(ids(cc).concat(filhos[sel] || []), 3); } return; }
    if (t.closest('#limpaSel')) { escolher(sel, true); return; }
    if (t.closest('#fora')) { foraOn = !foraOn; guarda.por('mapa.fora', foraOn ? '1' : '0'); voltas(); if (sel && por[sel].g < 0 && !foraOn) sel = ''; desenhar(); dossie(); nums(); $('#vivo').textContent = foraOn ? D.fora + ' pontos fora de alcance no mapa' : 'Fora de alcance escondidos'; return; }
    var g = t.closest('[data-g]'); if (g && g.tagName === 'BUTTON') { var k = g.getAttribute('data-g'); escondidas[k] = !escondidas[k]; semAbertos(); voltas(); desenhar(); nums(); return; }
    if (t.closest('#vertodas')) { escondidas = {}; voltas(); desenhar(); nums(); return; }
    var m = t.closest('[data-modo]'); if (m) { modo = m.getAttribute('data-modo'); marcarModo(); desenhar(); return; }
    if (t.closest('#todas')) { var on = svg.classList.toggle('todas'); t.closest('#todas').setAttribute('aria-pressed', String(on)); return; }
    if (t.closest('#tema')) { var cl = document.documentElement.getAttribute('data-tema') === 'claro'; document.documentElement.setAttribute('data-tema', cl ? 'escuro' : 'claro'); $('#tema').textContent = cl ? 'Tema claro' : 'Tema escuro'; guarda.por('mapa.tema', cl ? 'escuro' : 'claro'); return; }
    var no = t.closest('#tela .no'); if (no) { if (!moveu) { if (tourAberto()) fecharTour(); escolher(no.getAttribute('data-id'), true); } return; }
    if (t.closest('#tela') && !moveu && sel && !tourAberto()) escolher(sel, true);
  });
  function semAbertos() {
    if (modo !== 'abertos') return;
    var vis1 = D.camadas.slice(1).filter(function (c) { return !escondidas[c.ger]; });
    if (vis1.length && !vis1.some(function (c) { return c.abertos; })) { modo = 'todos'; marcarModo(); }
  }
  $('#fmin').addEventListener('input', function (e) { fmin = Number(e.target.value) || 0; $('#fminV').textContent = String(fmin); filtrar(); });
  document.addEventListener('keydown', function (e) {
    var digitando = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '');
    if (e.key === 'Escape') { if (tourAberto()) { fecharTour(); return; } if ($('#sug').innerHTML) { $('#sug').innerHTML = ''; return; } if (sel) { escolher(sel, true); return; } }
    if (tourAberto() && !digitando) { if (e.key === 'ArrowRight') { $('#tourSegue').click(); e.preventDefault(); return; } if (e.key === 'ArrowLeft' && passo > 0) { irPasso(passo - 1); e.preventDefault(); return; } }
    if (digitando) return;
    if (e.key === '/') { e.preventDefault(); $('#q').focus(); return; }
    if (e.key === '?') { abrirTour(); return; }
    if (e.key === '+' || e.key === '=') { zoom(1.4, null, null, true); return; }
    if (e.key === '-') { zoom(1 / 1.4, null, null, true); return; }
    if (e.key === '0') { V = { x: 0, y: 0, k: 1 }; mover(true); return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('no')) { e.preventDefault(); escolher(e.target.getAttribute('data-id'), true); }
  });

  /* ── busca: abre com o mapa inteiro por categoria; ao digitar, os achados de cada uma ── */
  var sugMais = {};
  function sugerir() {
    var q = norm($('#q').value).trim(), grupos = [['agencia', 'Agências'], ['empresa', 'Anunciantes'], ['pessoa', 'Pessoas']];
    var h = grupos.map(function (g) {
      var todos = NOS.filter(function (n) { return n.t === g[0]; }), L = q ? todos.filter(function (n) { return norm(n.n + ' ' + (n.s || '') + ' ' + (n.o || '')).indexOf(q) >= 0; }) : todos;
      if (!L.length) return '';
      L = L.slice().sort(function (a, b) { return (q ? (norm(a.n).indexOf(q) === 0 ? 0 : 1) - (norm(b.n).indexOf(q) === 0 ? 0 : 1) : 0) || forcaDe(b) - forcaDe(a); });
      var n = sugMais[g[0]] ? L.length : q ? 6 : 10, vis0 = L.slice(0, n);
      return '<section class="sg-g"><h4>' + g[1] + ' <span>' + (q ? fmt(L.length) + ' de ' + fmt(todos.length) : fmt(todos.length)) + '</span></h4>' + (q
        ? vis0.map(function (x) { return '<button type="button" class="sg-l" data-ir="' + esc(x.id) + '"><b>' + esc(x.n) + '</b>' + ident(x, true) + '</button>'; }).join('')
        : '<div class="chips">' + vis0.map(function (x) { return chip(x.id); }).join('') + '</div>')
        + (L.length > vis0.length || sugMais[g[0]] ? '<button type="button" class="sg-mais" data-sugmais="' + g[0] + '">' + (sugMais[g[0]] ? 'Ver menos' : 'Ver todos os ' + fmt(L.length)) + '</button>' : '') + '</section>';
    }).join('');
    $('#sug').innerHTML = '<p class="sg-t">' + (q ? 'Achados para “' + esc($('#q').value.trim()) + '”' : 'O mapa inteiro, por tipo. Escolha um ponto ou digite um nome, cargo ou empresa.') + '</p>' + (h || '<p class="sg-t">Nada com esse nome. Tente parte do nome, o cargo ou a empresa.</p>');
  }
  $('#q').addEventListener('input', function () { sugMais = {}; sugerir(); });
  $('#q').addEventListener('focus', sugerir);
  $('#q').addEventListener('keydown', function (e) { if (e.key === 'Enter') { var b = $('#sug [data-ir]'); if (b) { e.preventDefault(); b.click(); } } });
  document.addEventListener('click', function (e) { if (!e.target.closest || !e.target.closest('.busca')) $('#sug').innerHTML = ''; });

  /* ── início ── */
  var tema = guarda.ler('mapa.tema'); if (tema === 'claro' || tema === 'escuro') { document.documentElement.setAttribute('data-tema', tema); $('#tema').textContent = tema === 'claro' ? 'Tema escuro' : 'Tema claro'; }
  $$('[data-tipo]').forEach(function (b) { var s = b.querySelector('span'); if (s) s.textContent = fmt(QT[b.getAttribute('data-tipo')]); });
  if (modo === 'todos') { var sg = $('.seg'); if (sg) sg.hidden = true; }
  marcarModo(); voltas(); dossie(); radar(); aba('ponto'); desenhar();
  if (!semMov) { svg.classList.add('entra'); setTimeout(function () { svg.classList.remove('entra'); }, 1900); }
  if (guarda.ler('mapa.tour') !== '1') setTimeout(abrirTour, semMov ? 200 : 1500);
})();
