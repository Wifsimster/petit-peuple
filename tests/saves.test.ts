import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { saves } from '../server/saves.ts';
import { AUTO_SLOTS, defaultName, metaOf, nextAutoSlot, pickResume, type SaveHead } from '../src/save/saves';
import { deserialize, serialize } from '../src/sim/save';
import { createGame } from '../src/sim/sim';

const dir = mkdtempSync(join(tmpdir(), 'petit-peuple-saves-'));
let server: Server;
let base = '';

beforeAll(async () => {
  process.env.PETIT_PEUPLE_DATA = dir;
  server = createServer((req, res) => {
    req.url = (req.url ?? '/').slice('/save'.length) || '/';
    void saves(req, res, () => void res.writeHead(404).end());
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/save`;
});
afterAll(() => {
  server.close();
  delete process.env.PETIT_PEUPLE_DATA;
  rmSync(dir, { recursive: true, force: true });
});

const put = (id: string, body: unknown) =>
  fetch(`${base}/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const head = (over: Partial<SaveHead>): SaveHead => ({
  id: 'w1-current', world: 'w1', name: 'x', kind: 'current', savedAt: 1000, meta: { people: null, pop: 3, day: 1, skills: 0 }, ...over,
});

describe('saves on disk', () => {
  const state = createGame(7);
  state.savedAt = 5000;
  const body = { world: 'w1', name: 'Mon village', kind: 'manual', savedAt: 5000, meta: metaOf(state), state: serialize(state) };

  it('gives back exactly the game that was saved', async () => {
    expect((await put('w1-m-a', body)).status).toBe(200);
    const back = (await (await fetch(`${base}/w1-m-a`)).json()) as { state: string; name: string };
    expect(back.name).toBe('Mon village');
    expect(back.state).toBe(serialize(state));
    expect(deserialize(back.state)?.settlers.length).toBe(state.settlers.length);
  });

  it('lists saves, newest first, without their content', async () => {
    await put('w1-current', { ...body, kind: 'current', savedAt: 9000 });
    const list = (await (await fetch(`${base}/`)).json()) as { dir: string; saves: Array<SaveHead & { state?: string }> };
    expect(list.dir).toBe(dir);
    expect(list.saves.map((s) => s.id)).toEqual(['w1-current', 'w1-m-a']);
    expect(list.saves[0]!.state).toBeUndefined();
  });

  it('serves the spare copy when the file is damaged', async () => {
    await put('w1-m-a', { ...body, name: 'Deuxième' });
    const file = join(dir, 'saves', 'w1-m-a.json');
    writeFileSync(file, readFileSync(file, 'utf8').slice(0, 200));
    const back = (await (await fetch(`${base}/w1-m-a`)).json()) as { name: string };
    expect(back.name).toBe('Mon village');
  });

  it('notices a save whose content was altered', async () => {
    await put('w1-m-b', body);
    await put('w1-m-b', { ...body, name: 'Récente' });
    const file = join(dir, 'saves', 'w1-m-b.json');
    const stored = JSON.parse(readFileSync(file, 'utf8')) as { state: string };
    stored.state = stored.state.replace('"time":', '"time" :');
    writeFileSync(file, JSON.stringify(stored));
    expect(((await (await fetch(`${base}/w1-m-b`)).json()) as { name: string }).name).toBe('Mon village');
  });

  it('refuses what is not a save', async () => {
    expect((await put('w1-m-c', { ...body, state: 'not json' })).status).toBe(400);
    expect((await put('w1-m-c', { ...body, kind: 'other' })).status).toBe(400);
    expect((await put('w1-m-c', { ...body, world: '../x' })).status).toBe(400);
    expect((await fetch(`${base}/..%2Fsettings`)).status).toBe(404);
    expect((await fetch(`${base}/w1-m-c`)).status).toBe(404);
  });

  it('refuses a page that is not served from this machine', async () => {
    const res = await fetch(`${base}/`, { headers: { origin: 'https://evil.example.com' } });
    expect(res.status).toBe(403);
  });

  it('moves a deleted save to the trash', async () => {
    expect((await fetch(`${base}/w1-m-a`, { method: 'DELETE' })).status).toBe(200);
    expect((await fetch(`${base}/w1-m-a`)).status).toBe(404);
  });

  it('keeps settings', async () => {
    await fetch(`${base}/_settings`, { method: 'PUT', body: JSON.stringify({ 'petit-peuple-mind': 'claude', bad: 3 }) });
    expect(await (await fetch(`${base}/_settings`)).json()).toEqual({ 'petit-peuple-mind': 'claude' });
  });
});

describe('choosing what to resume and where to autosave', () => {
  it('resumes from disk only when it is more recent', () => {
    const saves = [head({ savedAt: 5000 }), head({ id: 'w2-current', world: 'w2', savedAt: 8000 }), head({ id: 'w1-m-z', kind: 'manual', savedAt: 9999 })];
    expect(pickResume(0, saves)?.id).toBe('w2-current');
    expect(pickResume(7500, saves)).toBeNull();
    expect(pickResume(8000, saves)).toBeNull();
    expect(pickResume(0, [])).toBeNull();
  });

  it('fills the rolling slots, then replaces the oldest', () => {
    const auto = (i: number, savedAt: number) => head({ id: `w1-auto-${i}`, kind: 'auto', savedAt });
    expect(nextAutoSlot('w1', [])).toBe('w1-auto-0');
    expect(nextAutoSlot('w1', [auto(0, 10)])).toBe('w1-auto-1');
    expect(AUTO_SLOTS).toBe(3);
    expect(nextAutoSlot('w1', [auto(0, 30), auto(1, 10), auto(2, 20)])).toBe('w1-auto-1');
    expect(nextAutoSlot('w2', [auto(0, 30), auto(1, 10), auto(2, 20)])).toBe('w2-auto-0');
  });

  it('names a save after the people and the day', () => {
    expect(defaultName({ people: null, pop: 3, day: 4, skills: 0 })).toBe('Petit peuple · jour 4');
    expect(defaultName({ people: 'Le Clan', pop: 3, day: 4, skills: 0 })).toBe('Le Clan · jour 4');
  });
});
