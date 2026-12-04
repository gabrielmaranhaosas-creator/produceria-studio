import { describe, expect, it } from 'vitest';
import { etapaDepois, registrarContato, sugerirProximo, sinalNaAgenda } from '../src/lib/cadencia';
import type { Alvo } from '../src/lib/tipos';

const REF = '2026-11-10'; // terça-feira
const comCadencia: Alvo = {
  id: 'a', nome: 'Ogilvy', status: 'Mapeado',
  abordagem: { cadencia: [{ dia: 'D0', canal: 'LinkedIn', texto: 'mensagem' }, { dia: 'D+4', canal: 'E-mail', texto: 'versão curta' }, { dia: 'D+10', canal: 'Telefone', texto: 'ligar' }] },
};

describe('sugerirProximo', () => {
  it('segue a cadência a partir do primeiro toque', () => {
    expect(sugerirProximo(comCadencia, 'sem', REF)).toEqual({ data: '2026-11-14', texto: 'versão curta' });
  });
  it('sem cadência: 5 dias úteis', () => {
    expect(sugerirProximo({ id: 'b', nome: 'B' }, 'sem', REF).data).toBe('2026-11-17');
  });
  it('sem interesse: retoma em 90 dias', () => {
    expect(sugerirProximo({ id: 'b', nome: 'B' }, 'nao', REF).data).toBe('2027-02-08');
  });
});

describe('etapaDepois', () => {
  it('avança e nunca regride', () => {
    expect(etapaDepois('Mapeado', 'sem')).toBe('Abordado');
    expect(etapaDepois('Mapeado', 'reun')).toBe('Conversa');
    expect(etapaDepois('Abordado', 'prop')).toBe('Proposta');
    expect(etapaDepois('Proposta', 'sem')).toBe('Proposta');
  });
});

describe('registrarContato', () => {
  it('grava o toque, a etapa nova e o carimbo de cada etapa', () => {
    const p = registrarContato({ ...comCadencia, criadoEm: '2026-11-01T00:00:00Z' }, { canal: 'LinkedIn', resultado: 'resp', proxima: '2026-11-12', oQueFazer: 'seguir' }, '2026-11-10T12:00:00Z');
    expect(p.status).toBe('Conversa');
    expect(p.toques).toHaveLength(1);
    expect(p.etapas).toEqual({ Mapeado: '2026-11-01T00:00:00Z', Conversa: '2026-11-10T12:00:00Z' });
    expect(p.prazo).toBe('2026-11-12');
  });
});

describe('sinal de alerta na agenda', () => {
  const s = { id: 'al-1', titulo: 'Marca Teste troca de agência', data: '2026-12-03', acao: { primeiroPasso: 'Escrever para a produção', prazo: '2026-12-09' }, fontes: [{ url: 'https://exemplo.test/n' }] };
  it('o fato vira o porquê de agora e o passo entra com o prazo do alerta', () => {
    const d = sinalNaAgenda({ id: 'x', nome: 'Marca Teste', notas: 'antes' }, s, '2026-12-04');
    expect(d.gatilho).toBe('Marca Teste troca de agência');
    expect(d.proximoToque).toEqual({ data: '2026-12-09', texto: 'Escrever para a produção', canal: '' });
    expect(d.prazo).toBe('2026-12-09');
    expect(d.notas).toBe('antes\nSinal de 03/12/2026: Marca Teste troca de agência (https://exemplo.test/n)');
    expect(d.sinais).toEqual(['al-1']);
    expect(d.status).toBeUndefined();
  });
  it('mantém a data mais cedo que o alvo já tinha e não repete o sinal', () => {
    const d = sinalNaAgenda({ id: 'x', nome: 'M', prazo: '2026-12-07', sinais: ['al-1'] }, s, '2026-12-04');
    expect(d.prazo).toBe('2026-12-07');
    expect(d.sinais).toEqual(['al-1']);
  });
  it('sem prazo no alerta, 2 dias úteis; prazo vencido do alvo não conta', () => {
    const d = sinalNaAgenda({ id: 'x', nome: 'M', prazo: '2026-11-20' }, { id: 'a2', titulo: 'T' }, '2026-12-04');
    expect(d.prazo).toBe('2026-12-08');
    expect(d.proximoToque?.texto).toBe('Usar o sinal: T');
  });
  it('alvo descartado volta para Mapeado', () => {
    const d = sinalNaAgenda({ id: 'x', nome: 'M', status: 'Descartado', triagem: 'Descartar', motivoDescarte: 'Momento errado' }, s, '2026-12-04');
    expect(d).toMatchObject({ status: 'Mapeado', triagem: '', motivoDescarte: '' });
  });
});
