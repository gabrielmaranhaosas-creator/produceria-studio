// Studio fora do claude.ai: as mesmas capacidades que o Claude dá à página (window.claude.use), atendidas pelo servidor
// próprio (servidor/app.mjs). Entra em dist/studio.html antes dos módulos; as telas não mudam.
(() => {
  const erro = (code, extra) => Object.assign(new Error(code), { code }, extra);
  async function pedir(caminho, o = {}) {
    const r = await fetch(caminho, { credentials: 'same-origin', ...o });
    if (r.status === 401) { location.href = '/entrar'; throw erro('session_expired'); }
    if (!r.ok) { let c = 'falha'; try { c = (await r.json()).codigo; } catch { /* sem corpo */ } throw erro(c); }
    return r;
  }
  const lerJson = async (c) => (await pedir(c)).json();

  // Banco: cada coleção aberta fica em memória e se renova quando o servidor avisa que alguém gravou.
  const cols = new Map();
  function colecao(nome) {
    let c = cols.get(nome);
    if (c) return c;
    c = { lista: null, subs: new Set(), texto: '', vez: 0,
      async renovar() {
        const vez = ++c.vez;
        try {
          const t = await (await pedir('/api/db/' + nome)).text();
          if (vez !== c.vez) return; // chegou um pedido mais novo
          c.falhou = false;
          if (t === c.texto && c.lista) return;
          c.texto = t; c.lista = JSON.parse(t); c.subs.forEach((s) => s.ok());
        } catch (e) { if (vez === c.vez) c.subs.forEach((s) => s.erro?.(e)); }
      } };
    cols.set(nome, c);
    return c;
  }
  const compara = { '==': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b,
    in: (a, b) => b.includes(a), 'not-in': (a, b) => !b.includes(a), 'array-contains': (a, b) => Array.isArray(a) && a.includes(b) };
  const gravar = async (op, col, id, data) => {
    await pedir('/api/db', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ops: [{ op, col, id, data }] }) });
    if (cols.has(col)) await cols.get(col).renovar();
  };
  function consulta(nome, filtros, ordem, limite) {
    return {
      where: (f, op, v) => consulta(nome, [...filtros, [f, op, v]], ordem, limite),
      orderBy: (f, d) => consulta(nome, filtros, [f, d === 'desc' ? -1 : 1], limite),
      limit: (n) => consulta(nome, filtros, ordem, n),
      onSnapshot(ok, aoErro) {
        const c = colecao(nome);
        const mandar = () => {
          let l = c.lista.filter((d) => filtros.every(([f, op, v]) => compara[op]?.(d.data[f], v)));
          if (ordem) { const [f, s] = ordem; l = l.slice().sort((x, y) => (x.data[f] === y.data[f] ? 0 : x.data[f] > y.data[f] ? s : -s)); }
          if (limite) l = l.slice(0, limite);
          ok({ docs: l.map((d) => ({ id: d.id, data: () => structuredClone(d.data) })) });
        };
        const sub = { ok: mandar, erro: aoErro };
        c.subs.add(sub);
        if (c.lista) queueMicrotask(() => c.subs.has(sub) && mandar()); else c.renovar();
        return () => { c.subs.delete(sub); };
      },
      doc: (id) => ({
        async get() { const r = await lerJson(`/api/db/${nome}/${encodeURIComponent(id)}`); return { exists: r.existe, data: () => r.data }; },
        set: (d) => gravar('set', nome, id, d), update: (d) => gravar('update', nome, id, d), delete: () => gravar('delete', nome, id),
      }),
    };
  }
  let ev = null;
  function ouvir() {
    if (ev) return;
    ev = new EventSource('/api/eventos');
    let caiu = false;
    ev.onmessage = (e) => JSON.parse(e.data).forEach((n) => { const c = cols.get(n); if (c) c.subs.size ? c.renovar() : cols.delete(n); });
    ev.onerror = () => { caiu = true; };
    ev.onopen = () => { if (caiu) { caiu = false; cols.forEach((c, n) => (c.subs.size ? c.renovar() : cols.delete(n))); } };
  }
  const db = { collection: (n) => { ouvir(); return consulta(n, [], null, 0); } };

  // IA: cada rodada vai ao servidor; as ferramentas rodam aqui e o resultado volta na rodada seguinte.
  const b64 = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(b); });
  async function rodada(corpo, signal, aoTexto) {
    const r = await pedir('/api/ia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal });
    const le = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let resto = '', fim = null;
    for (;;) {
      const { value, done } = await le.read();
      if (done) break;
      const ls = (resto + value).split('\n'); resto = ls.pop();
      for (const l of ls) if (l) { const o = JSON.parse(l); if (o.t === 'texto') aoTexto(o.d); else if (o.t === 'erro') throw erro(o.codigo); else fim = o; }
    }
    if (!fim) throw erro('temporario');
    return fim;
  }
  async function sample(entrada, o = {}) {
    const mensagens = typeof entrada === 'string' ? [{ role: 'user', content: entrada }] : entrada.map((m) => ({ role: m.role, content: m.content }));
    if (o.images?.length) {
      const u = mensagens[mensagens.length - 1];
      u.content = [...(await Promise.all([...o.images].map(async (b) => ({ type: 'image', source: { type: 'base64', media_type: b.type, data: await b64(b) } })))), { type: 'text', text: u.content }];
    }
    const tools = o.tools || [];
    let text = '';
    const aoTexto = (delta) => { text += delta; o.onText?.({ text, delta }); };
    try {
      for (let n = 0; n < 20; n++) {
        const r = await rodada({ mensagens, nivel: o.modelTier, ferramentas: tools.map((f) => ({ name: f.name, description: f.description, input_schema: f.inputSchema })) }, o.signal, aoTexto);
        if (r.parada === 'refusal') throw erro('refused');
        if (r.parada !== 'tool_use') {
          if (!text.trim()) throw erro('empty_completion');
          return { text, truncated: r.parada === 'max_tokens' };
        }
        mensagens.push({ role: 'assistant', content: r.conteudo });
        mensagens.push({ role: 'user', content: await Promise.all(r.conteudo.filter((b) => b.type === 'tool_use').map(async (b) => {
          try {
            const f = tools.find((x) => x.name === b.name);
            if (!f) throw new Error('Ferramenta desconhecida.');
            const v = await f.execute(b.input);
            return { type: 'tool_result', tool_use_id: b.id, content: typeof v === 'string' ? v : JSON.stringify(v ?? null) };
          } catch (e) { return { type: 'tool_result', tool_use_id: b.id, is_error: true, content: String(e?.message || e) }; }
        })) });
        if (text) aoTexto('\n\n');
      }
      throw erro('temporario');
    } catch (e) {
      throw erro(e.name === 'AbortError' ? 'cancelled' : e.code || 'temporario', { text });
    }
  }
  sample.json = async (entrada, o) => {
    const { text } = await sample(entrada, o);
    const t = text.replace(/^[\s\S]*?```(?:json)?\s*\n([\s\S]*?)\n```[\s\S]*$/, '$1').trim();
    const i = t.search(/[[{]/), f = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
    try { return JSON.parse(i >= 0 && f > i ? t.slice(i, f + 1) : t); } catch { throw erro('invalid_json', { text }); }
  };
  sample.limits = async () => ({ images: { max: 20 } });

  const assets = {
    async upload(f) {
      const tipo = f.type || ({ md: 'text/markdown', csv: 'text/csv', json: 'application/json', txt: 'text/plain' })[(f.name || '').split('.').pop().toLowerCase()] || 'application/octet-stream';
      return (await pedir('/api/arquivos', { method: 'POST', headers: { 'Content-Type': tipo, 'X-Nome': encodeURIComponent(f.name || 'arquivo') }, body: f })).json();
    },
    async delete(id) { await pedir('/_blob/' + id, { method: 'DELETE' }); },
  };
  let eu = null;
  const quem = () => (eu ??= lerJson('/api/eu'));
  const user = { id: async () => (await quem()).id, me: async () => { const p = await quem(); return { id: p.id, name: p.nome }; }, profiles: async () => lerJson('/api/pessoas'),
    isOwner: async () => (await quem()).papel === 'admin', canEdit: async () => true };
  const downloads = {
    async save({ filename, data }) {
      const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])), a = document.createElement('a');
      a.href = url; a.download = filename || 'arquivo'; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      return { status: 'saved' };
    },
  };
  // `mcp` (Gmail e rotinas do Claude) ainda não existe aqui: as telas já sabem trabalhar sem ele.
  const caps = { db, downloads, assets, user };
  window.claude = { async use(n) { if (n === 'sample') return (await quem()).ia ? sample : null; return caps[n] || null; } };
})();
