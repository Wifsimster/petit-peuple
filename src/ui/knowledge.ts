import { knowledgeCount, knowledgeTree, type KnowledgeKind, type KnowledgeNode } from '../sim/knowledge';
import { DAY_LENGTH } from '../sim/seasons';
import { isNight } from '../sim/sim';
import type { GameState, Settler } from '../sim/types';
import { headOf, leaveBeside } from './dialog';
import { showTopic, topicOf } from './explain';
import { portraitOf } from './icons';
import { writing } from './keys';
import './knowledge.css';

/**
 * Their knowledge, opened from the dock, from what they are seeking in the
 * panel or with a key. At the top, what they are after today and who is at it;
 * under it a wide map, one column per depth, where every foundation is a link;
 * then the works that stand on nothing but themselves.
 */

/** A length of the map, which grows with the rest of the interface. */
const rem = (px: number): string => `${px / 16}rem`;
const escape = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const KINDS: Record<KnowledgeKind, string> = { skill: 'Savoir', tool: 'Outil', invention: 'Invention', custom: 'Coutume', monument: 'Édifice', step: 'Voie' };

const percent = (n: KnowledgeNode): number => Math.round(Math.max(0, Math.min(1, n.progress ?? 0)) * 100);
const dayOf = (time: number): number => Math.floor(time / DAY_LENGTH) + 1;

/** What can be shown alone: a kind of discovery, or what their mind only glimpsed. */
type Sieve = KnowledgeKind | 'open';
const sieveOf = (n: KnowledgeNode): Sieve => (n.status === 'open' ? 'open' : n.kind);

/** Five columns fit side by side in the widest sheet. */
const W = 208;
const H = 50;
const COL = 238;
const ROW = 60;

/** What stands on nothing and carries nothing: a tree would only pile these up along its left edge. */
function apart(nodes: readonly KnowledgeNode[]): Set<string> {
  const carries = new Set(nodes.flatMap((n) => n.parents));
  return new Set(nodes.filter((n) => n.kind !== 'skill' && !n.parents.length && !carries.has(n.name)).map((n) => n.name));
}

/** One discovery. `more` carries its place and its lineage, for those that have one. */
function card(n: KnowledgeNode, seek: string, more = ''): string {
  const kind = KINDS[n.kind];
  const sub = n.status === 'researching' ? 'En cours' : n.status === 'open' ? 'Entrevue' : n.time === undefined ? kind : `${kind} · jour ${dayOf(n.time)}`;
  return (
    `<li data-sieve="${sieveOf(n)}"><button type="button" class="k-node k-${n.kind} ${n.status}${n.name === seek ? ' seek' : ''}" data-know="${escape(n.name)}" title="${escape(n.desc)}"${more}>` +
    `<span class="k-art" aria-hidden="true">${n.emoji}</span><span class="k-name">${escape(n.name)}</span><small>${sub}</small></button></li>`
  );
}

/** The wide map: one column per depth, each discovery level with its foundations. `seek` names the one the player came for. */
function mapHtml(nodes: readonly KnowledgeNode[], seek: string): string {
  const index = new Map(nodes.map((n, i) => [n.name, i]));
  // A node sits at the mean height of its foundations, pushed down when the place is taken.
  const row = new Map<string, number>();
  const deepest = Math.max(...nodes.map((n) => n.depth));
  for (let d = 0; d <= deepest; d++) {
    const column = nodes.filter((n) => n.depth === d).map((n, i) => ({ n, wish: n.parents.length ? n.parents.reduce((sum, p) => sum + row.get(p)!, 0) / n.parents.length : i }));
    column.sort((a, b) => a.wish - b.wish);
    let free = 0;
    for (const { n, wish } of column) {
      const at = Math.max(wish, free);
      row.set(n.name, at);
      free = at + 1;
    }
  }
  const at = (n: KnowledgeNode): { x: number; y: number } => ({ x: n.depth * COL + 4, y: row.get(n.name)! * ROW + 4 });
  // Everything a discovery stands on, itself included: what lights up when it is pointed at.
  const line = new Map<string, Set<number>>();
  for (const n of nodes) line.set(n.name, new Set([index.get(n.name)!, ...n.parents.flatMap((p) => [...line.get(p)!])]));
  const width = deepest * COL + W + 8;
  const height = Math.max(...row.values()) * ROW + H + 12;
  const edges = nodes
    .flatMap((n) =>
      n.parents.map((p) => {
        const a = at(nodes[index.get(p)!]!);
        const b = at(n);
        const bend = (b.x - a.x - W) / 2;
        return `<path class="${n.status}" data-a="${index.get(p)}" data-b="${index.get(n.name)}" d="M${a.x + W},${a.y + H / 2} C${a.x + W + bend},${a.y + H / 2} ${b.x - bend},${b.y + H / 2} ${b.x},${b.y + H / 2}"/>`;
      }),
    )
    .join('');
  const cards = nodes.map((n, i) => card(n, seek, ` style="left:${rem(at(n).x)};top:${rem(at(n).y)}" data-i="${i}" data-line="${[...line.get(n.name)!].join(' ')}"`)).join('');
  return `<div class="k-map" style="width:${rem(width)};height:${rem(height)}"><svg viewBox="0 0 ${width} ${height}" aria-hidden="true">${edges}</svg><ol>${cards}</ol></div>`;
}

const RANKS: Record<KnowledgeNode['status'], number> = { researching: 0, open: 1, acquired: 2 };

/** Everything they know: what leads to what, then the works that stand alone, the latest first. */
export function knowledgeMapHtml(state: GameState, seek = ''): string {
  const nodes = knowledgeTree(state);
  if (!nodes.length) return '<p class="empty">Rien encore. Leur arbre grandira avec leurs découvertes.</p>';
  const alone = apart(nodes);
  const linked = nodes.filter((n) => !alone.has(n.name));
  const works = nodes
    .map((n, i) => ({ n, i }))
    .filter(({ n }) => alone.has(n.name))
    .sort((a, b) => RANKS[a.n.status] - RANKS[b.n.status] || (b.n.time ?? 0) - (a.n.time ?? 0) || b.i - a.i)
    .map(({ n }) => card(n, seek));
  const section = (name: string, title: string, body: string): string => `<section class="${name}"><h2>${title}</h2>${body}</section>`;
  return `<div class="k-sheet">${linked.length ? section('k-tree', 'De fondation en découverte', mapHtml(linked, seek)) : ''}${works.length ? section('k-works', 'Leurs propres idées', `<ol>${works.join('')}</ol>`) : ''}</div>`;
}

const AT_IT = 5;
/** Those who have their mind on it right now, or are on their way to a quiet place for it. */
const thinkers = (state: GameState): Settler[] => state.settlers.filter((s) => s.task.kind === 'life' && s.task.act === 'study');

/** What they are after today, who is at it, and what they found last. The figures are left out: they move all the time, and are written in place. */
export function knowledgeNowHtml(state: GameState): string {
  const nodes = knowledgeTree(state);
  const now = nodes.find((n) => n.status === 'researching');
  const found = nodes.filter((n) => n.status === 'acquired' && n.time !== undefined).sort((a, b) => b.time! - a.time!);
  const at = now ? thinkers(state) : [];
  const names = at.slice(0, AT_IT).map((s) => escape(s.name));
  const more = at.length - names.length;
  const said = more > 0 ? `${names.join(', ')} et ${more} autre${more > 1 ? 's' : ''}` : names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : names[0];
  const who = said ? `${said} ${at.length > 1 ? 'y réfléchissent' : 'y réfléchit'}` : isNight(state) ? 'La nuit porte conseil' : 'Chacun est à ses tâches pour l’instant';
  const faces = at
    .slice(0, AT_IT)
    .map((s) => {
      const face = portraitOf(s);
      return `<button type="button" class="k-face" data-meet="${s.id}" title="Aller voir ${escape(s.name)}" aria-label="Aller voir ${escape(s.name)}">${face ? `<img src="${face}" alt="">` : ''}</button>`;
    })
    .join('');
  const quest = now
    ? `<button type="button" class="k-subject" data-seek="${escape(now.name)}" title="Voir où cela se place"><span class="k-art" aria-hidden="true">${now.emoji}</span><span class="k-lead">Ils cherchent</span><strong>${escape(now.name)}</strong><b class="k-done"></b><span class="k-bar" aria-hidden="true"><i></i></span></button>` +
      `<p class="k-why">${escape(now.desc)}</p><div class="k-who">${faces ? `<span class="k-faces">${faces}</span>` : ''}<span>${who}.</span></div>`
    : `<div class="k-subject idle"><span class="k-art" aria-hidden="true">💭</span><span class="k-lead">En ce moment</span><strong>Ils se demandent quoi chercher</strong></div>`;
  const last = found
    .slice(0, 4)
    .map((n) => `<li><button type="button" data-seek="${escape(n.name)}" title="${escape(n.desc)}"><span class="k-art" aria-hidden="true">${n.emoji}</span><strong>${escape(n.name)}</strong><small>jour ${dayOf(n.time!)}</small></button></li>`)
    .join('');
  return `<div class="k-quest">${quest}</div>${last ? `<div class="k-last"><h2>Dernières trouvailles</h2><ol>${last}</ol></div>` : ''}`;
}

let dialog: HTMLDialogElement | null = null;
let shown = '';
let shownNow = '';
let sought = '';
let sieve: Sieve | null = null;
/** False until the mouse moves by itself: a card that comes to lie under a resting pointer was not pointed at. */
let aimed = false;

const all = <T extends Element = HTMLElement>(selector: string): T[] => [...(dialog?.querySelectorAll<T>(selector) ?? [])];
const scroller = (): HTMLElement | null => dialog?.querySelector<HTMLElement>('.k-scroll') ?? null;
const cardOf = (name: string): HTMLElement | undefined => all('.k-scroll .k-node').find((n) => n.dataset.know === name);

/** The kinds that can be shown alone, with how many there are of each. One kind only is no choice. */
function paintSieves(nodes: readonly KnowledgeNode[]): void {
  const bar = dialog?.querySelector<HTMLElement>('.k-sieves');
  if (!bar) return;
  const count = new Map<Sieve, number>();
  for (const n of nodes) count.set(sieveOf(n), (count.get(sieveOf(n)) ?? 0) + 1);
  if (sieve && !count.has(sieve)) sieve = null;
  const names: ReadonlyArray<readonly [Sieve, string]> = [...(Object.keys(KINDS) as KnowledgeKind[]).map((k) => [k, `${KINDS[k]}s`] as const), ['open', 'Entrevues']];
  const chips = names.filter(([k]) => count.has(k)).map(([k, name]) => `<button type="button" class="k-chip k-${k}" data-only="${k}" aria-pressed="${sieve === k}">${name} <b>${count.get(k)}</b></button>`);
  bar.hidden = chips.length < 2;
  const html = `<button type="button" class="k-chip" data-only="" aria-pressed="${!sieve}">Tout <b>${nodes.length}</b></button>${chips.join('')}`;
  if (bar.dataset.html === html) return;
  const held = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.k-chip')?.dataset.only;
  bar.dataset.html = html;
  bar.innerHTML = html;
  if (held !== undefined) all('.k-chip').find((c) => c.dataset.only === held)?.focus({ preventScroll: true });
}

/** On the map the others fade, for the links to stay readable; among the works they step aside. */
function sift(): void {
  for (const li of all('.k-scroll li')) {
    const out = !!sieve && li.dataset.sieve !== sieve;
    li.classList.toggle('off', out);
    if (li.closest('.k-works')) li.hidden = out;
  }
  scroller()?.classList.toggle('sifted', !!sieve);
  for (const section of all('.k-sheet > section')) section.hidden = !section.querySelector('li:not(.off)');
}

/** Redraws the open tree when their knowledge changed; costs nothing while it is closed. */
export function syncKnowledgeMap(state: GameState): void {
  const scroll = scroller();
  if (!dialog || !scroll) return;
  const nodes = knowledgeTree(state);
  const now = knowledgeNowHtml(state);
  if (now !== shownNow) {
    shownNow = now;
    dialog.querySelector('.k-now')!.innerHTML = now;
  }
  const going = nodes.find((n) => n.status === 'researching');
  if (going) {
    const done = `${percent(going)} %`;
    const [text, bar] = [dialog.querySelector<HTMLElement>('.k-done'), dialog.querySelector<HTMLElement>('.k-now .k-bar > i')];
    if (text && text.textContent !== done) text.textContent = done;
    if (bar) bar.style.width = done.replace(' ', '');
  }
  const { done, open } = knowledgeCount(nodes);
  const line = `${done} découverte${done > 1 ? 's' : ''}${open ? `, ${open} seulement entrevue${open > 1 ? 's' : ''}` : ''}. Chaque lien part d’une fondation et mène à ce qu’elle a permis.`;
  const note = dialog.querySelector<HTMLElement>('.sheet-note')!;
  if (note.textContent !== line) note.textContent = line;
  const html = knowledgeMapHtml(state, sought);
  if (html === shown) return;
  shown = html;
  // The cards are new ones: the one that had the keyboard keeps it.
  const held = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.k-scroll .k-node')?.dataset.know;
  scroll.innerHTML = html;
  paintSieves(nodes);
  sift();
  if (held) cardOf(held)?.focus({ preventScroll: true });
}

/** True when a key press asks for the tree: a bare S, never Ctrl+S (which saves) and never a letter being typed. */
export function wantsTree(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>, typing: boolean): boolean {
  return !typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 's';
}

/** A press that moves drags the map; the click that would follow it opens nothing. */
function pan(scroll: HTMLElement): void {
  let grip: { x: number; y: number; left: number; top: number } | null = null;
  let dragged = false;
  const drop = (): void => {
    grip = null;
    scroll.classList.remove('dragging');
  };
  scroll.addEventListener('pointerdown', (e) => {
    dragged = false;
    const box = scroll.getBoundingClientRect();
    // Fingers scroll by themselves, and so do the scrollbars.
    const inside = e.clientX - box.left < scroll.clientLeft + scroll.clientWidth && e.clientY - box.top < scroll.clientTop + scroll.clientHeight;
    grip = e.button === 0 && e.pointerType !== 'touch' && inside ? { x: e.clientX, y: e.clientY, left: scroll.scrollLeft, top: scroll.scrollTop } : null;
  });
  scroll.addEventListener('pointermove', (e) => {
    if (!grip) return;
    if (!(e.buttons & 1)) return drop();
    const dx = e.clientX - grip.x;
    const dy = e.clientY - grip.y;
    if (!dragged) {
      if (Math.hypot(dx, dy) < 5) return;
      dragged = true;
      scroll.setPointerCapture(e.pointerId);
      scroll.classList.add('dragging');
    }
    scroll.scrollLeft = grip.left - dx;
    scroll.scrollTop = grip.top - dy;
  });
  scroll.addEventListener('pointerup', drop);
  scroll.addEventListener('pointercancel', drop);
  scroll.addEventListener(
    'click',
    (e) => {
      if (!dragged) return;
      dragged = false;
      e.stopPropagation();
      e.preventDefault();
    },
    true,
  );
}

function light(map: HTMLElement | null, node: HTMLElement | null): void {
  if (!map) return;
  const line = new Set(node?.dataset.line?.split(' '));
  map.classList.toggle('focus', !!node);
  for (const el of map.querySelectorAll<HTMLElement>('.k-node')) el.classList.toggle('lit', line.has(el.dataset.i!));
  for (const el of map.querySelectorAll<SVGPathElement>('path')) el.classList.toggle('lit', line.has(el.dataset.a!) && line.has(el.dataset.b!));
}

/** Brings one discovery to the middle, ringed with gold and its lineage lit. */
function seekOut(name: string, behavior: ScrollBehavior = 'auto'): void {
  const node = cardOf(name);
  if (!node) return;
  sought = name;
  aimed = false;
  // Asked for by name, it shows whatever was being sifted.
  if (sieve && node.closest('li')?.classList.contains('off')) {
    sieve = null;
    for (const c of all('.k-chip')) c.setAttribute('aria-pressed', String(!c.dataset.only));
    sift();
  }
  for (const n of all('.k-node.seek')) n.classList.remove('seek');
  node.classList.add('seek');
  node.focus({ preventScroll: true });
  node.scrollIntoView({ block: 'center', inline: 'center', behavior });
}

/** Opens the tree; `seek` is the discovery to bring into view and point out. */
function openMap(state: GameState, meet: (id: number) => void, seek = ''): void {
  if (dialog?.open) return;
  dialog?.remove();
  sought = seek;
  sieve = null;
  aimed = false;
  const self = Object.assign(document.createElement('dialog'), { id: 'knowledge-map' });
  dialog = self;
  const fullscreen = Object.assign(document.createElement('button'), { type: 'button' as const, className: 'sheet-close k-fullscreen-toggle', textContent: '⛶' });
  self.append(headOf(self, { title: '🌳 Arbre des savoirs', note: '', tools: [fullscreen], leave: 'Revenir au village (Échap ou S)' }));
  self.insertAdjacentHTML(
    'beforeend',
    '<div class="k-now"></div><div class="k-sieves" role="group" aria-label="Ne montrer que"></div><div class="k-scroll" tabindex="0" aria-label="Arbre des savoirs"></div>',
  );
  const scroll = scroller()!;
  const syncFullscreen = (): void => {
    const active = document.fullscreenElement === self || self.classList.contains('k-fullscreen');
    const label = active ? 'Quitter le plein écran' : 'Afficher en plein écran';
    fullscreen.setAttribute('aria-pressed', String(active));
    fullscreen.title = label;
    fullscreen.setAttribute('aria-label', label);
  };
  syncFullscreen();
  fullscreen.addEventListener('click', async () => {
    if (self.classList.contains('k-fullscreen')) {
      self.classList.remove('k-fullscreen');
    } else if (document.fullscreenElement === self) {
      await document.exitFullscreen().catch(() => {});
    } else if (self.requestFullscreen) {
      try {
        await self.requestFullscreen();
      } catch {
        self.classList.toggle('k-fullscreen');
      }
    } else {
      self.classList.toggle('k-fullscreen');
    }
    syncFullscreen();
  });
  document.addEventListener('fullscreenchange', syncFullscreen);
  const point = (e: Event): void => light(scroll.querySelector<HTMLElement>('.k-map'), (e.target as HTMLElement).closest<HTMLElement>('.k-map .k-node'));
  scroll.addEventListener('pointerover', (e) => (aimed || e.pointerType !== 'mouse') && point(e));
  scroll.addEventListener('pointermove', (e) => {
    if (aimed || !(e.movementX || e.movementY)) return;
    aimed = true;
    point(e);
  });
  scroll.addEventListener('focusin', point);
  scroll.addEventListener('pointerleave', () => light(scroll.querySelector<HTMLElement>('.k-map'), null));
  pan(scroll);
  leaveBeside(self);
  self.addEventListener('click', (e) => {
    const on = (e.target as HTMLElement).closest<HTMLElement>('[data-seek], [data-meet], [data-only]');
    if (!on) return;
    if (on.dataset.seek !== undefined) seekOut(on.dataset.seek, matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
    else if (on.dataset.meet !== undefined) {
      self.close();
      meet(Number(on.dataset.meet));
    } else {
      // Fewer cards are no reason for the sheet to shrink under the pointer.
      scroll.style.flexBasis = `${scroll.offsetHeight}px`;
      sieve = (on.dataset.only || null) as Sieve | null;
      for (const c of all('.k-chip')) c.setAttribute('aria-pressed', String((c.dataset.only || null) === sieve));
      sift();
      scroll.scrollTo(0, 0);
      if (sieve) scroll.querySelector('li:not(.off)')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  });
  self.addEventListener('close', () => {
    if (document.fullscreenElement === self) void document.exitFullscreen().catch(() => {});
    document.removeEventListener('fullscreenchange', syncFullscreen);
    self.remove();
    if (dialog === self) dialog = null;
  });
  document.body.append(self);
  shown = shownNow = '';
  syncKnowledgeMap(state);
  self.showModal();
  if (seek) seekOut(seek);
  // What is being sought is the newest branch: the map starts where it grows.
  else scroll.querySelector<HTMLElement>('.k-map .researching')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** One listener on the page serves every way in: the button of the dock, what they seek in the panel, the S key. `meet` goes to someone. */
export function initKnowledge(state: () => GameState, meet: (id: number) => void): void {
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const opener = target.closest<HTMLElement>('[data-know-open]');
    if (opener) return openMap(state(), meet, opener.dataset.knowOpen);
    const name = target.closest<HTMLElement>('[data-know]')?.dataset.know;
    const topic = name && topicOf(state(), name);
    if (topic) showTopic(topic);
  });
  // The panel is rewritten often: a press may begin on one button and end on its successor, which is no click, so the release counts too.
  document.addEventListener('pointerup', (e) => {
    const opener = (e.target as HTMLElement).closest?.<HTMLElement>('#research [data-know-open]');
    if (opener && e.button === 0) openMap(state(), meet, opener.dataset.knowOpen);
  });
  document.addEventListener('keydown', (e) => {
    if (e.repeat || !wantsTree(e, writing(e.target as Element | null))) return;
    // Never over another dialog or the guided tour, nor before the tree has a first leaf.
    if (document.querySelector('dialog[open]:not(#knowledge-map)') || document.getElementById('tour')) return;
    if (dialog?.open) dialog.close();
    else if (knowledgeTree(state()).length) openMap(state(), meet);
  });
}
