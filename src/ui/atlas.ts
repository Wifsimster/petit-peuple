import { leaveBeside } from './dialog';
import { pictureOf } from './icons';
import { cardOf, firstTab, heirOf, homeRow, knownHtml, leadHtml, NOBODY, placeRows, steerHtml, tripRows, viewOf, type Row } from './places';
import { interfaceScale } from './size';
import './atlas.css';
import type { UiSound } from '../audio/sound';
import { painted, postcard, type View } from '../render/postcard';
import { WorldMap, sameTarget, type MapTarget } from '../render/worldmap';
import { isSiteKind, settlementById, siteOf } from '../sim/realm';
import type { GameState, SiteKind } from '../sim/types';

/**
 * The world map on screen: the map itself, which takes all the room, and a
 * column beside it (under it on a phone) that tells what is on it: how much
 * of the world is known, every village, everyone on the road, and the
 * creator's hand over the pioneers. Whatever one picks, on the map or in the
 * lists, opens its card in that same column, so that nothing ever hides the
 * place it speaks of. What is written there comes from places.ts.
 */

export interface AtlasActions {
  /** The creator points the next pioneers of the home village to a kind of place. */
  steer(kind: SiteKind): void;
  /** The creator blesses the pioneers getting ready, on the road, or just settled. */
  bless(): void;
  /** Back to the village, in front of the hamlet of the home island. */
  visit(x: number, y: number): void;
  /** Walks into a village: one of the daughters, or the first one, which is 0. */
  enter(id: number): void;
  ui(kind: UiSound): void;
}

type Tab = 'places' | 'trips' | 'steer';
const TABS: readonly Tab[] = ['places', 'trips', 'steer'];
/** How many villages are listed before one asks for the others. */
const FEW = 12;
/** One turn of the buttons or of the keys. */
const STEP = 1.45;

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Élément manquant : #${id}`);
  return node as T;
}

const parse = (pick: string | undefined): MapTarget | null => {
  const [kind, id] = (pick ?? '').split(':');
  return kind === 'settlement' || kind === 'party' || kind === 'scout' || kind === 'site' ? { kind, id: Number(id) } : null;
};

export class Atlas {
  private readonly dialog = el<HTMLDialogElement>('atlas');
  private readonly canvas = el<HTMLCanvasElement>('atlas-canvas');
  private readonly hint = el('atlas-hint');
  private readonly side = el('atlas-side');
  private readonly back = el<HTMLButtonElement>('atlas-back');
  private readonly lead = el('atlas-lead');
  private readonly known = el('atlas-known');
  private readonly tabs = el('atlas-tabs');
  private readonly page = el('atlas-page');
  private readonly rowsBox = el('atlas-rows');
  private readonly nobody = el('atlas-nobody');
  private readonly more = el<HTMLButtonElement>('atlas-more');
  private readonly steer = el('atlas-steer');
  private readonly card = el('atlas-card');
  private readonly picture = el<HTMLImageElement>('atlas-picture');
  private readonly cardBody = el('atlas-card-body');
  private readonly map = new WorldMap(this.canvas, pictureOf);
  private readonly last = new WeakMap<HTMLElement, string>();
  private state: GameState | null = null;
  /** The village the creator is in: 0 at home. */
  private here = 0;
  private tab: Tab = 'places';
  private all = false;
  /** The lines of the list on screen, by key: they are brought up to date in place, so that the one being read or pointed at stays. */
  private rows = new Map<string, HTMLElement>();
  /** The postcards still to be painted, one a frame. */
  private readonly blank = new Map<HTMLImageElement, View>();
  /** The land the card's subject is heading for, or lies on: a village may stand there the next moment. */
  private bound: number | null = null;
  private warmed = false;
  /** Counts the openings of the map, so that a frame asked for by an earlier one stops by itself. */
  private run = 0;

  constructor(private readonly actions: AtlasActions) {
    el('atlas-close').addEventListener('click', () => this.dialog.close());
    leaveBeside(this.dialog);
    this.back.addEventListener('click', () => this.leaveCard());
    this.dialog.addEventListener('close', () => {
      this.run++;
      this.map.selected = null;
      this.map.hover = null;
      this.blank.clear();
    });
    this.wireCanvas();
    this.wireKeys();
    this.tabs.addEventListener('click', (e) => {
      const tab = (e.target as Element).closest<HTMLElement>('[data-tab]');
      if (tab) this.turnTo(tab.dataset.tab as Tab);
    });
    this.more.addEventListener('click', () => {
      this.all = true;
      this.refresh();
    });
    this.side.addEventListener('click', (e) => this.act(e));
    // Pointed at in the list, it lights up on the map.
    this.rowsBox.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'mouse') this.map.hover = parse((e.target as Element).closest<HTMLElement>('[data-pick]')?.dataset.pick);
    });
    this.rowsBox.addEventListener('pointerleave', () => (this.map.hover = null));
    el('atlas-tools').addEventListener('click', (e) => {
      const tool = (e.target as Element).closest<HTMLElement>('[data-view]')?.dataset.view;
      if (tool) this.look(tool);
    });
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        if (this.open) this.map.resize(interfaceScale());
      }).observe(this.canvas);
    }
  }

  /** True while the world map is up. */
  get open(): boolean {
    return this.dialog.open;
  }

  /** Opens the world map over the village; it is drawn frame by frame for as long as it stays open, and not at all otherwise. */
  show(state: GameState, here = 0): void {
    if (this.open) return;
    this.state = state;
    this.here = this.map.here = here;
    this.actions.ui('open');
    this.all = false;
    this.tab = firstTab(state);
    this.page.scrollTop = 0;
    this.dialog.showModal();
    this.map.resize(interfaceScale());
    this.map.focus(state);
    if (here) this.map.show(state, { kind: 'settlement', id: here });
    this.refresh();
    const run = ++this.run;
    const frame = (now: number): void => {
      if (run !== this.run || !this.open) return;
      // Asked for first: should the graphics card fail this one, the next may be fine.
      requestAnimationFrame(frame);
      if (!this.state) return;
      this.map.draw(this.state, now / 1000);
      this.paintNext();
    };
    requestAnimationFrame(frame);
  }

  close(): void {
    if (this.open) this.dialog.close();
  }

  /** What the map shows is what the game is now. */
  update(state: GameState, here = 0): void {
    this.state = state;
    this.here = this.map.here = here;
    if (this.open) this.refresh();
  }

  /** Made ready a little at a time while they play, so that the map opens at once. */
  warm(): void {
    if (this.warmed) return;
    this.warmed = true;
    const step = (): void => {
      if (this.map.warm()) setTimeout(step, 150);
    };
    setTimeout(step, 1500);
  }

  // ------------------------------------------------------------- the map

  /** The world is larger than the window: a press that moves drags the map, the wheel and two fingers zoom it. */
  private wireCanvas(): void {
    const { canvas, map } = this;
    const at = (x: number, y: number): readonly [number, number] => {
      const box = canvas.getBoundingClientRect();
      return [x - box.left, y - box.top];
    };
    const under = (e: MouseEvent): MapTarget | null => (this.state ? map.targetAt(this.state, ...at(e.clientX, e.clientY)) : null);
    const fingers = new Map<number, { x: number; y: number }>();
    let travelled = 0;
    let dragged = false;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 1) {
        travelled = 0;
        dragged = false;
      }
      canvas.setPointerCapture?.(e.pointerId);
    });
    const release = (e: PointerEvent): void => {
      fingers.delete(e.pointerId);
      if (!fingers.size) canvas.style.cursor = '';
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointermove', (e) => {
      const finger = fingers.get(e.pointerId);
      if (finger) {
        const dx = e.clientX - finger.x;
        const dy = e.clientY - finger.y;
        const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
        if (other) {
          // Two fingers: the map follows their middle and grows with their spread.
          const before = Math.hypot(finger.x - other.x, finger.y - other.y);
          const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
          map.pan(dx / 2, dy / 2);
          if (before > 8 && after > 8) map.zoom(after / before, ...at((e.clientX + other.x) / 2, (e.clientY + other.y) / 2));
          dragged = true;
        } else {
          travelled += Math.abs(dx) + Math.abs(dy);
          if (travelled > 6) {
            dragged = true;
            canvas.style.cursor = 'grabbing';
            map.pan(dx, dy);
          }
        }
        finger.x = e.clientX;
        finger.y = e.clientY;
        if (dragged) {
          map.hover = null;
          this.travelled();
          return;
        }
      }
      const target = under(e);
      // Under a finger there is no hovering.
      map.hover = e.pointerType === 'mouse' ? target : null;
      canvas.classList.toggle('pointing', !!target);
    });
    canvas.addEventListener('pointerleave', () => (map.hover = null));
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        map.zoom(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0022), ...at(e.clientX, e.clientY));
        this.travelled();
      },
      { passive: false },
    );
    canvas.addEventListener('click', (e) => {
      // The end of a drag is not a click on what happens to lie under it.
      if (dragged) {
        dragged = false;
        return;
      }
      const target = under(e);
      // The home village is the way back to it.
      if (target?.kind === 'home') return this.enter(0);
      if (target && !sameTarget(target, map.selected)) this.actions.ui('open');
      this.pick(target);
    });
    // One press tells of a village, two walk into it.
    canvas.addEventListener('dblclick', (e) => {
      const target = under(e);
      if (target?.kind === 'settlement') this.enter(target.id);
    });
  }

  /** Leaves the map for the streets of a village. */
  private enter(id: number): void {
    this.dialog.close();
    if (id !== this.here) this.actions.enter(id);
  }

  /** They know how to travel: no need to tell them any longer. */
  private travelled(): void {
    this.hint.classList.add('known');
  }

  private wireKeys(): void {
    // Going back first puts the open card away, then leaves the map. The key is caught before the browser makes it a way out
    // of the dialog: it only lets a page refuse that every other time. What is left is a phone's own way back.
    const back = (e: Event): void => {
      if (!this.map.selected) return;
      e.preventDefault();
      this.leaveCard();
    };
    this.dialog.addEventListener('cancel', back);
    this.dialog.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') return back(e);
      const on = e.target as HTMLElement;
      const side = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      if (side && on.closest('[role="tab"]')) {
        // Among the tabs the arrows go from one to the next, as everywhere.
        this.turnTo(TABS[(TABS.indexOf(this.tab) + side + TABS.length) % TABS.length]);
        this.tabs.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
      } else if (side) this.map.stride(side * 0.22, 0);
      // Up and down scroll the column one is reading, and move the map from anywhere else.
      else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !on.closest('#atlas-page, #atlas-card')) this.map.stride(0, e.key === 'ArrowUp' ? -0.22 : 0.22);
      else if (e.key === '+' || e.key === '=') this.look('in');
      else if (e.key === '-') this.look('out');
      else if (e.key === '0' || e.code === 'Digit0' || e.key === 'Home') this.look('home');
      else return;
      this.travelled();
      e.preventDefault();
    });
  }

  private look(how: string): void {
    if (how === 'in') this.map.step(STEP);
    else if (how === 'out') this.map.step(1 / STEP);
    else if (this.state) this.map.show(this.state, { kind: 'home' });
    this.travelled();
  }

  // ---------------------------------------------------------- the column

  /** Opens the card of something, or goes back to the lists with null. From the lists the map takes one there; on the map one is there already. */
  private pick(target: MapTarget | null, far = false): void {
    const { state, map } = this;
    if (!state) return;
    map.selected = target;
    map.hover = null;
    if (target && far) map.show(state, target);
    this.refresh();
    if (target) this.card.scrollTop = 0;
  }

  private leaveCard(): void {
    const was = this.map.selected;
    this.pick(null);
    // Back on the line one came from, for whoever walks the page with the keyboard.
    if (was && 'id' in was) this.rowsBox.querySelector<HTMLElement>(`[data-pick="${was.kind}:${was.id}"]`)?.focus({ preventScroll: true });
  }

  private turnTo(tab: Tab): void {
    if (tab === this.tab) return;
    this.tab = tab;
    this.all = false;
    this.actions.ui('click');
    this.refresh();
    this.page.scrollTop = 0;
  }

  private act(e: Event): void {
    const button = (e.target as Element).closest<HTMLButtonElement>('button');
    const { state } = this;
    if (!button || button.disabled || !state) return;
    const { pick, steer, bless, visit, near, enter } = button.dataset;
    if (enter) this.enter(Number(enter));
    else if (pick === 'home:0') this.enter(0);
    else if (pick) {
      const target = parse(pick);
      if (!target) return;
      this.actions.ui('open');
      this.pick(target, true);
      this.back.focus({ preventScroll: true });
    } else if (near && this.map.selected) {
      this.actions.ui('click');
      this.map.show(state, this.map.showing(state, this.map.selected, true) ? { kind: 'home' } : this.map.selected, true);
      this.refresh();
    } else if (visit) {
      const d = settlementById(state, Number(visit));
      if (!d?.local) return;
      this.dialog.close();
      this.actions.ui('open');
      this.actions.visit(d.local.x, d.local.y);
    } else if (isSiteKind(steer)) {
      this.actions.steer(steer);
      this.refresh();
    } else if (bless) {
      this.actions.bless();
      this.refresh();
    }
  }

  /** Everything around the map: the whole at a glance and its lists, or the card of what is picked. */
  private refresh(): void {
    const { state, map } = this;
    if (!state) return;
    this.set(this.lead, leadHtml(state));
    let target = map.selected;
    let card = target && cardOf(state, target, this.here);
    if (target && !card && this.bound !== null) {
      // Pioneers who got there, a land someone settled: one goes on with the village that stands there now.
      target = map.selected = heirOf(state, this.bound);
      card = target && cardOf(state, target, this.here);
    }
    if (!card) target = map.selected = null;
    this.dialog.classList.toggle('reading', !!card);
    if (target && card) {
      const goes = target.kind === 'party' ? state.realm.parties.find((p) => p.id === (target as { id: number }).id) : null;
      this.bound = goes ? siteOf(state, goes.to).id : target.kind === 'site' ? target.id : null;
      this.set(this.cardBody, card.html);
      this.card.style.setProperty('--done', card.share.toFixed(3));
      const near = this.cardBody.querySelector<HTMLElement>('[data-near]');
      const word = target && map.showing(state, target, true) ? 'Revenir à la vue d’ensemble' : 'Voir de plus près';
      if (near && near.textContent !== word) near.textContent = word;
      const view = viewOf(state, target);
      if (view) this.dress(this.picture, view, true);
      return;
    }
    this.bound = null;
    this.set(this.known, knownHtml(state));
    const trips = tripRows(state);
    const count = { places: state.realm.settlements.length, trips: trips.length, steer: 0 };
    for (const button of this.tabs.querySelectorAll<HTMLElement>('[data-tab]')) {
      const tab = button.dataset.tab as Tab;
      const on = tab === this.tab;
      button.setAttribute('aria-selected', String(on));
      button.tabIndex = on ? 0 : -1;
      if (on) this.page.setAttribute('aria-labelledby', button.id);
      const badge = button.querySelector('b');
      if (badge) {
        badge.textContent = String(count[tab]);
        badge.hidden = !count[tab];
      }
    }
    const steering = this.tab === 'steer';
    this.steer.hidden = !steering;
    if (steering) this.set(this.steer, steerHtml(state));
    const rows = steering ? [] : this.tab === 'trips' ? trips : state.realm.settlements.length ? [homeRow(state, this.here), ...placeRows(state, this.here)] : [];
    const shown = this.all || rows.length <= FEW + 1 ? rows : rows.slice(0, FEW);
    this.list(shown);
    this.nobody.hidden = steering || rows.length > 0;
    if (!this.nobody.hidden) this.set(this.nobody, NOBODY[this.tab as 'places' | 'trips']);
    this.more.hidden = shown.length === rows.length;
    this.more.textContent = `Voir les ${rows.length - shown.length} autres`;
  }

  /** Writes a part of the page again when it has changed; what was unfolded in it stays so, and the button under the finger keeps the keyboard. */
  private set(node: HTMLElement, html: string): void {
    if (this.last.get(node) === html) return;
    this.last.set(node, html);
    const open = [...node.querySelectorAll('details')].map((d) => d.open);
    const held = [...node.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
    node.innerHTML = html;
    node.querySelectorAll('details').forEach((d, k) => (d.open = open[k] ?? false));
    if (held >= 0) node.querySelectorAll('button')[held]?.focus({ preventScroll: true });
  }

  private list(rows: readonly Row[]): void {
    const now = new Map<string, HTMLElement>();
    for (const row of rows) now.set(row.key, this.rows.get(row.key) ?? this.newRow(row));
    for (const [key, node] of this.rows) if (!now.has(key)) node.remove();
    this.rows = now;
    rows.forEach((row, k) => {
      const node = now.get(row.key) as HTMLElement;
      if (this.rowsBox.children[k] !== node) this.rowsBox.insertBefore(node, this.rowsBox.children[k] ?? null);
      const [img, name, about, bar] = node.children as unknown as [HTMLImageElement, HTMLElement, HTMLElement, HTMLElement];
      if (name.textContent !== row.name) name.textContent = row.name;
      this.set(about, row.about);
      bar.hidden = row.share === null;
      node.title = row.meaning;
      node.style.setProperty('--done', (row.share ?? 0).toFixed(3));
      this.dress(img, row.view);
    });
  }

  private newRow(row: Row): HTMLElement {
    const node = document.createElement(row.target ? 'button' : 'div');
    if (node instanceof HTMLButtonElement) node.type = 'button';
    if (row.target) node.dataset.pick = row.key;
    node.className = 'atlas-row';
    node.innerHTML = '<img alt="" width="320" height="168"><strong></strong><span></span><div class="bar"><i></i></div>';
    return node;
  }

  /** Gives a picture its postcard, at once when it is painted already or is what one is looking at, in its turn otherwise. */
  private dress(img: HTMLImageElement, view: View, now = false): void {
    const key = JSON.stringify(view);
    if (img.dataset.of === key && img.hasAttribute('src')) return;
    const url = painted(view) ?? (now ? postcard(view) : undefined);
    if (url === undefined) {
      // The card it had, if any, stays until the new one is dry.
      this.blank.set(img, view);
      return;
    }
    this.blank.delete(img);
    img.dataset.of = key;
    if (url) img.src = url;
    img.hidden = !url;
  }

  private paintNext(): void {
    for (const [img, view] of this.blank) {
      this.blank.delete(img);
      if (!img.isConnected) continue;
      this.dress(img, view, true);
      return;
    }
  }
}
