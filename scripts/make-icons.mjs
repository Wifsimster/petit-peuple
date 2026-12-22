// Takes every icon of the game from the logo, itself a photograph of the
// game's own models (scripts/logo.ts): the Windows shortcut icon (.ico) and the
// PNGs. Run with `pnpm icons` after changing the models or the logo; needs
// Google Chrome (or CHROME=/path/to/chromium) to take the pictures.
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createServer } from 'vite';

const run = promisify(execFile);
const root = fileURLToPath(new URL('..', import.meta.url));
const pub = join(root, 'public');
const chrome = process.env.CHROME ?? 'google-chrome';

const vite = await createServer({ root, logLevel: 'error', server: { port: 0 } });
await vite.listen();

// One page draws every size and leaves them in its source, which Chrome prints.
const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const all = [...sizes, 192, 512];
const profile = mkdtempSync(join(tmpdir(), 'petit-peuple-icons-'));
const flags = ['--headless=new', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--virtual-time-budget=30000', `--user-data-dir=${profile}`, '--dump-dom'];
// Not the synchronous call: Vite must answer Chrome from this very process.
const { stdout } = await run(chrome, [...flags, new URL(`scripts/logo.html?sizes=${all}`, vite.resolvedUrls.local[0]).href], { maxBuffer: 1 << 26 });
await vite.close();
rmSync(profile, { recursive: true, force: true });
const pictures = new Map([...stdout.matchAll(/<img width="(\d+)" src="data:image\/png;base64,([^"]+)"/g)].map((m) => [Number(m[1]), Buffer.from(m[2], 'base64')]));
if (pictures.size !== all.length) throw new Error(`Chrome n’a rendu que ${pictures.size} images sur ${all.length}`);

// An .ico is a small directory followed by the images; Windows reads PNG entries as they are.
const images = sizes.map((size) => pictures.get(size));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((size, i) => {
  const at = 6 + 16 * i;
  header.writeUInt8(size === 256 ? 0 : size, at);
  header.writeUInt8(size === 256 ? 0 : size, at + 1);
  header.writeUInt16LE(1, at + 4);
  header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(images[i].length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += images[i].length;
});
writeFileSync(join(pub, 'favicon.ico'), Buffer.concat([header, ...images]));
writeFileSync(join(pub, 'icon-192.png'), pictures.get(192));
writeFileSync(join(pub, 'icon-512.png'), pictures.get(512));
console.log(`favicon.ico (${sizes.join(', ')}), icon-192.png, icon-512.png written to ${pub}`);
