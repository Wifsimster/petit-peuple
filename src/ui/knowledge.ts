import { knowledgeTree, type KnowledgeKind, type KnowledgeNode } from '../sim/knowledge';
import type { GameState } from '../sim/types';
import { showTopic, topicOf } from './explain';
import './knowledge.css';

/**
 * Their knowledge as a wide map, opened from the top bar, from what they are
 * seeking in the panel or with a key: one column per depth, where every
 * foundation is a link.
 */

const escape = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const KINDS: Record<KnowledgeKind, string> = { skill: 'Savoir', tool: 'Outil', invention: 'Invention', custom: 'Coutume', monument: 'Édifice', step: 'Voie' };

const percent = (n: KnowledgeNode): number => Math.round(Math.max(0, Math.min(1, n.progress ?? 0)) * 100);
const meter = (n: KnowledgeNode): string => (n.status === 'researching' ? `<span class="k-bar" role="img" aria-label="En cours : ${percent(n)} %"><i style="width:${percent(n)}%"></i></span>` : '');

const W = 214;
const H = 50;
const COL = 252;
const ROW = 64;

/** The wide map: one column per depth, each discovery level with its foundations. `seek` names the one the player came for. */
export function knowledgeMapHtml(state: GameState, seek = ''): string {
  const nodes = knowledgeTree(state);
  if (!nodes.length) return '<p class="empty">Rien encore. Leur arbre grandira avec leurs découvertes.</p>';
  const index = new Map(nodes.map((n, i) => [n.name, i]));
  // A node sits at the mean height of its foundations, pushed down when the place is taken.
  const row = new Map<string, number>();
  for (let d = 0; d <= Math.max(...nodes.map((n) => n.depth)); d++) {
    const column = nodes.filter((n) => n.depth === d).map((n, i) => ({ n, wish: n.parents.length ? n.parents.reduce((sum, p) => sum + row.get(p)!, 0) / n.parents.length : i }));
    column.sort((a, b) => a.wish - b.wish);
    let free = 0;
    for (const { n, wish } of column) {
      const at = Math.max(wish, free);
      row.set(n.name, at);
      free = at + 1;
    }
  }
  const at = (name: string): { x: number; y: number } => ({ x: depthOf(name) * COL + 8, y: row.get(name)! * ROW + 8 });
  const depthOf = (name: string): number => nodes[index.get(name)!]!.depth;
  // Everything a discovery stands on, itself included: what lights up when it is pointed at.
  const line = new Map<string, Set<number>>();
  for (const n of nodes) line.set(n.name, new Set([index.get(n.name)!, ...n.parents.flatMap((p) => [...line.get(p)!])]));
  const width = (Math.max(...nodes.map((n) => n.depth)) + 1) * COL - (COL - W) + 16;
  const height = Math.max(...row.values()) * ROW + H + 16;
  const edges = nodes
    .flatMap((n) =>
      n.parents.map((p) => {
        const a = at(p);
        const b = at(n.name);
        const bend = (b.x - a.x - W) / 2;
        return `<path class="${n.status}" data-a="${index.get(p)}" data-b="${index.get(n.name)}" d="M${a.x + W},${a.y + H / 2} C${a.x + W + bend},${a.y + H / 2} ${b.x - bend},${b.y + H / 2} ${b.x},${b.y + H / 2}"/>`;
      }),
    )
    .join('');
  const cards = nodes
    .map((n, i) => {
      const p = at(n.name);
      const sub = n.status === 'researching' ? `En cours · ${percent(n)} %` : n.status === 'open' ? 'Entrevue' : KINDS[n.kind];
      return `<li><button type="button" class="k-node k-${n.kind} ${n.status}${n.name === seek ? ' seek' : ''}" style="left:${p.x}px;top:${p.y}px" data-i="${i}" data-line="${[...line.get(n.name)!].join(' ')}" data-know="${escape(n.name)}" title="${escape(n.desc)}"><span class="k-art" aria-hidden="true">${n.emoji}</span><span class="k-name">${escape(n.name)}</span><small>${sub}</small>${meter(n)}</button></li>`;
    })
    .join('');
  return `<div class="k-map" style="width:${width}px;height:${height}px"><svg width="${width}" height="${height}" aria-hidden="true">${edges}</svg><ol>${cards}</ol></div>`;
}

const LEGEND = (Object.keys(KINDS) as KnowledgeKind[]).map((k) => `<span class="k-node k-${k}">${KINDS[k]}</span>`).join('') + '<span class="k-node researching">En cours</span><span class="k-node open">Entrevue</span>';

let dialog: HTMLDialogElement | null = null;
let shown = '';
let sought = '';

/** Redraws the open map when their knowledge changed; costs nothing while it is closed. */
export function syncKnowledgeMap(state: GameState): void {
  const scroll = dialog?.querySelector<HTMLElement>('.k-scroll');
  if (!scroll) return;
  const html = knowledgeMapHtml(state, sought);
  if (html === shown) return;
  shown = html;
  // The cards are new ones: the one that had the keyboard keeps it.
  const held = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.k-map .k-node')?.dataset.know;
  scroll.innerHTML = html;
  if (held) [...scroll.querySelectorAll<HTMLElement>('.k-node')].find((n) => n.dataset.know === held)?.focus({ preventScroll: true });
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

/** Opens the map; `seek` is the discovery to bring into view and point out. */
function openMap(state: GameState, seek = ''): void {
  if (dialog?.open) return;
  dialog?.remove();
  sought = seek;
  dialog = Object.assign(document.createElement('dialog'), { id: 'knowledge-map' });
  dialog.setAttribute('aria-labelledby', 'knowledge-title');
  dialog.innerHTML = `<header><div><h1 id="knowledge-title">🌳 Arbre des savoirs</h1><p class="note">De gauche à droite, chaque lien mène d’une fondation à ce qu’elle a permis. Survole une découverte pour suivre sa lignée, clique pour en savoir plus, fais glisser la carte pour t’y promener.</p></div><div class="k-actions"><button type="button" class="k-fullscreen-toggle" title="Afficher en plein écran" aria-label="Afficher en plein écran">⛶</button><button type="button" class="k-close" title="Revenir au village (Échap ou S)">✕</button></div></header><div class="k-legend">${LEGEND}</div><div class="k-scroll" tabindex="0" aria-label="Arbre des savoirs"></div>`;
  const self = dialog;
  const scroll = self.querySelector<HTMLElement>('.k-scroll')!;
  const fullscreen = self.querySelector<HTMLButtonElement>('.k-fullscreen-toggle')!;
  const syncFullscreen = (): void => {
    const active = document.fullscreenElement === self || self.classList.contains('k-fullscreen');
    fullscreen.textContent = active ? '×' : '⛶';
    const label = active ? 'Quitter le plein écran' : 'Afficher en plein écran';
    fullscreen.title = label;
    fullscreen.setAttribute('aria-label', label);
  };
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
  scroll.addEventListener('pointerover', point);
  scroll.addEventListener('focusin', point);
  scroll.addEventListener('pointerleave', () => light(scroll.querySelector<HTMLElement>('.k-map'), null));
  pan(scroll);
  self.addEventListener('click', (e) => {
    if (e.target === self || (e.target as HTMLElement).closest('.k-close')) {
      if (document.fullscreenElement === self) void document.exitFullscreen().catch(() => {});
      self.classList.remove('k-fullscreen');
      self.close();
    }
  });
  self.addEventListener('close', () => {
    self.remove();
    if (dialog === self) dialog = null;
  });
  document.body.append(self);
  shown = '';
  syncKnowledgeMap(state);
  self.showModal();
  // What is being sought is the newest branch: start there. Asked for by name, it comes to the middle and its lineage lights up.
  const node = scroll.querySelector<HTMLElement>(seek ? '.seek' : '.researching');
  node?.scrollIntoView(seek ? { block: 'center', inline: 'center' } : { block: 'nearest', inline: 'nearest' });
  if (seek) node?.focus({ preventScroll: true });
}

/** One listener on the page serves every way in: the button of the top bar, what they seek in the panel, the S key. */
export function initKnowledge(state: () => GameState): void {
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const opener = target.closest<HTMLElement>('[data-know-open]');
    if (opener) return openMap(state(), opener.dataset.knowOpen);
    const name = target.closest<HTMLElement>('[data-know]')?.dataset.know;
    const topic = name && topicOf(state(), name);
    if (topic) showTopic(topic);
  });
  // The panel is rewritten often: a press may begin on one button and end on its successor, which is no click, so the release counts too.
  document.addEventListener('pointerup', (e) => {
    const opener = (e.target as HTMLElement).closest?.<HTMLElement>('#research [data-know-open]');
    if (opener && e.button === 0) openMap(state(), opener.dataset.knowOpen);
  });
  document.addEventListener('keydown', (e) => {
    const on = e.target as HTMLElement | null;
    if (e.repeat || !wantsTree(e, !!on?.matches?.('input, textarea, select, [contenteditable]'))) return;
    // Never over another dialog or the guided tour, nor before the tree has a first leaf.
    if (document.querySelector('dialog[open]:not(#knowledge-map)') || document.getElementById('tour')) return;
    if (dialog?.open) dialog.close();
    else if (knowledgeTree(state()).length) openMap(state());
  });
}
