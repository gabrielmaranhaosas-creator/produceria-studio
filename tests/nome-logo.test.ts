// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { trocarNomePorLogo, vigiarNomeLogo } from '../src/lib/nome-logo';

describe('Nome PRODUCERIA nos títulos', () => {
  it('na fonte dos títulos vira a logo; no texto comum fica escrito', () => {
    document.body.innerHTML = '<h2 style="font-family:PTYPE,Arial">Diretora Comercial da PRODUCERIA</h2><p style="font-family:Arial">Fale com a PRODUCERIA.</p><textarea style="font-family:PTYPE">PRODUCERIA</textarea>';
    expect(trocarNomePorLogo(document.body)).toBe(1);
    const h = document.querySelector('h2')!;
    expect(h.textContent).toBe('Diretora Comercial da ');
    expect(h.querySelector('.nm-logo[role="img"][aria-label="PRODUCERIA"] svg')).not.toBeNull();
    expect(document.querySelector('p')!.textContent).toBe('Fale com a PRODUCERIA.');
    expect(document.querySelector('textarea')!.value).toBe('PRODUCERIA');
  });
  it('o que aparece depois também é trocado', async () => {
    document.body.innerHTML = '';
    const ob = vigiarNomeLogo(document.body);
    document.body.insertAdjacentHTML('beforeend', '<h1 style="font-family:PTYPE">PRODUCERIA e PRODUCERIA</h1>');
    await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelectorAll('h1 .nm-logo').length).toBe(2);
    expect(document.getElementById('nm-logo-css')).not.toBeNull();
    ob.disconnect();
  });
});
