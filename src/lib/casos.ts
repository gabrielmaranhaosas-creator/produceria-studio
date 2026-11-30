// Casos da casa como prova: a mesma ordem e o mesmo texto no e-mail da Mesa, na abordagem e na proposta.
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
