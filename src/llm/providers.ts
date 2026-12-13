/**
 * Where the game looks for a mind, in order of preference. Kept free of
 * imports: the dev server reads this list to build its relay.
 *
 * - `cli`: a subscription already signed in on this machine through its
 *   official command-line tool (Claude Code, Codex, GitHub Copilot). The game
 *   never reads their credentials: it asks the tool itself.
 * - `http`: a local server speaking the OpenAI-compatible API.
 */
export type Provider =
  | { id: string; name: string; kind: 'cli'; bin: string }
  | { id: string; name: string; kind: 'http'; port: number };

export const PROVIDERS: readonly Provider[] = [
  { id: 'claude', name: 'Claude', kind: 'cli', bin: 'claude' },
  { id: 'codex', name: 'ChatGPT (Codex)', kind: 'cli', bin: 'codex' },
  { id: 'copilot', name: 'GitHub Copilot', kind: 'cli', bin: 'copilot' },
  { id: 'ollama', name: 'Ollama', kind: 'http', port: 11434 },
  { id: 'lmstudio', name: 'LM Studio', kind: 'http', port: 1234 },
  { id: 'llamacpp', name: 'llama.cpp', kind: 'http', port: 8080 },
  { id: 'jan', name: 'Jan', kind: 'http', port: 1337 },
  { id: 'koboldcpp', name: 'KoboldCpp', kind: 'http', port: 5001 },
  { id: 'textgen', name: 'text-generation-webui', kind: 'http', port: 5000 },
  { id: 'gpt4all', name: 'GPT4All', kind: 'http', port: 4891 },
  { id: 'vllm', name: 'vLLM', kind: 'http', port: 8000 },
];

/** Route of the dev server that forwards to a provider, avoiding any CORS setup. */
export const proxyPath = (id: string): string => `/llm/${id}`;
