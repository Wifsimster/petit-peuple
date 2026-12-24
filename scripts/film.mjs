// Shoots the trailer of the game, frame by frame, with the game's own engine
// and its own composer (scripts/film.ts), and leaves an MP4 ready for X:
//
//   pnpm film                 the square cut (carre), then the 16:9 one (large)
//   pnpm film roll carre      only one of them
//   pnpm film stills          two pictures per shot, to look at before shooting
//
// Needs Google Chrome (or CHROME=/path) with a graphics card, and ffmpeg.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = process.env.FILM_OUT ?? join(root, 'film');
const worlds = join(out, 'worlds');
mkdirSync(worlds, { recursive: true });
const chrome = process.env.CHROME ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find(existsSync) ?? 'google-chrome';
const [mode = 'roll', only = ''] = process.argv.slice(2);

const FORMATS = { carre: [1080, 1080], large: [1920, 1080] };
const FPS = 60;
/** LUFS. */
const LOUD = -15;
/** One people, whose whole history the film goes through. */
const SEED = 41;
const HOURS = 90;

let encoder = null;
let finished = () => {};

/** The page talks to this: worlds go out, pictures and sound come back. */
const studio = {
  name: 'film',
  configureServer: (server) =>
    void server.middlewares.use('/film', async (req, res) => {
      const [, what, name = ''] = req.url.split('?')[0].split('/').map(decodeURIComponent);
      if (what === 'world') return void res.end(readFileSync(join(worlds, `${name}.json`)));
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      if (what === 'frame') {
        if (!encoder.stdin.write(body)) await once(encoder.stdin, 'drain');
      } else if (what === 'file') writeFileSync(join(out, name), body);
      else if (what === 'log') console.log(body.toString());
      else if (what === 'done') finished(body.toString());
      res.end('ok');
    }),
};

const vite = await createServer({ root, configFile: false, logLevel: 'error', plugins: [studio], server: { port: 0, hmr: false }, define: { __LLM_CUSTOM__: 'false', __APP_VERSION__: '"film"' } });
await vite.listen();

async function age() {
  if (existsSync(join(worlds, `h${HOURS}.json`))) return;
  console.log('Un peuple vit son histoire (quelques minutes)…');
  const { simulateLong } = await vite.ssrLoadModule('/scripts/pacing.ts');
  simulateLong(SEED, HOURS, 'attentive', (hour, state) => writeFileSync(join(worlds, `h${hour}.json`), JSON.stringify(state)));
}

async function page(params) {
  const profile = mkdtempSync(join(tmpdir(), 'petit-peuple-film-'));
  const url = new URL(`scripts/film.html?${new URLSearchParams(params)}`, vite.resolvedUrls.local[0]).href;
  const flags = ['--headless=new', '--no-first-run', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio', '--enable-logging=stderr', '--window-size=1400,1000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', `--user-data-dir=${profile}`];
  const done = new Promise((r) => (finished = r));
  const browser = spawn(chrome, [...flags, url], { stdio: ['ignore', 'ignore', process.env.FILM_DEBUG ? 'inherit' : 'ignore'] });
  const said = await done;
  browser.kill();
  await once(browser, 'exit').catch(() => {});
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // Windows sometimes holds on to a file for a while: the system cleans its own temporary folder.
  }
  if (said !== 'ok') throw new Error(said);
}

const ffmpeg = (...args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });

await age();
if (mode === 'roll') {
  for (const [name, [w, h]] of Object.entries(FORMATS)) {
    if (only && only !== name) continue;
    const silent = join(out, `${name}.muet.mp4`);
    encoder = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-maxrate', '24M', '-bufsize', '48M', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-g', '120', silent], { stdio: ['pipe', 'inherit', 'inherit'] });
    const closed = once(encoder, 'close');
    await page({ mode, w, h, fps: FPS });
    encoder.stdin.end();
    await closed;
    // As loud as what surrounds it in a feed, the silences left as deep as they are: one gain for the whole film, and a ceiling.
    const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', join(out, 'son.wav'), '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' });
    const gain = LOUD - Number(/I:\s+(-[\d.]+) LUFS(?![\s\S]*I:\s)/.exec(stderr)[1]);
    ffmpeg('-i', silent, '-i', join(out, 'son.wav'), '-c:v', 'copy', '-af', `volume=${gain.toFixed(1)}dB,alimiter=limit=0.7:level=false`, '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', join(out, `petit-peuple-x-${name}.mp4`));
    rmSync(silent);
    console.log(join(out, `petit-peuple-x-${name}.mp4`));
  }
} else {
  const [w, h] = FORMATS[only || 'carre'];
  await page({ mode, w, h, fps: FPS });
}
await vite.close();
process.exit(0);
