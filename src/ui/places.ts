import { emptyState, escapeHtml } from './chat';
import { foldedFact } from './facts';
import { capitalize } from './person';
import { SPECIALITIES, harbour } from '../sim/history';
import { of } from '../sim/people';
import { LAST_RANK, PIONEER_FACT, formatPop, population, rankDef } from '../sim/ranks';
import { BLESS_COST, LOCAL_MAX_POP, SITES, SITE_KINDS, blessable, daughterMaxRank, knownShare, knownSites, realmPopulation, settlementById, siteOf, steerable, tellSites } from '../sim/realm';
import { DAY_LENGTH, seasonIndex } from '../sim/seasons';
import type { GameState, Party, Scout, Settlement, Site, SiteKind } from '../sim/types';
import type { View } from '../render/postcard';
import type { MapTarget } from '../render/worldmap';

/**
 * What the world map says beside itself: the list of the places and of those
 * on the road, and the card of each. All of it is read from the game and
 * written as text here; atlas.ts puts it on screen. Everything that comes from
 * the state is escaped.
 */

/** A line of a list: a small postcard, a name, a word about it, and how far along it is, from 0 to 1. */
export interface Row {
  key: string;
  /** What a press opens; nothing for those who are still at home. */
  target: MapTarget | null;
  name: string;
  about: string;
  share: number | null;
  /** What that share is, for whoever points at it. */
  meaning: string;
  view: View;
}

const SITE_CHIPS: Record<SiteKind, string> = { coast: 'côte', river: 'fleuve', plain: 'plaine', forest: 'forêt', hills: 'collines', island: 'île' };

/** What each kind of place is like, for the card of a free site. */
const SITE_ABOUT: Record<SiteKind, string> = {
  coast: 'Un rivage abrité : on y pêche, et les barques y trouvent un port.',
  river: 'Une vallée qu’un fleuve arrose : la terre la plus généreuse.',
  plain: 'Une grande plaine ouverte, bonne pour les champs.',
  forest: 'Une forêt profonde : du bois à foison, des champs à gagner sur les arbres.',
  hills: 'Des collines pierreuses : de la belle pierre, une terre plus dure.',
  island: 'Une île au large : il faut des barques pour l’atteindre.',
};

const INCIDENT_TOLD = {
  storm: '⛈️ Un orage les a retenus une demi-journée, trempés mais tous là.',
  crossing: '🌊 Une rivière en crue leur a barré la route : ils ont trouvé un gué.',
  omen: '🕊️ Un vol de grues, bon présage, leur a fait presser le pas.',
} as const;

const list = (names: readonly string[]): string => {
  const safe = names.map(escapeHtml);
  return safe.length > 1 ? `${safe.slice(0, -1).join(', ')} et ${safe[safe.length - 1]}` : (safe[0] ?? '');
};
const plural = (n: number): string => (n > 1 ? 's' : '');
const dayOf = (time: number): number => Math.floor(time / DAY_LENGTH) + 1;
const clamp = (v: number): number => Math.max(0, Math.min(1, v));

/** What a settlement is called; 0 is the home village. */
const placeName = (state: GameState, id: number): string => (id === 0 ? (state.people?.name ?? 'ton village') : (settlementById(state, id)?.name ?? 'un village oublié'));

/** « du village », « de Beau-Méandre », « d’Eau-Vive » : where people come from. The home people's name often begins with an article, so it is not used here. */
const fromOf = (state: GameState, id: number): string => (id === 0 ? 'du village' : of(placeName(state, id)));

/** When something ahead will be, in words: nobody knows it to the hour. */
const soon = (state: GameState, time: number): string => {
  const days = dayOf(time) - dayOf(state.time);
  return time - state.time < DAY_LENGTH / 2 || days <= 0 ? 'bientôt' : days === 1 ? 'demain' : `dans ${days} jours`;
};

// ------------------------------------------------------------- postcards

const placeView = (state: GameState, d: Settlement): View => ({
  land: d.local ? 'island' : siteOf(state, d.site).kind,
  season: seasonIndex(state),
  seed: d.id,
  of: { place: d.rank, speciality: d.speciality, twin: d.id % 2 },
});
const partyView = (state: GameState, p: Party): View =>
  p.bySea
    ? { land: 'sea', season: seasonIndex(state), seed: p.id, of: { sail: '#f07a4c', crew: 2, who: p.id % 4 } }
    : { land: siteOf(state, p.to).kind, season: seasonIndex(state), seed: p.id, of: { walkers: Math.min(3, Math.max(1, p.size)), who: p.id % 4 } };
const scoutView = (state: GameState, s: Scout): View => ({ land: 'sea', season: seasonIndex(state), seed: s.id, of: { sail: '#ffc53d', crew: 1, who: s.id % 4 } });

/** The postcard of whatever was picked on the map; null when it is no longer there. */
export function viewOf(state: GameState, target: MapTarget): View | null {
  if (target.kind === 'settlement') {
    const d = settlementById(state, target.id);
    return d ? placeView(state, d) : null;
  }
  if (target.kind === 'party') {
    const p = state.realm.parties.find((o) => o.id === target.id);
    return p ? partyView(state, p) : null;
  }
  if (target.kind === 'scout') {
    const s = state.realm.scouts.find((o) => o.id === target.id);
    return s ? scoutView(state, s) : null;
  }
  const s = target.kind === 'site' ? state.realm.sites[target.id] : undefined;
  return s ? { land: s.kind, season: seasonIndex(state), seed: s.id } : null;
}

// ----------------------------------------------------------------- lists

const partyShare = (state: GameState, p: Party): number => clamp((state.time - p.left) / Math.max(1, p.arrives - p.left));
const scoutShare = (state: GameState, s: Scout): number => clamp((state.time - s.left) / Math.max(1, s.back - s.left));

/** How far a daughter is from the next rank: what it will be, how many are missing, or what holds it back. */
export function growthOf(state: GameState, d: Settlement): { share: number; next: number | null; text: string } {
  const pop = Math.floor(d.pop);
  if (d.local) {
    const most = LOCAL_MAX_POP;
    return { share: clamp(pop / most), next: null, text: pop >= most ? 'Le hameau est au complet : l’île n’a pas plus de place.' : `L’île a de la place pour ${most} habitants au hameau.` };
  }
  const max = daughterMaxRank(state, d);
  if (d.rank >= LAST_RANK) return { share: 1, next: null, text: 'Il n’y a rien de plus grand au monde.' };
  const next = rankDef(d.rank + 1);
  if (d.rank < max) {
    const from = rankDef(d.rank).pop;
    const left = Math.max(1, next.pop - pop);
    return { share: clamp((pop - from) / Math.max(1, next.pop - from)), next: d.rank + 1, text: `Encore ${formatPop(left)} habitant${plural(left)} avant de devenir ${next.a}.` };
  }
  // It has the people, or soon will: the land, or the home village, says no.
  const capacity = siteOf(state, d.site).capacity;
  return { share: clamp(pop / Math.max(1, next.pop - 1)), next: null, text: d.rank >= capacity ? 'Cette terre n’en nourrira pas davantage.' : 'Il grandira encore quand ton village, lui aussi, sera plus grand.' };
}

/** The village where it all began, on top of the list of the others. */
export function homeRow(state: GameState, here = 0): Row {
  return {
    key: 'home:0',
    target: { kind: 'home' },
    name: state.people?.name ?? 'Ton village',
    about: `⭐ Le premier village · ${formatPop(population(state))} habitants${here ? '' : HERE}`,
    share: null,
    meaning: here ? 'Rentrer au premier village' : 'Revenir au village',
    view: { land: 'island', season: seasonIndex(state), seed: 0, of: { place: state.rank, speciality: null, twin: 0 } },
  };
}

/** Beside the place where the creator is. */
const HERE = ' · <b>tu es ici</b>';

/** The daughters, the largest first; `here` is the one the creator is visiting, 0 at home. */
export function placeRows(state: GameState, here = 0): Row[] {
  return [...state.realm.settlements]
    .sort((a, b) => b.pop - a.pop || a.founded - b.founded)
    .map((d) => {
      const def = rankDef(d.rank);
      const pop = Math.floor(d.pop);
      const young = state.time - d.founded < DAY_LENGTH;
      const growth = growthOf(state, d);
      return {
        key: `settlement:${d.id}`,
        target: { kind: 'settlement', id: d.id },
        name: d.name,
        about: `${def.emoji} ${escapeHtml(capitalize(def.name))} · ${formatPop(pop)} habitant${plural(pop)}${d.id === here ? HERE : young ? ' · <b>neuf</b>' : ''}`,
        share: growth.share,
        meaning: growth.text,
        view: placeView(state, d),
      };
    });
}

/** Who is on the road: those who get ready, the pioneers, then the explorers, the nearest to their goal first. */
export function tripRows(state: GameState): Row[] {
  const rows: Row[] = [];
  const ready = state.expedition;
  if (ready) {
    rows.push({
      key: 'expedition',
      target: null,
      name: ready.name ? `Vers ${ready.name}` : 'De nouveaux pionniers',
      about: `🎒 Ils se préparent${ready.blessed ? ' ✨' : ''} : un beau matin, des paniers pleins, et ils partent`,
      share: null,
      meaning: '',
      view: { land: state.realm.wish ?? 'coast', season: seasonIndex(state), seed: 1, of: { walkers: 2, who: 1 } },
    });
  }
  for (const p of [...state.realm.parties].sort((a, b) => a.arrives - b.arrives)) {
    const joined = p.join === null ? null : settlementById(state, p.join);
    rows.push({
      key: `party:${p.id}`,
      target: { kind: 'party', id: p.id },
      name: joined ? `Renforts pour ${joined.name}` : p.name ? `Vers ${p.name}` : `Pionniers ${SITES[siteOf(state, p.to).kind].toward}`,
      about: `${p.bySea ? '⛵' : '🎒'} ${formatPop(p.size)} pionnier${plural(p.size)}${p.blessed ? ' ✨' : ''} · arrivée ${soon(state, p.arrives)}`,
      share: partyShare(state, p),
      meaning: 'Chemin parcouru',
      view: partyView(state, p),
    });
  }
  for (const s of [...state.realm.scouts].sort((a, b) => a.back - b.back)) {
    rows.push({
      key: `scout:${s.id}`,
      target: { kind: 'scout', id: s.id },
      name: s.name ? `${s.name} et les explorateurs` : `Explorateurs ${fromOf(state, s.from)}`,
      about: `🧭 ${state.time >= s.turns ? 'Sur le retour' : 'Vers l’inconnu'} · de retour ${soon(state, s.back)}`,
      share: scoutShare(state, s),
      meaning: 'Voyage accompli',
      view: scoutView(state, s),
    });
  }
  return rows;
}

/** What stands in place of an empty list. */
export const NOBODY = {
  places: emptyState('🏘️', 'Pas encore de village-fille', 'Quand on se serre trop au village, des pionniers partent fonder le leur : il paraîtra ici, et sur la carte.'),
  trips: emptyState('🎒', 'Personne sur les routes', 'Pionniers et explorateurs s’en vont un beau matin ; on peut alors les suivre pas à pas.'),
} as const;

/** The map opens on what there is to do or to see: the villages, those on the road, or the word the creator has not given yet. */
export function firstTab(state: GameState): 'places' | 'trips' | 'steer' {
  if (state.expedition && steerable(state) && !state.realm.wish) return 'steer';
  if (state.realm.settlements.length) return 'places';
  return state.realm.parties.length || state.realm.scouts.length || state.expedition ? 'trips' : 'steer';
}

// ------------------------------------------------------------- the whole

/** Who they are, in a line under the title. */
export function leadHtml(state: GameState): string {
  const def = rankDef(state.rank);
  const all = realmPopulation(state);
  return `${escapeHtml(state.people?.name ?? 'Ton peuple')} · ${def.emoji} ${escapeHtml(def.name)}${state.realm.settlements.length || state.realm.parties.length ? ` · <b>${formatPop(all)}</b> âmes` : ''}`;
}

/** How much of the world the people know. */
export function knownHtml(state: GameState): string {
  const lands = knownSites(state).length;
  if (!lands) return '<p>☁️ Au-delà de leur île, tout est sous les nuages.</p>';
  const share = knownShare(state);
  const boats = state.realm.scouts.length;
  const whole = share > 0.995;
  const free = knownSites(state).filter((s) => !state.realm.settlements.some((d) => d.site === s.id && !d.local)).length;
  const sailing = boats ? ` · 🧭 ${boats > 1 ? `${boats} barques d’explorateurs en mer` : 'une barque d’explorateurs en mer'}` : '';
  return [
    `<p><strong>${whole ? '🌍 Le monde entier est connu' : 'Monde connu'}</strong>${whole ? '' : `<b>${Math.max(1, Math.round(share * 100))} %</b>`}</p>`,
    whole ? '' : `<div class="bar"><i style="width:${Math.max(2, share * 100).toFixed(1)}%"></i></div>`,
    `<small>${lands} terre${plural(lands)} repérée${plural(lands)}, ${free ? `${free} encore libre${plural(free)}` : 'toutes habitées'}${sailing}</small>`,
  ].join('');
}

/** The creator's hand over the pioneers of the home village: where to go, and a blessing. */
export function steerHtml(state: GameState): string {
  const wish = state.realm.wish;
  const can = steerable(state);
  const what = blessable(state);
  const rich = state.inspiration + 1e-9 >= BLESS_COST;
  const chips = SITE_KINDS.map(
    (kind) =>
      `<button type="button" data-steer="${kind}" aria-pressed="${wish === kind}"${can ? '' : ' disabled'} title="${escapeHtml(`Les prochains pionniers iront ${SITES[kind].toward}`)}">${SITES[kind].emoji} ${SITE_CHIPS[kind]}</button>`,
  ).join('');
  const blessNote = !what
    ? 'Personne à bénir pour l’instant : ni pionniers qui se préparent, ni en route, ni village tout juste fondé.'
    : !rich
      ? `Il te manque ${Math.ceil(BLESS_COST - state.inspiration)} ✨ d’inspiration.`
      : what === 'expedition'
        ? 'Ceux qui se préparent partiront le cœur léger, iront plus vite et s’installeront plus forts.'
        : what === 'party'
          ? 'Ceux du village qui sont en route arriveront plus tôt, et plus forts.'
          : 'Le village qu’ils viennent de fonder prendra courage.';
  return [
    '<h3>Où iront les prochains pionniers ?</h3>',
    `<p class="note">${
      !can
        ? 'Quand ton peuple sera plus nombreux, tu pourras lui montrer la voie.'
        : wish
          ? `Tu leur as montré la voie : <strong>${escapeHtml(SITES[wish].toward)}</strong>. Ils choisiront la meilleure terre libre de ce genre.`
          : 'Ils choisiront seuls. Tu peux leur montrer un genre de lieu :'
    }</p>`,
    `<div class="steer">${chips}</div>`,
    `<button type="button" class="primary bless" data-bless="1"${what && rich ? '' : ' disabled'}>✨ Bénir les pionniers (${BLESS_COST})</button>`,
    `<p class="note">${blessNote} <span class="purse">Tu as ${Math.floor(state.inspiration)} ✨.</span></p>`,
    foldedFact('De village en village, dans la vraie histoire', PIONEER_FACT),
  ].join('');
}

// ----------------------------------------------------------------- cards

/** A card as it is shown: its text, and how far along it is, kept apart so that a bar that moves does not write the whole again. */
export interface Card {
  html: string;
  share: number;
}

/** The card of whatever was picked; null when it is no longer there. `here` is the village the creator is in, 0 at home. */
export function cardOf(state: GameState, target: MapTarget, here = 0): Card | null {
  if (target.kind === 'settlement') {
    const d = settlementById(state, target.id);
    return d ? settlementCard(state, d, here) : null;
  }
  if (target.kind === 'party') {
    const p = state.realm.parties.find((o) => o.id === target.id);
    return p ? partyCard(state, p) : null;
  }
  if (target.kind === 'site') {
    const s = state.realm.sites[target.id];
    // Once someone lives there it is no longer free land: the settlement has its own card.
    return s && s.known && !state.realm.settlements.some((d) => d.site === s.id && !d.local) ? siteCard(state, s) : null;
  }
  if (target.kind === 'scout') {
    const s = state.realm.scouts.find((o) => o.id === target.id);
    return s ? scoutCard(state, s) : null;
  }
  return null;
}

/** Pioneers who got there, a land someone settled: the village that stands there now, for the card to go on with it. */
export function heirOf(state: GameState, site: number): MapTarget | null {
  const d = state.realm.settlements.find((o) => o.site === site && !o.local);
  return d ? { kind: 'settlement', id: d.id } : null;
}

const head = (name: string, tag: string, free = false): string => `<header><h2>${name}</h2><span class="tag${free ? ' free' : ''}">${tag}</span></header>`;
const progress = (from: string, to: string): string => `<div class="way"><div class="bar"><i></i></div><p><span>${from}</span><span>${to}</span></p></div>`;
/** The name of a place, which takes one there. */
const link = (d: Settlement): string => `<button type="button" class="place-link" data-pick="settlement:${d.id}">${escapeHtml(d.name)}</button>`;

function scoutCard(state: GameState, s: Scout): Card {
  const back = state.time >= s.turns;
  const seen = tellSites(state, s.found);
  return {
    share: scoutShare(state, s),
    html: [
      head('Explorateurs', back ? '⛵ sur le retour' : '⛵ vers l’inconnu'),
      `<p class="now">Une poignée de curieux ${escapeHtml(fromOf(state, s.from))} ${back ? 'rentrent raconter ce qu’ils ont vu' : 'vont jusqu’au bord du monde connu, voir ce que cachent les nuages'}.</p>`,
      progress(`Partis le jour ${dayOf(s.left)}`, `De retour ${soon(state, s.back)}`),
      '<dl>',
      s.name ? `<dt>À l’appel de</dt><dd>${escapeHtml(s.name)}</dd>` : '',
      `<dt>Depuis</dt><dd>${escapeHtml(capitalize(placeName(state, s.from)))}</dd>`,
      `<dt>Déjà vu</dt><dd>${seen ? escapeHtml(seen) : 'rien que la mer, pour l’instant'}</dd>`,
      '</dl>',
      '<p class="note">La mer est grande : il arrive, rarement, qu’une barque ne rentre pas.</p>',
    ].join(''),
  };
}

function settlementCard(state: GameState, d: Settlement, here: number): Card {
  const def = rankDef(d.rank);
  const spec = SPECIALITIES[d.speciality];
  const site = SITES[siteOf(state, d.site).kind];
  const pop = Math.floor(d.pop);
  const growth = growthOf(state, d);
  const mother = settlementById(state, d.parent);
  const daughters = state.realm.settlements.filter((o) => o.parent === d.id);
  const by = d.founders.length ? list(d.founders) : `des pionniers ${escapeHtml(fromOf(state, d.parent))}`;
  // « village de pêche » is how the game names what a place lives on; a city that lives on it is a « cité de pêche ».
  const living = `${def.name} ${spec.label.replace(/^village\s+/, '')}`;
  return {
    share: growth.share,
    html: [
      head(escapeHtml(d.name), `${def.emoji} ${escapeHtml(def.name)}`),
      `<p class="now"><strong>${formatPop(pop)} habitant${plural(pop)}</strong> · ${spec.emoji} ${escapeHtml(capitalize(living))}</p>`,
      d.desc ? `<p class="desc">${escapeHtml(d.desc)}</p>` : '',
      `<button type="button" class="primary enter" data-enter="${d.id}">👣 ${d.id === here ? 'Tu es ici : y retourner' : 'Entrer dans le village'}</button>`,
      d.local && !here ? `<button type="button" class="aside" data-visit="${d.id}">Le voir depuis ton village</button>` : '<button type="button" class="aside" data-near="1">Voir de plus près</button>',
      `<div class="way"><div class="bar"><i></i></div><p><span>${escapeHtml(growth.text)}</span></p></div>`,
      '<dl>',
      `<dt>Fondation</dt><dd>Jour ${dayOf(d.founded)}, par ${by}${d.blessed ? ' ✨' : ''}</dd>`,
      `<dt>Village-mère</dt><dd>${mother ? link(mother) : escapeHtml(capitalize(placeName(state, d.parent)))}</dd>`,
      daughters.length ? `<dt>Ses filles</dt><dd>${daughters.map(link).join(' ')}</dd>` : '',
      `<dt>Lieu</dt><dd>${d.local ? '🏝️ sur l’île du village' : `${site.emoji} ${escapeHtml(site.label)}`}</dd>`,
      `<dt>Échanges</dt><dd>${d.overseas ? '⛵ Une barque' : '🛒 Une caravane'} en rapporte ${escapeHtml(spec.gift)}, sauf en hiver</dd>`,
      '</dl>',
      foldedFact(`Les vrais lieux de ce genre`, def),
    ].join(''),
  };
}

function partyCard(state: GameState, p: Party): Card {
  const def = SITES[siteOf(state, p.to).kind];
  const joined = p.join === null ? null : settlementById(state, p.join);
  const goal = joined ? `prêter main-forte à ${link(joined)}` : `fonder ${p.name ? `<strong>${escapeHtml(p.name)}</strong>` : 'un nouveau foyer'}`;
  return {
    share: partyShare(state, p),
    html: [
      head('Pionniers', p.bySea ? '⛵ en barque' : '🥾 à pied'),
      `<p class="now"><strong>${formatPop(p.size)} ${p.size > 1 ? 'personnes' : 'personne'}</strong> ${p.size > 1 ? 'vont' : 'va'} ${escapeHtml(def.toward)} pour ${goal}.</p>`,
      p.desc && !joined ? `<p class="desc">${escapeHtml(p.desc)}</p>` : '',
      progress(`Partis le jour ${dayOf(p.left)}`, `Là-bas ${soon(state, p.arrives)}${p.blessed ? ' ✨' : ''}`),
      '<dl>',
      `<dt>Qui</dt><dd>${p.founders.length ? `${list(p.founders)}${p.size > p.founders.length ? ' et les leurs' : ''}` : `des familles ${escapeHtml(fromOf(state, p.from))}`}</dd>`,
      `<dt>Depuis</dt><dd>${escapeHtml(capitalize(placeName(state, p.from)))}</dd>`,
      `<dt>Vers</dt><dd>${def.emoji} ${escapeHtml(def.label)}</dd>`,
      '</dl>',
      `<p class="note">${p.incident ? INCIDENT_TOLD[p.incident] : 'Rien à signaler en chemin : nul ne se perd jamais sur ces routes.'}</p>`,
    ].join(''),
  };
}

function siteCard(state: GameState, s: Site): Card {
  const def = SITES[s.kind];
  const coming = state.realm.parties.find((p) => p.to === s.id && p.join === null);
  const can = steerable(state);
  const wished = state.realm.wish === s.kind;
  const boats = s.kind !== 'island' || !!harbour(state);
  return {
    share: 0,
    html: [
      head(`${escapeHtml(capitalize(def.label))}`, coming ? 'bientôt habitée' : 'terre libre', true),
      `<p class="now">${SITE_ABOUT[s.kind]}</p>`,
      `<dl><dt>On y vivrait en</dt><dd>${SPECIALITIES[def.speciality].emoji} ${escapeHtml(SPECIALITIES[def.speciality].label)}</dd><dt>Peut devenir</dt><dd>${rankDef(s.capacity).emoji} ${escapeHtml(rankDef(s.capacity).a)}</dd>${def.hard ? '<dt>Débuts</dt><dd>plus lents : la terre y est rude</dd>' : ''}</dl>`,
      coming ? `<p class="desc">🎒 ${formatPop(coming.size)} pionniers ${escapeHtml(fromOf(state, coming.from))} sont déjà en route pour s’y installer.</p>` : '',
      `<button type="button" class="primary" data-steer="${s.kind}"${can && !wished ? '' : ' disabled'}>${wished ? `✓ Ils iront ${escapeHtml(def.toward)}` : 'Envoyer les prochains pionniers par ici'}</button>`,
      `<p class="note">${
        !can
          ? 'Quand ton peuple sera plus nombreux, tu pourras lui montrer la voie.'
          : `Tu ne leur montres qu’un genre de lieu : ils iront « ${escapeHtml(def.toward)} », sur la meilleure terre libre de ce genre.${boats ? '' : ' Sans embarcadère au village, ils ne pourront pas prendre la mer.'}`
      }</p>`,
    ].join(''),
  };
}
