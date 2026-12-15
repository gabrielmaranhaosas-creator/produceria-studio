declare module '*.css?inline' { const css: string; export default css; }
declare module '*?raw' { const texto: string; export default texto; }
declare module '*?mini' { const texto: string; export default texto; }
/** Texto minificado, em gzip e base64: descomprimir antes de usar. */
declare module '*?minigz' { const base64: string; export default base64; }
interface ImportMeta {
  /** Vite: carrega vários arquivos de uma vez (usado com { query: '?raw', import: 'default', eager: true }). */
  glob(padrao: string | string[], opcoes?: { query?: string; import?: string; eager?: boolean }): Record<string, unknown>;
}
