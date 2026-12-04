// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarApp } from '../servidor/app.mjs';
import { lojaMemoria } from '../servidor/loja-memoria.mjs';
import { convidar } from '../servidor/acesso.mjs';
import { importar } from '../servidor/importar.mjs';

let app, url, loja, cookie, pedidos = [];
const ia = async ({ mensagens, ferramentas, aoTexto }) => {
  pedidos.push({ mensagens, ferramentas });
  aoTexto('oi '); aoTexto('mundo');
  return { conteudo: [{ type: 'text', text: 'oi mundo' }], parada: 'end_turn', modelo: 'teste', entrada: 3, saida: 2 };
};
const f = (c, o = {}) => fetch(url + c, { redirect: 'manual', ...o, headers: { origin: url, ...(cookie && !o.anonimo ? { cookie } : {}), ...o.headers } });
const gravar = (ops, o = {}) => f('/api/db', { method: 'POST', body: JSON.stringify({ ops }), ...o });
const form = (c, d, o) => f(c, { method: 'POST', body: new URLSearchParams(d), ...o });

beforeAll(async () => {
  loja = lojaMemoria({ alvos: { a1: { nome: 'Empresa Teste' } } });
  app = criarApp({ loja, ia, pagina: () => '<!doctype html><title>Studio</title>', seguro: false, limiteIA: 2 });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${app.address().port}`;
});
afterAll(() => { app.closeAllConnections(); app.close(); });

describe('acesso', () => {
  it('sem entrar, nada sai: nem página, nem dado, nem arquivo, nem IA', async () => {
    expect((await f('/')).headers.get('location')).toBe('/entrar');
    for (const c of ['/api/db/alvos', '/api/eu', '/api/pessoas', '/api/eventos', '/_blob/' + '0'.repeat(32), '/studio.html']) expect((await f(c)).status).toBe(401);
    expect((await gravar([{ op: 'delete', col: 'alvos', id: 'a1' }])).status).toBe(401);
    expect((await f('/api/ia', { method: 'POST', body: '{}' })).status).toBe(401);
  });
  it('convite: a pessoa cria a própria senha, uma vez só, e já entra', async () => {
    const { token, pessoa } = await convidar(loja, { nome: 'Pessoa Teste', email: 'Teste@Exemplo.com ' });
    expect(pessoa.email).toBe('teste@exemplo.com');
    expect((await form('/convite?t=' + token, { senha: 'curta', repete: 'curta' })).status).toBe(400);
    const r = await form('/convite?t=' + token, { senha: 'senha de teste', repete: 'senha de teste' });
    expect(r.status).toBe(303);
    const c = r.headers.get('set-cookie');
    expect(c).toContain('HttpOnly'); expect(c).toContain('SameSite=Lax');
    cookie = c.split(';')[0];
    expect((await form('/convite?t=' + token, { senha: 'outra senha aqui', repete: 'outra senha aqui' })).status).toBe(410);
    expect((await loja.pessoa(pessoa.id)).senha).not.toContain('senha de teste');
    expect(await (await f('/api/eu')).json()).toMatchObject({ nome: 'Pessoa Teste', papel: 'equipe', ia: true });
  });
  it('senha errada não entra e, depois de oito, precisa esperar', async () => {
    for (let i = 0; i < 8; i++) expect((await form('/entrar', { email: 'ninguem@exemplo.com', senha: 'x' })).status).toBe(401);
    expect((await form('/entrar', { email: 'ninguem@exemplo.com', senha: 'x' })).status).toBe(429);
    expect((await form('/entrar', { email: 'teste@exemplo.com', senha: 'senha de teste' })).status).toBe(303);
  });
  it('outro site não grava com a sessão de alguém', async () => {
    expect((await gravar([{ op: 'delete', col: 'alvos', id: 'a1' }], { headers: { origin: 'https://outro.example' } })).status).toBe(403);
    expect(await loja.ler('alvos', 'a1')).toBeTruthy();
  });
  it('rotina entra com chave própria, grava e não usa a IA; pessoa desativada perde o acesso na hora', async () => {
    const { token, pessoa } = await convidar(loja, { nome: 'Rotina', email: 'rotina@exemplo.com', papel: 'rotina' });
    const h = { authorization: 'Bearer ' + token, origin: '' };
    expect((await gravar([{ op: 'set', col: 'noticias', id: 'n1', data: { titulo: 'T' } }], { headers: h, anonimo: true })).status).toBe(200);
    expect((await f('/api/ia', { method: 'POST', body: '{}', headers: h, anonimo: true })).status).toBe(403);
    await loja.salvarPessoa({ ...pessoa, ativa: false });
    expect((await f('/api/db/noticias', { headers: h, anonimo: true })).status).toBe(401);
  });
});

describe('banco', () => {
  it('grava, junta, apaga e guarda o estado anterior com quem fez', async () => {
    await gravar([{ op: 'set', col: 'alvos', id: 'a2', data: { nome: 'B', etapa: 1 } }]);
    await gravar([{ op: 'update', col: 'alvos', id: 'a2', data: { etapa: 2 } }]);
    expect(await (await f('/api/db/alvos/a2')).json()).toEqual({ existe: true, data: { nome: 'B', etapa: 2 } });
    await gravar([{ op: 'delete', col: 'alvos', id: 'a2' }]);
    expect(await (await f('/api/db/alvos/a2')).json()).toEqual({ existe: false });
    const h = loja.historico.filter((x) => x.id === 'a2').pop();
    expect(h).toMatchObject({ op: 'delete', antes: { nome: 'B', etapa: 2 }, depois: null });
    expect(h.quem).toBe((await (await f('/api/eu')).json()).id);
  });
  it('recusa operação, coleção ou documento malformado sem gravar nada do lote', async () => {
    const n = loja.historico.length;
    for (const ruim of [{ op: 'drop', col: 'alvos', id: 'x' }, { op: 'set', col: 'studio.pessoas', id: 'x', data: {} }, { op: 'set', col: 'alvos', id: 'a/b', data: {} }, { op: 'set', col: 'alvos', id: 'x', data: [1] }, null]) {
      expect((await gravar([{ op: 'set', col: 'alvos', id: 'ok', data: {} }, ruim])).status).toBe(400);
    }
    expect(loja.historico.length).toBe(n);
  });
  it('avisa as outras telas abertas', async () => {
    const r = await f('/api/eventos'), le = r.body.getReader(), d = new TextDecoder();
    await le.read();
    await gravar([{ op: 'set', col: 'pipeline', id: 'p1', data: { v: 1 } }]);
    expect(d.decode((await le.read()).value)).toContain('["pipeline"]');
    await le.cancel();
  });
  it('importa o backup sem confundir a data da notícia com envelope, e confere a contagem', async () => {
    const p = mkdtempSync(join(tmpdir(), 'imp-')); mkdirSync(join(p, 'movimentos'));
    writeFileSync(join(p, 'movimentos', 'm1.json'), JSON.stringify({ id: 'm1', data: '2026-11-01', titulo: 'x' }));
    writeFileSync(join(p, 'movimentos', 'm2.json'), JSON.stringify({ id: 'm2', data: { titulo: 'y' }, version: 3 }));
    expect(await importar(loja, p, { conferir: true })).toEqual([{ col: 'movimentos', origem: 2, faltam: 2, diferentes: 0, aMais: 0 }]);
    expect(await importar(loja, p)).toEqual([{ col: 'movimentos', origem: 2, faltam: 0, diferentes: 0, aMais: 0 }]);
    expect(await loja.ler('movimentos', 'm1')).toMatchObject({ data: '2026-11-01' });
    expect(await loja.ler('movimentos', 'm2')).toEqual({ titulo: 'y' });
  });
});

describe('arquivos e IA', () => {
  it('guarda e devolve arquivo; tipo estranho é recusado e SVG nunca roda na página', async () => {
    const sobe = (tipo, corpo) => f('/api/arquivos', { method: 'POST', body: corpo, headers: { 'content-type': tipo, 'x-nome': encodeURIComponent('peça.png') } });
    const a = await (await sobe('image/png', 'abc')).json();
    const r = await f(a.url);
    expect(await r.text()).toBe('abc');
    expect((await sobe('text/html', '<script>')).status).toBe(415);
    const s = await f((await (await sobe('image/svg+xml', '<svg/>')).json()).url);
    expect(s.headers.get('content-disposition')).toContain('attachment');
    expect(s.headers.get('content-security-policy')).toContain('sandbox');
    await f(a.url, { method: 'DELETE' });
    expect((await f(a.url)).status).toBe(404);
  });
  it('IA: responde aos poucos, repassa a conversa sem mexer e respeita o limite por pessoa', async () => {
    const pede = () => f('/api/ia', { method: 'POST', body: JSON.stringify({ mensagens: [{ role: 'user', content: 'oi' }], ferramentas: [{ name: 't', description: 'd', input_schema: { type: 'object' }, extra: 1 }] }) });
    const ls = (await (await pede()).text()).trim().split('\n').map((l) => JSON.parse(l));
    expect(ls.map((l) => l.t)).toEqual(['texto', 'texto', 'fim']);
    expect(pedidos[0]).toEqual({ mensagens: [{ role: 'user', content: 'oi' }], ferramentas: [{ name: 't', description: 'd', input_schema: { type: 'object' } }] });
    await (await pede()).text();
    expect((await pede()).status).toBe(429);
  });
});
