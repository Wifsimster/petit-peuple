import { relation, relations, type Relation, type RelationKind } from '../sim/bonds';
import { activity } from '../sim/daily';
import { ELDER_WISDOM } from '../sim/life';
import { CRAFTS, DREAMS, TRAITS, childrenOf, of, parentsOf, partnerOf, siblingsOf } from '../sim/people';
import { DAY_LENGTH } from '../sim/seasons';
import { ADULT_AGE } from '../sim/sim';
import { THINGS } from '../sim/things';
import type { Ancestor, GameState, Settler } from '../sim/types';
import { WORKSHOPS, keptBy } from '../sim/workshops';
import { escapeHtml } from './chat';
import { linesOf, withNames, type Line } from './diary';
import { likenessOf, portraitOf, type Likeness } from './icons';
import './person.css';

/**
 * Someone's card: what they are doing at this very moment, their family, who
 * counts for them, what they are like, what they carry around, and the story
 * of their life, on three sides one turns to. The head changes all the time
 * and the rest seldom, so the two are written apart: a line being read does
 * not move because its owner stood up.
 */

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const dayOf = (time: number): number => Math.floor(time / DAY_LENGTH) + 1;

/** How they are, at a glance: one gauge, out of a hundred, in steps of five. */
function meter(emoji: string, label: string, value: number): string {
  const v = Math.round(Math.max(0, Math.min(100, value)) / 5) * 5;
  return `<span title="${label} : ${v} %">${emoji}<span class="bar ${v > 60 ? 'good' : v > 30 ? '' : 'low'}"><i style="width:${v}%"></i></span></span>`;
}

export function face(s: Likeness): string {
  const url = portraitOf(s);
  return `<span class="portrait">${url ? `<img src="${url}" alt="">` : ''}</span>`;
}

/** « ancien·ne » : nobody here is a « il » or an « elle », and every other word on the card is invariable. */
export const ageOf = (s: Settler): string => (s.age < ADULT_AGE / 3 ? 'tout-petit' : s.age < ADULT_AGE ? 'enfant' : s.elder ? 'ancien·ne' : 'adulte');

export const moodOf = (s: Settler): string => (s.mood > 80 ? '😄 rayonne de joie' : s.mood > 60 ? '😊 le cœur léger' : s.mood > 40 ? '😐 d’humeur tranquille' : s.mood > 20 ? '😟 le cœur gros' : '😢 au plus bas');

/** Who they are and what they are at, second by second. */
export function personHead(state: GameState, s: Settler): string {
  const now = activity(state, s);
  const hunger = s.hunger > 70 ? 'le ventre plein' : s.hunger > 40 ? 'un petit creux' : s.hunger > 15 ? 'faim' : 'le ventre qui crie';
  return [
    `<header>${face(s)}<span class="who"><strong>${escapeHtml(s.name)}</strong><span class="is"><span class="tag${s.elder ? ' elder' : ''}">${ageOf(s)}</span>${s.craft ? escapeHtml(CRAFTS[s.craft].title) : ''}</span></span></header>`,
    `<p class="now">${now.emoji}<span>${escapeHtml(capitalize(now.text))}</span></p>`,
    `<p class="feels">${moodOf(s)} · ${hunger}${s.cold ? ' · 🥶 a froid' : ''}${s.sick > 0 ? ' · 🤧 de la fièvre' : ''}</p>`,
    `<div class="meters">${meter('😊', 'Humeur', s.mood)}${meter('🍞', 'Ventre plein', s.hunger)}${meter('❤️', 'Santé', s.health)}</div>`,
  ].join('');
}

const TIES: Record<RelationKind, string> = { couple: '❤', love: '♥', parent: '👪', child: '👶', sibling: '👪', close: '🤝', friend: '🤝', feud: '💔', cold: '❄', known: '👋' };
/** People shown on a card, besides the family: beyond that, it is the whole village. */
const SHOWN = 10;
const HOME: readonly RelationKind[] = ['couple', 'parent', 'child', 'sibling'];

function tieHtml(r: Relation): string {
  const last = r.tale[r.tale.length - 1];
  return [
    `<button type="button" class="tie ${r.kind}" data-person="${r.other.id}" title="Voir ${escapeHtml(r.other.name)}">`,
    face(r.other),
    `<span class="tie-words"><strong>${escapeHtml(r.other.name)}</strong> <em>${escapeHtml(r.label)}</em>`,
    last ? `<small>Jour ${dayOf(last.time)} : ${escapeHtml(last.text)}</small>` : '',
    `</span><span class="tie-mark" aria-hidden="true">${TIES[r.kind]}</span></button>`,
  ].join('');
}

export interface Family {
  parents: Array<Settler | Ancestor>;
  siblings: Array<Settler | Ancestor>;
  partner: Settler | Ancestor | null;
  children: Array<Settler | Ancestor>;
}

/** The family of someone, with those who are no longer there: nobody stops being a parent. */
export function familyOf(state: GameState, s: Settler): Family {
  const gone = state.ancestors.filter((a) => a.id !== undefined);
  const eldest = (a: Settler | Ancestor, b: Settler | Ancestor): number => (a.id ?? 0) - (b.id ?? 0);
  return {
    parents: [...parentsOf(state, s), ...gone.filter((a) => s.parents?.includes(a.id!))].sort(eldest),
    siblings: [...siblingsOf(state, s), ...gone.filter((a) => a.parents?.some((id) => s.parents?.includes(id)))].sort(eldest),
    partner: partnerOf(state, s) ?? gone.find((a) => a.id === s.partner) ?? null,
    children: [...childrenOf(state, s), ...gone.filter((a) => a.parents?.includes(s.id))].sort(eldest),
  };
}

const living = (p: Settler | Ancestor): p is Settler => 'task' in p;

/** One face of the family: it leads to whoever is there, and says when the others left. */
function kinHtml(state: GameState, s: Settler, p: Settler | Ancestor): string {
  const name = escapeHtml(p.name);
  if (!living(p)) {
    const look = likenessOf(p);
    return `<span class="kin gone" title="${name} a rejoint les ancêtres au jour ${dayOf(p.time)}">${look ? face(look) : '<span class="portrait"></span>'}<b>${name}</b><span class="kin-mark" aria-hidden="true">🕯️</span></span>`;
  }
  const r = relation(state, s, p);
  const last = r?.tale[r.tale.length - 1];
  const cold = r?.label.endsWith('en froid');
  return `<button type="button" class="kin" data-person="${p.id}" data-tip="${escapeHtml(capitalize(r?.label ?? ''))}${last ? `. Jour ${dayOf(last.time)} : ${escapeHtml(last.text)}` : ''}." data-tip-name="${name}">${face(p)}<b>${name}</b>${cold ? '<span class="kin-mark" aria-hidden="true">💔</span>' : ''}</button>`;
}

/** Whoever shares their life first and in full, then everyone of the same blood, face beside face. */
function familyHtml(state: GameState, s: Settler): string {
  const { parents, siblings, partner, children } = familyOf(state, s);
  const line = (label: string, people: Array<Settler | Ancestor>): string => (people.length ? `<div class="kin-line"><span>${label}</span><div>${people.map((p) => kinHtml(state, s, p)).join('')}</div></div>` : '');
  const shared = partner && living(partner) ? relation(state, s, partner) : null;
  const html = [
    shared ? tieHtml(shared) : line('Sa moitié', partner ? [partner] : []),
    line(parents.length > 1 ? 'Parents' : 'Parent', parents),
    line('Fratrie', siblings),
    line(children.length > 1 ? 'Enfants' : 'Enfant', children),
  ].join('');
  return html && `<h3>Sa famille</h3><div class="family">${html}</div>`;
}

const row = (emoji: string, title: string, text: string, bonus = '', hint = ''): string =>
  `<div class="row"${hint ? ` title="${escapeHtml(hint)}"` : ''}><span class="glyph">${emoji}</span><div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(text)}</p>${bonus ? `<p class="bonus">${escapeHtml(bonus)}</p>` : ''}</div></div>`;

/** Ordinary lines of the notebook shown on the card: the last few days. */
const RECENT = 14;

/** Their life: what the last days were made of, then the great ones from the first to the last. */
function storyHtml(state: GameState, s: Settler): string {
  const people = new Map(state.settlers.filter((o) => o !== s).map((o) => [o.name, o.id]));
  const said = (l: Line): string => withNames(l.text, people);
  const great = linesOf(s.diary.filter((m) => m.big));
  const life = great.map((l) => `<li><span class="life-art" aria-hidden="true">${l.emoji}</span><p><small>${l.until > l.day ? `Du jour ${l.day} au jour ${l.until}` : `Jour ${l.day}`}</small>${said(l)}</p></li>`);
  // The last day first; within a day, as it was lived.
  const days = new Map<number, Line[]>();
  for (const l of linesOf(s.diary.filter((m) => !m.big)).slice(-RECENT)) days.set(l.day, [...(days.get(l.day) ?? []), l]);
  const pages = [...days].reverse().map(([day, lines]) => `<h4>Jour ${day}</h4><ul>${lines.map((l) => `<li><span aria-hidden="true">${l.emoji}</span><p>${said(l)}</p></li>`).join('')}</ul>`);
  return [
    `<h3>Ces derniers jours</h3>${pages.length ? `<div class="diary">${pages.join('')}</div>` : '<p class="empty">Une page blanche. Un câlin, peut-être ?</p>'}`,
    life.length ? `<h3>Depuis le début</h3><ol class="life">${life.join('')}</ol>` : '',
  ].join('');
}

/** What they carry: the freshest first, the same thing from the same hands only once. */
function pocketsHtml(s: Settler): string {
  const lines = new Map<string, { thing: Settler['things'][number]; n: number }>();
  for (const thing of [...s.things].reverse()) {
    const key = `${thing.id} ${thing.from ?? ''}`;
    const line = lines.get(key);
    if (line) line.n++;
    else lines.set(key, { thing, n: 1 });
  }
  return `<ul class="things">${[...lines.values()]
    .map(({ thing: { id, from }, n }) => `<li>${THINGS[id].emoji} <span>${escapeHtml(capitalize(THINGS[id].name))}${n > 1 ? ` ×${n}` : ''}</span> <em>${from ? `cadeau ${escapeHtml(of(from))}` : 'de ses mains'}</em></li>`)
    .join('')}</ul>`;
}

/** The three sides of a card: who counts for them, what they live, who they are. */
export type Side = 'kin' | 'life' | 'self';

function kinSide(state: GameState, s: Settler): string {
  const family = familyHtml(state, s);
  const ties = relations(state, s).filter((r) => !HOME.includes(r.kind));
  const more = ties.length - SHOWN;
  return [
    family,
    `<h3>${family ? 'Avec les autres' : `Qui compte pour ${escapeHtml(s.name)}`}</h3>`,
    ties.length ? `<div class="ties">${ties.slice(0, SHOWN).map(tieHtml).join('')}</div>` : `<p class="empty">${s.age < ADULT_AGE || family ? 'Tout le monde, ou presque, reste à découvrir.' : 'Ne connaît encore personne : laisse faire les soirées près du feu.'}</p>`,
    more > 0 ? `<p class="note">Et ${more} autre${more > 1 ? 's' : ''} de ses connaissances.</p>` : '',
  ].join('');
}

/** The places of the village that are theirs to look after: each leads to its page. */
function keptHtml(state: GameState, s: Settler): string {
  return keptBy(state, s)
    .map((kind) => `<button type="button" class="row keeps" data-work="${kind}" title="Voir cet endroit">${`<span class="glyph">${WORKSHOPS[kind].emoji}</span>`}<div><strong>${escapeHtml(capitalize(WORKSHOPS[kind].name))}</strong><p>${escapeHtml(WORKSHOPS[kind].keeps)}.</p></div></button>`)
    .join('');
}

function selfSide(state: GameState, s: Settler): string {
  const child = s.age < ADULT_AGE;
  const trait = TRAITS[s.trait];
  const craft = s.craft ? CRAFTS[s.craft] : null;
  const dream = DREAMS[s.dream];
  return [
    row(trait.emoji, trait.label, trait.desc, trait.bonus),
    row(dream.emoji, dream.label, dream.desc, s.fulfilled ? '✨ Ce rêve s’est réalisé.' : `Son rêve : ${dream.goal}`),
    craft
      ? row(craft.emoji, craft.title, craft.desc, 'Un peu plus d’aisance dans cet ouvrage, qui l’attire avant les autres.')
      : row(child ? '🧸' : '🌱', child ? 'Pas encore de métier' : 'Touche-à-tout', child ? 'Joue, et regarde faire les grands.' : 'Son métier viendra de ce que ses mains feront le plus.'),
    keptHtml(state, s),
    s.elder ? row('🧓', 'Parmi les anciens du village', 'Cheveux blancs et longue mémoire : laisse les lourdes charges aux plus jeunes, et raconte le passé aux petits.', `Ses idées comptent pour ${ELDER_WISDOM}, et les enfants grandissent plus vite à ses côtés.`) : '',
    s.things.length ? `<h3>Dans ses poches</h3>${pocketsHtml(s)}` : '',
  ].join('');
}

/** One side of the card: it changes a few times a day. A failing health is said on all three. */
export function personBody(state: GameState, s: Settler, side: Side): string {
  const ill = s.health > 70 ? '' : row(s.health > 35 ? '🧡' : '💔', `Santé : ${Math.max(0, Math.round(s.health))} %`, s.health > 35 ? 'De santé fragile : la faim, le froid ou la maladie font leur œuvre.' : 'En danger de mort : il lui faut manger et se réchauffer.');
  return ill + (side === 'kin' ? kinSide(state, s) : side === 'life' ? storyHtml(state, s) : selfSide(state, s));
}
