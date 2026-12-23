import { MANNA, TOOLS, type SkillId, type ToolId } from './catalog';
import { CRAFTS, TRAITS, countAnswer, keeper, milestone, quote, remember } from './people';
import { cheer, lessonCost, giveTool, manna, pushChat, pushLog, sanctuary, say, teach, voiced, whisper, whisperCost, type ActionResult } from './sim';
import { BLESS_COST, SITES, bless, steer, steerable } from './realm';
import type { GameEvent, GameState, Invention, Settler, SiteKind, WorkshopKind } from './types';

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
import { WISH_COST, wishFor } from './keepers';
import { pick, rand } from './world';
import { skillName } from './trails';
import { WORKSHOPS, lacking } from './workshops';

/** What the creator means, once a mind (LLM or instinct) has read their words. */
export type Target = { type: 'skill'; id: SkillId } | { type: 'tool'; id: ToolId } | { type: 'place'; id: WorkshopKind } | { type: 'manna' } | null;

export interface Intent {
  target: Target;
  /** What the settler answers; empty lets the game pick a line. */
  reply: string;
}

/** What a mind makes of words spoken at the sanctuary: an intent, or an idea of the creator's own to pass around. */
export interface Communion extends Intent {
  idea: Invention | null;
  /** What the creator said about the pioneers, if anything: a kind of place to head for, or a blessing. */
  pioneers?: SiteKind | 'bless' | null;
}

export type Outcome = 'taught' | 'given' | 'miracle' | 'known' | 'locked' | 'poor' | 'chat' | 'sown' | 'busy' | 'wished' | 'steered' | 'blessed';

/** Settlers awake enough to answer. */
export function awake(state: GameState): Settler[] {
  const up = state.settlers.filter((s) => s.task.kind !== 'sleep');
  return up.length ? up : state.settlers;
}

/**
 * Who answers at the sanctuary: its voice when they are up and not far, else
 * whoever stands closest. Null while there is no sanctuary.
 */
export function sanctuaryListener(state: GameState): Settler | null {
  const place = sanctuary(state);
  if (!place) return null;
  const near = (s: Settler): number => Math.hypot(s.x - place.x, s.y - place.y);
  const up = awake(state);
  const voice = keeper(state);
  if (voice && up.includes(voice) && voice.task.kind !== 'sleep' && near(voice) < 12) return voice;
  return up.reduce((a, b) => (near(b) < near(a) ? b : a));
}

/** Who the creator was talking with, and what they said: both are optional, and only feed the settler's memory. */
export interface Heard {
  /** The settler who listened, and answers. Without it, anyone awake does. */
  speakerId?: number;
  /** The creator's own words. */
  said?: string;
}

/**
 * Turns an intent into a game action. The rules live here, never in the mind
 * that produced the intent: whatever an LLM answers, nothing can be learnt
 * that is unknown to the catalogue, out of order, or unpaid for.
 */
export function applyIntent(state: GameState, intent: Intent, events: GameEvent[], heard: Heard = {}): Outcome {
  const target = intent.target;
  const speaker = state.settlers.find((s) => s.id === heard.speakerId) ?? pick(state, awake(state));
  const answer = (text: string): void => {
    say(speaker, text, 6);
    pushLog(state, 'settler', `${speaker.name} : ${text}`);
  };

  if (!target) {
    cheer(state);
    if (heard.said) remember(state, speaker, `Le créateur lui a dit : ${quote(heard.said)}`);
    answer(
      intent.reply ||
        // Without a mind to find the words, their character sometimes finds them.
        (rand(state) < 0.35 ? voiced(state, TRAITS[speaker.trait].quips) : '') ||
        voiced(state, [
          ['Hou ? *penche la tête*', 'Mmh ! *sourit*', 'Oh… *te regarde*'],
          ['Toi ! Là !', 'Content !', 'Encore ?'],
          [
            'On t’écoute… mais on ne comprend pas tout.',
            'Tu es là ! On est contents.',
            'C’est toi ? Reste encore un peu.',
            'On essaie de comprendre, promis.',
          ],
        ]),
    );
    return 'chat';
  }

  let result: ActionResult;
  let label: string;
  let cost: number;
  if (target.type === 'place') {
    const { name, the } = WORKSHOPS[target.id];
    const wish = wishFor(state, target.id, intent.reply, speaker.id);
    if (wish.ok) {
      if (intent.reply) pushLog(state, 'settler', `${speaker.name} : ${intent.reply}`);
      return 'wished';
    }
    if (wish.reason === 'busy') {
      answer(voiced(state, [['Mmh ! Mmh ! *montre le chantier*'], ['Déjà un ! Après !'], [`${capital(the)} ? Bonne idée ! Mais on en a déjà une à finir.`]]));
      return 'busy';
    }
    if (wish.reason === 'room') {
      answer(voiced(state, [['Hou… *montre l’eau*'], ['Pas de place. Eau !'], ['On voudrait bien, mais il n’y a plus de place au bord de l’eau.']]));
      return 'locked';
    }
    // Of what a place asks for, only what one knows can be told: the rest is said by the panel.
    const { skills, people } = lacking(state, target.id);
    if (wish.reason === 'locked' && !skills.length) {
      answer(voiced(state, [['Hou ? *se gratte la tête*'], ['Pas compris…'], ['Pas maintenant… mais on y pensera.']]));
      pushLog(state, 'system', `« ${capital(name)} » : ce n’est pas encore le moment${people ? `, il leur faudrait être ${people} de plus` : ''}.`);
      return 'locked';
    }
    label = capital(name);
    cost = WISH_COST;
    result = wish.reason === 'locked' ? { ok: false, reason: 'locked', missing: skills } : wish;
  } else if (target.type === 'skill') {
    label = skillName(state, target.id);
    cost = lessonCost(state);
    result = teach(state, target.id, events, intent.reply || undefined, heard.speakerId);
  } else if (target.type === 'tool') {
    label = TOOLS[target.id].name;
    cost = TOOLS[target.id].inspirationCost;
    result = giveTool(state, target.id, events, intent.reply || undefined, heard.speakerId);
  } else {
    label = 'Manne';
    cost = MANNA.inspirationCost;
    result = manna(state, events);
    if (result.ok) {
      remember(state, speaker, 'Une manne tombée du ciel');
      answer(intent.reply || voiced(state, [['Oh ! Oh ! *ramasse*'], ['Manger ! Merci !'], ['Ça tombe du ciel ! Merci, merci !']]));
    }
  }

  if (result.ok) {
    // The settler who reacted spoke with the mind's words: keep them in the journal too.
    const voice = intent.reply && state.settlers.find((s) => s.say?.text === intent.reply);
    if (voice && target.type !== 'manna') pushLog(state, 'settler', `${voice.name} : ${intent.reply}`);
    return target.type === 'skill' ? 'taught' : target.type === 'tool' ? 'given' : 'miracle';
  }
  if (result.reason === 'known') {
    answer(voiced(state, [['Hin hin ! *montre fièrement*'], ['Déjà ! Sait !'], [target.type === 'place' ? 'Il y en a déjà au village, viens voir !' : target.type === 'tool' ? 'On en a déjà, merci !' : 'Ça, on sait déjà le faire !']]));
    return 'known';
  }
  if (result.reason === 'locked') {
    const missing = result.missing.map((id) => skillName(state, id)).join(', ');
    answer(voiced(state, [['Hou ? *se gratte la tête*'], ['Pas compris…'], ['On ne comprend pas encore… c’est trop compliqué pour nous.']]));
    pushLog(state, 'system', `« ${label} » est trop avancé pour eux. Il leur manque : ${missing}.`);
    return 'locked';
  }
  answer(voiced(state, [['Mmh ? *plisse les yeux*'], ['Flou… quoi ?'], ['On sent que tu veux nous dire quelque chose… mais c’est tout flou.']]));
  pushLog(
    state,
    'system',
    `Il te manque ${result.lacking} ✨ d’inspiration pour transmettre « ${label} » (coût : ${cost} ✨).`,
  );
  return 'poor';
}

/**
 * A message spoken at the sanctuary. Knowledge from the catalogue goes the
 * usual way; anything else the creator suggests is whispered to the settler
 * who listened, and has to travel through the village before it counts.
 * Everything said or decided is mirrored in the sanctuary's conversation.
 */
export function applyCommunion(state: GameState, communion: Communion, listenerId: number, events: GameEvent[], said?: string): Outcome {
  const from = state.nextId;
  let outcome: Outcome;
  const listener = state.settlers.find((s) => s.id === listenerId) ?? pick(state, awake(state));
  if (countAnswer(state, listener)) {
    const craft = CRAFTS.shrine;
    pushLog(state, 'story', `${listener.name} est désormais la ${craft.title.toLowerCase()} : c’est à ${listener.name} que tu parles le plus souvent.`);
    milestone(state, listener, 'Est la voix du sanctuaire, à qui parle le créateur');
  }
  if (communion.idea && !communion.target) {
    const answer = (text: string): void => {
      say(listener, text, 6);
      pushLog(state, 'settler', `${listener.name} : ${text}`);
    };
    const idea = communion.idea;
    const cost = whisperCost(state);
    const result = whisper(state, idea, listener.id, events);
    if (result.ok) {
      remember(state, listener, `Le créateur lui a soufflé une idée : « ${state.notion?.name} »`);
      answer(communion.reply || voiced(state, [['Oooh ! *hoche la tête*'], ['Idée ! Bon !'], ['Quelle idée ! Je cours le dire aux autres.']]));
      pushLog(state, 'system', `💡 « ${state.notion?.name} » : l’idée part de ${listener.name} et va faire le tour du village (${cost} ✨).`);
      outcome = 'sown';
    } else if (result.reason === 'busy') {
      answer(voiced(state, [['Hou… *montre sa tête*'], ['Déjà idée ! Attends !'], [`On parle encore tous de « ${state.notion?.name} »… une idée à la fois !`]]));
      pushLog(state, 'system', `Une idée circule déjà (« ${state.notion?.name} ») : attends qu’elle ait fait le tour du village.`);
      outcome = 'busy';
    } else if (result.reason === 'inspiration') {
      answer(voiced(state, [['Mmh ? *plisse les yeux*'], ['Flou… quoi ?'], ['Je sens une idée… mais elle m’échappe.']]));
      pushLog(state, 'system', `Il te manque ${result.lacking} ✨ d’inspiration pour souffler cette idée (coût : ${cost} ✨).`);
      outcome = 'poor';
    } else {
      answer(voiced(state, [['Hin hin !'], ['Déjà ! Sait !'], ['Mais… on fait déjà comme ça !']]));
      outcome = 'known';
    }
  } else if (communion.pioneers && !communion.target && steerable(state)) {
    const answer = (text: string): void => {
      say(listener, text, 6);
      pushLog(state, 'settler', `${listener.name} : ${text}`);
    };
    if (communion.pioneers === 'bless') {
      const result = bless(state, events);
      if (result.ok) {
        answer(communion.reply || 'Merci ! Les pionniers partiront le cœur léger.');
        outcome = 'blessed';
      } else if (result.reason === 'inspiration') {
        answer('Nous sentons ta bonté… mais elle n’arrive pas jusqu’à eux.');
        pushLog(state, 'system', `Il te manque ${result.lacking} ✨ d’inspiration pour bénir les pionniers (coût : ${BLESS_COST} ✨).`);
        outcome = 'poor';
      } else {
        answer(communion.reply || 'Personne ne se prépare à partir pour l’instant, mais nous leur dirons que tu veilles sur eux.');
        outcome = 'chat';
      }
    } else {
      steer(state, communion.pioneers);
      answer(communion.reply || `${capital(SITES[communion.pioneers].toward)} ? Nous le dirons aux pionniers !`);
      remember(state, listener, `Le créateur a montré la voie aux pionniers : ${SITES[communion.pioneers].toward}`);
      outcome = 'steered';
    }
  } else {
    outcome = applyIntent(state, communion, events, { speakerId: listener.id, said });
  }
  for (const entry of [...state.log]) {
    if (entry.id < from || entry.kind === 'creator') continue;
    pushChat(state, entry.kind === 'settler' ? 'settler' : 'system', entry.text);
  }
  return outcome;
}
