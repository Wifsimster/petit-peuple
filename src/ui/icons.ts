import type { Affine } from '../render/engine/math';
import { compose, placed, rotX, rotZ, translation } from '../render/engine/math';
import { ink, type Look } from '../render/engine/gl';
import { HAIR, HATS, pose, SKIN, someone, TUNIC } from '../render/folk';
import { Studio, type Shelf, type Shot } from '../render/studio';
import { ADULT_AGE } from '../sim/sim';
import type { Ancestor, Settler, WorkshopKind } from '../sim/types';
import { TOOLS, type ToolId } from '../sim/tools';
import { WORKSHOPS, WORKSHOP_KINDS, isWorkshop } from '../sim/workshops';
import { isGear, WAY } from '../render/assets/gear';
import { DRAWN, SIGNS } from './drawn';

/**
 * The game says things with emoji: they travel well through its texts, its
 * saves and the words of its LLM. On screen each one gives way to a picture of
 * the game's own: a photograph of the model that stands on the island when
 * there is one, a small drawing otherwise. An emoji nobody drew stays as it is.
 */

const at = (x = 0, y = 0, z = 0, yaw = 0, s = 1): Affine => placed(x, y, z, yaw, s);
const one = (name: string, look?: Look, m: Affine = at()) => (shelf: Shelf): void => shelf.batch(name).add(m, look);
const all = (...poses: Array<(shelf: Shelf) => void>) => (shelf: Shelf): void => poses.forEach((p) => p(shelf));

const ROOF = ['#cb6142', '#6d8fb4', '#5f9f8e', '#d9a04c'].map(ink);
const PLASTER = ink('#5b7fb0');
const home = (model: string, x: number, z: number, roof: number, yaw = 0): ((shelf: Shelf) => void) => one(model, { a: ROOF[roof], b: PLASTER }, at(x, 0, z, yaw));
const leaf = (hex: string): Look => ({ a: ink(hex) });

const FACE: Shot = { yaw: 0.3, pitch: 0.16 };
const TOOL: Shot = { yaw: 1.2, pitch: 0.12 };
/** A tool leans to the right of the picture, its working end showing its profile. */
const tilted = (name: string, lean = 0.6): ((shelf: Shelf) => void) => one(name, undefined, rotX(lean));

interface Photo {
  pose: (shelf: Shelf) => void;
  shot?: Shot;
}
const bare = (emoji: string): string => emoji.replace(/\uFE0F/g, '');

/** A tool of theirs, seen from the side that tells what it is. */
function ofTool(id: ToolId): Photo {
  if (!isGear(id)) return id === 'basket' ? { pose: one('tool:basket') } : { pose: tilted(`tool:${id}`), shot: TOOL };
  const name = `gear:${id}`;
  if (WAY[id] === 'swing') return { pose: tilted(name), shot: TOOL };
  if (WAY[id] === 'pole') return { pose: one(name, undefined, rotZ(-0.7)), shot: { yaw: 0.3, pitch: 0.1 } };
  return { pose: one(name), shot: { yaw: 0.5, pitch: id === 'yoke' || id === 'scale' || id === 'plumb' || id === 'net' ? 0.2 : 0.45 } };
}
/** A place of the village, as it stands there. */
const ofPlace = (kind: WorkshopKind): Photo => ({ pose: one(`place:${kind}`, kind === 'orchard' ? { a: ink('#8fbf4c'), b: ink('#e0364a') } : { a: ROOF[WORKSHOP_KINDS.indexOf(kind) % 4], b: PLASTER }), shot: { pitch: 0.42 } });
const PLACES: Record<string, Photo> = Object.fromEntries(WORKSHOP_KINDS.map((kind) => [bare(WORKSHOPS[kind].emoji), ofPlace(kind)]));
/** A few of their emoji already say something else in the game, and keep the drawing they had. */
const HANDS: Record<string, Photo> = Object.fromEntries((Object.keys(TOOLS) as ToolId[]).filter((id) => !(bare(TOOLS[id].emoji) in DRAWN)).map((id) => [bare(TOOLS[id].emoji), ofTool(id)]));

export const PHOTOS: Record<string, Photo> = {
  ...PLACES,
  ...HANDS,
  // What they gather and make.
  '🍓': { pose: one('carried:food') },
  '🪵': { pose: one('woodpile0', undefined, at(0, 0, 0, 0.5)) },
  '🪨': { pose: one('rock0') },
  '🍯': { pose: one('hives') },
  '🔨': { pose: tilted('tool:hammer'), shot: TOOL },
  '🛠': { pose: all(one('tool:hammer', undefined, compose(translation(0, 0, 0.13), rotX(-0.7))), one('tool:axe', undefined, compose(translation(0.06, 0, -0.13), rotX(0.7)))), shot: TOOL },
  '⚒': { pose: one('forge', { a: ROOF[1] }) },
  // Where they live, from the camp to the megalopolis.
  '🛖': { pose: one('hut0') },
  '🏠': { pose: home('house1_0', 0, 0, 0) },
  '🏡': { pose: home('cottage0', 0, 0, 3) },
  '🏘': { pose: all(home('house1_1', 0, 0.62, 0), home('house2_0', 0.75, -0.35, 1)) },
  '🏛': { pose: one('library', { a: ROOF[2] }) },
  '🌆': { pose: all(home('house3_0', 0, 0.75, 0), home('house3_1', 0.95, 0, 1), home('house2_1', 0.05, -0.55, 2), home('house2_0', 1.0, 0.95, 3)) },
  '🌃': { pose: all(one('lighthouse', { a: ROOF[0] }, at(0.1, 0, -0.5, 0, 1.25)), home('house3_1', 0.95, 0, 1), home('house3_0', 0, 0.75, 2), home('house2_0', 1.0, 0.95, 0)) },
  '🏗': { pose: one('scaffold') },
  '🗼': { pose: one('tower', { a: ROOF[1] }) },
  '🗿': { pose: one('statue') },
  '🛕': { pose: one('shrine2') },
  '💧': { pose: one('well') },
  '⚓': { pose: one('pier') },
  // On the road.
  '🎒': { pose: (s) => pose(s, [someone(2, 1, 0, 3, { bundle: true, hat: 'felt' })]), shot: { yaw: 0.35, pitch: 0.12, above: 0.36 } },
  '⛵': { pose: all(one('boat'), one('sail', { a: ink('#e4572e') })), shot: { yaw: 1.1, pitch: 0.3 } },
  '🛒': { pose: all(one('cart'), one('load', { a: ink('#d9c38f'), b: ink('#e2902e') }, at(0, 0.16, 0, 0, 0.9))) },
  '🛞': { pose: one('wheel'), shot: { yaw: 0.9, pitch: 0.1 } },
  '🧭': { pose: one('sign'), shot: { yaw: 0.35, pitch: 0.25 } },
  // What grows and grazes.
  '🌳': { pose: all(one('oakTrunk0'), one('oak0', leaf('#6fbf4c'))), shot: { pitch: 0.25 } },
  '🌲': { pose: all(one('pineTrunk0'), one('pine0', leaf('#4d9668'))), shot: { pitch: 0.25 } },
  '🍇': { pose: all(one('bush0', leaf('#64ad4a')), one('berries0'), one('berries1'), one('berries2'), one('berries3')) },
  '🐐': { pose: one('sheep'), shot: { yaw: 0.9, pitch: 0.2 } },
  // The people themselves.
  '👥': { pose: (s) => pose(s, [someone(1, 0, 2, 0, { x: -0.2, z: 0.1 }), someone(7, 2, 1, 1, { x: 0.26, z: -0.16, yaw: -0.2 })]), shot: { ...FACE, above: 0.46 } },
  '👪': { pose: (s) => pose(s, [someone(1, 1, 0, 2, { x: -0.3 }), someone(7, 3, 1, 4, { x: 0.32, z: -0.12 }), someone(5, 2, 0, 3, { x: 0.02, z: 0.24, size: 0.66, child: true })]), shot: { ...FACE, above: 0.3 } },
  '👶': { pose: (s) => pose(s, [someone(3, 0, 3, 6, { child: true })]), shot: { ...FACE, above: 0.42 } },
  '🧒': { pose: (s) => pose(s, [someone(4, 1, 4, 5, { child: true })]), shot: { ...FACE, above: 0.42 } },
  '🧓': { pose: (s) => pose(s, [someone(6, 0, 0, 7, { elder: true, tool: 'cane' })]), shot: { ...FACE, above: 0.42 } },
};

const KNOWN = new Set([PHOTOS, DRAWN, SIGNS].flatMap((set) => Object.keys(set)).map(bare));
/** Every emoji the interface has a picture for. */
export const PICTURED: readonly string[] = [...KNOWN];
const PATTERN = new RegExp(`(?:${[...KNOWN].sort((a, b) => b.length - a.length).join('|')})\\uFE0F?`, 'gu');

const SIDE = 96;
const RIM = 3;
/** Cuts a photograph out with a fine dark edge, so that pale things still read on paper when they are as small as a letter. */
function outlined(photo: HTMLCanvasElement): HTMLCanvasElement {
  const cut = document.createElement('canvas');
  const mask = document.createElement('canvas');
  cut.width = cut.height = mask.width = mask.height = SIDE;
  const m = mask.getContext('2d')!;
  for (let k = 0; k < 16; k++) m.drawImage(photo, RIM + Math.cos((k * Math.PI) / 8) * (RIM - 0.5), RIM + Math.sin((k * Math.PI) / 8) * (RIM - 0.5));
  m.globalCompositeOperation = 'source-in';
  m.fillStyle = '#5b3d27';
  m.fillRect(0, 0, SIDE, SIDE);
  const c = cut.getContext('2d')!;
  c.globalAlpha = 0.62;
  c.drawImage(mask, 0, 0);
  c.globalAlpha = 1;
  c.drawImage(photo, RIM, RIM);
  return cut;
}

const pictures = new Map<string, string>();

/** Address of the picture that stands for an emoji; taken the first time it is asked for. */
export function pictureOf(emoji: string): string | null {
  const key = bare(emoji);
  const had = pictures.get(key);
  if (had) return had;
  let url: string | null = null;
  const drawing = DRAWN[key] ?? SIGNS[key];
  if (drawing) url = URL.createObjectURL(new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24">${drawing}</svg>`], { type: 'image/svg+xml' }));
  else {
    const photo = PHOTOS[key];
    if (!photo) return null;
    try {
      const studio = Studio.shared;
      url = Studio.address(outlined(studio.shoot(photo.pose, { width: SIDE - RIM * 2, fill: 1, ...photo.shot })));
    } catch {
      // No second canvas on this machine: the emoji will do.
      return null;
    }
  }
  pictures.set(key, url);
  return url;
}

/** The same picture as an element; an emoji nobody drew comes back as text. */
export function icon(emoji: string): Node {
  const url = pictureOf(emoji);
  if (!url) return document.createTextNode(emoji);
  const i = document.createElement('i');
  i.className = 'ico';
  i.setAttribute('aria-hidden', 'true');
  if (bare(emoji) in SIGNS) {
    i.classList.add('sign');
    i.style.setProperty('mask-image', `url("${url}")`);
  } else i.style.backgroundImage = `url("${url}")`;
  return i;
}

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'OPTION', 'SELECT', 'TITLE']);

/** In French « : », « ; », « ! », « ? », « % » and the guillemets stay on the line of the word they go with, and a number is never cut in two. */
export const bound = (words: string): string => words.replace(/ (?=[:;!?%»])|(?<=«) |(?<=\d) (?=\d{3}(?!\d))/g, '\u00a0');

/** Puts pictures in place of the emoji of a text, and keeps its punctuation from falling to the next line. */
function swap(text: Text): void {
  if (!text.parentElement || SKIP.has(text.parentElement.tagName)) return;
  const words = bound(text.data);
  if (words !== text.data) text.data = words;
  const found = [...words.matchAll(PATTERN)];
  if (!found.length) return;
  const out = document.createDocumentFragment();
  let from = 0;
  let any = false;
  for (const m of found) {
    const drawn = icon(m[0]);
    if (drawn.nodeType === Node.TEXT_NODE) continue;
    any = true;
    if (m.index > from) out.append(words.slice(from, m.index));
    out.append(drawn);
    from = m.index + m[0].length;
  }
  if (!any) return;
  if (from < words.length) out.append(words.slice(from));
  text.replaceWith(out);
}

function sweep(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) return swap(root as Text);
  if (root.nodeType !== Node.ELEMENT_NODE || SKIP.has((root as Element).tagName)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  texts.forEach(swap);
}

/** From now on, whatever writes an emoji in the page gets a picture instead, and its words are set as French asks, before any of it is painted. */
export function startIcons(): void {
  sweep(document.body);
  new MutationObserver((changes) => {
    for (const c of changes) {
      if (c.type === 'characterData') swap(c.target as Text);
      else c.addedNodes.forEach((n) => n.isConnected && sweep(n));
    }
  }).observe(document.body, { childList: true, characterData: true, subtree: true });
}

// --------------------------------------------------------------- plates

const plates = new Map<string, string | null>();
/** The larger picture of a place or a tool if it was already taken; null when this machine cannot take any. */
export const platedAlready = (id: string): string | null | undefined => plates.get(id);

/** Address of a larger picture of a place or a tool, for the book that lists them; taken the first time it is asked for. */
export function plateOf(id: WorkshopKind | ToolId): string | null {
  const had = plates.get(id);
  if (had !== undefined) return had;
  let url: string | null = null;
  try {
    const studio = Studio.shared;
    const place = isWorkshop(id);
    const { pose, shot } = place ? ofPlace(id) : ofTool(id);
    url = Studio.address(studio.shoot(pose, { width: 480, height: 360, fill: place ? 0.92 : 0.8, ...(place ? { ground: 0.28 } : {}), ...shot }));
  } catch {
    // No second canvas on this machine: the words will do.
  }
  plates.set(id, url);
  return url;
}

// ------------------------------------------------------------ portraits

const faces = new Map<string, string | null>();

/** Those who are gone, as they were remembered: at peace. Null for whoever left before faces were kept. */
export const likenessOf = (a: Ancestor): Likeness | null => (a.id === undefined || !a.look ? null : { id: a.id, look: a.look, age: ADULT_AGE, elder: !!a.elder, craft: null, mood: 60, sick: 0 });

/** What it takes to draw someone. */
export type Likeness = Pick<Settler, 'id' | 'look' | 'age' | 'elder' | 'craft' | 'mood' | 'sick'>;

/** Address of a settler's portrait, as they look today: older, with the hat of their trade, or under the weather. */
export function portraitOf(s: Likeness): string | null {
  const child = s.age < ADULT_AGE;
  // A child is drawn again as they grow, a few times and no more.
  const grown = child ? Math.round((s.age / ADULT_AGE) * 3) / 3 : 1;
  const sad = s.mood < 35;
  const sick = s.sick > 0;
  const hat = !child && s.craft ? (HATS[s.craft] ?? null) : null;
  const key = [s.id, s.look.skin % SKIN.length, s.look.hair % HAIR.length, s.look.tunic % TUNIC.length, child, grown, s.elder, hat, sad, sick].join();
  let url = faces.get(key);
  if (url === undefined) {
    try {
      const studio = Studio.shared;
      const who = someone(s.id, s.look.skin, s.look.hair, s.look.tunic, { child, grown, elder: s.elder, hat, sad, sick, scarf: sick });
      url = Studio.address(studio.shoot((shelf) => pose(shelf, [who]), { yaw: 0.38, pitch: 0.1, above: 0.4, width: 192, fill: 0.98 }));
    } catch {
      url = null;
    }
    faces.set(key, url);
  }
  return url;
}

