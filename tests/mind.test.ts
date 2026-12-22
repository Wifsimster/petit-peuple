import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { VILLAGE } from '../src/sim/ranks';
import { detectAll, guessSize, stripThinking } from '../src/llm/client';
import { Chatter, STALE_AFTER } from '../src/llm/chatter';
import {
  CHRONICLE_BATCH,
  CHRONICLE_EVERY,
  EFFORTS,
  Mind,
  TALKING,
  annalTokens,
  cleanLine,
  crossroads,
  fitVoice,
  instinct,
  murmurPlan,
  parseAnnals,
  parseDirection,
  parseIntent,
  parseMurmurs,
  parsePlaces,
  pickModel,
  portrait,
  situation,
  speechStyle,
} from '../src/llm/mind';
import { Namer } from '../src/llm/namer';
import { Scribe } from '../src/llm/scribe';
import { BLESS_COST, addSettlement, pendingPlaces, sendParty } from '../src/sim/realm';
import { chronicle, pendingAnnals } from '../src/sim/history';
import { TALKS, emptyBook, parseBook } from '../src/llm/usage';
import { applyCommunion, applyIntent } from '../src/sim/creator';
import { CRAFTS, TRAITS, remember } from '../src/sim/people';
import { createGame, growthBlock, isNight, knows, mindStage, say, teach } from '../src/sim/sim';
import type { GameEvent, GameState } from '../src/sim/types';

/** A village of `n` settlers with distinct names, talking at the given level. */
function village(n: number, level: 0 | 1 | 2 = 2): GameState {
  const state = createGame(6);
  if (level >= 1) state.known.push('protolanguage');
  if (level >= 2) state.known.push('speech');
  const first = state.settlers[0]!;
  first.name = 'Mila';
  state.settlers[1]!.name = 'Tomo';
  const names = ['Suli', 'Naro', 'Béa', 'Oki', 'Lune', 'Rafi'];
  while (state.settlers.length < n) {
    const i = state.settlers.length;
    state.settlers.push({ ...first, id: 500 + i, name: names[i - 2]!, memory: [], partner: null, parents: null, say: null, task: { kind: 'wander' } });
  }
  return state;
}

describe('instinct', () => {
  it.each([
    ['Cueillez les baies des buissons', { type: 'skill', id: 'forage' }],
    ['Vous pouvez manger les petits fruits rouges', { type: 'skill', id: 'forage' }],
    ['Allumez un FEU pour avoir chaud', { type: 'skill', id: 'fire' }],
    ['Construisez une hutte', { type: 'skill', id: 'shelter' }],
    ['Je vous offre des paniers', { type: 'tool', id: 'basket' }],
    ['Semez des graines dans un champ', { type: 'skill', id: 'farming' }],
    ['Apprenez à pêcher le poisson', { type: 'skill', id: 'fishing' }],
    ['Bonjour mes petits !', null],
  ])('%s', (text, target) => {
    expect(instinct(text).target).toEqual(target);
  });

  it('prefers what they can learn now over what they already know', () => {
    const state = createGame(1);
    const text = 'Faites un feu avec du bois';
    expect(instinct(text, state).target).toEqual({ type: 'skill', id: 'gather_wood' });
    state.known.push('gather_wood', 'gather_stone', 'stone_tools');
    expect(instinct(text, state).target).toEqual({ type: 'skill', id: 'fire' });
  });
});

describe('reading what a model answers', () => {
  it('takes clean JSON', () => {
    expect(parseIntent('{"id": "fire", "reply": "Oh, ça chauffe !"}')).toEqual({
      target: { type: 'skill', id: 'fire' },
      reply: 'Oh, ça chauffe !',
    });
  });
  it('takes JSON wrapped in prose, fences and thinking', () => {
    const raw = stripThinking('<think>il parle de baies…</think>Voici :\n```json\n{"id":"forage","reply":"« Miam ! »"}\n```');
    expect(parseIntent(raw)).toEqual({ target: { type: 'skill', id: 'forage' }, reply: 'Miam !' });
  });
  it('understands null, tools and the miracle', () => {
    expect(parseIntent('{"id": null, "reply": "Bonjour !"}')).toEqual({ target: null, reply: 'Bonjour !' });
    expect(parseIntent('{"id": "basket", "reply": "Merci"}')?.target).toEqual({ type: 'tool', id: 'basket' });
    expect(parseIntent('{"id": "manna", "reply": "Merci"}')?.target).toEqual({ type: 'manna' });
  });
  it('salvages truncated JSON', () => {
    expect(parseIntent('{"id": "fire", "reply": "Ça brille", "extra": ')).toEqual({
      target: { type: 'skill', id: 'fire' },
      reply: 'Ça brille',
    });
  });
  it('rejects invented identifiers and plain chatter', () => {
    expect(parseIntent('{"id": "nuclear_fusion", "reply": "Boum"}')).toBeNull();
    expect(parseIntent('Je ne sais pas quoi répondre.')).toBeNull();
  });
  it('keeps one short line', () => {
    expect(cleanLine('\n"J\'aime les cailloux."\nEt autre chose.')).toBe("J'aime les cailloux.");
    expect(cleanLine('a'.repeat(300)).length).toBe(150);
  });
});

describe('the rules stay with the game', () => {
  it('teaches what is allowed and uses the settler’s own words', () => {
    const state = createGame(4);
    const events: GameEvent[] = [];
    expect(applyIntent(state, { target: { type: 'skill', id: 'forage' }, reply: 'Des baies, miam !' }, events)).toBe('taught');
    expect(knows(state, 'forage')).toBe(true);
    expect(state.settlers.some((s) => s.say?.text === 'Des baies, miam !')).toBe(true);
  });
  it('refuses what is too early, even if a model insists', () => {
    const state = createGame(4);
    const events: GameEvent[] = [];
    expect(applyIntent(state, { target: { type: 'skill', id: 'writing' }, reply: 'On sait écrire !' }, events)).toBe('locked');
    expect(knows(state, 'writing')).toBe(false);
    expect(state.log.at(-1)?.text).toContain('Jetons de compte');
  });
  it('refuses what cannot be paid for', () => {
    const state = createGame(4);
    const events: GameEvent[] = [];
    state.known.push('gather_wood', 'gather_stone', 'stone_tools');
    state.inspiration = 3;
    expect(applyIntent(state, { target: { type: 'skill', id: 'fire' }, reply: '' }, events)).toBe('poor');
    expect(knows(state, 'fire')).toBe(false);
    expect(state.inspiration).toBe(3);
  });
  it('a kind word cheers them up', () => {
    const state = createGame(4);
    const before = state.settlers[0]!.mood;
    expect(applyIntent(state, { target: null, reply: 'Coucou !' }, [])).toBe('chat');
    expect(state.settlers[0]!.mood).toBeGreaterThan(before);
  });
  it('a thriving village without fire stops growing and says why', () => {
    const state = createGame(4);
    teach(state, 'forage', []);
    expect(growthBlock(state)).toBeNull();
    state.settlers.push({ ...state.settlers[0]!, id: 900 }, { ...state.settlers[1]!, id: 901 });
    expect(growthBlock(state)?.id).toBe('grow_fire');
  });
});

describe('a mind that grows with the civilisation', () => {
  it('reads the stage from what they know', () => {
    const state = createGame(4);
    expect(mindStage(state)).toBe(0);
    state.known.push('forage', 'gather_wood', 'fire');
    expect(mindStage(state)).toBe(1);
    state.known.push('farming');
    expect(mindStage(state)).toBe(2);
    // Writing changes nothing here: their mind grows again when the place becomes a village.
    state.known.push('writing');
    expect(mindStage(state)).toBe(2);
    state.rank = VILLAGE;
    expect(mindStage(state)).toBe(3);
  });

  it('forbids words before protolanguage and sentences before speech', () => {
    const state = createGame(4);
    expect(speechStyle(state, EFFORTS[0])).toContain('Aucun mot');
    state.known.push('protolanguage');
    expect(speechStyle(state, EFFORTS[0])).toContain('Jamais de phrase');
    state.known.push('speech');
    expect(speechStyle(state, EFFORTS[2])).toBe(EFFORTS[2].style);
  });

  it('reads the direction a model chooses for them', () => {
    expect(parseDirection('```json\n{"name":"Observatoire.","desc":"Une tour pour suivre les étoiles.","effect":"ideas"}\n```')).toEqual({
      name: 'Observatoire',
      desc: 'Une tour pour suivre les étoiles.',
      effect: 'ideas',
      by: 'llm',
    });
    expect(parseDirection('{"name":"Fête des moissons","desc":"On danse.","effect":"bonheur"}')?.effect).toBe('ideas');
    expect(parseDirection('{"name":"","desc":"rien"}')).toBeNull();
    expect(parseDirection('Je propose la voile.')).toBeNull();
  });

  it('reads a building, a custom or a second village, and leaves the rest to the game', () => {
    expect(parseDirection('{"kind":"building","name":"Tour du guet","desc":"On y voit venir les nuages.","effect":"ideas","building":"tower"}')).toEqual({
      kind: 'building',
      name: 'Tour du guet',
      desc: 'On y voit venir les nuages.',
      effect: 'ideas',
      shape: 'tower',
      by: 'llm',
    });
    // In their own words, with accents and capitals, or under another key.
    expect(parseDirection('{"kind":"Bâtiment","name":"Les Bains","desc":"De l’eau chaude.","effect":"mood","building":"Une fontaine"}')).toMatchObject({ kind: 'building', shape: 'well' });
    expect(parseDirection('{"type":"édifice","name":"Le Quai","desc":"Pour les barques.","effect":"food","shape":"port de pêche"}')).toMatchObject({ kind: 'building', shape: 'pier' });
    // A shape and no kind: a building was meant. A kind and no usable shape: the game picks one that fits.
    expect(parseDirection('{"name":"Verger","desc":"Des pommiers.","effect":"food","building":"garden"}')).toMatchObject({ kind: 'building', shape: 'garden' });
    const vague = parseDirection('{"kind":"building","name":"Pyramide","desc":"Très haute.","effect":"mood","building":"pyramide"}')!;
    expect(vague.kind).toBe('building');
    expect(vague.shape).toBeUndefined();
    expect(parseDirection('{"kind":"coutume","name":"Fête des lanternes","desc":"On éclaire la nuit.","effect":"mood","building":null}')).toEqual({
      kind: 'custom',
      name: 'Fête des lanternes',
      desc: 'On éclaire la nuit.',
      effect: 'mood',
      by: 'llm',
    });
    expect(parseDirection('{"kind":"colony","name":"Port-Lilas","desc":"Un hameau au bord de l’eau.","effect":"carry","speciality":"Pêcheurs"}')).toEqual({
      kind: 'colony',
      name: 'Port-Lilas',
      desc: 'Un hameau au bord de l’eau.',
      effect: 'carry',
      speciality: 'fishers',
      by: 'llm',
    });
    expect(parseDirection('{"kind":"colonie","name":"Haut-Bois","desc":"Dans la forêt.","effect":"carry","speciality":"pirates"}')!.speciality).toBeUndefined();
    // A speciality or a shape means nothing on a plain invention, and an unknown kind is one.
    expect(parseDirection('{"kind":"invention","name":"Voile","desc":"Le vent pousse.","effect":"carry","building":"tower","speciality":"fishers"}')).toEqual({
      name: 'Voile',
      desc: 'Le vent pousse.',
      effect: 'carry',
      by: 'llm',
    });
    expect(parseDirection('{"kind":"prophétie","name":"Voile","desc":"Le vent pousse.","effect":"carry"}')).toEqual({ name: 'Voile', desc: 'Le vent pousse.', effect: 'carry', by: 'llm' });
    expect(parseDirection('{"kind":"building","desc":"sans nom"}')).toBeNull();
  });

  it('reads annals back only for the facts it was asked about', () => {
    const entries = [
      { id: 12, time: 0, kind: 'age' as const, fact: 'Ils savent écrire.' },
      { id: 15, time: 0, kind: 'invention' as const, fact: 'Ils ont inventé la voile.' },
    ];
    expect(parseAnnals('```json\n[{"id":12,"texte":"Ce jour-là, nous avons tracé nos premiers signes. 📜"},{"id":15,"texte":"Nous avons tendu une toile au vent."}]\n```', entries)).toEqual([
      { id: 12, text: 'Ce jour-là, nous avons tracé nos premiers signes.' },
      { id: 15, text: 'Nous avons tendu une toile au vent.' },
    ]);
    // Another key, the fact's number in words, an unknown number, a repeat, an empty line, a cut answer.
    expect(parseAnnals('[{"fait":"Fait n° 15","annale":"Nous avons tendu une toile au vent."},{"id":99,"texte":"Nous avons volé jusqu’à la lune."},{"id":15,"texte":"Encore la même histoire."},{"id":12,"texte":""}]', entries)).toEqual([
      { id: 15, text: 'Nous avons tendu une toile au vent.' },
    ]);
    expect(parseAnnals('[{"id":12,"texte":"Nous avons appris à écrire, tous ensemble."},{"id":15,"tex', entries).map((a) => a.id)).toEqual([12]);
    expect(parseAnnals(`[{"id":12,"texte":"${'nous '.repeat(200)}"}]`, entries)[0]!.text.length).toBeLessThanOrEqual(240);
    for (const junk of ['', 'Je ne sais pas.', '{"id":12}', '[1,2,3]', 'null']) expect(parseAnnals(junk, entries)).toEqual([]);
  });

  it('tells the model about the season, the elders, their own buildings and the daughter village', () => {
    const state = createGame(6);
    state.known.push('writing');
    const plain = situation(state, EFFORTS[3]);
    expect(plain).toContain('printemps');
    expect(plain).not.toContain('Leurs édifices');
    state.settlers[0]!.elder = true;
    state.settlers[1]!.sick = 30;
    state.ancestors.push({ name: 'Mamie Lune' } as never);
    state.happening = { kind: 'storm', until: state.time + 60 } as never;
    state.buildings.push({ id: 900, kind: 'monument', x: 1, y: 1, progress: 1, fuel: 0, growth: 0, monument: { name: 'Tour du guet', desc: 'x', effect: 'ideas', by: 'llm', shape: 'tower' } });
    state.realm.settlements.push({ id: 1, site: 0, name: 'Port-Lilas', desc: '', by: 'llm', founded: 0, founders: [], parent: 0, pop: 7.4, rank: 0, speciality: 'fishers', overseas: false, local: { x: 2, y: 2, route: [] }, lastTrade: 0, trades: 3, lastDeparture: 0 });
    const full = situation(state, EFFORTS[3]);
    for (const word of ['Tour du guet', 'Port-Lilas', 'Mamie Lune', state.settlers[0]!.name]) expect(full, word).toContain(word);
    expect(full.length - plain.length).toBeLessThan(500);
    // A cold and white hair show on the settler's own card, without « il » nor « elle ».
    expect(portrait(state, state.settlers[0]!)).toMatch(/ancien·ne|cheveux blancs/);
    const road = crossroads(state);
    expect(road).toContain('pionniers');
    expect(road).not.toContain('tower,');
    expect(road).toContain('garden');
  });

  it('orders models from light to heavy by their name', () => {
    expect(guessSize('llama3.2:1b')).toBe(1);
    expect(guessSize('qwen2.5-7b-instruct')).toBe(7);
    expect(guessSize('gemma3n:e4b')).toBe(4);
    expect(guessSize('smollm2:360m')).toBeCloseTo(0.36);
    expect(guessSize('deepseek-r1:1.5b')).toBe(1.5);
    expect(guessSize('phi-4-mini')).toBe(3);
    expect(guessSize('mystery-model')).toBe(8);
  });

  it('gives the lightest model first and the heaviest last', () => {
    const models = [1, 3, 8, 14, 32].map((size) => ({ id: `m${size}`, size }));
    expect([0, 1, 2, 3].map((s) => pickModel(models, s as 0 | 1 | 2 | 3)?.id)).toEqual(['m1', 'm3', 'm14', 'm32']);
    expect(pickModel(models, 3, new Set(['m32', 'm14']))?.id).toBe('m8');
    expect(pickModel(models.slice(0, 1), 3)?.id).toBe('m1');
    expect(pickModel(models, 2, new Set(models.map((m) => m.id)))?.id).toBe('m1');
    expect(pickModel([], 2)).toBeNull();
  });

  it('thinks harder and speaks more as it grows', () => {
    for (let i = 1; i < EFFORTS.length; i++) {
      expect(EFFORTS[i]!.maxTokens).toBeGreaterThan(EFFORTS[i - 1]!.maxTokens);
      expect(EFFORTS[i]!.murmurEvery).toBeLessThan(EFFORTS[i - 1]!.murmurEvery);
    }
    expect(EFFORTS.map((e) => e.reasoning)).toEqual(['low', 'low', 'medium', 'high']);
  });
});

describe('a batch of remarks', () => {
  const E = EFFORTS[2];

  it('reads one line per settler from the format asked for', () => {
    const state = village(4);
    const [a, b, c, d] = state.settlers.map((s) => s.id) as [number, number, number, number];
    const raw = JSON.stringify([
      { id: a, dit: 'Le feu sent bon ce soir.' },
      { id: b, dit: '« Qui a pris mon panier ? »' },
      { id: c, dit: 'J’ai vu un poisson énorme.' },
      { id: d, dit: 'Je compte les étoiles.' },
    ]);
    expect(parseMurmurs(raw, state.settlers, 2, E)).toEqual([
      { settlerId: a, text: 'Le feu sent bon ce soir.' },
      { settlerId: b, text: 'Qui a pris mon panier ?' },
      { settlerId: c, text: 'J’ai vu un poisson énorme.' },
      { settlerId: d, text: 'Je compte les étoiles.' },
    ]);
  });

  it('is tolerant: prose and fences, names for numbers, an object by settler, a bare list, plain lines, a cut answer', () => {
    const state = village(3);
    const [a, b, c] = state.settlers.map((s) => s.id) as [number, number, number];
    const ids = (raw: string): number[] => parseMurmurs(raw, state.settlers, 2, E).map((m) => m.settlerId);
    expect(ids(`Voici leurs répliques :\n\`\`\`json\n[{"id": "${a}", "dit": "Bonjour le jour."}, {"qui": "tomo", "line": "Encore du bois."}]\n\`\`\`\nJ'espère que cela convient.`)).toEqual([a, b]);
    expect(ids(`{"Mila": "Bonjour le jour.", "Colon n° ${c}": ["Encore du bois."], "Tomo": {"dit": "J'ai sommeil."}}`)).toEqual([a, c, b]);
    expect(ids('{"repliques": ["Bonjour le jour.", "Encore du bois.", "J’ai sommeil."]}')).toEqual([a, b, c]);
    expect(ids(`Mila : Bonjour le jour.\n- Colon n° ${b} — Encore du bois.\nVoilà !`)).toEqual([a, b]);
    expect(ids(`[{"id": ${a}, "dit": "Bonjour le jour."}, {"id": ${b}, "dit": "Encore du bois."}, {"id": ${c}, "dit": "J’ai som`)).toEqual([a, b]);
  });

  it('gives nothing, and never throws, on what cannot be used', () => {
    const state = village(3);
    const a = state.settlers[0]!.id;
    for (const raw of ['', 'Bien sûr ! Voici une recette de crêpes.', '[', '{"id":', '[1, 2, 3]', 'null', '{"a": {"b": [{}]}}', '[{"id": 99999, "dit": "Qui suis-je ?"}]', `[{"id": ${a}}]`, `[{"id": ${a}, "dit": 12}]`]) {
      expect(parseMurmurs(raw, state.settlers, 2, E)).toEqual([]);
    }
  });

  it('keeps to the settlers asked about, to the count, and never repeats a line', () => {
    const state = village(4);
    const [a, b, c] = state.settlers.map((s) => s.id) as [number, number, number];
    const asked = state.settlers.slice(0, 2);
    const raw = JSON.stringify([
      { id: a, dit: 'Un.' },
      { id: a, dit: 'Deux.' },
      { id: c, dit: 'Pas demandé.' },
      { id: b, dit: 'Un.' },
      { id: b, dit: 'Trois.' },
    ]);
    expect(parseMurmurs(raw, asked, 2, E).map((m) => m.text)).toEqual(['Un.', 'Trois.']);
    expect(parseMurmurs(raw, asked, 2, E, 4, 2).map((m) => m.text)).toEqual(['Un.', 'Deux.', 'Trois.']);
    expect(parseMurmurs(raw, asked, 2, E, 1, 2)).toHaveLength(1);
  });

  it('holds every line to the way they talk', () => {
    // No words yet: cries and one short gesture.
    expect(fitVoice('Hou ! *montre le buisson*', 0, EFFORTS[0])).toBe('Hou ! *montre le buisson*');
    expect(fitVoice('« Mmmh… »', 0, EFFORTS[0])).toBe('Mmmh…');
    expect(fitVoice('*tend les bras*', 0, EFFORTS[0])).toBe('*tend les bras*');
    expect(fitVoice('Hou ! *saute* *danse* 😊', 0, EFFORTS[0])).toBe('Hou ! *saute*');
    expect(fitVoice('Ah ! *touche une pierre du bout du pied*', 0, EFFORTS[0])).toBe('Ah ! *touche une pierre du bout du pied*');
    expect(fitVoice('Ah ! *montre du doigt le grand buisson plein de baies rouges*', 0, EFFORTS[0])).toBe('Ah !');
    expect(fitVoice('J’aime bien regarder le soleil.', 0, EFFORTS[0])).toBeNull();
    expect(fitVoice('Magnifique !', 0, EFFORTS[0])).toBeNull();
    expect(fitVoice('*regarde longuement la mer en pensant à demain matin*', 0, EFFORTS[0])).toBeNull();
    // Single words: three at most.
    expect(fitVoice('Baie ! Bon !', 1, EFFORTS[0])).toBe('Baie ! Bon !');
    expect(fitVoice('Feu chaud. Encore !', 1, EFFORTS[1])).toBe('Feu chaud. Encore !');
    expect(fitVoice('Je veux encore des baies.', 1, EFFORTS[1])).toBeNull();
    // Sentences, as long as the stage allows (with some slack), no emoji.
    expect(fitVoice('Le feu danse 🔥 ce soir.', 2, EFFORTS[1])).toBe('Le feu danse ce soir.');
    expect(fitVoice(Array(15).fill('mot').join(' '), 2, EFFORTS[1])).not.toBeNull();
    expect(fitVoice(Array(16).fill('mot').join(' '), 2, EFFORTS[1])).toBeNull();
    expect(fitVoice(Array(30).fill('mot').join(' '), 2, EFFORTS[3])).not.toBeNull();

    const state = village(3, 0);
    const [a, b, c] = state.settlers.map((s) => s.id) as [number, number, number];
    const raw = JSON.stringify([
      { id: a, dit: 'Hou ! *montre le ciel*' },
      { id: b, dit: 'Regardez comme le ciel est grand !' },
      { id: c, dit: 'Mmmh…' },
    ]);
    expect(parseMurmurs(raw, state.settlers, 0, EFFORTS[0]).map((m) => m.settlerId)).toEqual([a, c]);
    expect(parseMurmurs(raw, state.settlers, 1, EFFORTS[0]).map((m) => m.settlerId)).toEqual([a, c]);
    expect(parseMurmurs(raw, state.settlers, 2, EFFORTS[1])).toHaveLength(3);
  });

  it('asks less often and for less when the village is discreet, more when it is talkative', () => {
    expect(TALKS.map((t) => TALKING[t].label)).toEqual(['Discret', 'Normal', 'Bavard']);
    for (const effort of EFFORTS) {
      const [quiet, normal, chatty] = TALKS.map((t) => murmurPlan(effort, t)) as [ReturnType<typeof murmurPlan>, ReturnType<typeof murmurPlan>, ReturnType<typeof murmurPlan>];
      // Normal keeps the rhythm of the stage, with one request for the whole batch.
      expect(normal.gap).toBe(effort.murmurEvery);
      expect(normal.every).toBe(effort.murmurEvery * normal.batch);
      expect(quiet.batch).toBeLessThan(normal.batch);
      expect(chatty.batch).toBeGreaterThan(normal.batch);
      // Remarks heard per hour: rare, usual, plenty.
      const perHour = (p: typeof normal): number => (3600 / p.every) * p.batch;
      expect(perHour(quiet)).toBeLessThan(perHour(normal) / 3);
      expect(perHour(chatty)).toBeGreaterThan(perHour(normal) * 1.4);
      // Requests per hour never go up with talkativeness by more than a little, and stay far below one per remark.
      expect(3600 / quiet.every).toBeLessThan(3600 / normal.every / 2);
      expect(3600 / chatty.every).toBeLessThan((3600 / effort.murmurEvery) / 3);
      for (const p of [quiet, normal, chatty]) {
        // Every remark of a batch has time to be said before the next request, and before it goes stale.
        expect(p.gap * p.batch).toBeLessThanOrEqual(p.every + 1);
        expect(p.gap * p.batch).toBeLessThanOrEqual(STALE_AFTER);
        expect(p.tokens(1)).toBe(Math.round(effort.maxTokens / 2));
        // A whole batch stays near what one answer to the creator may use, far below a request per remark.
        expect(p.tokens(p.batch)).toBeLessThanOrEqual(effort.maxTokens * 1.5);
        expect(p.tokens(p.batch)).toBeLessThan(p.batch * p.tokens(1) * 0.65);
      }
    }
    expect(murmurPlan(EFFORTS[0], 'normal')).toMatchObject({ batch: 4, gap: 55, every: 220 });
    expect(murmurPlan(EFFORTS[0], 'quiet')).toMatchObject({ batch: 3, gap: 55, every: 660 });
    expect(murmurPlan(EFFORTS[3], 'chatty')).toMatchObject({ batch: 6, gap: 15, every: 90 });
  });
});

describe('remarks waiting to be said', () => {
  const lines = (state: GameState): Array<{ settlerId: number; text: string }> => state.settlers.map((s, i) => ({ settlerId: s.id, text: `Ligne ${i}.` }));

  it('asks for a batch only once the wait is over and everything was said', () => {
    const state = village(3);
    const chatter = new Chatter(20);
    expect(chatter.due).toBe(false);
    chatter.tick(21);
    expect(chatter.due).toBe(true);
    chatter.rest(100);
    expect(chatter.due).toBe(false);
    chatter.add(state, lines(state));
    chatter.tick(101);
    expect(chatter.due).toBe(false); // three remarks still wait
    for (let i = 0; i < 3; i++) expect(chatter.next(state, 0)).not.toBeNull();
    expect(chatter.due).toBe(true);
  });

  it('says them one by one, each when its settler is awake and silent', () => {
    const state = village(3);
    const [a, b, c] = state.settlers as [GameState['settlers'][number], GameState['settlers'][number], GameState['settlers'][number]];
    const chatter = new Chatter();
    chatter.add(state, lines(state));
    say(a, 'Je parle déjà.');
    b.task = { kind: 'sleep', phase: 'sleep' };
    expect(chatter.next(state, 30)).toEqual({ settler: c, text: 'Ligne 2.' });
    a.say = null;
    expect(chatter.next(state, 30)).toBeNull(); // the silence between two remarks
    chatter.tick(31);
    expect(chatter.next(state, 30)).toEqual({ settler: a, text: 'Ligne 0.' });
    chatter.tick(31);
    expect(chatter.next(state, 30)).toBeNull(); // b sleeps: the line waits for them
    expect(chatter.pending).toBe(1);
    b.task = { kind: 'wander' };
    expect(chatter.next(state, 30)).toEqual({ settler: b, text: 'Ligne 1.' });
    expect(chatter.pending).toBe(0);
  });

  it('drops what has gone stale: too old, the settler gone, another way of talking, night for day', () => {
    const fresh = (): { state: GameState; chatter: Chatter } => {
      const state = village(3);
      const chatter = new Chatter();
      chatter.add(state, lines(state));
      return { state, chatter };
    };
    let { state, chatter } = fresh();
    chatter.tick(STALE_AFTER + 1);
    expect(chatter.next(state, 0)).toBeNull();
    expect(chatter.pending).toBe(0);

    ({ state, chatter } = fresh());
    const gone = state.settlers.shift()!;
    expect(chatter.next(state, 0)?.settler).not.toBe(gone);
    expect(chatter.pending).toBe(1);

    ({ state, chatter } = fresh());
    state.known = state.known.filter((id) => id !== 'speech');
    expect(chatter.next(state, 0)).toBeNull();
    expect(chatter.pending).toBe(0);

    ({ state, chatter } = fresh());
    const before = isNight(state);
    for (let i = 0; i < 2000 && isNight(state) === before; i++) state.time += 1;
    expect(isNight(state)).not.toBe(before);
    expect(chatter.next(state, 0)).toBeNull();
    expect(chatter.pending).toBe(0);

    ({ state, chatter } = fresh());
    chatter.clear();
    expect(chatter.pending).toBe(0);
  });
});

describe('the portrait of the settler who speaks', () => {
  it('says who they are in a few lines: character, craft, family, memories', () => {
    const state = createGame(6);
    const [a, b] = state.settlers as [(typeof state.settlers)[number], (typeof state.settlers)[number]];
    const fresh = portrait(state, a);
    expect(fresh).toContain(`${a.name}, adulte`);
    expect(fresh).toContain(TRAITS[a.trait].label.toLowerCase());
    expect(fresh).toContain('aucun encore');
    expect(fresh).toContain('rien de marquant encore');
    a.craft = 'wood';
    a.partner = b.id;
    b.partner = a.id;
    state.settlers.push({ ...a, id: 900, name: 'Petit Un', age: 0, parents: [a.id, b.id], partner: null, craft: null, memory: [] });
    state.settlers.push({ ...a, id: 901, name: 'Petit Deux', age: 0, parents: [a.id, b.id], partner: null, craft: null, memory: [] });
    remember(state, a, 'Un câlin du créateur');
    const full = portrait(state, a);
    expect(full).toContain(CRAFTS.wood.title.toLowerCase());
    expect(full).toContain(`en couple avec ${b.name}`);
    expect(full).toContain('ses enfants : Petit Un, Petit Deux');
    expect(full).toContain('Ses souvenirs : Un câlin du créateur.');
    expect(full.split('\n').length).toBeLessThanOrEqual(6);
    const child = portrait(state, state.settlers[2]!);
    expect(child).toContain('Petit Un, encore enfant');
    expect(child).toContain(`ses parents : ${a.name} et ${b.name}`);
    expect(child).toContain('sa fratrie : Petit Deux');
  });
});

describe('a local server', () => {
  let server: Server;
  let base = '';
  let answer = '{"id":"fire","reply":"Ça chauffe !"}';
  let refuseReasoning = false;
  const bodies: Array<{ model?: string; reasoning_effort?: string; max_tokens?: number; messages?: Array<{ role: string; content: string }> }> = [];
  const lastBody = (): (typeof bodies)[number] => bodies[bodies.length - 1]!;
  const candidates = (): Array<{ id: string; name: string; base: string }> => [
    { id: 'none', name: 'Rien', base: 'http://127.0.0.1:9' },
    { id: 'fake', name: 'Faux', base },
  ];
  const connected = async (): Promise<Mind> => {
    const mind = new Mind(candidates(), 'fake');
    await mind.refresh();
    await vi.waitFor(() => expect(mind.model).not.toBeNull());
    return mind;
  };

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        res.setHeader('content-type', 'application/json');
        if (req.url === '/v1/models') {
          res.end(JSON.stringify({ data: [{ id: 'big-llm:14b' }, { id: 'nomic-embed-text' }, { id: 'tiny-llm:1b' }, { id: 'mid-llm:4b' }] }));
        } else if (req.url === '/v1/chat/completions') {
          const parsed = JSON.parse(body);
          bodies.push(parsed);
          if (refuseReasoning && parsed.reasoning_effort) {
            res.statusCode = 400;
            res.end('{"error":"unknown field reasoning_effort"}');
          } else if (answer === 'ERROR') {
            res.statusCode = 500;
            res.end('{}');
          } else {
            res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: answer } }], usage: { prompt_tokens: 40, completion_tokens: 10 } }));
          }
        } else {
          res.statusCode = 404;
          res.end('{}');
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => void server.close());

  it('is found on its own, models sorted, embeddings ignored', async () => {
    const found = await detectAll(candidates());
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ providerId: 'fake', providerName: 'Faux' });
    expect(found[0]!.models.map((m) => m.id)).toEqual(['tiny-llm:1b', 'mid-llm:4b', 'big-llm:14b']);
  });

  it('waits for the player’s choice, and is absent without one that answers', async () => {
    const mind = new Mind(candidates());
    await mind.refresh();
    expect(mind.found).toHaveLength(1);
    expect(mind.conn).toBeNull();
    mind.choose('nowhere');
    expect(mind.status).toBe('absent');
    const state = createGame(6);
    const before = bodies.length;
    expect((await mind.interpret(state, 'Cueillez les baies', state.settlers[0]!)).by).toBe('instinct');
    expect(bodies.length).toBe(before);
    mind.choose('fake');
    expect(mind.status).toBe('connected');
    await vi.waitFor(() => expect(mind.model).toBe('tiny-llm:1b'));
  });

  it('reports a chosen server that does not answer', async () => {
    const mind = new Mind(candidates(), 'none');
    await mind.refresh();
    expect(mind.status).toBe('absent');
    expect(mind.model).toBeNull();
  });

  it('interprets the creator through the lightest model at first', async () => {
    const mind = await connected();
    const state = createGame(6);
    answer = '{"id":"forage","reply":"Les boules rouges ? Miam !"}';
    const intent = await mind.interpret(state, 'Ces petites choses rouges sont bonnes', state.settlers[0]!);
    expect(intent).toEqual({ target: { type: 'skill', id: 'forage' }, reply: 'Les boules rouges ? Miam !', by: 'llm' });
    expect(lastBody()).toMatchObject({ model: 'tiny-llm:1b', reasoning_effort: 'low', max_tokens: 150 });
    expect(lastBody().messages?.[0]?.content).toContain('forage : Cueillette');
    expect(lastBody().messages?.[1]?.content).toContain('Ces petites choses rouges sont bonnes');
    expect(lastBody().messages?.[1]?.content).toContain('ils ne parlent pas encore du tout');
  });

  it('moves to heavier models and more effort as the civilisation grows', async () => {
    const mind = await connected();
    const changes: string[] = [];
    mind.onModel = (model) => changes.push(model);
    const state = createGame(6);
    answer = '{"id":null,"reply":"Oui."}';
    mind.setStage(2);
    await vi.waitFor(() => expect(mind.model).toBe('mid-llm:4b'));
    await mind.interpret(state, 'Bonjour', state.settlers[0]!);
    expect(lastBody()).toMatchObject({ model: 'mid-llm:4b', reasoning_effort: 'medium', max_tokens: 500 });
    mind.setStage(3);
    await vi.waitFor(() => expect(mind.model).toBe('big-llm:14b'));
    await mind.interpret(state, 'Bonjour', state.settlers[0]!);
    expect(lastBody()).toMatchObject({ model: 'big-llm:14b', reasoning_effort: 'high', max_tokens: 900 });
    expect(changes).toEqual(['mid-llm:4b', 'big-llm:14b']);
  });

  it('does without reasoning_effort on servers that refuse it', async () => {
    const mind = await connected();
    const state = createGame(6);
    refuseReasoning = true;
    answer = '{"id":"fire","reply":"Chaud !"}';
    expect((await mind.interpret(state, 'le feu', state.settlers[0]!)).by).toBe('llm');
    const before = bodies.length;
    expect((await mind.interpret(state, 'le feu', state.settlers[0]!)).by).toBe('llm');
    expect(bodies.length).toBe(before + 1); // not asked twice any more
    expect(lastBody().reasoning_effort).toBeUndefined();
    refuseReasoning = false;
  });

  it('lets the creator speak even while a settler is murmuring', async () => {
    const mind = await connected();
    const state = createGame(6);
    answer = '{"id":"forage","reply":"Miam."}';
    const murmur = mind.murmur(state, state.settlers[0]!);
    const intent = await mind.interpret(state, 'Cueillez les baies', state.settlers[1]!);
    expect(intent.by).toBe('llm');
    await murmur;
  });

  it('falls back on instinct when the model talks nonsense', async () => {
    const mind = await connected();
    const state = createGame(6);
    answer = 'Bien sûr ! Voici une recette de crêpes.';
    const intent = await mind.interpret(state, 'Cueillez les baies', state.settlers[0]!);
    expect(intent).toMatchObject({ target: { type: 'skill', id: 'forage' }, by: 'instinct' });
    expect(mind.status).toBe('connected');
  });

  it('falls back on instinct and notices when the server fails', async () => {
    const mind = await connected();
    const state = createGame(6);
    answer = 'ERROR';
    const intent = await mind.interpret(state, 'Allumez un feu', state.settlers[0]!);
    expect(intent.by).toBe('instinct');
    expect(mind.status).toBe('absent');
    expect(await mind.murmur(state, state.settlers[0]!)).toBeNull();
    answer = '{"id":null,"reply":"Oui."}';
    await mind.refresh(); // and comes back on its own
    expect(mind.status).toBe('connected');
  });

  it('lets the model lead once history has begun', async () => {
    const mind = await connected();
    const state = createGame(6);
    answer = '{"name":"Jardins suspendus","desc":"Des terrasses irriguées au-dessus du village.","effect":"food"}';
    const idea = await mind.direction(state);
    expect(idea).toEqual({ name: 'Jardins suspendus', desc: 'Des terrasses irriguées au-dessus du village.', effect: 'food', by: 'llm' });
    expect(lastBody().messages?.[0]?.content).toContain('Personne ne lui trace de route');
    // The same mind chooses at every crossroads, from the first day: a subject within reach, or something of its own.
    answer = '{"kind":"learn","id":"fire","why":"Ils ont froid."}';
    expect(await mind.path(state, ['fire', 'shelter'])).toEqual({ learn: { id: 'fire', why: 'Ils ont froid.' } });
    expect(lastBody().messages?.[1]?.content).toContain('Ce dont rêvent ses membres');
    answer = '{"kind":"custom","name":"Danse du feu","desc":"Ils dansent.","effect":"mood","axis":"culture"}';
    expect(await mind.path(state, [])).toMatchObject({ idea: { name: 'Danse du feu', kind: 'custom', axis: 'culture' } });
    answer = 'aucune idée';
    expect(await mind.direction(state)).toBeNull();
  });

  it('counts what it spends and stops at the daily limit', async () => {
    const mind = await connected();
    const state = createGame(6);
    answer = '{"id":"forage","reply":"Miam !"}';
    mind.book.limit = 50;
    let saved = 0;
    mind.onSpend = () => saved++;
    expect((await mind.interpret(state, 'Mangez les baies', state.settlers[0]!)).by).toBe('llm');
    expect(mind.book.today.fake).toEqual({ requests: 1, input: 40, output: 10, cost: 0 });
    expect(saved).toBe(1);
    mind.book.today.fake!.requests = 50;
    expect(mind.capped).toBe(true);
    const before = bodies.length;
    expect((await mind.interpret(state, 'Mangez les baies', state.settlers[0]!)).by).toBe('instinct');
    expect(await mind.murmur(state, state.settlers[0]!)).toBeNull();
    expect(bodies.length).toBe(before);
    expect(mind.status).toBe('connected');
  });

  it('talks at the sanctuary, and tells an idea from a lesson', async () => {
    const mind = await connected();
    const state = createGame(6);
    answer = '{"id":null,"idea":{"name":"Repas partagé","desc":"Ils mangent ensemble le soir.","effect":"mood"},"reply":"Tous ensemble ? Oui !"}';
    const c = await mind.commune(state, 'Et si vous mangiez tous ensemble ?', state.settlers[0]!, false);
    expect(c).toEqual({ target: null, reply: 'Tous ensemble ? Oui !', idea: { name: 'Repas partagé', desc: 'Ils mangent ensemble le soir.', effect: 'mood', by: 'creator' }, by: 'llm' });
    expect(lastBody().messages?.[1]?.content).toContain('Idée soufflée : non');
    answer = '{"id":"fire","idea":{"name":"X y","desc":"z z","effect":"mood"},"reply":"Chaud !"}';
    expect((await mind.commune(state, 'Faites du feu', state.settlers[0]!, false)).idea).toBeNull();
    answer = '{"id":null,"idea":null,"reply":"Oui ?"}';
    expect((await mind.commune(state, 'Chantez pour fêter la récolte', state.settlers[0]!, true)).idea).toMatchObject({ by: 'creator' });
    answer = '{"name":"Les Veilleurs","desc":"Les étoiles sont leurs aînés."}';
    expect(await mind.belief(state)).toEqual({ name: 'Les Veilleurs', desc: 'Les étoiles sont leurs aînés.' });
    answer = '{"name":"Ceux de la Rive."}';
    expect(await mind.peopleName(state)).toBe('Ceux de la Rive');
    mind.choose('nowhere');
    const alone = await mind.commune(state, 'Chantez et dansez chaque soir', state.settlers[0]!, true);
    expect(alone).toMatchObject({ by: 'instinct', target: null, idea: { effect: 'mood', by: 'creator' } });
    expect(await mind.belief(state)).toBeNull();
  });

  it('tells the model who speaks in the user message, and keeps the system prompt the same for everyone', async () => {
    const mind = await connected();
    const state = createGame(6);
    const [a, b] = state.settlers as [(typeof state.settlers)[number], (typeof state.settlers)[number]];
    a.craft = 'stone';
    remember(state, a, 'Le créateur lui a dit : « Je veille sur vous »');
    const sent = (): { system: string; user: string } => ({ system: lastBody().messages![0]!.content, user: lastBody().messages![1]!.content });
    const expectPortrait = (who: typeof a): void => {
      expect(sent().user).toContain(portrait(state, who));
      expect(sent().system).toContain('laisse son caractère');
      expect(sent().system).not.toContain(who.name);
      expect(sent().system).not.toContain(TRAITS[who.trait].label.toLowerCase());
    };
    answer = '{"id":null,"reply":"Hou ?"}';
    await mind.interpret(state, 'Bonjour', a);
    expectPortrait(a);
    expect(sent().user).toContain('main de pierre');
    expect(sent().user).toContain('Je veille sur vous');
    const system = sent().system;
    await mind.interpret(state, 'Bonjour', b);
    expectPortrait(b);
    expect(sent().system).toBe(system);
    expect(sent().user).not.toContain('Je veille sur vous');
    answer = '{"id":null,"idea":null,"reply":"Hou ?"}';
    await mind.commune(state, 'Bonjour', a, false);
    expectPortrait(a);
    answer = 'Hou !';
    await mind.murmur(state, a);
    expectPortrait(a);
    const murmured = sent().system;
    await mind.murmur(state, b);
    expect(sent().system).toBe(murmured);
  });

  it('lets a settler murmur one clean line, in the way they talk', async () => {
    const mind = await connected();
    const state = village(2);
    answer = '<think>hmm</think>\n« J’aime bien le soleil. »\n(explication inutile)';
    expect(await mind.murmur(state, state.settlers[0]!)).toBe('J’aime bien le soleil.');
    expect(await mind.murmur(state, state.settlers[0]!, true)).toBe('J’aime bien le soleil.');
    expect(lastBody().messages?.[1]?.content).toContain('au sanctuaire');
    // Before they have words, a sentence from the model is not said at all.
    expect(await mind.murmur(createGame(6), state.settlers[0]!)).toBeNull();
  });

  it('asks once for remarks from several settlers, each with their own portrait', async () => {
    const mind = await connected();
    const state = village(5);
    const four = state.settlers.slice(0, 4);
    remember(state, four[2]!, 'A vu la mer pour la première fois');
    answer = `Voici :\n\`\`\`json\n${JSON.stringify(four.map((s, i) => ({ id: s.id, dit: `Réplique numéro ${i}.` })))}\n\`\`\``;
    const before = bodies.length;
    const spent = mind.book.today.fake?.requests ?? 0;
    const lines = await mind.murmurs(state, four, 4);
    expect(bodies.length).toBe(before + 1);
    expect(mind.book.today.fake?.requests).toBe(spent + 1);
    expect(lines).toEqual(four.map((s, i) => ({ settlerId: s.id, text: `Réplique numéro ${i}.` })));
    const { messages, max_tokens } = lastBody();
    for (const s of four) {
      expect(messages![1]!.content).toContain(`Colon n° ${s.id}\n${portrait(state, s)}`);
      expect(messages![0]!.content).not.toContain(s.name);
    }
    expect(messages![1]!.content).not.toContain(state.settlers[4]!.name);
    expect(messages![1]!.content).toContain('A vu la mer');
    expect(messages![1]!.content).toContain('Écris 4 répliques : une par colon.');
    expect(messages![1]!.content).toContain(EFFORTS[0].style);
    expect(messages![0]!.content).toContain('tableau JSON');
    // One request for four remarks costs far less than four requests for one.
    expect(max_tokens).toBe(murmurPlan(EFFORTS[0], 'normal').tokens(4));
    expect(max_tokens).toBeLessThan(4 * Math.round(EFFORTS[0].maxTokens / 2));
    // The system prompt is the same whoever speaks, so a server can keep it cached.
    const system = messages![0]!.content;
    await mind.murmurs(state, state.settlers.slice(3), 2);
    expect(lastBody().messages![0]!.content).toBe(system);
  });

  it('fills a batch in a tiny village with two remarks each', async () => {
    const mind = await connected();
    const state = village(2);
    const [a, b] = state.settlers as [GameState['settlers'][number], GameState['settlers'][number]];
    answer = JSON.stringify([
      { id: a.id, dit: 'Un.' },
      { id: b.id, dit: 'Deux.' },
      { id: a.id, dit: 'Trois.' },
      { id: b.id, dit: 'Quatre.' },
      { id: a.id, dit: 'Cinq.' },
    ]);
    expect((await mind.murmurs(state, [a, b], 4)).map((m) => m.text)).toEqual(['Un.', 'Deux.', 'Trois.', 'Quatre.']);
    expect(lastBody().messages![1]!.content).toContain('Écris 4 répliques en tout : 2 au plus par colon');
  });

  it('gets nothing from a malformed batch, without failing or losing the server', async () => {
    const mind = await connected();
    const state = village(4);
    for (const bad of ['Bien sûr ! Voici une recette de crêpes.', '[{"id": 1, "dit": ', '{"oups": true}', '[]']) {
      answer = bad;
      expect(await mind.murmurs(state, state.settlers, 4)).toEqual([]);
    }
    expect(mind.status).toBe('connected');
    const before = bodies.length;
    expect(await mind.murmurs(state, [], 4)).toEqual([]);
    expect(await mind.murmurs(state, state.settlers, 0)).toEqual([]);
    expect(bodies.length).toBe(before);
  });

  it('holds a batch to the way they talk', async () => {
    const mind = await connected();
    const state = village(3, 0);
    const [a, b, c] = state.settlers.map((s) => s.id) as [number, number, number];
    answer = JSON.stringify([
      { id: a, dit: 'Hou ! *montre le buisson*' },
      { id: b, dit: 'Je crois que les baies sont mûres.' },
      { id: c, dit: 'Baie ! Bon !' },
    ]);
    expect(await mind.murmurs(state, state.settlers, 3)).toEqual([
      { settlerId: a, text: 'Hou ! *montre le buisson*' },
      { settlerId: c, text: 'Baie ! Bon !' },
    ]);
    expect(lastBody().messages![1]!.content).toContain('ils ne parlent pas encore du tout');
  });

  it('stops batches at the daily limit, and sizes them from the talkativeness', async () => {
    const mind = await connected();
    const state = village(6);
    answer = JSON.stringify(state.settlers.map((s, i) => ({ id: s.id, dit: `Phrase ${i}.` })));
    const ask = async (talk: (typeof TALKS)[number]): Promise<number> => {
      mind.book.talk = talk;
      const plan = murmurPlan(mind.effort, talk);
      const lines = await mind.murmurs(state, state.settlers.slice(0, plan.batch), plan.batch);
      expect(lastBody().max_tokens).toBe(plan.tokens(plan.batch));
      return lines.length;
    };
    expect(await ask('quiet')).toBe(3);
    expect(await ask('normal')).toBe(4);
    expect(await ask('chatty')).toBe(6);
    mind.book.limit = 50;
    mind.book.today.fake!.requests = 50;
    const before = bodies.length;
    expect(await mind.murmurs(state, state.settlers, 4)).toEqual([]);
    expect(bodies.length).toBe(before);
    // The player's own words are never held back by the talkativeness, only by the limit.
    mind.book.limit = 0;
    mind.book.talk = 'quiet';
    answer = '{"id":null,"reply":"Oui !"}';
    expect((await mind.interpret(state, 'Bonjour', state.settlers[0]!)).by).toBe('llm');
  });

  it('lets the model choose a building, and tells it where they stand', async () => {
    const mind = await connected();
    const state = createGame(6);
    answer = '{"kind":"building","name":"Tour du guet","desc":"On y voit venir les nuages.","effect":"ideas","building":"observatoire","speciality":null}';
    expect(await mind.direction(state)).toEqual({ kind: 'building', name: 'Tour du guet', desc: 'On y voit venir les nuages.', effect: 'ideas', shape: 'tower', by: 'llm' });
    const system = lastBody().messages?.[0]?.content ?? '';
    for (const word of ['"kind"', 'building', 'custom', 'colony', 'tower', 'garden', 'fishers', 'scholars']) expect(system, word).toContain(word);
    const user = lastBody().messages?.[1]?.content ?? '';
    expect(user).toContain(crossroads(state));
    expect(user).toContain('pas encore possible');
  });

  it('asks once for several annals, and keeps the people’s words for each', async () => {
    const mind = await connected();
    const state = createGame(6);
    state.known.push('writing');
    for (let i = 0; i < 8; i++) chronicle(state, 'invention', `Le peuple a inventé seul : Trouvaille ${i}. Elle sert à tout.`);
    const entries = pendingAnnals(state, CHRONICLE_BATCH);
    expect(entries.length).toBe(CHRONICLE_BATCH);
    answer = JSON.stringify(entries.map((a, i) => ({ id: a.id, texte: `Nous avons trouvé cela ensemble, un soir de pluie, numéro ${i}.` })));
    const before = bodies.length;
    const lines = await mind.annals(state, entries);
    expect(bodies.length).toBe(before + 1);
    expect(lines.map((l) => l.id)).toEqual(entries.map((a) => a.id));
    const body = lastBody();
    expect(body.max_tokens).toBe(annalTokens(mind.effort, CHRONICLE_BATCH));
    expect(body.messages?.[0]?.content).toContain('scribe');
    const user = body.messages?.[1]?.content ?? '';
    for (const a of entries) expect(user).toContain(`Fait n° ${a.id} (An 1, printemps, jour 1) : ${a.fact}`);
    expect(user).not.toContain(state.chronicle[0]!.fact);
    expect(user).toContain('ces 6 faits');
    // Nonsense or a failing server: nothing to keep, nothing thrown.
    answer = 'Voici vos annales !';
    expect(await mind.annals(state, entries)).toEqual([]);
    expect(await mind.annals(state, [])).toEqual([]);
  });

  it('writes the chronicle rarely, in one request, and never past the daily limit', async () => {
    const mind = await connected();
    const state = createGame(6);
    state.known.push('writing');
    const scribe = new Scribe(120);
    const reply = (): void => {
      answer = JSON.stringify(state.chronicle.map((a) => ({ id: a.id, texte: `Nous nous en souvenons encore : ${a.id}.` })));
    };
    // Not before a first while of play.
    for (let i = 0; i < 9; i++) chronicle(state, 'invention', `Le peuple a inventé seul : Trouvaille ${i}.`);
    reply();
    let before = bodies.length;
    expect(scribe.due).toBe(false);
    expect(await scribe.write(state, mind)).toBe(0);
    expect(bodies.length).toBe(before);
    scribe.tick(121);
    expect(scribe.due).toBe(true);
    // One request, the newest entries, all inscribed.
    mind.book.talk = 'normal';
    expect(await scribe.write(state, mind)).toBe(CHRONICLE_BATCH);
    expect(bodies.length).toBe(before + 1);
    expect(state.chronicle.filter((a) => a.text).length).toBe(CHRONICLE_BATCH);
    expect(state.chronicle.at(-1)!.text).toContain('Nous nous en souvenons');
    expect(state.chronicle.at(-1)!.fact).toContain('Trouvaille 8');
    // Then it rests for minutes, however much is left to tell.
    expect(scribe.due).toBe(false);
    scribe.tick(CHRONICLE_EVERY.normal - 1);
    expect(await scribe.write(state, mind)).toBe(0);
    expect(bodies.length).toBe(before + 1);
    scribe.tick(2);
    expect(await scribe.write(state, mind)).toBe(3);
    expect(bodies.length).toBe(before + 2);
    // Nothing pending: nothing is asked, it only looks again a little later.
    scribe.tick(CHRONICLE_EVERY.normal + 1);
    expect(await scribe.write(state, mind)).toBe(0);
    expect(bodies.length).toBe(before + 2);
    expect(scribe.due).toBe(false);
    scribe.tick(31);
    expect(scribe.due).toBe(true);
    // At the limit for the day: the plain facts stay, no request leaves, and no try is counted.
    chronicle(state, 'custom', 'Le village adopte une coutume : la sieste.');
    reply();
    mind.book.limit = 50;
    mind.book.today.fake!.requests = 50;
    before = bodies.length;
    expect(await scribe.write(state, mind)).toBe(0);
    expect(await mind.annals(state, pendingAnnals(state, 6))).toEqual([]);
    expect(bodies.length).toBe(before);
    expect(state.chronicle.at(-1)!.text).toBeUndefined();
    expect(state.chronicle.at(-1)!.tries).toBeUndefined();
    // A discreet village asks even less often than a talkative one.
    expect(CHRONICLE_EVERY.quiet).toBeGreaterThan(CHRONICLE_EVERY.normal);
    expect(CHRONICLE_EVERY.normal).toBeGreaterThan(CHRONICLE_EVERY.chatty);
    expect(CHRONICLE_EVERY.chatty).toBeGreaterThanOrEqual(300);
  });

  it('gives up on an entry the model cannot tell, instead of asking for ever', async () => {
    const mind = await connected();
    const state = createGame(6);
    state.known.push('writing');
    chronicle(state, 'invention', 'Le peuple a inventé seul : le silence.');
    answer = 'rien';
    const scribe = new Scribe(0);
    const before = bodies.length;
    for (let i = 0; i < 5; i++) {
      await scribe.write(state, mind);
      scribe.tick(CHRONICLE_EVERY.chatty + CHRONICLE_EVERY.quiet);
    }
    expect(bodies.length).toBe(before + 2);
    expect(state.chronicle[0]!.text).toBeUndefined();
  });

  it('names several places to come in one request, and nothing when capped', async () => {
    const mind = await connected();
    const state = createGame(6);
    state.known.push('writing');
    state.expedition = { name: '', desc: '', by: 'game', speciality: null };
    const coast = state.realm.sites.find((s) => s.kind === 'coast')!;
    const hills = state.realm.sites.find((s) => s.kind === 'hills')!;
    sendParty(state, 0, { site: coast.id, join: null, bySea: false }, { size: 4, founders: ['Ada'] });
    sendParty(state, 0, { site: hills.id, join: null, bySea: false }, { size: 30 });
    const pending = pendingPlaces(state);
    expect(pending.map((p) => p.key)).toEqual(['expedition', 'party:1', 'party:2']);
    answer = '{"lieux":[{"n":1,"name":"Val-des-Lucioles.","desc":"Un vallon où dansent les lucioles."},{"n":2,"name":"Port-Corail 🐚","desc":"x"},{"n":3,"name":"Port-Corail"},{"n":9,"name":"Nulle-Part"}]}';
    const before = bodies.length;
    const namer = new Namer(0);
    expect(await namer.name(state, mind)).toBe(2);
    // One request for the three places, with the kind of each place in the user message and stable rules in the system prompt.
    expect(bodies.length).toBe(before + 1);
    expect(lastBody().messages?.[0]?.content).toContain('"lieux"');
    const user = lastBody().messages?.[1]?.content ?? '';
    for (const word of ['Lieu n° 1', 'Lieu n° 2', 'Lieu n° 3', 'côte', 'collines']) expect(user, word).toContain(word);
    expect(state.expedition.name).toBe('Val-des-Lucioles');
    expect(state.expedition.by).toBe('llm');
    expect(state.realm.parties[0]!.name).toBe('Port-Corail');
    // The same name twice is refused: the third place keeps waiting for the game's own list.
    expect(state.realm.parties[1]!.name).toBe('');
    // Asked once only, whatever came back.
    namer.tick(600);
    expect(await namer.name(state, mind)).toBe(0);
    expect(bodies.length).toBe(before + 1);
    // Nothing is sent once the day's limit is reached, nor without a model.
    sendParty(state, 0, { site: state.realm.sites.find((s) => s.kind === 'plain')!.id, join: null, bySea: false }, { size: 9 });
    mind.book.limit = 50;
    mind.book.today.fake = { requests: 50, input: 0, output: 0, cost: 0 };
    namer.tick(600);
    expect(await namer.name(state, mind)).toBe(0);
    expect(await mind.placeNames(state, pendingPlaces(state))).toEqual([]);
    expect(bodies.length).toBe(before + 1);
    mind.book.limit = 0;
    answer = 'rien du tout';
    expect(await mind.placeNames(state, pendingPlaces(state))).toEqual([]);
    expect(parsePlaces('[{"nom":"Bois-Chantant"}]', pendingPlaces(state))).toEqual([{ key: 'party:2', name: 'Bois-Chantant', desc: '' }]);
  });

  it('maps the creator’s words about pioneers to a closed kind of place, with or without a model', async () => {
    const mind = await connected();
    const state = createGame(6);
    const speaker = state.settlers[0]!;
    // Before they write there are no pioneers: the words are plain conversation.
    answer = '{"id":null,"idea":null,"pioneers":"coast","reply":"La mer ?"}';
    expect((await mind.commune(state, 'Allez vers la mer', speaker, false)).pioneers).toBe('coast');
    expect(lastBody().messages?.[1]?.content).not.toContain('Pionniers :');
    state.known.push('writing');
    state.expedition = { name: '', desc: '', by: 'game', speciality: null };
    answer = '{"id":null,"idea":null,"pioneers":"les collines","reply":"Là-haut ? Nous irons !"}';
    const c = await mind.commune(state, 'Que les pionniers montent là où la pierre affleure', speaker, false);
    expect(c).toMatchObject({ by: 'llm', target: null, idea: null, pioneers: 'hills' });
    expect(lastBody().messages?.[0]?.content).toContain('"pioneers"');
    expect(lastBody().messages?.[1]?.content).toContain('Pionniers : le peuple en envoie fonder des villages, un départ se prépare.');
    answer = '{"id":null,"idea":null,"pioneers":"bless","reply":"Merci !"}';
    expect((await mind.commune(state, 'Je bénis ceux qui partent', speaker, false)).pioneers).toBe('bless');
    // An unknown place is no place; a lesson stays a lesson.
    answer = '{"id":null,"idea":null,"pioneers":"la lune","reply":"Oh ?"}';
    expect((await mind.commune(state, 'Bonjour vous', speaker, false)).pioneers).toBeUndefined();
    answer = '{"id":"fishing","pioneers":"coast","reply":"Glou !"}';
    expect((await mind.commune(state, 'Pêchez en mer', speaker, false)).pioneers).toBeUndefined();
    // A model that forgot the field: the plain words still count.
    answer = '{"id":null,"idea":null,"reply":"D’accord !"}';
    expect((await mind.commune(state, 'Pionniers, partez vers la grande forêt', speaker, false)).pioneers).toBe('forest');
    mind.choose('nowhere');
    const before = bodies.length;
    expect((await mind.commune(state, 'Pionniers, allez fonder un village sur une île', speaker, false)).pioneers).toBe('island');
    expect((await mind.commune(state, 'Je vous bénis, pionniers, bonne route', speaker, false)).pioneers).toBe('bless');
    expect((await mind.commune(state, 'Comment allez-vous ce matin ?', speaker, false)).pioneers).toBeUndefined();
    expect(bodies.length).toBe(before);
    // The simulation then does the rest, from its closed list.
    const events: GameEvent[] = [];
    expect(applyCommunion(state, { target: null, reply: '', idea: null, pioneers: 'island' }, speaker.id, events)).toBe('steered');
    expect(state.realm.wish).toBe('island');
    state.inspiration = 100;
    expect(applyCommunion(state, { target: null, reply: '', idea: null, pioneers: 'bless' }, speaker.id, events)).toBe('blessed');
    expect(state.expedition.blessed).toBe(true);
    expect(state.inspiration).toBe(100 - BLESS_COST);
    expect(state.chat.some((l) => l.text.includes('vers une île'))).toBe(true);
  });

  it('tells the model the rank, the real population, the realm and the pioneers on the road', () => {
    const state = createGame(6);
    expect(situation(state, EFFORTS[0])).not.toContain('pionniers');
    state.known.push('writing');
    state.rank = 4;
    state.crowd = 1500;
    const plain = state.realm.sites.find((s) => s.kind === 'plain')!;
    addSettlement(state, { site: plain.id, name: 'Val-Fleuri', desc: '', by: 'game', founded: 0, founders: ['Ada', 'Léo'], parent: 0, pop: 320, speciality: 'farmers', overseas: false });
    sendParty(state, 0, { site: state.realm.sites.find((s) => s.kind === 'forest')!.id, join: null, bySea: false }, { size: 12, founders: ['Mia'] });
    const text = situation(state, EFFORTS[3]);
    for (const word of ['un bourg', '1 502 habitants en tout', 'Val-Fleuri', 'un village de 320', 'en route vers la forêt', 'Mia']) expect(text, word).toContain(word);
    const road = crossroads(state);
    expect(road).toContain('Leur rang : bourg');
    expect(road).toContain('Pour devenir une ville');
    expect(road).toContain('puits');
  });
});

describe('usage book', () => {
  it('counts requests per day and keeps totals across days', async () => {
    const { emptyBook, record, spentToday, spentInAll, overLimit, parseBook } = await import('../src/llm/usage');
    const book = emptyBook('2026-01-01');
    record(book, 'claude', { input: 100, output: 20, cost: 0.01 }, '2026-01-01');
    record(book, 'claude', null, '2026-01-01');
    expect(spentToday(book, 'claude', '2026-01-01')).toEqual({ requests: 2, input: 100, output: 20, cost: 0.01 });
    book.limit = 2;
    expect(overLimit(book, 'claude', '2026-01-01')).toBe(true);
    expect(overLimit(book, 'ollama', '2026-01-01')).toBe(false);
    expect(overLimit(book, 'claude', '2026-01-02')).toBe(false);
    record(book, 'claude', { input: 5, output: 5 }, '2026-01-02');
    expect(spentToday(book, 'claude', '2026-01-02').requests).toBe(1);
    expect(spentInAll(book, 'claude').requests).toBe(3);
    const back = parseBook(JSON.stringify({ ...book, limit: 50 }), '2026-01-03');
    expect(back.today).toEqual({});
    expect(back.total.claude?.requests).toBe(3);
    expect(back.limit).toBe(50);
    expect(parseBook('{"limit":7,"total":{"x":{"requests":-4}}}', '2026-01-03')).toMatchObject({ limit: 0, total: { x: { requests: 0 } } });
    expect(parseBook('not json').total).toEqual({});
  });

  it('remembers how talkative the village should be, next to the limit', () => {
    expect(emptyBook().talk).toBe('normal');
    const book = emptyBook('2026-01-01');
    book.limit = 150;
    for (const talk of TALKS) {
      book.talk = talk;
      expect(parseBook(JSON.stringify(book), '2026-01-01')).toMatchObject({ talk, limit: 150 });
    }
    // A book written before the setting existed, or a damaged one, talks normally.
    expect(parseBook('{"limit":50,"total":{}}').talk).toBe('normal');
    expect(parseBook('{"talk":"bruyant"}').talk).toBe('normal');
    expect(parseBook('{"talk":3}').talk).toBe('normal');
  });
});
