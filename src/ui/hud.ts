import { Atlas } from './atlas';
import { Composer, MessageScroller, chatLine, emptyState, escapeHtml, gallery, journalLine, prayerLine, relay, typing } from './chat';
import { explain, topics } from './explain';
import { factHtml, sourceAnchor } from './facts';
import { Herald, newsOf, returnOf, type News } from './herald';
import { portraitOf } from './icons';
import { capitalize, personBody, personHead, type Side } from './person';
import { Roster } from './roster';
import { raiseSheet } from './sheet';
import { Stores } from './stores';
import { Works } from './works';
import './hud.css';
import { CHANNELS, type Channel, type UiSound } from '../audio/sound';
import { TALKING, type Mind } from '../llm/mind';
import { PROVIDERS } from '../llm/providers';
import { LIMITS, TALKS, compact, spentInAll, spentToday, type Talk, type Tally } from '../llm/usage';
import { EFFECT_LABELS, ERAS, MANNA, SKILLS, SKILL_IDS, TOOLS, TOOL_IDS, leverOf, type SkillId, type ToolId } from '../sim/catalog';
import { ownTree, skillLook, trailFor } from '../sim/trails';
import { knowledgeCount, knowledgeTree } from '../sim/knowledge';
import { pictureFor, questPicture } from '../sim/pictures';
import { syncKnowledgeMap } from './knowledge';
import { leaveBeside, sure } from './dialog';
import { HISTORY_AGES, MONUMENTS, SPECIALITIES, annalDate, monumentCost, monuments } from '../sim/history';
import { newsworthy, type Gazette } from '../sim/gazette';
import { WISH_COST } from '../sim/keepers';
import { LAST_RANK, RANKS, formatPop, missingNeeds, needLabel, population, rankDef } from '../sim/ranks';
import { DAY_LENGTH, SEASONS, SEASON_DAYS, SEASON_IDS, seasonOf, seasonProgress, yearNumber } from '../sim/seasons';
import {
  dayNumber,
  dayPhase,
  hasTool,
  housing,
  sanctuary,
  whisperCost,
  isNight,
  knows,
  missingFor,
  skillStatus,
  needsResearch,
  lessonCost,
  researchGoal,
} from '../sim/sim';
import { SITES, localDaughter, realmPopulation, settlementById, siteOf } from '../sim/realm';
import { SOURCES } from '../sim/sources';
import type { Building, GameEvent, GameState, LogEntry, SiteKind, WorkshopKind } from '../sim/types';
import { WORKSHOPS, WORKSHOP_KINDS, isWorkshop, placeOf, possible, wished } from '../sim/workshops';
import { homeName, homeOf } from '../sim/towns';
import { growthOf } from './places';
import type { Sheet } from '../render/bubbles';

/** The lever a skill raises, and its step on it, for its card. */
const leverTag = (id: SkillId): string => {
  const { lever, step } = leverOf(id);
  return `${lever.emoji} ${lever.name} · palier ${step + 1}/${lever.steps.length}`;
};

/** Something the creator can pass on: the thing itself in its small window, what it is, and what it costs. Every text is already escaped. */
interface Offer {
  /** The attribute that says what the button does, and to what: also the name its story is unfolded under. */
  act: string;
  emoji: string;
  name: string;
  desc: string;
  /** The tint of the small window: a gift, or a discovery of their own. */
  tone?: 'gift' | 'wonder';
  tag?: string;
  /** What is known of it, folded until asked for. */
  story?: string;
  verb: string;
  cost: number;
}

export interface HudActions {
  teach(id: SkillId): void;
  gift(id: ToolId): void;
  /** Whispers the idea of a place to the builders. */
  wish(kind: WorkshopKind): void;
  manna(): void;
  say(text: string): void;
  speed(multiplier: number): void;
  /** Leaves the home screen: play with this mind, in the saved world or a brand new one. */
  start(choice: string, fresh: boolean): void;
  /** Back to the home screen, where everything is set up. */
  home(): void;
  /** Words spoken at the sanctuary; `asIdea` whispers an idea of the creator's own. */
  commune(text: string, asIdea: boolean): void;
  /** Most requests a mind may answer in a day; 0 lifts the limit. */
  limit(requests: number): void;
  /** How often the settlers speak up on their own. */
  talk(talk: Talk): void;
  /** The creator points the next pioneers of the home village to a kind of place. */
  steer(kind: SiteKind): void;
  /** The creator blesses the pioneers getting ready, on the road, or just settled. */
  bless(): void;
  /** Goes and sees a place of the village, from close by if one wants to see who is there. */
  visit(x: number, y: number, close?: boolean): void;
  /** Walks into a village: one of the daughters, or the first one, which is 0. */
  enter(id: number): void;
  /** Goes and sees someone: the camera, and their card. */
  look(id: number): void;
  /** Keeps someone on screen wherever they go, or lets go of them. */
  follow(id: number | null): void;
  /** The interface steps aside, and the eye wanders through the village. */
  stroll(): void;
  /** Opens the gazette, on what happened since a given moment or on the last few days. */
  gazette(since?: number): void;
  /** A little sound for something the player just did in the interface. */
  ui(kind: UiSound): void;
}

/** The sound settings, as the sound module keeps (and remembers) them. Levels go from 0 to 1. */
export interface SoundSettings {
  muted: boolean;
  volume: number;
  level(channel: Channel): number;
  setLevel(channel: Channel, value: number): void;
}

/** Puts a slider where it belongs; its track is filled up to there (see menu.css). */
function slide(input: HTMLInputElement, percent: number): void {
  if (input.value !== String(percent)) input.value = String(percent);
  input.style.setProperty('--at', String(percent / 100));
}

const sourceLink = (id: SkillId): string => sourceAnchor(SOURCES[id]);

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Élément manquant : #${id}`);
  return node as T;
}

/** The DOM around the canvas. It only reads the game; every change goes through `actions`. */
export class Hud {
  private readonly last = new Map<HTMLElement, string>();
  private readonly stores = new Stores(el('resources'), el('purse'));
  private readonly herald = new Herald((what) => this.follow(what));
  private readonly clock = el('clock');
  private readonly speedBox = el('speed');
  private readonly prayers = el('prayers');
  private readonly research = el('research');
  private readonly teachable = el('teachable');
  /** The offers whose story is unfolded. */
  private readonly unfolded = new Set<string>();
  private readonly toTeach = el<HTMLButtonElement>('to-teach');
  private readonly talk = el('talk');
  private readonly toJournal = el<HTMLButtonElement>('to-journal');
  private readonly journal = el('journal');
  /** When each recent line was first seen here, in the page's own milliseconds: it stays as long as a reader needs, whatever the pace of the village. */
  private readonly told = new Map<number, number>();
  /** The last line seen while the talk was in sight: what came since is counted on the scroll. */
  private seenTo = 0;
  /** The world whose journal is being told: what another one had already written is no news. */
  private read: GameState | null = null;
  /** The lines of the journal as they stand on screen, by what they were written from. */
  private lines: ReadonlyMap<string, Element> = new Map();
  private readonly input = el<HTMLTextAreaElement>('say-input');
  private readonly homeDialog = el<HTMLDialogElement>('home');
  private readonly homeProviders = el('home-providers');
  private readonly homeNote = el('home-note');
  private readonly homeNeed = el('home-need');
  private readonly mindWait = el('mind-wait');
  private readonly paused = el<HTMLButtonElement>('paused');
  private readonly homeUsage = el('home-usage');
  private readonly homeLimit = el<HTMLSelectElement>('home-limit');
  private readonly homeTalk = el<HTMLSelectElement>('home-talk');
  private readonly homeMute = el<HTMLInputElement>('home-mute');
  private readonly homeVolume = el<HTMLInputElement>('home-volume');
  private readonly homeLevels = CHANNELS.map((c) => [c, el<HTMLInputElement>(`home-${c}`)] as const);
  private readonly brand = el('brand');
  private readonly popBox = el('pop');
  private readonly popChip = el<HTMLButtonElement>('pop-chip');
  private readonly popCount = el('pop-count');
  private readonly rankCard = el('rank-card');
  private readonly toMap = el<HTMLButtonElement>('to-map');
  private readonly goBack = el<HTMLButtonElement>('go-back');
  private readonly toWorks = el<HTMLButtonElement>('to-works');
  private readonly works: Works;
  private readonly atlas: Atlas;
  private readonly toKnowledge = el<HTMLButtonElement>('to-knowledge');
  /** What the tree's chip last counted, and for which world: only a discovery made while watching makes it glow. */
  private counted: { of: GameState; done: number } | null = null;
  private readonly toShrine = el<HTMLButtonElement>('to-shrine');
  private readonly shrine = el<HTMLDialogElement>('shrine');
  private readonly shrineTitle = el('shrine-title');
  private readonly shrineDesc = el('shrine-desc');
  private readonly shrineNotion = el('shrine-notion');
  private allCustoms = false;
  /** Pixels the top bar takes, down from the edge of the screen. */
  headroom = 0;
  /** What the panels cover of the picture, in pixels, as of the last update. */
  sheets: Sheet[] = [];
  private readonly shrineChat = new MessageScroller(el('shrine-chat'));
  private readonly shrineInput = el<HTMLTextAreaElement>('shrine-input');
  private shrineComposer!: Composer;
  private readonly shrineIdea = el<HTMLButtonElement>('shrine-idea');
  private readonly shrineVoice = el<HTMLInputElement>('shrine-voice');
  private readonly shrineTabs = el('shrine-tabs');
  private readonly shrineTalk = el('shrine-talk');
  private readonly shrineAnnals = el('shrine-annals');
  private readonly tip = el('tip');
  private readonly roster = new Roster((id) => this.actions.look(id));
  private readonly personFollow = el<HTMLButtonElement>('person-follow');
  private readonly personCard = el('person');
  private readonly personHead = el('person-head');
  private readonly personBody = el('person-body');
  private readonly personTabs = el('person-tabs');
  /** The side of the card one is reading: it stays the same from one person to the next. */
  private side: Side = 'kin';
  /** Id of the settler whose card is open. */
  private personId: number | null = null;
  private state: GameState | null = null;
  /** Name of the settler thinking about what was just said at the sanctuary, while they do. */
  waiting: string | null = null;
  /** Name of the settler making sense of what was just said over the village, while they do. */
  hearing: string | null = null;
  /** Last line of the conversation already read aloud. */
  private spoken = 0;
  /** What the player ticked on the home screen; null until they touch it. */
  private homeChoice: string | null = null;
  private fresh = false;
  private firstFound: string | null = null;
  private mind: Mind | null = null;

  constructor(
    private readonly actions: HudActions,
    private readonly sound: SoundSettings,
  ) {
    // Whoever speaks in the journal or at the sanctuary is seen beside their words.
    gallery.of = (name) => {
      const who = this.state?.settlers.find((s) => s.name === name);
      return who ? portraitOf(who) : null;
    };
    this.works = new Works(actions);
    this.atlas = new Atlas(actions);
    this.teachable.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest('button');
      if (!button || button.disabled) return;
      const { teach, gift, wish, manna, fold, works } = button.dataset;
      if (fold) {
        if (!this.unfolded.delete(fold)) this.unfolded.add(fold);
        actions.ui('click');
        if (this.state) this.set(this.teachable, this.teachableHtml(this.state));
        this.teachable.querySelector<HTMLElement>(`[data-fold="${fold}"]`)?.focus({ preventScroll: true });
      } else if (teach) actions.teach(teach as SkillId);
      else if (gift) actions.gift(gift as ToolId);
      else if (wish) actions.wish(wish as WorkshopKind);
      else if (works) this.works.open(works as WorkshopKind | ToolId);
      else if (manna) actions.manna();
    });
    this.speedBox.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest('button');
      if (!button?.dataset.speed) return;
      // On a phone only the current pace shows: a tap on it moves on to the next one.
      const next = (narrow() ? (button.nextElementSibling ?? this.speedBox.firstElementChild) : button) as HTMLElement;
      const speed = Number(next.dataset.speed);
      actions.speed(speed);
      actions.ui('click');
      this.showSpeed(speed);
      next.focus({ preventScroll: true });
    });
    this.paused.addEventListener('click', () => {
      actions.speed(1);
      actions.ui('click');
      this.showSpeed(1);
    });
    new Composer(el<HTMLFormElement>('say'), (text) => actions.say(text));
    el('to-home').addEventListener('click', () => actions.home());
    this.toTeach.addEventListener('click', () => this.togglePanel());
    el('panel-close').addEventListener('click', () => this.togglePanel());
    document.body.classList.toggle('folded', stored(PANEL_KEY) === 'shut');
    this.toJournal.addEventListener('click', () => this.unrollJournal());
    el('talk-close').addEventListener('click', () => this.tuckTalk(true));
    this.talk.classList.toggle('shut', stored(TALK_KEY) === 'shut');
    this.journal.addEventListener('click', (e) => {
      const { id } = (e.target as Element).closest('button') ?? {};
      if (id === 'to-gazette') actions.gazette();
      else if (id === 'journal-close') this.unrollJournal(false);
    });
    // On a phone one prayer shows, and the others behind it: a touch spreads them out, another puts them away.
    this.prayers.addEventListener('click', () => this.prayers.classList.toggle('all'));
    this.wireEscape();
    this.wireRank();
    this.wireMap();
    el('person-close').addEventListener('click', () => this.closePerson());
    this.personTabs.addEventListener('click', (e) => {
      const tab = (e.target as Element).closest<HTMLElement>('[data-side]');
      if (tab) this.turnTo(tab.dataset.side as Side);
    });
    this.personFollow.addEventListener('click', () => {
      const on = this.personFollow.getAttribute('aria-pressed') !== 'true';
      actions.follow(on ? this.personId : null);
      this.showFollowed(on ? this.personId : null);
      actions.ui('click');
    });
    el('to-folk').addEventListener('click', () => this.toggleFolk());
    el('folk-close').addEventListener('click', () => this.toggleFolk(false));
    for (const id of ['folk-stroll', 'to-stroll']) el(id).addEventListener('click', () => actions.stroll());
    this.personCard.addEventListener('click', (e) => {
      const other = (e.target as Element).closest<HTMLElement>('[data-person]');
      if (other) this.actions.look(Number(other.dataset.person));
      const work = (e.target as Element).closest<HTMLElement>('[data-work]')?.dataset.work;
      if (work) this.works.open(work as WorkshopKind);
    });
    this.toShrine.addEventListener('click', () => this.openShrine());
    el('shrine-close').addEventListener('click', () => this.shrine.close());
    leaveBeside(this.shrine);
    this.shrineTabs.addEventListener('click', (e) => {
      const tab = (e.target as HTMLElement).closest('button')?.dataset.tab;
      if (!tab) return;
      this.showTab(tab === 'annals');
      actions.ui('click');
    });
    // Everything under the top bar starts below it, however many lines it takes at this width and with these names.
    const top = el('top');
    const measure = (): void => {
      document.documentElement.style.setProperty('--top-h', `${Math.ceil(top.offsetHeight)}px`);
      this.headroom = top.offsetTop + top.offsetHeight;
    };
    if (typeof ResizeObserver === 'function') new ResizeObserver(measure).observe(top);
    measure();
    this.shrine.addEventListener('close', () => {
      this.allCustoms = false;
      speechSynthesis?.cancel();
    });
    this.shrineNotion.addEventListener('click', (e) => {
      if (!(e.target as HTMLElement).closest('[data-all]')) return;
      this.allCustoms = true;
      if (this.state) this.updateShrine(this.state);
      actions.ui('click');
    });
    this.shrineIdea.addEventListener('click', () => {
      this.shrineIdea.setAttribute('aria-pressed', String(this.shrineIdea.getAttribute('aria-pressed') !== 'true'));
      this.shrineInput.placeholder = this.asIdea ? 'Souffle-leur une idée… « Partagez toujours le repas »' : 'Parle-leur, pose une question…';
      this.shrineInput.focus();
    });
    const composer = new Composer(el<HTMLFormElement>('shrine-form'), (text) => {
      actions.commune(text, this.asIdea);
      this.shrineIdea.setAttribute('aria-pressed', 'false');
      this.shrineInput.placeholder = 'Parle-leur, pose une question…';
    });
    this.shrineComposer = composer;
    const send = (): void => composer.flush();
    try {
      this.shrineVoice.checked = localStorage.getItem(VOICE_KEY) === '1';
    } catch {
      // Reading aloud simply starts switched off.
    }
    this.shrineVoice.addEventListener('change', () => {
      if (!this.shrineVoice.checked) speechSynthesis?.cancel();
      try {
        localStorage.setItem(VOICE_KEY, this.shrineVoice.checked ? '1' : '0');
      } catch {
        // Not remembered.
      }
    });
    this.listen(el<HTMLButtonElement>('shrine-mic'), send);
    this.homeProviders.addEventListener('change', (e) => {
      this.homeChoice = (e.target as HTMLInputElement).value;
      if (this.mind) this.updateMind(this.mind);
    });
    this.homeLimit.innerHTML = LIMITS.map(
      (n) => `<option value="${n}">${n ? `${n} messages` : 'Sans limite'}</option>`,
    ).join('');
    this.homeLimit.addEventListener('change', () => {
      actions.limit(Number(this.homeLimit.value));
      if (this.mind) this.updateMind(this.mind);
    });
    this.homeTalk.innerHTML = TALKS.map((t) => `<option value="${t}">${TALKING[t].label}</option>`).join('');
    this.homeTalk.addEventListener('change', () => {
      const talk = TALKS.find((t) => t === this.homeTalk.value);
      if (talk) actions.talk(talk);
    });
    this.homeMute.addEventListener('change', () => {
      this.sound.muted = this.homeMute.checked;
      this.showSound();
      actions.ui('click');
    });
    for (const [channel, input] of this.homeLevels) {
      input.addEventListener('input', () => {
        this.sound.setLevel(channel, Number(input.value) / 100);
        this.showSound();
      });
    }
    this.homeVolume.addEventListener('input', () => {
      this.sound.volume = Number(this.homeVolume.value) / 100;
      // Moving the slider is asking to hear something.
      if (this.sound.muted && this.sound.volume > 0) this.sound.muted = false;
      this.showSound();
      actions.ui('click');
    });
    this.showSound();
    el('home-new').addEventListener('click', async () => {
      const text = 'Une autre île, et deux petits êtres qui ne savent rien. La partie en cours reste dans « Sauvegardes » : tu pourras y revenir quand tu veux.';
      if (!(await sure({ emoji: '🌱', title: 'Un monde tout neuf ?', text, yes: 'Commencer', no: 'Pas maintenant' }))) return;
      this.fresh = true;
      this.homeDialog.close();
    });
    // The home screen is where the game starts: Escape does not skip it.
    this.homeDialog.addEventListener('cancel', (e) => e.preventDefault());
    this.homeDialog.addEventListener('close', () => {
      const choice = this.selected();
      // The game is not played without a mind: nothing starts until one answers.
      if (!choice || !this.mind?.found.some((c) => c.providerId === choice)) {
        this.homeDialog.showModal();
        return;
      }
      actions.ui('open');
      actions.start(choice, this.fresh);
    });
  }

  /** Escape puts away whatever is open over the village, one thing at a time, before it means the menu (menu.ts). */
  private wireEscape(): void {
    addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || document.querySelector('dialog[open]') || document.getElementById('tour') || document.body.classList.contains('stroll')) return;
        if (document.body.classList.contains('bare')) this.bare();
        else if (this.talk.classList.contains('open')) this.unrollJournal(false);
        else if (this.personId !== null) this.closePerson();
        else if (this.roster.open) this.toggleFolk(false);
        else return;
        e.preventDefault();
      },
      true,
    );
  }

  /** On a phone, what can be passed on is a sheet over the village: up or down. Elsewhere it is always there. */
  private sheet(up: boolean): void {
    raiseSheet(up);
    if (up) this.unrollJournal(false);
  }

  /** What can be passed on, there or put away: a choice that is kept on a computer, a sheet that comes and goes on a phone. */
  togglePanel(): void {
    const { classList } = document.body;
    const up = classList.contains('sheet') || (!narrow() && !classList.contains('folded'));
    if (!narrow()) {
      classList.toggle('folded', up);
      store(PANEL_KEY, up ? 'shut' : '');
    }
    this.sheet(!up && narrow());
    this.toTeach.setAttribute('aria-expanded', String(!up));
    this.actions.ui('click');
  }

  /** Everything that can be put away, back in its place: one is about to be shown around. */
  spread(): void {
    if (document.body.classList.contains('folded')) this.togglePanel();
    this.tuckTalk(false);
  }

  /** The words at the bottom of the screen, put away behind their scroll, or back. */
  private tuckTalk(away: boolean): void {
    if (this.talk.classList.contains('shut') === away) return;
    if (away) this.unrollJournal(false);
    this.talk.classList.toggle('shut', away);
    store(TALK_KEY, away ? 'shut' : '');
    this.actions.ui('click');
    if (this.state) this.updateJournal(this.state);
    if (away) this.toJournal.focus({ preventScroll: true });
  }

  /** The journal, from its last lines to everything it still remembers, and back. */
  unrollJournal(open = !this.talk.classList.contains('open')): void {
    if (this.talk.classList.contains('open') === open) return;
    if (open) {
      this.sheet(false);
      this.tuckTalk(false);
    }
    this.talk.classList.toggle('open', open);
    this.toJournal.setAttribute('aria-expanded', String(open));
    this.actions.ui('click');
    if (this.state) this.updateJournal(this.state);
    this.journal.scrollTop = this.journal.scrollHeight;
  }

  /** Nothing but the village, for whoever wants to look at it; the same key brings everything back. */
  bare(on = !document.body.classList.contains('bare')): void {
    document.body.classList.toggle('bare', on);
  }

  /** The great moments among what just happened, said over the village. */
  tell(events: readonly GameEvent[]): void {
    if (!this.state || this.homeDialog.open) return;
    const news = newsOf(this.state, events);
    if (news.length) this.herald.tell(news);
  }

  /** Someone is back after a while: what they missed is one press away. */
  welcomeBack(missed: Gazette): void {
    this.herald.tell([returnOf(missed)]);
  }

  /** Another world: what was about to be said of the last one no longer matters. */
  hush(): void {
    this.herald.clear();
    this.bare(false);
    // The pointer rests where the last press was: what has just come under it was not asked for.
    document.body.classList.add('landed');
    addEventListener('pointermove', () => document.body.classList.remove('landed'), { once: true });
  }

  private follow(what: NonNullable<News['opens']>): void {
    if (what === 'map') return this.openMap();
    if ('since' in what) return this.actions.gazette(what.since);
    if ('work' in what) return this.works.open(what.work);
    if ('person' in what) return this.actions.look(what.person);
    if (this.state) explain(this.state, what.topic);
  }

  /** The population chip: its card shows under the pointer, and a click (or a tap, or Enter) keeps it open. */
  private wireRank(): void {
    const pin = (open: boolean): void => {
      this.popBox.classList.toggle('open', open);
      this.popChip.setAttribute('aria-expanded', String(open));
    };
    this.popChip.addEventListener('click', () => {
      pin(!this.popBox.classList.contains('open'));
      this.actions.ui('click');
    });
    document.addEventListener('pointerdown', (e) => {
      if (!this.popBox.contains(e.target as Node)) pin(false);
    });
    this.popBox.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      pin(false);
      this.popChip.blur();
    });
  }

  private wireMap(): void {
    this.toMap.addEventListener('click', () => this.openMap());
    this.goBack.addEventListener('click', () => this.actions.enter(0));
    // The line about the realm, in the panel, opens the map too, and that of the hamlet leads into it. That panel is rewritten often: a press may begin on one button
    // and end on its successor, which is no click for the browser, so the release is listened to as well.
    for (const type of ['click', 'pointerup'] as const) {
      this.research.addEventListener(type, (e) => {
        const link = (e.target as HTMLElement).closest?.<HTMLElement>('[data-map], [data-town]');
        if (link?.dataset.town) this.actions.enter(Number(link.dataset.town));
        else if (link) this.openMap();
      });
    }
  }

  /** True while the world map is up. */
  get mapping(): boolean {
    return this.atlas.open;
  }

  /** Opens the world map over the village. */
  openMap(): void {
    if (this.atlas.open || this.toMap.hidden || this.homeDialog.open || !this.state) return;
    if (this.shrine.open) this.shrine.close();
    this.popBox.classList.remove('open');
    this.atlas.show(homeOf(this.state), this.state.town?.id);
  }

  /** The settings keep the checkbox and slider in sync. */
  private showSound(): void {
    const muted = this.sound.muted;
    const percent = Math.round(this.sound.volume * 100);
    this.homeMute.checked = muted;
    slide(this.homeVolume, percent);
    for (const [channel, input] of this.homeLevels) slide(input, Math.round(this.sound.level(channel) * 100));
  }

  private get asIdea(): boolean {
    return this.shrineIdea.getAttribute('aria-pressed') === 'true';
  }

  /** What they built and what they hold, on the page of one of them. */
  openWorks(what: WorkshopKind | ToolId): void {
    if (!this.homeDialog.open) this.works.open(what);
  }

  /** True while the player is at the sanctuary: the settlers then speak to them directly. */
  get communing(): boolean {
    return this.shrine.open;
  }

  openShrine(): void {
    if (this.shrine.open || this.toShrine.hidden || this.homeDialog.open || this.atlas.open) return;
    this.actions.ui('open');
    this.shrine.showModal();
    // A closed room forgets how far it was scrolled: the conversation is taken up where it stopped.
    this.shrineChat.toBottom();
    this.shrineInput.focus();
  }

  /** The sanctuary shows either the conversation or the chronicle. */
  private showTab(annals: boolean): void {
    this.shrineTalk.hidden = annals;
    this.shrineAnnals.hidden = !annals;
    if (!annals) this.shrineChat.toBottom();
    for (const button of this.shrineTabs.querySelectorAll('button')) {
      const on = (button.dataset.tab === 'annals') === annals;
      button.classList.toggle('on', on);
      button.setAttribute('aria-selected', String(on));
    }
    if (annals) this.shrineAnnals.scrollTop = this.shrineAnnals.scrollHeight;
    else this.shrineInput.focus();
  }

  /**
   * A small card next to the pointer for what it is on (a building of their
   * own, the daughter village); null hides it. `html` must already be escaped.
   */
  showTip(html: string | null, x = 0, y = 0): void {
    if (html === null) {
      this.tip.hidden = true;
      return;
    }
    this.set(this.tip, html);
    this.tip.hidden = false;
    // Next to the pointer, and always whole inside the window.
    const w = this.tip.offsetWidth;
    const h = this.tip.offsetHeight;
    this.tip.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, x + 14))}px`;
    this.tip.style.top = `${Math.max(8, y - h - 12 < 8 ? y + 18 : y - h - 12)}px`;
  }

  /** Id of the settler whose card is open, for the map to mark them. */
  get person(): number | null {
    return this.personId;
  }

  /** Opens the card of a settler; it then follows them until closed. */
  showPerson(id: number): void {
    // A new card is read from the top.
    if (this.personId !== id) this.personBody.scrollTop = 0;
    this.personId = id;
    this.sheet(false);
    this.unrollJournal(false);
    if (this.state) this.updatePerson(this.state);
  }

  /** Turns the card of whoever is being looked at. */
  private turnTo(side: Side): void {
    this.side = side;
    for (const tab of this.personTabs.children) {
      const on = (tab as HTMLElement).dataset.side === side;
      tab.setAttribute('aria-selected', String(on));
      if (on) this.personBody.setAttribute('aria-label', tab.textContent ?? '');
    }
    if (this.state) this.updatePerson(this.state);
    this.personBody.scrollTop = 0;
    this.actions.ui('click');
  }

  closePerson(): void {
    this.personId = null;
    this.personCard.hidden = true;
    // Whoever came from the list goes back to it.
    if (this.state) this.roster.update(this.state, false);
  }

  /** The list of everyone, in the place of whatever card was open; the same gesture puts it away. */
  toggleFolk(on = !(this.roster.open && this.personId === null)): void {
    if (on) {
      this.personId = null;
      this.personCard.hidden = true;
      this.sheet(false);
      this.unrollJournal(false);
    }
    this.roster.toggle(on);
    if (this.state) this.roster.update(this.state, false);
    this.actions.ui(on ? 'open' : 'click');
  }

  /** Whom the eye stays on, if anyone: the card says so. */
  showFollowed(id: number | null): void {
    const on = String(id !== null && id === this.personId);
    if (this.personFollow.getAttribute('aria-pressed') !== on) this.personFollow.setAttribute('aria-pressed', on);
  }

  private updatePerson(state: GameState): void {
    const s = this.personId === null ? undefined : state.settlers.find((o) => o.id === this.personId);
    if (!s) return this.closePerson();
    this.set(this.personHead, personHead(state, s));
    this.set(this.personBody, personBody(state, s, this.side));
    this.personCard.hidden = false;
  }

  /** The microphone, where the browser can turn speech into text. */
  private listen(button: HTMLButtonElement, send: () => void): void {
    const w = window as unknown as Record<string, unknown>;
    const Recognition = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => SpeechListener) | undefined;
    if (!Recognition) return;
    button.hidden = false;
    let active: SpeechListener | null = null;
    button.addEventListener('click', () => {
      if (active) return active.stop();
      const rec = new Recognition();
      rec.lang = 'fr-FR';
      rec.interimResults = true;
      rec.onresult = (e) => {
        const result = e.results[e.results.length - 1];
        if (!result) return;
        this.shrineComposer.value = result[0]?.transcript ?? '';
        if (result.isFinal) send();
      };
      rec.onend = () => {
        active = null;
        button.classList.remove('on');
      };
      rec.onerror = rec.onend;
      active = rec;
      button.classList.add('on');
      rec.start();
    });
  }

  /** Reads a settler's line aloud, without the name in front nor the gestures between asterisks. */
  private speak(text: string): void {
    if (typeof speechSynthesis === 'undefined') return;
    const words = text.replace(/^[^:]{1,24} : /, '').replace(/\*[^*]*\*/g, ' ').trim();
    if (!words) return;
    const utterance = new SpeechSynthesisUtterance(words);
    utterance.lang = 'fr-FR';
    utterance.pitch = 1.4;
    speechSynthesis.speak(utterance);
  }

  /** In a daughter village the plate changes its cloth, and the way back to the first one stands beside it, with how much happened there since. */
  private updateAbroad(state: GameState, since: number): void {
    const abroad = !!state.town;
    if (this.goBack.hidden === abroad) {
      this.goBack.hidden = !abroad;
      document.body.classList.toggle('abroad', abroad);
    }
    if (!abroad) return;
    const name = homeName(state);
    const news = homeOf(state).log.filter((e) => e.what && e.time > since);
    this.set(this.goBack.querySelector('strong')!, escapeHtml(name));
    this.set(this.goBack.querySelector('.badge')!, news.length ? String(Math.min(99, news.length)) : '');
    const last = news[news.length - 1]?.text;
    const tip = last ? `${news.length > 1 ? `${news.length} nouvelles. La dernière` : 'Une nouvelle'} : ${last}` : 'La vie y suit son cours, tranquille.';
    if (this.goBack.dataset.tip === tip && this.goBack.dataset.tipName === `Rentrer à ${name}`) return;
    this.goBack.dataset.tip = tip;
    this.goBack.dataset.tipName = `Rentrer à ${name}`;
    this.goBack.setAttribute('aria-label', `Rentrer à ${name}`);
  }

  /** The way to the tree is offered once it has a first leaf, and counts what is theirs. */
  private updateKnowledge(state: GameState): void {
    const { done, going, open } = knowledgeCount(knowledgeTree(state));
    const chip = this.toKnowledge;
    // A first search is not yet a tree: the way to it waits for something learnt.
    chip.hidden = !done;
    const badge = chip.querySelector<HTMLElement>('.badge')!;
    if (badge.textContent !== String(done)) badge.textContent = String(done);
    const count = `${done} acquis${going ? ` · ${going} en cours` : ''}${open ? ` · ${open} entrevu${open > 1 ? 's' : ''}` : ''}`;
    if (chip.dataset.tip !== count) {
      chip.dataset.tip = count;
      chip.setAttribute('aria-label', `Arbre des savoirs : ${count}`);
    }
    if (this.counted?.of === state && done > this.counted.done) {
      chip.classList.remove('glow');
      void chip.offsetWidth;
      chip.classList.add('glow');
    }
    this.counted = { of: state, done };
  }

  private updateShrine(state: GameState): void {
    const open = !!sanctuary(state);
    this.toShrine.hidden = !open;
    if (!open) {
      if (this.shrine.open) this.shrine.close();
      return;
    }
    const place = knows(state, 'temple') ? '🛕' : knows(state, 'megaliths') ? '🗿' : '🙏';
    this.set(this.toShrine, `${place}<span class="dock-name">Sanctuaire</span>`);
    const name = state.belief?.name ?? 'Sanctuaire';
    if (this.toShrine.dataset.tipName !== name) {
      this.toShrine.dataset.tipName = name;
      this.toShrine.setAttribute('aria-label', `Sanctuaire : ${name}`);
    }
    const there = `Converser avec ton peuple, lui souffler des idées${state.chronicle.length ? ', lire sa chronique' : ''}.`;
    if (this.toShrine.dataset.tip !== there) this.toShrine.dataset.tip = there;
    if (!this.shrine.open) {
      // Nothing said while away is read aloud on the way back in.
      this.spoken = state.chat[state.chat.length - 1]?.id ?? 0;
      return;
    }
    this.set(this.shrineTitle, `${place} ${escapeHtml(state.belief?.name ?? 'Le sanctuaire')}`);
    this.set(
      this.shrineDesc,
      escapeHtml(state.belief ? state.belief.desc : 'Ils cherchent encore les mots pour dire ce en quoi ils croient…') +
        (state.people ? ` Ici te parle ${escapeHtml(state.people.name)}.` : ''),
    );
    const cost = whisperCost(state);
    const label = `💡 Idée · ${cost} ✨`;
    this.set(this.shrineIdea, label);
    this.shrineIdea.disabled = !!state.notion || state.inspiration < cost;
    if (this.shrineIdea.disabled && this.asIdea) this.shrineIdea.setAttribute('aria-pressed', 'false');
    const notion = state.notion;
    // The latest first; the older ones when asked for, rather than a list to scroll above the conversation.
    const latest = [...state.customs].reverse();
    const kept = this.allCustoms || latest.length <= CUSTOMS_SHOWN + 1 ? latest : latest.slice(0, CUSTOMS_SHOWN);
    const customs = kept.length
      ? `<div class="customs">${kept
          .map((c) => `<span title="${escapeHtml(`${c.desc} (${EFFECT_LABELS[c.effect]})`)}">${pictureFor(c, '🌿')} ${escapeHtml(c.name)}</span>`)
          .join('')}${kept.length < latest.length ? `<button type="button" data-all>et ${latest.length - kept.length} autres coutumes</button>` : ''}</div>`
      : '';
    this.set(
      this.shrineNotion,
      (notion
        ? `<div class="idea">💡 Ton idée <strong>« ${escapeHtml(notion.name)} »</strong> circule : ${notion.holders.length} sur ${state.settlers.length} l’ont entendue.<div class="bar"><i style="width:${Math.min(100, (notion.holders.length / state.settlers.length) * 100).toFixed(0)}%"></i></div></div>`
        : '') + customs,
    );
    // The chronicle has its tab once there is something in it.
    const annals = state.chronicle.length > 0;
    this.shrineTabs.hidden = !annals;
    if (!annals && !this.shrineAnnals.hidden) this.showTab(false);
    if (annals) {
      const before = this.last.get(this.shrineAnnals);
      // Oldest first, as on the tablets. Their own words when the LLM told the entry, the game's plain fact otherwise (and always in the title).
      this.set(
        this.shrineAnnals,
        state.chronicle
          .map(
            (a) =>
              `<article class="annal ${a.kind}${a.text ? ' voiced' : ''}"${a.text ? ` title="${escapeHtml(a.fact)}"` : ''}><time>${escapeHtml(annalDate(a.time))}</time><p>${escapeHtml(a.text ?? a.fact)}</p></article>`,
          )
          .join(''),
      );
      if (before !== this.last.get(this.shrineAnnals) && !this.shrineAnnals.hidden) this.shrineAnnals.scrollTop = this.shrineAnnals.scrollHeight;
    }
    const lines = state.chat.map(chatLine);
    for (const p of state.prayers) lines.push(prayerLine(p));
    if (this.waiting) lines.push(typing(this.waiting));
    this.shrineChat.render(lines.join('') || emptyState('🕯️', 'Le sanctuaire est silencieux', 'Dis-leur quelque chose, pose une question, ou souffle-leur une idée.'));
    for (const l of state.chat) {
      if (l.id <= this.spoken) continue;
      this.spoken = l.id;
      if (l.kind === 'settler' && this.shrineVoice.checked) this.speak(l.text);
    }
  }

  /** The mind ticked on the home screen: the player's pick, else their last choice, else the first one found. */
  private selected(): string | null {
    return this.homeChoice ?? this.mind?.choice ?? this.firstFound;
  }

  /** True while the home screen is up: worth looking around the machine more often. */
  get choosing(): boolean {
    return this.homeDialog.open;
  }

  /** `resume` describes the saved village ("Jour 3 · 5 habitants"), or is null for a world that has not begun. */
  showHome(resume: string | null): void {
    this.fresh = false;
    this.homeChoice = null;
    el('home-lead').textContent = resume
      ? 'Ton peuple t’attend.'
      : 'Deux petits êtres viennent d’ouvrir les yeux. Ils ne savent rien, et ils comptent sur toi.';
    el('home-play').innerHTML = `<span class="menu-ico" aria-hidden="true">▶</span><span class="menu-label">${
      resume ? `Continuer<small>${escapeHtml(resume)}</small>` : 'Nouvelle partie'
    }</span>`;
    el('home-new').hidden = !resume;
    this.atlas.close();
    this.popBox.classList.remove('open');
    if (!this.homeDialog.open) this.homeDialog.showModal();
    if (this.mind) this.updateMind(this.mind);
  }

  /** Writes only when the content changed, so buttons stay clickable and the DOM stays quiet. */
  private set(node: HTMLElement, html: string): void {
    if (this.last.get(node) === html) return;
    this.last.set(node, html);
    node.innerHTML = html;
  }

  /** Where the panels stand: the village speaks beside them, not behind (see bubbles.ts). */
  private coverage(): Sheet[] {
    const panels = document.querySelectorAll('#panel, #prayers > *, #folk, #person, #herald');
    return [...panels].filter((p) => p.checkVisibility?.({ visibilityProperty: true }) ?? true).map((p) => {
      const { left, top, right, bottom } = p.getBoundingClientRect();
      return { x0: left, y0: top, x1: right, y1: bottom };
    }).filter((s) => s.x1 > s.x0);
  }

  /** `since` is when the creator left the first village for the daughter on screen. */
  update(state: GameState, mind: Mind, speed: number, since = 0): void {
    // Read before anything is written, or the page would have to be laid out once more.
    this.sheets = this.coverage();
    // A people that knows nothing yet has only one thing to look at: what it can be taught.
    if (this.state !== state) this.sheet(!knows(state, 'forage'));
    this.state = state;
    this.updateAbroad(state, since);
    this.updatePerson(state);
    this.roster.update(state, this.personId !== null);
    this.herald.next();
    this.stores.update(state);
    // What cannot be bought yet fills up on its button as the inspiration comes (hud.css).
    this.teachable.style.setProperty('--purse', String(Math.floor(state.inspiration)));
    const purse = String(Math.floor(state.inspiration));
    const badge = this.toTeach.querySelector('.badge')!;
    if (badge.textContent !== purse) badge.textContent = purse;
    // How many they really are, and what kind of place that makes; the card under it tells the rest.
    const rank = rankDef(state.rank);
    const count = formatPop(population(state));
    this.set(this.popCount, `${escapeHtml(capitalize(rank.name))} de <b>${count}</b><span class="wide"> habitants</span>`);
    const people = state.people?.name ?? 'Petit Peuple';
    this.set(this.brand, escapeHtml(people));
    const about = `${people}, ${count} habitants : ${rank.a}`;
    if (this.popChip.getAttribute('aria-label') !== about) this.popChip.setAttribute('aria-label', about);
    this.set(this.rankCard, rankHtml(state));
    // The map is offered once there is a world to look at: something seen beyond their island, or people on the road.
    const realm = state.realm;
    this.toMap.hidden = !(realm.sight > 0 || realm.settlements.length > 0 || realm.parties.length > 0 || !!state.expedition);
    if (this.toMap.hidden) this.atlas.close();
    else if (!this.homeDialog.open) this.atlas.warm();
    this.atlas.update(homeOf(state), state.town?.id);
    // Something to show once they can make or build anything at all.
    this.toWorks.hidden = !state.known.length;
    this.works.update(state);
    // What they know is told of the whole people, wherever one is.
    this.updateKnowledge(homeOf(state));
    this.updateShrine(state);
    const hint = knows(state, 'forage') ? 'Parle à ton peuple…' : 'Dis-leur : « Cueillez les baies »';
    if (this.input.placeholder !== hint) this.input.placeholder = hint;
    // A mark goes around the dial with the sun, in steps small enough to look smooth and large enough to redraw rarely.
    const turn = 180 + Math.round(dayPhase(state) * 90) * 4;
    const season = seasonOf(state);
    this.set(
      this.clock,
      `<span class="dial" style="--turn:${turn}deg" aria-hidden="true">${isNight(state) ? '🌙' : SEASONS[season].emoji}</span><span class="clock-season">${SEASONS[season].name}</span> <small><span class="clock-day">Jour </span>${dayNumber(state)}</small>`,
    );
    const left = Math.ceil((1 - seasonProgress(state)) * SEASON_DAYS);
    const coming = SEASONS[SEASON_IDS[(SEASON_IDS.indexOf(season) + 1) % SEASON_IDS.length]!].name.toLowerCase();
    const age = HISTORY_AGES[Math.max(0, state.era)];
    const tell = `${isNight(state) ? 'La nuit est tombée' : 'Il fait jour'}. ${capitalize(coming)} dans ${left > 1 ? `${left} jours` : 'moins d’un jour'}.${age ? ` ${capitalize(age.name)}.` : ''}`;
    if (this.clock.dataset.tip !== tell) {
      this.clock.dataset.tip = tell;
      this.clock.dataset.tipName = `${SEASONS[season].name}, an ${yearNumber(state)}`;
    }
    this.showSpeed(speed);

    this.set(
      this.prayers,
      state.prayers
        .map((p) => `<div class="prayer">🙏<p>« ${escapeHtml(p.text)} »<em>${escapeHtml(p.hint)}</em></p></div>`)
        .join('') + (state.prayers.length > 1 ? `<button type="button" id="more-prayers">${state.prayers.length > 2 ? `Et ${state.prayers.length - 1} autres prières` : 'Et une autre prière'}</button>` : ''),
    );

    // This block is rewritten as they progress: the keyboard must not lose its place for that.
    const held = this.research.contains(document.activeElement) && !!document.activeElement?.hasAttribute('data-know-open');
    this.set(this.research, seekHtml(state) + affairsHtml(state));
    if (held) this.research.querySelector<HTMLElement>('[data-know-open]')?.focus();

    this.set(this.teachable, this.teachableHtml(state));
    syncKnowledgeMap(homeOf(state));

    this.updateJournal(state);
    this.updateMind(mind);
  }

  private showSpeed(speed: number): void {
    for (const button of this.speedBox.querySelectorAll('button')) button.classList.toggle('on', Number(button.dataset.speed) === speed);
    this.paused.hidden = speed > 0;
    // Where only one of them shows, it does more than its name says.
    if (narrow()) this.speedBox.setAttribute('aria-description', 'Un appui passe à la vitesse suivante');
    else this.speedBox.removeAttribute('aria-description');
  }

  private updateJournal(state: GameState): void {
    const open = this.talk.classList.contains('open');
    const atEnd = this.journal.scrollHeight - this.journal.scrollTop - this.journal.clientHeight < 24;
    let day = 0;
    const about = topics(state);
    // Left folded, it says what is new, long enough to be read, then makes way for the island: nothing is lost, the scroll beside the field has it all.
    const now = performance.now();
    const recent = state.log.slice(-12);
    for (const id of this.told.keys()) if (!recent.some((e) => e.id === id)) this.told.delete(id);
    for (const e of recent) if (!this.told.has(e.id)) this.told.set(e.id, state === this.read ? now : -Infinity);
    const last = state.log[state.log.length - 1]?.id ?? 0;
    if (state !== this.read) this.seenTo = last;
    this.read = state;
    const left = (e: LogEntry): number => stayOf(e) - (now - this.told.get(e.id)!);
    const shut = this.talk.classList.contains('shut');
    if (!shut) this.seenTo = last;
    const unread = shut ? state.log.filter((e) => e.id > this.seenTo && newsworthy(e)).length : 0;
    const badge = this.toJournal.querySelector('.badge')!;
    const missed = unread ? String(Math.min(99, unread)) : '';
    if (badge.textContent !== missed) badge.textContent = missed;
    const shown = open ? state.log : shut ? [] : recent.filter((e) => newsworthy(e) && left(e) > 0).slice(-NEWS_SHOWN);
    const lines = shown.flatMap((e) => {
      // A line that names something they learnt, made or reached opens its explanation; one about people leads to them.
      const more = !!about(e.text);
      const who = (e.who ?? []).slice(0, 2).flatMap((id) => state.settlers.find((s) => s.id === id) ?? []);
      const leads = more
        ? ` role="button" tabindex="0" title="Cliquer pour savoir ce que c’est" data-text="${escapeHtml(e.text)}"`
        : who[0]
          ? ` role="button" tabindex="0" title="Aller voir ${escapeHtml(who[0].name)}" data-person="${who[0].id}"`
          : '';
      const line = journalLine(e, leads ? 'more' : '', `data-entry="${e.id}"${leads}`, who.flatMap((s) => portraitOf(s) ?? []));
      const its = dayNumber(e);
      if (!open || its === day) return [line];
      day = its;
      return [`<p class="journal-day">${SEASONS[seasonOf(e)].name}, jour ${its}</p>`, line];
    });
    if (open) lines.unshift('<header class="journal-head"><strong>Le journal</strong><button type="button" id="to-gazette" aria-keyshortcuts="G" title="L’essentiel de ces jours sur une page (G)">🗞️ La gazette</button><button type="button" id="journal-close" class="tuck" title="Refermer le journal (J)" aria-label="Refermer le journal">✕</button></header>');
    if (this.hearing) lines.push(typing(this.hearing));
    this.lines = relay(this.journal, this.lines, lines);
    const old = new Set(open ? [] : shown.filter((e) => left(e) < NEWS_FADE).map((e) => String(e.id)));
    for (const node of this.journal.children) node.classList.toggle('old', old.has((node as HTMLElement).dataset.entry ?? ''));
    if (open && atEnd) this.journal.scrollTop = this.journal.scrollHeight;
  }

  private offerHtml(state: GameState, o: Offer): string {
    const key = /"(\w+)"/.exec(o.act)?.[1] ?? '';
    const open = !!o.story && this.unfolded.has(key);
    const poor = state.inspiration + 1e-9 < o.cost;
    return [
      `<article class="offer"><span class="art${o.tone ? ` ${o.tone}` : ''}" aria-hidden="true">${o.emoji}</span>`,
      `<h3>${o.name}${o.tag ?? ''}</h3><p>${o.desc}</p>`,
      '<div class="offer-foot">',
      o.story ? `<button type="button" class="fold" data-fold="${key}" aria-expanded="${open}" aria-label="${o.name}, dans l’histoire">Dans l’histoire</button>` : '',
      `<button type="button" class="buy" ${o.act} style="--price:${Math.max(1, o.cost)}"${poor ? ' disabled' : ''} aria-label="${o.verb} : ${o.name}, ${o.cost ? `${o.cost} d’inspiration` : 'offert'}">${o.verb}<span class="price">${o.cost ? `${o.cost} ✨` : 'offert'}</span></button>`,
      '</div>',
      open ? `<p class="fact">${o.story}</p>` : '',
      '</article>',
    ].join('');
  }

  private teachableHtml(state: GameState): string {
    const lessons: string[] = [];
    const wishes: string[] = [];
    const gifts: string[] = [];
    const later: string[] = [];
    let hidden = 0;

    // Once their mind grows its own tree, the catalogue keeps its names to itself: only their own discoveries are offered.
    const own = ownTree(state);
    const cost = lessonCost(state);
    for (const id of SKILL_IDS) {
      const def = SKILLS[id];
      const status = skillStatus(state, id);
      if (status === 'known') continue;
      const trail = status === 'available' ? trailFor(state, id) : undefined;
      const sought = state.research.id === id;
      const seeking = '<span class="tag alone" data-tip="Ils finiront par le trouver seuls. L’enseigner leur fait gagner du temps.">ils cherchent</span>';
      if (trail) {
        const tag = sought ? seeking : '<span class="tag alone" data-tip="Une découverte qu’ils ont entrevue d’eux-mêmes. L’enseigner leur fait gagner du temps.">leur piste</span>';
        lessons.push(this.offerHtml(state, { act: `data-teach="${id}"`, emoji: trail.emoji, name: escapeHtml(trail.name), desc: `${escapeHtml(trail.desc)} <small>${leverTag(id)}</small>`, tone: 'wonder', tag, verb: 'Enseigner', cost }));
        continue;
      }
      if (own) {
        hidden++;
        continue;
      }
      if (status === 'available') {
        const story = `<strong>${ERAS[def.era]} · ${escapeHtml(def.date)}</strong><br>${escapeHtml(def.fact)}${sourceLink(id)}<small>${leverTag(id)}</small>`;
        lessons.push(this.offerHtml(state, { act: `data-teach="${id}"`, emoji: def.emoji, name: def.name, desc: escapeHtml(def.desc), tag: sought ? seeking : '', story, verb: 'Enseigner', cost }));
        continue;
      }
      // Show only the next step: further knowledge stays a mystery.
      const missing = missingFor(state, def.requires);
      if (missing.every((m) => skillStatus(state, m) === 'available')) later.push(`<li>🔒 <span><b>${def.name}</b> après ${missing.map((m) => SKILLS[m].name.toLowerCase()).join(' et ')}</span></li>`);
      else hidden++;
    }
    // Of the places and the tools, the next few; all the others wait on their own page.
    const others = (n: number, what: string, first: string): string => (n > 0 ? `<button type="button" class="others" data-works="${first}">Et ${n} autre${n > 1 ? `s ${what}s` : ` ${what}`} à leur portée</button>` : '');
    const open = wished(state) || state.town?.plan || state.buildings.some((b) => isWorkshop(b.kind) && b.progress < 1) ? [] : WORKSHOP_KINDS.filter((k) => possible(state, k));
    for (const id of open.slice(0, PLACES_OFFERED)) {
      const def = WORKSHOPS[id];
      wishes.push(this.offerHtml(state, { act: `data-wish="${id}"`, emoji: def.emoji, name: capitalize(def.name), desc: escapeHtml(def.desc), tone: 'wonder', verb: 'Souffler', cost: WISH_COST }));
    }
    if (open.length) wishes.push(others(open.length - PLACES_OFFERED, 'endroit', open[PLACES_OFFERED] ?? ''));
    // First what they have nowhere to make: the rest will come from their own hands.
    const tools = TOOL_IDS.filter((id) => !hasTool(state, id) && !missingFor(state, TOOLS[id].requires).length).sort((a, b) => Number(!!placeOf(state, TOOLS[a].at)) - Number(!!placeOf(state, TOOLS[b].at)));
    for (const id of tools.slice(0, TOOLS_OFFERED)) {
      const def = TOOLS[id];
      gifts.push(this.offerHtml(state, { act: `data-gift="${id}"`, emoji: def.emoji, name: def.name, desc: escapeHtml(def.desc), tone: 'gift', verb: 'Offrir', cost: def.inspirationCost }));
    }
    if (tools.length) gifts.push(others(tools.length - TOOLS_OFFERED, 'outil', tools[TOOLS_OFFERED] ?? ''));
    if (knows(state, 'forage')) {
      gifts.push(this.offerHtml(state, { act: 'data-manna="1"', emoji: '🍞', name: 'Manne', desc: `${MANNA.food} rations tombent du ciel, pour les jours de disette.`, tone: 'gift', verb: 'Faire pleuvoir', cost: MANNA.inspirationCost }));
    }
    const more = own ? 'D’autres découvertes leur viendront, à mesure qu’ils les entreverront.' : hidden ? `… et ${hidden} savoir${hidden > 1 ? 's' : ''} encore mystérieux.` : '';
    return [
      lessons.length ? `<h2>À leur enseigner</h2>${lessons.join('')}` : '',
      wishes.length ? `<h2>À leur faire bâtir</h2>${wishes.join('')}` : '',
      gifts.length ? `<h2>À leur offrir</h2>${gifts.join('')}` : '',
      later.length ? `<h2>Plus tard</h2><ul class="later">${later.join('')}</ul>` : '',
      more ? `<p class="empty">${more}</p>` : '',
    ].join('');
  }

  private providersHtml(mind: Mind, selected: string | null): string {
    const rows = mind.found.map((c) => {
      const first = c.models[0]?.id ?? '';
      const last = c.models[c.models.length - 1]?.id ?? '';
      const models =
        c.models.length > 1
          ? `${c.models.length} modèles, du plus léger (${escapeHtml(first)}) au plus lourd (${escapeHtml(last)})`
          : `1 modèle : ${escapeHtml(first)}`;
      const detail = c.account ? `${capitalize(escapeHtml(c.account))} · ${models}` : models;
      return `<label class="provider"><input type="radio" name="mind" value="${escapeHtml(c.providerId)}"${
        c.providerId === selected ? ' checked' : ''
      }><span><strong>🧠 ${escapeHtml(c.providerName)}</strong><small>${detail}</small></span></label>`;
    });
    if (selected && !mind.found.some((c) => c.providerId === selected)) {
      rows.push(
        `<label class="provider down"><input type="radio" name="mind" value="${escapeHtml(selected)}" checked><span><strong>🧠 ${escapeHtml(
          providerName(selected),
        )}</strong><small>Ne répond pas pour l’instant. Le jeu se reconnectera tout seul à son retour.</small></span></label>`,
      );
    }
    return rows.join('');
  }

  /** What the game spent on the ticked mind, and what kind of account pays for it. */
  private usageHtml(mind: Mind, selected: string | null): string {
    if (!selected) return '<p class="note">Aucun assistant choisi pour l’instant.</p>';
    const conn = mind.found.find((c) => c.providerId === selected);
    const subscription = PROVIDERS.find((p) => p.id === selected)?.kind === 'cli';
    const detail = (t: Tally): string => {
      if (!t.requests) return '';
      const tokens = t.input + t.output ? `${compact(t.input)} jetons lus · ${compact(t.output)} écrits` : '';
      const cost = !t.cost ? '' : t.cost < 0.005 ? '< 0,01 $' : `≈ ${t.cost.toFixed(2).replace('.', ',')} $`;
      return [tokens, cost].filter(Boolean).join(' · ');
    };
    const today = spentToday(mind.book, selected);
    const all = spentInAll(mind.book, selected);
    const limit = mind.book.limit;
    const account = conn?.account ? capitalize(escapeHtml(conn.account)) : subscription ? 'Abonnement' : 'Serveur local, rien n’est facturé';
    const reached = limit > 0 && today.requests >= limit;
    const tile = (label: string, t: Tally, extra = ''): string =>
      `<div class="usage-tile"><span>${label}</span><b>${t.requests}</b><small>message${t.requests > 1 ? 's' : ''}${extra}</small><em>${detail(t)}</em></div>`;
    return [
      `<p class="usage-account"><span>Compte</span><b>${account}</b></p>`,
      '<div class="usage-tiles">',
      tile('Aujourd’hui', today, limit ? ` sur ${limit}` : ''),
      tile('Depuis le début', all),
      '</div>',
      reached ? '<p class="warn">Limite du jour atteinte : le monde attend jusqu’à demain. Relève la limite ci-dessous pour reprendre tout de suite.</p>' : '',
      subscription
        ? `<p class="note">Seule la part du jeu est comptée${
            all.cost ? ' ; le montant est sa valeur au tarif à l’usage, comprise dans l’abonnement' : ''
          }. Le quota restant de l’abonnement n’est pas lisible d’ici.</p>`
        : '',
    ].join('');
  }

  private updateMind(mind: Mind): void {
    this.mind = mind;
    const conn = mind.conn;
    // In play, a world without its mind stands still, and says why.
    const stalled = this.homeDialog.open || (mind.model && !mind.capped)
      ? ''
      : conn && mind.capped
        ? '<strong>⏸ Limite du jour atteinte</strong><span>Ton peuple a pensé autant que tu le permets aujourd’hui. Le monde attend demain ; pour reprendre tout de suite, relève la limite dans Menu › Paramètres › Consommation.</span>'
        : conn
          ? '<strong>⏸ L’esprit de ton peuple s’éveille…</strong><span>Le monde reprend dès qu’il répond.</span>'
          : `<strong>⏸ ${mind.choice ? `${escapeHtml(providerName(mind.choice))} ne répond plus` : 'Aucun assistant'}</strong><span>Ton peuple ne vit pas sans son esprit : le monde attend son retour. Tu peux en choisir un autre dans Menu › Paramètres.</span>`;
    this.mindWait.hidden = !stalled;
    this.set(this.mindWait, stalled);
    if (!this.homeDialog.open) return;
    this.firstFound = mind.found[0]?.providerId ?? null;
    // Nothing starts without a mind that answers.
    const picked = this.selected();
    const ready = mind.found.some((c) => c.providerId === picked);
    el<HTMLButtonElement>('home-play').disabled = !ready;
    el<HTMLButtonElement>('home-new').disabled = !ready;
    this.homeNeed.hidden = ready;
    this.set(
      this.homeNeed,
      mind.status === 'searching'
        ? 'Recherche d’un assistant sur cette machine…'
        : picked && mind.found.length
          ? `<strong>${escapeHtml(providerName(picked))} ne répond pas</strong>Le jeu attend son retour. Un autre assistant de cette machine peut prendre sa place.${CHOOSE_MIND}`
          : `<strong>Il manque un esprit à ton peuple</strong>C’est un assistant (LLM) qui pense pour lui : Claude, ChatGPT ou GitHub Copilot par leur outil en ligne de commande, ou un serveur local comme Ollama ou LM Studio. Dès qu’il répond, le jeu le trouve tout seul.${CHOOSE_MIND}`,
    );
    // Whatever appears while the player reads is offered at once, unless they already chose.
    this.set(this.homeProviders, this.providersHtml(mind, this.selected()));
    this.set(this.homeUsage, this.usageHtml(mind, this.selected()));
    if (this.homeLimit.value !== String(mind.book.limit)) this.homeLimit.value = String(mind.book.limit);
    if (this.homeTalk.value !== mind.book.talk) this.homeTalk.value = mind.book.talk;
    this.set(
      this.homeNote,
      mind.status === 'searching'
        ? 'Recherche des abonnements et des serveurs présents sur cette machine…'
        : mind.found.length
          ? 'Détecté tout seul sur cette machine. Le jeu choisit ensuite lui-même le modèle et l’effort de réflexion, selon l’évolution de ta civilisation.'
          : 'Rien trouvé pour l’instant, et le jeu ne se joue pas sans assistant. Il reconnaît tout seul un abonnement Claude, ChatGPT ou GitHub Copilot déjà connecté par son outil en ligne de commande (<code>claude</code>, <code>codex</code>, <code>copilot</code>), ou un serveur local (Ollama, LM Studio, llama.cpp…). Il apparaîtra ici dès qu’il répond.',
    );
  }
}

/** The way to what is missing, on the home screen. */
const CHOOSE_MIND = '<button type="button" data-mind>🧠 Choisir un esprit</button>';
/** Lines over the map at once, and the milliseconds a leaving one takes to fade. */
const NEWS_SHOWN = 2;
const NEWS_FADE = 1200;
/** How long a line stays over the map, in real milliseconds: the time to notice it and to read it twice; longer when it is an answer to the player. */
const stayOf = (e: Pick<LogEntry, 'kind' | 'text'>): number => (e.kind === 'settler' || e.kind === 'creator' ? 26_000 : 9000) + e.text.length * 110;
/** Places and tools offered beside the lessons; the others are one click away. */
const PLACES_OFFERED = 1;
const TOOLS_OFFERED = 2;
/** Customs listed above the conversation of the sanctuary; the others are one click away. */
const CUSTOMS_SHOWN = 5;
const VOICE_KEY = 'petit-peuple-voice';
/** What the player has put away, to be found so the next day. */
const PANEL_KEY = 'petit-peuple-panel';
const TALK_KEY = 'petit-peuple-talk';
function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // It simply will not be remembered.
  }
}

/** What is said of the direction they pursue, by what it will become. */
const QUEST_LEADS = {
  invention: 'Leur propre voie',
  building: 'Ils en dessinent les plans',
  custom: 'Une coutume se dessine',
  colony: 'Ils rêvent d’un nouveau village',
} as const;

/** What they are looking for right now, and how far along they are. It leads to its place in the tree: a real button, and only while there is something to find there. */
function seekHtml(state: GameState): string {
  const seek = (emoji: string, name: string, lead: string, why: string, share: number): string => {
    const done = Math.max(0, Math.min(100, Math.floor(share * 100)));
    return [
      `<button type="button" class="seeking" data-know-open="${escapeHtml(name)}" title="Voir cette recherche dans l’arbre des savoirs">`,
      `<span class="art wonder" aria-hidden="true">${emoji}</span><strong>${escapeHtml(name)}</strong><span class="lead">${lead}</span><b class="done">${done} %</b>`,
      `<span class="bar" aria-hidden="true"><i style="width:${done}%"></i></span></button>`,
      why ? `<p class="why">${why}</p>` : '',
    ].join('');
  };
  const current = state.research.id;
  if (current) {
    const look = skillLook(state, current);
    return seek(look.emoji, look.name, state.research.by === 'llm' ? 'Ils ont choisi de le chercher' : 'Ils y réfléchissent', escapeHtml(state.research.why ?? ''), state.research.progress / researchGoal(state));
  }
  const quest = state.quest;
  if (quest && !needsResearch(state)) {
    const kind = quest.kind ?? 'invention';
    return seek(questPicture(quest), quest.name, QUEST_LEADS[kind], `${escapeHtml(quest.desc)}${kind === 'colony' ? '' : ` <b>${escapeHtml(capitalize(EFFECT_LABELS[quest.effect]))}.</b>`}`, quest.progress / quest.cost);
  }
  return `<div class="seeking idle"><span class="art" aria-hidden="true">💭</span><strong>${needsResearch(state) ? 'Ils se demandent quoi faire' : 'Ils cherchent leur propre voie'}</strong><span class="lead">Ils choisiront bientôt</span></div>`;
}

/** The card shown when the pointer is on a building of their own. Everything from the state is escaped. */
export function monumentTip(b: Building): string | null {
  const m = b.monument;
  if (!m) return null;
  const def = MONUMENTS[m.shape];
  const state = b.progress >= 1 ? EFFECT_LABELS[m.effect] : b.damaged ? 'en réparation après l’orage' : `en chantier, ${Math.floor(b.progress * 100)} %`;
  return `<strong>${def.emoji} ${escapeHtml(m.name)}</strong><small>${escapeHtml(def.label)} · ${escapeHtml(state)}</small><p>${escapeHtml(m.desc)}</p>`;
}

/** The card shown when the pointer is on the daughter village. */
export function colonyTip(state: GameState): string | null {
  const c = localDaughter(state);
  if (!c) return null;
  const spec = SPECIALITIES[c.speciality];
  const founders = c.founders.length ? ` par ${c.founders.map(escapeHtml).join(', ')}` : '';
  return (
    `<strong>🏘️ ${escapeHtml(c.name)}</strong><small>${spec.emoji} ${escapeHtml(capitalize(spec.label))} · ${Math.floor(c.pop)} habitants</small>` +
    `<p>${escapeHtml(c.desc)}</p><p>Fondé le jour ${Math.floor(c.founded / DAY_LENGTH) + 1}${founders}. ${c.overseas ? 'Une barque' : 'Une caravane'} en rapporte ${escapeHtml(spec.gift)}, sauf en hiver.</p><p class="way">👣 Deux clics, et tu y entres</p>`
  );
}

/** What else is under way: what they build, those who leave, the villages born from this one. One line each. */
function affairsHtml(state: GameState): string {
  const rows: string[] = [];
  const row = (emoji: string, html: string, title = '', town = 0): void => {
    const inside = `<span class="affair-ico" aria-hidden="true">${emoji}</span><span>${html}</span>`;
    rows.push(`<li>${title ? `<button type="button" class="link" ${town ? `data-town="${town}"` : 'data-map'} title="${escapeHtml(title)}">${inside}</button>` : inside}</li>`);
  };
  const stock = (have: number, need: number, glyph: string): string => `${Math.min(Math.floor(have), need)}/${need} ${glyph}`;
  for (const b of monuments(state)) {
    if (b.progress >= 1 || !b.monument) continue;
    row('🏗️', `<strong>${escapeHtml(b.monument.name)}</strong><small>${b.damaged ? 'En réparation' : 'En chantier'}, ${Math.floor(b.progress * 100)} %</small>`);
  }
  state.works.forEach((w, i) => {
    const cost = monumentCost(state, w.shape);
    row(MONUMENTS[w.shape].emoji, `<strong>${escapeHtml(w.name)}</strong><small>${i === 0 ? `À bâtir : ${stock(state.stock.wood, cost.wood, '🪵')} et ${stock(state.stock.stone, cost.stone, '🪨')}` : 'À bâtir ensuite'}</small>`);
  });
  if (state.expedition) {
    row('🎒', `<strong>${state.expedition.name ? `Départ pour ${escapeHtml(state.expedition.name)}` : 'Des pionniers se préparent'}</strong>${state.expedition.blessed ? ' ✨' : ''}<small>Ils attendent un beau matin et des paniers pleins</small>`);
  }
  const c = localDaughter(state);
  if (c) row(SPECIALITIES[c.speciality].emoji, `<strong>${escapeHtml(c.name)}</strong><small>${escapeHtml(capitalize(SPECIALITIES[c.speciality].label))}, ${Math.floor(c.pop)} habitants</small>`, `Entrer à ${c.name}`, c.id);
  // The wider realm in a line, which opens the map. A lone hamlet on the home island is already told above.
  const realm = state.realm;
  const count = realm.settlements.length;
  if (realm.settlements.some((d) => !d.local)) {
    row('🏘️', `<strong>${count} ${count > 1 ? 'villages-filles' : 'village-fille'}</strong><small>${formatPop(realmPopulation(state))} âmes en tout</small>`, 'Ouvrir la carte du monde');
  }
  if (realm.parties.length) {
    const road = realm.parties.length;
    const heads = realm.parties.reduce((n, p) => n + p.size, 0);
    // Only at home are they « those of the village ».
    const own = state.town ? undefined : realm.parties.find((p) => p.from === 0);
    row(
      '🥾',
      `<strong>${road > 1 ? `${road} groupes de pionniers` : 'Des pionniers'} en route</strong>${own?.blessed ? ' ✨' : ''}<small>${formatPop(heads)} ${heads > 1 ? 'personnes' : 'personne'}${own ? `, ceux du village vont ${escapeHtml(SITES[siteOf(state, own.to).kind].toward)}` : ''}</small>`,
      'Les suivre sur la carte du monde',
    );
  }
  return rows.length ? `<ul class="affairs">${rows.join('')}</ul>` : '';
}

/** The card under the population chip: what kind of place this is, what is known of such places, and what the next rank asks for. */
function rankHtml(state: GameState): string {
  const def = rankDef(state.rank);
  const pop = population(state);
  const seen = state.settlers.length;
  const beds = housing(state);
  const parts = [
    `<header><strong>${def.emoji} ${escapeHtml(state.people?.name ?? 'Petit Peuple')}</strong><span class="tag">rang ${state.rank + 1} sur ${RANKS.length}</span></header>`,
    `<p class="now"><strong>${escapeHtml(capitalize(def.a))} de ${formatPop(pop)} habitant${pop > 1 ? 's' : ''}</strong>${pop > seen ? `, dont ${seen} que tu connais par leur nom` : ''}${
      beds ? `<br>${beds} lit${beds > 1 ? 's' : ''} au village${pop > seen ? ' : chaque toit en abrite bien d’autres' : ''}` : ''
    }</p>`,
    factHtml(def),
  ];
  const town = state.town && settlementById(state, state.town.id);
  if (town) {
    // A daughter grows by itself: what it may become, and where it comes from.
    const growth = growthOf(homeOf(state), town);
    parts.push(
      '<h3>Et demain ?</h3>',
      `<p class="now">${escapeHtml(growth.text)}</p><div class="bar"><i style="width:${Math.round(growth.share * 100)}%"></i></div>`,
      `<p class="now">Fondé le jour ${dayNumber({ time: town.founded })} par ${town.founders.length ? town.founders.map(escapeHtml).join(', ') : 'des pionniers'}. Ce qu’on découvre à ${escapeHtml(homeName(state))} se sait bientôt ici, et ce que tu enseignes ici se sait partout.</p>`,
    );
  } else if (state.rank >= LAST_RANK) {
    parts.push('<h3>Tout en haut</h3>', '<p class="now">Il n’y a pas de rang plus élevé : ton peuple a tout gravi, du campement à la mégalopole.</p>');
  } else {
    const next = rankDef(state.rank + 1);
    const missing = missingNeeds(state);
    const enough = pop >= next.pop;
    parts.push(
      `<h3>Pour devenir ${escapeHtml(next.a)} ${next.emoji}</h3>`,
      '<ul class="needs">',
      `<li${enough ? ' class="done"' : ''}>${formatPop(next.pop)} habitants <small>· ${enough ? 'ils y sont' : `encore ${formatPop(next.pop - pop)}`}</small><div class="bar"><i style="width:${Math.min(100, (pop / Math.max(1, next.pop)) * 100).toFixed(0)}%"></i></div></li>`,
      ...missing.map((need) => `<li>${escapeHtml(needLabel(need))}</li>`),
      missing.length ? '' : '<li class="done">rien d’autre : il ne manque que du monde</li>',
      '</ul>',
    );
  }
  return `<div class="info">${parts.join('')}</div>`;
}

/** The part of the browser's speech recognition used here. */
interface SpeechListener {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}

/** A phone held upright, or a window as narrow: see hud.css. */
const narrow = (): boolean => matchMedia('(max-width: 760px)').matches;

function providerName(id: string): string {
  return PROVIDERS.find((p) => p.id === id)?.name ?? (id === 'custom' ? 'Serveur LLM_URL' : id);
}
