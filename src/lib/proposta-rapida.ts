/**
 * Proposta em 2 minutos: o rascunho de itens que a Captação monta num clique, só com linhas da tabela da casa.
 * Entra o pacote de entrada do perfil (o que a casa oferece primeiro para aquele tipo de conta) e, como opcionais,
 * os serviços que a conta pede (radar do Big Data) e os do caso indicado. Quantidades começam em 1: quem ajusta
 * ao pedido é a equipe. Sem DOM: a Captação desenha, os testes conferem.
 */
import { SERVICOS, type Servico } from './servicos';

/** Tipo de serviço (como nos Casos e no radar) → linha da tabela. */
export const LINHA_DO_SERVICO: Record<string, number> = {
  'arte-final': 528, retoque: 539, 'adaptação': 257, adaptacao: 257, motion: 533, 'edição': 531, edicao: 531,
  html: 537, desenvolvimento: 537, 'produção gráfica': 536, 'producao grafica': 536, 'ooh/dooh': 367, ooh: 367, dooh: 367,
  'revisão': 540, revisao: 540, 'direção de arte': 530, 'direcao de arte': 530, 'finalização': 348, finalizacao: 348,
};

/** Pacote de entrada por perfil, como na oferta de entrada da Captação. */
export const ENTRADA: Record<string, { linhas: number[]; porque: string }> = {
  independente: { linhas: [348, 257], porque: 'desdobramento de um KV como teste pago' },
  inhouse: { linhas: [348, 257, 528], porque: 'finalização e adaptação como extensão do time interno' },
  rede: { linhas: [257, 540], porque: 'adaptações locais com revisão de padrão de marca' },
  publica: { linhas: [348, 257], porque: 'produção de peças para a agência da conta pública' },
  eua: { linhas: [528, 539], porque: 'finalização e retoque remotos' },
};

export interface LinhaRascunho { servico: Servico; opcional: boolean; porque: string }

const sem = (x: string) => x.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** Linha da tabela para um serviço escrito livremente ("retoque de embalagem", "Arte-final", "DOOH"). */
export function linhaDe(tipo: string): number | undefined {
  const t = sem(tipo);
  if (LINHA_DO_SERVICO[t] != null) return LINHA_DO_SERVICO[t];
  const k = Object.keys(LINHA_DO_SERVICO).map(sem).find((x) => t.includes(x.split('/')[0].replace(/-/g, ' ').slice(0, 7)) || t.includes(x.split('/')[0].slice(0, 7)));
  return k ? LINHA_DO_SERVICO[k] : undefined;
}

/** Os itens do rascunho, sem repetir linha da tabela. Sem perfil conhecido, entra a adaptação de KV como base. */
export function rascunhoProposta(perfil = '', pedidos: { tipo: string; porque: string }[] = []): LinhaRascunho[] {
  const out: LinhaRascunho[] = [];
  const por = (id: number | undefined, opcional: boolean, porque: string) => {
    const s = id == null ? undefined : SERVICOS.find((x) => x.id === id);
    if (s && !out.some((x) => x.servico.id === s.id)) out.push({ servico: s, opcional, porque });
  };
  const e = ENTRADA[perfil];
  for (const id of e ? e.linhas : [257]) por(id, false, e ? `entrada do perfil: ${e.porque}` : 'entrada: adaptação de KV');
  for (const p of pedidos) por(linhaDe(p.tipo), true, p.porque);
  return out;
}
