import { fileURLToPath } from 'node:url';
import { run } from './app.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { folderSource, parseVersion, setupSource, type UpdateSource } from './update.ts';

/**
 * The game as a folder: `node server/standalone.ts` beside the built `dist/`.
 * This is what `pnpm start`, the portable zip, the MSI and the native application run.
 */
const root = fileURLToPath(new URL('..', import.meta.url));

/** Inside the native application (src-tauri), the window says what it runs: its setup program is what updates it. */
function shellSource(): UpdateSource | null {
  const version = process.env.PETIT_PEUPLE_VERSION ?? '';
  const arch = process.env.PETIT_PEUPLE_ARCH === 'arm64' ? 'arm64' : 'x64';
  if (process.env.PETIT_PEUPLE_SHELL !== 'tauri' || !parseVersion(version)) return null;
  return setupSource({ version, arch }, readFileSync(join(root, 'server', 'update.ps1'), 'utf8'));
}

await run({ dist: fileURLToPath(new URL('../dist', import.meta.url)), update: shellSource() ?? folderSource(root) ?? undefined });
