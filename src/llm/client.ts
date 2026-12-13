import { PROVIDERS, proxyPath } from './providers';
import type { Usage } from './usage';

export interface ModelInfo {
  id: string;
  /** Rough size in billions of parameters: only used to order models from light to heavy. */
  size: number;
}

/** A local server that answered, with its chat models from lightest to heaviest. */
export interface Connection {
  providerId: string;
  providerName: string;
  /** Base URL in front of /v1/... */
  base: string;
  models: ModelInfo[];
  /** What kind of account answers, for a signed-in subscription ("abonnement Claude Max"). */
  account?: string;
  /** Set once the server refused the `reasoning_effort` field, so it is not sent again. */
  noReasoning?: boolean;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface Candidate {
  id: string;
  name: string;
  base: string;
}

export type Reasoning = 'low' | 'medium' | 'high';

/** Where to look, in order of preference. */
export function defaultCandidates(): Candidate[] {
  const list: Candidate[] = PROVIDERS.map((p) => ({ id: p.id, name: p.name, base: proxyPath(p.id) }));
  if (typeof __LLM_CUSTOM__ !== 'undefined' && __LLM_CUSTOM__) {
    list.unshift({ id: 'custom', name: 'Serveur LLM_URL', base: proxyPath('custom') });
  }
  return list;
}

const NOT_CHAT = /embed|rerank|whisper|tts|clip|bge-|nomic/i;

/**
 * Guesses a model's weight from its name ("llama3.2:3b", "qwen2.5-7b-instruct",
 * "gemma3n:e4b", "phi-4-mini"…). A model that says nothing counts as mid-sized.
 */
export function guessSize(id: string): number {
  const name = id.toLowerCase();
  const billions = /(?:^|[^a-z0-9.])e?(\d+(?:\.\d+)?)b(?![a-z0-9])/.exec(name);
  if (billions) return Number(billions[1]);
  const millions = /(?:^|[^a-z0-9.])(\d+)m(?![a-z0-9])/.exec(name);
  if (millions) return Number(millions[1]) / 1000;
  if (/nano|tiny|smol/.test(name)) return 1;
  if (/mini|small/.test(name)) return 3;
  if (/large|big/.test(name)) return 30;
  return 8;
}

async function getJson(url: string, timeoutMs: number): Promise<unknown> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

async function probe(c: Candidate, timeoutMs: number): Promise<Connection | null> {
  const body = await getJson(`${c.base}/v1/models`, timeoutMs);
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return null;
  const declared = new Map<string, number>();
  const ids: string[] = [];
  for (const m of data as Array<{ id?: unknown; size?: unknown }>) {
    if (typeof m.id !== 'string' || NOT_CHAT.test(m.id)) continue;
    ids.push(m.id);
    if (typeof m.size === 'number') declared.set(m.id, m.size);
  }
  if (!ids.length) return null;
  const account = (body as { account?: unknown }).account;
  // Ollama knows the real size of what it serves: better than a guess from the name.
  const weights = new Map<string, number>();
  if (c.id === 'ollama') {
    const tags = (await getJson(`${c.base}/api/tags`, timeoutMs)) as { models?: Array<{ name?: unknown; size?: unknown }> } | null;
    for (const m of tags?.models ?? []) {
      if (typeof m.name === 'string' && typeof m.size === 'number' && m.size > 0) weights.set(m.name, m.size / 0.7e9);
    }
  }
  const models = ids
    .map((id) => ({ id, size: declared.get(id) ?? weights.get(id) ?? guessSize(id) }))
    .sort((a, b) => a.size - b.size || a.id.localeCompare(b.id));
  return { providerId: c.id, providerName: c.name, base: c.base, models, ...(typeof account === 'string' ? { account } : {}) };
}

/** Probes every known local server at once and returns those that offer a chat model. */
export async function detectAll(candidates: Candidate[] = defaultCandidates(), timeoutMs = 8000): Promise<Connection[]> {
  const found = await Promise.all(candidates.map((c) => probe(c, timeoutMs)));
  return found.filter((c): c is Connection => c !== null);
}

/** Reasoning models think out loud before answering: only the answer matters here. */
export function stripThinking(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^[\s\S]*<\/think>/i, '')
    .trim();
}

function readUsage(raw: unknown): Usage | null {
  if (!raw || typeof raw !== 'object') return null;
  const u = raw as { prompt_tokens?: unknown; completion_tokens?: unknown; cost_usd?: unknown };
  if (typeof u.prompt_tokens !== 'number' && typeof u.completion_tokens !== 'number') return null;
  return {
    input: typeof u.prompt_tokens === 'number' ? u.prompt_tokens : 0,
    output: typeof u.completion_tokens === 'number' ? u.completion_tokens : 0,
    ...(typeof u.cost_usd === 'number' ? { cost: u.cost_usd } : {}),
  };
}

export interface ChatOptions {
  maxTokens: number;
  temperature: number;
  timeoutMs: number;
  /** How hard a reasoning model should think. Servers that do not know the field are asked again without it. */
  reasoning?: Reasoning;
  /** Told what an answered request used; null when the server does not say. */
  onUsage?: (usage: Usage | null) => void;
}

export async function chat(conn: Connection, model: string, messages: ChatMessage[], opts: ChatOptions): Promise<string> {
  const deadline = AbortSignal.timeout(opts.timeoutMs);
  const post = (withReasoning: boolean): Promise<Response> =>
    fetch(`${conn.base}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: opts.maxTokens,
        temperature: opts.temperature,
        stream: false,
        ...(withReasoning ? { reasoning_effort: opts.reasoning } : {}),
      }),
      signal: deadline,
    });
  const wantsReasoning = !!opts.reasoning && !conn.noReasoning;
  let res = await post(wantsReasoning);
  if (wantsReasoning && (res.status === 400 || res.status === 422)) {
    conn.noReasoning = true;
    res = await post(false);
  }
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
  const body: unknown = await res.json();
  const content = (body as { choices?: Array<{ message?: { content?: unknown } }> }).choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new Error('LLM: réponse sans contenu');
  opts.onUsage?.(readUsage((body as { usage?: unknown }).usage));
  return stripThinking(content);
}
