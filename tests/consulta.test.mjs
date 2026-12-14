import { describe, expect, it } from 'vitest';
import { COLECOES, decidir, lerExportacao } from '../consulta/fotografia.mjs';

const pacote = (extra = {}) => {
  const colecoes = { ...Object.fromEntries(COLECOES.map((c) => [c, {}])), contatos: { x: { nome: 'Fulano' } }, ...extra };
  return { meta: { data: '2026-12-14', formato: 1, contagem: Object.fromEntries(Object.entries(colecoes).map(([c, d]) => [c, Object.keys(d).length])) }, colecoes };
};

describe('fotografia da consulta', () => {
  it('lê a exportação, mantém o documento inteiro e deixa de fora o que a consulta não mostra', () => {
    const doc = { id: 'n1', data: { dia: 1 } };
    const f = lerExportacao(JSON.stringify(pacote({ noticias: { n1: doc } })), new Date('2026-12-14T17:34:20Z'));
    expect(f.colecoes.noticias).toEqual([{ id: 'n1', dados: doc }]);
    expect(f.colecoes.contatos).toBeUndefined();
    expect(f.em).toBe('2026-12-14T17:34:20.000Z');
  });
  it('arquivo copiado em outro dia usa a data da exportação', () => {
    expect(lerExportacao(JSON.stringify(pacote()), new Date('2026-12-20T10:00:00Z')).em).toBe('2026-12-14T15:00:00.000Z');
  });
  it('recusa arquivo incompleto ou com contagem errada', () => {
    const falta = pacote(); falta.colecoes.alvos = undefined;
    expect(() => lerExportacao(JSON.stringify(falta))).toThrow('alvos');
    const menos = pacote({ b2g: { a: {} } }); menos.meta.contagem.b2g = 2;
    expect(() => lerExportacao(JSON.stringify(menos))).toThrow('b2g');
    expect(() => lerExportacao('{}')).toThrow('exportação completa');
  });
  it('só carrega fotografia mais nova e com licitações suficientes', () => {
    const foto = (em, n) => ({ em, colecoes: { b2g: Array(n).fill({}) } });
    const atual = { em: '2026-12-14T17:39:22.291Z', b2g: 100 };
    expect(decidir(foto('2026-12-14T17:34:20.000Z', 100), atual).acao).toBe('pular');
    expect(decidir(foto('2026-12-21T10:00:00.000Z', 100), atual).acao).toBe('carregar');
    expect(decidir(foto('2026-12-21T10:00:00.000Z', 49), atual).acao).toBe('recusar');
    expect(decidir(foto('2026-12-21T10:00:00.000Z', 0), {}).acao).toBe('recusar');
  });
});
