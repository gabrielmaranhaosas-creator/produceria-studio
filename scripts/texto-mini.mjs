// Importações `?mini`: o arquivo entra como texto já minificado (o `?raw` do Vite embute com comentários e espaços).
// `?minigz`: o mesmo texto minificado, comprimido em gzip e em base64 (cerca de um terço do tamanho); quem importa
// descomprime na hora de usar (ver mapa-arquivo.ts). Usado pelo visor do arquivo do multiverso, que vai inteiro dentro
// do HTML baixado e não precisa pesar no Studio publicado.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { transform } from 'esbuild';

export default function textoMini() {
  return {
    name: 'texto-mini',
    enforce: 'pre',
    async resolveId(id, quem) {
      const gz = id.endsWith('?minigz');
      if (!gz && !id.endsWith('?mini')) return null;
      const r = await this.resolve(id.slice(0, gz ? -7 : -5), quem, { skipSelf: true });
      return r ? '\0mini:' + r.id + (gz ? '.minigz' : '.mini') : null; // id virtual (sem terminar em .css): o plugin de CSS do Vite não pega
    },
    async load(id) {
      if (!id.startsWith('\0mini:')) return null;
      const gz = id.endsWith('.minigz'), arq = id.slice(6, gz ? -7 : -5), loader = arq.endsWith('.css') ? 'css' : 'js';
      const { code } = await transform(readFileSync(arq, 'utf8'), { loader, minify: true, legalComments: 'none', ...(loader === 'js' ? { target: 'es2017' } : {}) });
      const texto = gz ? gzipSync(Buffer.from(code.trim(), 'utf8'), { level: 9 }).toString('base64') : code.trim();
      return `export default ${JSON.stringify(texto)};`;
    },
  };
}
