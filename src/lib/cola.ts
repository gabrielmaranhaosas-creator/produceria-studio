/**
 * Cola de reunião: a ficha enxuta para levar à conversa. Uma tela, cinco blocos: o objetivo da reunião (pela etapa),
 * o contexto em poucas linhas, as perguntas a fazer, as provas (casos indicados com o porquê) e o próximo passo a pedir.
 * Só usa o que a ficha e o alvo já têm: nada é inventado. Sem DOM: a Captação desenha, os testes conferem.
 */
import { SITE } from './comercial';
import type { Ficha } from './ficha';
import type { Alvo } from './tipos';

export interface PerfilCola { nome: string; dor: string; entrada: string }
export interface Cola {
  titulo: string; objetivo: string; contexto: string[]; perguntas: string[]; provas: string[]; oferta: string; pedir: string; historico: string[];
}

const ANTES = ['Mapeado', 'Pesquisado', 'Abordado'];
const corta = (s: string, n = 110) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Objetivo e o pedido do fim da reunião, pela etapa do alvo. */
export function objetivoDaEtapa(etapa = 'Mapeado'): { objetivo: string; pedir: string } {
  if (etapa === 'Cliente') return { objetivo: 'Ampliar a conta: entender o que mais passa por eles e quem mais contrata produção', pedir: 'Pedir apresentação a outra área ou agência da conta, com nome e data' };
  if (etapa === 'Proposta') return { objetivo: 'Fechar a proposta: tirar as dúvidas de preço, prazo e aprovação', pedir: 'Combinar a data de início e quem dá o aceite' };
  if (etapa === 'Conversa') return { objetivo: 'Sair com o escopo de um primeiro job: peças, volume, prazo e quem aprova', pedir: 'Mandar a proposta em até 2 dias úteis e marcar a conversa de retorno' };
  return { objetivo: 'Entender como a produção é feita hoje e sair com um teste pago combinado', pedir: 'Combinar um teste pago (um KV para desdobrar) com data de entrega' };
}

/** A cola a partir da ficha do alvo. `pistas` são as do histórico (aprender com resultados), se houver. */
export function colaDeReuniao(f: Ficha, a: Pick<Alvo, 'nome' | 'status' | 'gatilho' | 'contato'>, perfil?: PerfilCola, pistas: string[] = []): Cola {
  const etapa = a.status || 'Mapeado';
  const { objetivo, pedir } = objetivoDaEtapa(etapa);

  const contexto: string[] = [];
  if (a.contato) contexto.push(`Com quem: ${a.contato}`);
  const porque = (a.gatilho || '').trim() || f.agora[0]?.texto || '';
  if (porque) contexto.push(`Por que agora: ${corta(porque)}`);
  for (const x of f.quem.slice(0, 2)) contexto.push(corta(x.texto));
  if (f.ligacoes[0]) contexto.push(f.ligacoes[0].texto);
  const decide = f.pessoas.find((p) => p.nivel === 'contrata') || f.pessoas[0];
  if (decide && !(a.contato || '').includes(decide.nome)) contexto.push(`Quem decide: ${decide.nome}, ${decide.cargo}${decide.ponte ? ' (ponte com a casa)' : ''}`);
  if (f.historico[0]) contexto.push(`Já falamos: ${corta(f.historico[0].texto)}`);

  const perguntas: string[] = [];
  perguntas.push(f.tipo === 'agencia'
    ? 'Como a produção das contas é feita hoje: estúdio próprio, freelas ou produtora? Onde aperta?'
    : 'Como a produção é feita hoje (finalização, adaptação, retoque): time interno, agência ou fornecedor?');
  if (f.agora[0] && ANTES.includes(etapa)) perguntas.push(`Como isto muda a demanda de produção: ${corta(f.agora[0].texto, 90)}?`);
  if (f.servicos.length) perguntas.push(`Que volume de ${f.servicos.slice(0, 2).join(' e ').toLowerCase()} passa por vocês, e em que picos?`);
  if (perfil && ANTES.includes(etapa)) perguntas.push(`Confirmar a dor típica do perfil: ${perfil.dor.replace(/\.$/, '')}?`);
  if (!f.pessoas.some((p) => p.nivel === 'contrata')) perguntas.push('Quem contrata e aprova produção? Quem mais deveria estar na próxima conversa?');
  if (etapa === 'Cliente' && f.crescer[0]) perguntas.push(`Abrir a porta: ${corta(f.crescer[0].texto, 100)}. Quem cuida disso?`);
  if (etapa === 'Proposta') perguntas.push('O que falta para aprovar: preço, prazo ou quem assina?');
  perguntas.push(etapa === 'Cliente' ? 'O que poderia ter sido melhor nos últimos jobs?' : 'Qual seria um primeiro job pequeno para testar a casa?');

  const provas = f.casos.slice(0, 2).map(({ caso: c, porque: p }) => `${c.titulo}${c.cliente ? ` (${c.cliente}${c.ano ? `, ${c.ano}` : ''})` : ''}: ${p.join('; ')}`);
  if (!provas.length) provas.push(`Sem caso indicado para esta conta: mostrar o portfólio em ${SITE}`);

  return {
    titulo: `Cola de reunião · ${f.nome}`, objetivo, contexto: contexto.slice(0, 5), perguntas: perguntas.slice(0, 6), provas,
    oferta: perfil ? perfil.entrada : '', pedir, historico: pistas.slice(0, 2),
  };
}

/** A cola em texto, para colar no celular ou nas notas da reunião. */
export function textoCola(c: Cola): string {
  const bloco = (t: string, L: string[], n = false) => (L.length ? `${t}\n${L.map((x, i) => `${n ? `${i + 1}.` : '-'} ${x}`).join('\n')}` : '');
  return [
    c.titulo.toUpperCase(),
    `Objetivo: ${c.objetivo}`,
    bloco('Contexto', c.contexto),
    bloco('Perguntar', c.perguntas, true),
    bloco('Provas para citar', c.provas),
    c.oferta ? `Oferta de entrada: ${c.oferta}` : '',
    bloco('O que tem funcionado', c.historico),
    `Antes de sair, pedir: ${c.pedir}`,
    SITE,
  ].filter(Boolean).join('\n\n');
}
