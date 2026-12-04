/**
 * Aprender com resultados: cruza o que já aconteceu nos alvos (respostas, reuniões, propostas, clientes) com a origem,
 * o sinal, o perfil e o canal, para a Captação dizer o que tem convertido. Só conta o que foi registrado: nada de
 * estimativa. Grupo com poucos alvos não vira recomendação. Sem DOM: a Agenda e a Captação desenham, os testes conferem.
 */
import { ETAPAS } from './prioridade';
import { teveResposta } from './cadencia';
import type { Alvo } from './tipos';

/** Mínimo de alvos abordados num grupo para ele virar leitura. */
export const MINIMO_GRUPO = 3;

const ROT_PERFIL: Record<string, string> = { independente: 'Agência independente', rede: 'Agência de rede', inhouse: 'Anunciante com time interno', publica: 'Conta pública', eua: 'Mercado dos EUA' };
const etapa = (a: Alvo) => (ETAPAS as readonly string[]).indexOf(a.status || 'Mapeado');

/** O alvo já foi abordado: tem toque registrado ou passou de Abordado. */
export const abordado = (a: Alvo) => (a.toques || []).length > 0 || etapa(a) >= 2;
/** Respondeu: algum toque com resposta ou chegou a Conversa. */
export const respondeu = (a: Alvo) => (a.toques || []).some(teveResposta) || etapa(a) >= 3;
/** Avançou: reunião marcada, proposta ou cliente. */
export const avancou = (a: Alvo) => (a.toques || []).some((t) => /reuni|proposta/i.test(t.resultado || '')) || etapa(a) >= 4;

export interface Grupo { rotulo: string; abordados: number; respostas: number; avancos: number; taxa: number; taxaAvanco: number }
export interface Leitura { dimensao: string; grupos: Grupo[] }

function agrupar(L: Alvo[], chave: (a: Alvo) => string): Grupo[] {
  const g = new Map<string, Alvo[]>();
  for (const a of L) { const k = chave(a); g.set(k, [...(g.get(k) || []), a]); }
  return [...g].map(([rotulo, X]) => {
    const r = X.filter(respondeu).length, v = X.filter(avancou).length;
    return { rotulo, abordados: X.length, respostas: r, avancos: v, taxa: Math.round((100 * r) / X.length), taxaAvanco: Math.round((100 * v) / X.length) };
  }).sort((x, y) => y.taxa - x.taxa || y.abordados - x.abordados);
}

/** Canal do primeiro toque: por onde a conversa foi aberta. */
export const canalDeAbertura = (a: Alvo) => (a.toques || [])[0]?.canal || 'Sem registro';
/** Com sinal: o alvo tinha um "por que agora" (gatilho escrito ou alerta levado à agenda). */
export const comSinal = (a: Alvo) => ((a.sinais || []).length || (a.gatilho || '').trim() ? 'Com sinal (por que agora)' : 'Sem sinal');

/** As leituras por dimensão, só com alvos abordados. */
export function leituras(alvos: Alvo[]): Leitura[] {
  const L = alvos.filter(abordado);
  return [
    { dimensao: 'Origem', grupos: agrupar(L, (a) => a.origem || 'Sem origem') },
    { dimensao: 'Sinal', grupos: agrupar(L, comSinal) },
    { dimensao: 'Perfil', grupos: agrupar(L, (a) => ROT_PERFIL[a.perfil || ''] || 'Sem perfil') },
    { dimensao: 'Canal de abertura', grupos: agrupar(L, canalDeAbertura) },
  ];
}

const pct = (g: Grupo) => `${g.taxa}% (${g.respostas} de ${g.abordados})`;

/**
 * O que tem convertido, em frases curtas: em cada dimensão, o grupo com mais resposta contra o resto,
 * só quando os dois lados têm o mínimo de alvos e a diferença passa de 10 pontos.
 */
export function oQueConverte(alvos: Alvo[]): string[] {
  const out: string[] = [];
  for (const { dimensao, grupos } of leituras(alvos)) {
    const ok = grupos.filter((g) => g.abordados >= MINIMO_GRUPO && g.rotulo !== 'Sem registro');
    if (ok.length < 2) continue;
    const [melhor] = ok, resto = ok.slice(1);
    const r = resto.reduce((s, g) => s + g.respostas, 0), n = resto.reduce((s, g) => s + g.abordados, 0);
    const taxaResto = Math.round((100 * r) / n);
    if (melhor.taxa - taxaResto <= 10) continue;
    out.push(`${dimensao}: ${melhor.rotulo} responde ${pct(melhor)}, contra ${taxaResto}% (${r} de ${n}) ${resto.length === 1 ? `em ${resto[0].rotulo}` : 'no resto'}`);
  }
  return out;
}

/** Quanto falta para a leitura começar: abordados no total e o mínimo por grupo. */
export function situacaoDaLeitura(alvos: Alvo[]): string {
  const n = alvos.filter(abordado).length;
  if (n < 2 * MINIMO_GRUPO) return `Ainda poucos alvos abordados (${n}). A leitura começa quando dois grupos tiverem ${MINIMO_GRUPO} alvos cada.`;
  return '';
}

/** Para a ficha de um alvo: o que o histórico diz sobre alvos parecidos com ele (mesma origem, mesmo perfil, sinal) e o melhor canal. */
export function pistasParaAlvo(alvo: Alvo, alvos: Alvo[]): string[] {
  const outros = alvos.filter((a) => a.id !== alvo.id);
  const out: string[] = [];
  const ls = leituras(outros);
  const achar = (dim: string, rotulo: string) => ls.find((l) => l.dimensao === dim)?.grupos.find((g) => g.rotulo === rotulo && g.abordados >= MINIMO_GRUPO);
  const o = achar('Origem', alvo.origem || 'Sem origem');
  if (o && alvo.origem) out.push(`Alvos vindos de ${o.rotulo} respondem ${pct(o)}`);
  const p = achar('Perfil', ROT_PERFIL[alvo.perfil || ''] || '');
  if (p) out.push(`${p.rotulo}: ${pct(p)} respondem`);
  const s = ls.find((l) => l.dimensao === 'Sinal')?.grupos.filter((g) => g.abordados >= MINIMO_GRUPO) || [];
  const com = s.find((g) => g.rotulo.startsWith('Com')), sem = s.find((g) => g.rotulo === 'Sem sinal');
  if (com && sem && com.taxa > sem.taxa && comSinal(alvo) === 'Sem sinal') out.push(`Com um "por que agora" a resposta sobe de ${sem.taxa}% para ${com.taxa}%: vale achar um sinal antes do primeiro toque`);
  const c = (ls.find((l) => l.dimensao === 'Canal de abertura')?.grupos || []).filter((g) => g.abordados >= MINIMO_GRUPO && g.rotulo !== 'Sem registro');
  if (c.length >= 2 && c[0].taxa > c[1].taxa) out.push(`Melhor canal para abrir: ${c[0].rotulo}, ${pct(c[0])}`);
  return out;
}
