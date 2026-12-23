import { AXES, AXIS_DEFS, type AxisId } from '../sim/axes';
import { relations } from '../sim/bonds';
import { activity } from '../sim/daily';
import { civLines } from '../sim/civ';
import { EFFECTS, EFFECT_LABELS, LEVERS, MANNA, SKILLS, leverOf, SKILL_IDS, TOOLS, TOOL_IDS, type EffectKind, type SkillId, type ToolId } from '../sim/catalog';
import type { Communion, Intent, Target } from '../sim/creator';
import { CAUSES } from '../sim/doom';
import { CRAFTS, DREAMS, TRAITS, childrenOf, parentsOf, partnerOf, siblingsOf } from '../sim/people';
import { HISTORY_AGES, MONUMENTS, MONUMENT_SHAPES, SPECIALITIES, SPECIALITY_IDS, annalDate, colonyReady, harbour, monuments } from '../sim/history';
import { DAY_LENGTH, HAPPENINGS, SEASONS, seasonOf, yearNumber } from '../sim/seasons';
import { RANKS, formatPop, missingNeeds, needLabel, population, rankDef, souls, LAST_RANK } from '../sim/ranks';
import { SITES, SITE_KINDS, homeParty, localDaughter, realmLines, steerInstinct, steerable, worldLine, type PendingPlace } from '../sim/realm';
import { ADULT_AGE, dayNumber, isNight, knows, nameRank, voiceLevel, type MindChoice, type MindStage, type TrailIdea, type VoiceLevel } from '../sim/sim';
import { townLine } from '../sim/towns';
import { PLACE_WORDS, WORKSHOPS, WORKSHOP_KINDS, isWorkshop, keptBy } from '../sim/workshops';
import { MAX_OPEN_TRAILS, TRAILS_PER_CROSSROADS, skillName } from '../sim/trails';
import type { Annal, Direction, DirectionKind, GameState, Invention, MonumentShape, Settler, SiteKind, Speciality, Trail } from '../sim/types';
import { emptyBook, overLimit, record, type Talk, type UsageBook } from './usage';
import { chat, detectAll, type Candidate, type Connection, type ModelInfo, type Reasoning } from './client';

// ------------------------------------------------------------- instinct

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, ' ');
}

/** Asking for something to be raised. */
const BUILDING = /\b(bati|constru|edifi|erige|install|amenag|creuse|plante|fabrique|faites? (un|une|des|le|la)\b|fais (un|une|des|le|la)\b|il (vous|te) faut|voulez vous|et si vous)/;

/**
 * Understanding without an LLM: plain keyword matching. The game is not
 * played on it: it only catches the creator's words when the model answers
 * nonsense, or drops while they are being read.
 */
export function instinct(text: string, state?: GameState): Intent {
  const t = normalize(text);
  let best: Target = null;
  let bestScore = 0;
  // What they could learn right now beats what they know or cannot grasp yet:
  // "fais un feu avec du bois" means fire once wood is known.
  const rank = (requires: readonly SkillId[], owned: boolean): number =>
    !state ? 0 : owned ? 0 : requires.every((r) => state.known.includes(r)) ? 2000 : 1000;
  const consider = (target: Target, keywords: readonly string[], bonus: number): void => {
    let score = 0;
    for (const k of keywords) if (t.includes(k)) score += k.length;
    if (score > 0 && score + bonus > bestScore) {
      bestScore = score + bonus;
      best = target;
    }
  };
  for (const id of SKILL_IDS) {
    const def = SKILLS[id];
    consider({ type: 'skill', id }, [...def.keywords, normalize(def.name)], rank(def.requires, !!state?.known.includes(id)));
  }
  // A tool is named more precisely than the skill it relates to: let it win ties.
  for (const id of TOOL_IDS) {
    const def = TOOLS[id];
    consider({ type: 'tool', id }, [...def.keywords, normalize(def.name)], 0.5 + rank(def.requires, !!state?.tools.includes(id)));
  }
  // A place has to be asked for: « le four est froid » is no reason to build another one.
  if (BUILDING.test(t)) {
    for (const id of WORKSHOP_KINDS) {
      const def = WORKSHOPS[id];
      consider({ type: 'place', id }, [...PLACE_WORDS[id], normalize(def.name)], 0.6 + rank(def.requires, !!state?.buildings.some((b) => b.kind === id)));
    }
  }
  consider({ type: 'manna' }, MANNA.keywords, 0.5 + (state ? 2000 : 0));
  return { target: best, reply: '' };
}

// ------------------------------------------------------------------ LLM

/** How much thinking the game grants the settlers at each stage of their civilisation. */
export interface Effort {
  label: string;
  reasoning: Reasoning;
  maxTokens: number;
  temperature: number;
  timeoutMs: number;
  /** Seconds between two spontaneous remarks. */
  murmurEvery: number;
  /** Longest line the style allows, in words: what `style` says, as a number the game can check. */
  lineWords: number;
  /** Output tokens granted for each further line of a batch of remarks. */
  lineTokens: number;
  /** How they speak, given to the model. */
  style: string;
}

export const EFFORTS: readonly [Effort, Effort, Effort, Effort] = [
  {
    label: 'minimal',
    reasoning: 'low',
    maxTokens: 150,
    temperature: 0.9,
    timeoutMs: 45_000,
    murmurEvery: 55,
    lineWords: 6,
    lineTokens: 30,
    style: 'ils parlent à peine, comme de tout petits enfants : mots très simples, 3 à 6 mots.',
  },
  {
    label: 'faible',
    reasoning: 'low',
    maxTokens: 250,
    temperature: 0.8,
    timeoutMs: 60_000,
    murmurEvery: 45,
    lineWords: 10,
    lineTokens: 36,
    style: 'ils parlent simplement : une phrase courte et naïve, 10 mots au plus.',
  },
  {
    label: 'moyen',
    reasoning: 'medium',
    maxTokens: 500,
    temperature: 0.7,
    timeoutMs: 90_000,
    murmurEvery: 35,
    lineWords: 16,
    lineTokens: 50,
    style: 'ils parlent bien : une phrase complète et imagée, 16 mots au plus.',
  },
  {
    label: 'élevé',
    reasoning: 'high',
    maxTokens: 900,
    temperature: 0.7,
    timeoutMs: 120_000,
    murmurEvery: 25,
    lineWords: 24,
    lineTokens: 70,
    style: 'ils sont réfléchis et un peu poètes : une phrase construite, 24 mots au plus.',
  },
];

/**
 * The model for a stage: the lightest one at the awakening, the heaviest one
 * for a full civilisation, spread evenly in between. `avoid` holds the models
 * that proved too slow on this machine.
 */
export function pickModel(models: readonly ModelInfo[], stage: MindStage, avoid: ReadonlySet<string> = new Set()): ModelInfo | null {
  const usable = models.filter((m) => !avoid.has(m.id));
  const pool = usable.length ? usable : models.slice(0, 1);
  return pool[Math.round((stage / 3) * (pool.length - 1))] ?? null;
}

const CATALOGUE = [
  ...SKILL_IDS.map((id) => `- ${id} : ${SKILLS[id].name} — ${SKILLS[id].desc}`),
  // Many of them, and named after what they are: the name is enough, or every request would carry pages.
  `- Outils à leur offrir (identifiant = nom) : ${TOOL_IDS.map((id) => `${id} = ${TOOLS[id].name.toLowerCase()}`).join(' ; ')}.`,
  `- Endroits dont leur souffler l'idée, qu'ils bâtiront eux-mêmes (identifiant = nom) : ${WORKSHOP_KINDS.map((id) => `${id} = ${WORKSHOPS[id].name}`).join(' ; ')}.`,
  '- manna : Manne (miracle) — Faire tomber de la nourriture du ciel quand ils ont faim.',
].join('\n');


// The settler who speaks is described in the user message (see `portrait`); this line never changes.
const PERSON_RULE = `Le message décrit le colon qui parle : son caractère, son métier, sa famille, ses souvenirs. C'est cette personne-là qu'on doit entendre, pas un colon quelconque : laisse son caractère et ce qu'il a vécu colorer ce qu'il exprime, sans jamais réciter sa fiche, et toujours dans la façon de parler indiquée.`;

// Everything that never changes goes first, so a local server can reuse its prompt cache.
const INTERPRET_SYSTEM = `Tu es l'esprit d'un tout petit peuple naissant, mignon, naïf et affectueux, dans un jeu vidéo.
Le joueur est leur créateur bienveillant. Il leur parle pour leur apprendre des choses ou leur faire des cadeaux.
Ta tâche : comprendre ce que le créateur veut transmettre, puis répondre comme l'un des colons.

Ce que le créateur peut transmettre (identifiant : nom — effet) :
${CATALOGUE}

Réponds UNIQUEMENT par un objet JSON, sans aucun texte autour :
{"id": "<identifiant ou null>", "reply": "<réponse du colon>"}

Règles :
- "id" est exactement un identifiant de la liste ci-dessus, ou null si le message n'en désigne aucun (salutation, question, encouragement, autre sujet).
- N'invente jamais d'identifiant. Choisis celui qui correspond au sens du message, même s'il est formulé autrement.
- Le message peut lister des découvertes déjà entrevues, sous les noms qu'ils leur donnent : si le créateur en évoque une, mets l'identifiant de sa capacité.
- "reply" : la réponse du colon en français, tendre et sans emoji, en respectant STRICTEMENT la façon de parler indiquée (s'ils ne parlent pas encore, aucun mot).
- ${PERSON_RULE}`;

const MURMUR_SYSTEM = `Tu joues un colon d'un tout petit peuple naissant dans un jeu vidéo : mignon, naïf, affectueux, curieux de tout.
Écris ce qu'il exprime à voix haute en ce moment, en français, en respectant STRICTEMENT la façon de parler indiquée (s'ils ne parlent pas encore, aucun mot : cris et gestes seulement).
${PERSON_RULE}
Pas de guillemets, pas d'emoji, pas d'explication.`;

/**
 * A batch of remarks: one request speaks for several settlers at once. With a
 * subscription reached through its command-line tool, every request carries
 * thousands of tokens of fixed overhead, so a line each would mostly pay for
 * overhead. The rules never change, so they stay in the system prompt.
 */
const MURMURS_SYSTEM = `Tu joues plusieurs colons d'un tout petit peuple naissant dans un jeu vidéo : mignons, naïfs, affectueux, curieux de tout.
Le message décrit le village, puis quelques colons, chacun avec son numéro, son caractère, son métier, sa famille, ses souvenirs et ce qu'il fait en ce moment.
Écris ce que chacun exprime à voix haute en ce moment, en français, en respectant STRICTEMENT la façon de parler indiquée (s'ils ne parlent pas encore, aucun mot : cris et gestes seulement).
Chaque colon doit s'entendre, lui et pas un colon quelconque : laisse son caractère et ce qu'il a vécu colorer ce qu'il exprime, sans jamais réciter sa fiche. Les répliques seront entendues une par une, à des moments différents : ils ne se répondent pas, et chacun parle d'autre chose.

Réponds UNIQUEMENT par un tableau JSON, sans aucun texte autour, avec une entrée par réplique :
[{"id": <numéro du colon>, "dit": "<ce qu'il exprime>"}]
Pas d'emoji, pas d'explication.`;

/**
 * Before articulate speech, no model may put sentences in their mouths:
 * the record has none, so the game allows none.
 */
const EARLY_VOICES = [
  'ils ne parlent pas encore du tout : uniquement un ou deux cris ou onomatopées et UN seul geste très court (cinq mots au plus) entre astérisques, par exemple « Hou ! *montre le buisson* ». Aucun mot, rien de plus.',
  'ils n’ont qu’un protolangage : un à trois mots isolés, sans verbe conjugué ni grammaire, par exemple « Baie ! Bon ! ». Jamais de phrase.',
] as const;

export function speechStyle(state: GameState, effort: Effort): string {
  const level = voiceLevel(state);
  return level === 0 ? EARLY_VOICES[0] : level === 1 ? EARLY_VOICES[1] : effort.style;
}

/** What the season looks like around them, in a few words: what they see when they look up from their work. */
const SEASON_SIGHTS = {
  spring: 'les arbres sont en fleurs',
  summer: 'il fait chaud, les champs poussent vite',
  autumn: 'les feuilles roussissent, on remplit les réserves',
  winter: 'la neige couvre tout, le rivage est gelé, plus rien ne pousse',
} as const;

/**
 * The village as the model must picture it. Kept compact: it is sent with
 * every request. Lines about things that do not exist yet (ancestors, their
 * own buildings, the daughter village) are simply left out.
 */
/** Where the home settlement stands on the ladder, and what the next step asks for: said to the model so that their choices can lead there. */
export function rankLine(state: GameState): string {
  const def = rankDef(state.rank);
  if (state.rank >= LAST_RANK) return `Leur rang : ${def.name}, le plus haut qui soit.`;
  const next = RANKS[state.rank + 1] as (typeof RANKS)[number];
  const missing = missingNeeds(state).map(needLabel);
  return `Leur rang : ${def.name}. Pour devenir ${next.a}, il faut ${formatPop(next.pop)} habitants${missing.length ? ` et il leur manque encore : ${missing.join(' ; ')}` : ''}.`;
}

export function situation(state: GameState, effort: Effort): string {
  const known = state.known.length ? state.known.map((id) => skillName(state, id)).join(', ') : 'rien encore';
  const worries = state.prayers.length ? state.prayers.map((p) => `« ${p.text} »`).join(' ') : 'aucun';
  const season = seasonOf(state);
  const elders = state.settlers.filter((s) => s.elder).map((s) => s.name);
  const lines = [
    `Jour ${dayNumber(state)}, ${isNight(state) ? 'la nuit' : 'en journée'}. ${rankDef(state.rank).a === 'un campement' ? '' : `Ils forment ${rankDef(state.rank).a}. `}${
      population(state) > state.settlers.length ? `${formatPop(population(state))} habitants en tout ; les ${state.settlers.length} que l'on connaît par leur nom` : `${state.settlers.length} habitants`
    }${
      elders.length ? `, dont ${elders.length > 1 ? 'les anciens' : 'un·e ancien·ne'} aux cheveux blancs : ${elders.slice(0, 4).join(', ')}` : ''
    }.`,
    `Saison : ${SEASONS[season].name.toLowerCase()} de leur an ${yearNumber(state)} (${SEASON_SIGHTS[season]}).`,
  ];
  if (state.happening) {
    const event = HAPPENINGS[state.happening.kind];
    lines.push(`Il se passe quelque chose : ${event.name.toLowerCase()} (« ${event.prayer} »).`);
  }
  lines.push(
    `Réserves : ${Math.floor(state.stock.food)} nourriture, ${Math.floor(state.stock.wood)} bois, ${Math.floor(state.stock.stone)} pierre.`,
    `Ce qu'ils savent déjà : ${known}.`,
    `Le nom qu'ils se donnent : ${state.people ? state.people.name : 'aucun encore'}. Leur croyance : ${state.belief ? `${state.belief.name} (${state.belief.desc})` : 'aucune encore'}.`,
  );
  if (state.ancestors.length) {
    const last = state.ancestors[state.ancestors.length - 1] as { name: string };
    lines.push(
      `Leurs morts, partis paisiblement après une longue vie, reposent sous des pierres fleuries près du sanctuaire : ${state.ancestors.slice(-4).map((a) => a.name).join(', ')}.${
        state.mourning > 0 ? ` Le village pleure encore ${last.name}.` : ''
      }`,
    );
  }
  // The places of every day and the tools, by name only: enough to speak of them, not enough to fill the page.
  const places = state.buildings.flatMap((b) => (isWorkshop(b.kind) && b.progress >= 1 ? [`${WORKSHOPS[b.kind].name}${b.keeperName ? ` (${b.keeperName})` : ''}`] : []));
  if (places.length) lines.push(`Les endroits du village, et qui s'en occupe : ${places.slice(-14).join(', ')}.`);
  if (state.tools.length) lines.push(`Leurs outils : ${state.tools.slice(-12).map((id) => TOOLS[id].name.toLowerCase()).join(', ')}.`);
  const built = monuments(state);
  if (built.length || state.works.length) {
    const standing = built.filter((b) => b.progress >= 1).slice(-5).map((b) => `${b.monument?.name} (${MONUMENTS[b.monument?.shape ?? 'statue'].label.toLowerCase()})`);
    const coming = [...built.filter((b) => b.progress < 1).map((b) => b.monument?.name), ...state.works.map((w) => w.name)];
    lines.push(`Ce qu'ils ont bâti de leur propre chef : ${standing.length ? standing.join(', ') : 'rien encore'}${coming.length ? ` ; en chantier : ${coming.join(', ')}` : ''}.`);
  }
  const c = localDaughter(state);
  if (c) {
    lines.push(
      `Leur village-fille : ${c.name}, ${SPECIALITIES[c.speciality].label}, ${Math.floor(c.pop)} habitants, fondé au jour ${Math.floor(c.founded / DAY_LENGTH) + 1}${
        c.founders.length ? ` par ${c.founders.join(', ')}` : ''
      } ; ${c.overseas ? 'une barque' : 'une caravane'} fait l'aller-retour.`,
    );
  }
  if (state.expedition) {
    lines.push(`Des pionniers se préparent à partir fonder un nouveau village${state.expedition.name ? ` : ${state.expedition.name}` : ''}${state.realm.wish ? `, ${SITES[state.realm.wish].toward} comme le créateur l'a montré` : ''}.`);
  }
  if (state.town) lines.push(townLine(state));
  else lines.push(...realmLines(state));
  lines.push(`Leurs soucis : ${worries}`, `Leur façon de parler : ${speechStyle(state, effort)}`);
  return lines.join('\n');
}

/**
 * Who is speaking, in a few lines for the model: character, craft, close
 * family, memories. It goes in the user message, after everything static.
 */
export function portrait(state: GameState, s: Settler): string {
  const trait = TRAITS[s.trait];
  const names = (list: readonly Settler[]): string => list.map((o) => o.name).join(', ');
  const family: string[] = [];
  const partner = partnerOf(state, s);
  const parents = parentsOf(state, s);
  const children = childrenOf(state, s);
  const siblings = siblingsOf(state, s);
  if (partner) family.push(`en couple avec ${partner.name}`);
  if (children.length) family.push(`ses enfants : ${names(children)}`);
  if (parents.length) family.push(`ses parents : ${parents.map((p) => p.name).join(' et ')}`);
  if (siblings.length) family.push(`sa fratrie : ${names(siblings.slice(0, 4))}`);
  // Outside the family, only those who count: the others are neighbours.
  const TOLD: Partial<Record<string, string>> = { love: 'le cœur battant pour', close: 'inséparable de', friend: 'ami·e de', feud: 'en froid avec', cold: 'évite' };
  const friends = relations(state, s)
    .filter((r) => r.kind in TOLD)
    .slice(0, 4)
    .map((r) => `${TOLD[r.kind]} ${r.other.name}`);
  const keeps = keptBy(state, s);
  return [
    `Le colon qui parle : ${s.name}, ${s.age < ADULT_AGE ? 'encore enfant' : s.elder ? 'parmi les anciens du village : cheveux blancs, ne porte plus de lourdes charges, raconte volontiers le passé aux petits' : 'adulte'}.`,
    `Son caractère : ${trait.label.toLowerCase()}. ${trait.desc}`,
    DREAMS[s.dream] ? `Son aspiration : ${DREAMS[s.dream].label.toLowerCase()}. ${DREAMS[s.dream].desc}${s.fulfilled ? ' Ce rêve s’est réalisé.' : ' Ce rêve n’est pas encore réalisé.'}` : '',
    `Son métier : ${s.craft ? `${CRAFTS[s.craft].title.toLowerCase()}. ${CRAFTS[s.craft].desc}` : s.age < ADULT_AGE ? 'aucun, joue et regarde les grands.' : 'aucun encore, touche à tout.'}`,
    `Sa famille : ${family.length ? family.join(' ; ') : 'pas d’autre famille que le village'}.`,
    friends.length ? `Avec les autres : ${friends.join(' ; ')}.` : '',
    keeps.length ? `Ce dont le village lui laisse le soin : ${keeps.map((k) => `${WORKSHOPS[k].the} (${WORKSHOPS[k].keeps.toLowerCase()})`).join(' ; ')}.` : '',
    `Ses souvenirs : ${s.memory.length ? s.memory.join(' ; ') : 'rien de marquant encore'}.`,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Where their history stands, for the model that chooses what comes next:
 * what they already did of each kind, and what is open to them right now.
 */
export function crossroads(state: GameState): string {
  const list = (items: readonly string[]): string => (items.length ? items.join(', ') : 'rien encore');
  const own = state.customs.map((c) => c.name);
  const shapes = new Set([...monuments(state).map((b) => b.monument?.shape), ...state.works.map((w) => w.shape)]);
  const never = MONUMENT_SHAPES.filter((id) => !shapes.has(id) && id !== 'pier');
  const lines = [
    `Leur âge : ${(HISTORY_AGES[Math.max(0, state.era)] as { name: string }).name}.`,
    knows(state, 'shelter') ? '' : 'Bâtir un édifice : pas encore possible (ils ne savent pas s’abriter), pas de "building".',
    `Ce qu'ils ont déjà inventé seuls : ${list(state.inventions.slice(-12).map((i) => `${i.name} (${EFFECT_LABELS[i.effect]})`))}.`,
    `Leurs coutumes : ${list(own.slice(-8))}.`,
    `Formes d'édifice qu'ils n'ont encore jamais bâties : ${list(never)}.${harbour(state) ? '' : ' Un ponton (pier) leur ouvrirait la mer.'}`,
    state.expedition || homeParty(state)
      ? 'Envoyer des pionniers : un départ est déjà décidé ou en route, pas de "colony".'
      : colonyReady(state)
        ? 'Envoyer des pionniers fonder un nouveau village : possible dès maintenant ("colony"), ils sont assez nombreux et leurs réserves sont pleines.'
        : 'Envoyer des pionniers : pas encore possible (ils ne sont pas assez nombreux, leurs réserves sont trop maigres, ou les derniers viennent de partir), pas de "colony".',
    state.mapped
      ? 'Ils connaissent toute leur île.'
      : `Ils n'ont vu qu'une partie de leur île (${Math.round((100 * state.seen.filter(Boolean).length) / Math.max(1, state.seen.length))} %) : le reste est sous les nuages, et ${state.settlers.filter((s) => s.dream === 'explorer').length} d'entre eux rêvent d'aller voir.`,
    worldLine(state),
    rankLine(state),
    civLines(state),
  ];
  return lines.filter(Boolean).join('\n');
}

/** What a settler is up to and how they feel, for a remark that fits the moment. */
function moment(state: GameState, s: Settler): string {
  return `En ce moment : ${activity(state, s).text}. Faim : ${s.hunger < 30 ? 'a très faim' : 'ça va'}. Humeur : ${
    s.mood > 70 ? 'joyeuse' : s.mood > 45 ? 'tranquille' : 'triste'
  }.${s.cold ? ' A froid.' : ''}${s.sick > 0 ? ' A un rhume : nez qui coule, se repose près du feu.' : ''}`;
}

function isSkill(id: string): id is SkillId {
  return (SKILL_IDS as readonly string[]).includes(id);
}
function isTool(id: string): id is ToolId {
  return (TOOL_IDS as readonly string[]).includes(id);
}

/** One short spoken line out of whatever the model wrote. */
export function cleanLine(raw: string, max = 150): string {
  let line = (raw.split('\n').find((l) => l.trim().length > 0) ?? '').trim();
  line = line.replace(/^["«“\s]+|["»”\s]+$/g, '').replace(/\s+/g, ' ');
  if (line.length > max) line = `${line.slice(0, max - 1).trimEnd()}…`;
  return line;
}

const GESTURE = /\*[^*]*\*/g;
const wordsOf = (text: string): string[] => text.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu) ?? [];

/**
 * A spontaneous line, held to the way they talk right now: the prompt asks
 * for it, this checks it, because a model that slips would hand sentences to
 * people who have no words yet. Null when the line breaks the rule; it is
 * then simply not said.
 */
export function fitVoice(raw: string, level: VoiceLevel, effort: Effort): string | null {
  let line = cleanLine(raw.replace(/\p{Extended_Pictographic}|\uFE0F/gu, ''));
  // One gesture at most, and a short one; a stray asterisk is not a gesture. The prompt asks for five
  // words; real models often write six to eight, and a gesture puts no word in their mouths, so up to
  // eight are let through rather than lose the best part of a line.
  let gesture = '';
  line = line
    .replace(GESTURE, (g) => {
      const n = wordsOf(g).length;
      if (gesture || n < 1 || n > 8) return ' ';
      gesture = g;
      return '\u0000';
    })
    .replace(/\*/g, ' ')
    .replace('\u0000', () => gesture)
    .replace(/\s+/g, ' ')
    .trim();
  const spoken = wordsOf(line.replace(GESTURE, ' '));
  if (level === 0) {
    // Cries only: a couple of short sounds. A longer word, or a fourth one, is already language.
    if (spoken.length > 3 || spoken.some((w) => w.length > 8)) return null;
  } else if (level === 1) {
    if (spoken.length > 3) return null;
  } else if (spoken.length > Math.ceil(effort.lineWords * 1.5)) {
    return null;
  }
  // At least one sound or one gesture must be left.
  return wordsOf(line).length ? line : null;
}

/** One remark of a batch, for the settler it was written for. */
export interface Murmur {
  settlerId: number;
  text: string;
}

const WHO_KEYS = ['id', 'colon', 'numero', 'numéro', 'qui', 'nom', 'name', 'settler', 'fait'] as const;
const SAID_KEYS = ['dit', 'replique', 'réplique', 'ligne', 'line', 'parole', 'texte', 'text', 'say', 'annale'] as const;
const LIST_KEYS = ['repliques', 'répliques', 'lignes', 'lines', 'colons', 'murmures', 'murmurs', 'annales', 'faits'] as const;

/** Every [who, what] pair that can be read out of a parsed answer, whatever shape the model gave it. */
function murmurPairs(value: unknown, order: ReadonlyArray<{ id: number }>, out: Array<[unknown, unknown]> = []): Array<[unknown, unknown]> {
  if (Array.isArray(value)) {
    value.forEach((item, i) => {
      // A bare list of lines follows the order in which the settlers were described.
      if (typeof item === 'string') out.push([order[i]?.id, item]);
      else murmurPairs(item, order, out);
    });
    return out;
  }
  if (!value || typeof value !== 'object') return out;
  const obj = value as Record<string, unknown>;
  const pickKey = (keys: readonly string[]): string | undefined => keys.find((k) => obj[k] !== undefined && obj[k] !== null);
  const who = pickKey(WHO_KEYS);
  const said = pickKey(SAID_KEYS);
  if (who && said) {
    for (const text of Array.isArray(obj[said]) ? (obj[said] as unknown[]) : [obj[said]]) out.push([obj[who], text]);
    return out;
  }
  const list = pickKey(LIST_KEYS);
  if (list && typeof obj[list] === 'object') return murmurPairs(obj[list], order, out);
  // An object keyed by settler: {"12": "Hou !", "Mila": ["Oh !", "Hin ?"]}.
  for (const [key, entry] of Object.entries(obj)) {
    if (typeof entry === 'string') out.push([key, entry]);
    else if (Array.isArray(entry)) for (const text of entry) out.push([key, text]);
    else if (entry && typeof entry === 'object') {
      const inner = entry as Record<string, unknown>;
      const k = SAID_KEYS.find((s) => typeof inner[s] === 'string');
      if (k) out.push([key, inner[k]]);
    }
  }
  return out;
}

function tryJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Every [who, what] pair of a model's answer, however it was written: JSON in
 * prose and fences, cut short, keyed by name, or plain « 12 : … » lines.
 * `order` is what was asked about, for answers that are a bare list.
 */
function readPairs(raw: string, order: ReadonlyArray<{ id: number }>): Array<[unknown, unknown]> {
  const settlers = order;
  const text = raw.replace(/```[a-z]*/gi, ' ');
  const slice = (open: string, close: string): unknown => {
    const start = text.indexOf(open);
    const end = text.lastIndexOf(close);
    return start >= 0 && end > start ? tryJson(text.slice(start, end + 1)) : undefined;
  };
  const first = text.search(/[[{]/);
  let pairs: Array<[unknown, unknown]> = [];
  if (first >= 0) {
    const parsed = text[first] === '[' ? (slice('[', ']') ?? slice('{', '}')) : (slice('{', '}') ?? slice('[', ']'));
    if (parsed !== undefined) pairs = murmurPairs(parsed, settlers);
    // Cut short or badly closed: every complete entry is still good.
    if (!pairs.length) for (const m of text.match(/\{[^{}]*\}/g) ?? []) murmurPairs(tryJson(m), settlers, pairs);
  }
  if (!pairs.length) {
    // No JSON at all: "12 : Hou !" or "Mila — Hou !", one per line.
    for (const row of text.split('\n')) {
      const m = /^[\s\-*•]*(.{1,40}?)\s*(?::|—|–|=>)\s*(\S.*)$/.exec(row);
      if (m) pairs.push([m[1], m[2]]);
    }
  }
  return pairs;
}

/**
 * Reads a batch of remarks. Models wrap JSON in prose and fences, cut it
 * short, key it by name instead of number, or forget it and write "Mila :
 * Hou !" on each line: all of that is read. What cannot be tied to one of the
 * `settlers` asked about, or breaks the way they talk, is left out; nothing
 * usable gives an empty list, never an error.
 */
export function parseMurmurs(raw: string, settlers: readonly Settler[], level: VoiceLevel, effort: Effort, max = settlers.length, each = 1): Murmur[] {
  const pairs = readPairs(raw, settlers);
  const byName = new Map(settlers.map((s) => [normalize(s.name).trim(), s]));
  const resolve = (who: unknown): Settler | undefined => {
    if (typeof who === 'number') return settlers.find((s) => s.id === who);
    if (typeof who !== 'string') return undefined;
    const key = normalize(who).replace(/["«»“”]/g, '').trim();
    const named = byName.get(key);
    if (named) return named;
    const digits = /\d+/.exec(key);
    if (digits) return settlers.find((s) => s.id === Number(digits[0]));
    return settlers.find((s) => key.split(/[^\p{L}\p{N}]+/u).includes(normalize(s.name).trim()));
  };
  const out: Murmur[] = [];
  const count = new Map<number, number>();
  for (const [who, said] of pairs) {
    if (out.length >= max) break;
    const settler = resolve(who);
    if (!settler || typeof said !== 'string') continue;
    const line = fitVoice(said, level, effort);
    if (!line || line.length < 2 || out.some((o) => o.text === line)) continue;
    const n = count.get(settler.id) ?? 0;
    if (n >= each) continue;
    count.set(settler.id, n + 1);
    out.push({ settlerId: settler.id, text: line });
  }
  return out;
}

/** What each level of talkativeness means, as multiples of the stage's own rhythm (`Effort.murmurEvery`). */
export const TALKING: Record<Talk, { label: string; batch: number; gap: number; every: number }> = {
  // Rare: three remarks close together, then a long silence.
  quiet: { label: 'Discret', batch: 3, gap: 1, every: 12 },
  // The rhythm of the stage, one request for four remarks.
  normal: { label: 'Normal', batch: 4, gap: 1, every: 4 },
  chatty: { label: 'Bavard', batch: 6, gap: 0.6, every: 3.6 },
};

export interface MurmurPlan {
  /** Remarks asked for in one request. */
  batch: number;
  /** Seconds between two remarks heard in the village. */
  gap: number;
  /** Seconds between two requests. */
  every: number;
  /** Seconds between two remarks addressed to the creator while they are at the sanctuary (one request each). */
  sanctuary: number;
  /** Output tokens granted to a batch of `n` remarks. */
  tokens(n: number): number;
}

/** When to ask for spontaneous remarks and how many, from the civilisation's stage and the player's setting. */
export function murmurPlan(effort: Effort, talk: Talk): MurmurPlan {
  const t = TALKING[talk];
  const every = Math.round(effort.murmurEvery * t.every);
  return {
    batch: t.batch,
    gap: Math.round(effort.murmurEvery * t.gap),
    every,
    sanctuary: Math.round(every / 2),
    // The first line keeps the budget of a lone remark (it covers the model's thinking), each further one adds its own length.
    tokens: (n) => Math.round(effort.maxTokens / 2) + Math.max(0, n - 1) * effort.lineTokens,
  };
}

/**
 * Reads the model's answer. Returns null when no intent can be trusted, in
 * which case the caller falls back on instinct.
 */
export function parseIntent(raw: string): Intent | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  let id: unknown;
  let reply: unknown;
  if (start >= 0 && end > start) {
    try {
      const obj = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
      id = obj.id;
      reply = obj.reply;
    } catch {
      // Not valid JSON: try to salvage the two fields below.
    }
  }
  if (id === undefined && reply === undefined) {
    const idMatch = /"id"\s*:\s*(?:"([^"]*)"|null)/.exec(raw);
    const replyMatch = /"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(raw);
    if (!idMatch && !replyMatch) return null;
    id = idMatch?.[1] ?? null;
    reply = replyMatch?.[1];
  }
  const text = typeof reply === 'string' ? cleanLine(reply) : '';
  const key = typeof id === 'string' ? id.trim().toLowerCase() : '';
  let target: Target = null;
  if (isSkill(key)) target = { type: 'skill', id: key };
  else if (isTool(key)) target = { type: 'tool', id: key };
  else if (isWorkshop(key)) target = { type: 'place', id: key };
  else if (key === 'manna') target = { type: 'manna' };
  else if (key && key !== 'null' && key !== 'none') return null; // an invented identifier
  return { target, reply: text };
}

const RESEARCH_SYSTEM = `Tu es l'esprit collectif d'un petit peuple des premiers âges, dans un jeu de civilisation. Personne ne lui dicte ce qu'il doit chercher : c'est lui qui décide. Toi, donc.

Le message décrit leur situation (faim, froid, réserves, humeur, saison, ce qu'ils savent), puis donne la liste de ce qu'ils sont en mesure de trouver maintenant. Choisis dans cette liste ce qui leur est le plus utile tout de suite : ce qui répond à leur souci du moment, ou ce qui ouvre le plus de portes pour la suite. Ne choisis rien hors de la liste.

Réponds UNIQUEMENT par un objet JSON, sans aucun texte autour :
{"id": "<un identifiant de la liste>", "why": "<une phrase de 15 mots au plus, à la troisième personne (« Ils… »), qui dit pourquoi>"}`;

/** Reads the subject a model chose; null unless it is one of the options offered. */
export function parseResearch(raw: string, options: readonly SkillId[]): { id: SkillId; why: string } | null {
  const obj = readObject(raw);
  const wanted = typeof obj?.id === 'string' ? normalize(obj.id).trim().replace(/[\s-]+/g, '_') : '';
  const id = options.find((o) => o === wanted) ?? options.find((o) => normalize(SKILLS[o].name) === normalize(String(obj?.id ?? '')).trim());
  if (!obj || !id) return null;
  return { id, why: typeof obj.why === 'string' ? cleanLine(obj.why, 140) : '' };
}

const DIRECTION_SYSTEM = `Tu es l'esprit collectif d'un petit peuple dans un jeu de civilisation. Personne ne lui trace de route : ni le jeu, ni l'histoire réelle. Dès son premier jour, c'est lui qui choisit ce qu'il devient. Toi, donc.

Décide la prochaine chose que ce peuple va entreprendre. Tu es entièrement libre : il peut devenir un peuple de chanteurs, de bâtisseurs, de mystiques, de marchands ou de navigateurs, suivre notre histoire ou s'en écarter franchement, se passionner pour un seul domaine. Sers-toi de ce qu'il est : sa situation, ses soucis, sa croyance, ce dont rêvent ses membres, ce qu'il a déjà fait. Ne répète rien de déjà acquis. Une seule limite : il doit survivre. La faim, le froid et les malheurs peuvent le faire disparaître, et les leçons des peuples disparus avant lui, quand le message en donne, valent d'être écoutées.

Cinq genres de voie, à indiquer dans "kind" :
- "discover" : chercher une découverte. C'est toi qui fais pousser l'arbre de leurs savoirs, sans plan prédéfini : chaque partie doit avoir le sien. Leurs capacités se rangent en leviers (se nourrir, se chauffer, s'abriter, parler, croire…) qu'on monte palier par palier ; le message dit où en est chaque levier, liste les capacités atteignables maintenant (identifiant : ce que cela change concrètement) et les découvertes qu'ils ont déjà entrevues. Aucun ordre n'est imposé et toutes coûtent le même effort à un moment donné : l'ordre est ta stratégie, et ses conséquences sont réelles (un peuple sans feu a froid et ne grandit pas, un peuple sans nourriture meurt). Personne ne choisira à ta place : sans réponse utilisable de ta part, ils n'avancent pas. Imagine dans "trails" jusqu'à ${TRAILS_PER_CROSSROADS} découvertes nouvelles, telles qu'ELLES leur viendraient, d'après leur île, leurs gestes et leurs soucis : un nom bien à eux, imagé, jamais le nom savant ou historique de la chose ; une phrase qui dit ce que c'est ; un emoji ; la capacité qu'elle leur donne dans "capacity" (un identifiant de la liste, une seule découverte par capacité, jamais une capacité déjà entrevue), ou "none" pour une invention qui ne donne qu'un effet ("effect" et "axis" sont alors à remplir) ; dans "requires", les noms exacts de ce qu'ils ont déjà acquis et sur quoi elle repose. Puis indique dans "choose" le nom de celle qu'ils cherchent maintenant, nouvelle ou déjà entrevue, et dans "why" pourquoi, en une phrase de 15 mots au plus à la troisième personne (« Ils… »). Quand ils souffrent (faim, froid), cherche d'abord ce qui les soulage. "trails" peut rester vide si une découverte entrevue leur convient.
- "invention" : une technique, une science, un art ou une idée bien à lui, à entreprendre tout de suite.
- "custom" : une coutume ou une institution (fête, conseil, loi, rite, usage…) : plus vite adoptée, d'effet plus léger.
- "building" : un édifice ou un monument qu'il bâtit de ses mains, en bois et en pierre. Seulement s'il sait déjà s'abriter. Indique sa forme dans "building", parmi :
${MONUMENT_SHAPES.map((id) => `  - ${id} : ${MONUMENTS[id].hint}`).join('\n')}
- "colony" : fonder un autre village ailleurs. Seulement si le message dit que c'est possible. "name" est alors le nom de ce village, et "speciality" ce dont il vivra, parmi :
${SPECIALITY_IDS.map((id) => `  - ${id} : ${SPECIALITIES[id].label}`).join('\n')}

Réponds UNIQUEMENT par un objet JSON, sans aucun texte autour. Pour une découverte :
{"kind": "discover", "trails": [{"name": "<nom, 4 mots au plus>", "desc": "<une phrase de 20 mots au plus>", "emoji": "<un emoji>", "capacity": "<un identifiant de capacité, ou none>", "effect": "<pour none seulement>", "axis": "<pour none seulement>", "requires": ["<nom exact d'un savoir déjà acquis>"]}], "choose": "<nom d'une découverte, nouvelle ou entrevue>", "why": "<pourquoi>"}
Pour tout le reste :
{"kind": "<invention, custom, building ou colony>", "name": "<nom, 4 mots au plus>", "desc": "<une phrase de 20 mots au plus : ce que c'est>", "effect": "<un identifiant d'effet>", "building": "<une forme, pour un édifice seulement>", "speciality": "<pour un village seulement>", "axis": "<un axe>", "requires": ["<nom exact d'un savoir déjà acquis>"]}

"requires" relie cette nouvelle idée aux savoirs et œuvres déjà acquis qui la rendent possible. Choisis librement ses fondations dans le message, même dans plusieurs domaines. Utilise leurs noms exacts, jamais de savoir futur ni le nom de cette idée. Une idée indépendante peut avoir une liste vide. Cet arbre grandit à chacune de tes décisions, sans plan prédéfini.

"effect" dit ce que cela change dans le jeu, à choisir parmi :
${EFFECTS.map((e) => `- ${e} : ${EFFECT_LABELS[e]}`).join('\n')}

"axis" dit de quel domaine de sa civilisation cela relève (sauf pour "colony"). Aucun équilibre n'est demandé entre eux. À choisir parmi :
${AXES.map((a) => `- ${a} : ${AXIS_DEFS[a].name}. ${AXIS_DEFS[a].desc}`).join('\n')}`;

/** What the people decided at a crossroads: a subject of the catalogue, or something of their own. */
export type PathChoice = MindChoice;

/** Reads a model's choice of path. Null when it names neither a subject on offer nor anything that can be undertaken. */
export function parsePath(raw: string, options: readonly SkillId[], open: readonly Trail[] = []): PathChoice | null {
  const obj = readObject(raw);
  if (!obj) return null;
  const kind = typeof obj.kind === 'string' ? normalize(obj.kind) : '';
  const listed = firstOf(obj, ['trails', 'decouvertes', 'découvertes', 'pistes']);
  if (/discover|decouv|piste/.test(kind) || Array.isArray(listed)) {
    const trails = (Array.isArray(listed) ? listed : []).flatMap((t) => (t && typeof t === 'object' ? readTrail(t as Record<string, unknown>, options) : [])).slice(0, TRAILS_PER_CROSSROADS);
    const chosen = firstOf(obj, ['choose', 'choice', 'choix', 'name', 'id']);
    const wanted = typeof chosen === 'string' ? normalize(chosen).trim() : '';
    // A model that forgot to choose meant the first discovery it imagined.
    const choose = [...trails, ...open].find((t) => normalize(t.name).trim() === wanted)?.name ?? trails[0]?.name ?? '';
    if (!choose) return null;
    return { discover: { trails, choose, why: typeof obj.why === 'string' ? cleanLine(obj.why, 140) : '' } };
  }
  const learning = /learn|apprendre|savoir|cherch/.test(kind) || (typeof obj.id === 'string' && typeof obj.name !== 'string');
  if (learning) {
    const learn = parseResearch(raw, options);
    return learn ? { learn } : null;
  }
  const idea = parseDirection(raw);
  return idea ? { idea } : null;
}

/** One discovery as the model imagined it; the simulation checks it again (`addTrails`). */
function readTrail(obj: Record<string, unknown>, options: readonly SkillId[]): TrailIdea[] {
  const name = typeof obj.name === 'string' ? cleanLine(obj.name, 40).replace(/[.!…]+$/, '') : '';
  const desc = typeof obj.desc === 'string' ? cleanLine(obj.desc, 160) : '';
  if (name.length < 2 || desc.length < 2) return [];
  const asked = firstOf(obj, ['capacity', 'capacite', 'capacité', 'skill', 'id']);
  const wanted = typeof asked === 'string' ? normalize(asked).trim().replace(/[\s-]+/g, '_') : '';
  const skill = options.find((o) => o === wanted) ?? options.find((o) => normalize(SKILLS[o].name).replace(/[\s-]+/g, '_') === wanted) ?? null;
  // A capacity the model made up (not on offer) is no capacity: the discovery would claim what the game cannot give.
  if (wanted && !/^(none|aucune?|null|rien)$/.test(wanted) && !skill) return [];
  const trail: TrailIdea = { name, desc, skill };
  if (typeof obj.emoji === 'string') trail.emoji = obj.emoji;
  if (typeof obj.effect === 'string') trail.effect = obj.effect.trim().toLowerCase();
  const axis = closest(firstOf(obj, ['axis', 'axe']), AXIS_WORDS);
  if (axis) trail.axis = axis;
  if (Array.isArray(obj.requires)) trail.requires = obj.requires.filter((v): v is string => typeof v === 'string').map((v) => cleanLine(v, 40));
  return [trail];
}

/** Where each lever of their life stands, for the model that chooses. */
export function leversLine(state: GameState): string {
  const rows = LEVERS.map((l) => {
    const done = l.steps.filter((id) => state.known.includes(id)).length;
    return `${l.name} ${done}/${l.steps.length}`;
  });
  return `Leurs leviers (paliers atteints) : ${rows.join(' ; ')}.`;
}

/** The discoveries they glimpsed and have not made yet, for the model that chooses or hears the creator. */
export function trailsLine(state: GameState): string {
  const open = state.trails.open;
  if (!open.length) return 'Découvertes déjà entrevues : aucune.';
  const full = open.length >= MAX_OPEN_TRAILS ? ' (assez de pistes : choisis l’une d’elles plutôt que d’en imaginer)' : '';
  return `Découvertes déjà entrevues${full} :\n${open.map((t) => `- « ${t.name} » ${t.emoji} (${t.skill ? `capacité ${t.skill}` : 'invention'}) : ${t.desc}`).join('\n')}`;
}

/** What the settlers long for, counted: the mind that leads them should know who they are. */
export function dreamsLine(state: GameState): string {
  const count = new Map<string, number>();
  for (const s of state.settlers) count.set(DREAMS[s.dream].label.toLowerCase(), (count.get(DREAMS[s.dream].label.toLowerCase()) ?? 0) + 1);
  const parts = [...count].sort((a, b) => b[1] - a[1]).map(([label, n]) => `${n} ${label.replace('rêve', n > 1 ? 'rêvent' : 'rêve')}`);
  return `Ce dont rêvent ses membres : ${parts.join(', ')}.`;
}

const EPITAPH_SYSTEM = `Tu es la mémoire d'un petit peuple qui vient de s'éteindre, dans un jeu de civilisation. Il ne reste plus personne. Le message raconte sa vie et sa fin.

Écris ses derniers mots, puis la leçon que le prochain peuple devra retenir pour ne pas finir de la même façon. La leçon doit être concrète et utile : ce qu'il fallait apprendre ou faire plus tôt, ce qu'il ne fallait pas négliger.

Réponds UNIQUEMENT par un objet JSON, sans aucun texte autour :
{"epitaph": "<une phrase de 25 mots au plus, à la première personne du pluriel>", "lesson": "<une phrase de 30 mots au plus, à l'impératif, adressée au prochain peuple>"}`;

/** Reads the last words of a people; null when there is nothing usable. */
export function parseEpitaph(raw: string): { epitaph: string; lesson: string } | null {
  const obj = readObject(raw);
  const epitaph = typeof obj?.epitaph === 'string' ? cleanLine(obj.epitaph, 240) : '';
  const lesson = typeof obj?.lesson === 'string' ? cleanLine(obj.lesson, 300) : '';
  return epitaph || lesson ? { epitaph, lesson } : null;
}

function readObject(raw: string): Record<string, unknown> | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const obj: unknown = JSON.parse(raw.slice(start, end + 1));
    return obj && typeof obj === 'object' ? (obj as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Words a model may use for each closed choice, besides the identifier itself: matched without accents nor case. */
const KIND_WORDS: Record<DirectionKind, readonly string[]> = {
  invention: ['invention', 'technique', 'science', 'decouverte', 'savoir'],
  building: ['building', 'batiment', 'edifice', 'monument', 'construction', 'ouvrage'],
  custom: ['custom', 'coutume', 'institution', 'tradition', 'usage', 'rite'],
  colony: ['colony', 'colonie', 'village', 'fondation'],
};
const SHAPE_WORDS: Record<MonumentShape, readonly string[]> = {
  tower: ['tower', 'tour', 'observatoire', 'phare', 'beffroi'],
  market: ['market', 'marche', 'etal', 'comptoir', 'auberge'],
  forge: ['forge', 'atelier', 'workshop', 'four', 'moulin'],
  hall: ['hall', 'halle', 'maison commune', 'palais', 'entrepot'],
  library: ['library', 'bibliotheque', 'archive', 'ecole', 'tablette'],
  well: ['well', 'puits', 'fontaine', 'canal', 'citerne', 'bains'],
  pier: ['pier', 'ponton', 'port', 'quai', 'harbour', 'harbor'],
  statue: ['statue', 'stele', 'obelisque', 'memorial', 'monument'],
  garden: ['garden', 'jardin', 'verger', 'parc', 'potager'],
};
const AXIS_WORDS: Record<AxisId, readonly string[]> = {
  religion: ['religion', 'croyance', 'culte', 'rite', 'sacre'],
  politics: ['politics', 'politique', 'pouvoir', 'gouvern'],
  demography: ['demography', 'demographie', 'population', 'peuplement'],
  technology: ['technology', 'technique', 'technologie', 'outil'],
  science: ['science', 'savoir', 'mathemati', 'astronom'],
  economy: ['economy', 'economie', 'commerce', 'echange'],
  culture: ['culture', 'art', 'lettres', 'litterature'],
  society: ['society', 'societe', 'droit', 'education', 'enseignement', 'sante'],
};
const SPECIALITY_WORDS: Record<Speciality, readonly string[]> = {
  fishers: ['fishers', 'peche', 'pecheur', 'poisson'],
  farmers: ['farmers', 'moisson', 'champ', 'laboureur', 'paysan', 'agricult'],
  woodcutters: ['woodcutters', 'bois', 'bucheron', 'foret'],
  quarriers: ['quarriers', 'carriere', 'pierre'],
  artisans: ['artisans', 'artisan', 'potier'],
  scholars: ['scholars', 'tablette', 'lettre', 'scribe', 'savant'],
};

/** The member of a closed list a model meant: its identifier, or else one of the words it goes by. Undefined when none. */
function closest<T extends string>(value: unknown, table: Record<T, readonly string[]>): T | undefined {
  if (typeof value !== 'string') return undefined;
  const text = normalize(value).trim();
  if (!text) return undefined;
  const ids = Object.keys(table) as T[];
  return ids.find((id) => id === text) ?? ids.find((id) => table[id].some((w) => text.includes(w)));
}

const firstOf = (obj: Record<string, unknown>, keys: readonly string[]): unknown => keys.map((k) => obj[k]).find((v) => v !== undefined && v !== null && v !== '');

/**
 * Reads a direction chosen by the model; null when it cannot be used. A plain
 * invention comes back exactly as before; a building, a custom or a colony
 * carry their kind, and what was understood of their shape or speciality. The
 * simulation checks all of it again (`planDirection`).
 */
export function parseDirection(raw: string): Direction | null {
  const obj = readObject(raw);
  const idea: Direction | null = obj ? readIdea(obj, 'llm') : null;
  if (!obj || !idea) return null;
  if (Array.isArray(obj.requires)) idea.requires = [...new Set(obj.requires.filter((v): v is string => typeof v === 'string').map((v) => cleanLine(v, 40)).filter(Boolean))];
  const axis = closest(firstOf(obj, ['axis', 'axe']), AXIS_WORDS);
  if (axis) idea.axis = axis;
  const shape = closest(firstOf(obj, ['building', 'shape', 'forme', 'batiment', 'bâtiment', 'archetype']), SHAPE_WORDS);
  // A model that gives a shape and no kind meant a building.
  const kind = closest(firstOf(obj, ['kind', 'type', 'genre']), KIND_WORDS) ?? (shape ? 'building' : undefined);
  if (!kind || kind === 'invention') return idea;
  idea.kind = kind;
  if (kind === 'building' && shape) idea.shape = shape;
  const speciality = closest(firstOf(obj, ['speciality', 'specialty', 'specialite', 'spécialité']), SPECIALITY_WORDS);
  if (kind === 'colony' && speciality) idea.speciality = speciality;
  return idea;
}

/** The scribe: one request tells several facts of the chronicle in the people's own voice. The rules never change, so they stay in the system prompt. */
const ANNALS_SYSTEM = `Tu es le scribe d'un petit peuple dans un jeu de civilisation. Depuis qu'il sait écrire, ce peuple tient ses annales.
Le message décrit le peuple, puis donne quelques faits numérotés et datés, tels que le jeu les a notés.
Réécris chaque fait comme une courte annale dans la voix de ce peuple : à la première personne du pluriel (« nous »), simple, tendre, un peu solennelle, à la manière d'une vieille chronique. Reste fidèle au fait : n'invente ni nom, ni chiffre, ni événement. 30 mots au plus par annale, sans la date (elle est affichée à part).

Réponds UNIQUEMENT par un tableau JSON, sans aucun texte autour, avec une entrée par fait :
[{"id": <numéro du fait>, "texte": "<l'annale>"}]
Pas d'emoji, pas d'explication.`;

/** How often the chronicle may be rewritten (seconds between two requests) for each level of talkativeness, and how many entries go in one request. */
export const CHRONICLE_EVERY: Record<Talk, number> = { quiet: 1200, normal: 600, chatty: 360 };
export const CHRONICLE_BATCH = 6;
/** Output tokens granted to a rewriting of `n` entries: the model's thinking, then about thirty words each. */
export const annalTokens = (effort: Effort, n: number): number => Math.round(effort.maxTokens / 2) + n * 80;

/**
 * Reads the annals a model wrote for `entries`. As tolerant as for remarks;
 * what cannot be tied to one of the entries asked about is left out.
 */
export function parseAnnals(raw: string, entries: readonly Annal[]): Array<{ id: number; text: string }> {
  const out: Array<{ id: number; text: string }> = [];
  for (const [who, said] of readPairs(raw, entries)) {
    if (typeof said !== 'string') continue;
    const digits = typeof who === 'number' ? who : typeof who === 'string' ? Number(/\d+/.exec(who)?.[0] ?? NaN) : NaN;
    const entry = entries.find((a) => a.id === digits);
    if (!entry || out.some((o) => o.id === entry.id)) continue;
    const text = cleanLine(said.replace(/\p{Extended_Pictographic}|️/gu, ''), 240);
    if (text.length >= 8) out.push({ id: entry.id, text });
  }
  return out;
}

function readIdea(obj: Record<string, unknown>, by: Invention['by']): Invention | null {
  if (typeof obj.name !== 'string' || typeof obj.desc !== 'string') return null;
  const name = cleanLine(obj.name, 40).replace(/[.!…]+$/, '');
  const desc = cleanLine(obj.desc, 160);
  if (name.length < 2 || desc.length < 2) return null;
  const wanted = typeof obj.effect === 'string' ? obj.effect.trim().toLowerCase() : '';
  // A model that names no known effect still chose a direction: it counts as new ideas.
  const effect: EffectKind = (EFFECTS as readonly string[]).includes(wanted) ? (wanted as EffectKind) : 'ideas';
  return { name, desc, effect, by };
}

const SANCTUARY_SYSTEM = `Tu es l'esprit d'un petit peuple naissant, mignon, naïf et affectueux, dans un jeu vidéo.
Au sanctuaire, l'un d'eux converse avec son créateur bienveillant (le joueur). C'est une vraie conversation : réponds à ce qu'il dit, donne des nouvelles du village, confie un souci ou pose parfois une question, selon leur croyance et leur façon de voir le monde.

Trois choses peuvent se passer :
1. Le créateur transmet un savoir, un outil ou un miracle de cette liste (identifiant : nom — effet) : mets son identifiant dans "id".
${CATALOGUE}
2. Le créateur les incite à quelque chose ou leur souffle une idée qui n'est PAS dans la liste (une coutume, une habitude, une façon de faire, une fête, une règle…) et que le peuple pourrait adopter : décris-la dans "idea".
3. Le créateur parle des pionniers (ceux qui partent fonder un village ailleurs), si le message dit que le peuple en envoie : s'il dit OÙ aller, mets dans "pioneers" le lieu parmi ${SITE_KINDS.map((k) => `${k} (${SITES[k].label})`).join(', ')} ; s'il les bénit ou leur souhaite bonne route, mets "bless". Sinon "pioneers" vaut null.
4. Simple conversation : "id", "idea" et "pioneers" valent null.

Réponds UNIQUEMENT par un objet JSON, sans aucun texte autour :
{"id": "<identifiant ou null>", "idea": null ou {"name": "<nom, 4 mots au plus>", "desc": "<une phrase de 20 mots au plus>", "effect": "<un identifiant d'effet>"}, "pioneers": "<un lieu, bless ou null>", "reply": "<réponse du colon>"}

"effect" dit ce que l'idée change dans le jeu, à choisir parmi :
${EFFECTS.map((e) => `- ${e} : ${EFFECT_LABELS[e]}`).join('\n')}

Règles :
- N'invente jamais d'identifiant pour "id". Jamais "id" et "idea" à la fois.
- Le message peut lister des découvertes déjà entrevues, sous les noms qu'ils leur donnent : si le créateur transmet l'une d'elles, mets l'identifiant de sa capacité dans "id" (une découverte « invention » est une "idea").
- Si le message indique « idée soufflée : oui », le créateur veut expressément semer une idée : remplis "idea" (sauf si c'est exactement un savoir de la liste).
- "reply" : la réponse du colon en français, tendre et sans emoji, en respectant STRICTEMENT la façon de parler indiquée.
- ${PERSON_RULE}`;

/** Reads what the model made of words spoken at the sanctuary; null when it cannot be trusted. */
export function parseCommunion(raw: string): Communion | null {
  const intent = parseIntent(raw);
  if (!intent) return null;
  const obj = readObject(raw);
  const idea = obj && obj.idea && typeof obj.idea === 'object' ? readIdea(obj.idea as Record<string, unknown>, 'creator') : null;
  const communion: Communion = { ...intent, idea: intent.target ? null : idea };
  // Where the pioneers should go is one of the closed kinds of place, whatever word the model used for it.
  const pioneers = obj ? closest(firstOf(obj, ['pioneers', 'pionniers', 'pioneer', 'vers', 'toward', 'lieu']), PIONEER_WORDS) : undefined;
  if (pioneers && !communion.target && !communion.idea) communion.pioneers = pioneers;
  return communion;
}

const PIONEER_WORDS: Record<SiteKind | 'bless', readonly string[]> = {
  ...(Object.fromEntries(SITE_KINDS.map((k) => [k, SITES[k].words])) as Record<SiteKind, readonly string[]>),
  bless: ['bless', 'beni', 'benediction', 'bonne route'],
};

const PIONEER_TALK = /pionni|partez|partir|allez|aller |fondez|fonder|installez|voyage|expedition|cap sur|dirigez|colon/;

/**
 * Without an LLM: what the creator's words say about the pioneers, by
 * keywords. Only heard when they speak of leaving or of pioneers, so that
 * « apprenez à pêcher en mer » still teaches fishing.
 */
export function pioneersFromText(text: string, state: GameState): SiteKind | 'bless' | null {
  if (!steerable(state)) return null;
  const t = normalize(text);
  if (!PIONEER_TALK.test(t)) return null;
  if (/beni|benis|benediction|bonne route/.test(t)) return 'bless';
  return steerInstinct(text);
}

const PLACES_SYSTEM = `Tu es l'esprit d'un petit peuple dans un jeu de civilisation. Des pionniers partent fonder de nouveaux villages : trouve le nom que chaque groupe donne au lieu où il s'installe, d'après le paysage, ce dont le village vivra, et la façon de nommer de ce peuple.

Réponds UNIQUEMENT par un objet JSON, sans aucun texte autour :
{"lieux": [{"n": <numéro du lieu>, "name": "<nom du village, 3 mots au plus>", "desc": "<une phrase de 15 mots au plus : ce qu'on y trouve>"}]}

Un nom par lieu demandé, tous différents, en français, sans emoji, jamais un nom déjà pris.`;

/** Reads the names a model found for the places asked about; whatever cannot be tied to one of them is left out. */
export function parsePlaces(raw: string, places: readonly PendingPlace[]): Array<{ key: string; name: string; desc: string }> {
  const out: Array<{ key: string; name: string; desc: string }> = [];
  const root = tryJson(raw);
  const list: unknown = Array.isArray(root) ? root : root && typeof root === 'object' ? firstOf(root as Record<string, unknown>, ['lieux', 'places', 'villages', 'noms', 'names']) : null;
  if (!Array.isArray(list)) return out;
  list.forEach((item, i) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const n = Number(firstOf(obj, ['n', 'numero', 'numéro', 'id', 'lieu']) ?? i + 1);
    const place = places[(Number.isInteger(n) ? n : i + 1) - 1];
    const raw = firstOf(obj, ['name', 'nom']);
    if (!place || typeof raw !== 'string' || out.some((o) => o.key === place.key)) return;
    const name = cleanLine(raw.replace(/\p{Extended_Pictographic}|️/gu, ''), 32).replace(/[.!…]+$/, '');
    if (name.length < 2 || out.some((o) => o.name.toLowerCase() === name.toLowerCase())) return;
    out.push({ key: place.key, name, desc: typeof obj.desc === 'string' ? cleanLine(obj.desc, 160) : '' });
  });
  return out;
}

const EFFECT_WORDS: Record<EffectKind, readonly string[]> = {
  food: ['mang', 'nourri', 'recolt', 'cueill', 'champ', 'pech', 'repas', 'cuisin', 'sem'],
  work: ['travail', 'vite', 'outil', 'constru', 'batir', 'effort', 'entraid', 'ensemble'],
  ideas: ['pens', 'appren', 'enseign', 'reflech', 'idee', 'savoir', 'observ', 'compt', 'question'],
  carry: ['port', 'transport', 'charge', 'chemin', 'route', 'sac'],
  mood: ['fete', 'chant', 'dans', 'joie', 'rire', 'jeu', 'calin', 'aim', 'pardon', 'merci', 'prie', 'musique'],
  storage: ['gard', 'reserv', 'stock', 'econom', 'conserv', 'provision', 'hiver'],
};

/** Without an LLM, the creator's own words become the idea, and keywords say what it is good for. */
export function ideaFromText(text: string): Invention | null {
  const desc = cleanLine(text, 160);
  const name = cleanLine(text, 200).replace(/[.!?…]+$/, '').split(' ').slice(0, 5).join(' ').slice(0, 40);
  if (name.length < 2) return null;
  const t = normalize(text);
  let effect: EffectKind = 'mood';
  let best = 0;
  for (const e of EFFECTS) {
    const score = EFFECT_WORDS[e].filter((w) => t.includes(w)).length;
    if (score > best) {
      best = score;
      effect = e;
    }
  }
  return { name: name.charAt(0).toUpperCase() + name.slice(1), desc, effect, by: 'creator' };
}

const BELIEF_SYSTEM = `Tu es l'esprit collectif d'un petit peuple naissant dans un jeu de civilisation. Ils viennent d'honorer leurs morts et de dresser un lieu sacré. Une voix bienveillante leur parle parfois (le joueur, leur créateur), et des dons tombent du ciel.

Imagine ce en quoi ILS croient, à leur manière, d'après leur vie : ce qu'ils savent, leur île, leurs soucis. Tu es entièrement libre : esprits, ancêtres, astres, une grande sœur céleste, le feu, la mer… ou tout autre chose.

Réponds UNIQUEMENT par un objet JSON, sans aucun texte autour :
{"name": "<nom de leur croyance, 5 mots au plus>", "desc": "<une phrase de 20 mots au plus : ce qu'ils croient>"}`;

const NAME_SYSTEM = `Tu es l'esprit collectif d'un petit peuple dans un jeu de civilisation. Ils se donnent eux-mêmes un nom, et en changent quand ils ont grandi.

Trouve le nom qu'ils se donnent maintenant, d'après ce qu'ils savent, leur île, leur croyance et leur façon de parler. Il doit différer de leurs anciens noms et montrer le chemin parcouru.
- Protolangage (mots isolés) : un ou deux mots très simples, presque des syllabes.
- Langage articulé : un nom de clan imagé.
- Agriculteurs : un nom de peuple.
- Devenus village, bourg, ville, cité, métropole ou mégalopole : un nom à la mesure de ce qu'ils sont devenus.
Ce qu'ils savent ou non (écrire, par exemple) ne décide de rien : seul compte le chemin parcouru.

Réponds UNIQUEMENT par un objet JSON, sans aucun texte autour :
{"name": "<le nom, 5 mots au plus>"}`;

const NAME_STEPS = ['', 'protolangage (mots isolés)', 'langage articulé', 'agriculteurs'];

/**
 * searching: first look around the machine. connected: the chosen server answers.
 * absent: a server was chosen (or none yet) but does not answer: the game waits for it, it is not played without a mind.
 */
export type MindStatus = 'searching' | 'connected' | 'absent';

const isTimeout = (e: unknown): boolean => e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The settlers' understanding: an LLM running on the machine, without which
 * the game does not go on. The player only chooses the server; which model thinks, and how
 * hard, follows the civilisation's stage.
 */
export class Mind {
  /** Every server found on the machine at the last look. */
  found: Connection[] = [];
  /** The chosen server, when it answers. */
  conn: Connection | null = null;
  /** The model currently thinking for the settlers. */
  model: string | null = null;
  /** A model being loaded by the server, about to take over. */
  warming: string | null = null;
  stage: MindStage = 0;
  status: MindStatus = 'searching';
  /** True while a request is on its way: the LLM is asked one thing at a time. */
  busy = false;
  onChange: () => void = () => {};
  /** Called when a heavier (or lighter) model takes over. */
  onModel: (model: string, previous: string | null) => void = () => {};

  private readonly tooSlow = new Set<string>();
  private warmUp: Promise<void> | null = null;
  private turn: Promise<void> = Promise.resolve();

  /**
   * `choice` is a provider id, or null while the player has not chosen yet.
   * `book` counts what the game spends, and holds the player's daily limit.
   */
  constructor(
    private readonly candidates?: Candidate[],
    public choice: string | null = null,
    readonly book: UsageBook = emptyBook(),
  ) {}

  /** True when the chosen mind answered as much today as the player allows: the world waits until tomorrow. */
  get capped(): boolean {
    return !!this.conn && overLimit(this.book, this.conn.providerId);
  }

  /** Called after each answered request, so the count can be kept. */
  onSpend: () => void = () => {};

  get effort(): Effort {
    return EFFORTS[this.stage];
  }

  /** Looks around the machine again. Safe to call at any time. */
  async refresh(): Promise<void> {
    const found = await detectAll(this.candidates);
    for (const c of found) {
      // What was learnt about a server survives the new look.
      if (this.found.find((o) => o.providerId === c.providerId)?.noReasoning) c.noReasoning = true;
    }
    this.found = found;
    this.attach();
  }

  /** The player picks a server. */
  choose(choice: string): void {
    this.choice = choice;
    this.attach();
  }

  /** The civilisation moved on: its mind follows. */
  setStage(stage: MindStage): void {
    if (stage === this.stage) return;
    this.stage = stage;
    this.retarget();
    this.onChange();
  }

  private attach(): void {
    const conn = this.choice ? (this.found.find((c) => c.providerId === this.choice) ?? null) : null;
    if (conn?.providerId !== this.conn?.providerId) this.model = null;
    this.conn = conn;
    this.status = conn ? 'connected' : 'absent';
    this.retarget();
    this.onChange();
  }

  private lost(): void {
    this.conn = null;
    this.model = null;
    this.found = this.found.filter((c) => c.providerId !== this.choice);
    this.status = 'absent';
    this.onChange();
  }

  /** Makes sure the model fit for the current stage is the one in use, loading it first if needed. */
  private retarget(): void {
    const conn = this.conn;
    if (!conn) {
      this.model = null;
      return;
    }
    if (this.model && !conn.models.some((m) => m.id === this.model)) this.model = null;
    const target = pickModel(conn.models, this.stage, this.tooSlow)?.id;
    if (!target || target === this.model || this.warming) return;
    this.warmUp = this.load(conn, target);
  }

  /** Has the server load a model; the previous one keeps answering meanwhile. */
  private async load(conn: Connection, target: string): Promise<void> {
    this.warming = target;
    this.onChange();
    let again = false;
    try {
      await chat(conn, target, [{ role: 'user', content: 'Bonjour' }], { maxTokens: 1, temperature: 0, timeoutMs: 180_000 });
      if (this.conn?.providerId === conn.providerId) {
        const previous = this.model;
        this.model = target;
        if (previous !== target) this.onModel(target, previous);
        again = true; // the stage may have moved while loading
      }
    } catch (e) {
      // Too heavy for this machine: do with a lighter one. Any other failure is retried at the next look.
      if (isTimeout(e) && conn.models[0]?.id !== target) {
        this.tooSlow.add(target);
        again = true;
      }
    } finally {
      this.warming = null;
      this.onChange();
    }
    if (again) this.retarget();
  }

  /** `patient` requests (the creator speaking) wait for their turn; the others give up if the LLM is busy. */
  private async ask(system: string, user: string, tokens: number, patient: boolean): Promise<string | null> {
    if (patient) {
      if (this.conn && !this.model && this.warmUp) await Promise.race([this.warmUp, sleep(20_000)]);
      if (this.busy) await this.turn;
    }
    const conn = this.conn;
    const model = this.model;
    if (!conn || !model || this.busy || this.capped) return null;
    const effort = this.effort;
    this.busy = true;
    let done: () => void = () => {};
    this.turn = new Promise((resolve) => (done = resolve));
    this.onChange();
    try {
      return await chat(
        conn,
        model,
        [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        {
          maxTokens: tokens,
          temperature: effort.temperature,
          timeoutMs: effort.timeoutMs,
          reasoning: effort.reasoning,
          onUsage: (usage) => {
            record(this.book, conn.providerId, usage);
            this.onSpend();
          },
        },
      );
    } catch (e) {
      if (isTimeout(e) && conn.models[0]?.id !== model) {
        this.tooSlow.add(model);
        this.model = null;
        this.retarget();
      } else if (!isTimeout(e)) {
        this.lost();
      }
      return null;
    } finally {
      this.busy = false;
      done();
      this.onChange();
    }
  }

  /** Never fails: without a usable answer from the LLM, instinct decides. */
  async interpret(state: GameState, text: string, speaker: Settler): Promise<Intent & { by: 'llm' | 'instinct' }> {
    const raw = await this.ask(
      INTERPRET_SYSTEM,
      `${situation(state, this.effort)}\n${trailsLine(state)}\n\n${portrait(state, speaker)}\n\nMessage du créateur : « ${text.slice(0, 400)} »`,
      this.effort.maxTokens,
      true,
    );
    const intent = raw === null ? null : parseIntent(raw);
    return intent ? { ...intent, by: 'llm' } : { ...instinct(text, state), by: 'instinct' };
  }

  /**
   * Words spoken at the sanctuary, with what was said just before. `asIdea`
   * means the creator explicitly whispers an idea. Never fails.
   */
  async commune(state: GameState, text: string, speaker: Settler, asIdea: boolean): Promise<Communion & { by: 'llm' | 'instinct' }> {
    const before = state.chat
      .slice(-8)
      .map((l) => (l.kind === 'creator' ? `Créateur : ${l.text}` : l.kind === 'settler' ? l.text : `(${l.text})`))
      .join('\n');
    const raw = await this.ask(
      SANCTUARY_SYSTEM,
      `${situation(state, this.effort)}\n${trailsLine(state)}\nUne idée circule déjà : ${state.notion ? state.notion.name : 'non'}.\n\n${portrait(state, speaker)}\n\nConversation récente :\n${before || '(rien encore)'}\n\nIdée soufflée : ${asIdea ? 'oui' : 'non'}${steerable(state) ? `\nPionniers : le peuple en envoie fonder des villages${state.expedition ? ', un départ se prépare' : ''}.` : ''}\nMessage du créateur : « ${text.slice(0, 400)} »`,
      this.effort.maxTokens,
      true,
    );
    const communion = raw === null ? null : parseCommunion(raw);
    if (communion) {
      if (asIdea && !communion.target && !communion.idea) communion.idea = ideaFromText(text);
      // A model that answered kindly but forgot the field: the creator's plain words about the pioneers still count.
      if (!communion.target && !communion.idea && !communion.pioneers) {
        const heard = pioneersFromText(text, state);
        if (heard) communion.pioneers = heard;
      }
      return { ...communion, by: 'llm' };
    }
    // Without a model to weigh the words, the creator's explicit choice decides: an idea is an idea.
    const idea = asIdea ? ideaFromText(text) : null;
    const intent = instinct(text, state);
    const pioneers = idea || intent.target ? null : pioneersFromText(text, state);
    return { target: idea ? null : intent.target, reply: idea || pioneers ? '' : intent.reply, idea, ...(pioneers ? { pioneers } : {}), by: 'instinct' };
  }

  /** What they believe in, in the LLM's words. Null: let the game decide. */
  async belief(state: GameState): Promise<{ name: string; desc: string } | null> {
    if (!this.model || this.capped) return null;
    const raw = await this.ask(BELIEF_SYSTEM, `${situation(state, this.effort)}\n\nEn quoi croient-ils ?`, this.effort.maxTokens, true);
    const obj = raw === null ? null : readObject(raw);
    if (!obj || typeof obj.name !== 'string' || typeof obj.desc !== 'string') return null;
    const name = cleanLine(obj.name, 40).replace(/[.!…]+$/, '');
    return name.length >= 2 ? { name, desc: cleanLine(obj.desc, 160) } : null;
  }

  /** The name they give themselves at this point of their story. Null: let the game decide. */
  async peopleName(state: GameState): Promise<string | null> {
    if (!this.model || this.capped) return null;
    const former = [...state.formerNames, ...(state.people ? [state.people.name] : [])];
    const raw = await this.ask(
      NAME_SYSTEM,
      `${situation(state, this.effort)}\nOù ils en sont : ${nameRank(state) > 3 ? `agriculteurs, devenus ${rankDef(state.rank).a} de ${formatPop(population(state))} habitants` : (NAME_STEPS[nameRank(state)] ?? '')}.\nLeurs anciens noms : ${former.length ? former.join(', ') : 'aucun'}.\n\nComment se nomment-ils maintenant ?`,
      this.effort.maxTokens,
      true,
    );
    const obj = raw === null ? null : readObject(raw);
    if (!obj || typeof obj.name !== 'string') return null;
    const name = cleanLine(obj.name, 32).replace(/[.!…]+$/, '');
    return name.length >= 2 ? name : null;
  }

  /**
   * The names of the places pioneers are about to found: ONE request for all
   * the `places` given, while they travel. Empty when there is no LLM, when it
   * is busy or capped, or when nothing it wrote can be used: the game's own
   * list then names them on arrival.
   */
  async placeNames(state: GameState, places: readonly PendingPlace[]): Promise<Array<{ key: string; name: string; desc: string }>> {
    if (!this.model || this.busy || this.capped || !places.length) return [];
    const taken = [...state.realm.settlements.map((d) => d.name), ...state.realm.parties.map((p) => p.name).filter(Boolean)];
    const list = places
      .map((p, i) => `Lieu n° ${i + 1} : ${p.kind ? `${SITES[p.kind].emoji} ${SITES[p.kind].label}` : 'un lieu encore inconnu'}, futur ${SPECIALITIES[p.speciality].label}`)
      .join('\n');
    const raw = await this.ask(
      PLACES_SYSTEM,
      `${situation(state, this.effort)}\nNoms déjà pris : ${taken.length ? taken.slice(-20).join(', ') : 'aucun'}.\n\n${list}\n\nNomme ${places.length > 1 ? `ces ${places.length} lieux` : 'ce lieu'}.`,
      Math.round(this.effort.maxTokens / 2) + places.length * 60,
      false,
    );
    return raw === null ? [] : parsePlaces(raw, places);
  }

  /** After the catalogue of the first ages, the LLM decides where the people go next. Null: let the game decide. */
  /**
   * What they set out to find next, chosen by themselves among what they could
   * find now. Null without an LLM, when it is busy or capped, or when its answer
   * names nothing on the list: the game then decides.
   */
  async research(state: GameState, options: readonly SkillId[]): Promise<{ id: SkillId; why: string } | null> {
    if (!this.model || this.busy || this.capped || options.length < 2) return null;
    const list = options.map((id) => `- ${id} : ${SKILLS[id].name}. ${SKILLS[id].desc}`).join('\n');
    const raw = await this.ask(RESEARCH_SYSTEM, `${situation(state, this.effort)}\n\nCe qu'ils pourraient chercher maintenant :\n${list}\n\nQue cherchent-ils ?`, Math.round(this.effort.maxTokens / 2), true);
    return raw === null ? null : parseResearch(raw, options);
  }

  /**
   * What they do next, chosen by themselves from the first day: one of the
   * subjects within their reach, or something of their own that no list
   * holds. Null without an LLM, when it is busy or capped, or when its answer
   * cannot be used: the game then decides.
   */
  async path(state: GameState, options: readonly SkillId[], lessons = ''): Promise<PathChoice | null> {
    if (!this.model || this.busy || this.capped) return null;
    const free = options.filter((id) => !state.trails.open.some((t) => t.skill === id));
    const list = `${leversLine(state)}\n${
      free.length
        ? `Capacités à leur portée, pour de nouvelles découvertes ("discover") :\n${free.map((id) => `- ${id} (${leverOf(id).lever.name}, palier ${leverOf(id).step + 1}) : ${SKILLS[id].desc}`).join('\n')}`
        : 'Aucune capacité nouvelle à leur portée : seulement des découvertes "none", ou une découverte déjà entrevue.'
    }`;
    const raw = await this.ask(
      DIRECTION_SYSTEM,
      `${situation(state, this.effort)}\n${dreamsLine(state)}\n${crossroads(state)}${lessons ? `\n\n${lessons}` : ''}\n\n${list}\n${trailsLine(state)}${
        state.run.refusal ? `\n\nAttention, ton choix précédent n'a rien donné : ${state.run.refusal}` : ''
      }\n\nQue font-ils maintenant ?`,
      // Imagining several discoveries takes more words than naming one.
      this.effort.maxTokens + 320,
      true,
    );
    return raw === null ? null : parsePath(raw, options, state.trails.open);
  }

  /** The last words of a people that fell, and what it would tell the next. Null without an LLM or a usable answer. */
  async epitaph(state: GameState): Promise<{ epitaph: string; lesson: string } | null> {
    const fallen = state.doom.fallen;
    if (!this.model || this.capped || !fallen) return null;
    const toll = (Object.keys(state.doom.toll) as Array<keyof typeof CAUSES>).map((c) => `${state.doom.toll[c]} ${CAUSES[c].of}`).join(', ');
    const facts = [
      `Le peuple : ${fallen.name}. Il a vécu ${fallen.days} jours et compté jusqu'à ${souls(fallen.peak)}.`,
      `Ses morts : ${toll || 'personne avant la fin'}.`,
      `Ce qu'il savait : ${state.known.length ? state.known.map((id) => skillName(state, id)).join(', ') : 'rien'}.`,
      `Ce qu'il avait inventé seul : ${[...state.inventions, ...state.customs].map((i) => i.name).join(', ') || 'rien'}.`,
      state.belief ? `Sa croyance : ${state.belief.name}.` : '',
      `Les derniers jours, dans son journal :\n${state.log.slice(-14).map((l) => `- ${l.text}`).join('\n')}`,
    ];
    const raw = await this.ask(EPITAPH_SYSTEM, facts.filter(Boolean).join('\n'), this.effort.maxTokens, true);
    return raw === null ? null : parseEpitaph(raw);
  }

  async direction(state: GameState): Promise<Direction | null> {
    if (!this.model || this.capped) return null;
    const raw = await this.ask(DIRECTION_SYSTEM, `${situation(state, this.effort)}\n${crossroads(state)}\n\nQuelle est leur prochaine voie ?`, this.effort.maxTokens, true);
    return raw === null ? null : parseDirection(raw);
  }

  /**
   * The chronicle in the people's own voice: ONE request for all the `entries`
   * given. Empty when there is no LLM to write it, when it is busy, when the
   * day's limit is reached, or when nothing it wrote can be used.
   */
  async annals(state: GameState, entries: readonly Annal[]): Promise<Array<{ id: number; text: string }>> {
    if (!this.model || this.busy || this.capped || !entries.length) return [];
    const facts = entries.map((a) => `Fait n° ${a.id} (${annalDate(a.time)}) : ${a.fact}`).join('\n');
    const raw = await this.ask(
      ANNALS_SYSTEM,
      `${situation(state, this.effort)}\n\n${facts}\n\nRéécris ${entries.length > 1 ? `ces ${entries.length} faits` : 'ce fait'}.`,
      annalTokens(this.effort, entries.length),
      false,
    );
    return raw === null ? [] : parseAnnals(raw, entries);
  }

  /** A spontaneous line for a settler, or null when there is no LLM to write it. */
  async murmur(state: GameState, settler: Settler, toCreator = false): Promise<string | null> {
    if (!this.model || this.busy || this.capped) return null;
    const raw = await this.ask(
      MURMUR_SYSTEM,
      `${situation(state, this.effort)}\n\n${portrait(state, settler)}\n${moment(state, settler)}${
        toCreator ? ' Il est au sanctuaire et s’adresse directement à son créateur : une nouvelle du village, une question ou une demande.' : ''
      }`,
      Math.round(this.effort.maxTokens / 2),
      false,
    );
    const line = raw === null ? null : fitVoice(raw, voiceLevel(state), this.effort);
    return line && line.length >= 2 ? line : null;
  }

  /**
   * Spontaneous lines for several settlers in ONE request: `count` remarks
   * shared between `settlers` (more than one each only when they are fewer
   * than `count`). Empty when there is no LLM to write them, when it is busy,
   * or when nothing it wrote can be used.
   */
  async murmurs(state: GameState, settlers: readonly Settler[], count: number, talk: Talk = this.book.talk): Promise<Murmur[]> {
    if (!this.model || this.busy || this.capped || !settlers.length || count < 1) return [];
    const each = Math.ceil(count / settlers.length);
    const people = settlers.map((s) => `Colon n° ${s.id}\n${portrait(state, s)}\n${moment(state, s)}`).join('\n\n');
    const order =
      each > 1
        ? `Écris ${count} répliques en tout : ${each} au plus par colon, sur des sujets différents.`
        : `Écris ${count} répliques : une par colon.`;
    const effort = this.effort;
    const level = voiceLevel(state);
    const raw = await this.ask(MURMURS_SYSTEM, `${situation(state, effort)}\n\n${people}\n\n${order}`, murmurPlan(effort, talk).tokens(count), false);
    return raw === null ? [] : parseMurmurs(raw, settlers, level, effort, count, each);
  }
}
