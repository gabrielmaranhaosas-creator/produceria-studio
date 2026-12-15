// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { montarUniverso, reacao, multiverso, ordenarReacao, dadosDoArquivo, ilhas, atalhos, ORIGEM, type OrgGrafo, type OrgInv, type PessoaInv } from '../src/lib/investigacao';
import { htmlDoMapa, fontesDaPagina } from '../src/lib/mapa-arquivo';

const org = (nome: string, ligacoes: OrgGrafo['ligacoes'] = [], extra: Partial<OrgGrafo> = {}): OrgGrafo => ({ k: nome.toLowerCase(), nome, ligacoes, ...extra });
const equipe: PessoaInv[] = [{ id: 'pe-renato', nome: 'Renato Siqueira', organizacao: 'PRODUCERIA', trajetoria: 'Suno United Creators; Agência B' }];
const orgsInv: OrgInv[] = [{ id: 'ag-a', nome: 'Agência A', nota: 'Ponte PRODUCERIA: Renato Siqueira.' }, { id: 'ag-b', nome: 'Agência B' }, { id: 'ag-solta', nome: 'Solta' }];
const U = montarUniverso({
  agencias: [org('Agência A', [{ empresa: 'Cliente 1', agencia: 'Agência A' }, { empresa: 'Cliente 2', agencia: 'Agência A' }]), org('Agência B', [{ empresa: 'Cliente 3', agencia: 'Agência B' }]), org('Solta', [{ empresa: 'Cliente Solto', agencia: 'Solta' }])],
  empresas: [org('Cliente 1'), org('Cliente 2'), org('Cliente 3', [{ empresa: 'Cliente 3', agencia: 'Agência C' }]), org('Cliente Solto')],
  pessoas: [...equipe, { id: 'pe-x', nome: 'Xis </script> Lima', cargo: 'Produtora', organizacao: 'Cliente 3' }],
  orgsInv, hoje: '2026-11-18',
});

describe('Multiverso da investigação', () => {
  const R = reacao(U, ORIGEM, [1, 1, 1]), M = multiverso(U, ORIGEM, R);
  it('mede todas as ramificações alcançáveis, sem o corte da reação, e o que fica fora', () => {
    const ger = (id: string) => M.camadas.findIndex((c) => c.ids.includes(id));
    expect(ger('o:agencia a')).toBe(1);
    expect(ger('o:agencia b')).toBe(1);
    expect(ger('o:cliente 3')).toBe(2);
    expect(ger('p:pe-x')).toBe(3);
    expect(M.alcance).toBe(M.camadas.slice(1).reduce((t, c) => t + c.ids.length, 0));
    expect(M.fora).toBe(2); // Solta e Cliente Solto não têm ligação com a PRODUCERIA
    expect(M.foraIds.sort()).toEqual(['o:cliente solto', 'o:solta']);
    expect(M.alcance + M.fora).toBe(M.total);
    expect(M.camadas[1].abertos).toBe(1); // a reação abriu 1 por ramificação
    expect(M.pai.get('o:cliente 3')!.id).toBe('o:agencia b');
  });
  it('põe cada ramificação na ordem dos pais, para os fios não se cruzarem', () => {
    const ord = M.camadas[2].ids.map((id) => M.pai.get(id)!.id), primeira = M.camadas[1].ids;
    expect(ord.map((p) => primeira.indexOf(p))).toEqual([...ord.map((p) => primeira.indexOf(p))].sort((a, b) => a - b));
    const Ra = reacao(U, ORIGEM), G = ordenarReacao(Ra);
    const pos = new Map(G[1].map((r, i) => [r.id, i]));
    const chefes = G[2].map((r) => pos.get(r.pais[0].id)!);
    expect(chefes).toEqual([...chefes].sort((a, b) => a - b));
    expect(G.flat()).toHaveLength(Ra.geracoes.flat().length);
  });
  it('a partir de outro ponto, o ponto zero não conta como alcançado', () => {
    const M2 = multiverso(U, 'o:cliente 3');
    expect(M2.camadas.flatMap((c) => c.ids)).not.toContain(ORIGEM);
    expect(M2.alcance + M2.fora + 1).toBe(M2.total);
  });
  it('monta um arquivo HTML único, sem rede, com os dados protegidos dentro do script', async () => {
    const d = dadosDoArquivo(U, R, M, { geradoEm: '2026-11-18T12:00:00Z', novos: new Set(['p:pe-x']) });
    expect(d.nos).toHaveLength(M.alcance + 1 + M.fora); // os fora de alcance vão junto, numa volta própria
    expect(d.nos.filter((n) => n.g === -1).map((n) => n.id).sort()).toEqual([...M.foraIds].sort());
    expect(d.nos.find((n) => n.g === -1)!.p).toBeUndefined();
    expect(d.extras.some(([a, b]) => [a, b].includes('o:solta') && [a, b].includes('o:cliente solto'))).toBe(true); // a ligação entre dois fora de alcance acende
    expect(d.nos.find((n) => n.id === 'p:pe-x')).toMatchObject({ g: 3, novo: 1, p: 'o:cliente 3' });
    expect(d.nos.filter((n) => n.f != null).length).toBe(R.geracoes.flat().length);
    const html = await htmlDoMapa(d, '@font-face{font-family:PTYPE;src:url(data:font/woff2;base64,AA)}');
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('Multiverso · PRODUCERIA');
    expect(html.match(/<\/script>/g)).toHaveLength(2); // o nome com </script> não fecha o bloco de dados
    expect(html).not.toMatch(/src="http|href="http[^"]*\.css/); // nada carregado de fora
    const dados = JSON.parse(html.split('<script type="application/json" id="dados">')[1].split('</script>')[0]);
    expect(dados.nos.find((n: { id: string }) => n.id === 'p:pe-x').n).toBe('Xis </script> Lima');
    // o visor e o estilo chegam descomprimidos e inteiros: o script compila, e a visita guiada e as abas estão lá
    const visor = html.split('<script>')[1].split('</script>')[0];
    expect(() => new Function(visor)).not.toThrow();
    expect(html).toContain('Como ler o mapa');
    expect(html).toMatch(/class="logo-svg" role="img" aria-label="PRODUCERIA"/);
    expect(html).toMatch(/<template id="logoTpl"><svg/);
    expect(html).toMatch(/role="tablist"/);
    expect(html).toMatch(/\.tour\{/);
  });
  it('leva só as fontes da casa que a página tem', () => {
    document.head.innerHTML = '<style>@font-face{font-family:PTYPE;src:url(a)} @font-face{font-family:Outra;src:url(b)} @font-face{font-family:ABC Whyte;src:url(fontes/c.woff2);font-style:italic} body{}</style>';
    expect(fontesDaPagina()).toBe('@font-face{font-family:PTYPE;src:url(a)}');
  });
});

describe('Pontes para o que está longe', () => {
  const M = multiverso(U, ORIGEM);
  it('agrupa os fora de alcance em ilhas, com missões para ligá-las', () => {
    const I = ilhas(U, M);
    expect(I).toHaveLength(1);
    expect(I[0].ids.sort()).toEqual(['o:cliente solto', 'o:solta']);
    expect(I[0].missoes.some((m) => m.tipo === 'equipe' && m.alvo === 'o:solta')).toBe(true);
    expect(I[0].missoes.some((m) => m.tipo === 'agencia' && m.alvo === 'o:cliente solto')).toBe(false); // já tem agência
  });
  it('campanha, grupo e ligação registrada viram fios; a ponte registrada liga a ilha à PRODUCERIA', () => {
    const base = { agencias: [org('Agência A', [{ empresa: 'Cliente 1', agencia: 'Agência A' }]), org('Solta', [{ empresa: 'Cliente Solto', agencia: 'Solta' }]), org('Irmã', [])],
      empresas: [org('Cliente 1'), org('Cliente Solto'), org('Marca Nova')], orgsInv: [...orgsInv, { id: 'ag-irma', nome: 'Irmã', grupo: 'Holding X' }, { id: 'ag-solta2', nome: 'Solta', grupo: 'Holding X' }], hoje: '2026-11-18' };
    const pessoas: PessoaInv[] = [...equipe, { id: 'pe-c', nome: 'Cora Dias', cargo: 'Produtora', organizacao: 'Agência A', campanha: 'Marca Nova · Verão 2026' }];
    const V = montarUniverso({ ...base, pessoas });
    expect(V.adj.get('p:pe-c')!.some((a) => a.b === 'o:marca nova' && /campanha/.test(a.rotulo))).toBe(true);
    expect(V.adj.get('o:agencia a')!.some((a) => a.b === 'o:marca nova')).toBe(true);
    expect(V.adj.get('o:solta')!.some((a) => a.b === 'o:irma' && /mesmo grupo: Holding X/.test(a.rotulo))).toBe(true);
    expect(multiverso(V, ORIGEM).foraIds).toContain('o:solta');
    const W = montarUniverso({ ...base, pessoas, ligacoes: [{ id: 'lg-1', de: ORIGEM, para: 'o:solta', tipo: 'ponte', quem: 'pe-renato', fonte: 'conversa com a equipe' }] });
    expect(W.adj.get(ORIGEM)!.find((a) => a.b === 'o:solta')?.rotulo).toBe('ponte: Renato (registrada)');
    expect(multiverso(W, ORIGEM).foraIds).not.toContain('o:solta');
    expect(multiverso(W, ORIGEM).foraIds).not.toContain('o:irma'); // a irmã do grupo vem junto
  });
  it('aponta atalhos para os abertos que estão longe', () => {
    const R = reacao(U, ORIGEM);
    const A = atalhos(U, R);
    expect(A.every((a) => a.ger >= 3)).toBe(true);
    expect(A.map((a) => a.id)).toContain('p:pe-x');
    expect(A.find((a) => a.id === 'p:pe-x')!.missoes[0].tipo).toBe('trajetoria');
  });
});

describe('Filtro "contratam produção gráfica" do multiverso', () => {
  const G = montarUniverso({
    agencias: [org('Casa Um'), org('Casa Dois')],
    empresas: [org('Marca Loja', [], { radar: { criterios: ['varejo'], porque: '' } } as Partial<OrgGrafo>), org('Marca Digital'), org('Marca Embalagem'), org('Gráfica Teste')],
    pessoas: [
      { id: 'pe-a', nome: 'Pessoa A', cargo: 'Produtora gráfica', organizacao: 'Casa Um' },
      { id: 'pe-b', nome: 'Pessoa B', cargo: 'Redatora', organizacao: 'Casa Dois', trajetoria: 'produtora gráfica na Casa Um' },
      { id: 'pe-c', nome: 'Pessoa C', cargo: 'Gerente de trade marketing', organizacao: 'Marca Digital' },
      { id: 'pe-d', nome: 'Pessoa D', cargo: 'Designer gráfico', organizacao: 'Casa Dois' },
      { id: 'pe-e', nome: 'Pessoa E', cargo: 'Produtor gráfico', organizacao: 'Gráfica Teste' },
    ],
    orgsInv: [{ id: 'em-emb', nome: 'Marca Embalagem', nota: 'Troca de embalagem e materiais de PDV todo ano.' }], hoje: '2026-11-24',
  });
  const g = (id: string) => G.nos.get(id)?.compraGrafica || '';
  it('marca quem contrata pelo cargo de hoje, não quem faz a peça nem quem trabalha numa gráfica', () => {
    expect(g('p:pe-a')).toMatch(/Contrata produção gráfica: Produtora gráfica/);
    expect(g('p:pe-c')).toMatch(/trade/);
    expect(g('p:pe-b')).toBe('');
    expect(g('p:pe-d')).toBe('');
    expect(g('p:pe-e')).toBe('');
  });
  it('marca a casa por quem contrata lá, pelo PDV que ela diz e pelo ponto de venda; a gráfica fica de fora', () => {
    expect(g('o:casa um')).toMatch(/Pessoa A/);
    expect(g('o:casa dois')).toBe('');
    expect(g('o:marca digital')).toMatch(/Pessoa C/);
    expect(g('o:marca embalagem')).toMatch(/Compra material gráfico/);
    expect(g('o:marca loja')).toMatch(/Ponto de venda/);
    expect(g('o:grafica teste')).toBe('');
    expect(G.nos.get('o:casa um')!.fatos.some((f) => /contrata produção gráfica/.test(f))).toBe(true);
  });
});
