// Guarda em memória, para testes e prévia local. Some quando o processo termina.
export function lojaMemoria(semente = {}) {
  const docs = new Map(Object.entries(semente).map(([c, m]) => [c, new Map(Object.entries(m))]));
  const pessoas = new Map(), chaves = new Map(), arquivos = new Map(), historico = [], uso = [];
  const col = (c) => docs.get(c) || docs.set(c, new Map()).get(c);
  const copia = (v) => (v == null ? null : structuredClone(v));
  const viva = (k) => (k && k.vence > new Date() ? k : null);
  return {
    historico,
    listar: async (c) => [...(docs.get(c) || [])].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([id, data]) => ({ id, data: copia(data) })),
    ler: async (c, id) => copia(docs.get(c)?.get(id)),
    async gravar(quem, ops) {
      for (const o of ops) {
        const m = col(o.col), antes = copia(m.get(o.id));
        if (o.op === 'delete') m.delete(o.id);
        else m.set(o.id, o.op === 'update' ? { ...antes, ...copia(o.data) } : copia(o.data));
        historico.push({ quem, op: o.op, colecao: o.col, id: o.id, antes, depois: copia(m.get(o.id)) });
      }
    },
    repor: async (c, l) => { for (const d of l) col(c).set(d.id, copia(d.data)); },
    pessoa: async (id) => pessoas.get(id) || null,
    pessoaPorEmail: async (e) => [...pessoas.values()].find((p) => p.email === e) || null,
    pessoas: async () => [...pessoas.values()].map(({ id, nome }) => ({ id, nome })),
    salvarPessoa: async (p) => { pessoas.set(p.id, { ativa: true, senha: null, ...p }); },
    guardarChave: async (k) => { chaves.set(k.resumo, k); },
    chave: async (r) => viva(chaves.get(r)),
    gastarChave: async (r, tipo) => { const k = viva(chaves.get(r)); if (!k || k.tipo !== tipo) return null; chaves.delete(r); return k; },
    apagarSessoes: async (pessoa) => { for (const [r, k] of chaves) if (k.pessoa === pessoa && k.tipo === 'sessao') chaves.delete(r); },
    guardarArquivo: async (a) => { arquivos.set(a.id, a); },
    arquivo: async (id) => arquivos.get(id) || null,
    apagarArquivo: async (id) => { arquivos.delete(id); },
    somaArquivos: async () => [...arquivos.values()].reduce((s, a) => s + a.conteudo.length, 0),
    usoHoje: async (quem) => uso.filter((u) => u.quem === quem).length,
    anotarUso: async (u) => { uso.push(u); },
    fechar: async () => {},
  };
}
