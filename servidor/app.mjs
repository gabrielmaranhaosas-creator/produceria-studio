// Studio fora do claude.ai: página, login por pessoa, banco com gravação, avisos de mudança, arquivos e IA.
// Tudo atrás de login. Quem roda: iniciar.mjs (produção) ou os testes, com a guarda em memória.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { gzip as _g } from 'node:zlib';
import { promisify } from 'node:util';
import { resumo, resumirSenha, conferirSenha, emitir, novoId } from './acesso.mjs';
import { codigoDoErro } from './ia.mjs';
import { telaEntrar, telaConvite } from './telas.mjs';

const gzip = promisify(_g);
const MB = 1048576;
const COL = /^[a-z][a-z0-9_]{0,59}$/, ID = /^[^/\u0000-\u001f]{1,200}$/;
const TIPOS = /^(image\/(png|jpeg|gif|webp|avif|svg\+xml)|video\/(mp4|webm|quicktime)|application\/(pdf|json)|font\/(woff2?|ttf|otf)|text\/(plain|csv|markdown))$/;
const NA_TELA = /^(image\/(png|jpeg|gif|webp|avif)|video\/|application\/pdf)/; // o resto só baixa
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

class Falha extends Error { constructor(status, codigo, msg) { super(msg || codigo); this.status = status; this.codigo = codigo; } }

export function criarApp({ loja, ia = null, pagina, seguro = true, limiteIA = 200, limiteArquivos = 400 * MB }) {
  const COOKIE = seguro ? '__Host-studio' : 'studio';
  const ouvintes = new Set(), tentativas = new Map();
  const DIAS_SESSAO = 14;

  const corpo = (req, max) => new Promise((ok, erro) => {
    if (Number(req.headers['content-length']) > max) { req.resume(); return erro(new Falha(413, 'too_large')); }
    const p = []; let n = 0;
    req.on('data', (d) => { n += d.length; if (n > max) { erro(new Falha(413, 'too_large')); req.removeAllListeners('data'); req.resume(); } else p.push(d); });
    req.on('end', () => ok(Buffer.concat(p))); req.on('error', erro);
  });
  const json = async (req, max = 8 * MB) => { try { return JSON.parse((await corpo(req, max)).toString('utf8') || '{}'); } catch (e) { if (e instanceof Falha) throw e; throw new Falha(400, 'invalid_json'); } };
  const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((c) => c.length === 2));
  const biscoito = (t, dias) => `${COOKIE}=${t}; Path=/; HttpOnly; SameSite=Lax${seguro ? '; Secure' : ''}; Max-Age=${dias * 86400}`;
  const base = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', ...(seguro ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}) };
  async function responder(req, res, status, dado, tipo = 'application/json; charset=utf-8', extra = {}) {
    let b = Buffer.isBuffer(dado) ? dado : Buffer.from(typeof dado === 'string' ? dado : JSON.stringify(dado));
    const h = { ...base, 'Content-Type': tipo, ...extra };
    if (b.length > 1024 && /^(text|application\/json)/.test(tipo) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { b = await gzip(b); h['Content-Encoding'] = 'gzip'; }
    res.writeHead(status, { ...h, 'Content-Length': b.length }).end(req.method === 'HEAD' ? undefined : b);
  }
  const html = (req, res, status, t, extra) => responder(req, res, status, t, 'text/html; charset=utf-8', { 'Content-Security-Policy': CSP, ...extra });

  async function quem(req) {
    const a = req.headers.authorization || '';
    const t = a.startsWith('Bearer ') ? a.slice(7) : cookies(req)[COOKIE];
    if (!t) return null;
    const k = await loja.chave(resumo(t));
    if (!k || k.tipo !== (a ? 'rotina' : 'sessao')) return null;
    const p = await loja.pessoa(k.pessoa);
    return p?.ativa ? p : null;
  }
  /** Gravação só vem da própria página: outro site não consegue gravar com a sessão de alguém. */
  function mesmaOrigem(req) {
    if (req.headers.authorization) return;
    const o = req.headers.origin;
    let h = null; try { h = new URL(o).host; } catch { /* sem origem */ }
    if (h !== req.headers.host) throw new Falha(403, 'origem');
  }
  function frear(chave) {
    const agora = Date.now(), l = (tentativas.get(chave) || []).filter((t) => agora - t < 15 * 60000);
    if (l.length >= 8) throw new Falha(429, 'rate_limited');
    l.push(agora); tentativas.set(chave, l);
    if (tentativas.size > 5000) tentativas.clear();
  }
  const avisar = (cols) => { for (const o of ouvintes) o.write(`data: ${JSON.stringify([...cols])}\n\n`); };
  const ops = (l) => {
    if (!Array.isArray(l) || !l.length || l.length > 500) throw new Falha(400, 'ops');
    for (const o of l) {
      if (!o || !['set', 'update', 'delete'].includes(o.op) || !COL.test(o.col) || typeof o.id !== 'string' || !ID.test(o.id)) throw new Falha(400, 'ops');
      if (o.op !== 'delete' && (typeof o.data !== 'object' || !o.data || Array.isArray(o.data))) throw new Falha(400, 'ops');
    }
    return l;
  };

  async function consultarIA(req, res, p) {
    if (!ia) throw new Falha(503, 'not_granted');
    if (p.papel === 'rotina') throw new Falha(403, 'not_granted');
    if ((await loja.usoHoje(p.id)) >= limiteIA) throw new Falha(429, 'rate_limited');
    const { mensagens, ferramentas, nivel } = await json(req, 30 * MB);
    if (!Array.isArray(mensagens) || !mensagens.length || mensagens.some((m) => !['user', 'assistant'].includes(m?.role))) throw new Falha(400, 'invalid_json');
    const tools = (ferramentas || []).map((f) => ({ name: String(f.name), description: String(f.description || ''), input_schema: f.input_schema || { type: 'object', properties: {} } }));
    const parar = new AbortController();
    res.on('close', () => { if (!res.writableFinished) parar.abort(); });
    res.writeHead(200, { ...base, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' });
    const linha = (o) => res.write(JSON.stringify(o) + '\n');
    try {
      const r = await ia({ mensagens, ferramentas: tools, nivel, signal: parar.signal, aoTexto: (d) => linha({ t: 'texto', d }) });
      await loja.anotarUso({ quem: p.id, modelo: r.modelo, entrada: r.entrada, saida: r.saida });
      linha({ t: 'fim', conteudo: r.conteudo, parada: r.parada });
    } catch (e) {
      const c = codigoDoErro(e);
      if (c !== 'cancelled') console.error('ia:', e.status || '', e.message);
      linha({ t: 'erro', codigo: c });
    }
    res.end();
  }

  async function tratar(req, res) {
    const u = new URL(req.url, 'http://x'), c = u.pathname, M = req.method === 'HEAD' ? 'GET' : req.method;
    if (c === '/saude') return responder(req, res, 200, 'ok', 'text/plain');
    if (c === '/versao') return responder(req, res, 200, (process.env.RENDER_GIT_COMMIT || 'local').slice(0, 7), 'text/plain');
    if (c === '/entrar' && M === 'GET') return html(req, res, 200, telaEntrar());
    if (c === '/entrar' && M === 'POST') {
      mesmaOrigem(req);
      const f = new URLSearchParams((await corpo(req, 10000)).toString('utf8')), email = (f.get('email') || '').trim().toLowerCase();
      try { frear('e:' + email); } catch { return html(req, res, 429, telaEntrar('Muitas tentativas. Espere 15 minutos.')); }
      const p = await loja.pessoaPorEmail(email);
      if (!(await conferirSenha(f.get('senha') || '', p?.senha)) || !p.ativa) return html(req, res, 401, telaEntrar('E-mail ou senha não conferem.', email));
      tentativas.delete('e:' + email);
      res.writeHead(303, { ...base, 'Set-Cookie': biscoito(await emitir(loja, 'sessao', p.id, DIAS_SESSAO), DIAS_SESSAO), Location: '/' }); return res.end();
    }
    if (c === '/convite') {
      const t = u.searchParams.get('t') || '', k = await loja.chave(resumo(t));
      if (!k || k.tipo !== 'convite') return html(req, res, 410, telaEntrar('Este convite já foi usado ou venceu. Peça outro.'));
      const p = await loja.pessoa(k.pessoa);
      if (M === 'GET') return html(req, res, 200, telaConvite(p.nome, p.email));
      mesmaOrigem(req);
      const f = new URLSearchParams((await corpo(req, 10000)).toString('utf8')), s = f.get('senha') || '';
      if (s.length < 10) return html(req, res, 400, telaConvite(p.nome, p.email, 'A senha precisa de pelo menos 10 caracteres.'));
      if (s !== f.get('repete')) return html(req, res, 400, telaConvite(p.nome, p.email, 'As duas senhas não são iguais.'));
      if (!(await loja.gastarChave(resumo(t), 'convite'))) return html(req, res, 410, telaEntrar('Este convite já foi usado.'));
      await loja.salvarPessoa({ ...p, senha: await resumirSenha(s) });
      await loja.apagarSessoes(p.id);
      res.writeHead(303, { ...base, 'Set-Cookie': biscoito(await emitir(loja, 'sessao', p.id, DIAS_SESSAO), DIAS_SESSAO), Location: '/' }); return res.end();
    }

    const p = await quem(req);
    if (!p) {
      if (M === 'GET' && (c === '/' || c === '/index.html')) { res.writeHead(303, { ...base, Location: '/entrar' }); return res.end(); }
      throw new Falha(401, 'session_expired');
    }
    if (M !== 'GET') mesmaOrigem(req);
    let m;
    if (M === 'GET' && (c === '/' || c === '/index.html')) return html(req, res, 200, pagina());
    if (M === 'POST' && c === '/sair') {
      const t = cookies(req)[COOKIE]; if (t) await loja.gastarChave(resumo(t), 'sessao');
      res.writeHead(303, { ...base, 'Set-Cookie': biscoito('', 0), Location: '/entrar' }); return res.end();
    }
    if (M === 'GET' && c === '/api/eu') return responder(req, res, 200, { id: p.id, nome: p.nome, papel: p.papel, ia: !!ia });
    if (M === 'GET' && c === '/api/pessoas') return responder(req, res, 200, Object.fromEntries((await loja.pessoas()).map((x) => [x.id, { name: x.nome }])));
    if (M === 'GET' && c === '/api/eventos') {
      res.writeHead(200, { ...base, 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' }); res.write('retry: 3000\n\n');
      ouvintes.add(res); const bate = setInterval(() => res.write(':\n\n'), 25000);
      res.on('close', () => { ouvintes.delete(res); clearInterval(bate); }); return;
    }
    if (M === 'GET' && (m = c.match(/^\/api\/db\/([^/]+)$/)) && COL.test(m[1])) return responder(req, res, 200, await loja.listar(m[1]));
    if (M === 'GET' && (m = c.match(/^\/api\/db\/([^/]+)\/([^/]+)$/)) && COL.test(m[1])) {
      const d = await loja.ler(m[1], decodeURIComponent(m[2]));
      return responder(req, res, 200, d === null ? { existe: false } : { existe: true, data: d });
    }
    if (M === 'POST' && c === '/api/db') {
      const l = ops((await json(req)).ops);
      await loja.gravar(p.id, l); avisar(new Set(l.map((o) => o.col)));
      return responder(req, res, 200, { ok: true });
    }
    if (M === 'POST' && c === '/api/ia') return consultarIA(req, res, p);
    if (M === 'POST' && c === '/api/arquivos') {
      const tipo = (req.headers['content-type'] || '').split(';')[0].trim();
      if (!TIPOS.test(tipo)) { req.resume(); throw new Falha(415, 'unsupported_type'); }
      const b = await corpo(req, 20 * MB);
      if ((await loja.somaArquivos()) + b.length > limiteArquivos) throw new Falha(507, 'quota_exceeded');
      const id = novoId(); let nome = 'arquivo'; try { nome = decodeURIComponent(req.headers['x-nome'] || '').slice(0, 200) || nome; } catch { /* nome inválido */ }
      await loja.guardarArquivo({ id, nome, tipo, conteudo: b, quem: p.id });
      return responder(req, res, 200, { id, url: '/_blob/' + id, contentType: tipo, sizeBytes: b.length });
    }
    if ((m = c.match(/^\/_blob\/([0-9a-f]{32})$/))) {
      if (M === 'DELETE') { await loja.apagarArquivo(m[1]); return responder(req, res, 200, { ok: true }); }
      const a = await loja.arquivo(m[1]); if (!a) throw new Falha(404, 'nao_encontrado');
      return responder(req, res, 200, a.conteudo, a.tipo, { 'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
        'Content-Disposition': `${NA_TELA.test(a.tipo) ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.nome)}` });
    }
    throw new Falha(404, 'nao_encontrado');
  }

  return createServer((req, res) => {
    tratar(req, res).catch((e) => {
      if (!(e instanceof Falha)) console.error(req.method, req.url.split('?')[0], e.message);
      if (res.headersSent) return res.end();
      responder(req, res, e.status || 500, { codigo: e.codigo || 'falha' }).catch(() => res.destroy());
    });
  });
}

export const lerPagina = (arq) => { const t = readFileSync(arq, 'utf8'); return () => t; };
