// Guarda de dados do Studio em Postgres. Mesma interface de loja-memoria.mjs (a memória serve aos testes e à prévia).
import { readFileSync } from 'node:fs';
import pg from 'pg';

export async function lojaPg(url) {
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const pool = new pg.Pool({ connectionString: url, max: 5, ssl: local ? false : { rejectUnauthorized: true } });
  pool.on('error', (e) => console.error('banco:', e.message));
  await pool.query(readFileSync(new URL('./esquema.sql', import.meta.url), 'utf8'));
  const q = async (t, v) => (await pool.query(t, v)).rows;
  return {
    listar: (col) => q('select id, dados as data from studio.docs where colecao = $1 order by id', [col]),
    ler: async (col, id) => (await q('select dados from studio.docs where colecao = $1 and id = $2', [col, id]))[0]?.dados ?? null,
    /** Todas as operações valem ou nenhuma vale; cada uma deixa o estado anterior no histórico. */
    async gravar(quem, ops) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        for (const o of ops) {
          const antes = (await c.query('select dados from studio.docs where colecao = $1 and id = $2 for update', [o.col, o.id])).rows[0]?.dados ?? null;
          let depois = null;
          if (o.op === 'delete') await c.query('delete from studio.docs where colecao = $1 and id = $2', [o.col, o.id]);
          else {
            const junta = o.op === 'update' ? 'studio.docs.dados || excluded.dados' : 'excluded.dados';
            depois = (await c.query(`insert into studio.docs (colecao, id, dados, alterado_por) values ($1, $2, $3::jsonb, $4)
              on conflict (colecao, id) do update set dados = ${junta}, alterado_em = now(), alterado_por = excluded.alterado_por returning dados`,
            [o.col, o.id, JSON.stringify(o.data), quem])).rows[0].dados;
          }
          await c.query('insert into studio.historico (quem, op, colecao, id, antes, depois) values ($1, $2, $3, $4, $5::jsonb, $6::jsonb)',
            [quem, o.op, o.col, o.id, antes && JSON.stringify(antes), depois && JSON.stringify(depois)]);
        }
        await c.query('commit');
      } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
    },
    /** Importação: muitos documentos por comando, sem histórico. Só mexe no que mudou. */
    repor: (col, docs) => q(`insert into studio.docs (colecao, id, dados, alterado_por)
      select $1, x.id, x.data, 'importacao' from jsonb_to_recordset($2::jsonb) as x(id text, data jsonb)
      on conflict (colecao, id) do update set dados = excluded.dados, alterado_em = now(), alterado_por = excluded.alterado_por
      where studio.docs.dados is distinct from excluded.dados`, [col, JSON.stringify(docs)]),
    pessoa: async (id) => (await q('select * from studio.pessoas where id = $1', [id]))[0] || null,
    pessoaPorEmail: async (email) => (await q('select * from studio.pessoas where email = $1', [email]))[0] || null,
    pessoas: () => q('select id, nome from studio.pessoas'),
    salvarPessoa: (p) => q(`insert into studio.pessoas (id, nome, email, papel, senha, ativa) values ($1, $2, $3, $4, $5, $6)
      on conflict (id) do update set nome = excluded.nome, email = excluded.email, papel = excluded.papel, senha = excluded.senha, ativa = excluded.ativa`,
    [p.id, p.nome, p.email, p.papel, p.senha ?? null, p.ativa ?? true]),
    guardarChave: (k) => q('insert into studio.chaves (resumo, tipo, pessoa, vence) values ($1, $2, $3, $4)', [k.resumo, k.tipo, k.pessoa, k.vence]),
    chave: async (resumo) => (await q('select * from studio.chaves where resumo = $1 and vence > now()', [resumo]))[0] || null,
    /** Apaga e devolve a chave numa tacada: um convite só serve uma vez, mesmo com dois cliques juntos. */
    gastarChave: async (resumo, tipo) => (await q('delete from studio.chaves where resumo = $1 and tipo = $2 and vence > now() returning *', [resumo, tipo]))[0] || null,
    apagarSessoes: (pessoa) => q("delete from studio.chaves where pessoa = $1 and tipo = 'sessao'", [pessoa]),
    guardarArquivo: (a) => q('insert into studio.arquivos (id, nome, tipo, tamanho, conteudo, quem) values ($1, $2, $3, $4, $5, $6)', [a.id, a.nome, a.tipo, a.conteudo.length, a.conteudo, a.quem]),
    arquivo: async (id) => (await q('select nome, tipo, conteudo from studio.arquivos where id = $1', [id]))[0] || null,
    apagarArquivo: (id) => q('delete from studio.arquivos where id = $1', [id]),
    somaArquivos: async () => Number((await q('select coalesce(sum(tamanho), 0) as s from studio.arquivos'))[0].s),
    usoHoje: async (quem) => Number((await q("select count(*) as n from studio.ia_uso where quem = $1 and em > now() - interval '24 hours'", [quem]))[0].n),
    anotarUso: (u) => q('insert into studio.ia_uso (quem, modelo, entrada, saida) values ($1, $2, $3, $4)', [u.quem, u.modelo, u.entrada, u.saida]),
    fechar: () => pool.end(),
  };
}
