import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * Self-update of the Windows packages, driven from inside the game. The
 * server asks GitHub for the latest release (at launch, then every few hours,
 * and whenever the player asks), downloads in the background the package that
 * matches this install and checks it against the checksum GitHub publishes.
 * The game shows where things stand and, when the player says so, the server
 * hands over to update.ps1, which replaces the files once this process is
 * gone and starts the game again.
 *
 * Nothing here may stop the game from running: every failure means "play the
 * version that is installed". Like the rest of server/, this file is run by
 * plain `node` and may only use syntax that type stripping understands.
 */

const REPO = 'Wifsimster/petit-peuple';
const FEED = `https://api.github.com/repos/${REPO}/releases/latest`;
/** Only files of our own releases are ever downloaded. */
const DOWNLOADS = `https://github.com/${REPO}/releases/download/`;
const PAGE = `https://github.com/${REPO}/releases/latest`;
const CHECK_TIMEOUT = 8_000;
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
  /** Bytes, when GitHub says. */
  size: number;
}

export interface Release {
  version: string;
  assets: Asset[];
  /** What the release says about itself (Markdown), shortened. */
  notes: string;
}

/** How this copy was installed: the MSI, the portable folder, the single executable, or the native application's setup. */
export type Kind = 'msi' | 'zip' | 'exe' | 'setup';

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
    assets.push({ name: a.name, url: a.browser_download_url, sha256: digest[1]!.toLowerCase(), size: typeof a.size === 'number' && a.size > 0 ? a.size : 0 });
  }
  return { version: o.tag_name.replace(/^v/, ''), assets, notes: typeof o.body === 'string' ? o.body.trim().slice(0, 4000) : '' };
}

/** The release file that replaces this install: the MSI for an MSI install, the zip otherwise. */
export function pickAsset(release: Release, kind: Kind, arch: string): Asset | null {
  const name = kind === 'msi' ? `PetitPeuple-${arch}.msi` : kind === 'exe' ? `PetitPeuple-${arch}.exe` : kind === 'setup' ? `PetitPeuple-${arch}-setup.exe` : `PetitPeuple-win-${arch}.zip`;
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

/** The native application: its setup program installs over it and starts it again. */
export function setupSource(installed: Installed, script: string): UpdateSource {
  return { installed, kind: 'setup', target: dirname(process.execPath), writable: true, script: () => script };
}

/**
 * Where the update stands, as the game shows it:
 * - `off`: this copy does not update itself (a development checkout, not Windows, or switched off);
 * - `idle`: nothing newer is known; `checking`: asking GitHub;
 * - `downloading`: a newer version is on its way; `ready`: it is here, checked, one click from installed;
 * - `installing`: the game is about to close and come back;
 * - `manual`: a newer version exists but this copy cannot install it by itself;
 * - `error`: the last attempt failed (`message` says why); asking again retries.
 */
export type UpdateState = 'off' | 'idle' | 'checking' | 'downloading' | 'ready' | 'installing' | 'manual' | 'error';

export interface UpdateStatus {
  state: UpdateState;
  /** The version running, when this copy knows it. */
  current: string | null;
  /** The latest release seen. */
  latest: string | null;
  /** Share of the download done, 0 to 1. */
  progress: number;
  notes: string;
  /** Where the release can be read and fetched by hand. */
  page: string;
  message: string;
  /** Epoch milliseconds of the last answer from GitHub. */
  checkedAt: number | null;
}

/** What the updater needs from the outside world; replaced in tests. */
export interface UpdaterDeps {
  fetch: typeof fetch;
  platform: string;
  disabled: boolean;
  /** Runs update.ps1, detached, with these arguments after the script's path. */
  launch: (script: string, args: string[]) => void;
  /** Ends this process so that its files can be replaced. */
  exit: () => void;
  tmp: string;
  pid: number;
}

export interface Updater {
  status: () => UpdateStatus;
  /** Asks GitHub now; a newer version starts downloading by itself. Resolves once the question is answered, not once the download ends. */
  check: () => Promise<UpdateStatus>;
  /** Resolves when the download under way, if any, has ended. */
  settled: () => Promise<void>;
  /** Installs what is ready: true when the game is about to close. */
  install: () => boolean;
}

const launchScript = (script: string, args: string[]): void => {
  const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args], { detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', () => {});
  child.unref();
};

export function createUpdater(source: UpdateSource | undefined, over: Partial<UpdaterDeps> = {}): Updater {
  const deps: UpdaterDeps = {
    fetch: (...args) => fetch(...args),
    platform: process.platform,
    disabled: process.env.NO_UPDATE === '1',
    launch: launchScript,
    exit: () => process.exit(0),
    tmp: tmpdir(),
    pid: process.pid,
    ...over,
  };
  const on = !!source && deps.platform === 'win32' && !deps.disabled;
  const st: UpdateStatus = { state: on ? 'idle' : 'off', current: source?.installed.version ?? null, latest: null, progress: 0, notes: '', page: PAGE, message: '', checkedAt: null };
  /** The package downloaded and checked, and the version it holds. */
  let ready: { file: string; version: string } | null = null;
  let downloading: Promise<void> = Promise.resolve();
  const fail = (err: unknown): void => {
    st.state = 'error';
    st.message = err instanceof Error ? err.message : String(err);
  };

  async function download(release: Release, asset: Asset): Promise<void> {
    try {
      const answer = await deps.fetch(asset.url, { headers: { 'user-agent': 'petit-peuple-updater' }, signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT) });
      if (!answer.ok || !answer.body) throw new Error(`HTTP ${answer.status}`);
      const total = asset.size || Number(answer.headers.get('content-length')) || 0;
      const parts: Uint8Array[] = [];
      let got = 0;
      const reader = answer.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        // Never quite 1 before the file has been checked.
        st.progress = total ? Math.min(0.99, got / total) : 0;
      }
      const data = new Uint8Array(got);
      let at = 0;
      for (const part of parts) {
        data.set(part, at);
        at += part.length;
      }
      if (sha256(data) !== asset.sha256) throw new Error('empreinte du fichier inattendue');
      const work = mkdtempSync(join(deps.tmp, 'petit-peuple-update-'));
      const file = join(work, asset.name);
      writeFileSync(file, data);
      ready = { file, version: release.version };
      st.progress = 1;
      st.state = 'ready';
    } catch (err) {
      fail(err);
    }
  }

  async function check(): Promise<UpdateStatus> {
    if (!on || !source || st.state === 'checking' || st.state === 'downloading' || st.state === 'installing') return { ...st };
    const before = st.state;
    st.state = 'checking';
    st.message = '';
    try {
      const answer = await deps.fetch(FEED, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'petit-peuple-updater' }, signal: AbortSignal.timeout(CHECK_TIMEOUT) });
      if (!answer.ok) throw new Error(`GitHub a répondu ${answer.status}`);
      const release = readRelease(await answer.json());
      st.checkedAt = Date.now();
      if (!release || !isNewer(release.version, source.installed.version)) {
        st.state = 'idle';
        st.latest = release?.version ?? st.latest;
        return { ...st };
      }
      st.latest = release.version;
      st.notes = release.notes;
      const asset = pickAsset(release, source.kind, source.installed.arch);
      if (!asset || !source.writable) {
        st.state = 'manual';
      } else if (ready?.version === release.version) {
        st.state = 'ready';
      } else {
        ready = null;
        st.progress = 0;
        st.state = 'downloading';
        downloading = download(release, asset);
      }
    } catch (err) {
      // Not being able to ask is no news: what was ready stays ready.
      if (before === 'ready' && ready) st.state = 'ready';
      else fail(err);
    }
    return { ...st };
  }

  function install(): boolean {
    if (!on || !source || st.state !== 'ready' || !ready) return false;
    try {
      // The script runs from the temporary folder: its own copy in the game is about to be replaced.
      const script = join(dirname(ready.file), 'update.ps1');
      writeFileSync(script, source.script());
      deps.launch(script, ['-Wait', String(deps.pid), '-Kind', source.kind, '-Package', ready.file, '-Target', source.target.replace(/[\\/]+$/, ''), '-Arch', source.installed.arch, '-Quiet']);
      st.state = 'installing';
      // Long enough for the game to hear the answer and say goodbye.
      setTimeout(deps.exit, 800);
      return true;
    } catch (err) {
      fail(err);
      return false;
    }
  }

  return { status: () => ({ ...st }), check, settled: () => downloading, install };
}
