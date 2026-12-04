import { describe, it, expect } from 'vitest';
import { montarGrafo } from '../src/lib/grafo';
import { montarFicha, porqueAgora, textoFicha } from '../src/lib/ficha';
import type { Caso } from '../src/lib/tipos';

const HOJE = '2026-12-04';
const grafo = montarGrafo({
  movimentos: [
    { data: '2026-10-20', anunciante: 'Marca Teste', agencia: 'Agência Exemplo', escopo: 'criação', fonte: 'https://exemplo.test/conta' },
    { data: '2024-03-01', anunciante: 'Marca Teste', agencia: 'Agência Antiga', fonte: 'https://exemplo.test/antiga' },
    { data: '2026-11-01', anunciante: 'Outra Marca', agencia: 'Agência Exemplo', tipo: 'perdeu', fonte: 'https://exemplo.test/perdeu' },
  ],
  empresas: [{ nome: 'Marca Teste', setor: 'Varejo', radar: { criterios: ['varejo'], porque: 'Muito PDV.', servicos: ['retoque'], sinais: [{ texto: 'Abriu 40 lojas', fonte: 'https://exemplo.test/lojas', data: '2026-11-20' }] } }],
  pessoas: [
    { id: 'p1', nome: 'Pessoa Diretora', cargo: 'CMO', organizacao: 'Marca Teste', fonte: 'https://exemplo.test/p1', data: '2025-01-01' },
    { id: 'p2', nome: 'Pessoa Produtora', cargo: 'Coordenadora de produção', organizacao: 'Marca Teste', fonte: 'https://exemplo.test/p2', data: '2026-11-28', linkedin: 'https://linkedin.com/in/teste' },
  ],
});
const casos: Caso[] = [
  { id: 'c1', titulo: 'Caso de evento', resumo: 'x', servicos: ['motion'], perfis: ['rede'] },
  { id: 'c2', titulo: 'Caso de retoque', resumo: 'x', servicos: ['retoque'], perfis: ['inhouse'], url: 'https://exemplo.test/caso' },
];

describe('ficha de abordagem', () => {
  const f = montarFicha('Marca Teste S.A.', {
    grafo, casos, perfil: 'inhouse', hoje: HOJE,
    contatos: [{ id: 'x', nome: 'Marca Teste', emails: [{ email: 'comercial@exemplo.test', tipo: 'comercial', fonte: 'https://exemplo.test/contato' }, { email: 'imprensa@exemplo.test', tipo: 'imprensa/marketing', fonte: 'https://exemplo.test/contato' }] }],
    disparos: [{ id: 'd1', para: 'comercial@exemplo.test', nome: 'Marca Teste', no: 'o:x', org: 'Marca Teste', assunto: 'Olá', corpo: '', modo: 'rascunho', em: '2026-11-10T10:00:00Z' }],
    contratos: [{ fornecedor: 'Marca Teste', orgao: 'Órgão Teste', objeto: 'x', valor: 100000, fim: '2027-01-15', link: 'https://exemplo.test/pncp' }],
  });

  it('acha a conta pelo nome com outro sufixo e diz quem é', () => {
    expect(f.tipo).toBe('empresa');
    expect(f.quem.map((x) => x.texto)).toContain('Setor: Varejo');
  });
  it('traz os sinais recentes, o mais novo primeiro, e ignora o antigo', () => {
    expect(f.agora[0].texto).toBe('Pessoa Produtora chegou como Coordenadora de produção');
    expect(f.agora.some((x) => /Abriu 40 lojas/.test(x.texto))).toBe(true);
    expect(f.agora.some((x) => /Agência Exemplo assumiu/.test(x.texto))).toBe(true);
    expect(f.agora.some((x) => /Antiga/.test(x.texto))).toBe(false);
    expect(f.agora.some((x) => /vence em 15\/01\/2027/.test(x.texto))).toBe(true);
    expect(porqueAgora(f)).toBe('Pessoa Produtora chegou como Coordenadora de produção (28/11/2026)');
  });
  it('põe primeiro quem contrata produção', () => {
    expect(f.pessoas.map((p) => p.nivel)).toEqual(['contrata', 'lidera']);
  });
  it('contato sem e-mail de imprensa, histórico da Mesa e caso que encaixa', () => {
    expect(f.contato.emails.map((e) => e.email)).toEqual(['comercial@exemplo.test']);
    expect(f.historico[0].texto).toMatch(/Rascunho para Marca Teste/);
    expect(f.casos[0].caso.id).toBe('c2');
    expect(f.casos[0].porque).toEqual(['mesmo perfil: anunciante com time interno', 'retoque, como o que a conta pede']);
    expect(f.casos).toHaveLength(1);
    expect(f.publico[0].texto).toMatch(/1 contrato\(s\) público\(s\), 1 vigente/);
  });
  it('o texto leva fontes e o site da casa', () => {
    const t = textoFicha(f);
    expect(t).toContain('[fonte: https://exemplo.test/lojas]');
    expect(t.trim().endsWith('https://www.produceria.com.br')).toBe(true);
  });
  it('agência que perdeu a conta não vira sinal de conta ganha', () => {
    const g = montarFicha('Agência Exemplo', { grafo, hoje: HOJE });
    expect(g.tipo).toBe('agencia');
    expect(g.agora.map((x) => x.texto)).toEqual(['Ganhou a conta Marca Teste (criação)']);
  });
  it('conta desconhecida volta só com as lacunas', () => {
    const g = montarFicha('Ninguém Conhecido', { grafo, hoje: HOJE });
    expect(g.tipo).toBe('');
    expect(g.faltam.length).toBe(4);
  });
});
