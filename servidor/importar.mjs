// Traz o banco do Studio para o Postgres próprio: DATABASE_URL=... node servidor/importar.mjs PASTA [--conferir]
// PASTA/<coleção>/<id>.json, como o backup semanal grava. Só cria e atualiza, nunca apaga: pode repetir até o dia da
// virada. No fim compara cada documento; com --conferir, só compara.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function lerPasta(pasta) {
  const r = {};
  for (const col of readdirSync(pasta)) {
    const dir = join(pasta, col);
    if (!statSync(dir).isDirectory() || !/^[a-z][a-z0-9_]*$/.test(col)) continue;
    r[col] = readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('.')).map((f) => {
      const d = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      // Notícias e movimentos têm um campo "data" (a data do fato), que não é o envelope {id, data, version}.
      const env = d && typeof d.data === 'object' && d.data !== null && !Array.isArray(d.data) && Object.keys(d).every((k) => ['id', 'data', 'version'].includes(k));
      return { id: (env ? d.id : null) ?? f.slice(0, -5), data: env ? d.data : d };
    });
  }
  return r;
}
export async function importar(loja, pasta, { conferir = false } = {}) {
  const rel = [];
  for (const [col, docs] of Object.entries(lerPasta(pasta))) {
    if (!conferir) for (let i = 0; i < docs.length; i += 100) await loja.repor(col, docs.slice(i, i + 100));
    const no = new Map((await loja.listar(col)).map((d) => [d.id, d.data])), la = new Set(no.keys());
    rel.push({ col, origem: docs.length, faltam: docs.filter((d) => !la.has(d.id)).length, diferentes: docs.filter((d) => no.has(d.id) && !isDeepStrictEqual(no.get(d.id), d.data)).length, aMais: la.size - docs.filter((d) => la.has(d.id)).length });
  }
  return rel;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { lojaPg } = await import('./loja-pg.mjs');
  const loja = await lojaPg(process.env.DATABASE_URL);
  console.table(await importar(loja, process.argv[2], { conferir: process.argv.includes('--conferir') }));
  await loja.fechar();
}
