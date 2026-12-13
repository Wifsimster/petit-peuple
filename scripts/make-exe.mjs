// Turns a Node runtime into the game as one executable: the bundled server and
// the built page go inside it (Node's "single executable application"). Used by
// package-windows.mjs; `node scripts/make-exe.mjs <out>` makes one for the
// machine it runs on, which is how the result can be tried anywhere.
import { execFileSync } from 'node:child_process';
import { copyFileSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';

function files(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

/** Gives a Windows program the game's icon and name, and drops the signature that injecting would break anyway. */
async function dress(exe, version) {
  const ResEdit = await import('resedit');
  const program = ResEdit.NtExecutable.from(readFileSync(exe), { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(program);
  const icon = ResEdit.Data.IconFile.from(readFileSync(join(root, 'public', 'favicon.ico')));
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const group = groups[0];
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, group ? group.id : 1, group ? group.lang : 1033, icon.icons.map((item) => item.data));
  const info = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
  if (info) {
    const [major, minor, patch] = (version ?? '0.0.0').split('.').map(Number);
    for (const lang of info.getAllLanguagesForStringValues()) {
      info.setStringValues(lang, {
        ProductName: 'Petit Peuple',
        FileDescription: 'Petit Peuple',
        CompanyName: 'Wifsimster',
        InternalName: 'PetitPeuple',
        OriginalFilename: 'PetitPeuple.exe',
        LegalCopyright: '',
        ProductVersion: version ?? '0.0.0',
        FileVersion: version ?? '0.0.0',
      });
    }
    info.setFileVersion(major, minor, patch, 0);
    info.setProductVersion(major, minor, patch, 0);
    info.outputToResourceEntries(res.entries);
  }
  res.outputResource(program);
  writeFileSync(exe, Buffer.from(program.generate()));
}

/**
 * @param {{ node: string, out: string, version?: string | null, arch?: string, windows?: boolean }} options
 * `node` is the runtime to start from; it must be the same Node version as the one running this script.
 */
export async function makeExe({ node, out, version = null, arch = process.arch, windows = false }) {
  const work = mkdtempSync(join(tmpdir(), 'petit-peuple-exe-'));
  try {
    // 1. The server as one CommonJS file (release/sea/main.cjs); the page is expected in dist/.
    execFileSync('pnpm', ['exec', 'vite', 'build', '-c', 'vite.sea.config.ts', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });
    // 2. Everything the program carries inside.
    const dist = join(root, 'dist');
    const assets = Object.fromEntries(files(dist).map((path) => [`dist/${relative(dist, path).split('\\').join('/')}`, path]));
    assets['update.ps1'] = join(root, 'server', 'update.ps1');
    if (version) {
      writeFileSync(join(work, 'version.json'), JSON.stringify({ version, arch }));
      assets['version.json'] = join(work, 'version.json');
    }
    const blob = join(work, 'sea.blob');
    writeFileSync(
      join(work, 'sea.json'),
      // No code cache nor snapshot: that is what lets a blob made here run on another system.
      JSON.stringify({ main: join(root, 'release', 'sea', 'main.cjs'), output: blob, disableExperimentalSEAWarning: true, useCodeCache: false, useSnapshot: false, assets }),
    );
    execFileSync(process.execPath, ['--experimental-sea-config', join(work, 'sea.json')], { stdio: ['ignore', 'ignore', 'inherit'] });
    // 3. The runtime, with the blob injected into it.
    mkdirSync(dirname(out), { recursive: true });
    copyFileSync(node, out);
    chmodSync(out, 0o755);
    execFileSync('pnpm', ['exec', 'postject', out, 'NODE_SEA_BLOB', blob, '--sentinel-fuse', FUSE, '--overwrite'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
    // Dressing comes last: injecting leaves the resources as the last section, which can then grow without moving anything else.
    if (windows) await dress(out, version);
    return out;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (!out) throw new Error('usage: node scripts/make-exe.mjs <output file> [version]');
  await makeExe({ node: process.execPath, out, version: process.argv[3] ?? null, windows: process.platform === 'win32' });
  console.log(`${out} (${(statSync(out).size / 1e6).toFixed(1)} Mo)`);
}
