// Casos da casa como prova: a mesma ordem e o mesmo texto no e-mail da Mesa, na abordagem e na proposta.
import { chave, mesmaEmpresa } from './nomes';
import type { Caso } from './tipos';

const anoDe = (c: Caso) => Number(String(c.ano || '').slice(0, 4)) || 0;

/** Pontos de encaixe: 2 pelo perfil do alvo, 1 por serviço pedido que o caso também tem. */
export function encaixe(c: Caso, perfil = '', servicos = ''): number {
  const s = servicos.toLowerCase();
  return (perfil && (c.perfis || []).includes(perfil) ? 2 : 0) + (c.servicos || []).filter((x) => s.includes(x.toLowerCase().split('/')[0].slice(0, 6))).length;
}

/** Os que encaixam primeiro; depois os que têm resultado registrado e os mais recentes. */
export function ordenarCasos(casos: Caso[], perfil = '', servicos = ''): Caso[] {
  return [...casos].sort((a, b) => encaixe(b, perfil, servicos) - encaixe(a, perfil, servicos)
    || Number(!!b.resultado) - Number(!!a.resultado) || anoDe(b) - anoDe(a) || a.titulo.localeCompare(b.titulo));
}

/** Uma linha por caso: quem, quando, o papel da casa e o resultado, só com o que está registrado. */
export function linhaCaso(c: Caso): string {
  const quem = [c.cliente, c.agencia, c.ano].filter(Boolean).join(', ');
  return `${c.titulo}${quem ? ` (${quem})` : ''}${c.resumo ? `: ${c.resumo.slice(0, 220)}` : ''}${c.resultado ? ` Resultado: ${c.resultado.slice(0, 220)}` : ''}`;
}

/** O resultado é do trabalho inteiro; a casa só pode reivindicar a parte dela. */
export const REGRA_CASO = 'O prêmio ou resultado é do case; o que a PRODUCERIA fez é só o que o caso descreve. Só diga que a PRODUCERIA criou se o caso falar em criação, nunca diga que ela ganhou o prêmio sozinha e não chame o cliente do caso de cliente atual.';

/** O resultado registrado cita prêmio. */
export const premiado = (c: Caso) => /cannes|el ojo|clio|effie|d&ad|\b(ouro|prata|bronze|gran|grand prix|pr[êe]mio)\b/i.test(c.resultado || '');

/** Para a proposta: os 3 que mais encaixam e, além deles, até 2 premiados mais recentes. */
export function casosDaProposta(casos: Caso[], perfil = '', servicos = ''): Caso[] {
  const cabem = ordenarCasos(casos.filter((c) => encaixe(c, perfil, servicos) > 0), perfil, servicos).slice(0, 3);
  const extra = casos.filter((c) => premiado(c) && !cabem.includes(c)).sort((a, b) => anoDe(b) - anoDe(a) || a.titulo.localeCompare(b.titulo));
  return [...cabem, ...extra.slice(0, 2)];
}

/* ───────────────────────── Caso certo por conversa ─────────────────────────
 * Para cada conta, o caso da casa que mais se parece com ela e o porquê, só com o que está registrado:
 * a mesma agência ou o mesmo cliente do caso, o perfil, os serviços e o setor.
 */
export interface ContextoConta { tipo?: 'empresa' | 'agencia' | ''; perfil?: string; servicos?: string; setor?: string; empresas?: string[]; agencias?: string[] }
export interface CasoIndicado { caso: Caso; pontos: number; porque: string[] }

const ROT_PERFIL: Record<string, string> = { independente: 'agência independente', rede: 'agência de rede', inhouse: 'anunciante com time interno', publica: 'conta pública', eua: 'conta dos EUA' };
const semAcento = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Os casos em ordem de encaixe com a conta, cada um com os motivos. Sem motivo nenhum, o caso fica de fora. */
export function indicarCasos(casos: Caso[], ctx: ContextoConta): CasoIndicado[] {
  const servs = semAcento(ctx.servicos || '');
  const setor = semAcento(ctx.setor || '').split(/[^a-z]+/).filter((w) => w.length >= 4);
  const L = casos.map((c) => {
    const porque: string[] = [];
    let pontos = 0;
    const ag = c.agencia && (ctx.agencias || []).find((x) => mesmaEmpresa(x, c.agencia));
    if (ag) { pontos += 3; porque.push(ctx.tipo === 'agencia' ? `feito com a própria ${c.agencia}` : `feito com a ${c.agencia}, que atende a conta`); }
    const cli = c.cliente && (ctx.empresas || []).find((x) => mesmaEmpresa(x, c.cliente));
    if (cli) { pontos += 3; porque.push(ctx.tipo === 'agencia' ? `feito para a ${c.cliente}, conta que a agência atende` : `trabalho anterior para a própria ${c.cliente}`); }
    if (ctx.perfil && (c.perfis || []).includes(ctx.perfil)) { pontos += 2; porque.push(`mesmo perfil: ${ROT_PERFIL[ctx.perfil] || ctx.perfil}`); }
    const comuns = (c.servicos || []).filter((x) => servs && servs.includes(semAcento(x).split('/')[0].slice(0, 6)));
    if (comuns.length) { pontos += comuns.length; porque.push(`${comuns.join(', ')}, como o que a conta pede`); }
    const texto = ' ' + chave([c.titulo, c.resumo, c.cliente].filter(Boolean).join(' ')) + ' ';
    const st = setor.find((w) => texto.includes(' ' + chave(w).slice(0, 6)));
    if (st) { pontos += 1; porque.push(`mesmo setor (${ctx.setor})`); }
    return { caso: c, pontos, porque };
  });
  return L.filter((x) => x.pontos > 0).sort((a, b) => b.pontos - a.pontos
    || Number(!!b.caso.resultado) - Number(!!a.caso.resultado) || anoDe(b.caso) - anoDe(a.caso) || a.caso.titulo.localeCompare(b.caso.titulo));
}

/** O caso indicado em uma linha para a IA: o caso e por que ele, para a mensagem citar só este. */
export const linhaIndicado = (x: CasoIndicado) => `${linhaCaso(x.caso)} [por que este: ${x.porque.join('; ')}]`;
