import { describe, expect, it } from 'vitest';
import { emailVoltou, estadoCadencia, etapaDepois, passoAtual, pediuParaSair, registrarContato, sugerirProximo, sinalNaAgenda, TEXTO_ENCERRADA } from '../src/lib/cadencia';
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

describe('cadência com parada automática', () => {
  const sem = (n: number) => Array.from({ length: n }, (_, i) => ({ em: `2026-11-0${i + 1}T10:00:00Z`, canal: 'E-mail', resultado: 'Sem resposta', nota: '' }));
  it('depois do último passo da cadência, para e retoma em 90 dias só com fato novo', () => {
    const a = { ...comCadencia, toques: sem(2) };
    expect(sugerirProximo(a, 'sem', REF)).toEqual({ data: '2027-02-08', texto: TEXTO_ENCERRADA });
  });
  it('sem cadência escrita, para no terceiro toque sem resposta', () => {
    expect(sugerirProximo({ id: 'b', nome: 'B', toques: sem(1) }, 'sem', REF).data).toBe('2026-11-17');
    expect(sugerirProximo({ id: 'b', nome: 'B', toques: sem(2) }, 'sem', REF).texto).toBe(TEXTO_ENCERRADA);
  });
  it('depois de uma resposta a cadência não volta a sugerir passos', () => {
    const a = { ...comCadencia, toques: [...sem(1), { em: '2026-11-03T10:00:00Z', canal: 'E-mail', resultado: 'Respondeu', nota: '' }] };
    expect(passoAtual(a)).toBeNull();
    expect(passoAtual({ ...comCadencia, toques: sem(1) })?.texto).toBe('versão curta');
    expect(estadoCadencia(a)).toBe('respondeu: cadência parada');
    expect(estadoCadencia({ id: 'b', nome: 'B', toques: a.toques })).toBe('');
    expect(passoAtual({ ...comCadencia, toques: [{ em: '2026-11-01', canal: 'E-mail', resultado: 'Enviado' }] })?.texto).toBe('versão curta');
    expect(estadoCadencia({ ...comCadencia, toques: sem(1) })).toBe('toque 2 de 3 da cadência');
  });
  it('quem pediu para sair não recebe "retomar contato"', () => {
    expect(pediuParaSair('x@exemplo.test', REF).texto).toMatch(/x@exemplo.test pediu para não receber e-mails/);
  });
  it('e-mail que voltou troca o próximo passo por achar outro contato, sem contar toque', () => {
    const p = emailVoltou({ ...comCadencia, notas: 'antes' }, 'x@exemplo.test', REF);
    expect(p.proximoToque).toEqual({ data: '2026-11-11', texto: 'O e-mail para x@exemplo.test voltou: achar outro contato antes do próximo toque', canal: '' });
    expect(p.notas).toBe('antes\nE-mail para x@exemplo.test voltou em 10/11/2026');
    expect(p.toques).toBeUndefined();
  });
});
