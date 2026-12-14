import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createUpdater, decide, isNewer, parseVersion, pickAsset, readRelease, setupSource, sha256, type UpdateSource } from '../server/update.ts';
import { readNotes, readStatus, summary } from '../src/ui/update.ts';

const HASH = 'a'.repeat(64);
const BASE = 'https://github.com/Wifsimster/petit-peuple/releases/download/v1.2.0/';
const feed = (over: Record<string, unknown> = {}) => ({
  tag_name: 'v1.2.0',
  draft: false,
  prerelease: false,
  assets: [
    { name: 'PetitPeuple-x64-setup.exe', browser_download_url: `${BASE}PetitPeuple-x64-setup.exe`, digest: `sha256:${HASH}` },
    // What older releases also published: never picked.
    { name: 'PetitPeuple-x64.msi', browser_download_url: `${BASE}PetitPeuple-x64.msi`, digest: `sha256:${HASH}` },
  ],
  ...over,
});
const me = { version: '1.1.0', arch: 'x64' };

describe('self-update decisions', () => {
  it('reads plain versions only', () => {
    expect(parseVersion('v1.2.3')).toEqual([1, 2, 3]);
    expect(parseVersion('1.2.3-beta.1')).toBeNull();
    expect(parseVersion('latest')).toBeNull();
  });

  it('compares versions as numbers', () => {
    expect(isNewer('1.10.0', '1.9.9')).toBe(true);
    expect(isNewer('1.1.0', '1.1.0')).toBe(false);
    expect(isNewer('1.0.9', '1.1.0')).toBe(false);
    expect(isNewer('nonsense', '1.1.0')).toBe(false);
  });

  it('picks the setup program, the one file that installs the game', () => {
    const release = readRelease(feed())!;
    expect(pickAsset(release, 'x64')?.name).toBe('PetitPeuple-x64-setup.exe');
    expect(pickAsset(release, 'arm64')).toBeNull();
  });

  it('updates to a newer release', () => {
    const plan = decide(me, feed(), null);
    expect(plan.action).toBe('update');
    expect(plan.asset?.sha256).toBe(HASH);
  });

  it('does nothing when up to date or ahead', () => {
    expect(decide({ version: '1.2.0', arch: 'x64' }, feed(), null).action).toBe('none');
    expect(decide({ version: '2.0.0', arch: 'x64' }, feed(), null).action).toBe('none');
  });

  it('ignores drafts, pre-releases and garbage', () => {
    expect(decide(me, feed({ draft: true }), null).action).toBe('none');
    expect(decide(me, feed({ prerelease: true }), null).action).toBe('none');
    expect(decide(me, feed({ tag_name: 'v2.0.0-rc.1' }), null).action).toBe('none');
    expect(decide(me, 'oops', null).action).toBe('none');
    expect(decide(me, null, null).action).toBe('none');
  });

  it('never tries the same version twice', () => {
    expect(decide(me, feed(), '1.2.0').action).toBe('tell');
    expect(decide(me, feed(), '1.1.5').action).toBe('update');
  });

  it('refuses files without a checksum or hosted elsewhere', () => {
    const noDigest = feed({ assets: [{ name: 'PetitPeuple-x64-setup.exe', browser_download_url: `${BASE}PetitPeuple-x64-setup.exe` }] });
    expect(decide(me, noDigest, null).action).toBe('tell');
    const elsewhere = feed({
      assets: [{ name: 'PetitPeuple-x64-setup.exe', browser_download_url: 'https://example.com/PetitPeuple-x64-setup.exe', digest: `sha256:${HASH}` }],
    });
    expect(decide(me, elsewhere, null).action).toBe('tell');
  });

  it('hashes like the published checksums', () => {
    expect(sha256(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('the update inside the game', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'pp-update-test-'));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  const PACKAGE = new TextEncoder().encode('the new game');
  const source = (over: Partial<UpdateSource> = {}): UpdateSource => ({ ...setupSource(me, '# script'), ...over });
  const release = (over: Record<string, unknown> = {}) =>
    feed({
      body: '## 1.2.0\n\n### Features\n\n* a people can die ([abc1234](https://github.com/x/y/commit/abc1234))',
      assets: [
        { name: 'PetitPeuple-x64-setup.exe', browser_download_url: `${BASE}PetitPeuple-x64-setup.exe`, digest: `sha256:${sha256(PACKAGE)}`, size: PACKAGE.length },
      ],
      ...over,
    });
  /** GitHub and its downloads, played from memory. */
  const web = (json: unknown, file: Uint8Array = PACKAGE) => {
    const asked: string[] = [];
    const fetch = (async (url: string | URL | Request) => {
      asked.push(String(url));
      return String(url).includes('api.github.com') ? Response.json(json) : new Response(file as unknown as BodyInit);
    }) as typeof globalThis.fetch;
    return { fetch, asked };
  };
  const make = (json: unknown, src: UpdateSource | null = source(), over: Record<string, unknown> = {}, file?: Uint8Array) => {
    const net = web(json, file);
    const launch = vi.fn(async (_script: string, _args: string[]) => 0);
    const exit = vi.fn();
    const updater = createUpdater(src ?? undefined, { fetch: net.fetch, platform: 'win32', disabled: false, launch, exit, tmp, pid: 4242, ...over });
    return { updater, launch, exit, asked: net.asked };
  };

  it('stays off away from an installed Windows copy, and asks nobody', async () => {
    for (const t of [make(release(), null), make(release(), source(), { platform: 'linux' }), make(release(), source(), { disabled: true })]) {
      expect(t.updater.status().state).toBe('off');
      expect((await t.updater.check()).state).toBe('off');
      expect(t.updater.install()).toBe(false);
      expect(t.asked).toEqual([]);
    }
  });

  it('says so when the game is up to date', async () => {
    const { updater, asked } = make(release({ tag_name: 'v1.1.0' }));
    const status = await updater.check();
    expect(status.state).toBe('idle');
    expect(status.current).toBe('1.1.0');
    expect(status.checkedAt).not.toBeNull();
    expect(asked).toHaveLength(1);
  });

  it('downloads a newer version in the background, checks it, and waits for the player', async () => {
    const { updater, launch, exit } = make(release());
    const first = await updater.check();
    expect(first.state).toBe('downloading');
    expect(first.latest).toBe('1.2.0');
    expect(first.notes).toContain('a people can die');
    await updater.settled();
    expect(updater.status().state).toBe('ready');
    expect(updater.status().progress).toBe(1);
    // Nothing is installed, and nothing closes, before the player asks.
    expect(launch).not.toHaveBeenCalled();
    expect(exit).not.toHaveBeenCalled();
  });

  it('does not download the same version twice', async () => {
    const { updater, asked } = make(release());
    await updater.check();
    await updater.settled();
    expect((await updater.check()).state).toBe('ready');
    expect(asked.filter((u) => u.endsWith('-setup.exe'))).toHaveLength(1);
  });

  it('refuses a file whose checksum is not the published one', async () => {
    const { updater } = make(release(), source(), {}, new TextEncoder().encode('something else'));
    await updater.check();
    await updater.settled();
    expect(updater.status().state).toBe('error');
    expect(updater.status().latest).toBe('1.2.0');
    expect(updater.install()).toBe(false);
  });

  it('only announces what it cannot install itself', async () => {
    const noPackage = make(release({ assets: [] }));
    expect((await noPackage.updater.check()).state).toBe('manual');
    expect(noPackage.asked).toHaveLength(1);
    expect(noPackage.updater.install()).toBe(false);
  });

  it('reports a failed check, and keeps what was ready', async () => {
    const down = make(release(), source(), { fetch: (async () => new Response('no', { status: 503 })) as typeof fetch });
    const status = await down.updater.check();
    expect(status.state).toBe('error');
    expect(status.message).toContain('503');

    let offline = false;
    const net = web(release());
    const flaky = createUpdater(source(), { fetch: ((...a: Parameters<typeof fetch>) => (offline ? Promise.reject(new Error('offline')) : net.fetch(...a))) as typeof fetch, platform: 'win32', disabled: false, launch: vi.fn(), exit: vi.fn(), tmp, pid: 1 });
    await flaky.check();
    await flaky.settled();
    offline = true;
    expect((await flaky.check()).state).toBe('ready');
  });

  it('installs when asked: the script gets the package, the target and the game to wait for', async () => {
    vi.useFakeTimers();
    try {
      const { updater, launch, exit } = make(release());
      expect(updater.install()).toBe(false);
      await updater.check();
      await updater.settled();
      expect(updater.install()).toBe(true);
      expect(updater.status().state).toBe('installing');
      const [script, args] = launch.mock.calls[0] as [string, string[]];
      expect(basename(script)).toBe('update.ps1');
      expect(readFileSync(script, 'utf8')).toBe('# script');
      const value = (flag: string): string | undefined => args[args.indexOf(flag) + 1];
      expect(value('-Wait')).toBe('4242');
      const pack = value('-Package') as string;
      expect(basename(pack)).toBe('PetitPeuple-x64-setup.exe');
      expect(dirname(pack)).toBe(dirname(script));
      expect(readFileSync(pack, 'utf8')).toBe('the new game');
      // The game closes a moment later, once the script has handed over and the page has heard the answer.
      expect(exit).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1000);
      expect(exit).toHaveBeenCalledTimes(1);
      // And cannot be asked twice.
      expect(updater.install()).toBe(false);
      expect((await updater.check()).state).toBe('installing');
    } finally {
      vi.useRealTimers();
    }
  });

  it('stays open when the installation could not be handed over, and can try again', async () => {
    vi.useFakeTimers();
    try {
      const launch = vi.fn(async () => 1);
      const { updater, exit } = make(release(), source(), { launch });
      await updater.check();
      await updater.settled();
      expect(updater.install()).toBe(true);
      await vi.advanceTimersByTimeAsync(5000);
      expect(exit).not.toHaveBeenCalled();
      expect(updater.status().state).toBe('error');
      expect(updater.status().message).toContain('code 1');
      expect(launch).toHaveBeenCalledTimes(1);
      // Asking again finds the package already there.
      expect((await updater.check()).state).toBe('ready');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the update as the page shows it', () => {
  const base = { state: 'idle', current: '1.1.0', latest: null, progress: 0, notes: '', page: 'https://github.com/Wifsimster/petit-peuple/releases/latest', message: '', checkedAt: null };

  it('keeps only what looks like a status', () => {
    expect(readStatus(null)).toBeNull();
    expect(readStatus('<!doctype html>')).toBeNull();
    expect(readStatus({ state: 'exploding' })).toBeNull();
    const status = readStatus({ ...base, state: 'downloading', latest: '1.2.0', progress: 7, page: 'https://evil.example/' })!;
    expect(status.progress).toBe(1);
    expect(status.page).toBe(base.page);
  });

  it('says in one line where things stand', () => {
    const s = (over: Record<string, unknown>) => summary(readStatus({ ...base, ...over })!);
    expect(s({})).toBe('');
    expect(s({ checkedAt: 1 })).toBe('à jour');
    expect(s({ state: 'downloading', latest: '1.2.0', progress: 0.42 })).toBe('v1.2.0 : téléchargement 42 %');
    expect(s({ state: 'ready', latest: '1.2.0' })).toBe('v1.2.0 prête à installer');
    expect(s({ state: 'manual', latest: '1.2.0' })).toBe('v1.2.0 disponible');
    expect(s({ state: 'off' })).toBe('');
  });

  it('reads release notes without their links', () => {
    const notes = readNotes('# [1.2.0](https://github.com/x/y/compare/v1.1.0...v1.2.0) (2026-12-13)\n\n### Features\n\n* a people can die ([abc1234](https://github.com/x/y/commit/abc1234))\n* **map:** fog of war\n\n### Bug Fixes\n\n* no more crash\n\n### Empty\n');
    expect(notes).toEqual([
      { title: 'Nouveautés', items: ['a people can die', 'map: fog of war'] },
      { title: 'Corrections', items: ['no more crash'] },
    ]);
    expect(readNotes('')).toEqual([]);
  });
});
