import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, relative, resolve, sep } from 'node:path';
import { isLocalRequest, relay } from './relay.ts';
import { onQuit, saves } from './saves.ts';
import { createUpdater, type Updater, type UpdateSource } from './update.ts';

/**
 * Plays the built game without Vite: serves the built page and mounts the LLM
 * relay under /llm and the saves under /save. Two hosts start it: `standalone.ts`
 * (plain `node` beside a `dist/` folder) and `sea.ts` (the single executable,
 * where the page is embedded). Like the rest of server/, nothing here may use
 * syntax that needs a real compile step.
 */

export interface Host {
  /** The folder holding the built page, when it is on disk. */
  dist?: string;
  /** The built page when it is embedded: `/index.html` gives its bytes, or null. */
  embedded?: (path: string) => Buffer | null;
  /** How this copy of the game updates itself; absent for a development checkout. */
  update?: UpdateSource;
}

let ROOT = '';
let updater: Updater = createUpdater(undefined);
/** How often a game left open asks whether something newer came out. */
const UPDATE_EVERY = 4 * 60 * 60_000;
let embedded: Host['embedded'];
// The relay spends the player's subscription: it must never be reachable from the network.
const HOST = '127.0.0.1';
const FIRST_PORT = Number.parseInt(process.env.PORT ?? '', 10) || 4173;
const PORT_TRIES = 20;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

function plain(res: ServerResponse, status: number, text: string): void {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(text);
}

/** The file a request path names inside `dist/`, or null when it points anywhere else. */
function fileFor(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const file = resolve(ROOT, `.${decoded.endsWith('/') ? `${decoded}index.html` : decoded}`);
  // Resolving first, then comparing, is what defeats `..` however it was encoded.
  return file === ROOT || file.startsWith(ROOT + sep) ? file : null;
}

async function serveFile(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return plain(res, 405, 'Méthode non autorisée');
  const file = fileFor(pathname);
  // Inside the single executable there is no folder: the page comes out of the program itself.
  const data = file && embedded ? embedded(`/${relative(ROOT, file).split(sep).join('/')}`) : null;
  const info = file && !embedded ? await stat(file).catch(() => null) : null;
  if (!file || (!data && !info?.isFile())) return plain(res, 404, 'Introuvable');
  res.writeHead(200, {
    'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': data ? data.length : info!.size,
    // Built assets carry a hash in their name; the page itself must always be fetched again.
    'cache-control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
  });
  if (req.method === 'HEAD') return void res.end();
  if (data) return void res.end(data);
  createReadStream(file)
    .on('error', () => res.destroy())
    .pipe(res);
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  // A foreign name resolving to 127.0.0.1 (DNS rebinding) must get nothing at all, not even the page.
  if (!isLocalRequest(req)) return plain(res, 403, 'Accès refusé');
  const url = req.url ?? '/';
  const pathname = url.split(/[?#]/, 1)[0] ?? '/';
  if (pathname === '/llm' || pathname.startsWith('/llm/')) {
    // The relay expects what a connect-style mount would hand it: the URL without its prefix.
    req.url = url.slice('/llm'.length) || '/';
    return relay(req, res, () => {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'not found' }));
    });
  }
  if (pathname === '/save' || pathname.startsWith('/save/')) {
    req.url = url.slice('/save'.length) || '/';
    return saves(req, res, () => plain(res, 404, 'Introuvable'));
  }
  if (pathname === '/update' || pathname.startsWith('/update/')) return update(req, res, pathname.slice('/update'.length));
  return serveFile(req, res, pathname);
}

/** Where the update stands (GET /update), asking GitHub now (POST /update/check), installing what is ready (POST /update/install). */
async function update(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
  const send = (status: number, body: unknown): void => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  if (path === '' || path === '/') return req.method === 'GET' ? send(200, updater.status()) : send(405, { error: 'method' });
  if (req.method !== 'POST') return send(405, { error: 'method' });
  if (path === '/check') return send(200, await updater.check());
  if (path === '/install') {
    const ok = updater.install();
    return send(ok ? 200 : 409, { ok, ...updater.status() });
  }
  return send(404, { error: 'not found' });
}

function openBrowser(url: string): void {
  const [bin, args]: [string, string[]] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', url]]
        : ['xdg-open', [url]];
  try {
    // A machine without a desktop simply has nothing to open: the printed address is enough.
    const child = spawn(bin, args, { stdio: 'ignore', detached: true });
    child.on('error', () => {});
    child.unref();
  } catch {
    // Same as above.
  }
}

/** Starts the game's server and opens the browser on it. */
export async function run(host: Host): Promise<void> {
  embedded = host.embedded;
  // An embedded page has no folder: any absolute path will do as the root its files are resolved against.
  ROOT = host.dist ?? resolve('/petit-peuple-dist');
  const built = embedded ? !!embedded('/index.html') : !!(await stat(resolve(ROOT, 'index.html')).catch(() => null))?.isFile();
  if (!built) {
    console.error('Le jeu n’est pas encore construit : lancez « pnpm build » (ou « pnpm start », qui le fait pour vous).');
    process.exit(1);
  }

  // An installed package keeps itself up to date from inside the game: the page shows it and the player decides when.
  updater = createUpdater(host.update);

  const server = createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) plain(res, 500, 'Erreur interne');
      else res.destroy();
    });
  });

  // « Enregistrer et quitter » : the page asks, once its game is on disk.
  onQuit(() => process.exit(0));

  let port = FIRST_PORT;
  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && port < FIRST_PORT + PORT_TRIES) {
      port += 1;
      server.listen(port, HOST);
      return;
    }
    console.error(`Impossible de démarrer le serveur : ${err.message}`);
    process.exit(1);
  });
  server.on('listening', () => {
    const url = `http://localhost:${port}/`;
    if (port !== FIRST_PORT) console.log(`Le port ${FIRST_PORT} est occupé, le suivant libre a été pris.`);
    console.log(`Petit Peuple vous attend sur ${url}`);
    console.log('Ctrl+C pour arrêter.');
    if (process.env.NO_OPEN !== '1') openBrowser(url);
    if (updater.status().state !== 'off') {
      void updater.check();
      setInterval(() => void updater.check(), UPDATE_EVERY).unref();
    }
  });
  server.listen(port, HOST);
}
