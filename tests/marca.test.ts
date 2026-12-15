import { describe, it, expect } from 'vitest';
import { logoSvg, logoDataUri, cabecalhoMd, PROPORCAO } from '../src/lib/marca';
import { relatorio } from '../src/paginas/plugins';
import { tutorialMarkdown } from '../src/oficina/kit-plugins';

describe('Marca da PRODUCERIA nos arquivos', () => {
  it('o logo sai justo às letras, com rótulo acessível e na cor pedida', () => {
    const s = logoSvg({ cor: '#fff' });
    expect(s).toMatch(/viewBox="84 200 5460 800"/);
    expect(s).toMatch(/aria-label="PRODUCERIA"/);
    expect(s).toMatch(/fill="#fff"/);
    expect(s).toMatch(/<path d="M[\d.]/);
    expect(logoSvg({ rotulo: false })).toMatch(/aria-hidden="true"/);
    expect(PROPORCAO).toBeCloseTo(6.825, 3);
  });
  it('todo Markdown começa com o logo, a assinatura e o título', () => {
    const l = cabecalhoMd('Título', 'Contexto');
    expect(l[0]).toMatch(/^!\[PRODUCERIA\]\(data:image\/svg\+xml;base64,/);
    expect(atob(logoDataUri().split(',')[1])).toMatch(/aria-label="PRODUCERIA"/);
    expect(l).toContain('_Das ideias à produção._');
    expect(l).toContain('# Título');
    for (const md of [relatorio({}, null, '2026-12-15'), tutorialMarkdown()]) expect(md.startsWith('![PRODUCERIA](data:image/svg+xml;base64,')).toBe(true);
  });
});
