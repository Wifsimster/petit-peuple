import { relations, type Relation, type RelationKind } from '../sim/bonds';
import { activity } from '../sim/daily';
import { ELDER_WISDOM } from '../sim/life';
import { CRAFTS, DREAMS, TRAITS, of } from '../sim/people';
import { DAY_LENGTH } from '../sim/seasons';
import { ADULT_AGE } from '../sim/sim';
import { THINGS } from '../sim/things';
import type { GameState, Moment, Settler } from '../sim/types';
import { escapeHtml } from './chat';
import { portraitOf } from './icons';
import './person.css';

/**
 * Someone's card: what they are doing at this very moment, who counts for
 * them, what they are like, what they carry around, and the story of their
 * life. The head changes all the time and the rest seldom, so the two are
 * written apart: a line being read does not move because its owner stood up.
 */

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const dayOf = (time: number): number => Math.floor(time / DAY_LENGTH) + 1;

/** How they are, at a glance: one gauge, out of a hundred, in steps of five. */
function meter(emoji: string, label: string, value: number): string {
  const v = Math.round(Math.max(0, Math.min(100, value)) / 5) * 5;
  return `<span title="${label} : ${v} %">${emoji}<span class="bar ${v > 60 ? 'good' : v > 30 ? '' : 'low'}"><i style="width:${v}%"></i></span></span>`;
}

export function face(s: Settler): string {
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
/** People shown on a card: beyond that, it is the whole village. */
const SHOWN = 7;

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

const row = (emoji: string, title: string, text: string, bonus = '', hint = ''): string =>
  `<div class="row"${hint ? ` title="${escapeHtml(hint)}"` : ''}><span class="glyph">${emoji}</span><div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(text)}</p>${bonus ? `<p class="bonus">${escapeHtml(bonus)}</p>` : ''}</div></div>`;

/** Ordinary lines of the notebook shown on the card: the last few days. */
const RECENT = 12;

/** Pages of a notebook: one heading a day, whatever happened below it. */
function pages(moments: readonly Moment[], name: string): string {
  const out: string[] = [];
  let day = 0;
  for (const moment of moments) {
    const d = dayOf(moment.time);
    if (d !== day) out.push(`${day ? '</ul>' : ''}<h4>Jour ${d}</h4><ul>`);
    day = d;
    out.push(`<li>${escapeHtml(moment.text)}</li>`);
  }
  return `<div class="diary ${name}">${out.join('')}</ul></div>`;
}

/** Their life so far: the great days in the order they were lived, then what the last ones were made of. */
function storyHtml(s: Settler): string {
  const great = s.diary.filter((m) => m.big);
  const days = s.diary.filter((m) => !m.big).reverse().slice(0, RECENT);
  return [
    great.length ? `<h3>L’histoire ${escapeHtml(of(s.name))}</h3>${pages(great, 'great')}` : '',
    `<h3>Ces derniers jours</h3>${days.length ? pages(days, 'days') : '<p class="empty">Une page blanche. Un câlin, peut-être ?</p>'}`,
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

/** Everything else: it changes a few times a day. */
export function personBody(state: GameState, s: Settler): string {
  const child = s.age < ADULT_AGE;
  const trait = TRAITS[s.trait];
  const craft = s.craft ? CRAFTS[s.craft] : null;
  const dream = DREAMS[s.dream];
  const ties = relations(state, s);
  return [
    s.health > 70
      ? '' // In good health there is nothing to add to the gauge.
      : row(s.health > 35 ? '🧡' : '💔', `Santé : ${Math.max(0, Math.round(s.health))} %`, s.health > 35 ? 'De santé fragile : la faim, le froid ou la maladie font leur œuvre.' : 'En danger de mort : il lui faut manger et se réchauffer.'),
    '<h3>Avec les autres</h3>',
    ties.length ? `<div class="ties">${ties.slice(0, SHOWN).map(tieHtml).join('')}</div>` : `<p class="empty">${child ? 'Ouvre à peine les yeux : tout le monde reste à découvrir.' : 'Ne connaît encore personne : laisse faire les soirées près du feu.'}</p>`,
    ties.length > SHOWN ? `<p class="note">Et ${ties.length - SHOWN} autre${ties.length - SHOWN > 1 ? 's' : ''} de ses connaissances.</p>` : '',
    '<h3>Son caractère</h3>',
    row(trait.emoji, trait.label, trait.desc, trait.bonus),
    row(dream.emoji, dream.label, dream.desc, s.fulfilled ? '✨ Ce rêve s’est réalisé.' : `Son rêve : ${dream.goal}`),
    craft
      ? row(craft.emoji, craft.title, craft.desc, 'Un peu plus d’aisance dans cet ouvrage, qui l’attire avant les autres.')
      : row(child ? '🧸' : '🌱', child ? 'Pas encore de métier' : 'Touche-à-tout', child ? 'Joue, et regarde faire les grands.' : 'Son métier viendra de ce que ses mains feront le plus.'),
    s.elder ? row('🧓', 'Parmi les anciens du village', 'Cheveux blancs et longue mémoire : laisse les lourdes charges aux plus jeunes, et raconte le passé aux petits.', `Ses idées comptent pour ${ELDER_WISDOM}, et les enfants grandissent plus vite à ses côtés.`) : '',
    s.things.length ? `<h3>Dans ses poches</h3>${pocketsHtml(s)}` : '',
    storyHtml(s),
  ].join('');
}
