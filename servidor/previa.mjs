// Prévia local do Studio próprio: guarda em memória, sem Postgres e sem IA de verdade. node servidor/previa.mjs [porta] [semente.mjs]
// A pessoa de teste existe só neste processo; o link de entrada sai no terminal.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { criarApp, lerPagina } from './app.mjs';
import { lojaMemoria } from './loja-memoria.mjs';
import { convidar } from './acesso.mjs';
const porta = Number(process.argv[2]) || 4330;
const semente = process.argv[3] ? (await import(pathToFileURL(resolve(process.argv[3])).href)).semente : {};
const loja = lojaMemoria(semente);
const ia = async ({ mensagens, ferramentas, aoTexto }) => {
  if (ferramentas.length && mensagens.length === 1) return { conteudo: [{ type: 'tool_use', id: 't1', name: ferramentas[0].name, input: {} }], parada: 'tool_use', modelo: 'previa', entrada: 0, saida: 0 };
  const t = 'Resposta de teste da prévia local.'; for (const p of t.split(/(?= )/)) aoTexto(p);
  return { conteudo: [{ type: 'text', text: t }], parada: 'end_turn', modelo: 'previa', entrada: 0, saida: 0 };
};
criarApp({ loja, ia, pagina: lerPagina(new URL('../dist/studio.html', import.meta.url)), seguro: false }).listen(porta, '127.0.0.1');
const { token } = await convidar(loja, { nome: 'Pessoa de teste', email: 'teste@exemplo.com' });
console.log(`http://localhost:${porta}/convite?t=${token}`);
