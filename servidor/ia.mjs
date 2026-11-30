// Consultas ao Claude pelo servidor: a chave (ANTHROPIC_API_KEY) nunca chega ao navegador. Uma chamada = uma rodada; o
// laço de ferramentas roda no navegador (scripts/studio-runtime.js), que devolve o conteúdo da rodada sem mexer nele.
import Anthropic from '@anthropic-ai/sdk';

const MODELO = process.env.IA_MODELO || 'claude-opus-5-5';
export function codigoDoErro(e) {
  if (e instanceof Anthropic.APIUserAbortError) return 'cancelled';
  if (e instanceof Anthropic.RateLimitError) return 'rate_limited';
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return 'not_granted';
  if (e instanceof Anthropic.APIError && (e.status === 413 || (e.status === 400 && /too long|too large/i.test(e.message)))) return 'prompt_too_large';
  return 'temporario';
}

export function iaAnthropic(cliente = new Anthropic()) {
  return async function rodada({ mensagens, ferramentas, nivel, signal, aoTexto }) {
    const s = cliente.beta.messages.stream({
      model: MODELO,
      max_tokens: 64000,
      output_config: { effort: nivel === 'complex' ? 'high' : 'medium' },
      // Recusa do classificador: o próprio serviço refaz o pedido no modelo indicado para o caso.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      cache_control: { type: 'ephemeral' },
      messages: mensagens,
      ...(ferramentas?.length ? { tools: ferramentas } : {}),
    }, { signal });
    s.on('text', (d) => aoTexto(d));
    const m = await s.finalMessage();
    const u = m.usage;
    return { conteudo: m.content, parada: m.stop_reason, modelo: m.model,
      entrada: u.input_tokens + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), saida: u.output_tokens };
  };
}
