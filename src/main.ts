import { initExplain } from './ui/explain';
import { initKnowledge } from './ui/knowledge';
import { openIntro, startTour, takeTourWish } from './ui/guide';
import { initMenu } from './ui/menu';
import { AXIS_DEFS } from './sim/axes';
import { ENCOURAGE_COST, encourage } from './sim/civ';
import { initCivPanel } from './ui/civ';
import { Sound } from './audio/sound';
import { Chatter, canSpeak } from './llm/chatter';
import { Mind, murmurPlan } from './llm/mind';
import { Namer } from './llm/namer';
import { Scribe } from './llm/scribe';
import { loadBook, saveBook } from './llm/usage';
import { vantage } from './render/lookout';
import { Renderer } from './render/renderer';
import { applyCommunion, applyIntent, awake, sanctuaryListener } from './sim/creator';
import { absorb, addReflection, emptyLore, legendOf, lessonsFor, loadLore, saveLore, type Lore } from './save/lore';
import { bootSaves, flushSaves, hasLeft, newWorld, startSaves } from './save/saves';
import { initUpdate } from './ui/update';
import { Passage } from './ui/passage';
import { showFallen, showPlaque } from './ui/fallen';
import { YEARS, longAfter } from './sim/saga';
import { showLore } from './ui/lore';
import { catchUp, clearStorage, fastForward, loadFromStorage, saveToStorage } from './sim/save';
import { skillLook, skillName } from './sim/trails';
import { mindLed, noteModel } from './sim/run';
import { beliefFallback, foundBelief, nameFallback, namePeople, needsBelief, needsName, pushChat, ADULT_AGE, MIND_STAGES, createGame, dayNumber, needsDirection, atCrossroads, researchable, lessonCost, applyChoice, proposeFallback, proposeQuest, giveTool, manna, mindStage, pet, pushLog, say, step, teach, type ActionResult } from './sim/sim';
import { TOOLS, MANNA } from './sim/catalog';
import { WISH_COST, wishFor } from './sim/keepers';
import { WORKSHOPS, isWorkshop } from './sim/workshops';
import { SITES, bless, localDaughter, settlementById, siteOf, steer } from './sim/realm';
import { SPECIALITIES } from './sim/history';
import { enterTown, leaveTown } from './sim/towns';
import { formatPop, rankDef } from './sim/ranks';
import { of } from './sim/people';
import { capitalize } from './ui/person';
import type { GameEvent, GameState, Settler, WorkshopKind } from './sim/types';
import { PACE } from './sim/seasons';
import { pick } from './sim/world';
import { Hands } from './ui/hands';
import { initShortcuts, walking, wantsPause } from './ui/keys';
import { Absence, Newsstand } from './ui/gazette';
import { Hud, colonyTip, monumentTip } from './ui/hud';
import { placeTip } from './ui/works';
import { startIcons } from './ui/icons';
import { startSize } from './ui/size';
import { Stroll } from './ui/stroll';
import { startTips } from './ui/tips';

/** Real seconds between two steps of the world at ×1, and what each is worth over there. */
const STEP = 1 / 30;
const TICK = STEP * PACE;
const CHOICE_KEY = 'petit-peuple-mind';

const canvas = document.getElementById('world') as HTMLCanvasElement;
const renderer = ((): Renderer => {
  try {
    return new Renderer(canvas);
  } catch (e) {
    // Without a graphics card to talk to there is nothing to show: say so rather than leave a blank page.
    const why = document.createElement('p');
    why.id = 'no-picture';
    why.textContent = 'Petit Peuple a besoin de l’accélération graphique (WebGL 2). Active-la dans les réglages de ton navigateur, ou mets ton navigateur et le pilote de ta carte graphique à jour.';
    document.body.replaceChildren(why);
    throw e;
  }
})();
startSize((scale, ample) => renderer.scaleTo(scale, ample));
startIcons();
startTips();
/** What just happened in the village on screen, for the eye and the ear. */
const events: GameEvent[] = [];
/** What just happened at home while the creator is in a daughter village: it is lived, not seen. */
const afar: GameEvent[] = [];
/** Every sound of the game. Silent and harmless where the browser has no audio. */
const sound = new Sound();
// Browsers only let sound start from a gesture; any later one also wakes it up again after the tab slept.
for (const gesture of ['pointerdown', 'keydown'] as const) addEventListener(gesture, () => sound.unlock(), { capture: true, passive: true });

/** What the game remembers from one world to the next; read once the disk has given back what this browser lacked. */
let lore: Lore | null = null;
const memory = (): Lore => (lore ??= loadLore());

/** A new people is born wary of what killed the ones before, and has heard of them. */
function freshWorld(): GameState {
  const world = createGame((Math.random() * 0x7fffffff) | 0, memory().toll);
  const legend = legendOf(memory());
  if (legend) pushLog(world, 'story', legend);
  memory().worlds += 1;
  saveLore(memory());
  return world;
}

// The disk may hold a more recent game than this browser, and settings it has never seen.
await bootSaves();
const saved = loadFromStorage();
/** The home of the people: the world that is saved, that goes on whoever is looked at, and that the mind leads. */
let home = saved ?? freshWorld();
/** The world on screen: the home village, or the daughter village the creator is visiting (see towns.ts). */
let state = home;
/** When the creator left the home village for the one on screen. */
let awaySince = 0;
/** The hour of the village when it was last left, for whoever wants to know what they missed. */
let leftAt: number | null = saved ? home.time : null;
catchUp(home, Date.now());
let speed = 1;
renderer.centerOn(state.camp.x, state.camp.y);

const storedChoice = ((): string | null => {
  try {
    return localStorage.getItem(CHOICE_KEY);
  } catch {
    return null;
  }
})();
// A choice from the days when the game could be played without a mind is forgotten: one has to be picked.
const mind = new Mind(undefined, storedChoice === 'instinct' ? null : storedChoice, loadBook());
mind.onSpend = () => saveBook(mind.book);
/** The world waits behind the home screen, where the mind is chosen. */
let started = false;
/** The game is not played without a mind: the world only moves while the chosen one answers, within the day's limit. */
const minded = (): boolean => !!mind.model && !mind.capped;
/** The guided tour, with everything it points at in its place. */
function showAround(): void {
  hud.spread();
  startTour();
}
/** What the home screen offers to continue, or null for a world that has not begun. */
const resume = (): string | null =>
  home.doom.fallen ? `${home.doom.fallen.name} · leurs ruines, ${YEARS} ans après` : saved || home.time > 0 ? `${home.people ? `${home.people.name} · ` : ''}Jour ${dayNumber(home)} · ${home.settlers.length} habitants` : null;

function chooseMind(choice: string): void {
  mind.choose(choice);
  try {
    localStorage.setItem(CHOICE_KEY, choice);
  } catch {
    // The choice simply will not be remembered.
  }
}

/** Tells the player why a button did nothing, in the journal. */
function report(result: ActionResult, label: string, cost: number): void {
  sound.ui(result.ok ? 'click' : 'deny');
  if (result.ok || result.reason === 'known') return;
  if (result.reason === 'locked') {
    pushLog(state, 'system', `« ${label} » est trop avancé pour eux. Il leur manque : ${result.missing.map((id) => skillName(state, id)).join(', ')}.`);
  } else {
    pushLog(state, 'system', `Il te manque ${result.lacking} ✨ d’inspiration pour « ${label} » (coût : ${cost} ✨).`);
  }
}

/** Remarks received in batches, said one by one. */
const chatter = new Chatter();
/** Now and then, a few lines of their chronicle are told in their own voice. */
const scribe = new Scribe();
/** Asks the LLM, in one request, for the names of the places pioneers are about to found. */
const namer = new Namer();

/** Whom the eye stays with when a world begins: until a hand slides the ground, or a card opens. */
let firstMet: number | null = null;
/** The first thing one sees of a new world: the two of them, close, from where no tree stands in the way. Then they go their own ways, and one goes along. */
function meetThem(): void {
  started = true;
  // The camera of the title screen lets go first: it would take its own way back otherwise.
  renderer.cinematic = false;
  const [who] = state.settlers;
  if (!who) return;
  renderer.following = firstMet = who.id;
  renderer.aim({ zoom: innerWidth > 760 ? 2.5 : 2, ...vantage(state, who.x, who.y, renderer.eye.yaw) });
}

/** A world all new replaces the one on screen. */
function rebirth(): void {
  document.body.classList.remove('ruins');
  showPlaque(null);
  after = null;
  renderer.wild = false;
  clearStorage();
  newWorld();
  home = state = freshWorld();
  stage = mindStage(home);
  mind.setStage(stage);
  renderer.centerOn(state.camp.x, state.camp.y);
  hud.closePerson();
  hud.hush();
  chatter.clear();
  namer.clear();
}

/** The hour among the ruins, long after them: days and seasons still go by there. Null while the village lives, or has only just died. */
let after: number | null = null;
/** How long one looks at a village whose fires are going out before anything is said of it, in milliseconds. */
const SILENCE = 5200;

/** Nobody is left. Everything that lay over the village goes, and its fires with it; the page comes once one has seen. */
function silence(): void {
  stroll.stop();
  hud.closePerson();
  hud.hush();
  for (const open of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) open.close();
  document.body.classList.add('ruins');
  renderer.following = firstMet = null;
  renderer.centerOn(home.camp.x, home.camp.y, true);
  renderer.aim({ zoom: innerWidth > 760 ? 1.35 : 1.1, haste: 0.4 });
  window.setTimeout(() => started && mourn(), SILENCE);
}

/** Begins again with another people. */
function begin(): void {
  rebirth();
  started = false;
  openIntro((tour) => {
    meetThem();
    if (tour) showAround();
  });
}

/** Their village long after them, and the plaque that says whose it was. */
function wander(): void {
  const { fallen } = home.doom;
  if (!fallen || !started) return;
  const stay = (): void =>
    showPlaque({
      name: fallen.name,
      day: fallen.days,
      onRead: mourn,
      onNew: begin,
      onMenu: () => {
        showPlaque(null);
        started = false;
        hud.showHome(resume());
      },
    });
  if (after !== null) return stay();
  passage.through({ emoji: '🌿', name: `${YEARS} ans plus tard`, about: 'Personne n’a rallumé le feu.' }, () => {
    grow();
    stay();
  });
}
/** The years go by all at once. */
function grow(): void {
  if (!home.doom.fallen) return;
  after = longAfter(home.doom.fallen.time);
  renderer.wild = true;
}

/** The last page of a people: who they were, their own last words when they have a mind, and a way to begin again. */
function mourn(): void {
  const world = home;
  const fallen = world.doom.fallen;
  if (!fallen) return;
  document.body.classList.add('ruins');
  showPlaque(null);
  const card = showFallen(world, { lore: memory(), picture: renderer.picture(), onNew: begin, onLeave: wander });
  if (reflected.has(world)) return;
  reflected.add(world);
  void mind.epitaph(world).then((last) => {
    if (!last) return;
    addReflection(memory(), fallen.name, fallen.cause, fallen.days, last.lesson, last.epitaph);
    saveLore(memory());
    card.reflect(last.epitaph, last.lesson);
  });
}
const reflected = new WeakSet<GameState>();

/** Carries out of the world what went wrong in it, so that the next one knows. */
function remember(): void {
  let dirty = false;
  let fell = false;
  for (const e of home === state ? events : afar) {
    if (e.type === 'death') {
      memory().toll[e.cause] = (memory().toll[e.cause] ?? 0) + 1;
      dirty = true;
    } else if (e.type === 'fallen') fell = true;
  }
  if (home.doom.news.length) dirty = absorb(memory(), home.doom.news.splice(0)) || dirty;
  if (dirty) saveLore(memory());
  if (fell) {
    settle(home);
    saveToStorage(home);
    silence();
  }
}

const hud = new Hud({
  teach: (id) => {
    const done = teach(state, id, events);
    report(done, skillName(state, id), lessonCost(state));
    if (done.ok) spread(`${skillLook(state, id).emoji} ${skillName(state, id)}`);
  },
  gift: (id) => {
    const done = giveTool(state, id, events);
    report(done, TOOLS[id].name, TOOLS[id].inspirationCost);
    if (done.ok) spread(`${TOOLS[id].emoji} ${TOOLS[id].name}`);
  },
  wish: (kind) => {
    const done = wishFor(state, kind);
    if (done.ok || done.reason === 'inspiration') report(done, WORKSHOPS[kind].name, WISH_COST);
    else {
      if (done.reason === 'room') pushLog(state, 'system', `Il n’y a plus de place au bord de l’eau pour ${WORKSHOPS[kind].the}.`);
      sound.ui('deny');
    }
  },
  manna: () => report(manna(state, events), 'Manne', MANNA.inspirationCost),
  speed: (multiplier) => (speed = multiplier),
  start: (choice, fresh) => {
    chooseMind(choice);
    if (fresh) rebirth();
    else if (home.doom.fallen) {
      // They have been gone for a long time already.
      renderer.cinematic = false;
      renderer.centerOn(home.camp.x, home.camp.y);
      renderer.aim({ zoom: innerWidth > 760 ? 1.35 : 1.1 });
      renderer.arrive();
      mourn();
    }
    // A world that has not begun yet opens on a short introduction, and a tour for whoever wants one.
    const tour = takeTourWish();
    if (tour || home.time > 0) {
      started = true;
      presence.back(home.time);
      const since = leftAt;
      leftAt = null;
      if (tour) showAround();
      // The village first, for a breath; then what it did without its creator.
      else if (!fresh && since !== null && !home.doom.fallen && newsstand.missed(since)) window.setTimeout(() => newsstand.open(), 900);
    } else
      openIntro((tour) => {
        meetThem();
        if (tour) showAround();
      });
  },
  home: () => {
    saveToStorage(home);
    started = false;
    hud.showHome(resume());
  },
  say: (text) => void speak(text),
  commune: (text, asIdea) => void commune(text, asIdea),
  limit: (requests) => {
    mind.book.limit = requests;
    saveBook(mind.book);
  },
  talk: (talk) => {
    mind.book.talk = talk;
    saveBook(mind.book);
  },
  // From the world map: the creator's hand over the pioneers. The realm says in the journal what came of it.
  steer: (kind) => sound.ui(steer(home, kind, true) ? 'click' : 'deny'),
  bless: () => sound.ui(bless(home, home === state ? events : afar).ok ? 'click' : 'deny'),
  look: (id) => {
    const settler = state.settlers.find((s) => s.id === id);
    if (!settler) return;
    sound.ui('open');
    meet(id);
  },
  follow: (id) => (renderer.following = id),
  stroll: () => stroll.toggle(),
  gazette: (since) => {
    sound.ui('open');
    newsstand.open(since);
  },
  visit: (x, y, close) => {
    renderer.following = null;
    renderer.centerOn(x, y, close);
    // Near enough to see who is at it, and from where nothing stands in the way.
    if (close) renderer.aim({ zoom: Math.max(2, renderer.eye.zoom), ...vantage(state, x, y, renderer.eye.yaw) });
  },
  enter: (id) => travel(id),
  ui: (kind) => sound.ui(kind),
}, sound);

/** Goes to someone and stays with them, close enough to see what they are at; their card says the rest. */
function meet(id: number): void {
  renderer.following = id;
  const who = renderer.standing(id);
  const { eye } = renderer;
  // From where neither a house nor a tree stands in the way.
  if (who) renderer.aim({ zoom: Math.max(2.2, eye.zoom), ...vantage(state, who.x, who.y, eye.yaw) });
  hud.showPerson(id);
  hud.showFollowed(id);
}

/** What is taught in a daughter village is known at home the same evening: the journal there says where it came from. */
function spread(what: string): void {
  if (state !== home) pushLog(home, 'learn', `Une nouvelle arrive ${of(state.people?.name ?? 'loin')} : ${what}. Ici aussi, on essaie dès ce soir.`);
}

/** Puts a world on screen: the home village or one of its daughters. The one that was there is left as it is. */
function settle(next: GameState): void {
  if (next === state) return;
  if (state === home) awaySince = home.time;
  else leaveTown(home, state);
  state = next;
  // Nothing sad happens at home while the creator is elsewhere: they wait, as they do for whoever closes the game.
  home.away = state !== home;
  events.length = afar.length = 0;
  hud.closePerson();
  hud.hush();
  chatter.clear();
  speaking.clear();
  firstMet = null;
  renderer.following = null;
  renderer.thinking = null;
  renderer.centerOn(state.camp.x, state.camp.y);
  renderer.aim({ zoom: innerWidth > 760 ? 1.5 : 1.2 });
  renderer.arrive();
  hud.update(state, mind, speed, awaySince);
}

const passage = new Passage();
/** Goes to a village, through the clouds: a daughter by its settlement, the first one again with 0. */
function travel(id: number, then?: () => void): void {
  if (passage.on || !started) return;
  const d = id ? settlementById(home, id) : null;
  if (id ? !d || state.town?.id === id : state === home) return then?.();
  stroll.stop();
  sound.ui('open');
  const about = d
    ? { emoji: SITES[d.local ? 'island' : siteOf(home, d.site).kind].emoji, name: d.name, about: `${capitalize(rankDef(d.rank).a)} de ${formatPop(Math.floor(d.pop))} habitants · ${SPECIALITIES[d.speciality].label}` }
    : { emoji: '🏡', name: home.people?.name ?? 'Ton village', about: 'Le premier village' };
  passage.through(about, () => {
    if (state !== home) leaveTown(home, state);
    const next = d ? enterTown(home, d.id) : home;
    if (!next) return sound.ui('deny');
    // Since when nobody has looked here: the last visit, or the day one left home.
    const since = d ? (next.town?.left ?? 0) : awaySince;
    settle(next);
    const missed = since ? newsstand.missed(since) : null;
    if (missed) hud.welcomeBack(missed);
    saveToStorage(home);
    then?.();
  });
}

/** What happened while nobody was looking, on one page. */
const newsstand = new Newsstand({
  state: () => state,
  meet: (id) => {
    sound.ui('open');
    meet(id);
  },
});
const presence = new Absence();
/** A sign of life: whoever has been away for a while is told that there is news. Strolling is watching without touching: it counts once it ends. */
function present(): void {
  if (!started || stroll.on) return;
  const since = presence.back(state.time);
  const missed = since === null ? null : newsstand.missed(since);
  if (missed) hud.welcomeBack(missed);
}
for (const sign of ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const) addEventListener(sign, present, { passive: true });

/** Leaves the eye to wander by itself. */
const stroll: Stroll = new Stroll({
  state: () => state,
  renderer,
  meet: (id) => {
    stroll.stop();
    sound.ui('open');
    meet(id);
  },
  turned: (on) => {
    if (!on) return present();
    hud.bare(false);
    hud.closePerson();
    hud.showTip(null);
  },
  ui: (kind) => sound.ui(kind),
});

/** The creator speaks: a settler listens, a mind interprets, the rules decide. */
async function speak(text: string): Promise<void> {
  const world = state;
  if (!minded()) return sound.ui('deny');
  sound.ui('send');
  pushLog(world, 'creator', `Toi : ${text}`);
  const listener = pick(world, awake(world));
  renderer.thinking = mind.status === 'connected' ? listener.id : null;
  // With a mind to ask, the answer takes a moment: the journal says who is finding their words.
  hud.hearing = renderer.thinking === null ? null : listener.name;
  let intent: Awaited<ReturnType<typeof mind.interpret>>;
  try {
    intent = await mind.interpret(world, text, listener);
  } finally {
    renderer.thinking = null;
    hud.hearing = null;
  }
  if (world !== state) return; // a new world was started meanwhile
  // The settler who listened is the one who answers, and who will remember it.
  const outcome = applyIntent(world, intent, events, { speakerId: listener.id, said: text });
  if (outcome === 'locked' || outcome === 'poor') sound.ui('deny');
}

/** At the sanctuary, the creator and the settler who keeps it talk; an idea may be whispered. */
async function commune(text: string, asIdea: boolean): Promise<void> {
  const world = state;
  const listener = sanctuaryListener(world);
  if (!listener) return;
  if (!minded()) return sound.ui('deny');
  sound.ui('send');
  pushChat(world, 'creator', text);
  pushLog(world, 'creator', `Toi, au sanctuaire : ${text}`);
  hud.waiting = listener.name;
  renderer.thinking = mind.status === 'connected' ? listener.id : null;
  try {
    const communion = await mind.commune(world, text, listener, asIdea);
    if (world === state) applyCommunion(world, communion, listener.id, events, text);
  } finally {
    hud.waiting = null;
    renderer.thinking = null;
  }
}

/** Their belief and their name are theirs to find: the LLM speaks for them, the game's own lists stand in without one. */
let finding = false;
async function findIdentity(): Promise<void> {
  if (finding || mind.status === 'searching' || mind.warming) return;
  const world = home;
  finding = true;
  try {
    if (needsBelief(world)) {
      const belief = await mind.belief(world);
      if (world !== home || !needsBelief(world)) return;
      if (!belief || !foundBelief(world, { ...belief, by: 'llm' })) beliefFallback(world);
    } else if (needsName(world)) {
      const name = await mind.peopleName(world);
      if (world !== home || !needsName(world)) return;
      if (!name || !namePeople(world, name, 'llm')) nameFallback(world);
    }
  } finally {
    finding = false;
  }
}

/** From the first day, what they do next is theirs to decide: the LLM picks a subject within their reach or undertakes something of its own; the game only when it stays silent. */
let pondering = false;
let ponderedAt = 0;
async function chooseSubject(): Promise<void> {
  home.led = started && !!mind.model && !mind.capped && !document.hidden;
  // One question per need, and never two in a row: a mind that gave no usable answer is not asked again at once.
  if (pondering || !home.led || mind.busy || !atCrossroads(home) || performance.now() - ponderedAt < 20_000) return;
  const options = researchable(home);
  pondering = true;
  ponderedAt = performance.now();
  const world = home;
  try {
    const asked = mind.model && !mind.capped;
    const pick = await mind.path(world, options, lessonsFor(memory()));
    if (world !== home || !atCrossroads(world) || (!pick && !asked)) return;
    // What it decided is applied as it is; what it got wrong stays its own, and it is told why.
    applyChoice(world, pick);
  } finally {
    pondering = false;
  }
}

/** History has begun and nothing is being pursued: the LLM leads, the game's own list stands in without one. */
let choosing = false;
async function chooseDirection(): Promise<void> {
  // With a mind of their own, `chooseSubject` settles every crossroads; this is the game standing in.
  if (choosing || pondering || home.led || !needsDirection(home)) return;
  choosing = true;
  const world = home;
  try {
    const idea = await mind.direction(world);
    if (world !== home || !needsDirection(world)) return;
    if ((!idea || !proposeQuest(world, idea)) && !mindLed(world)) proposeFallback(world);
  } finally {
    choosing = false;
  }
}

/**
 * Now and then, with an LLM, settlers say what is on their minds. One request
 * brings back remarks for several of them (each request has a fixed cost that
 * a single line would not be worth), and `chatter` hands them out afterwards.
 */
async function murmur(): Promise<void> {
  const plan = murmurPlan(mind.effort, mind.book.talk);
  // Not now: look again soon rather than wait a whole turn for a mind that is only waking up or busy.
  chatter.rest(10);
  if (document.hidden || speed === 0 || !started || !mind.model || mind.busy || mind.capped) return;
  const world = state;
  const up = world.settlers.filter((s) => s.task.kind !== 'sleep');
  if (!up.length) return;
  if (hud.communing) {
    // At the sanctuary a settler speaks to the creator, there and then: one line, in the conversation.
    const quiet = up.filter(canSpeak);
    const settler = quiet[Math.floor(Math.random() * quiet.length)];
    if (!settler) return;
    chatter.rest(plan.sanctuary);
    const line = await mind.murmur(world, settler, true);
    if (!line || world !== state) return;
    if (!settler.say) say(settler, line, 6);
    pushChat(world, 'settler', `${settler.name} : ${line}`);
    return;
  }
  chatter.rest(plan.every);
  // Chance picks who speaks; it is not the simulation's own, so that listening never changes what happens.
  for (let i = up.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [up[i], up[j]] = [up[j] as Settler, up[i] as Settler];
  }
  const chosen = up.slice(0, plan.batch);
  // A village smaller than the batch still fills it, two remarks each at most.
  const lines = await mind.murmurs(world, chosen, Math.min(plan.batch, chosen.length * 2));
  if (world === state) chatter.add(world, lines);
}

/** What was written over each head at the last frame, to tell a new line from one still up. */
const speaking = new Map<number, string>();
/** Gives a voice to every bubble that has just appeared. */
function voices(): void {
  for (const id of speaking.keys()) if (!renderer.heard.has(id)) speaking.delete(id);
  for (const [id, { text }] of renderer.heard) {
    if (speaking.get(id) === text) continue;
    speaking.set(id, text);
    const who = state.settlers.find((s) => s.id === id);
    if (who) sound.babble(id, text, who.age < ADULT_AGE, renderer.earshot(id));
  }
}

// Look around the machine now, then regularly; more often while the player is choosing.
void mind.refresh();
let sinceLook = 0;
setInterval(() => {
  sinceLook += 3;
  if (mind.busy || (sinceLook < 15 && !hud.choosing)) return;
  sinceLook = 0;
  void mind.refresh();
}, 3000);
mind.onModel = (model, previous) => {
  if (previous) pushLog(home, 'story', `L’esprit de ton peuple grandit : il pense désormais avec ${model}.`);
};
setInterval(() => started && saveToStorage(home), 10_000);
addEventListener('pagehide', () => saveToStorage(home));
startSaves({ state: () => home, started: () => started });
initMenu({ now: () => renderer.graphics, choose: (q) => renderer.setQuality(q) });
initUpdate({
  save: () => {
    saveToStorage(home);
    return flushSaves();
  },
});
document.getElementById('home-lore')?.addEventListener('click', () =>
  showLore(
    memory(),
    () => {
      lore = emptyLore();
      saveLore(lore);
    },
    home.settlers.length ? home : undefined,
  ),
);
const greet = (id: number): void => {
  sound.ui('open');
  meet(id);
};
initExplain(document.getElementById('journal') as HTMLElement, () => state, greet);
// Those the tree of knowledge speaks of live in the first village.
initKnowledge(() => home, (id) => (state === home ? greet(id) : travel(0, () => greet(id))));
initCivPanel({ state: () => home, encourage: (axis) => report(encourage(home, axis), `Encourager ${AXIS_DEFS[axis].name}`, ENCOURAGE_COST) });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saveToStorage(home);
});
addEventListener('resize', () => renderer.resize());
addEventListener('keydown', (e) => {
  if (!wantsPause(e, e.target as Element | null, walking())) return;
  e.preventDefault();
  speed = speed === 0 ? 1 : 0;
});

const pace = (multiplier: number) => (): void => {
  speed = multiplier;
  sound.ui('click');
};
/** What a key opens stands in the interface, which has to be back for it. */
const back = (run: () => void) => (): void => {
  stroll.stop();
  run();
};
const press = (id: string): (() => void) => back(() => document.getElementById(id)?.click());
initShortcuts({
  1: pace(1), 2: pace(2), 3: pace(4),
  m: press('to-map'), b: press('to-works'), c: press('to-civ'), j: press('to-journal'), p: press('to-folk'), t: back(() => hud.togglePanel()),
  g: back(() => {
    if (!started) return;
    sound.ui('open');
    newsstand.open();
  }),
  h: back(() => hud.bare()), f: () => started && stroll.toggle(),
});

// ------------------------------------------------------------- pointer

/** The card for whatever landmark is under the pointer, or null. */
function landmarkTip(x: number, y: number): string | null {
  const mark = renderer.landmarkAt(state, x, y);
  return !mark ? null : 'building' in mark ? (monumentTip(mark.building) ?? placeTip(state, mark.building)) : colonyTip(state);
}

/** When the hamlet across the island was last pressed. */
let colonyAt = -1e4;
/** The place whose card a finger last brought up, and when. */
let touched: WorkshopKind | null = null;
let touchedAt = -1e4;
const canHover = matchMedia('(hover: hover)');
const hands = new Hands(canvas, renderer, {
  hover(at) {
    if (!at || stroll.on) {
      hud.showTip(null);
      return;
    }
    const settler = renderer.settlerAt(state, at.x, at.y);
    const tip = settler ? null : landmarkTip(at.x, at.y);
    canvas.classList.toggle('pointing', !!settler || tip !== null || (!state.doom.fallen && renderer.shrineAt(state, at.x, at.y)));
    // Under a finger there is no hovering: a tap shows the card, and it stays until the next one.
    if (!at.touch) hud.showTip(tip, at.x, at.y);
  },
  tap(x, y) {
    const settler = renderer.settlerAt(state, x, y);
    // While strolling, a touch only brings the buttons back, unless it is for someone: then one stops by their side.
    if (stroll.on && !settler) return;
    if (settler) {
      if (stroll.on) stroll.stop();
      // Whoever was being followed leaves their place.
      if (renderer.following !== null) renderer.following = settler.id;
      // A cuddle, and a closer look at who they are.
      pet(state, settler.id, events);
      if (hud.person !== settler.id) sound.ui('open');
      hud.showPerson(settler.id);
    } else if (!state.doom.fallen && renderer.shrineAt(state, x, y)) hud.openShrine();
    else {
      hud.closePerson();
      // A building of their own, or the daughter village: its name and its story. Pressed twice, the village is entered.
      const mark = renderer.landmarkAt(state, x, y);
      const twice = !!mark && 'colony' in mark && performance.now() - colonyAt < 600;
      colonyAt = mark && 'colony' in mark ? performance.now() : 0;
      if (twice) {
        hud.showTip(null);
        const hamlet = localDaughter(state);
        if (hamlet) travel(hamlet.id);
        return;
      }
      // A place of every day opens its page: at once for a pointer, which has read its card already, at the second touch for a finger.
      const place = mark && 'building' in mark && isWorkshop(mark.building.kind) ? mark.building.kind : null;
      if (place && !state.doom.fallen && (canHover.matches || (place === touched && performance.now() - touchedAt < 6000))) {
        hud.showTip(null);
        hud.openWorks(place);
        return;
      }
      [touched, touchedAt] = [place, performance.now()];
      hud.showTip(landmarkTip(x, y), x, y);
    }
  },
});

// ---------------------------------------------------------------- loop

let last = performance.now();
let acc = 0;
let hudTimer = 0;
let stage = mindStage(home);
mind.setStage(stage);
let wasCapped = false;

function frame(now: number): void {
  let elapsed = (now - last) / 1000;
  last = now;
  // The player is leaving: what is being written is what is on the screen.
  if (hasLeft()) return void requestAnimationFrame(frame);
  if (elapsed > 0.5) {
    // The tab was in the background: the village lived on meanwhile.
    if (speed > 0 && started && minded()) {
      fastForward(home, elapsed * speed * PACE);
      if (state !== home) fastForward(state, elapsed * speed * PACE);
      // What was waiting to be said has aged with the village.
      chatter.tick(elapsed);
    }
    elapsed = 0;
  }
  // Without its mind, the world stands still.
  const alive = started && minded();
  if (alive) acc += elapsed * speed;
  let guard = 0;
  while (acc >= STEP && guard++ < 20) {
    if (state !== home) step(home, TICK, afar);
    step(state, TICK, events);
    acc -= STEP;
    // Their record: which model thought for them, and for how long.
    if (home.led && mind.model) noteModel(home, mind.model, TICK);
  }
  if (acc >= STEP) acc = 0;
  const playing = alive && speed > 0;
  // Before the game begins, the island behind the menu is heard as well as seen.
  if (after !== null) after += elapsed * PACE;
  const shown = after === null ? state : { ...state, time: after };
  sound.update(shown, elapsed, playing || !started, renderer.listen());
  remember();
  afar.length = 0;
  // The home village has grown up to the hamlet one was visiting: they are one now, and one is in it.
  if (state !== home && !settlementById(home, state.town!.id)) travel(0);
  if (events.length) {
    renderer.emit(events);
    sound.emit(events);
    hud.tell(events);
    stroll.tell(events);
    events.length = 0;
  }
  if (playing) {
    chatter.tick(elapsed);
    const remark = chatter.next(state, murmurPlan(mind.effort, mind.book.talk).gap);
    if (remark) say(remark.settler, remark.text, 6);
    if (chatter.due) void murmur();
    // The chronicle is rewritten rarely, several entries at once, and never behind a hidden tab.
    scribe.tick(elapsed);
    if (scribe.due && !document.hidden) void scribe.write(home, mind);
    namer.tick(elapsed);
    if (namer.due && !document.hidden) void namer.name(home, mind);
  }
  if (started) voices();
  if (started) hands.tick(elapsed);
  if (!started) stroll.stop();
  stroll.tick(elapsed, playing);
  // The eye leaves whoever's card is closed.
  if (stroll.on || hud.person !== null) firstMet = null;
  if (!stroll.on && renderer.following !== null && renderer.following !== hud.person && renderer.following !== firstMet) renderer.following = null;
  hud.showFollowed(stroll.on ? null : renderer.following);
  renderer.cinematic = !started;
  renderer.covered = hud.mapping;
  renderer.selected = hud.person;
  // On a phone the card takes the lower half, or the sheet, or the menu: what one looks at stands in what is left.
  renderer.lift = innerWidth > 760 ? 0 : !started ? 0.12 : hud.person !== null || document.body.classList.contains('sheet') ? 0.4 : 0;
  const dressed = started && !stroll.on && !document.body.classList.contains('bare');
  renderer.headroom = dressed ? hud.headroom : 0;
  renderer.sheets = dressed ? hud.sheets : [];
  renderer.draw(shown, elapsed);
  hudTimer -= elapsed;
  if (hudTimer <= 0) {
    hudTimer = 0.2;
    const now = mindStage(home);
    if (now > stage) pushLog(home, 'story', `Ton peuple entre dans un nouvel âge : ${MIND_STAGES[now]}.`);
    stage = now;
    mind.setStage(stage);
    void chooseSubject();
    if (alive) void chooseDirection();
    if (alive) void findIdentity();
    if (mind.capped && !wasCapped) pushLog(state, 'system', 'Limite du jour atteinte : le monde attend jusqu’à demain.');
    wasCapped = mind.capped;
    hud.update(state, mind, speed, awaySince);
  }
  requestAnimationFrame(frame);
}
mind.onChange = () => hud.update(state, mind, speed, awaySince);
hud.update(state, mind, speed);
// They were gone when the game was last closed: their island had all the time it needs.
grow();
hud.showHome(resume());
requestAnimationFrame(frame);

if (import.meta.env.DEV) {
  // Handy in the browser console while developing.
  Object.assign(window, {
    game: {
      get state() {
        return state;
      },
      get home() {
        return home;
      },
      travel,
      mind,
      renderer,
      hud,
      stroll,
      sound,
      chatter,
      scribe,
      namer,
      skip: (seconds: number) => {
        fastForward(home, seconds);
        if (state !== home) fastForward(state, seconds);
      },
    },
  });
}
