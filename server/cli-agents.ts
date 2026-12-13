import { isSea } from 'node:sea';
import { spawn } from 'node:child_process';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * Subscriptions already signed in on this machine, reached through their own
 * command-line tools. Credentials are never read here: each tool is asked,
 * with its tools for running commands or editing files switched off, in an
 * empty temporary folder.
 */
export interface CliAgent {
  id: string;
  /** Null when the tool is missing or not signed in; otherwise a short label of the account kind. */
  status(): Promise<string | null>;
  /** Models from lightest to heaviest; the game picks one from the civilisation's stage. */
  models: Array<{ id: string; size: number }>;
  ask(model: string, effort: string | undefined, system: string, user: string): Promise<Answer>;
}

export interface Answer {
  text: string;
  /** What the request used, when the tool reports it. `cost` is the pay-as-you-go price in dollars. */
  usage?: { input: number; output: number; cost?: number };
}

interface Ran {
  code: number | null;
  out: string;
  err: string;
}

/**
 * On Windows a tool installed through npm is a `.cmd` wrapper, which cannot be
 * started without a shell, and a shell must never see what the player typed.
 * So the wrapper is read for the script it starts, and that script is run
 * directly with this very Node. A real `.exe` is started as is.
 */
const launchers = new Map<string, Promise<[string, string[]]>>();
function launcher(bin: string): Promise<[string, string[]]> {
  if (process.platform !== 'win32') return Promise.resolve([bin, []]);
  let found = launchers.get(bin);
  if (!found) {
    found = new Promise((resolve) => {
      execFile('where', [bin], { windowsHide: true }, (err, stdout) => {
        const paths = err ? [] : String(stdout).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const exe = paths.find((p) => /\.exe$/i.test(p));
        if (exe) return resolve([exe, []]);
        const cmd = paths.find((p) => /\.(cmd|bat)$/i.test(p));
        if (!cmd) return resolve([bin, []]);
        readFile(cmd, 'utf8').then(
          (text) => {
            // The wrapper also mentions a node.exe that may sit beside it: that is not the tool.
            const target = [...text.matchAll(/"%(?:~dp0|dp0%)\\?([^"]+\.(?:[cm]?js|exe))"/gi)]
              .map((m) => m[1] as string)
              .find((t) => !/^node\.exe$/i.test(t));
            if (!target) return resolve([bin, []]);
            const path = join(dirname(cmd), target);
            // The single executable only ever runs the game: a script then needs the Node the tool was installed with.
            resolve(/\.exe$/i.test(path) ? [path, []] : [isSea() ? 'node' : process.execPath, [path]]);
          },
          () => resolve([bin, []]),
        );
      });
    });
    launchers.set(bin, found);
  }
  return found;
}

async function run(bin: string, args: string[], opts: { input?: string; cwd?: string; timeoutMs: number }): Promise<Ran> {
  const [program, first] = await launcher(bin);
  return start(program, [...first, ...args], opts);
}

function start(bin: string, args: string[], opts: { input?: string; cwd?: string; timeoutMs: number }): Promise<Ran> {
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let child;
    try {
      child = spawn(bin, args, { cwd: opts.cwd, stdio: ['pipe', 'pipe', 'pipe'], timeout: opts.timeoutMs, windowsHide: true });
    } catch {
      return resolve({ code: null, out, err });
    }
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', () => resolve({ code: null, out, err })); // not installed
    child.on('close', (code) => resolve({ code, out, err }));
    child.stdin.on('error', () => {});
    child.stdin.end(opts.input ?? '');
  });
}

async function scratch<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'petit-peuple-'));
  try {
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const ASK_TIMEOUT = 150_000;

const claude: CliAgent = {
  id: 'claude',
  models: [
    { id: 'haiku', size: 1 },
    { id: 'sonnet', size: 2 },
    { id: 'opus', size: 3 },
  ],
  async status() {
    const r = await run('claude', ['auth', 'status'], { timeoutMs: 15_000 });
    try {
      const info = JSON.parse(r.out) as { loggedIn?: boolean; subscriptionType?: string };
      if (!info.loggedIn) return null;
      return info.subscriptionType ? `abonnement Claude ${capital(info.subscriptionType)}` : 'compte Claude connecté';
    } catch {
      return null;
    }
  },
  async ask(model, effort, system, user) {
    return scratch(async (cwd) => {
      const args = [
        '-p',
        '--model', model,
        '--output-format', 'json',
        '--system-prompt', system,
        '--tools', '',
        '--no-session-persistence',
        '--setting-sources', '',
        '--strict-mcp-config',
        '--disable-slash-commands',
      ];
      if (effort) args.push('--effort', effort);
      const r = await run('claude', args, { input: user, cwd, timeoutMs: ASK_TIMEOUT });
      const answer = JSON.parse(r.out) as {
        is_error?: boolean;
        result?: unknown;
        total_cost_usd?: unknown;
        usage?: Record<string, unknown>;
      };
      if (answer.is_error || typeof answer.result !== 'string') throw new Error('claude: no answer');
      const n = (key: string): number => (typeof answer.usage?.[key] === 'number' ? (answer.usage[key] as number) : 0);
      return {
        text: answer.result,
        ...(answer.usage
          ? {
              usage: {
                input: n('input_tokens') + n('cache_creation_input_tokens') + n('cache_read_input_tokens'),
                output: n('output_tokens'),
                ...(typeof answer.total_cost_usd === 'number' ? { cost: answer.total_cost_usd } : {}),
              },
            }
          : {}),
      };
    });
  },
};

const codex: CliAgent = {
  id: 'codex',
  // The model is left to the account's own default: only the effort follows the civilisation.
  models: [{ id: 'défaut', size: 1 }],
  async status() {
    const r = await run('codex', ['login', 'status'], { timeoutMs: 15_000 });
    const text = `${r.out}\n${r.err}`;
    if (r.code !== 0 || !/^\s*logged in/im.test(text)) return null;
    return /chatgpt/i.test(text) ? 'abonnement ChatGPT' : 'compte OpenAI connecté';
  },
  async ask(_model, effort, system, user) {
    return scratch(async (cwd) => {
      const file = join(cwd, 'answer.txt');
      const args = ['exec', '--skip-git-repo-check', '--ephemeral', '--sandbox', 'read-only', '-C', cwd, '-o', file];
      if (effort) args.push('-c', `model_reasoning_effort="${effort}"`);
      args.push('-');
      const r = await run('codex', args, { input: `${system}\n\n${user}`, cwd, timeoutMs: ASK_TIMEOUT });
      if (r.code !== 0) throw new Error('codex: failed');
      return { text: await readFile(file, 'utf8') };
    });
  },
};

let copilotRefusesEffort = false;
const copilot: CliAgent = {
  id: 'copilot',
  models: [{ id: 'auto', size: 1 }],
  async status() {
    // The tool has no "am I signed in" command: its presence is all that can be told in advance.
    const r = await run('copilot', ['version'], { timeoutMs: 15_000 });
    return r.code === 0 ? 'outil installé, connexion vérifiée au premier message' : null;
  },
  async ask(model, effort, system, user) {
    return scratch(async (cwd) => {
      const base = [
        '-C', cwd,
        '-p', `${system}\n\n${user}`,
        '--silent',
        '--no-color',
        '--stream', 'off',
        '--model', model,
        '--no-custom-instructions',
        '--disable-builtin-mcps',
        '--no-ask-user',
        '--no-auto-update',
      ];
      const withEffort = effort && !copilotRefusesEffort ? [...base, '--reasoning-effort', effort] : base;
      let r = await run('copilot', withEffort, { cwd, timeoutMs: ASK_TIMEOUT });
      if (r.code !== 0 && withEffort !== base) {
        // Not every model takes an effort level.
        copilotRefusesEffort = true;
        r = await run('copilot', base, { cwd, timeoutMs: ASK_TIMEOUT });
      }
      if (r.code !== 0 || !r.out.trim()) throw new Error('copilot: failed');
      return { text: r.out };
    });
  },
};

export const CLI_AGENTS: readonly CliAgent[] = [claude, codex, copilot];

// Asking a tool whether it is signed in starts a process: remember the answer for a while.
const seen = new Map<string, { at: number; label: string | null }>();
export async function cliStatus(agent: CliAgent): Promise<string | null> {
  const hit = seen.get(agent.id);
  if (hit && Date.now() - hit.at < (hit.label ? 60_000 : 12_000)) return hit.label;
  const label = await agent.status();
  seen.set(agent.id, { at: Date.now(), label });
  return label;
}
