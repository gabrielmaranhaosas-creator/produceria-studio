// Senhas, sessões e convites. A senha só existe como resumo (scrypt); sessão, convite e chave de rotina só como SHA-256.
import { scrypt as _s, randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(_s);
export const DIA = 86400000;
export const resumo = (t) => createHash('sha256').update(String(t)).digest('hex');
export const novoToken = () => randomBytes(32).toString('base64url');
export const novoId = () => randomBytes(16).toString('hex');

export async function resumirSenha(senha) {
  const sal = randomBytes(16);
  return `${sal.toString('hex')}:${(await scrypt(senha, sal, 64)).toString('hex')}`;
}
export async function conferirSenha(senha, guardada) {
  // Sem cadastro, gasta o mesmo tempo: quem tenta entrar não descobre quais e-mails existem.
  const [sal, alvo] = (guardada || `${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
  const r = await scrypt(String(senha), Buffer.from(sal, 'hex'), 64);
  return timingSafeEqual(r, Buffer.from(alvo, 'hex')) && !!guardada;
}
export async function emitir(loja, tipo, pessoa, dias) {
  const t = novoToken();
  await loja.guardarChave({ resumo: resumo(t), tipo, pessoa, vence: new Date(Date.now() + dias * DIA) });
  return t;
}
export async function convidar(loja, { nome, email, papel = 'equipe' }) {
  email = email.trim().toLowerCase();
  const ja = await loja.pessoaPorEmail(email);
  const p = ja || { id: novoId(), nome, email, papel, senha: null, ativa: true };
  if (!ja) await loja.salvarPessoa(p);
  return { pessoa: p, token: papel === 'rotina' ? await emitir(loja, 'rotina', p.id, 365) : await emitir(loja, 'convite', p.id, 7) };
}
