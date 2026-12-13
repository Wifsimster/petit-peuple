// Draws every icon of the game from public/logo.svg: the favicon, the Windows
// shortcut icon (.ico) and the PNGs. Run with `pnpm icons` after changing the
// logo; needs Google Chrome (or CHROME=/path/to/chromium) to rasterise the SVG.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = fileURLToPath(new URL('../public', import.meta.url));
const chrome = process.env.CHROME ?? 'google-chrome';
const logo = readFileSync(join(pub, 'logo.svg'), 'utf8');

// Small sizes show the face only: the whole scene turns to mush under 40 pixels.
const inner = logo.slice(logo.indexOf('</defs>') + 7, logo.lastIndexOf('</svg>'));
const [background, ...rest] = inner.trim().split('\n');
const tight = `${logo.slice(0, logo.indexOf('</defs>'))}  <clipPath id="frame"><rect width="256" height="256" rx="58"/></clipPath>
  </defs>
${background}
  <g clip-path="url(#frame)"><g transform="translate(128 150) scale(1.42) translate(-128 -118)">
${rest.filter((line) => !line.includes('creator') && !line.includes('M52 40')).join('\n')}
  </g></g>
</svg>
`;
writeFileSync(join(pub, 'favicon.svg'), tight);

const work = mkdtempSync(join(tmpdir(), 'petit-peuple-icons-'));
function png(svgFile, size) {
  const page = join(work, 'page.html');
  const out = join(work, `${size}.png`);
  writeFileSync(page, `<!doctype html><body style="margin:0;background:transparent"><img src="${pathToFileURL(svgFile)}" width="${size}" height="${size}" style="display:block">`);
  execFileSync(chrome, ['--headless=new', '--no-sandbox', '--hide-scrollbars', '--default-background-color=00000000', `--window-size=${size},${size}`, `--screenshot=${out}`, pathToFileURL(page).href], { stdio: 'ignore' });
  return readFileSync(out);
}

// An .ico is a small directory followed by the images; Windows reads PNG entries as they are.
const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const images = sizes.map((size) => png(join(pub, size < 40 ? 'favicon.svg' : 'logo.svg'), size));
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
writeFileSync(join(pub, 'icon-192.png'), png(join(pub, 'logo.svg'), 192));
writeFileSync(join(pub, 'icon-512.png'), png(join(pub, 'logo.svg'), 512));
rmSync(work, { recursive: true, force: true });
console.log(`favicon.svg, favicon.ico (${sizes.join(', ')}), icon-192.png, icon-512.png written to ${pub}`);
