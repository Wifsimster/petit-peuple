import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, mkdirSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * Self-update of the Windows package, run once at launch before the game is
 * served. It asks GitHub for the latest release, downloads the package that
 * matches this install, checks it against the checksum GitHub publishes, then
 * hands over to update.ps1, which replaces the files once this process is gone
 * and starts the game again.
 *
 * Nothing here may stop the game from starting: every failure means "play the
 * version that is installed". Like the rest of server/, this file is run by
 * plain `node` and may only use syntax that type stripping understands.
 */

const REPO = 'Wifsimster/petit-peuple';
const FEED = `https://api.github.com/repos/${REPO}/releases/latest`;
/** Only files of our own releases are ever downloaded. */
const DOWNLOADS = `https://github.com/${REPO}/releases/download/`;
const PAGE = `https://github.com/${REPO}/releases/latest`;
const CHECK_TIMEOUT = 4_000;
const DOWNLOAD_TIMEOUT = 10 * 60_000;

export interface Installed {
  version: string;
  arch: string;
}

export interface Asset {
  name: string;
  url: string;
  /** Hex SHA-256 published by GitHub for the file. */
  sha256: string;
}

export interface Release {
  version: string;
  assets: Asset[];
}

export type Kind = 'msi' | 'zip' | 'exe';

/** What a copy of the game needs to say in order to update itself. */
export interface UpdateSource {
  installed: Installed;
  kind: Kind;
  /** What gets replaced: the game's folder, or the executable itself. */
  target: string;
  /** False when the target cannot be written by this user: the new version is then only announced. */
  writable: boolean;
  /** The text of update.ps1. */
  script: () => string;
}

/** `1.2.3` or `v1.2.3` as three numbers; null for anything else (pre-releases included). */
export function parseVersion(text: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(text.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function isNewer(candidate: string, current: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i]! > b[i]!;
  }
  return false;
}

/** What the game needs from GitHub's answer; null when the answer is not a usable release. */
export function readRelease(json: unknown): Release | null {
  if (typeof json !== 'object' || json === null) return null;
  const o = json as Record<string, unknown>;
  if (typeof o.tag_name !== 'string' || !parseVersion(o.tag_name) || o.draft === true || o.prerelease === true) return null;
  const assets: Asset[] = [];
  for (const raw of Array.isArray(o.assets) ? o.assets : []) {
    if (typeof raw !== 'object' || raw === null) continue;
    const a = raw as Record<string, unknown>;
    const digest = typeof a.digest === 'string' ? /^sha256:([0-9a-f]{64})$/i.exec(a.digest) : null;
    if (typeof a.name !== 'string' || typeof a.browser_download_url !== 'string' || !digest) continue;
    if (!a.browser_download_url.startsWith(DOWNLOADS)) continue;
    assets.push({ name: a.name, url: a.browser_download_url, sha256: digest[1]!.toLowerCase() });
  }
  return { version: o.tag_name.replace(/^v/, ''), assets };
}

/** The release file that replaces this install: the MSI for an MSI install, the zip otherwise. */
export function pickAsset(release: Release, kind: Kind, arch: string): Asset | null {
  const name = kind === 'msi' ? `PetitPeuple-${arch}.msi` : kind === 'exe' ? `PetitPeuple-${arch}.exe` : `PetitPeuple-win-${arch}.zip`;
  return release.assets.find((a) => a.name === name) ?? null;
}

export function sha256(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

export interface Decision {
  action: 'none' | 'update' | 'tell';
  release?: Release;
  asset?: Asset;
}

/**
 * What to do with GitHub's answer. A version that was already tried and is
 * still not the one running failed to install (refused, no rights, broken
 * download): it is announced, never attempted again by itself.
 */
export function decide(installed: Installed, json: unknown, kind: Kind, tried: string | null): Decision {
  const release = readRelease(json);
  if (!release || !isNewer(release.version, installed.version)) return { action: 'none' };
  const asset = pickAsset(release, kind, installed.arch);
  if (!asset || tried === release.version) return { action: 'tell', release };
  return { action: 'update', release, asset };
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function installedAt(dir: string): Installed | null {
  const v = readJson(join(dir, 'version.json')) as Partial<Installed> | null;
  return v && typeof v.version === 'string' && parseVersion(v.version) && (v.arch === 'x64' || v.arch === 'arm64')
    ? { version: v.version, arch: v.arch }
    : null;
}

function writable(dir: string): boolean {
  try {
    accessSync(dir, constants.W_OK);
    const probe = join(dir, `.write-test-${process.pid}`);
    writeFileSync(probe, '');
    unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

/** A game installed as a folder: the MSI replaces it under Program Files, the zip anywhere the player can write. */
export function folderSource(root: string): UpdateSource | null {
  const installed = installedAt(root);
  if (!installed) return null; // a development checkout or a hand-made package
  const free = writable(root);
  return { installed, kind: free ? 'zip' : 'msi', target: root, writable: true, script: () => readFileSync(join(root, 'server', 'update.ps1'), 'utf8') };
}

/** The game as one executable: the file replaces itself, when its folder lets it. */
export function exeSource(installed: Installed, script: string): UpdateSource {
  return { installed, kind: 'exe', target: process.execPath, writable: writable(dirname(process.execPath)), script: () => script };
}

/**
 * Checks for a newer release and, when there is one, starts its installation.
 * Returns true when the caller must exit at once so that the files can be replaced.
 */
export async function autoUpdate(source: UpdateSource): Promise<boolean> {
  if (process.platform !== 'win32' || process.env.NO_UPDATE === '1') return false;
  const { installed, kind } = source;
  try {
    const stateDir = join(process.env.LOCALAPPDATA ?? tmpdir(), 'PetitPeuple');
    const stateFile = join(stateDir, 'update.json');
    const tried = (readJson(stateFile) as { tried?: unknown } | null)?.tried;

    const answer = await fetch(FEED, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'petit-peuple-updater' },
      signal: AbortSignal.timeout(CHECK_TIMEOUT),
    });
    if (!answer.ok) return false;
    const plan = decide(installed, await answer.json(), kind, typeof tried === 'string' ? tried : null);
    if (plan.action === 'none') return false;
    if (plan.action === 'tell' || !plan.asset || !plan.release || !source.writable) {
      console.log(`Une version ${plan.release?.version ?? 'plus récente'} existe : ${PAGE}`);
      return false;
    }

    const { release, asset } = plan;
    console.log(`Mise à jour ${installed.version} → ${release.version} : téléchargement…`);
    const download = await fetch(asset.url, {
      headers: { 'user-agent': 'petit-peuple-updater' },
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT),
    });
    if (!download.ok) throw new Error(`HTTP ${download.status}`);
    const data = new Uint8Array(await download.arrayBuffer());
    if (sha256(data) !== asset.sha256) throw new Error('empreinte du fichier inattendue');

    const work = mkdtempSync(join(tmpdir(), 'petit-peuple-update-'));
    const file = join(work, asset.name);
    writeFileSync(file, data);
    // The script runs from the temporary folder: its own copy in the game is about to be replaced.
    const script = join(work, 'update.ps1');
    writeFileSync(script, source.script());
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(stateFile, JSON.stringify({ tried: release.version }));

    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Wait', String(process.pid), '-Kind', kind, '-Package', file, '-Target', source.target.replace(/[\\/]+$/, ''), '-Arch', installed.arch],
      { detached: true, stdio: 'ignore', windowsHide: true },
    );
    child.on('error', () => {});
    child.unref();
    console.log('Installation en cours : le jeu va se relancer tout seul.');
    return true;
  } catch (err) {
    console.log(`Mise à jour impossible pour le moment (${err instanceof Error ? err.message : String(err)}). Le jeu démarre tel qu’il est.`);
    return false;
  }
}
