import { describe, expect, it } from 'vitest';
import { colaDeReuniao, objetivoDaEtapa, textoCola } from '../src/lib/cola';
import type { Ficha } from '../src/lib/ficha';

const ficha = (x: Partial<Ficha> = {}): Ficha => ({
  nome: 'Marca Teste', tipo: 'empresa', quem: [{ texto: 'Setor: Varejo' }], ligacoes: [{ texto: 'Atendida por Agência Teste (criação)' }], pessoas: [], publico: [],
  contato: { emails: [] }, historico: [], casos: [], agora: [{ texto: 'Marca Teste abre 40 lojas', data: '2026-11-20' }], faltam: [], servicos: ['Retoque', 'Adaptação'], crescer: [], ...x,
});
const perfil = { nome: 'Anunciante com in-house enxuta', dor: 'O time interno cria, mas não finaliza nem adapta em escala.', entrada: 'Finalização e adaptação como extensão do in-house, com SLA.' };

describe('cola de reunião', () => {
  it('primeira conversa: objetivo de teste pago, perguntas a partir do sinal, dos serviços e da dor do perfil', () => {
    const c = colaDeReuniao(ficha(), { nome: 'Marca Teste', status: 'Abordado', contato: 'Pessoa Teste, produção' }, perfil);
    expect(c.objetivo).toBe(objetivoDaEtapa('Abordado').objetivo);
    expect(c.contexto).toEqual(['Com quem: Pessoa Teste, produção', 'Por que agora: Marca Teste abre 40 lojas', 'Setor: Varejo', 'Atendida por Agência Teste (criação)']);
    expect(c.perguntas).toEqual([
      'Como a produção é feita hoje (finalização, adaptação, retoque): time interno, agência ou fornecedor?',
      'Como isto muda a demanda de produção: Marca Teste abre 40 lojas?',
      'Que volume de retoque e adaptação passa por vocês, e em que picos?',
      'Confirmar a dor típica do perfil: O time interno cria, mas não finaliza nem adapta em escala?',
      'Quem contrata e aprova produção? Quem mais deveria estar na próxima conversa?',
      'Qual seria um primeiro job pequeno para testar a casa?',
    ]);
    expect(c.provas).toEqual(['Sem caso indicado para esta conta: mostrar o portfólio em https://www.produceria.com.br']);
    expect(c.oferta).toBe(perfil.entrada);
    expect(c.pedir).toMatch(/teste pago/);
  });
  it('o gatilho escrito no alvo vence o sinal da ficha, e o caso indicado vira prova com o porquê', () => {
    const c = colaDeReuniao(ficha({ casos: [{ caso: { id: 'c', titulo: 'Kit de vitrine', cliente: 'Loja Exemplo', ano: '2024', resumo: '', servicos: [], perfis: [] }, pontos: 3, porque: ['mesmo setor (Varejo)'] }] }), { nome: 'M', status: 'Conversa', gatilho: 'Troca de agência' });
    expect(c.contexto[0]).toBe('Por que agora: Troca de agência');
    expect(c.provas).toEqual(['Kit de vitrine (Loja Exemplo, 2024): mesmo setor (Varejo)']);
    expect(c.pedir).toMatch(/proposta em até 2 dias úteis/);
    expect(c.perguntas.some((p) => p.startsWith('Como isto muda'))).toBe(false);
  });
  it('cliente: pergunta pela porta de expansão e pede apresentação', () => {
    const c = colaDeReuniao(ficha({ crescer: [{ tipo: 'agencia', nome: 'Outra Agência', texto: 'Outra Agência também atende a marca: entrar pela agência' }] }), { nome: 'M', status: 'Cliente' });
    expect(c.perguntas).toContain('Abrir a porta: Outra Agência também atende a marca: entrar pela agência. Quem cuida disso?');
    expect(c.perguntas.at(-1)).toBe('O que poderia ter sido melhor nos últimos jobs?');
    expect(c.pedir).toMatch(/apresentação/);
  });
  it('o texto leva perguntas numeradas, o pedido do fim e o site', () => {
    const t = textoCola(colaDeReuniao(ficha(), { nome: 'M', status: 'Mapeado' }, perfil, ['Melhor canal para abrir: LinkedIn, 60% (3 de 5)']));
    expect(t).toMatch(/^COLA DE REUNIÃO · MARCA TESTE/);
    expect(t).toContain('Perguntar\n1. Como a produção');
    expect(t).toContain('O que tem funcionado\n- Melhor canal para abrir: LinkedIn, 60% (3 de 5)');
    expect(t).toContain('Antes de sair, pedir: Combinar um teste pago');
    expect(t.trim().endsWith('https://www.produceria.com.br')).toBe(true);
  });
});
