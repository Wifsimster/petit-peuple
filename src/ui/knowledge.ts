import { knowledgeTree, type KnowledgeKind, type KnowledgeNode } from '../sim/knowledge';
import type { GameState } from '../sim/types';
import { showTopic, topicOf } from './explain';
import './knowledge.css';

/**
 * Their knowledge, drawn twice from the same nodes: a narrow outline that
 * fits the side panel, and a wide map, opened on request, where every
 * foundation is a link.
 */

const escape = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const KINDS: Record<KnowledgeKind, string> = { skill: 'Savoir', tool: 'Outil', invention: 'Invention', custom: 'Coutume', monument: 'Édifice', step: 'Voie' };

const percent = (n: KnowledgeNode): number => Math.round(Math.max(0, Math.min(1, n.progress ?? 0)) * 100);
const meter = (n: KnowledgeNode): string => (n.status === 'researching' ? `<span class="k-bar" role="img" aria-label="En cours : ${percent(n)} %"><i style="width:${percent(n)}%"></i></span>` : '');

/** The outline of the panel: each discovery hangs under its deepest foundation, the others are named beside it. */
export function knowledgeHtml(state: GameState): string {
  const nodes = knowledgeTree(state);
  if (!nodes.length) return '<p class="empty">Rien encore. Leur arbre grandira avec leurs découvertes.</p>';
  const depth = new Map(nodes.map((n) => [n.name, n.depth]));
  const trunk = (n: KnowledgeNode): string | undefined => n.parents.reduce<string | undefined>((best, p) => (best === undefined || depth.get(p)! > depth.get(best)! ? p : best), undefined);
  const branch = (parent: string | undefined): string => {
    const kids = nodes.filter((n) => trunk(n) === parent);
    if (!kids.length) return '';
    return `<ul>${kids
      .map((n) => {
        const others = n.parents.filter((p) => p !== parent);
        const now = n.status === 'researching' ? `<small class="k-now">${percent(n)} %</small>` : '';
        const also = others.length ? `<small class="k-also">avec ${escape(others.join(', '))}</small>` : '';
        return `<li><button type="button" class="k-node k-${n.kind} ${n.status}" data-know="${escape(n.name)}" title="${escape(`${KINDS[n.kind]} · ${n.desc}`)}"><span class="k-name"><span aria-hidden="true">${n.emoji}</span> ${escape(n.name)}${now}</span>${also}${meter(n)}</button>${branch(n.name)}</li>`;
      })
      .join('')}</ul>`;
  };
  const done = nodes.filter((n) => n.status === 'acquired').length;
  const going = nodes.length - done;
  return `<div class="k-head"><span>${done} acquis${going ? ` · ${going} en cours` : ''}</span><button type="button" data-know-open title="Voir tout l’arbre, avec chaque lien">⤢ Agrandir</button></div><div class="k-outline">${branch(undefined)}</div>`;
}

const W = 196;
const H = 50;
const COL = 232;
const ROW = 64;

/** The wide map: one column per depth, each discovery level with its foundations. */
export function knowledgeMapHtml(state: GameState): string {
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
      const sub = n.status === 'researching' ? `En cours · ${percent(n)} %` : KINDS[n.kind];
      return `<li><button type="button" class="k-node k-${n.kind} ${n.status}" style="left:${p.x}px;top:${p.y}px" data-i="${i}" data-line="${[...line.get(n.name)!].join(' ')}" data-know="${escape(n.name)}" title="${escape(n.desc)}"><span class="k-name"><span aria-hidden="true">${n.emoji}</span> ${escape(n.name)}</span><small>${sub}</small>${meter(n)}</button></li>`;
    })
    .join('');
  return `<div class="k-map" style="width:${width}px;height:${height}px"><svg width="${width}" height="${height}" aria-hidden="true">${edges}</svg><ol>${cards}</ol></div>`;
}

const LEGEND = (Object.keys(KINDS) as KnowledgeKind[]).map((k) => `<span class="k-node k-${k}">${KINDS[k]}</span>`).join('') + '<span class="k-node researching">En cours</span>';

let dialog: HTMLDialogElement | null = null;
let shown = '';

/** Redraws the open map when their knowledge changed; costs nothing while it is closed. */
export function syncKnowledgeMap(state: GameState): void {
  const scroll = dialog?.querySelector<HTMLElement>('.k-scroll');
  if (!scroll) return;
  const html = knowledgeMapHtml(state);
  if (html === shown) return;
  shown = html;
  scroll.innerHTML = html;
}

function light(map: HTMLElement | null, node: HTMLElement | null): void {
  if (!map) return;
  const line = new Set(node?.dataset.line?.split(' '));
  map.classList.toggle('focus', !!node);
  for (const el of map.querySelectorAll<HTMLElement>('.k-node')) el.classList.toggle('lit', line.has(el.dataset.i!));
  for (const el of map.querySelectorAll<SVGPathElement>('path')) el.classList.toggle('lit', line.has(el.dataset.a!) && line.has(el.dataset.b!));
}

function openMap(state: GameState): void {
  dialog?.remove();
  dialog = Object.assign(document.createElement('dialog'), { id: 'knowledge-map' });
  dialog.setAttribute('aria-labelledby', 'knowledge-title');
  dialog.innerHTML = `<header><div><h1 id="knowledge-title">🌳 Arbre des savoirs</h1><p class="note">De gauche à droite, chaque lien mène d’une fondation à ce qu’elle a permis. Survole une découverte pour suivre sa lignée, clique pour en savoir plus.</p></div><button type="button" class="k-close" title="Revenir au village (Échap)">✕</button></header><div class="k-legend">${LEGEND}</div><div class="k-scroll" tabindex="0" aria-label="Arbre des savoirs"></div>`;
  const self = dialog;
  const scroll = self.querySelector<HTMLElement>('.k-scroll')!;
  const point = (e: Event): void => light(scroll.querySelector<HTMLElement>('.k-map'), (e.target as HTMLElement).closest<HTMLElement>('.k-map .k-node'));
  scroll.addEventListener('pointerover', point);
  scroll.addEventListener('focusin', point);
  scroll.addEventListener('pointerleave', () => light(scroll.querySelector<HTMLElement>('.k-map'), null));
  self.addEventListener('click', (e) => {
    if (e.target === self || (e.target as HTMLElement).closest('.k-close')) self.close();
  });
  self.addEventListener('close', () => {
    self.remove();
    if (dialog === self) dialog = null;
  });
  document.body.append(self);
  shown = '';
  syncKnowledgeMap(state);
  self.showModal();
  // What is being sought is the newest branch: start there.
  scroll.querySelector('.researching')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** The panel is redrawn often, so one listener on the page serves both the outline and the map. */
export function initKnowledge(state: () => GameState): void {
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-know-open]')) return openMap(state());
    const name = target.closest<HTMLElement>('[data-know]')?.dataset.know;
    const topic = name && topicOf(state(), name);
    if (topic) showTopic(topic);
  });
}
