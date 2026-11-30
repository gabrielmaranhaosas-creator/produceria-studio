// Convida alguém: DATABASE_URL=... node servidor/convite.mjs "Nome" email [equipe|admin|rotina] [https://endereco]
// Imprime o link em que a própria pessoa cria a senha (vale 7 dias, uma vez). Para "rotina", imprime a chave de acesso.
import { lojaPg } from './loja-pg.mjs';
import { convidar } from './acesso.mjs';
const [nome, email, papel = 'equipe', site = 'http://localhost:3000'] = process.argv.slice(2);
if (!nome || !/@/.test(email || '') || !['equipe', 'admin', 'rotina'].includes(papel)) { console.error('Uso: convite.mjs "Nome" email [equipe|admin|rotina] [site]'); process.exit(1); }
const loja = await lojaPg(process.env.DATABASE_URL);
const { token } = await convidar(loja, { nome, email, papel });
console.log(papel === 'rotina' ? token : `${site}/convite?t=${token}`);
await loja.fechar();
