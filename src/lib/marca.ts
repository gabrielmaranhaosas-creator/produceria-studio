/**
 * A marca da PRODUCERIA em um lugar só: o mesmo desenho do topo do Studio (casca/logo.svg) vai para todo arquivo que o
 * Studio gera. Cada formato recebe a versão que consegue mostrar:
 * - HTML (mapa do multiverso): SVG embutido, na cor do texto;
 * - PDF: o mesmo traçado como vetor (em saidas.ts);
 * - Excel: PNG desenhado a partir do SVG, na capa;
 * - Markdown (propostas, SWOT, tutoriais): imagem em data URI, com "PRODUCERIA" como texto alternativo.
 * CSV e e-mail não levam imagem: o CSV é dado puro, e o Gmail descarta SVG e imagens embutidas.
 */
import logo from '../casca/logo.svg?raw';

export const ASSINATURA = 'Das ideias à produção.';

/** As letras ocupam x 84 a 5544 e y 200 a 1000 no desenho: a caixa justa, sem a sobra do topo do Studio. */
const CAIXA = { x: 84, y: 200, w: 5460, h: 800 };
const TRACO = () => logo.match(/ d="([^"]+)"/)?.[1] || '';

/** O logo como SVG justo às letras. `cor` vale qualquer cor CSS; o padrão segue a cor do texto em volta. */
export function logoSvg({ cor = 'currentColor', rotulo = true, classe = '' }: { cor?: string; rotulo?: boolean; classe?: string } = {}): string {
  const a11y = rotulo ? 'role="img" aria-label="PRODUCERIA"' : 'aria-hidden="true" focusable="false"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${CAIXA.x} ${CAIXA.y} ${CAIXA.w} ${CAIXA.h}"${classe ? ` class="${classe}"` : ''} ${a11y}><path d="${TRACO()}" fill="${cor}" fill-rule="evenodd"/></svg>`;
}

/** Proporção largura / altura do logo justo, para quem precisa reservar espaço. */
export const PROPORCAO = CAIXA.w / CAIXA.h;

const base64 = (s: string) => {
  const b = new TextEncoder().encode(s);
  let t = '';
  for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(t);
};

/** O logo como data URI (SVG em preto), para Markdown e onde só cabe um endereço de imagem. */
export const logoDataUri = (cor = '#000') => `data:image/svg+xml;base64,${base64(logoSvg({ cor }))}`;

/**
 * Cabeçalho padrão de todo Markdown do Studio: logo, assinatura e, se houver, o título e a linha de contexto.
 * Onde o leitor não mostra a imagem, aparece "PRODUCERIA" no lugar.
 */
export function cabecalhoMd(titulo?: string, contexto?: string): string[] {
  const l = [`![PRODUCERIA](${logoDataUri()})`, '', `_${ASSINATURA}_`, ''];
  if (titulo) l.push(`# ${titulo}`);
  if (contexto) l.push(contexto);
  if (titulo || contexto) l.push('');
  return l;
}

/** O logo em PNG (para o Excel), desenhado num canvas; null fora do navegador. Altura em pixels; fundo transparente. */
export async function logoPng(altura = 120, cor = '#fff'): Promise<{ dados: Uint8Array; w: number; h: number } | null> {
  try {
    if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
    const h = Math.round(altura), w = Math.round(altura * PROPORCAO);
    const img = new Image();
    img.src = logoDataUri(cor);
    await img.decode();
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const x = cv.getContext('2d');
    if (!x) return null;
    x.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/png'));
    return blob ? { dados: new Uint8Array(await blob.arrayBuffer()), w, h } : null;
  } catch { return null; }
}
