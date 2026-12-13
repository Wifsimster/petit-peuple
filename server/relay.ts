import type { IncomingMessage, ServerResponse } from 'node:http';
import { PROVIDERS } from '../src/llm/providers.ts';
import { CLI_AGENTS, cliStatus } from './cli-agents.ts';

// LLM_URL=http://host:port points the game at a server that is not on a usual local port.
const custom = process.env.LLM_URL?.replace(/\/+$/, '');
/** Whether a custom target was given; the build bakes it in so the game knows to offer it. */
export const hasCustomTarget = Boolean(custom);

const targets = new Map<string, string>();
for (const p of PROVIDERS) if (p.kind === 'http') targets.set(p.id, `http://127.0.0.1:${p.port}`);
if (custom) targets.set('custom', custom);

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

const LOCAL_NAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLocalName(host: string | undefined): boolean {
  if (!host) return false;
  return LOCAL_NAMES.has(host.toLowerCase().replace(/:\d+$/, ''));
}

/**
 * The relay spends the player's own subscription, so only a page served from
 * this machine may use it. The Host check stops DNS rebinding (a foreign name
 * resolving to 127.0.0.1); the Origin check stops another site open in the
 * same browser from posting here blindly.
 */
export function isLocalRequest(req: IncomingMessage): boolean {
  if (!isLocalName(req.headers.host)) return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  try {
    return isLocalName(new URL(origin).host);
  } catch {
    return false;
  }
}

/**
 * Everything the game calls a mind is reached through /llm/<provider>/v1/...,
 * with the same two routes whatever is behind: a local server (forwarded as
 * is, so no CORS setup, and a closed port is a quiet 502) or a signed-in
 * command-line tool (asked through a child process).
 *
 * `req.url` is expected without the `/llm` prefix, as a connect-style mount
 * hands it over.
 */
export async function relay(req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> {
  const match = /^\/([\w-]+)(\/.*)$/.exec(req.url ?? '');
  if (!match) return next();
  if (!isLocalRequest(req)) return send(res, 403, { error: 'forbidden' });
  const [, id, path] = match as unknown as [string, string, string];
  try {
    const agent = CLI_AGENTS.find((a) => a.id === id);
    if (agent) {
      const account = await cliStatus(agent);
      if (!account) return send(res, 502, { error: 'unavailable' });
      if (path === '/v1/models') return send(res, 200, { data: agent.models, account });
      if (path !== '/v1/chat/completions') return send(res, 404, { error: 'not found' });
      const body = JSON.parse((await readBody(req)).toString('utf8')) as {
        model?: string;
        max_tokens?: number;
        reasoning_effort?: string;
        messages?: Array<{ role: string; content: string }>;
      };
      const say = (content: string, usage?: { input: number; output: number; cost?: number }): void =>
        send(res, 200, {
          choices: [{ message: { role: 'assistant', content } }],
          ...(usage ? { usage: { prompt_tokens: usage.input, completion_tokens: usage.output, cost_usd: usage.cost } } : {}),
        });
      // "Load the model" requests mean nothing for a hosted model: do not spend the subscription on them.
      if (body.max_tokens === 1) return say('ok');
      const system = body.messages?.find((m) => m.role === 'system')?.content ?? '';
      const user = body.messages?.filter((m) => m.role === 'user').map((m) => m.content).join('\n\n') ?? '';
      const model = agent.models.find((m) => m.id === body.model)?.id ?? (agent.models[0]?.id as string);
      const effort = ['low', 'medium', 'high'].includes(body.reasoning_effort ?? '') ? body.reasoning_effort : undefined;
      const answer = await agent.ask(model, effort, system, user);
      return say(answer.text, answer.usage);
    }
    const target = targets.get(id);
    if (!target) return next();
    const sent = await readBody(req);
    const upstream = await fetch(target + path, {
      method: req.method,
      headers: { 'content-type': 'application/json' },
      body: sent.length ? new Uint8Array(sent) : undefined,
      signal: AbortSignal.timeout(180_000),
    });
    res.writeHead(upstream.status, { 'content-type': upstream.headers.get('content-type') ?? 'application/json' });
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch {
    if (!res.headersSent) send(res, 502, { error: 'unreachable' });
  }
}
