import { parseThings } from './things';
import type { Ancestor, DreamId, GameState, GatherSource, ResourceKind, Settler, TraitId, WorkKind } from './types';

/**
 * What makes a settler someone: a character, a craft that grows out of what
 * they do, a family, and a few memories. Everything here is data and small
 * pure helpers; the simulation decides when to call them.
 */

// ------------------------------------------------------------------ traits

/**
 * What a character changes in the game. Every number is a multiplier and stays
 * close to 1: a trait colours a settler, the balance is tuned elsewhere.
 */
export interface TraitEffect {
  /** Speed at some kinds of work. */
  work?: Partial<Record<WorkKind, number>>;
  /** Ideas that come from finished work. */
  ideasWork?: number;
  /** Ideas that come by just being there. */
  ideasIdle?: number;
  /** How much hunger and cold weigh on their mood. */
  hardship?: number;
  /** How well an idea passes from them to their neighbours. */
  spread?: number;
  /** The joy of a cuddle from the creator. */
  cuddle?: number;
  /** The joy they give to a friend met on a walk. */
  cheer?: number;
}

export interface TraitDef {
  /** Invariable in gender: nobody here is a « il » or an « elle ». */
  label: string;
  emoji: string;
  desc: string;
  /** The effect, told to the player. */
  bonus: string;
  effect: TraitEffect;
  /** A reaction of their own, by voice level: [cries, single words, sentences]. */
  quips: readonly [readonly string[], readonly string[], readonly string[]];
}

export const TRAITS: Record<TraitId, TraitDef> = {
  curious: {
    label: 'Esprit curieux',
    emoji: '🔍',
    desc: 'Retourne chaque caillou pour voir ce qu’il y a dessous.',
    bonus: 'Son travail fait naître un peu plus d’idées.',
    effect: { ideasWork: 1.15 },
    quips: [['Oh ? *regarde de tout près*', 'Hin ? *renifle ta main*'], ['Quoi ? Ça ?', 'Pourquoi ?'], ['Dis, c’est fait comment, là-haut ?', 'Et toi, tu viens d’où ?']],
  },
  greedy: {
    label: 'Bec sucré',
    emoji: '🍯',
    desc: 'Pense au prochain repas avant d’avoir fini celui-ci.',
    bonus: 'Cueille, récolte et pêche un peu plus vite.',
    effect: { work: { forage: 1.1, farm: 1.1, fish: 1.1 } },
    quips: [['Miam ? *tend les mains*', 'Mmmh ! *se frotte le ventre*'], ['Manger ?', 'Miam ! Encore !'], ['Tu as apporté quelque chose à manger ?', 'Ça me donne faim, les câlins !']],
  },
  dreamer: {
    label: 'Tête dans les nuages',
    emoji: '☁️',
    desc: 'Regarde longtemps le ciel, et y trouve toujours quelque chose.',
    bonus: 'Trouve un peu plus d’idées sans rien faire.',
    effect: { ideasIdle: 1.2 },
    quips: [['Oooh… *montre le ciel*', 'Mmmh… *ferme les yeux*'], ['Nuage… doux…', 'Ciel ! Toi ?'], ['Je pensais justement à toi.', 'Tu ressembles à un nuage tout chaud.']],
  },
  brave: {
    label: 'Cœur vaillant',
    emoji: '🦁',
    desc: 'N’a peur ni du noir ni du ventre vide.',
    bonus: 'La faim et le froid pèsent moins sur son humeur.',
    effect: { hardship: 0.6 },
    quips: [['Ha ! *bombe le torse*', 'Hou ! *lève le poing*'], ['Fort ! Moi !', 'Pas peur !'], ['Même pas peur, tu sais !', 'Je veille sur les autres, promis.']],
  },
  chatty: {
    label: 'Pipelette',
    emoji: '💬',
    desc: 'A toujours quelque chose à raconter, même à un arbre.',
    bonus: 'Fait circuler les idées plus vite autour de soi.',
    effect: { spread: 1.5 },
    quips: [['Ba ba ba ! *agite les bras*', 'Hou hou hou hou !'], ['Toi ! Toi ! Écoute !', 'Dire ! Tout !'], ['Attends, il faut que je te raconte !', 'Tu savais que le vent parle aussi ?']],
  },
  cuddly: {
    label: 'Cœur tendre',
    emoji: '🤗',
    desc: 'Un câlin d’abord, le reste ensuite.',
    bonus: 'Tes câlins lui font encore plus de bien.',
    effect: { cuddle: 1.35 },
    quips: [['Mmmh ♥ *se blottit*', 'Oooh ♥ *ronronne presque*'], ['Câlin ! Encore !', 'Doux ♥ Reste !'], ['Encore un, s’il te plaît ♥', 'Reste là, c’est tout doux.']],
  },
  stubborn: {
    label: 'Tête de mule',
    emoji: '🐴',
    desc: 'Ne lâche jamais un ouvrage avant de l’avoir fini.',
    bonus: 'Taille la pierre et bâtit un peu plus vite.',
    effect: { work: { stone: 1.1, build: 1.1 } },
    quips: [['Hmpf ! *croise les bras, puis sourit*', 'Gnn ! *retourne à son ouvrage*'], ['Pas fini ! Après !', 'Moi ! Finir !'], ['Oui, oui… mais je finis d’abord ça.', 'D’accord, un seul. J’ai du travail.']],
  },
  joker: {
    label: 'Boute-en-train',
    emoji: '😜',
    desc: 'Fait rire tout le village, souvent sans le vouloir.',
    bonus: 'Rend ses amis plus joyeux quand ils se croisent.',
    effect: { cheer: 2 },
    quips: [['Bouh ! *se cache et rit*', 'Hi hi hi ! *fait une grimace*'], ['Bouh ! Hi hi !', 'Attrape ! Raté !'], ['Tu ne m’attraperas pas ! Ah, si.', 'Je t’ai vu venir, hi hi !']],
  },
};

export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];

type Scalar = Exclude<keyof TraitEffect, 'work'>;

/** A settler's multiplier for one aspect of the game; 1 when their character has no say in it. */
export function traitFactor(s: Settler, key: Scalar): number {
  return TRAITS[s.trait].effect[key] ?? 1;
}

// ------------------------------------------------------------- aspirations

export interface DreamDef {
  /** Invariable in gender, like the trait labels. */
  label: string;
  emoji: string;
  /** What they long for, in their own terms. */
  desc: string;
  /** What will have made it come true, told to the player. */
  goal: string;
  /** The memory they keep of the day it came true. */
  memory: string;
}

/**
 * What each settler longs for. A dream changes no number of the village: it
 * says who they are (to the player and to the LLM that speaks for them),
 * draws them to what they love, and makes them happy the day it comes true.
 */
export const DREAMS: Record<DreamId, DreamDef> = {
  explorer: { label: 'Rêve d’horizons', emoji: '🧭', desc: 'Veut voir ce qu’il y a derrière la colline, puis derrière la suivante.', goal: 'Découvrir de ses yeux des terres que nul n’avait vues.', memory: 'A vu de ses yeux des terres que nul ne connaissait' },
  builder: { label: 'Rêve de bâtir', emoji: '🏗️', desc: 'Voudrait laisser derrière soi quelque chose qui tienne debout.', goal: 'Devenir bâtisseur du village.', memory: 'Ses mains ont bâti ce que le village habite' },
  sage: { label: 'Rêve de comprendre', emoji: '📚', desc: 'Se demande pourquoi, pour tout, tout le temps.', goal: 'Voir son peuple apprendre à écrire.', memory: 'A vu ses pensées tenir dans des signes' },
  parent: { label: 'Rêve d’une grande famille', emoji: '👶', desc: 'S’imagine déjà entouré de petits qui courent partout.', goal: 'Avoir un enfant.', memory: 'Sa maison est pleine de rires d’enfant' },
  keeper: { label: 'Rêve de sacré', emoji: '🕯️', desc: 'Sent que le monde est plus grand que ce qu’on en voit.', goal: 'Voir son peuple se donner une croyance.', memory: 'A trouvé les mots pour ce qui le dépasse' },
  gardener: { label: 'Rêve de récoltes', emoji: '🌾', desc: 'Aime voir pousser ce qu’on a semé.', goal: 'Vivre des champs ou des buissons.', memory: 'La terre lui a rendu ce qu’on lui a confié' },
  singer: { label: 'Rêve de chansons', emoji: '🎶', desc: 'Fredonne en travaillant, et voudrait que tout le monde reprenne en chœur.', goal: 'Voir le village se raconter des histoires le soir.', memory: 'A chanté devant tout le village réuni' },
  friend: { label: 'Rêve d’être deux', emoji: '🤝', desc: 'Ne veut laisser personne seul, à commencer par soi.', goal: 'Trouver quelqu’un avec qui partager sa vie.', memory: 'N’est plus jamais seul le soir' },
};

export const DREAM_IDS = Object.keys(DREAMS) as DreamId[];

/** The dream a settler is born with: drawn from who they are, without touching the village's dice. */
export function dreamOf(seed: number, id: number): DreamId {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(id | 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 13;
  return DREAM_IDS[(h >>> 0) % DREAM_IDS.length] as DreamId;
}

/** Tiles someone must have been the first to see for their dream of horizons to come true. */
export const EXPLORER_TILES = 60;

/** Whether life has given a settler what they longed for. */
export function dreamCameTrue(state: GameState, s: Settler): boolean {
  switch (s.dream) {
    case 'builder':
      return s.craft === 'build';
    case 'gardener':
      return s.craft === 'farm' || s.craft === 'forage';
    case 'parent':
      return childrenOf(state, s).length > 0;
    case 'friend':
      return s.partner !== null;
    case 'keeper':
      return state.belief !== null;
    case 'sage':
      return state.known.includes('writing');
    case 'singer':
      return state.known.includes('storytelling');
    case 'explorer':
      return (s.scouted ?? 0) >= EXPLORER_TILES;
    default:
      return false;
  }
}

/** The day a dream comes true: a memory for life and a lighter heart. Returns false when it already had. */
export function fulfil(state: { time: number }, s: Settler): boolean {
  if (s.fulfilled) return false;
  s.fulfilled = true;
  milestone(state, s, DREAMS[s.dream].memory);
  s.mood = Math.min(100, s.mood + 8);
  return true;
}

// ------------------------------------------------------------------ crafts

export interface CraftDef {
  /** Invariable in gender, like the trait labels. */
  title: string;
  emoji: string;
  desc: string;
  /** What this craft would rather gather; null when it gathers nothing. */
  res: ResourceKind | null;
  source: GatherSource | null;
}

export const CRAFTS: Record<WorkKind, CraftDef> = {
  forage: { title: 'Œil des buissons', emoji: '🍓', desc: 'Sait où mûrissent les meilleures baies.', res: 'food', source: 'bush' },
  wood: { title: 'Bras de la forêt', emoji: '🪵', desc: 'Revient toujours les bras chargés de bois.', res: 'wood', source: 'tree' },
  stone: { title: 'Main de pierre', emoji: '🪨', desc: 'Reconnaît la bonne pierre au premier coup d’œil.', res: 'stone', source: 'rock' },
  farm: { title: 'Main verte', emoji: '🌾', desc: 'Les champs poussent mieux quand on leur parle.', res: 'food', source: 'farm' },
  fish: { title: 'Âme du rivage', emoji: '🐟', desc: 'Passe ses journées les pieds dans l’eau.', res: 'food', source: 'fish' },
  build: { title: 'Force du chantier', emoji: '🔨', desc: 'Toujours là quand un toit se monte.', res: null, source: null },
  shrine: { title: 'Voix du sanctuaire', emoji: '🙏', desc: 'C’est à cette voix que le créateur répond le plus souvent.', res: null, source: null },
};

export const WORK_KINDS = Object.keys(CRAFTS) as WorkKind[];

/** Pieces of work of one kind before it becomes someone's craft. */
export const CRAFT_AFTER = 6;
/** Answers at the sanctuary before someone becomes its voice. */
export const KEEPER_AFTER = 3;
/** How much faster an established craft is practised. Kept small on purpose. */
export const CRAFT_BONUS = 1.1;
/** A new craft replaces the old one only when clearly ahead, so titles do not flicker. */
const CRAFT_SWITCH = 1.25;

export const SOURCE_WORK: Record<GatherSource, Exclude<WorkKind, 'shrine'>> = { bush: 'forage', tree: 'wood', rock: 'stone', farm: 'farm', fish: 'fish' };

export const emptyWork = (): Record<WorkKind, number> => ({ forage: 0, wood: 0, stone: 0, farm: 0, fish: 0, build: 0, shrine: 0 });

/** How fast this settler does this kind of work, from their character and their craft. */
export function workFactor(s: Settler, kind: WorkKind): number {
  return (TRAITS[s.trait].effect.work?.[kind] ?? 1) * (s.craft === kind ? CRAFT_BONUS : 1);
}

/**
 * Counts a piece of finished work, and lets a craft emerge from the counts.
 * One is known for what the `others` are not: a place already taken takes longer to earn.
 * Returns true when the settler has just taken up a (new) craft.
 */
export function countWork(s: Settler, kind: Exclude<WorkKind, 'shrine'>, amount = 1, others: readonly Settler[] = []): boolean {
  s.work[kind] += amount;
  // The voice of the sanctuary is not lost by carrying wood.
  if (s.craft === 'shrine' || s.craft === kind || s.work[kind] < CRAFT_AFTER * (1 + others.reduce((n, o) => n + (o !== s && o.craft === kind ? 1 : 0), 0))) return false;
  if (s.craft && s.work[kind] < s.work[s.craft] * CRAFT_SWITCH) return false;
  s.craft = kind;
  return true;
}

/** The craft someone's hands would have without the sanctuary: what they did most, if they did enough of it. */
function handCraft(s: Settler): WorkKind | null {
  let best: WorkKind | null = null;
  for (const kind of WORK_KINDS) {
    if (kind === 'shrine' || s.work[kind] < CRAFT_AFTER) continue;
    if (!best || s.work[kind] > s.work[best]) best = kind;
  }
  return best;
}

export function keeper(state: GameState): Settler | null {
  return state.settlers.find((s) => s.craft === 'shrine') ?? null;
}

/**
 * Counts an answer given to the creator at the sanctuary. Whoever answered
 * most often (and often enough) becomes its voice; the former one goes back to
 * the work of their hands. Returns true when the settler has just become it.
 */
export function countAnswer(state: GameState, s: Settler): boolean {
  s.work.shrine += 1;
  if (s.craft === 'shrine' || s.work.shrine < KEEPER_AFTER) return false;
  if (state.settlers.some((o) => o !== s && o.work.shrine >= s.work.shrine)) return false;
  const former = keeper(state);
  if (former) former.craft = handCraft(former);
  s.craft = 'shrine';
  return true;
}

// ------------------------------------------------------------------ family

const byId = (state: GameState, id: number | null): Settler | null =>
  id === null ? null : (state.settlers.find((s) => s.id === id) ?? null);

export function parentsOf(state: GameState, s: Settler): Settler[] {
  return (s.parents ?? []).map((id) => byId(state, id)).filter((p): p is Settler => p !== null);
}

export function partnerOf(state: GameState, s: Settler): Settler | null {
  return byId(state, s.partner);
}

export function childrenOf(state: GameState, s: Settler): Settler[] {
  return state.settlers.filter((c) => c.parents?.includes(s.id));
}

/** What stays of someone: a name on a stone, their face, and whose child they were. */
export function stoneOf(state: { time: number }, s: Settler): Ancestor {
  return { name: s.name, time: state.time, tunic: s.look.tunic, id: s.id, look: { ...s.look }, parents: s.parents, ...(s.elder ? { elder: true } : {}) };
}

/** Names and faces kept of those who are gone. */
export const MAX_ANCESTORS = 60;

/** Lays a stone among the others; past a certain number, the oldest names wear away. */
export function bury(state: GameState, stone: Ancestor): void {
  state.ancestors.push(stone);
  if (state.ancestors.length > MAX_ANCESTORS) state.ancestors.splice(0, state.ancestors.length - MAX_ANCESTORS);
}

/** Those who share at least one parent with them. */
export function siblingsOf(state: GameState, s: Settler): Settler[] {
  const parents = s.parents;
  if (!parents) return [];
  return state.settlers.filter((o) => o !== s && o.parents?.some((id) => parents.includes(id)));
}

/** Too close to found a family together: parent and child, or siblings. */
export function related(a: Settler, b: Settler): boolean {
  if (a.parents?.includes(b.id) || b.parents?.includes(a.id)) return true;
  return !!a.parents && !!b.parents && a.parents.some((id) => b.parents!.includes(id));
}

/** « de Léo », « d’Ada » : French elides before a vowel, and a clumsy « de Ada » would show in every family. */
export function of(name: string): string {
  return /^[aeiouyàâäéèêëîïôöùûüh]/i.test(name) ? `d’${name}` : `de ${name}`;
}

// ------------------------------------------------------------------ memory

export const MEMORY_SIZE = 6;
/** Lines of a notebook: enough for a whole life, told by what mattered. */
export const DIARY_SIZE = 40;
const MEMORY_LENGTH = 90;

/**
 * Adds something to what a settler remembers, in a few words of French told
 * from outside (« Un câlin du créateur »), so the same line fits their card
 * and the prompt of the LLM that speaks for them. The oldest memories fade;
 * something remembered again simply becomes the freshest.
 */
export function remember(state: { time: number }, s: Settler, text: string): void {
  let line = text.trim().replace(/\s+/g, ' ');
  if (!line) return;
  if (line.length > MEMORY_LENGTH) line = `${line.slice(0, MEMORY_LENGTH - 1).trimEnd()}…`;
  const at = s.memory.indexOf(line);
  if (at >= 0) s.memory.splice(at, 1);
  s.memory.push(line);
  if (s.memory.length > MEMORY_SIZE) s.memory.splice(0, s.memory.length - MEMORY_SIZE);
  // Their notebook keeps it with its date; the same line again and again says nothing new.
  const same = s.diary.findIndex((m, i) => i >= s.diary.length - 4 && m.text === line);
  if (same >= 0) s.diary.splice(same, 1);
  s.diary.push({ time: state.time, text: line });
  // Ordinary days fade first; the great ones stay as long as there is room for anything.
  while (s.diary.length > DIARY_SIZE) s.diary.splice(Math.max(0, s.diary.findIndex((m) => !m.big)), 1);
}

/** One of the great days of a life: remembered like the rest, and kept in the notebook for good. */
export function milestone(state: { time: number }, s: Settler, text: string): void {
  remember(state, s, text);
  const page = s.diary[s.diary.length - 1];
  if (page) page.big = true;
}

/** The creator's words, short enough to be remembered. */
export function quote(text: string, max = 60): string {
  const line = text.trim().replace(/\s+/g, ' ').replace(/[«»]/g, '');
  return `« ${line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line} »`;
}

// -------------------------------------------------------------- old saves

/**
 * Gives a settler from a save older than all this what they lack. Their
 * character comes from their id, not from the random generator: loading a save
 * must not change the course of the world.
 */
export function backfillSettler(s: Settler, seed = 0): void {
  if (!(s.trait in TRAITS)) s.trait = TRAIT_IDS[Math.abs(s.id | 0) % TRAIT_IDS.length] as TraitId;
  if (!(s.dream in DREAMS)) s.dream = dreamOf(seed, s.id);
  if (s.fulfilled !== true) delete s.fulfilled;
  if (typeof s.scouted !== 'number' || !(s.scouted > 0)) delete s.scouted;
  const work = emptyWork();
  if (s.work && typeof s.work === 'object') {
    for (const kind of WORK_KINDS) if (Number.isFinite(s.work[kind])) work[kind] = s.work[kind];
  }
  s.work = work;
  if (s.craft === undefined || (s.craft !== null && !(s.craft in CRAFTS))) s.craft = null;
  if (!Array.isArray(s.parents) || s.parents.length !== 2) s.parents = null;
  if (typeof s.partner !== 'number') s.partner = null;
  s.diary = Array.isArray(s.diary) ? s.diary.filter((m) => m && typeof m.text === 'string' && Number.isFinite(m.time)).slice(-DIARY_SIZE) : [];
  s.things = parseThings(s.things);
  s.memory = Array.isArray(s.memory) ? s.memory.filter((m) => typeof m === 'string').slice(-MEMORY_SIZE) : [];
  if (!Number.isFinite(s.sick) || s.sick < 0) s.sick = 0;
  // Hair does not turn white on loading: the village names its elders itself, at the next dawn.
  if (typeof s.elder !== 'boolean') s.elder = false;
}
