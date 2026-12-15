/**
 * Ficha de abordagem: tudo o que o Studio já sabe de uma conta, junto e com fonte, para ler antes do contato.
 * Junta o Big Data (setor, agências, pessoas, sinais do radar), os contratos públicos do mapa de vencedores,
 * os contatos publicados, os e-mails que já saíram da Mesa e os casos da casa que mais encaixam.
 * Sem DOM: a Captação desenha, os testes conferem. Nada é inventado: cada fato vem de um registro.
 */
import { chave, mesmaEmpresa } from './nomes';
import { nivelDe, NIVEIS, type Grafo, type NoAgencia, type NoEmpresa, type PessoaMapa, type Nivel } from './grafo';
import { indicarCasos, type CasoIndicado } from './casos';
import { SITE, type ContatoOrg, type Disparo, type EmailPub } from './comercial';
import type { Caso } from './tipos';

export interface Fato { texto: string; fonte?: string; data?: string }
/** Uma porta de expansão: o fato, a conta ou pessoa por trás dele (para a Captação marcar quem já está lá). */
export interface Porta extends Fato { tipo: 'conta' | 'agencia' | 'pessoa'; nome: string }
export interface PessoaFicha { nome: string; cargo: string; nivel: Nivel; linkedin?: string; fonte?: string; ponte?: string }
export interface ContratoFicha { orgao: string; objeto: string; valor?: number | null; fim?: string; link?: string }
export interface Ficha {
  nome: string; tipo: 'empresa' | 'agencia' | '';
  quem: Fato[]; ligacoes: Fato[]; pessoas: PessoaFicha[]; publico: Fato[];
  contato: { emails: EmailPub[]; linkedin?: string; site?: string };
  historico: Fato[]; casos: CasoIndicado[]; agora: Fato[]; faltam: string[];
  /** serviços que a conta pede, pelo radar do Big Data */
  servicos: string[];
  /** só para quem já é cliente: onde crescer dentro da conta (outras contas, outras agências, pessoas) */
  crescer: Porta[];
}
export interface DadosFicha {
  grafo: Grafo; contatos?: ContatoOrg[]; disparos?: Disparo[]; casos?: Caso[]; contratos?: (ContratoFicha & { fornecedor: string })[];
  perfil?: string; hoje: string;
  /** a conta já é cliente: a ficha traz onde crescer */
  cliente?: boolean;
}

/** Janela do "por que agora": sinais dos últimos 120 dias. */
export const JANELA_AGORA = 120;
const dias = (de: string, ate: string) => (Date.parse(ate.slice(0, 10)) - Date.parse(de.slice(0, 10))) / 864e5;
const dt = (s?: string) => (s ? s.slice(0, 10).split('-').reverse().join('/') : '');
const ORDEM_NIVEL: Record<Nivel, number> = { contrata: 0, aprova: 1, lidera: 2 };
const ROT_NIVEL = Object.fromEntries(NIVEIS.map(([n, t]) => [n, t])) as Record<Nivel, string>;
const brk = (n: number) => (n >= 1e6 ? `R$ ${(n / 1e6).toFixed(1).replace('.', ',')} mi` : n >= 1e3 ? `R$ ${Math.round(n / 1e3)} mil` : `R$ ${Math.round(n)}`);

function acharNo<T extends { k: string; nome: string }>(L: T[], nome: string): T | undefined {
  const k = chave(nome);
  return L.find((x) => x.k === k) || L.find((x) => mesmaEmpresa(x.nome, nome));
}

/** A ficha da conta pelo nome do alvo. Conta sem registro nenhum volta só com as lacunas. */
export function montarFicha(nome: string, d: DadosFicha): Ficha {
  const e: NoEmpresa | undefined = acharNo(d.grafo.empresas, nome);
  const a: NoAgencia | undefined = e ? undefined : acharNo(d.grafo.agencias, nome);
  const no = e || a;
  const f: Ficha = { nome: no?.nome || nome, tipo: e ? 'empresa' : a ? 'agencia' : '', quem: [], ligacoes: [], pessoas: [], publico: [], contato: { emails: [] }, historico: [], casos: [], agora: [], faltam: [], servicos: e?.radar?.servicos || [], crescer: [] };
  const recente = (data?: string) => !!data && /^\d{4}-\d{2}/.test(data) && dias(data, d.hoje) >= 0 && dias(data, d.hoje) <= JANELA_AGORA;

  // quem é
  if (e) {
    if (e.setor) f.quem.push({ texto: `Setor: ${e.setor}` });
    if (e.grupo) f.quem.push({ texto: `Grupo: ${e.grupo}` });
    if (e.ranking) f.quem.push({ texto: `${e.ranking}º no ranking de anunciantes`, fonte: e.investimento?.fonte });
    else if (e.investimento?.valor) f.quem.push({ texto: `Investimento publicado: ${typeof e.investimento.valor === 'number' ? brk(e.investimento.valor) : String(e.investimento.valor)} (${e.investimento.ano})`, fonte: e.investimento.fonte });
    if (e.radar?.porque) f.quem.push({ texto: `Por que interessa à casa: ${e.radar.porque}` });
    for (const s of e.radar?.sinais || []) if (recente(s.data)) f.agora.push({ texto: s.texto, fonte: s.fonte, data: s.data });
  } else if (a) {
    f.quem.push({ texto: `Agência${a.perfil ? ` ${a.perfil === 'rede' ? 'de rede' : a.perfil}` : ''}${a.uf ? ` · ${a.uf}` : ''}` });
    if (a.grupo) f.quem.push({ texto: `Grupo: ${a.grupo}` });
  }
  if (no?.nota) f.quem.push({ texto: no.nota, fonte: no.fontes.find((u) => /^https?:/.test(u)) });

  // quem atende quem: mais recentes primeiro
  const lig = [...(no?.ligacoes || [])].sort((x, y) => (y.data || '').localeCompare(x.data || ''));
  for (const l of lig.slice(0, 6)) {
    const outro = e ? l.agencia : l.empresa, disc = l.disciplina ? ` (${l.disciplina})` : '';
    f.ligacoes.push({ texto: e ? `Atendida por ${outro}${disc}` : `Atende ${outro}${disc}`, fonte: l.fonte, data: l.data });
  }
  for (const l of lig) if (recente(l.data) && !/perd|sa[ií]|encerr|romp|deix/i.test(l.tipo || '')) {
    f.agora.push({ texto: e ? `Mudou de agência: ${l.agencia} assumiu${l.disciplina ? ` ${l.disciplina}` : ' a conta'}` : `Ganhou a conta ${l.empresa}${l.disciplina ? ` (${l.disciplina})` : ''}`, fonte: l.fonte, data: l.data });
  }

  // quem decide: quem contrata produção primeiro
  const pes = [...(no?.pessoas || [])] as (PessoaMapa & { conexao?: string })[];
  f.pessoas = pes.map((p) => ({ nome: p.nome, cargo: p.cargo, nivel: nivelDe(p), linkedin: p.linkedin, fonte: p.fonte, ponte: /produceria/i.test(p.conexao || '') ? p.conexao : undefined }))
    .sort((x, y) => Number(!!y.ponte) - Number(!!x.ponte) || ORDEM_NIVEL[x.nivel] - ORDEM_NIVEL[y.nivel] || x.nome.localeCompare(y.nome, 'pt-BR')).slice(0, 6);
  for (const p of pes) if (recente(p.data)) f.agora.push({ texto: `${p.nome} chegou como ${p.cargo}`, fonte: p.fonte, data: p.data });

  // contas públicas: contratos do PNCP em que a conta é a fornecedora
  const ctr = (d.contratos || []).filter((c) => c.fornecedor && mesmaEmpresa(c.fornecedor, nome));
  if (ctr.length) {
    const vig = ctr.filter((c) => !c.fim || c.fim >= d.hoje), total = vig.reduce((t, c) => t + (c.valor || 0), 0);
    const orgaos = [...new Set(ctr.map((c) => c.orgao))];
    f.publico.push({ texto: `${ctr.length} contrato(s) público(s), ${vig.length} vigente(s)${total ? ` somando ${brk(total)}` : ''} · ${orgaos.slice(0, 3).join(', ')}${orgaos.length > 3 ? ` e mais ${orgaos.length - 3}` : ''}`, fonte: ctr.find((c) => c.link)?.link });
    const fim = vig.filter((c) => c.fim && dias(d.hoje, c.fim) <= 90).sort((x, y) => String(x.fim).localeCompare(String(y.fim)))[0];
    if (fim) f.agora.push({ texto: `Contrato com ${fim.orgao} vence em ${dt(fim.fim)}: a próxima disputa já está no horizonte`, fonte: fim.link });
  }

  // contato publicado
  const c = (d.contatos || []).find((x) => chave(x.nome) === chave(nome)) || (d.contatos || []).find((x) => mesmaEmpresa(x.nome, nome));
  f.contato = { emails: (c?.emails || []).filter((x) => x.tipo !== 'imprensa/marketing').slice(0, 3), linkedin: c?.linkedin || no?.linkedin || undefined, site: c?.site || no?.site || undefined };

  // o que já saiu da Mesa
  const disp = (d.disparos || []).filter((x) => mesmaEmpresa(x.org || x.nome || '', nome)).sort((x, y) => y.em.localeCompare(x.em));
  for (const x of disp.slice(0, 3)) f.historico.push({ texto: `${x.modo === 'rascunho' ? 'Rascunho' : 'E-mail'} para ${x.nome}: "${x.assunto}"${x.situacao && x.situacao !== x.modo ? ` · ${x.situacao}` : ''}`, data: x.em });

  // provas: os dois casos que mais se parecem com a conta, cada um com o porquê
  f.casos = indicarCasos(d.casos || [], {
    tipo: f.tipo, perfil: d.perfil, setor: e?.setor, servicos: (e?.radar?.servicos || []).join(' '),
    empresas: e ? [e.nome] : (a?.ligacoes || []).map((l) => l.empresa),
    agencias: e ? (e.ligacoes || []).map((l) => l.agencia) : a ? [a.nome] : [],
  }).slice(0, 2);

  // expansão da carteira: só para quem já é cliente, com as portas mais recentes primeiro
  if (d.cliente && no) {
    const novas = lig.filter((l) => !/perd|sa[ií]|encerr|romp|deix/i.test(l.tipo || ''));
    const vistos = new Set<string>();
    for (const l of novas) {
      const outro = e ? l.agencia : l.empresa;
      if (!outro || vistos.has(chave(outro))) continue;
      vistos.add(chave(outro));
      const quando = l.data && !recente(l.data) ? ' (registro antigo: conferir se segue)' : '';
      f.crescer.push(e
        ? { tipo: 'agencia', nome: outro, texto: `${outro} também atende a marca${l.disciplina ? ` em ${l.disciplina}` : ''}${quando}: entrar pela agência`, fonte: l.fonte, data: l.data }
        : { tipo: 'conta', nome: outro, texto: `Atende ${outro}${l.disciplina ? ` (${l.disciplina})` : ''}${quando}: levar a produção desta conta também`, fonte: l.fonte, data: l.data });
    }
    for (const p of pes) {
      const nivel = nivelDe(p);
      if (recente(p.data)) f.crescer.push({ tipo: 'pessoa', nome: p.nome, texto: `${p.nome} chegou como ${p.cargo}: apresentar a casa`, fonte: p.fonte, data: p.data });
      else if (nivel === 'contrata') f.crescer.push({ tipo: 'pessoa', nome: p.nome, texto: `${p.nome}, ${p.cargo}, contrata produção: manter perto`, fonte: p.fonte });
    }
    f.crescer.sort((x, y) => (y.data || '').localeCompare(x.data || ''));
    f.crescer = f.crescer.slice(0, 8);
  }

  f.agora.sort((x, y) => (y.data || '').localeCompare(x.data || ''));
  f.agora = f.agora.slice(0, 4);

  // o que falta para abordar bem
  if (!no) f.faltam.push('A conta não está no Big Data: cadastre setor e agência para a ficha ganhar contexto.');
  if (!f.pessoas.some((p) => p.nivel === 'contrata')) f.faltam.push('Ninguém que contrata produção (produção, RTV, art buyer, finalização) mapeado.');
  if (!f.contato.emails.length && !f.contato.linkedin && !f.pessoas.some((p) => p.linkedin)) f.faltam.push('Sem contato publicado: nem e-mail, nem LinkedIn.');
  if (!f.agora.length) f.faltam.push(`Nenhum sinal nos últimos ${JANELA_AGORA} dias: o porquê de agora precisa vir da pesquisa.`);
  return f;
}

/** O porquê de agora em uma linha, pronto para o campo do alvo. */
export const porqueAgora = (f: Ficha) => (f.agora[0] ? `${f.agora[0].texto}${f.agora[0].data ? ` (${dt(f.agora[0].data)})` : ''}` : '');

/** A ficha em texto corrido: a cola de reunião e o contexto que a IA recebe. Só fatos com registro. */
export function textoFicha(f: Ficha): string {
  const fonte = (x: Fato) => `${x.data ? ` (${dt(x.data)})` : ''}${x.fonte ? ` [fonte: ${x.fonte}]` : ''}`;
  const bloco = (t: string, L: string[]) => (L.length ? `${t}\n${L.map((x) => `- ${x}`).join('\n')}` : '');
  return [
    `FICHA · ${f.nome}`,
    bloco('Quem é', f.quem.map((x) => x.texto + fonte(x))),
    bloco('Por que agora', f.agora.map((x) => x.texto + fonte(x))),
    bloco(f.tipo === 'agencia' ? 'Contas que atende' : 'Agências', f.ligacoes.map((x) => x.texto + fonte(x))),
    bloco('Quem decide', f.pessoas.map((p) => `${p.nome}, ${p.cargo} (${ROT_NIVEL[p.nivel].toLowerCase()})${p.ponte ? ` · ponte: ${p.ponte}` : ''}${p.linkedin ? ` · ${p.linkedin}` : ''}`)),
    bloco('Contas públicas', f.publico.map((x) => x.texto + fonte(x))),
    bloco('Contato', [...f.contato.emails.map((x) => `${x.email} (${x.tipo})`), f.contato.linkedin ? `LinkedIn: ${f.contato.linkedin}` : '', f.contato.site ? `Site: ${f.contato.site}` : ''].filter(Boolean)),
    bloco('Já falamos', f.historico.map((x) => x.texto + fonte(x))),
    bloco('Onde crescer na conta', f.crescer.map((x) => x.texto + fonte(x))),
    bloco('Casos para levar', f.casos.map(({ caso: c, porque }) => `${c.titulo}${c.cliente ? ` (${c.cliente}${c.ano ? `, ${c.ano}` : ''})` : ''}${c.url ? ` · ${c.url}` : ''} · por que este: ${porque.join('; ')}`)),
    bloco('Falta', f.faltam),
    SITE,
  ].filter(Boolean).join('\n\n');
}
