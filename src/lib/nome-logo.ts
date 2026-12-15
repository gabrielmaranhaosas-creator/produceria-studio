/**
 * O PTYPE (fonte dos títulos do Studio) só tem maiúsculas, então "PRODUCERIA" sairia com o I maiúsculo.
 * Em todo texto escrito nessa fonte, o nome vira o desenho da logo (casca/logo.svg), com o i minúsculo,
 * na altura da letra e na cor do texto. O leitor de tela continua lendo "PRODUCERIA".
 */
import { logoSvg } from './marca';

const NOME = /\bPRODUCERIA\b/i;
const PULAR = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'OPTION', 'TITLE', 'INPUT', 'SELECT', 'CODE', 'PRE']);
let desenho = '';

const emPtype = (el: Element) => /PTYPE/i.test(getComputedStyle(el).fontFamily);

/** Troca o nome nos nós de texto de `no` (e abaixo dele) que estão na fonte dos títulos. Devolve quantos trocou. */
export function trocarNomePorLogo(no: Node): number {
  if (!desenho) desenho = logoSvg({ rotulo: false });
  const textos: Text[] = [];
  if (no.nodeType === 3) textos.push(no as Text);
  else if (no.nodeType === 1 || no.nodeType === 11) {
    if (!NOME.test(no.textContent || '')) return 0;
    const andar = (n: Node) => { for (let c = n.firstChild; c; c = c.nextSibling) { if (c.nodeType === 3) { if (NOME.test(c.nodeValue || '')) textos.push(c as Text); } else if (c.nodeType === 1 && !PULAR.has((c as Element).tagName)) andar(c); } };
    andar(no);
  }
  let n = 0;
  for (const t of textos) {
    const pai = t.parentElement;
    if (!pai || !NOME.test(t.nodeValue || '') || PULAR.has(pai.tagName) || pai.closest('svg,[contenteditable="true"],.nm-logo') || !emPtype(pai)) continue;
    const partes = (t.nodeValue || '').split(/(\bPRODUCERIA\b)/i), frag = document.createDocumentFragment();
    for (const p of partes) {
      if (!p) continue;
      if (NOME.test(p) && p.length === 10) {
        const s = document.createElement('span');
        s.className = 'nm-logo'; s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'PRODUCERIA'); s.innerHTML = desenho;
        frag.appendChild(s); n++;
      } else frag.appendChild(document.createTextNode(p));
    }
    t.replaceWith(frag);
  }
  return n;
}

/** Vigia a página: tudo o que aparecer depois também recebe a troca. */
export function vigiarNomeLogo(raiz: Node = document.body): MutationObserver {
  if (!document.getElementById('nm-logo-css')) {
    const st = document.createElement('style');
    st.id = 'nm-logo-css';
    st.textContent = '.nm-logo{display:inline-block;vertical-align:baseline;line-height:0;white-space:nowrap;margin:0 .06em 0 .1em}.nm-logo svg{display:block;height:.8em;width:auto;fill:currentColor}';
    document.head.appendChild(st);
  }
  trocarNomePorLogo(raiz);
  const ob = new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'characterData') trocarNomePorLogo(m.target);
      else m.addedNodes.forEach((a) => trocarNomePorLogo(a));
    }
  });
  ob.observe(raiz, { childList: true, subtree: true, characterData: true });
  return ob;
}
