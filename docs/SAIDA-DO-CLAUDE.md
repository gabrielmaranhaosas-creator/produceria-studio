# Saída do claude.ai

Até a virada, o Studio do claude.ai é o oficial. O novo é construído ao lado e só assume com os dados conferidos.

## Como ficou

| No Claude | Fora do Claude | Situação (30/11/2026) |
|---|---|---|
| Página publicada | `dist/studio.html`, servida por `servidor/app.mjs` | pronto, no ar no ensaio |
| Conta do Claude | login por pessoa: convite, senha própria, papel e acesso que se corta na hora | pronto |
| Banco compartilhado | Postgres, esquema `studio` (`servidor/esquema.sql`), com histórico de quem mudou o quê | pronto; ensaiado no Neon (banco `studio_ensaio`) |
| Atualização ao vivo | aviso do servidor às telas abertas | pronto |
| IA da página | API da Anthropic pelo servidor, com limite de uso por pessoa | pronto; testado só com resposta simulada |
| Arquivos | guardados no Postgres, até 400 MB | pronto; não há arquivo enviado a copiar |
| Gmail (rascunho e conferência) | conexão Google da conta da Produceria | falta |
| Rotinas na nuvem | chave própria de rotina, gravando pela mesma entrada do Studio | entrada pronta; rotinas não movidas |
| Backup semanal no Drive | rotina lendo o Postgres | falta |

O que falta na tela: botão Sair, gestão de pessoas, trocar senha esquecida e os textos "abra no Claude".

## Etapas

1. **Ensaio.** Servidor e banco novos, com cópia dos dados. Roda o SQL, importa (`servidor/importar.mjs`), confere documento a documento. Banco feito em 30/11/2026: 27 coleções, 3.367 documentos, nenhum faltando ou diferente; 18 telas abertas com esses dados. No ar no Render desde 30/11/2026 (serviço `produceria-studio-ensaio`, publicação manual): login por convite usado de verdade, telas abertas sem erro, Vencedores em cerca de 5 s na primeira abertura e 0,1 s depois. **Concluído.**
2. **Pessoas e IA.** Convida a equipe, liga a chave da IA com teto de gasto.
3. **Gmail e rotinas.** Uma rotina por vez, com as duas escritas comparadas por alguns dias.
4. **Virada.** Última importação, rotinas apontadas para o novo, o do Claude fica só para consulta.
5. **Depois.** Desligar a cópia de consulta e a atualização diária. Apagar o do Claude só com ordem expressa.

## Comandos

- Prévia sem banco: `npm run build && node servidor/previa.mjs`
- Produção: `node servidor/iniciar.mjs` (`DATABASE_URL`, `PORT`, `ANTHROPIC_API_KEY`, `IA_MODELO`, `IA_LIMITE_DIA`)
- Convidar: `node servidor/convite.mjs "Nome" email equipe https://endereco`
- Importar e conferir: `node servidor/importar.mjs PASTA` e depois com `--conferir`

A chave da IA, a senha do banco e as chaves de rotina ficam só nas variáveis do servidor: este repositório é público.
