import { describe, expect, it } from 'vitest';
import { indicarCasos, linhaIndicado } from '../src/lib/casos';
import { casoDoDestino, type Destino } from '../src/lib/comercial';
import type { Caso } from '../src/lib/tipos';

const casos: Caso[] = [
  { id: 'c1', titulo: 'Kit de vitrine', cliente: 'Loja Exemplo', agencia: 'Agência Teste', ano: '2024', resumo: 'Desdobramento para o varejo.', servicos: ['adaptação'], perfis: ['independente'] },
  { id: 'c2', titulo: 'Retoque de linha', cliente: 'Marca Teste', ano: '2025', resumo: 'Retoque de embalagens.', servicos: ['retoque'], perfis: ['inhouse'], resultado: 'Prazo cumprido.' },
  { id: 'c3', titulo: 'Filme institucional', cliente: 'Outra', ano: '2026', resumo: 'Produção de vídeo.', servicos: ['vídeo'], perfis: ['rede'] },
];

describe('caso certo por conversa', () => {
  it('a agência que atende a conta pesa mais que o perfil, e cada motivo é dito', () => {
    const L = indicarCasos(casos, { tipo: 'empresa', perfil: 'inhouse', servicos: 'retoque', setor: 'Varejo', empresas: ['Cliente Novo'], agencias: ['Agência Teste S.A.'] });
    expect(L.map((x) => x.caso.id)).toEqual(['c1', 'c2']);
    expect(L[0].porque).toEqual(['feito com a Agência Teste, que atende a conta', 'mesmo setor (Varejo)']);
    expect(L[1].porque).toEqual(['mesmo perfil: anunciante com time interno', 'retoque, como o que a conta pede']);
  });
  it('trabalho anterior para a própria conta entra primeiro', () => {
    const [x] = indicarCasos(casos, { tipo: 'empresa', empresas: ['Loja Exemplo Ltda'], agencias: ['Agência Teste'] });
    expect(x.caso.id).toBe('c1');
    expect(x.porque).toEqual(['feito com a Agência Teste, que atende a conta', 'trabalho anterior para a própria Loja Exemplo']);
  });
  it('na ficha de agência, o caso é da própria agência', () => {
    const [x] = indicarCasos(casos, { tipo: 'agencia', agencias: ['Agência Teste'], empresas: [] });
    expect(x.porque).toEqual(['feito com a própria Agência Teste']);
  });
  it('caso sem nenhum motivo fica de fora', () => {
    expect(indicarCasos(casos, { tipo: 'empresa', perfil: 'eua' })).toEqual([]);
  });
  it('a linha para a IA leva o porquê', () => {
    const [x] = indicarCasos(casos, { perfil: 'rede' });
    expect(linhaIndicado(x)).toMatch(/^Filme institucional \(Outra, 2026\).*\[por que este: mesmo perfil: agência de rede\]$/);
  });
  it('na Mesa, pessoa de agência usa a organização como agência', () => {
    const x = { id: 'p', nome: 'Pessoa', tipo: 'pessoa', org: 'Agência Teste', forca: 1, ger: 1, ponte: '', emails: [], alvo: { id: 'a', nome: 'Agência Teste', perfil: 'independente' } } as Destino;
    expect(casoDoDestino(x, casos)?.porque).toEqual(['feito com a própria Agência Teste', 'mesmo perfil: agência independente']);
  });
});
