/**
 * Auto-rename: generates a short session title using the cheapest available model.
 *
 * Strategy: try the cheapest models first (by cost). If 2 attempts fail,
 * fall back to the cheapest model from the session's own provider (known to work).
 *
 * Routes the LLM call through ModelRuntime.completeSimple, which resolves auth
 * and provider routing the same way the real agent does.
 */
import type { Api, Model, ProviderHeaders } from '@earendil-works/pi-ai';
import type { ExtensionRunner, ModelRuntime } from '@earendil-works/pi-coding-agent';

interface Message {
  role: 'user' | 'assistant';
  text: string;
}

const SYSTEM_PROMPT = `You are a session title generator. Given conversation messages, output a concise title (max 10 words) in the same language as the user's messages. Only capitalize the first letter of the title. Output ONLY the title, no quotes, no explanation.`;

/** APIs that only work with tools / coding workflows — not suitable for simple text gen. */
const EXCLUDED_APIS = new Set(['openai-codex-responses']);

export const MAX_GLOBAL_ATTEMPTS = 2;

/** Cheapest first, but models with a non-zero cost come before zero-cost ones. */
export function getCandidatesByCost(available: readonly Model<Api>[]): Model<Api>[] {
  const candidates = available.filter((m) => {
    if (!m.input.includes('text')) return false;
    if (EXCLUDED_APIS.has(m.api)) return false;
    return true;
  });

  candidates.sort((a, b) => {
    const costA = a.cost.input + a.cost.output;
    const costB = b.cost.input + b.cost.output;
    const hasRealCostA = costA > 0 ? 0 : 1;
    const hasRealCostB = costB > 0 ? 0 : 1;
    if (hasRealCostA !== hasRealCostB) return hasRealCostA - hasRealCostB;
    return costA - costB;
  });

  return candidates;
}

export function getCheapestSameProvider(
  candidates: Model<Api>[],
  sessionProvider: string,
): Model<Api> | null {
  return candidates.find((m) => m.provider === sessionProvider) ?? null;
}

async function tryGenerate(
  model: Model<Api>,
  conversationText: string,
  modelRuntime: ModelRuntime,
  transformHeaders?: (headers: ProviderHeaders) => Promise<ProviderHeaders>,
): Promise<string | null> {
  try {
    const result = await modelRuntime.completeSimple(
      model,
      {
        systemPrompt: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: conversationText, timestamp: Date.now() }],
      },
      {
        maxTokens: 30,
        temperature: 0.3,
        transformHeaders,
      },
    );

    if (result.stopReason === 'error') return null;

    const title = result.content
      .filter((c) => c.type === 'text')
      .map((c) => c.text)
      .join('')
      .trim()
      .replace(/^["']|["']$/g, '');

    return title || null;
  } catch {
    return null;
  }
}

export async function generateSessionTitle(
  messages: Message[],
  modelRuntime: ModelRuntime,
  sessionProvider?: string,
  extensionRunner?: ExtensionRunner,
): Promise<string | null> {
  const available = await modelRuntime.getAvailable();
  // Never route a title call through the cursor provider: pi-cursor-sdk binds
  // it into the session's own Cursor agent, and a second send landing mid-turn
  // kills the active run's stream. autoRenameOnce already skips cursor
  // sessions; this keeps a non-cursor session from picking a cursor model as
  // its cheapest candidate (and makes the same-provider fallback a no-op for
  // cursor sessions).
  const candidates = getCandidatesByCost(available).filter((m) => m.provider !== 'cursor');
  if (candidates.length === 0) return null;

  // Providers like Cursor reject bare completeSimple calls unless the request
  // went through their before_provider_headers handler (same as the agent loop).
  const transformHeaders =
    extensionRunner && extensionRunner.hasHandlers('before_provider_headers')
      ? (headers: ProviderHeaders) => extensionRunner.emitBeforeProviderHeaders(headers)
      : undefined;

  const conversationText = messages
    .slice(0, 4)
    .map((m) => `${m.role}: ${m.text.slice(0, 200)}`)
    .join('\n')
    .slice(0, 1000);

  const tried = new Set<string>();
  let attempts = 0;
  for (const model of candidates) {
    if (attempts >= MAX_GLOBAL_ATTEMPTS) break;
    const key = model.provider + '/' + model.id;
    if (tried.has(key)) continue;
    tried.add(key);
    attempts++;

    const title = await tryGenerate(model, conversationText, modelRuntime, transformHeaders);
    if (title) return title;
  }

  // The session's own provider is known to work.
  if (sessionProvider) {
    const fallback = getCheapestSameProvider(candidates, sessionProvider);
    if (fallback && !tried.has(fallback.provider + '/' + fallback.id)) {
      return tryGenerate(fallback, conversationText, modelRuntime, transformHeaders);
    }
  }

  return null;
}
