import { describe, expect, it } from 'vitest';
import { ENTRADA, LINHA_DO_SERVICO, linhaDe, rascunhoProposta } from '../src/lib/proposta-rapida';
import { SERVICOS } from '../src/lib/servicos';

describe('proposta em 2 minutos', () => {
  it('toda linha usada existe na tabela da casa', () => {
    const ids = [...Object.values(LINHA_DO_SERVICO), ...Object.values(ENTRADA).flatMap((e) => e.linhas)];
    for (const id of ids) expect(SERVICOS.some((s) => s.id === id), `linha ${id}`).toBe(true);
  });
  it('acha a linha pelo serviço escrito livremente', () => {
    expect(linhaDe('Retoque')).toBe(539);
    expect(linhaDe('retoque de embalagem')).toBe(539);
    expect(linhaDe('arte-finalização')).toBe(528);
    expect(linhaDe('Adaptação')).toBe(257);
    expect(linhaDe('OOH/DOOH')).toBe(367);
    expect(linhaDe('consultoria')).toBeUndefined();
  });
  it('o pacote de entrada do perfil é essencial; o que a conta pede entra como opcional, sem repetir linha', () => {
    const L = rascunhoProposta('independente', [{ tipo: 'retoque', porque: 'a conta pede retoque' }, { tipo: 'Adaptação', porque: 'como no caso X' }]);
    expect(L.map((x) => [x.servico.id, x.opcional])).toEqual([[348, false], [257, false], [539, true]]);
    expect(L[0].porque).toBe('entrada do perfil: desdobramento de um KV como teste pago');
    expect(L[2].porque).toBe('a conta pede retoque');
  });
  it('sem perfil conhecido, a base é a adaptação de KV', () => {
    expect(rascunhoProposta('', []).map((x) => x.servico.id)).toEqual([257]);
  });
});
