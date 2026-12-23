import { describe, expect, it } from 'vitest';
import { LAST_RANK, VILLAGE, rankDef } from '../src/sim/ranks';
import { LOCAL_MAX_POP, SITES, addSettlement, reveal, sendScouts } from '../src/sim/realm';
import { DAY_LENGTH } from '../src/sim/seasons';
import { createGame } from '../src/sim/sim';
import type { GameState, Party, Settlement, SiteKind } from '../src/sim/types';
import { NOBODY, cardOf, firstTab, growthOf, heirOf, knownHtml, leadHtml, placeRows, steerHtml, tripRows, viewOf } from '../src/ui/places';

/** A people whose village has grown, with the whole world in sight. */
function realm(rank = 6): GameState {
  const state = createGame(11);
  reveal(state, 0.5, 0.5, 1);
  state.time = 40 * DAY_LENGTH;
  state.rank = rank;
  return state;
}
const free = (state: GameState, kind?: SiteKind): number => state.realm.sites.find((s) => s.id > 0 && (!kind || s.kind === kind) && !state.realm.settlements.some((d) => d.site === s.id))!.id;
const daughter = (state: GameState, name: string, pop: number, over: Partial<Settlement> = {}, kind?: SiteKind): Settlement =>
  addSettlement(state, { site: free(state, kind), name, desc: '', by: 'game', founded: 20 * DAY_LENGTH, founders: ['Ada', 'Léo'], parent: 0, pop, speciality: 'farmers', overseas: false, ...over });
const party = (state: GameState, over: Partial<Party> = {}): Party => {
  const p: Party = {
    id: state.realm.nextId++, from: 0, to: free(state), join: null, size: 5, founders: ['Mina'], left: state.time - DAY_LENGTH, arrives: state.time + 2 * DAY_LENGTH,
    bySea: false, blessed: false, name: 'Clairval', desc: '', by: 'game', speciality: null, incident: null, incidentAt: 0, ...over,
  };
  state.realm.parties.push(p);
  return p;
};
const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

describe('the lists beside the world map', () => {
  it('gives every village, the largest first, and says which are brand new', () => {
    const state = realm();
    daughter(state, 'Petite', 8);
    const large = daughter(state, 'Grande', 300);
    daughter(state, 'Dernière', 12, { founded: state.time - 60 });
    const rows = placeRows(state);
    expect(rows.map((r) => r.name)).toEqual(['Grande', 'Dernière', 'Petite']);
    expect(rows[0]).toMatchObject({ key: `settlement:${large.id}`, target: { kind: 'settlement', id: large.id } });
    expect(rows.map((r) => r.about.includes('neuf'))).toEqual([false, true, false]);
  });

  it('lists those who get ready, then those on the road, the nearest to their goal first', () => {
    const state = realm();
    state.expedition = { name: '', desc: '', by: 'game', speciality: null };
    const far = party(state, { arrives: state.time + 5 * DAY_LENGTH, name: 'Loin' });
    const near = party(state, { arrives: state.time + 60, name: 'Tout-Près' });
    const scout = sendScouts(state, 0, { x: 0.9, y: 0.9 });
    const rows = tripRows(state);
    expect(rows.map((r) => r.key)).toEqual(['expedition', `party:${near.id}`, `party:${far.id}`, `scout:${scout.id}`]);
    expect(rows[0].target).toBeNull();
    expect(rows[1].about).toContain('bientôt');
    expect(rows[2].about).toContain('dans 5 jours');
    expect(rows[2].share).toBeCloseTo(1 / 6);
  });

  it('opens on what there is to see or to say', () => {
    const state = realm();
    expect(firstTab(state)).toBe('steer');
    party(state);
    expect(firstTab(state)).toBe('trips');
    daughter(state, 'Fille', 20);
    expect(firstTab(state)).toBe('places');
    state.expedition = { name: '', desc: '', by: 'game', speciality: null };
    expect(firstTab(state)).toBe('steer');
    state.realm.wish = 'river';
    expect(firstTab(state)).toBe('places');
  });

  it('has something to say when a list is empty', () => {
    expect(text(NOBODY.places)).toContain('Pas encore');
    expect(text(NOBODY.trips)).toContain('Personne');
  });
});

describe('how far a village has come', () => {
  it('counts towards the next rank', () => {
    const state = realm();
    const d = daughter(state, 'Fille', rankDef(3).pop, {}, 'river');
    const g = growthOf(state, d);
    expect(g).toMatchObject({ next: d.rank + 1, share: 0 });
    d.pop = rankDef(d.rank + 1).pop - 1;
    const after = growthOf(state, d);
    expect(after.share).toBeGreaterThan(0.9);
    expect(after.text).toBe(`Encore 1 habitant avant de devenir ${rankDef(d.rank + 1).a}.`);
  });

  it('says what holds it back: its land, the home village, or the size of the island', () => {
    const state = realm(LAST_RANK);
    const land = SITES.island.capacity;
    const full = daughter(state, 'Île', rankDef(land).pop, {}, 'island');
    expect(full.rank).toBe(land);
    expect(growthOf(state, full)).toMatchObject({ next: null, text: 'Cette terre n’en nourrira pas davantage.' });
    const young = realm(VILLAGE);
    const waits = daughter(young, 'Attente', 5000, {}, 'river');
    expect(growthOf(young, waits).text).toContain('ton village');
    const hamlet = daughter(state, 'Hameau', LOCAL_MAX_POP, { local: { x: 3, y: 3, route: [] } });
    expect(growthOf(state, hamlet)).toMatchObject({ share: 1, text: 'Le hameau est au complet : l’île n’a pas plus de place.' });
  });
});

describe('the cards of the world map', () => {
  it('leads from a village to its mother and to its daughters', () => {
    const state = realm();
    const mother = daughter(state, 'Mère', 90);
    const child = daughter(state, 'Fillette', 9, { parent: mother.id });
    expect(cardOf(state, { kind: 'settlement', id: mother.id })?.html).toContain(`data-pick="settlement:${child.id}"`);
    expect(cardOf(state, { kind: 'settlement', id: child.id })?.html).toContain(`data-pick="settlement:${mother.id}"`);
  });

  it('writes nothing of what a mind made up as if it were part of the page', () => {
    const state = realm();
    const d = daughter(state, '<img src=x onerror=alert(1)>', 20, { desc: '<b>gras</b>', founders: ['<i>Ada</i>'] });
    const p = party(state, { name: '<script>', founders: ['<u>Léo</u>'] });
    const pages = [cardOf(state, { kind: 'settlement', id: d.id })!.html, cardOf(state, { kind: 'party', id: p.id })!.html, leadHtml(state), ...placeRows(state).map((r) => r.about), ...tripRows(state).map((r) => r.about)];
    for (const html of pages) expect(html).not.toMatch(/<(?:img|script|u>|i>Ada|b>gras)/);
  });

  it('goes on with the village once the pioneers have arrived', () => {
    const state = realm();
    const p = party(state);
    expect(heirOf(state, p.to)).toBeNull();
    const d = daughter(state, 'Clairval', 5, { site: p.to });
    state.realm.parties.length = 0;
    expect(cardOf(state, { kind: 'party', id: p.id })).toBeNull();
    expect(heirOf(state, p.to)).toEqual({ kind: 'settlement', id: d.id });
  });

  it('has no card for a land that is hidden or taken', () => {
    const state = realm();
    const site = free(state);
    expect(cardOf(state, { kind: 'site', id: site })?.html).toContain('terre libre');
    daughter(state, 'Fille', 5, { site });
    expect(cardOf(state, { kind: 'site', id: site })).toBeNull();
    const hidden = free(state);
    state.realm.sites[hidden].known = false;
    expect(cardOf(state, { kind: 'site', id: hidden })).toBeNull();
  });

  it('shows each thing where it is: a place in its land, travellers at sea or on their path', () => {
    const state = realm();
    const d = daughter(state, 'Fille', 20, {}, 'hills');
    expect(viewOf(state, { kind: 'settlement', id: d.id })).toMatchObject({ land: 'hills', of: { place: d.rank, speciality: 'farmers' } });
    const walks = party(state);
    const sails = party(state, { bySea: true });
    expect(viewOf(state, { kind: 'party', id: walks.id })?.of).toHaveProperty('walkers');
    expect(viewOf(state, { kind: 'party', id: sails.id })?.land).toBe('sea');
    expect(viewOf(state, { kind: 'settlement', id: 9999 })).toBeNull();
  });
});

describe('the world at a glance', () => {
  it('counts what they know of it, and what is still free', () => {
    const state = createGame(3);
    expect(text(knownHtml(state))).toContain('nuages');
    const all = realm();
    expect(text(knownHtml(all))).toContain('Le monde entier est connu');
    daughter(all, 'Fille', 5);
    const lands = all.realm.sites.filter((s) => s.known && s.id !== all.realm.home).length;
    expect(text(knownHtml(all))).toContain(`${lands} terres repérées, ${lands - 1} encore libres`);
  });

  it('only lets the creator point the way once there are people to send', () => {
    const state = createGame(3);
    expect(steerHtml(state).match(/data-steer="[a-z]+"[^>]* disabled/g)).toHaveLength(6);
    daughter(state, 'Fille', 5);
    state.realm.wish = 'forest';
    const html = steerHtml(state);
    expect(html).not.toMatch(/data-steer="[a-z]+"[^>]* disabled/);
    expect(html).toContain('data-steer="forest" aria-pressed="true"');
  });
});
