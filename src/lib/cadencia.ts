import { addDias, addUteis, hoje } from './datas';
import { ETAPAS, devido } from './prioridade';
import { dt } from './formato';
import type { Alvo, Etapa, PassoCadencia, Toque } from './tipos';

export type Resultado = 'sem' | 'resp' | 'reun' | 'prop' | 'nao';

export const RESULTADOS: [Resultado, string][] = [
  ['sem', 'Sem resposta'], ['resp', 'Respondeu'], ['reun', 'Reunião marcada'],
  ['prop', 'Pediu proposta'], ['nao', 'Sem interesse agora'],
];

export const CANAIS = ['LinkedIn', 'E-mail', 'Telefone', 'WhatsApp', 'Reunião', 'Outro'];

/** Passos da cadência com o deslocamento em dias ("D+4" → 4). */
export function passos(a: Alvo): (PassoCadencia & { off: number })[] {
  const cad = a.abordagem && Array.isArray(a.abordagem.cadencia) ? a.abordagem.cadencia : [];
  return cad.map((p) => ({ ...p, off: +(String(p.dia || '').match(/\d+/) || [0])[0] }));
}

/** O toque teve resposta (respondeu, reunião, proposta ou sem interesse). "Sem resposta" e "Enviado" não contam. */
export const teveResposta = (t: Toque) => /respond|reuni|proposta|interesse/i.test(t.resultado || '');
/** A conversa começou: algum toque teve resposta. */
export const conversou = (a: Alvo) => (a.toques || []).some(teveResposta);

/** Passo da cadência que vem agora. Depois de qualquer resposta a cadência para: o próximo passo é o combinado na conversa. */
export const passoAtual = (a: Alvo) => (conversou(a) ? null : passos(a)[(a.toques || []).length] || null);

/** Sem cadência escrita, quantos toques sem resposta seguidos encerram a tentativa. */
export const LIMITE_SEM_RESPOSTA = 3;
export const PAUSA_DIAS = 90;
export const TEXTO_ENCERRADA = 'Cadência encerrada sem resposta: parar os toques e retomar só com fato novo (sinal, caso ou pessoa nova)';

/** Toques sem resposta seguidos no fim do histórico. */
export function semRespostaSeguidos(a: Alvo): number {
  const t = a.toques || [];
  let n = 0;
  for (let i = t.length - 1; i >= 0 && !teveResposta(t[i]); i--) n++;
  return n;
}

/** Próximo toque sugerido depois de registrar um contato com o resultado dado. */
export function sugerirProximo(a: Alvo, r: Resultado, referencia = hoje()): { data: string; texto: string } {
  const n = (a.toques || []).length + 1;
  const cad = passos(a);
  const primeiro = (a.toques && a.toques[0] && String(a.toques[0].em).slice(0, 10)) || referencia;
  if (r === 'sem' && cad[n]) {
    let d = addDias(primeiro, cad[n].off);
    if (d <= referencia) d = addUteis(referencia, 1);
    return { data: d, texto: cad[n].texto || '' };
  }
  // cadência terminou (ou, sem cadência, chegou ao limite de toques sem resposta): para de insistir
  if (r === 'sem' && (cad.length ? n >= cad.length : semRespostaSeguidos(a) + 1 >= LIMITE_SEM_RESPOSTA)) return { data: addDias(referencia, PAUSA_DIAS), texto: TEXTO_ENCERRADA };
  if (r === 'sem') return { data: addUteis(referencia, 5), texto: 'Novo toque: relembrar a proposta de 15 minutos' };
  if (r === 'resp') return { data: addUteis(referencia, 2), texto: 'Dar sequência à conversa' };
  if (r === 'reun') return { data: addUteis(referencia, 2), texto: 'Preparar a reunião: casos e tabela' };
  if (r === 'prop') return { data: addUteis(referencia, 1), texto: 'Montar e enviar a proposta (Captação › Proposta)' };
  return { data: addDias(referencia, 90), texto: 'Retomar contato com novidade ou caso novo' };
}

/** Etapa depois do contato. Nunca regride. */
export function etapaDepois(atual: string | undefined, r: Resultado): Etapa {
  const idx = (ETAPAS as readonly string[]).indexOf(atual || 'Mapeado');
  let alvo = Math.max(idx, 2);
  if (r === 'resp' || r === 'reun') alvo = Math.max(idx, 3);
  if (r === 'prop') alvo = Math.max(idx, 4);
  return ETAPAS[alvo] as Etapa;
}

/** Campos a gravar no alvo ao registrar um contato. */
export function registrarContato(
  a: Alvo,
  dados: { canal: string; resultado: Resultado; nota?: string; proxima?: string; oQueFazer?: string },
  agora = new Date().toISOString(),
): Partial<Alvo> {
  const rotulo = RESULTADOS.find((x) => x[0] === dados.resultado)![1];
  const t: Toque = { em: agora, canal: dados.canal, resultado: rotulo, nota: (dados.nota || '').trim() };
  const atual = (a.status || 'Mapeado') as Etapa;
  const nova = etapaDepois(atual, dados.resultado);
  const etapas = { ...(a.etapas || {}) };
  if (!etapas[atual]) etapas[atual] = a.criadoEm || agora;
  if (nova !== atual) etapas[nova] = agora;
  return {
    toques: [...(a.toques || []), t],
    ultimoToque: agora,
    proximoToque: { data: dados.proxima || null, texto: (dados.oQueFazer || '').trim(), canal: '' },
    status: nova,
    etapas,
    prazo: dados.proxima || a.prazo || null,
  };
}

/** Onde o alvo está na cadência, em poucas palavras para a Agenda ('' sem cadência ou já em conversa). */
export function estadoCadencia(a: Alvo): string {
  if (a.proximoToque?.texto === TEXTO_ENCERRADA) return 'cadência encerrada sem resposta';
  const cad = passos(a), n = (a.toques || []).length;
  if (!cad.length) return '';
  if (conversou(a)) return 'respondeu: cadência parada';
  return cad.length && n < cad.length ? `toque ${n + 1} de ${cad.length} da cadência` : '';
}

/** Quem pediu para sair: o endereço fica bloqueado e a conta só volta por outro contato ou canal. */
export function pediuParaSair(para: string, referencia = hoje()): { data: string; texto: string } {
  return { data: addDias(referencia, PAUSA_DIAS), texto: `${para} pediu para não receber e-mails: retomar só por outro contato ou canal` };
}

/** O e-mail voltou: a cadência para até achar outro contato (não conta como toque, ninguém recebeu). */
export function emailVoltou(a: Alvo, para: string, referencia = hoje()): Partial<Alvo> {
  const data = addUteis(referencia, 1);
  return {
    proximoToque: { data, texto: `O e-mail para ${para} voltou: achar outro contato antes do próximo toque`, canal: a.proximoToque?.canal || '' },
    prazo: data,
    notas: [a.notas, `E-mail para ${para} voltou em ${dt(referencia)}`].filter(Boolean).join('\n'),
  };
}

/** O que um alerta comercial traz para a agenda: o fato, o primeiro passo proposto, o prazo e a fonte. */
export interface SinalAlerta { id: string; titulo: string; data?: string; acao?: { primeiroPasso?: string; prazo?: string }; fontes?: { url: string }[] }

/**
 * Campos a gravar no alvo quando um alerta vira próximo passo: o fato passa a ser o "por que agora", o primeiro passo
 * entra na agenda com data (o prazo do alerta, ou 2 dias úteis; se o alvo já tinha um passo antes disso, fica a data
 * mais cedo), o sinal fica anotado com a fonte e o alerta não entra duas vezes. Alvo descartado volta para Mapeado.
 */
export function sinalNaAgenda(a: Alvo, s: SinalAlerta, referencia = hoje()): Partial<Alvo> {
  const sugerida = s.acao?.prazo && s.acao.prazo >= referencia ? s.acao.prazo : addUteis(referencia, 2);
  const atual = devido(a);
  const data = atual && atual >= referencia && atual < sugerida ? atual : sugerida;
  const fonte = s.fontes?.find((f) => /^https?:/.test(f.url))?.url;
  const linha = `Sinal de ${dt(s.data || referencia)}: ${s.titulo}${fonte ? ` (${fonte})` : ''}`;
  const descartado = a.status === 'Descartado' || /descart/i.test(a.triagem || '');
  return {
    gatilho: s.titulo,
    proximoToque: { data, texto: (s.acao?.primeiroPasso || `Usar o sinal: ${s.titulo}`).trim(), canal: a.proximoToque?.canal || '' },
    prazo: data,
    notas: [a.notas, linha].filter(Boolean).join('\n'),
    sinais: [...new Set([...(a.sinais || []), s.id])],
    ...(descartado ? { status: 'Mapeado', triagem: '', motivoDescarte: '' } : {}),
  };
}
