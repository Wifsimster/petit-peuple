import { fileURLToPath } from 'node:url';
import { run } from './app.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseVersion, setupSource, type UpdateSource } from './update.ts';

/**
 * The game as a folder: `node server/standalone.ts` beside the built `dist/`.
 * This is what `pnpm start` and the Windows application (src-tauri) run.
 */
const root = fileURLToPath(new URL('..', import.meta.url));

/** Inside the Windows application, the window says what it runs: its setup program is what updates it. */
function shellSource(): UpdateSource | undefined {
  // PETIT_PEUPLE_PRETEND_VERSION lets the release pipeline make an installed copy look old, so that it updates itself.
  const version = process.env.PETIT_PEUPLE_PRETEND_VERSION || process.env.PETIT_PEUPLE_VERSION || '';
  const arch = process.env.PETIT_PEUPLE_ARCH === 'arm64' ? 'arm64' : 'x64';
  if (process.env.PETIT_PEUPLE_SHELL !== 'tauri' || !parseVersion(version)) return undefined;
  return setupSource({ version, arch }, readFileSync(join(root, 'server', 'update.ps1'), 'utf8'));
}

await run({ dist: fileURLToPath(new URL('../dist', import.meta.url)), update: shellSource() });
