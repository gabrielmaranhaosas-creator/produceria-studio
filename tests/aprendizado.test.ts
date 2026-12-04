import { describe, expect, it } from 'vitest';
import { leituras, oQueConverte, pistasParaAlvo, situacaoDaLeitura } from '../src/lib/aprendizado';
import type { Alvo } from '../src/lib/tipos';

const t = (canal: string, resultado: string) => ({ em: '2026-11-10T10:00:00Z', canal, resultado });
let n = 0;
const alvo = (x: Partial<Alvo>): Alvo => ({ id: `a${++n}`, nome: `Conta ${n}`, ...x });
const base: Alvo[] = [
  // com sinal, LinkedIn: 3 de 3 respondem
  alvo({ origem: 'Alertas', gatilho: 'troca de agência', perfil: 'inhouse', toques: [t('LinkedIn', 'Respondeu')] }),
  alvo({ origem: 'Alertas', sinais: ['al-1'], perfil: 'inhouse', toques: [t('LinkedIn', 'Reunião marcada')], status: 'Conversa' }),
  alvo({ origem: 'Alertas', gatilho: 'campanha nova', perfil: 'rede', toques: [t('LinkedIn', 'Sem resposta'), t('E-mail', 'Pediu proposta')], status: 'Proposta' }),
  // sem sinal, e-mail: 0 de 3
  alvo({ origem: 'Big Data', perfil: 'rede', toques: [t('E-mail', 'Sem resposta')] }),
  alvo({ origem: 'Big Data', perfil: 'rede', toques: [t('E-mail', 'Sem resposta')] }),
  alvo({ origem: 'Big Data', perfil: 'inhouse', toques: [t('E-mail', 'Sem resposta'), t('E-mail', 'Sem resposta')] }),
  // nunca abordado: fica de fora
  alvo({ origem: 'Big Data', perfil: 'rede' }),
];

describe('aprender com resultados', () => {
  it('só entram alvos abordados, e cada grupo traz resposta e avanço', () => {
    const o = leituras(base).find((l) => l.dimensao === 'Origem')!;
    expect(o.grupos).toEqual([
      { rotulo: 'Alertas', abordados: 3, respostas: 3, avancos: 2, taxa: 100, taxaAvanco: 67 },
      { rotulo: 'Big Data', abordados: 3, respostas: 0, avancos: 0, taxa: 0, taxaAvanco: 0 },
    ]);
  });
  it('diz o que converte, com números, só quando os grupos têm o mínimo', () => {
    const L = oQueConverte(base);
    expect(L).toContain('Origem: Alertas responde 100% (3 de 3), contra 0% (0 de 3) em Big Data');
    expect(L).toContain('Sinal: Com sinal (por que agora) responde 100% (3 de 3), contra 0% (0 de 3) em Sem sinal');
    expect(L).toContain('Canal de abertura: LinkedIn responde 100% (3 de 3), contra 0% (0 de 3) em E-mail');
    expect(L).toContain('Perfil: Anunciante com time interno responde 67% (2 de 3), contra 33% (1 de 3) em Agência de rede');
  });
  it('com poucos abordados, avisa em vez de concluir', () => {
    expect(oQueConverte(base.slice(0, 2))).toEqual([]);
    expect(situacaoDaLeitura(base.slice(0, 2))).toMatch(/Ainda poucos alvos abordados \(2\)/);
    expect(situacaoDaLeitura(base)).toBe('');
  });
  it('na ficha, o alvo sem sinal recebe a pista do sinal e do canal', () => {
    const novo = alvo({ origem: 'Big Data', perfil: 'rede' });
    expect(pistasParaAlvo(novo, base)).toEqual([
      'Alvos vindos de Big Data respondem 0% (0 de 3)',
      'Agência de rede: 33% (1 de 3) respondem',
      'Com um "por que agora" a resposta sobe de 0% para 100%: vale achar um sinal antes do primeiro toque',
      'Melhor canal para abrir: LinkedIn, 100% (3 de 3)',
    ]);
  });
});
