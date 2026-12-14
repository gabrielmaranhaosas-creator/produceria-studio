/**
 * Exportação completa do banco, no mesmo formato do backup (jobs/backup/empacotar.py lê o arquivo direto).
 * A lista de coleções é a do backup (jobs/backup/colecoes.txt): uma lista só para os dois.
 */
import lista from '../../jobs/backup/colecoes.txt?raw';
import type { Banco } from './db';

export const COLECOES = lista.split(/\s+/).filter(Boolean);
type Docs = Record<string, Record<string, unknown>>;
export interface Pacote { meta: { data: string; formato: 1; contagem: Record<string, number>; total: number }; colecoes: Record<string, Docs> }

/** Lê uma coleção inteira. Coleção grande pode chegar primeiro pela metade (`fromCache`): só a entrega definitiva vale. */
function ler(db: Banco, col: string, limiteMs: number): Promise<Docs> {
  return new Promise((ok, falha) => {
    let fim = false, off: () => void = () => {};
    const encerrar = (f: () => void) => { if (fim) return; fim = true; clearTimeout(t); f(); setTimeout(() => { try { off(); } catch { /* já cancelado */ } }); };
    const t = setTimeout(() => encerrar(() => falha(new Error(`${col} não chegou inteira a tempo`))), limiteMs);
    off = db.collection(col).onSnapshot((s) => {
      if (s.metadata?.fromCache) return;
      encerrar(() => ok(Object.fromEntries(s.docs.map((d) => [d.id, d.data()]))));
    }, (e) => encerrar(() => falha(new Error(`${col} não pôde ser lida (${(e as { code?: string })?.code || 'erro'})`))));
  });
}

/** Lê tudo, poucas coleções por vez. Se uma falhar, não devolve nada: arquivo pela metade não é cópia de segurança. */
export async function exportarTudo(db: Banco, dia: string, { limiteMs = 60000, aoAndar }: { limiteMs?: number; aoAndar?: (feitas: number, total: number) => void } = {}): Promise<Pacote> {
  const colecoes: Record<string, Docs> = {}, fila = [...COLECOES];
  let feitas = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let c = fila.shift(); c; c = fila.shift()) {
      try { colecoes[c] = await ler(db, c, limiteMs); } catch (e) { fila.length = 0; throw e; }
      aoAndar?.(++feitas, COLECOES.length);
    }
  }));
  const contagem = Object.fromEntries(COLECOES.map((c) => [c, Object.keys(colecoes[c]).length]));
  return { meta: { data: dia, formato: 1, contagem, total: Object.values(contagem).reduce((a, b) => a + b, 0) }, colecoes };
}
