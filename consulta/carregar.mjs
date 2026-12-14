// Carrega a fotografia do banco do Studio no Postgres da consulta (Neon).
// Uso: DATABASE_URL=... node consulta/carregar.mjs ORIGEM [vencedores.json mercado.json]
// ORIGEM: studio-exportacao-AAAA-MM-DD.json (Ajustes › "Exportar todos os dados") ou a pasta do ArtifactData (out_dir).
// Tudo entra numa transação só: quem abre a consulta vê a fotografia antiga ou a nova, nunca uma mistura.
// Fotografia que não é mais nova que a da consulta é pulada; com licitações de menos, é recusada.
import { readFileSync, existsSync } from 'node:fs';
import { basename } from 'node:path';
import pg from 'pg';
import { lerFotografia, decidir } from './fotografia.mjs';

const [origem, ...arquivos] = process.argv.slice(2);
if (!origem || !process.env.DATABASE_URL) { console.error('Uso: DATABASE_URL=... node consulta/carregar.mjs ORIGEM [arquivos.json]'); process.exit(1); }
const foto = lerFotografia(origem);

const cli = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: true } });
await cli.connect();
try {
  await cli.query(`create table if not exists docs (colecao text not null, id text not null, dados jsonb not null, primary key (colecao, id));
    create table if not exists arquivos (nome text primary key, conteudo jsonb not null, atualizado timestamptz not null default now());
    create table if not exists meta (chave text primary key, valor text not null);`);
  const atual = {
    em: (await cli.query("select valor from meta where chave = 'atualizadoEm'")).rows[0]?.valor,
    b2g: (await cli.query("select count(*)::int as n from docs where colecao = 'b2g'")).rows[0].n,
  };
  const d = decidir(foto, atual);
  if (d.acao === 'recusar') throw new Error(`Fotografia recusada: ${d.motivo}`);

  const resumo = {};
  await cli.query('begin');
  if (d.acao === 'carregar') {
    for (const [col, docs] of Object.entries(foto.colecoes)) {
      await cli.query('delete from docs where colecao = $1', [col]);
      for (let i = 0; i < docs.length; i += 200) {
        const lote = docs.slice(i, i + 200);
        const valores = lote.map((_, k) => `($1, $${k * 2 + 2}, $${k * 2 + 3}::jsonb)`).join(',');
        await cli.query(`insert into docs (colecao, id, dados) values ${valores}`, [col, ...lote.flatMap((x) => [x.id, JSON.stringify(x.dados)])]);
      }
      resumo[col] = docs.length;
    }
    await cli.query("insert into meta (chave, valor) values ('atualizadoEm', $1) on conflict (chave) do update set valor = excluded.valor", [foto.em]);
  }
  for (const a of arquivos) {
    if (!existsSync(a)) { console.error('Arquivo não encontrado:', a); continue; }
    await cli.query('insert into arquivos (nome, conteudo, atualizado) values ($1, $2::jsonb, now()) on conflict (nome) do update set conteudo = excluded.conteudo, atualizado = now()',
      [basename(a), readFileSync(a, 'utf8')]);
    resumo[basename(a)] = 'ok';
  }
  await cli.query('commit');
  console.log(JSON.stringify({ acao: d.acao, fotografia: foto.em, consulta: d.acao === 'carregar' ? foto.em : atual.em, contagem: resumo }));
} catch (e) {
  await cli.query('rollback').catch(() => {});
  console.error(e.message);
  process.exitCode = 1;
} finally { await cli.end(); }
