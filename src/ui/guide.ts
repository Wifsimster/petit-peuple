import { headOf, leaveBeside } from './dialog';
import { raiseSheet } from './sheet';
import { interfaceScale } from './size';
import './guide.css';

/**
 * What a new player gets: a short introduction (what the game is, in four
 * lines), then, if they want it, a guided tour that points at the parts of
 * the screen one after the other. Both can be opened again from the menu.
 */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

type Point = readonly [emoji: string, title: string, text: string];

/** What one has to know to begin: the rest is told by the game itself, and by the help. */
const FIRST: readonly Point[] = [
  ['🌱', 'Tu veilles sur eux.', 'Deux petits êtres viennent de naître. Ils ne savent rien : leurs premiers savoirs viendront de toi.'],
  ['✨', 'Ta seule monnaie est l’inspiration.', 'Elle monte toute seule, et paie un savoir, un outil ou un petit miracle.'],
  ['🏡', 'Ils vivent leur vie.', 'Ils s’aiment, se disputent, bâtissent, cherchent par eux-mêmes. Regarde-les, ou laisse-les et reviens.'],
  ['🕯️', 'Ils peuvent mourir.', 'La faim, le froid, la maladie, et parfois pire. Le peuple suivant s’en souviendra.'],
];

const POINTS: readonly Point[] = [
  ['🌱', 'Tu es leur créatrice, ou leur créateur.', 'Deux petits êtres viennent de naître. Ils ne savent rien : c’est toi qui leur transmets leurs premiers savoirs.'],
  ['✨', 'Ta seule monnaie est l’inspiration.', 'Elle monte toute seule. Tu la dépenses pour enseigner un savoir, offrir un outil ou faire un petit miracle quand ils sont bloqués.'],
  ['🏡', 'Ils vivent leur vie sans toi.', 'Ils cueillent, bâtissent, ont des enfants, cherchent par eux-mêmes. Plus ils en savent, moins tu as à faire : tu peux les laisser et revenir.'],
  ['🕯️', 'Ils peuvent mourir, et tout un peuple avec eux.', 'La faim, le froid, la maladie tuent. Une famine, un hiver terrible, un incendie, des pillards ou une guerre peuvent frapper à tout moment. Si le dernier s’éteint, c’est fini : mais le jeu s’en souvient, et le peuple suivant naîtra plus sage.'],
  ['📜', 'Leur histoire est la leur.', 'Dès le premier jour, ils choisissent quoi apprendre et quoi inventer : aucun peuple ne ressemble au précédent. Chacun a son caractère et ses rêves ; ils fondent des villes, se donnent un nom et une croyance.'],
];

const KEYS: ReadonlyArray<readonly [string, string]> = [
  ['Espace', 'Pause'],
  ['1 2 3', 'Vitesse du temps'],
  ['F', 'Flâner'],
  ['T', 'Ce que tu transmets'],
  ['P', 'Habitants'],
  ['G', 'Gazette'],
  ['J', 'Journal'],
  ['S', 'Savoirs'],
  ['C', 'Civilisation'],
  ['M', 'Carte du monde'],
  ['H', 'Rien que le village'],
  ['A E', 'Tourner autour'],
  ['Échap', 'Fermer, ou le menu'],
];

let wished = false;
/** True once, when the tour was asked for from the menu: it starts as soon as the game is on screen. */
export function takeTourWish(): boolean {
  const was = wished;
  wished = false;
  return was;
}
export function wishTour(): void {
  wished = true;
}

/** The introduction. `onStart` is called once it is closed; `withTour` is true when the player asked to be shown around. */
export function openIntro(onStart: (withTour: boolean) => void, playing = false): void {
  let tour = false;
  const dialog = el('dialog', { id: 'intro', className: playing ? 'help' : 'welcome' });
  const touch = matchMedia('(pointer: coarse)').matches;
  const close = (withTour: boolean): void => {
    tour = withTour;
    dialog.close();
  };
  dialog.append(
    headOf(dialog, {
      title: playing ? 'Comment jouer' : 'Bienvenue dans Petit Peuple',
      note: playing ? 'Tu veilles sur un petit peuple, de ses premiers pas jusqu’à ses grandes villes.' : 'Un petit peuple à regarder vivre, de ses premiers pas jusqu’à ses grandes villes.',
      leave: playing ? 'Fermer (Échap)' : 'Commencer sans visite (Échap)',
    }),
    el('ul', { className: 'intro-points' }, ...(playing ? POINTS : FIRST).map(([emoji, title, text]) => el('li', {}, el('span', { className: 'intro-emoji' }, emoji), el('div', {}, el('strong', {}, title), el('p', {}, text))))),
    ...(playing && !touch ? [el('h2', {}, 'Au clavier'), el('dl', { className: 'intro-keys' }, ...KEYS.map(([keys, what]) => el('div', {}, el('dt', {}, ...keys.split(' ').map((k) => el('kbd', {}, k))), el('dd', {}, what))))] : []),
    el('p', { className: 'note' }, `${touch ? 'Glisse pour te déplacer, pince pour approcher, tourne deux doigts pour pivoter.' : 'Glisse pour te déplacer, molette pour approcher, clic droit pour tourner autour du village.'} Tout est enregistré tout seul.`),
    el(
      'div',
      { className: 'dialog-actions' },
      ...(playing ? [] : [el('button', { type: 'button' as const, textContent: 'Sans visite', onclick: () => close(false) })]),
      el('span', { className: 'spacer' }),
      el('button', { type: 'button' as const, className: 'primary big', textContent: playing ? 'Faire la visite guidée' : 'Commencer avec la visite guidée', onclick: () => close(true) }),
    ),
  );
  // Escape is "no tour, just play".
  dialog.addEventListener('close', () => {
    dialog.remove();
    onStart(tour);
  });
  // A help sheet is left like any other; the welcome is not swept away by a stray press.
  if (playing) leaveBeside(dialog);
  document.body.append(dialog);
  dialog.showModal();
}

interface Stop {
  target: string;
  title: string;
  text: string;
  /** Nothing to point at while it is empty: a day without prayers. */
  filled?: true;
  /** Where to point and what to say while the target itself is not on screen yet. */
  soon?: readonly [target: string, text: string];
}

const STOPS: readonly Stop[] = [
  { target: '#prayers', filled: true, title: 'Leurs prières', text: 'Quand ils ont besoin de toi, ils le disent ici. C’est le meilleur indice de ce qu’il faut leur apprendre ensuite.' },
  { target: '#purse', title: 'Ton inspiration', text: 'Ta seule monnaie ✨. Elle vient toute seule, plus vite quand ils sont nombreux et heureux, et se dépense juste en dessous. La croix range ce volet, la touche T le ramène.' },
  { target: '#teachable', title: 'Ce que tu peux transmettre', text: 'Des savoirs à enseigner, des outils et des miracles à offrir, chacun avec son prix. « Dans l’histoire » raconte quand et comment les humains l’ont vraiment trouvé. Commence par la cueillette : elle est offerte.' },
  { target: '#research', title: 'Ce qu’ils cherchent seuls', text: 'Ils réfléchissent aussi par eux-mêmes, lentement. Ce que tu n’enseignes pas, ils finiront souvent par le trouver.' },
  {
    target: '#to-knowledge',
    title: 'L’arbre des savoirs',
    text: 'Tout ce qu’ils savent, relié à ce qui l’a permis. Le chiffre compte leurs acquis ; clique, ou appuie sur la touche S, pour voir l’arbre entier.',
    soon: ['#dock', 'Dès leur premier savoir, deux boutons apparaîtront ici : 🌳 Savoirs, l’arbre de tout ce qu’ils savent (touche S), et 🏗️ Bâtiments, tout ce qu’ils ont bâti et fabriqué (touche B).'],
  },
  { target: '#to-works', title: 'Bâtiments et outils', text: 'Le four, le puits, la hache… tout ce qu’ils ont bâti et fabriqué, qui s’en occupe, et ce qui viendra ensuite. Tu peux leur souffler l’idée d’un endroit, ou leur offrir un outil. La touche B l’ouvre, un clic sur un bâtiment aussi.' },
  { target: '#resources', title: 'Leurs réserves', text: 'Nourriture, bois, pierre, et leur humeur. Une flèche dit ce qui monte ou descend ; passe la souris sur un chiffre pour le détail.' },
  { target: '#pop', title: 'Combien ils sont', text: 'Du campement à la mégalopole : clique pour voir ce qu’il leur manque pour franchir le prochain palier.' },
  { target: '#to-folk', title: 'Leurs visages', text: 'Foyer par foyer, ce que chacun fait à l’instant ; choisis quelqu’un et l’image reste à ses côtés. « Flâner », ou la touche F, laisse le regard aller tout seul de l’un à l’autre : de quoi les regarder vivre pendant des heures.' },
  { target: '#speed', title: 'Le temps', text: 'Pause, vitesse normale, ou accélérée. À ×1, une journée dure un quart d’heure : de quoi lire tout ce qu’ils se disent. La barre d’espace met en pause, les touches 1, 2 et 3 règlent la vitesse. Quand tu quittes, la vie continue un peu sans toi.' },
  { target: '#say', title: 'Leur parler', text: 'Écris-leur en français, comme tu veux : « cueillez les baies », « construisez un four », « comment ça va ? ». Plus tard, un sanctuaire permettra de vraies conversations.' },
  { target: '#to-journal', title: 'Le journal', text: 'Les grandes nouvelles s’écrivent juste au-dessus, puis s’effacent. Ce bouton, ou la touche J, ouvre le journal entier. La croix range tout : le parchemin compte alors ce que tu n’as pas lu.' },
  { target: '#to-civ', title: 'Leur civilisation', text: 'Religion, politique, sciences, arts… huit axes qui avancent avec eux, chacun avec son histoire et ses sources.' },
  { target: '#to-home', title: 'Le menu', text: 'La touche Échap ouvre le menu : sauvegarder, charger, paramètres, quitter. La partie s’enregistre aussi toute seule, et Ctrl+S pose une sauvegarde à tout moment. Bon jeu !' },
];

/** Shows the screen around, one stop at a time. Stops whose element is not on screen are skipped, unless they say where it will be. */
export function startTour(): void {
  const on = (target: string): HTMLElement | null => {
    const node = document.querySelector<HTMLElement>(target);
    return node && node.getClientRects().length > 0 ? node : null;
  };
  const sheet = document.body.classList.contains('sheet');
  document.body.classList.remove('bare');
  const visible = (s: Stop): readonly [HTMLElement, string] | null => {
    // On a phone, what can be passed on lives in a sheet: up for its own stops, down for the others.
    raiseSheet(!!document.querySelector(s.target)?.closest('#panel'));
    const node = on(s.target);
    if (node && (!s.filled || node.childElementCount)) return [node, s.text];
    const place = s.soon && on(s.soon[0]);
    return place ? [place, s.soon![1]] : null;
  };
  const stops = STOPS.filter(visible);
  if (!stops.length) return;
  const ring = el('div', { className: 'tour-ring' });
  const title = el('strong');
  const text = el('p');
  const count = el('span', { className: 'tour-count' });
  const back = el('button', { type: 'button' as const, textContent: 'Précédent' });
  const next = el('button', { type: 'button' as const, className: 'primary' });
  const skip = el('button', { type: 'button' as const, className: 'tour-skip', textContent: 'Passer la visite' });
  const card = el('div', { className: 'tour-card' }, el('header', {}, title, count), text, el('div', { className: 'tour-actions' }, skip, back, next));
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Visite guidée');
  const layer = el('div', { id: 'tour' }, ring, card);
  document.body.append(layer);
  let at = 0;

  const place = (): void => {
    const stop = stops[at] as Stop;
    const found = visible(stop);
    if (!found) return;
    const box = found[0].getBoundingClientRect();
    // Of what scrolls, only the part that shows; and what empties while it is pointed at keeps a place one can see.
    const floor = found[0].closest('#panel')?.getBoundingClientRect().bottom ?? Infinity;
    const r = new DOMRect(box.x, box.y, box.width, Math.max(Math.min(box.bottom, floor) - box.y, 48));
    const pad = 6;
    Object.assign(ring.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
    title.textContent = stop.title;
    text.textContent = found[1];
    count.textContent = `${at + 1} / ${stops.length}`;
    back.disabled = at === 0;
    next.textContent = at === stops.length - 1 ? 'Terminer' : 'Suivant';
    // Beside the element where there is room: below, else above, else over the middle of the screen.
    const w = Math.min(400 * interfaceScale(), innerWidth - 24);
    card.style.width = `${w}px`;
    const h = card.offsetHeight;
    const left = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2));
    let top = r.bottom + 14;
    if (top + h > innerHeight - 12) top = r.top - h - 14;
    if (top < 12) top = Math.max(12, Math.min(innerHeight - h - 12, innerHeight / 2 - h / 2));
    const side = r.width < innerWidth * 0.6 && r.height > innerHeight * 0.4;
    // A tall panel on one side: the card goes next to it rather than on top of it.
    Object.assign(card.style, side ? { left: `${r.left > innerWidth / 2 ? Math.max(12, r.left - w - 16) : Math.min(innerWidth - w - 12, r.right + 16)}px`, top: `${Math.max(12, Math.min(innerHeight - h - 12, r.top + 20))}px` } : { left: `${left}px`, top: `${top}px` });
  };
  // The game goes on behind the tour: what a stop points at may appear, move or grow.
  const watch = setInterval(place, 400);
  const end = (): void => {
    clearInterval(watch);
    removeEventListener('resize', place);
    removeEventListener('keydown', keys, true);
    raiseSheet(sheet);
    layer.remove();
  };
  const go = (step: number): void => {
    at += step;
    if (at >= stops.length) return end();
    at = Math.max(0, at);
    place();
  };
  function keys(e: KeyboardEvent): void {
    if (e.key === 'Escape') end();
    else if (e.key === 'ArrowRight' || e.key === 'Enter') go(1);
    else if (e.key === 'ArrowLeft') go(-1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  back.onclick = () => go(-1);
  next.onclick = () => go(1);
  skip.onclick = end;
  addEventListener('resize', place);
  addEventListener('keydown', keys, true);
  place();
  next.focus();
}
