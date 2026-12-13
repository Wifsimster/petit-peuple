import { fileURLToPath } from 'node:url';
import { run } from './app.ts';
import { folderSource } from './update.ts';

/**
 * The game as a folder: `node server/standalone.ts` beside the built `dist/`.
 * This is what `pnpm start`, the portable zip and the MSI run.
 */
const root = fileURLToPath(new URL('..', import.meta.url));
await run({ dist: fileURLToPath(new URL('../dist', import.meta.url)), update: folderSource(root) ?? undefined });
