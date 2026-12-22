import { ink } from '../src/render/engine/gl';
import { placed } from '../src/render/engine/math';
import { pose, someone } from '../src/render/folk';
import { Studio } from '../src/render/studio';

/**
 * The logo is a photograph too: one of the little people, in front of home.
 * `make-icons.mjs` opens this page, which leaves one picture per size asked for
 * (`?sizes=16,512`). Under 40 pixels the face is all there is, or it would turn
 * to mush.
 */
const N = 1024;
const studio = new Studio();

function logo(size: number): HTMLCanvasElement {
  const small = size < 40;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const c = canvas.getContext('2d')!;
  c.beginPath();
  c.roundRect(0, 0, N, N, N * 0.23);
  c.clip();

  const sky = c.createLinearGradient(0, 0, 0, N);
  sky.addColorStop(0, '#4fb0e6');
  sky.addColorStop(0.55, '#aee0f4');
  sky.addColorStop(0.75, '#fff0c4');
  c.fillStyle = sky;
  c.fillRect(0, 0, N, N);
  const sun = c.createRadialGradient(N * 0.5, N * 0.46, 0, N * 0.5, N * 0.46, N * 0.62);
  sun.addColorStop(0, 'rgba(255,246,206,.95)');
  sun.addColorStop(0.45, 'rgba(255,238,178,.5)');
  sun.addColorStop(1, 'rgba(255,236,170,0)');
  c.fillStyle = sun;
  c.fillRect(0, 0, N, N);

  const shade = (blur: number, y: number, alpha: number): void => {
    c.shadowColor = `rgba(40,30,10,${alpha})`;
    c.shadowBlur = blur;
    c.shadowOffsetY = y;
  };
  const hill = (y: number, bend: number, light: string, dark: string): void => {
    const g = c.createLinearGradient(0, y - bend, 0, N);
    g.addColorStop(0, light);
    g.addColorStop(1, dark);
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, y);
    c.quadraticCurveTo(N * 0.5, y - bend, N, y);
    c.lineTo(N, N);
    c.lineTo(0, N);
    c.fill();
  };

  if (!small) {
    hill(N * 0.72, N * 0.12, '#9ad35f', '#5b9c3a');
    // Home and a tree, on the hill behind.
    shade(18, 10, 0.25);
    c.drawImage(studio.shoot((s) => s.batch('house1_0').add(placed(0, 0, 0, 0, 1), { a: ink('#cb6142'), b: ink('#5b7fb0') }), { width: 470, yaw: 0.7, pitch: 0.3 }), N * -0.05, N * 0.26);
    c.drawImage(
      studio.shoot((s) => {
        s.batch('pineTrunk0').add(placed(0, 0, 0, 0, 1));
        s.batch('pine0').add(placed(0, 0, 0, 0, 1), { a: ink('#4d9668') });
      }, { width: 560, pitch: 0.2 }),
      N * 0.57,
      N * 0.15,
    );
    hill(N * 0.86, N * 0.08, '#7cc04c', '#3f7d2c');
  }

  // The one who looks at you.
  const who = someone(3, 0, 4, 5, { hat: 'felt' });
  const side = N * (small ? 1.12 : 0.84);
  shade(46, 18, 0.42);
  c.drawImage(studio.shoot((s) => pose(s, [who]), { width: Math.round(side), yaw: 0.3, pitch: 0.06, above: small ? 0.42 : 0.3, fill: 0.99 }), (N - side) / 2, small ? N * 0.0 : N - side);
  c.shadowColor = 'transparent';

  // A rim of light, as on everything of the game's that is laid on the world.
  c.lineWidth = N * 0.028;
  c.strokeStyle = 'rgba(255,252,240,.55)';
  c.beginPath();
  c.roundRect(c.lineWidth / 2, c.lineWidth / 2, N - c.lineWidth, N - c.lineWidth, N * 0.218);
  if (!small) c.stroke();

  return canvas;
}

for (const size of (new URLSearchParams(location.search).get('sizes') ?? '512').split(',').map(Number)) {
  // Halved until close to its size, so that every pixel has its say.
  let from = logo(size);
  while (from.width > size) {
    const to = document.createElement('canvas');
    to.width = to.height = Math.max(size, from.width / 2);
    const t = to.getContext('2d')!;
    t.imageSmoothingQuality = 'high';
    t.drawImage(from, 0, 0, to.width, to.height);
    from = to;
  }
  const img = new Image(size);
  img.src = from.toDataURL('image/png');
  document.body.append(img);
}
