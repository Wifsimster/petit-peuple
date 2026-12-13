import { getAsset } from 'node:sea';
import { run } from './app.ts';
import { exeSource, type Installed } from './update.ts';

/**
 * The game as a single executable (see scripts/package-windows.mjs): the Node
 * runtime with this file, bundled, and the built page inside. Bundled as
 * CommonJS, which is what an executable of this kind runs: no top-level await.
 */
function asset(key: string): Buffer | null {
  try {
    return Buffer.from(getAsset(key));
  } catch {
    return null; // not embedded
  }
}

const stamp = asset('version.json');
const script = asset('update.ps1');
let installed: Installed | null = null;
try {
  installed = stamp ? (JSON.parse(stamp.toString('utf8')) as Installed) : null;
} catch {
  // A package built without a version simply never updates itself.
}

run({
  embedded: (path) => asset(`dist${path}`),
  update: installed && script ? exeSource(installed, script.toString('utf8')) : undefined,
}).catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
