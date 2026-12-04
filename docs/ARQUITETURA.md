# Arquitetura

## Onde o Studio roda

- **Artifact no claude.ai.** Uma página HTML publicada numa URL fixa. A página pede ao claude.ai as
  *capabilities* que usa: `db` (banco compartilhado), `sample` (pedir texto ao Claude), `downloads`
  (baixar CSV), `assets` (arquivos da Biblioteca), `user` e `mcp` (tarefas agendadas).
- **Banco do artifact.** Documentos em coleções (ver `DADOS.md`). Ele é **do artifact**: um artifact novo
  nasce vazio. Por isso a migração publica sempre na mesma URL.
- **Tarefas agendadas do Claude.** Leem e gravam o mesmo banco (coleta de notícias, varredura do PNCP,
  nota da captação). Os scripts que elas rodam ficam em `jobs/`.

## Migração por estrangulamento (strangler)

O Studio anterior existe só como bundle montado (`legacy/studio.html`, ~1 MB, sem fonte). Reescrever
tudo de uma vez tiraria o Studio do ar e arriscaria o banco. Então:

1. Este repositório gera um pacote (`studio-modulos.js`) que registra as páginas migradas em
   `window.__studio`.
2. `scripts/montar.mjs` injeta o pacote **antes** do script legado e troca, no legado, cada chamada de
   montagem (`initCN(r.current)` etc.) por "pergunte primeiro ao registro; se não houver, use a cópia
   antiga". Se o pacote falhar, o Studio continua funcionando com a cópia antiga.
3. Quando uma página migrada estabiliza, a cópia antiga sai do legado.
4. As páginas que ainda eram React montado migraram uma a uma (Fases 2 e 3).

**Desde 11/11/2026 o Studio publicado não carrega mais o app do legado.** `dist/index.html` traz só o reset do
`<head>` e o bloco de estilos do legado (CSS + fontes) e o pacote de módulos; `src/casca/casca.ts` monta o menu
(Oficina, Comercial, Gestão), as rotas por hash, a busca Ctrl K, os avisos, o tema e o aviso de conexão, e cada
tela vem do registro de páginas. `dist/legado.html` continua sendo gerado como reserva: é o Studio antigo com as
telas novas injetadas. Se algo der errado, basta publicar a versão anterior do artifact.

O CSS global (classes `page-head`, `rail`, `chip`, `tag`, `paleta`...) e o reset do `<head>` estão em
`src/estilos/studio.css` e `src/estilos/reset.css` desde 11/11/2026 (Fase 4). Do legado, o Studio publicado só usa
as 4 fontes (`@font-face`), lidas no build. A equipe tem licença da ABC Whyte (confirmado em 11/11/2026), então elas
ficam; se um dia saírem do legado, o lugar delas é um arquivo próprio em `src/estilos/`.

## Publicação

O Studio publicado é o `dist/index.html` montado do `main`. Duas vias: uma sessão do Claude Code publica na hora
(Artifact, mesma URL), ou a rotina diária "Studio · publicação automática do main" faz isso sozinha quando o código
mudou e o `npm run check` passa. A versão publicada leva o carimbo `versão+commit` (ver `vite.config.ts`), que a
rotina usa para saber se há algo novo. Para voltar atrás, restaure uma versão anterior do artifact.

## Regras de negócio (src/lib)

- `nomes.ts`: nomes legíveis (o PNCP publica em CAIXA ALTA), chave de comparação e "mesma empresa".
- `prioridade.ts`: **nota única 0–100** usada na Agenda e nos leads da Central, calibrada pelos descartes
  da equipe nos últimos 90 dias.
- `ficha.ts`: **ficha de abordagem** do alvo aberto na Captação. Junta Big Data (setor, agências, quem decide,
  sinais do radar), contratos públicos do mapa de vencedores, contatos publicados, e-mails da Mesa e os dois casos
  que mais encaixam. Também monta o "por que agora" (sinais dos últimos 120 dias, com fonte) e lista o que falta.
  O texto da ficha vai para a IA que escreve a abordagem e pode ser copiado como cola de reunião.
- `cadencia.ts`: próximo toque sugerido, avanço de etapa (nunca regride) e o registro de contato.
- `db.ts`: acesso tipado ao banco, assinatura com timeout de 10 s e leitura de arquivos publicados
  (inclusive gzip).

## Escopo do radar de licitações

O perfil do cérebro (`jobs/cerebro/perfil.json`) define as frentes que entram no radar `b2g`. Produção e
organização de eventos está **fora do escopo** desde o perfil `2026-11-10a`: a frente saiu e os termos de
eventos (organização, produção, estandes, cerimonial) viraram penalidade zero, o que também zera as
licitações de eventos já gravadas quando o cérebro roda com `--repontuar`. Desde o `2026-11-10b`, estande e
stand só contam em expressões de feira ("montagem de estande", "cota de estande", "stand de feira"…):
sozinhos casavam com "stand by", "stand alone" e "estande de tiro". Foto, transmissão e
cenografia **de** eventos continuam, pelas próprias frentes. `scripts/montar.mjs` tira as frentes fora do
escopo da lista de Licitações do legado.

Desde o `2026-11-10c` o critério é este (pesquisa no radar de 10/11/2026: só ~1 em 8 visíveis era trabalho
do hub):

1. **Porta pelo objeto.** O objeto precisa citar o serviço (padrões `porta` de cada frente). O texto
   complementar do PNCP não abre mais a porta.
2. **Frentes só onde há CNAE.** Saíram mídia exterior, comunicação visual/placas e produção gráfica:
   nenhuma empresa do hub tem CNAE de impressão, sinalização ou agenciamento de mídia, e publicidade de
   agência exige certificação (Lei 12.232). A aderência vem do CNAE das empresas em `entidades`; direção de
   arte e cenografia não tem CNAE no hub e fica "condicionada".
3. **Exclusões rígidas** (curso, software, compra, obra, agência, eventos, fora do ramo) valem sempre, mas
   só nos primeiros `assunto_chars` caracteres, para não derrubar um bom objeto por palavra incidental.
4. **Exclusões brandas** (shows, decoração, locação de estrutura, veiculação, assessoria de imprensa,
   gráfica) cedem só quando um serviço forte (audiovisual, fotografia, transmissão) aparece antes delas no
   objeto; nesse caso a nota leva redutor de 0,85 e um aviso.
5. **Nota:** valor ideal entre R$ 20 mil e R$ 1,5 mi (acima, alerta de porte), e redutor para serviço
   presencial pequeno longe de São Paulo. Desde o `2026-11-10d`, valor abaixo de R$ 5 mil (×0,7) e acima de
   R$ 10 mi (×0,7) ficam no radar, mas abaixo da linha de triagem (60). Os testes ficam em
   `jobs/cerebro/test_cerebro.py`.

A varredura diária (rotina "Cérebro de licitações · varredura diária", 06:17) lê `cerebro/perfil.json` e
`cerebro/cerebro.py` do artefato de scripts (https://claude.ai/artifact/1k7uacyGKxSJ4D6ujmQDBp): publicar esse artefato
é o que muda o critério da rotina; publicar o Studio não muda.
`scripts/montar.mjs` tira da lista de frentes do Licitações (cadastro manual) só as de eventos: arte-finalização,
produção gráfica, comunicação visual e mídia exterior são o núcleo da PRODUCERIA e ficam.

Desde o `2026-12-01a` (pedido de 01/12/2026: "a gente não confecciona outdoor"), o radar responde a três perguntas e
substitui o que os perfis `2026-11-10e` a `2026-11-17a` diziam sobre comunicação visual e mídia exterior:

1. **O objeto pede o nosso trabalho?** Portas e exclusões reescritas com os casos reais do radar. Confecção, instalação,
   locação e veiculação de peça física viraram exclusão branda (cede só a audiovisual, foto ou transmissão citados antes).
2. **Alguma das três empresas tem CNAE?** Frente sem CNAE em `entidades` sai com nota 0 (comunicação visual, mídia
   exterior, direção de arte e cenografia). CNAE próximo (`condicionada: true`: redes sociais por 63.19-4-00 e
   arte-finalização por 18.21-1-00) fica como condicionada; se é o serviço citado primeiro, o objeto todo é condicionado.
3. **Ainda dá para enviar proposta?** `aceita_proposta`: dispensa sem data de encerramento e inexigibilidade que não seja
   credenciamento aberto saem. Conferido no PNCP em 01/12/2026 (400 publicações de 12/11): as 338 sem data eram todas
   "Ato que autoriza a Contratação Direta". O documento novo guarda `instrumento` (tipoInstrumentoConvocatorioNome).

Nada é apagado: o que sai fica com nota 0 e o motivo, em "Fora do escopo do hub". Na base de 01/12/2026, 392 visíveis
viraram 22. O PCA usa o mesmo filtro de objeto; o mapa de vencedores (`classes.py`) não mudou.

Desde o `2026-12-01b` ("nosso maior foco é arte finalização, retoque"), duas frentes são `prioritaria`: "Arte-finalização,
retoque e tratamento de imagem" (direta; o CNAE 1821-1/00 cobre pré-impressão e tratamento de texto e imagem, conferido no
IBGE) e "Diagramação e design gráfico" (condicionada: o CNAE próprio é 7410-2/99, que nenhuma empresa tem). Isso vale mais
que o item 2 acima. Prioridade soma `bonus_prioridade` (10) à nota, grava `prioridade: true` e sobe para o topo da lista.
`nao_cede` impede que a arte salve confecção de placa, outdoor, brinde ou papel de parede; impressão em volume passa com alerta.

**Prazos prorrogados** (passo 4b da rotina, desde 01/12/2026). A varredura pula o que já está no radar, então a prorrogação
passava batida. `cerebro.py --prazos <pasta>` consulta no PNCP, uma a uma, as licitações do escopo com prazo aberto ou
vencido há até 45 dias. Mudou: grava `prazo`, `prazoAnterior` e `prazoEm`, refaz a nota e reabre o que o Studio descartou
sozinho por "Prazo vencido". No que a equipe tocou, só o prazo muda; descarte decidido pela equipe não volta; suspensa,
revogada ou anulada não reabre. O card mostra "Prorrogada".

## Escopo do mapa de vencedores

`jobs/vencedores/classes.py` usa o mesmo escopo, adaptado: eventos saem; gráfica, comunicação visual e mídia exterior
ficam (núcleo). O ruído sai por regras rígidas no início do objeto (curso, software, compra de equipamento, obra,
eventos, fora do ramo) e brandas que cedem a filmagem, foto ou transmissão citadas antes (shows, Natal, locação de
palco e som, veiculação em jornal/rádio/site, assessoria de imprensa). Rádio, TV e jornal que vendem veiculação também
saem. `jobs/vencedores/limpar.py` aplica isso ao `vencedores.json` (desde 17/11 a base do Studio está em `base_vencedores`
no banco: uma nova limpeza precisa regravar esses blocos); a rotina mensal
usa o mesmo `classes.py` publicado em `vencedores/`. Limpeza de 10/11/2026: 15.318 → 7.978 contratos no arquivo.

Desde o `2026-11-10e`, comunicação visual e sinalização (letreiros, totens, fachadas em ACM, placas de
identificação e inauguração, adesivação, sinalização interna e turística) e mídia exterior OOH/DOOH (outdoor, front
light, empenas, mobiliário urbano, painel de LED de mídia) voltaram como frentes. Para elas, as exclusões de
"gráfica em massa", "veiculação" e "locação de estrutura" não valem (campo `exceto` da exclusão no perfil);
sinalização viária e placas de veículo saem sempre. Gráfica em massa (folders, cartilhas, banners, impressos)
continua fora do radar.

No `--repontuar`, o que não passa vai a nota 0, exceto licitações em que a equipe já mexeu (carteira, etapa
ou decisão).

Desde o `2026-11-17a`: contratação de cursos e treinamentos, "promotora do evento", "solução tecnológica" e
simuladores saem; editais de fomento e premiação cultural (Lei Paulo Gustavo, Aldir Blanc, PNAB, projetos e agentes
culturais) viram exclusão rígida. Vídeo de treinamento e videoaula continuam dentro. Repontuação de 17/11 no banco: 80
licitações mudaram de lado nas linhas 45 e 60 (65 saíram do escopo).

No Studio, Licitações mostra só o **escopo do hub**: nota 45 ou mais, ou algo que a equipe já mexeu (`noEscopo` em
`src/paginas/licitacoes.ts`). O resto fica no chip "Fora do escopo do hub", para revisar. O chip "Compra direta" filtra
dispensa e inexigibilidade (Lei 14.133, arts. 72 a 75).

## Publicação

`npm run build` gera `dist/index.html`. Publicar = gravar na coleção `kit_plugins` os documentos de `dist/kit-banco/` cujo
`hash` mudou e depois Artifact `publish` com esse arquivo na URL do Studio. Nenhum arquivo vai junto da página. As fontes
ABC Whyte e PTYPE vão embutidas.

Limite de tamanho (17/11/2026): a revisão de compartilhamento recusa página grande ("grande ou complexa demais"): 826 e
885 KB passaram, 1.055 e 1.218 KB não. Por isso o Studio do claude.ai sai de um build próprio (`vite build --mode
enxuto`): sem o texto dos arquivos dos plugins (ficam no banco, ver `scripts/kit-fora.mjs`), com a tabela de serviços em
colunas (`scripts/tabela-compacta.mjs`) e minificado pelo esbuild. `scripts/montar.mjs` para o build acima de 880 KB (885 KB passou na revisão em 17/11).
A cópia de consulta e o legado usam o build completo.

Compartilhamento (12/11/2026): a revisão do claude.ai passou a recusar a versão do Studio ("use JPEG, PNG..."). Em
testes isolados, uma cópia só da página e sem capabilities passou; o Studio só com a página, mas com as capabilities,
continuou recusado. A tentativa de tirar fontes e arquivos não resolveu, quebrou a tela Vencedores e foi desfeita
(versão 74). Causa achada em 17/11: eram dois problemas juntos, os `.json` publicados (erro de tipo de mídia) e o tamanho
da página; e Vencedores quebrou porque `lerBase` lia a coleção numa assinatura só, cuja primeira entrega vem incompleta em
coleção grande. Hoje lê documento a documento. Continua valendo: os scripts das rotinas ficam no artefato só de scripts
(https://claude.ai/artifact/1k7uacyGKxSJ4D6ujmQDBp) e os contratos e o mercado têm cópia no banco (`base_vencedores`,
`base_mercado`), que as telas só usam se o arquivo faltar.
