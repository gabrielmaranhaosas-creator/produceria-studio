// Lê a fotografia do banco do Studio que vai para a consulta, sem tocar no Postgres.
// Aceita o arquivo de Gestão › Ajustes › "Exportar todos os dados" ou a pasta gravada pelo ArtifactData (out_dir).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Coleções que a consulta mostra. Contatos, conversas, lixeira e demais ficam de fora.
export const COLECOES = ['alvos', 'b2g', 'habilitacao', 'pca', 'pipeline', 'linhas', 'swot', 'tows', 'frentes', 'ofertas',
  'casos', 'contas', 'central', 'agenda', 'biblioteca', 'fichas', 'cotacoes', 'config', 'notificacoes', 'noticias', 'movimentos',
  'contratos_novos', 'cerebro', 'testes_plugins', 'alertas', 'mapa_pessoas', 'mapa_empresas', 'mapa_agencias', 'mapa_cenario'];

const diaLocal = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);

/** Arquivo exportado → { em, colecoes: { nome: [{ id, dados }] } }. Arquivo incompleto é recusado inteiro. */
export function lerExportacao(texto, modificado) {
  const e = JSON.parse(texto);
  if (e?.meta?.formato !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(e.meta.data || '') || !e.colecoes) throw new Error('não é uma exportação completa do Studio');
  const colecoes = {};
  for (const c of COLECOES) {
    const docs = e.colecoes[c];
    if (!docs) throw new Error(`a exportação não tem a coleção ${c}`);
    // Aqui a chave é o id e o valor é o documento: nada a desembrulhar, mesmo que ele tenha um campo "data".
    colecoes[c] = Object.entries(docs).map(([id, dados]) => ({ id, dados }));
    if (colecoes[c].length !== e.meta.contagem?.[c]) throw new Error(`a contagem de ${c} não confere`);
  }
  // A hora do arquivo só vale se for do dia da exportação (uma cópia feita depois muda a hora).
  const em = modificado && diaLocal(modificado) === e.meta.data ? modificado : new Date(`${e.meta.data}T12:00:00-03:00`);
  return { em: em.toISOString(), colecoes };
}

/** PASTA/<coleção>/<id>.json, com o documento puro ou o envelope { id, data, version }. */
function lerPasta(pasta) {
  const colecoes = {};
  for (const col of readdirSync(pasta)) {
    const dir = join(pasta, col);
    if (!statSync(dir).isDirectory() || !COLECOES.includes(col)) continue;
    colecoes[col] = readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('.')).map((f) => {
      const d = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      // Notícias e movimentos têm um campo "data" (a data do fato), que não pode ser confundido com o envelope.
      const envelope = d && typeof d.data === 'object' && d.data !== null && !Array.isArray(d.data)
        && Object.keys(d).every((k) => k === 'id' || k === 'data' || k === 'version');
      return { id: (envelope ? d.id : null) ?? f.slice(0, -5), dados: envelope ? d.data : d };
    });
  }
  return { em: new Date().toISOString(), colecoes };
}

export function lerFotografia(origem) {
  const s = statSync(origem);
  return s.isDirectory() ? lerPasta(origem) : lerExportacao(readFileSync(origem, 'utf8'), s.mtime);
}

/** O que fazer com a fotografia, dado o que a consulta já tem: carregar, pular (não é mais nova) ou recusar. */
export function decidir(foto, atual) {
  if (atual.em && foto.em <= atual.em) return { acao: 'pular' };
  const n = foto.colecoes.b2g?.length ?? 0;
  if (!n || n * 2 < (atual.b2g || 0)) return { acao: 'recusar', motivo: `b2g veio com ${n} documentos e a consulta tem ${atual.b2g || 0}` };
  return { acao: 'carregar' };
}
