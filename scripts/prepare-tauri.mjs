// Copies the Windows Node runtime and the built game into Tauri's resource folder.
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, rmSync, writeFileSync, statSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const resources = join(root, 'src-tauri', 'resources');
const archArg = process.argv[2];
const arch = archArg === 'arm64' || process.env.TAURI_ENV_ARCH === 'aarch64'
  ? 'arm64'
  : 'x64';
const nodeVersion = process.version;

rmSync(resources, { recursive: true, force: true });
mkdirSync(join(resources, 'server'), { recursive: true });
mkdirSync(join(resources, 'src', 'llm'), { recursive: true });

const base = `https://nodejs.org/dist/${nodeVersion}`;
const sums = await (await fetch(`${base}/SHASUMS256.txt`)).text();
const wanted = sums.split('\n').find((line) => line.endsWith(`  win-${arch}/node.exe`))?.split(' ')[0];
if (!wanted) throw new Error(`No published checksum for Node ${nodeVersion} win-${arch}`);
const node = Buffer.from(await (await fetch(`${base}/win-${arch}/node.exe`)).arrayBuffer());
const got = createHash('sha256').update(node).digest('hex');
if (got !== wanted) throw new Error(`node.exe checksum mismatch: ${got} instead of ${wanted}`);
writeFileSync(join(resources, 'node.exe'), node);

cpSync(join(root, 'dist'), join(resources, 'dist'), { recursive: true });
cpSync(join(root, 'server'), join(resources, 'server'), { recursive: true });
cpSync(join(root, 'src', 'llm', 'providers.ts'), join(resources, 'src', 'llm', 'providers.ts'));

console.log(`Tauri resources ready: Node ${nodeVersion} win-${arch}, ${(statSync(join(resources, 'node.exe')).size / 1e6).toFixed(1)} Mo`);
