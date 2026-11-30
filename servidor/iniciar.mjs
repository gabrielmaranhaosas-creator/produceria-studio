// Produção. Variáveis: DATABASE_URL (Postgres), PORT, ANTHROPIC_API_KEY (opcional: sem ela a IA fica desligada),
// IA_MODELO e IA_LIMITE_DIA (opcionais).
import { criarApp, lerPagina } from './app.mjs';
import { lojaPg } from './loja-pg.mjs';
import { iaAnthropic } from './ia.mjs';
if (!process.env.DATABASE_URL) { console.error('Defina DATABASE_URL.'); process.exit(1); }
const loja = await lojaPg(process.env.DATABASE_URL);
const app = criarApp({ loja, ia: process.env.ANTHROPIC_API_KEY ? iaAnthropic() : null, pagina: lerPagina(new URL('../dist/studio.html', import.meta.url)),
  limiteIA: Number(process.env.IA_LIMITE_DIA) || 200 });
const porta = Number(process.env.PORT) || 3000;
app.listen(porta, () => console.log('Studio na porta', porta));
process.on('SIGTERM', () => { app.close(); app.closeAllConnections(); loja.fechar().then(() => process.exit(0)); });
