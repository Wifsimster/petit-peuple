import { createHash } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, rm, stat, unlink } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { isLocalRequest } from './relay.ts';

/**
 * Saved games, kept as files on the player's machine rather than in the
 * browser: they survive a cleared browser, another browser, a reinstall.
 *
 * One file per save. Each write goes to a temporary file, is flushed to the
 * disk, then renamed over the save, the previous version being kept as `.bak`:
 * a crash or a power cut in the middle leaves either the old save or the new
 * one, never half of each. Every save carries the checksum of its content; a
 * file that no longer matches is ignored and its `.bak` is served instead.
 *
 * Mounted under /save; `req.url` arrives without that prefix.
 */

const MAX_BODY = 32 * 1024 * 1024;
const TRASH_KEPT = 10;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const KINDS = ['current', 'auto', 'manual'];

export interface SaveMeta {
  people: string | null;
  pop: number;
  day: number;
  skills: number;
}

export interface SaveHead {
  id: string;
  /** Saves of the same game share a world. */
  world: string;
  name: string;
  /** `current` is where the game was left; `auto` a rolling snapshot; `manual` one the player asked for. */
  kind: string;
  savedAt: number;
  meta: SaveMeta;
}

export interface SaveFile extends SaveHead {
  format: 1;
  /** SHA-256 of `state`. */
  checksum: string;
  /** The game state, as the JSON text the game itself wrote. */
  state: string;
}

/** Where saves live: the folder each system sets aside for an application's own data. */
export function dataDir(): string {
  if (process.env.PETIT_PEUPLE_DATA) return process.env.PETIT_PEUPLE_DATA;
  if (process.platform === 'win32') return join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'PetitPeuple');
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'PetitPeuple');
  return join(process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'), 'petit-peuple');
}

const savesDir = (): string => join(dataDir(), 'saves');
const fileOf = (id: string): string => join(savesDir(), `${id}.json`);
const settingsFile = (): string => join(dataDir(), 'settings.json');

export function checksum(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** A save as read from a request or a file, or null when it is not one. */
export function readSave(json: unknown, id: string): SaveFile | null {
  if (typeof json !== 'object' || json === null) return null;
  const o = json as Record<string, unknown>;
  if (typeof o.state !== 'string' || o.state.length < 2) return null;
  if (typeof o.world !== 'string' || !ID.test(o.world)) return null;
  if (typeof o.kind !== 'string' || !KINDS.includes(o.kind)) return null;
  if (typeof o.savedAt !== 'number' || !Number.isFinite(o.savedAt)) return null;
  const m = (typeof o.meta === 'object' && o.meta !== null ? o.meta : {}) as Record<string, unknown>;
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return {
    format: 1,
    id,
    world: o.world,
    name: typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 80) : 'Partie',
    kind: o.kind,
    savedAt: o.savedAt,
    meta: { people: typeof m.people === 'string' ? m.people.slice(0, 80) : null, pop: num(m.pop), day: num(m.day), skills: num(m.skills) },
    checksum: checksum(o.state),
    state: o.state,
  };
}

/** Writes a file so that it is either entirely the old content or entirely the new one. */
async function writeAtomic(path: string, text: string): Promise<void> {
  const tmp = `${path}.${process.pid}.tmp`;
  const handle = await open(tmp, 'w');
  try {
    await handle.writeFile(text, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  // The version being replaced stays one more turn as a spare.
  await rename(path, `${path}.bak`).catch(() => {});
  await rename(tmp, path);
}

async function readChecked(path: string, id: string): Promise<SaveFile | null> {
  try {
    const raw = JSON.parse(await readFile(path, 'utf8')) as { checksum?: unknown; state?: unknown };
    const save = readSave(raw, id);
    return save && save.checksum === raw.checksum ? save : null;
  } catch {
    return null;
  }
}

/** The save, or its spare when the file itself is damaged or missing. */
export async function loadSave(id: string): Promise<SaveFile | null> {
  return (await readChecked(fileOf(id), id)) ?? (await readChecked(`${fileOf(id)}.bak`, id));
}

// Two writes of the same save must not cross each other.
const queues = new Map<string, Promise<unknown>>();
function inTurn<T>(key: string, job: () => Promise<T>): Promise<T> {
  const next = (queues.get(key) ?? Promise.resolve()).then(job, job);
  queues.set(
    key,
    next.catch(() => {}),
  );
  return next;
}

export function storeSave(save: SaveFile): Promise<void> {
  return inTurn(save.id, async () => {
    await mkdir(savesDir(), { recursive: true });
    await writeAtomic(fileOf(save.id), JSON.stringify(save));
  });
}

export async function listSaves(): Promise<SaveHead[]> {
  const names = await readdir(savesDir()).catch(() => [] as string[]);
  const ids = new Set<string>();
  for (const name of names) {
    const m = /^(.+)\.json(\.bak)?$/.exec(name);
    if (m && ID.test(m[1]!)) ids.add(m[1]!);
  }
  const heads: SaveHead[] = [];
  for (const id of ids) {
    const save = await loadSave(id);
    if (save) heads.push({ id, world: save.world, name: save.name, kind: save.kind, savedAt: save.savedAt, meta: save.meta });
  }
  return heads.sort((a, b) => b.savedAt - a.savedAt);
}

/** Nothing is erased on the spot: a deleted save waits in `trash`, the oldest ones leaving first. */
export function removeSave(id: string): Promise<boolean> {
  return inTurn(id, async () => {
    const trash = join(dataDir(), 'trash');
    await mkdir(trash, { recursive: true });
    const moved = await rename(fileOf(id), join(trash, `${Date.now()}-${id}.json`)).then(
      () => true,
      () => false,
    );
    await unlink(`${fileOf(id)}.bak`).catch(() => {});
    const old = (await readdir(trash).catch(() => [] as string[])).sort().reverse().slice(TRASH_KEPT);
    for (const name of old) await rm(join(trash, name), { force: true });
    return moved;
  });
}

async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

let quit: (() => void) | null = null;
/** Lets the page stop the game for good once everything is on disk (only the standalone server offers it). */
export function onQuit(stop: () => void): void {
  quit = stop;
}

export async function saves(req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> {
  if (!isLocalRequest(req)) return send(res, 403, { error: 'forbidden' });
  const path = (req.url ?? '/').split(/[?#]/, 1)[0] ?? '/';
  const method = req.method ?? 'GET';
  try {
    if (path === '/' || path === '') {
      if (method !== 'GET') return send(res, 405, { error: 'method' });
      return send(res, 200, { dir: dataDir(), canQuit: quit !== null, saves: await listSaves() });
    }
    if (path === '/_quit') {
      if (method !== 'POST' || !quit) return send(res, 404, { error: 'not found' });
      send(res, 200, { ok: true });
      const stop = quit;
      // Let the answer leave, and any write still in its queue reach the disk.
      void Promise.all(queues.values()).then(() => setTimeout(stop, 150));
      return;
    }
    if (path === '/_settings') {
      if (method === 'GET') {
        const text = await readFile(settingsFile(), 'utf8').catch(() => '{}');
        return send(res, 200, JSON.parse(text));
      }
      if (method !== 'PUT') return send(res, 405, { error: 'method' });
      const body = await readBody(req);
      const json = body === null ? null : (JSON.parse(body) as unknown);
      if (typeof json !== 'object' || json === null || Array.isArray(json)) return send(res, 400, { error: 'bad settings' });
      const kept: Record<string, string> = {};
      for (const [key, value] of Object.entries(json)) if (typeof value === 'string') kept[key] = value;
      await inTurn('_settings', async () => {
        await mkdir(dataDir(), { recursive: true });
        await writeAtomic(settingsFile(), JSON.stringify(kept));
      });
      return send(res, 200, { ok: true });
    }
    const id = path.slice(1);
    if (!ID.test(id)) return next();
    if (method === 'GET') {
      const save = await loadSave(id);
      return save ? send(res, 200, save) : send(res, 404, { error: 'not found' });
    }
    if (method === 'PUT') {
      const body = await readBody(req);
      if (body === null) return send(res, 413, { error: 'too large' });
      const save = readSave(JSON.parse(body), id);
      if (!save) return send(res, 400, { error: 'bad save' });
      try {
        // What is stored must at least be the JSON object the game will read back.
        const state = JSON.parse(save.state) as unknown;
        if (typeof state !== 'object' || state === null) throw new Error('state');
      } catch {
        return send(res, 400, { error: 'bad state' });
      }
      await storeSave(save);
      const size = (await stat(fileOf(id)).catch(() => null))?.size ?? 0;
      return send(res, 200, { ok: true, savedAt: save.savedAt, size });
    }
    if (method === 'DELETE') return send(res, (await removeSave(id)) ? 200 : 404, { ok: true });
    return send(res, 405, { error: 'method' });
  } catch (err) {
    return send(res, err instanceof SyntaxError ? 400 : 500, { error: err instanceof Error ? err.message : 'error' });
  }
}
