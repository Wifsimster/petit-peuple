import { Composer, MessageScroller, chatLine, emptyState, escapeHtml, gallery, journalLine, prayerLine, typing } from './chat';
import { topicOf } from './explain';
import { pictureOf, portraitOf } from './icons';
import type { UiSound } from '../audio/sound';
import { TALKING, describeTask, type Mind } from '../llm/mind';
import { PROVIDERS } from '../llm/providers';
import { LIMITS, TALKS, compact, spentInAll, spentToday, type Talk, type Tally } from '../llm/usage';
import { EFFECT_LABELS, ERAS, MANNA, SKILLS, SKILL_IDS, TOOLS, TOOL_IDS, leverOf, type SkillId, type ToolId } from '../sim/catalog';
import { ownTree, skillLook, skillName, trailFor } from '../sim/trails';
import { knowledgeCount, knowledgeTree } from '../sim/knowledge';
import { syncKnowledgeMap } from './knowledge';
import { HISTORY_AGES, MONUMENTS, SPECIALITIES, annalDate, harbour, monumentCost, monuments } from '../sim/history';
import { ELDER_WISDOM } from '../sim/life';
import { CRAFTS, DREAMS, TRAITS, childrenOf, of, parentsOf, partnerOf, siblingsOf } from '../sim/people';
import { LAST_RANK, PIONEER_FACT, RANKS, formatPop, missingNeeds, needLabel, population, rankDef } from '../sim/ranks';
import { DAY_LENGTH, SEASONS, seasonOf } from '../sim/seasons';
import {
  ADULT_AGE,
  averageMood,
  dayNumber,
  dayPhase,
  hasTool,
  housing,
  MAX_INSPIRATION,
  inspirationRate,
  sanctuary,
  whisperCost,
  isNight,
  knows,
  missingFor,
  skillStatus,
  stockCap,
  needsResearch,
  lessonCost,
  researchGoal,
} from '../sim/sim';
import { BLESS_COST, SITES, SITE_KINDS, blessable, isSiteKind, knownShare, knownSites, localDaughter, realmPopulation, settlementById, siteOf, steerable, tellSites } from '../sim/realm';
import { SOURCES } from '../sim/sources';
import type { Building, GameState, Party, Scout, Settlement, Settler, Site, SiteKind } from '../sim/types';
import { WorldMap, sameTarget, type MapTarget } from '../render/worldmap';

/** The lever a skill raises, and its step on it, for its card. */
const leverTag = (id: SkillId): string => {
  const { lever, step } = leverOf(id);
  return `${lever.emoji} ${lever.name} · palier ${step + 1}/${lever.steps.length}`;
};

/** The top of a card: the thing itself in its small window, its name, and what kind of offer it is. */
const cardHead = (emoji: string, name: string, tag = '', tone = ''): string =>
  `<header><span class="art${tone ? ` ${tone}` : ''}">${emoji}</span><span class="name">${name}${tag}</span></header>`;

export interface HudActions {
  teach(id: SkillId): void;
  gift(id: ToolId): void;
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
  /** Opens a daughter settlement: the local one is shown in the village, a distant one is focused on the map. */
  viewSettlement(id: number): void;
  /** A little sound for something the player just did in the interface. */
  ui(kind: UiSound): void;
}

/** The two sound settings, as the sound module keeps (and remembers) them. */
export interface SoundSettings {
  muted: boolean;
  /** 0..1 */
  volume: number;
}

/** Where a card's evidence can be checked: opens in a new tab, away from the game. */
function sourceAnchor(source: { label: string; url: string } | undefined): string {
  // Only a web address may become a link, whatever ends up in the data.
  if (!source || !/^https?:\/\//i.test(source.url)) return '';
  return `<a class="source" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">Source : ${escapeHtml(source.label)}</a>`;
}

const sourceLink = (id: SkillId): string => sourceAnchor(SOURCES[id]);

/** What is known of such a place or such a journey, when, and where to check it: the same card as for what they learn. */
function factHtml(card: { when: string; fact: string; sources: ReadonlyArray<{ label: string; url: string }> }): string {
  return `<p class="fact"><strong>${escapeHtml(card.when)}</strong><br>${escapeHtml(card.fact)}${card.sources.map(sourceAnchor).join('')}</p>`;
}


function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Élément manquant : #${id}`);
  return node as T;
}

/** The DOM around the canvas. It only reads the game; every change goes through `actions`. */
export class Hud {
  private readonly last = new Map<HTMLElement, string>();
  private readonly resources = el('resources');
  private readonly clock = el('clock');
  private readonly speedBox = el('speed');
  private readonly prayers = el('prayers');
  private readonly research = el('research');
  private readonly teachable = el('teachable');
  private readonly journal = el('journal');
  private readonly input = el<HTMLTextAreaElement>('say-input');
  private readonly homeDialog = el<HTMLDialogElement>('home');
  private readonly homeProviders = el('home-providers');
  private readonly homeNote = el('home-note');
  private readonly homeNeed = el('home-need');
  private readonly mindWait = el('mind-wait');
  private readonly homeUsage = el('home-usage');
  private readonly homeLimit = el<HTMLSelectElement>('home-limit');
  private readonly homeTalk = el<HTMLSelectElement>('home-talk');
  private readonly homeMute = el<HTMLInputElement>('home-mute');
  private readonly homeVolume = el<HTMLInputElement>('home-volume');
  private readonly brand = el('brand');
  private readonly popBox = el('pop');
  private readonly popChip = el<HTMLButtonElement>('pop-chip');
  private readonly rankCard = el('rank-card');
  private readonly toMap = el<HTMLButtonElement>('to-map');
  private readonly atlas = el<HTMLDialogElement>('atlas');
  private readonly atlasCanvas = el<HTMLCanvasElement>('atlas-canvas');
  private readonly atlasCard = el('atlas-card');
  private readonly atlasCardBody = el('atlas-card-body');
  private readonly atlasLead = el('atlas-lead');
  private readonly atlasSummary = el('atlas-summary');
  private readonly atlasSteer = el('atlas-steer');
  private readonly atlasFact = el('atlas-fact');
  private readonly map = new WorldMap(this.atlasCanvas, pictureOf);
  private warmed = false;
  private readonly atlasKnown = el('atlas-known');
  /** Counts the openings of the map, so that a frame asked for by an earlier one stops by itself. */
  private mapRun = 0;
  private readonly toKnowledge = el<HTMLButtonElement>('to-knowledge');
  /** What the tree's chip last counted, and for which world: only a discovery made while watching makes it glow. */
  private counted: { of: GameState; done: number } | null = null;
  private readonly toShrine = el<HTMLButtonElement>('to-shrine');
  private readonly shrine = el<HTMLDialogElement>('shrine');
  private readonly shrineTitle = el('shrine-title');
  private readonly shrineDesc = el('shrine-desc');
  private readonly shrineNotion = el('shrine-notion');
  private readonly shrineChat = new MessageScroller(el('shrine-chat'));
  private readonly shrineInput = el<HTMLTextAreaElement>('shrine-input');
  private shrineComposer!: Composer;
  private readonly shrineIdea = el<HTMLButtonElement>('shrine-idea');
  private readonly shrineVoice = el<HTMLInputElement>('shrine-voice');
  private readonly shrineTabs = el('shrine-tabs');
  private readonly shrineTalk = el('shrine-talk');
  private readonly shrineAnnals = el('shrine-annals');
  private readonly tip = el('tip');
  private readonly personCard = el('person');
  private readonly personBody = el('person-body');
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
    this.teachable.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest('button');
      if (!button || button.disabled) return;
      const { teach, gift, manna } = button.dataset;
      if (teach) actions.teach(teach as SkillId);
      else if (gift) actions.gift(gift as ToolId);
      else if (manna) actions.manna();
    });
    this.speedBox.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest('button');
      if (!button?.dataset.speed) return;
      actions.speed(Number(button.dataset.speed));
      actions.ui('click');
    });
    new Composer(el<HTMLFormElement>('say'), (text) => actions.say(text));
    el('to-home').addEventListener('click', () => actions.home());
    this.wireRank();
    this.wireMap();
    el('person-close').addEventListener('click', () => this.closePerson());
    this.toShrine.addEventListener('click', () => this.openShrine());
    el('shrine-close').addEventListener('click', () => this.shrine.close());
    this.shrineTabs.addEventListener('click', (e) => {
      const tab = (e.target as HTMLElement).closest('button')?.dataset.tab;
      if (!tab) return;
      this.showTab(tab === 'annals');
      actions.ui('click');
    });
    // Everything under the top bar starts below it, however many lines it takes at this width and with these names.
    const top = el('top');
    const measure = (): void => document.documentElement.style.setProperty('--top-h', `${Math.ceil(top.offsetHeight)}px`);
    if (typeof ResizeObserver === 'function') new ResizeObserver(measure).observe(top);
    measure();
    this.shrine.addEventListener('close', () => speechSynthesis?.cancel());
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
    this.homeVolume.addEventListener('input', () => {
      this.sound.volume = Number(this.homeVolume.value) / 100;
      // Moving the slider is asking to hear something.
      if (this.sound.muted && this.sound.volume > 0) this.sound.muted = false;
      this.showSound();
      actions.ui('click');
    });
    this.showSound();
    el('home-new').addEventListener('click', () => {
      if (!confirm('Commencer un monde tout neuf ? La partie en cours reste dans « Sauvegardes ».')) return;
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
    // The line about the realm, in the panel, opens the map too. That panel is rewritten often: a press may begin on one button
    // and end on its successor, which is no click for the browser, so the release is listened to as well.
    for (const type of ['click', 'pointerup'] as const) {
      this.research.addEventListener(type, (e) => {
        if ((e.target as HTMLElement).closest?.('[data-map]')) this.openMap();
      });
    }
    el('atlas-close').addEventListener('click', () => this.atlas.close());
    el('atlas-card-close').addEventListener('click', () => this.pick(null));
    // Escape first puts the open card away, then leaves the map.
    this.atlas.addEventListener('cancel', (e) => {
      if (this.atlasCard.hidden) return;
      e.preventDefault();
      this.pick(null);
    });
    this.atlas.addEventListener('close', () => {
      this.mapRun++;
      this.map.selected = null;
      this.map.hover = null;
      this.atlasCard.hidden = true;
    });
    const canvas = this.atlasCanvas;
    const under = (e: PointerEvent | MouseEvent): MapTarget | null => {
      if (!this.state) return null;
      const box = canvas.getBoundingClientRect();
      return this.map.targetAt(this.state, e.clientX - box.left, e.clientY - box.top);
    };
    // The world is larger than the window: a press that moves drags the map, the wheel and two fingers zoom it.
    const fingers = new Map<number, { x: number; y: number }>();
    let travelled = 0;
    let dragged = false;
    const moved = (): void => {
      if (!this.atlasCard.hidden) this.placeCard();
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 1) {
        travelled = 0;
        dragged = false;
      }
      canvas.setPointerCapture?.(e.pointerId);
    });
    const release = (e: PointerEvent): void => {
      fingers.delete(e.pointerId);
      if (!fingers.size) canvas.style.cursor = '';
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointermove', (e) => {
      const finger = fingers.get(e.pointerId);
      if (finger) {
        const dx = e.clientX - finger.x;
        const dy = e.clientY - finger.y;
        const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
        if (other) {
          // Two fingers: the map follows their middle and grows with their spread.
          const box = canvas.getBoundingClientRect();
          const before = Math.hypot(finger.x - other.x, finger.y - other.y);
          const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
          this.map.pan(dx / 2, dy / 2);
          if (before > 8 && after > 8) this.map.zoom(after / before, (e.clientX + other.x) / 2 - box.left, (e.clientY + other.y) / 2 - box.top);
          dragged = true;
        } else {
          travelled += Math.abs(dx) + Math.abs(dy);
          if (travelled > 6) {
            dragged = true;
            canvas.style.cursor = 'grabbing';
            this.map.pan(dx, dy);
          }
        }
        finger.x = e.clientX;
        finger.y = e.clientY;
        if (dragged) {
          this.map.hover = null;
          moved();
          return;
        }
      }
      const target = under(e);
      // Under a finger there is no hovering.
      this.map.hover = e.pointerType === 'mouse' ? target : null;
      canvas.classList.toggle('pointing', !!target);
    });
    canvas.addEventListener('pointerleave', () => {
      this.map.hover = null;
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const box = canvas.getBoundingClientRect();
        this.map.zoom(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0022), e.clientX - box.left, e.clientY - box.top);
        moved();
      },
      { passive: false },
    );
    canvas.addEventListener('click', (e) => {
      // The end of a drag is not a click on what happens to lie under it.
      if (dragged) {
        dragged = false;
        return;
      }
      const target = under(e);
      // The home village is the way back to it.
      if (target?.kind === 'home') return this.atlas.close();
      if (target && !sameTarget(target, this.map.selected)) this.actions.ui('open');
      this.pick(target);
    });
    const act = (e: Event): void => {
      const button = (e.target as HTMLElement).closest('button');
      if (!button || button.disabled) return;
      if (button.dataset.settlement) {
        this.actions.viewSettlement(Number(button.dataset.settlement));
        return;
      }
      const kind = button.dataset.steer;
      if (isSiteKind(kind)) this.actions.steer(kind);
      else if (button.dataset.bless) this.actions.bless();
      else return;
      if (this.state) this.updateAtlas(this.state);
    };
    this.atlasSteer.addEventListener('click', act);
    this.atlasCardBody.addEventListener('click', act);
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        if (!this.atlas.open) return;
        this.map.resize();
        this.placeCard();
      }).observe(canvas);
    }
  }

  /** True while the world map is up. */
  get mapping(): boolean {
    return this.atlas.open;
  }

  /** Opens the world map over the village; it is drawn frame by frame for as long as it stays open, and not at all otherwise. */
  openMap(): void {
    if (this.atlas.open || this.toMap.hidden || this.homeDialog.open || !this.state) return;
    if (this.shrine.open) this.shrine.close();
    this.popBox.classList.remove('open');
    this.actions.ui('open');
    this.atlas.showModal();
    this.map.resize();
    this.map.focus(this.state);
    this.updateAtlas(this.state);
    const run = ++this.mapRun;
    const frame = (now: number): void => {
      if (run !== this.mapRun || !this.atlas.open) return;
      // Asked for first: should the graphics card fail this one, the next may be fine.
      requestAnimationFrame(frame);
      if (this.state) this.map.draw(this.state, now / 1000);
    };
    requestAnimationFrame(frame);
  }

  closeMap(): void {
    if (this.atlas.open) this.atlas.close();
  }

  /** Recentre la carte sur une colonie distante, sans quitter sa fiche. */
  focusSettlement(id: number): void {
    if (!this.state) return;
    this.map.focusSettlement(this.state, id);
  }

  /** Opens the card of something of the map, or closes it with null. */
  private pick(target: MapTarget | null): void {
    this.map.selected = target;
    if (this.state) this.updateAtlas(this.state);
    this.placeCard();
  }

  /** Puts the card beside what it is about, on the side where there is room, and whole inside the map. */
  private placeCard(): void {
    const target = this.map.selected;
    if (!target || !this.state || this.atlasCard.hidden) return;
    // The map lays its labels out when it draws: make sure it has, at this size.
    this.map.draw(this.state, performance.now() / 1000);
    const at = this.map.anchor(this.state, target);
    if (!at) return;
    const box = this.atlasCanvas.getBoundingClientRect();
    const w = this.atlasCard.offsetWidth;
    const h = this.atlasCard.offsetHeight;
    // Beside it, label included, on the side where there is room.
    const room = this.map.extent(target) ?? { left: at.x - at.r, right: at.x + at.r };
    let x = room.right + 12;
    if (x + w > box.width - 8) x = room.left - 12 - w;
    x = Math.max(8, Math.min(box.width - w - 8, x));
    const y = Math.max(8, Math.min(box.height - h - 8, at.y - h / 2));
    this.atlasCard.style.left = `${Math.round(x)}px`;
    this.atlasCard.style.top = `${Math.round(y)}px`;
  }

  /** Everything around the map's canvas: the summary, the creator's hand over the pioneers, and the open card. */
  private updateAtlas(state: GameState): void {
    const def = rankDef(state.rank);
    this.set(this.atlasLead, `${escapeHtml(state.people?.name ?? 'Ton peuple')} · ${def.emoji} ${escapeHtml(def.name)}`);
    this.set(this.atlasKnown, knownHtml(state));
    this.set(this.atlasSummary, realmSummaryHtml(state));
    this.set(this.atlasSteer, steerHtml(state));
    this.set(this.atlasFact, `<div class="card info"><header>🎒 De village en village</header>${factHtml(PIONEER_FACT)}</div>`);
    const html = this.map.selected ? targetHtml(state, this.map.selected) : null;
    if (html === null) {
      // Nothing picked, or it is no longer there: pioneers who arrived, a site someone settled.
      this.map.selected = null;
      this.atlasCard.hidden = true;
      return;
    }
    const before = this.last.get(this.atlasCardBody);
    this.set(this.atlasCardBody, html);
    const shown = !this.atlasCard.hidden;
    this.atlasCard.hidden = false;
    if (!shown || before !== html) this.placeCard();
  }

  /** The settings keep the checkbox and slider in sync. */
  private showSound(): void {
    const muted = this.sound.muted;
    const percent = Math.round(this.sound.volume * 100);
    this.homeMute.checked = muted;
    if (this.homeVolume.value !== String(percent)) this.homeVolume.value = String(percent);
  }

  private get asIdea(): boolean {
    return this.shrineIdea.getAttribute('aria-pressed') === 'true';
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
    this.personId = id;
    if (this.state) this.updatePerson(this.state);
  }

  closePerson(): void {
    this.personId = null;
    this.personCard.hidden = true;
  }

  private updatePerson(state: GameState): void {
    const s = this.personId === null ? undefined : state.settlers.find((o) => o.id === this.personId);
    if (!s) return this.closePerson();
    this.set(this.personBody, personHtml(state, s));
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

  /** The way to the tree is offered once it has a first leaf, and counts what is theirs. */
  private updateKnowledge(state: GameState): void {
    const { done, going, open } = knowledgeCount(knowledgeTree(state));
    const chip = this.toKnowledge;
    // A first search is not yet a tree: the way to it waits for something learnt.
    chip.hidden = !done;
    this.set(chip, `🌳<span class="wide"> Savoirs</span> <small>${done}</small>`);
    // The label is cut on a narrow screen: the name read aloud and the hover say all of it.
    const about = `Arbre des savoirs : ${done} acquis${going ? ` · ${going} en cours` : ''}${open ? ` · ${open} entrevu${open > 1 ? 's' : ''}` : ''}`;
    if (chip.getAttribute('aria-label') !== about) {
      chip.setAttribute('aria-label', about);
      chip.title = `${about} (touche S)`;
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
    this.set(this.toShrine, `${place}<span class="cut">${escapeHtml(state.belief?.name ?? 'Sanctuaire')}</span>`);
    const where = `${state.belief?.name ?? 'Sanctuaire'} : converser avec ton peuple, lui souffler des idées${state.chronicle.length ? ', lire sa chronique' : ''}`;
    if (this.toShrine.title !== where) this.toShrine.title = where;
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
    const customs = state.customs.length
      ? `<div class="customs">${state.customs
          .map((c) => `<span title="${escapeHtml(`${c.desc} (${EFFECT_LABELS[c.effect]})`)}">🌿 ${escapeHtml(c.name)}</span>`)
          .join('')}</div>`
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
    this.closeMap();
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

  update(state: GameState, mind: Mind, speed: number): void {
    this.state = state;
    this.updatePerson(state);
    const cap = stockCap(state);
    const n = (v: number): number => Math.floor(v);
    this.set(
      this.resources,
      [
        `<span class="chip" title="Nourriture">🍓 ${n(state.stock.food)}<small class="cap">/${cap}</small></span>`,
        `<span class="chip" title="Bois">🪵 ${n(state.stock.wood)}</span>`,
        `<span class="chip" title="Pierre">🪨 ${n(state.stock.stone)}</span>`,
        `<span class="chip" title="Humeur du village">${averageMood(state) > 60 ? '😊' : averageMood(state) > 40 ? '😐' : '😢'} ${n(averageMood(state))}</span>`,
        // Full means wasted: say so, since nothing else tells a player who is only watching.
        state.inspiration >= MAX_INSPIRATION - 0.5
          ? `<span class="chip full" title="Ton inspiration déborde : tout ce qui vient en plus est perdu. Enseigne-leur quelque chose, offre un outil ou souffle une idée.">✨ ${n(state.inspiration)} <small>pleine !</small></span>`
          : `<span class="chip" title="Ton inspiration : elle sert à enseigner et à offrir. Le premier câlin du jour à chaque colon en donne aussi.">✨ ${n(state.inspiration)} <small class="rate">+${(inspirationRate(state) * 60).toFixed(0)}/min</small></span>`,
      ].join(''),
    );
    // How many they really are, and what kind of place that makes; the card under it tells the rest.
    const rank = rankDef(state.rank);
    this.set(this.popChip, `👥 ${formatPop(population(state))} <small>${rank.emoji}<span class="wide"> ${escapeHtml(rank.name)}</span></small>`);
    const about = `${formatPop(population(state))} habitants : ${rank.a}`;
    if (this.popChip.getAttribute('aria-label') !== about) this.popChip.setAttribute('aria-label', about);
    this.set(this.rankCard, rankHtml(state));
    // The map is offered once there is a world to look at: something seen beyond their island, or people on the road.
    const realm = state.realm;
    this.toMap.hidden = !(realm.sight > 0 || realm.settlements.length > 0 || realm.parties.length > 0 || !!state.expedition);
    if (!this.toMap.hidden && !this.homeDialog.open && !this.warmed) {
      // Made ready a little at a time while they play, so that the map opens at once.
      this.warmed = true;
      const warm = (): void => {
        if (this.map.warm()) setTimeout(warm, 150);
      };
      setTimeout(warm, 1500);
    }
    if (this.atlas.open) {
      if (this.toMap.hidden) this.atlas.close();
      else this.updateAtlas(state);
    }
    this.updateKnowledge(state);
    this.set(this.brand, escapeHtml(state.people?.name ?? 'Petit Peuple'));
    // A long name is cut with an ellipsis: the whole of it stays one hover away.
    const title = state.people ? `${state.people.name} : le nom que ton peuple s’est donné` : 'Petit Peuple';
    if (this.brand.title !== title) this.brand.title = title;
    this.updateShrine(state);
    const hint = knows(state, 'forage') ? 'Parle à ton peuple…' : 'Parle à ton peuple… « Cueillez les baies des buissons »';
    if (this.input.placeholder !== hint) this.input.placeholder = hint;
    // A mark goes around the dial with the sun, in steps small enough to look smooth and large enough to redraw rarely.
    const turn = 180 + Math.round(dayPhase(state) * 90) * 4;
    this.set(
      this.clock,
      `<span class="dial" style="--turn:${turn}deg" aria-hidden="true">${isNight(state) ? '🌙' : SEASONS[seasonOf(state)].emoji}</span>${SEASONS[seasonOf(state)].name} <small>Jour ${dayNumber(state)}</small>`,
    );
    for (const button of this.speedBox.querySelectorAll('button')) {
      button.classList.toggle('on', Number(button.dataset.speed) === speed);
    }

    this.set(
      this.prayers,
      state.prayers
        .map((p) => `<div class="prayer">🙏 « ${escapeHtml(p.text)} »<em>${escapeHtml(p.hint)}</em></div>`)
        .join(''),
    );

    const current = state.research.id;
    const quest = state.quest;
    const bar = (done: number, cost: number): string =>
      `<span class="bar"><i style="width:${Math.min(100, (done / cost) * 100).toFixed(0)}%"></i></span>`;
    // What they seek leads to its place in the tree: a real button, and only while there is something to find there.
    const seek = (name: string, html: string): string =>
      `<button type="button" class="link" data-know-open="${escapeHtml(name)}" title="Voir cette recherche dans l’arbre des savoirs">${html}</button>`;
    // This block is rewritten as they progress: the keyboard must not lose its place for that.
    const held = this.research.contains(document.activeElement) && !!document.activeElement?.hasAttribute('data-know-open');
    this.set(
      this.research,
      (current
        ? seek(
            skillName(state, current),
            `💡 ${state.research.by === 'llm' ? 'Ils ont choisi de chercher' : 'Ils réfléchissent à'} : <strong>${skillLook(state, current).emoji} ${escapeHtml(skillName(state, current))}</strong>${
              state.research.why ? `<br><small>${escapeHtml(state.research.why)}</small>` : ''
            }${bar(state.research.progress, researchGoal(state))}`,
          )
        : needsResearch(state)
          ? '💭 Ils se demandent quoi faire maintenant…'
        : quest
          ? seek(
              quest.name,
              `${QUEST_LEADS[quest.kind ?? 'invention']} <strong>${escapeHtml(quest.name)}</strong><br><small>${escapeHtml(quest.desc)}${
                quest.kind === 'colony' ? '' : ` · ${EFFECT_LABELS[quest.effect]}`
              }</small>${bar(quest.progress, quest.cost)}`,
            )
          : '💭 Ils cherchent leur propre voie…') + historyHtml(state),
    );
    if (held) this.research.querySelector<HTMLElement>('[data-know-open]')?.focus();

    this.set(this.teachable, this.teachableHtml(state));
    syncKnowledgeMap(state);

    this.set(
      this.journal,
      state.log
        .slice(-7)
        .map((e) => {
          // A line that names something they learnt, made or reached opens its explanation.
          const more = !!topicOf(state, e.text);
          return journalLine(
            e,
            `${state.time - e.time > 45 ? 'old' : ''}${more ? ' more' : ''}`.trim(),
            more ? `role="button" tabindex="0" title="Cliquer pour savoir ce que c’est" data-text="${escapeHtml(e.text)}"` : '',
          );
        })
        .join('') + (this.hearing ? typing(this.hearing) : ''),
    );

    this.updateMind(mind);
  }

  private teachableHtml(state: GameState): string {
    const can = (cost: number): string => (state.inspiration + 1e-9 >= cost ? '' : ' disabled');
    const price = (cost: number): string => (cost > 0 ? `${cost} ✨` : 'offert');
    const cards: string[] = [];
    const locked: string[] = [];
    let hidden = 0;

    // Once their mind grows its own tree, the catalogue keeps its names to itself: only their own discoveries are offered.
    const own = ownTree(state);
    const lesson = lessonCost(state);
    for (const id of SKILL_IDS) {
      const def = SKILLS[id];
      const status = skillStatus(state, id);
      if (status === 'known') continue;
      const trail = status === 'available' ? trailFor(state, id) : undefined;
      if (trail) {
        const tag = `<span class="tag alone" title="Une découverte qu’ils ont entrevue d’eux-mêmes. L’enseigner leur fait gagner du temps.">${state.research.id === id ? 'ils cherchent' : 'leur piste'}</span>`;
        cards.push(
          `<div class="card">${cardHead(trail.emoji, escapeHtml(trail.name), tag, 'wonder')}<p>${escapeHtml(trail.desc)}</p>
           <p class="fact">${leverTag(id)}</p>
           <button data-teach="${id}"${can(lesson)}>Enseigner · ${price(lesson)}</button></div>`,
        );
        continue;
      }
      if (own) {
        hidden++;
        continue;
      }
      if (status === 'available') {
        const tag = `<span class="tag alone" title="Ils finiront par le trouver seuls. L’enseigner leur fait gagner du temps.">${state.research.id === id ? 'ils cherchent' : 'ils y viendront'}</span>`;
        cards.push(
          `<div class="card">${cardHead(def.emoji, def.name, tag)}<p>${escapeHtml(def.desc)}</p>
           <p class="fact">${leverTag(id)}<br><strong>${ERAS[def.era]} · ${escapeHtml(def.date)}</strong><br>${escapeHtml(def.fact)}${sourceLink(id)}</p>
           <button data-teach="${id}"${can(lesson)}>Enseigner · ${price(lesson)}</button></div>`,
        );
        continue;
      }
      // Show only the next step: further knowledge stays a mystery.
      const missing = missingFor(state, def.requires);
      if (missing.every((m) => skillStatus(state, m) === 'available')) {
        locked.push(
          `<div class="card locked">${cardHead('🔒', def.name)}<p>Il leur faut d’abord : ${missing.map((m) => SKILLS[m].name).join(', ')}.</p></div>`,
        );
      } else {
        hidden++;
      }
    }
    for (const id of TOOL_IDS) {
      const def = TOOLS[id];
      if (hasTool(state, id) || missingFor(state, def.requires).length) continue;
      cards.push(
        `<div class="card">${cardHead(def.emoji, def.name, '<span class="tag">cadeau</span>', 'gift')}<p>${escapeHtml(def.desc)}</p>
         <button data-gift="${id}"${can(def.inspirationCost)}>Offrir · ${price(def.inspirationCost)}</button></div>`,
      );
    }
    if (knows(state, 'forage')) {
      cards.push(
        `<div class="card">${cardHead('🍞', 'Manne', '<span class="tag">miracle</span>', 'gift')}<p>${MANNA.food} rations tombent du ciel, pour les jours de disette.</p>
         <button data-manna="1"${can(MANNA.inspirationCost)}>Faire pleuvoir · ${price(MANNA.inspirationCost)}</button></div>`,
      );
    }
    const more = own
      ? '<div class="empty">D’autres découvertes leur viendront, à mesure qu’ils les entreverront.</div>'
      : hidden
        ? `<div class="empty">… et ${hidden} savoir${hidden > 1 ? 's' : ''} encore mystérieux.</div>`
        : '';
    return cards.join('') + locked.join('') + more;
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
        ? '<strong>⏸ Limite du jour atteinte</strong><span>Ton peuple a pensé autant que tu le permets aujourd’hui. Le monde attend demain ; pour reprendre tout de suite, relève la limite dans Accueil › Paramètres › Consommation.</span>'
        : conn
          ? '<strong>⏸ L’esprit de ton peuple s’éveille…</strong><span>Le monde reprend dès qu’il répond.</span>'
          : `<strong>⏸ ${mind.choice ? `${escapeHtml(providerName(mind.choice))} ne répond plus` : 'Aucun assistant'}</strong><span>Ton peuple ne vit pas sans son esprit : le monde attend son retour. Tu peux en choisir un autre dans Accueil › Paramètres.</span>`;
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
          ? `${escapeHtml(providerName(picked))} ne répond pas. Attends son retour, ou choisis-en un autre dans Paramètres.`
          : 'Petit Peuple a besoin d’un assistant (LLM) pour jouer : c’est lui qui fait penser ton peuple. Connecte Claude, ChatGPT ou GitHub Copilot par leur outil en ligne de commande, ou lance un serveur local (Ollama, LM Studio…) : le jeu le trouvera tout seul.',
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

const VOICE_KEY = 'petit-peuple-voice';

/** How the direction they pursue is introduced, by what it will become. */
const QUEST_LEADS = {
  invention: '🧭 Leur propre voie :',
  building: '📐 Ils dessinent les plans de :',
  custom: '🌿 Une coutume se dessine :',
  colony: '🏘️ Ils rêvent d’un second village :',
} as const;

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
    `<p>${escapeHtml(c.desc)}</p><p>Fondé le jour ${Math.floor(c.founded / DAY_LENGTH) + 1}${founders}. ${c.overseas ? 'Une barque' : 'Une caravane'} en rapporte ${escapeHtml(spec.gift)}, sauf en hiver.</p>`
  );
}

/** What their history is made of right now, under the direction they pursue: their age, their sites, the daughter village. */
function historyHtml(state: GameState): string {
  const parts: string[] = [];
  const stock = (have: number, need: number, glyph: string): string => `${Math.min(Math.floor(have), need)}/${need} ${glyph}`;
  for (const b of monuments(state)) {
    if (b.progress >= 1 || !b.monument) continue;
    parts.push(`🏗️ ${b.damaged ? 'En réparation' : 'En chantier'} : <strong>${escapeHtml(b.monument.name)}</strong> · ${Math.floor(b.progress * 100)} %`);
  }
  state.works.forEach((w, i) => {
    const cost = monumentCost(state, w.shape);
    parts.push(
      `📐 À bâtir : <strong>${escapeHtml(w.name)}</strong> <small>(${escapeHtml(MONUMENTS[w.shape].label.toLowerCase())})</small>${
        i === 0 ? `<br><small>Ils réunissent ${stock(state.stock.wood, cost.wood, '🪵')} et ${stock(state.stock.stone, cost.stone, '🪨')}</small>` : ''
      }`,
    );
  });
  if (state.expedition) {
    parts.push(
      `🎒 Départ décidé${state.expedition.name ? ` pour <strong>${escapeHtml(state.expedition.name)}</strong>` : ' : des pionniers se préparent'}${state.expedition.blessed ? ' ✨' : ''}<br><small>Ils attendent un beau matin et des paniers pleins.</small>`,
    );
  }
  const c = localDaughter(state);
  if (c) {
    parts.push(`🏘️ <strong>${escapeHtml(c.name)}</strong> · ${Math.floor(c.pop)} habitants<br><small>${SPECIALITIES[c.speciality].emoji} ${escapeHtml(capitalize(SPECIALITIES[c.speciality].label))}</small>`);
  }
  // The wider realm in a line, which opens the map. A lone hamlet on the home island is already told above.
  const realm = state.realm;
  const count = realm.settlements.length;
  if (realm.settlements.some((d) => !d.local)) {
    parts.push(
      `<button type="button" class="link" data-map title="Ouvrir la carte du monde">🗺️ <strong>${count} ${count > 1 ? 'villages-filles' : 'village-fille'}</strong> · ${formatPop(realmPopulation(state))} âmes</button>`,
    );
  }
  if (realm.parties.length) {
    const road = realm.parties.length;
    const heads = realm.parties.reduce((n, p) => n + p.size, 0);
    const own = realm.parties.find((p) => p.from === 0);
    parts.push(
      `<button type="button" class="link" data-map title="Les suivre sur la carte du monde">🎒 <strong>${road > 1 ? `${road} groupes de pionniers` : 'Des pionniers'}</strong> en route · ${formatPop(heads)} ${heads > 1 ? 'personnes' : 'personne'}</button>${
        own ? `<small>Ceux du village vont ${escapeHtml(SITES[siteOf(state, own.to).kind].toward)}${own.blessed ? ' ✨' : ''}.</small>` : ''
      }`,
    );
  }
  const age = HISTORY_AGES[Math.max(0, state.era)];
  if (age) parts.push(`<small>📜 ${escapeHtml(capitalize(age.name))}</small>`);
  return parts.map((p) => `<div class="site">${p}</div>`).join('');
}

/** The card under the population chip: what kind of place this is, what is known of such places, and what the next rank asks for. */
function rankHtml(state: GameState): string {
  const def = rankDef(state.rank);
  const pop = population(state);
  const seen = state.settlers.length;
  const beds = housing(state);
  const parts = [
    `<header><strong>${def.emoji} ${escapeHtml(capitalize(def.name))}</strong><span class="tag">rang ${state.rank + 1} sur ${RANKS.length}</span></header>`,
    `<p class="now"><strong>${formatPop(pop)} habitant${pop > 1 ? 's' : ''}</strong>${pop > seen ? `, dont ${seen} que tu connais par leur nom` : ''}${
      beds ? `<br>${beds} lit${beds > 1 ? 's' : ''} au village${pop > seen ? ' : chaque toit en abrite bien d’autres' : ''}` : ''
    }</p>`,
    factHtml(def),
  ];
  if (state.rank >= LAST_RANK) {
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

const dayOf = (time: number): number => Math.floor(time / DAY_LENGTH) + 1;

/** What a settlement is called on the map's cards; 0 is the home village. */
const placeName = (state: GameState, id: number): string => (id === 0 ? (state.people?.name ?? 'ton village') : (settlementById(state, id)?.name ?? 'un village oublié'));

/** « du village », « de Beau-Méandre », « d’Eau-Vive » : where people come from. The home people's name often begins with an article, so it is not used here. */
const fromOf = (state: GameState, id: number): string => (id === 0 ? 'du village' : of(placeName(state, id)));

/** How much of the world the people know, in a corner of the map. */
function knownHtml(state: GameState): string {
  const lands = knownSites(state).length;
  if (!lands) return '☁️ Au-delà de leur île, tout est sous les nuages';
  const share = knownShare(state);
  const boats = state.realm.scouts.length;
  const world = share > 0.995 ? 'Le monde entier est connu' : `${Math.max(1, Math.round(share * 100))} % du monde connu`;
  const sailing = boats ? ` · 🧭 ${boats > 1 ? `${boats} barques d’explorateurs` : 'une barque d’explorateurs'} en mer` : '';
  return `☁️ ${world} · ${lands} terre${lands > 1 ? 's' : ''} repérée${lands > 1 ? 's' : ''}${sailing}`;
}

/** The realm in three figures, beside the map. */
function realmSummaryHtml(state: GameState): string {
  const realm = state.realm;
  const count = realm.settlements.length;
  const heads = realm.parties.reduce((n, p) => n + p.size, 0);
  const road = realm.parties.length;
  return [
    '<dl class="figures">',
    `<dt>🏘️ Villages-filles</dt><dd>${count || 'aucun encore'}</dd>`,
    `<dt>👥 Âmes en tout</dt><dd>${formatPop(realmPopulation(state))}</dd>`,
    `<dt>🎒 En route</dt><dd>${road ? `${road} groupe${road > 1 ? 's' : ''} · ${formatPop(heads)}` : 'personne'}</dd>`,
    '</dl>',
    state.expedition
      ? `<p class="note">🎒 Au village, des pionniers se préparent${state.expedition.name ? ` à fonder <strong>${escapeHtml(state.expedition.name)}</strong>` : ''}${state.expedition.blessed ? ' ✨' : ''} : ils attendent un beau matin et des paniers pleins.</p>`
      : '',
  ].join('');
}

/** The creator's hand over the pioneers of the home village: where to go, and a blessing. */
function steerHtml(state: GameState): string {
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
        ? 'Quand ton peuple saura écrire, tu pourras lui montrer la voie.'
        : wish
          ? `Tu leur as montré la voie : <strong>${escapeHtml(SITES[wish].toward)}</strong>. Ils choisiront la meilleure terre libre de ce genre.`
          : 'Ils choisiront seuls. Tu peux leur montrer un genre de lieu :'
    }</p>`,
    `<div class="steer">${chips}</div>`,
    `<button type="button" class="primary bless" data-bless="1"${what && rich ? '' : ' disabled'}>✨ Bénir les pionniers (${BLESS_COST})</button>`,
    `<p class="note">${blessNote} <span class="purse">Tu as ${Math.floor(state.inspiration)} ✨.</span></p>`,
  ].join('');
}

/** The card of whatever was clicked on the map; null when it is no longer there. Everything from the state is escaped. */
function targetHtml(state: GameState, target: MapTarget): string | null {
  if (target.kind === 'settlement') {
    const d = settlementById(state, target.id);
    return d ? settlementHtml(state, d) : null;
  }
  if (target.kind === 'party') {
    const p = state.realm.parties.find((o) => o.id === target.id);
    return p ? partyHtml(state, p) : null;
  }
  if (target.kind === 'site') {
    const s = state.realm.sites[target.id];
    // Once someone lives there it is no longer free land: the settlement has its own card.
    return s && s.known && !state.realm.settlements.some((d) => d.site === s.id && !d.local) ? siteHtml(state, s) : null;
  }
  if (target.kind === 'scout') {
    const s = state.realm.scouts.find((o) => o.id === target.id);
    return s ? scoutHtml(state, s) : null;
  }
  return null;
}

function scoutHtml(state: GameState, s: Scout): string {
  const back = state.time >= s.turns;
  const done = Math.max(0, Math.min(1, (state.time - s.left) / Math.max(1, s.back - s.left)));
  const seen = tellSites(state, s.found);
  return [
    `<header><strong>🧭 Explorateurs</strong><span class="tag">${back ? '⛵ sur le retour' : '⛵ vers l’inconnu'}</span></header>`,
    `<p class="now">Une poignée de curieux ${escapeHtml(fromOf(state, s.from))} ${back ? 'rentrent raconter ce qu’ils ont vu' : 'vont jusqu’au bord du monde connu, voir ce que cachent les nuages'}.</p>`,
    '<dl>',
    s.name ? `<dt>À l’appel de</dt><dd>${escapeHtml(s.name)}</dd>` : '',
    `<dt>Départ</dt><dd>Jour ${dayOf(s.left)}, depuis ${escapeHtml(placeName(state, s.from))}</dd>`,
    `<dt>Retour</dt><dd>${s.back - state.time < DAY_LENGTH ? 'bientôt' : `vers le jour ${dayOf(s.back)}`}</dd>`,
    `<dt>Déjà vu</dt><dd>${seen ? escapeHtml(seen) : 'rien que la mer, pour l’instant'}</dd>`,
    '</dl>',
    `<div class="bar" title="Voyage accompli"><i style="width:${(done * 100).toFixed(0)}%"></i></div>`,
    '<p class="desc">La mer est grande : il arrive, rarement, qu’une barque ne rentre pas.</p>',
  ].join('');
}

function settlementHtml(state: GameState, d: Settlement): string {
  const def = rankDef(d.rank);
  const spec = SPECIALITIES[d.speciality];
  const site = SITES[siteOf(state, d.site).kind];
  const pop = Math.floor(d.pop);
  const mother = placeName(state, d.parent);
  const by = d.founders.length ? list(d.founders) : `des pionniers ${escapeHtml(fromOf(state, d.parent))}`;
  // « village de pêche » is how the game names what a place lives on; a city that lives on it is a « cité de pêche ».
  const living = `${def.name} ${spec.label.replace(/^village\s+/, '')}`;
  return [
    `<header><strong>${escapeHtml(d.name)}</strong><span class="tag">${def.emoji} ${escapeHtml(def.name)}</span></header>`,
    `<p class="now"><strong>${formatPop(pop)} habitant${pop > 1 ? 's' : ''}</strong> · ${spec.emoji} ${escapeHtml(capitalize(living))}</p>`,
    d.desc ? `<p class="desc">${escapeHtml(d.desc)}</p>` : '',
    '<dl>',
    `<dt>Fondation</dt><dd>Jour ${dayOf(d.founded)}, par ${by}${d.blessed ? ' ✨' : ''}</dd>`,
    `<dt>Village-mère</dt><dd>${escapeHtml(capitalize(mother))}</dd>`,
    `<dt>Lieu</dt><dd>${d.local ? '🏝️ sur l’île du village' : `${site.emoji} ${escapeHtml(site.label)}`}</dd>`,
    `<dt>Échanges</dt><dd>${d.overseas ? '⛵ Une barque' : '🛒 Une caravane'} en rapporte ${escapeHtml(spec.gift)}, sauf en hiver</dd>`,
    '</dl>',
    `<button type="button" class="primary" data-settlement="${d.id}">${d.local ? 'Voir le hameau dans le village' : 'Voir ce village sur la carte'}</button>`,
    factHtml(def),
  ].join('');
}

function partyHtml(state: GameState, p: Party): string {
  const site = siteOf(state, p.to);
  const def = SITES[site.kind];
  const joined = p.join === null ? null : settlementById(state, p.join);
  const from = placeName(state, p.from);
  const done = Math.max(0, Math.min(1, (state.time - p.left) / Math.max(1, p.arrives - p.left)));
  const goal = joined
    ? `prêter main-forte à <strong>${escapeHtml(joined.name)}</strong>`
    : `fonder ${p.name ? `<strong>${escapeHtml(p.name)}</strong>` : 'un nouveau foyer'}`;
  return [
    `<header><strong>🎒 Pionniers</strong><span class="tag">${p.bySea ? '⛵ en barque' : '🥾 à pied'}</span></header>`,
    `<p class="now"><strong>${formatPop(p.size)} ${p.size > 1 ? 'personnes' : 'personne'}</strong> ${p.size > 1 ? 'vont' : 'va'} ${escapeHtml(def.toward)} (${def.emoji} ${escapeHtml(def.label)}) pour ${goal}.</p>`,
    p.desc && !joined ? `<p class="desc">${escapeHtml(p.desc)}</p>` : '',
    '<dl>',
    `<dt>Qui</dt><dd>${p.founders.length ? `${list(p.founders)}${p.size > p.founders.length ? ' et les leurs' : ''}` : `des familles ${escapeHtml(fromOf(state, p.from))}`}</dd>`,
    `<dt>Départ</dt><dd>Jour ${dayOf(p.left)}, depuis ${escapeHtml(from)}</dd>`,
    `<dt>Arrivée</dt><dd>${p.arrives - state.time < DAY_LENGTH ? 'bientôt' : `vers le jour ${dayOf(p.arrives)}`}${p.blessed ? ' · ✨ bénis' : ''}</dd>`,
    '</dl>',
    `<div class="bar" title="Chemin parcouru"><i style="width:${(done * 100).toFixed(0)}%"></i></div>`,
    `<p class="desc">${p.incident ? INCIDENT_TOLD[p.incident] : 'Rien à signaler en chemin : nul ne se perd jamais sur ces routes.'}</p>`,
  ].join('');
}

function siteHtml(state: GameState, s: Site): string {
  const def = SITES[s.kind];
  const coming = state.realm.parties.find((p) => p.to === s.id && p.join === null);
  const can = steerable(state);
  const wished = state.realm.wish === s.kind;
  const boats = s.kind !== 'island' || !!harbour(state);
  return [
    `<header><strong>${def.emoji} ${escapeHtml(capitalize(def.label))}</strong><span class="tag free">${coming ? 'bientôt habitée' : 'terre libre'}</span></header>`,
    `<p class="now">${SITE_ABOUT[s.kind]}</p>`,
    `<p class="desc">On y vivrait en ${escapeHtml(SPECIALITIES[def.speciality].label)} ; un tel lieu peut grandir jusqu’à devenir ${escapeHtml(rankDef(s.capacity).a)}.${def.hard ? ' La terre y est rude : les débuts seront plus lents.' : ''}</p>`,
    coming ? `<p class="desc">🎒 ${formatPop(coming.size)} pionniers ${escapeHtml(fromOf(state, coming.from))} sont déjà en route pour s’y installer.</p>` : '',
    `<button type="button" class="primary" data-steer="${s.kind}"${can && !wished ? '' : ' disabled'}>${wished ? `✓ Ils iront ${escapeHtml(def.toward)}` : 'Envoyer les prochains pionniers par ici'}</button>`,
    `<p class="note">${
      !can
        ? 'Quand ton peuple saura écrire, tu pourras lui montrer la voie.'
        : `Tu ne leur montres qu’un genre de lieu : ils iront « ${escapeHtml(def.toward)} », sur la meilleure terre libre de ce genre.${boats ? '' : ' Sans embarcadère au village, ils ne pourront pas prendre la mer.'}`
    }</p>`,
  ].join('');
}

/** How they are, at a glance: one gauge, out of a hundred, in steps of five. */
function meter(emoji: string, label: string, value: number): string {
  const v = Math.round(Math.max(0, Math.min(100, value)) / 5) * 5;
  return `<span title="${label} : ${v} %">${emoji}<span class="bar ${v > 60 ? 'good' : v > 30 ? '' : 'low'}"><i style="width:${v}%"></i></span></span>`;
}

/** Who a settler is, for their card. Everything that comes from the game state is escaped. */
function personHtml(state: GameState, s: Settler): string {
  const child = s.age < ADULT_AGE;
  const trait = TRAITS[s.trait];
  const craft = s.craft ? CRAFTS[s.craft] : null;
  const names = (list: readonly Settler[]): string => list.map((o) => escapeHtml(o.name)).join(', ');
  const partner = partnerOf(state, s);
  const parents = parentsOf(state, s);
  const children = childrenOf(state, s);
  const siblings = siblingsOf(state, s);
  const family: string[] = [];
  if (partner) family.push(`<dt>En couple avec</dt><dd>${escapeHtml(partner.name)}</dd>`);
  if (children.length) family.push(`<dt>Enfant${children.length > 1 ? 's' : ''}</dt><dd>${names(children)}</dd>`);
  if (parents.length) family.push(`<dt>Parents</dt><dd>${parents.map((p) => escapeHtml(p.name)).join(' et ')}</dd>`);
  if (siblings.length) family.push(`<dt>Fratrie</dt><dd>${names(siblings)}</dd>`);
  const mood = s.mood > 80 ? '😄 rayonne de joie' : s.mood > 60 ? '😊 le cœur léger' : s.mood > 40 ? '😐 d’humeur tranquille' : s.mood > 20 ? '😟 le cœur gros' : '😢 au plus bas';
  const face = portraitOf(s);
  const hunger = s.hunger > 70 ? 'le ventre plein' : s.hunger > 40 ? 'un petit creux' : s.hunger > 15 ? 'faim' : 'le ventre qui crie';
  const memory = s.memory.length
    ? `<ul>${[...s.memory].reverse().map((m) => `<li>${escapeHtml(m)}</li>`).join('')}</ul>`
    : '<p class="empty">Rien de marquant encore. Un câlin, peut-être ?</p>';
  return [
    // « ancien·ne » : nobody here is a « il » or an « elle », and every other word on the card is invariable.
    `<header>${face ? `<span class="portrait"><img src="${face}" alt=""></span>` : ''}<span class="who"><strong>${escapeHtml(s.name)}</strong><span class="tag${s.elder ? ' elder' : ''}">${child ? 'enfant' : s.elder ? 'ancien·ne' : 'adulte'}</span></span></header>`,
    `<p class="now">${escapeHtml(capitalize(describeTask(s)))} · ${mood} · ${hunger}${s.cold ? ' · 🥶 a froid' : ''}${s.sick > 0 ? ' · 🤧 a un rhume, se repose' : ''}</p>`,
    `<div class="meters">${meter('😊', 'Humeur', s.mood)}${meter('🍞', 'Ventre plein', s.hunger)}${meter('❤️', 'Santé', s.health)}</div>`,
    s.elder
      ? `<div class="row"><span class="glyph">🧓</span><div><strong>Parmi les anciens du village</strong><p>Cheveux blancs et longue mémoire : laisse les lourdes charges aux plus jeunes, et raconte le passé aux petits.</p><p class="bonus">Ses idées comptent pour ${ELDER_WISDOM}, et les enfants grandissent plus vite à ses côtés.</p></div></div>`
      : '',
    `<div class="row" title="${escapeHtml(trait.bonus)}"><span class="glyph">${trait.emoji}</span><div><strong>${escapeHtml(trait.label)}</strong><p>${escapeHtml(trait.desc)}</p><p class="bonus">${escapeHtml(trait.bonus)}</p></div></div>`,
    // In good health there is nothing to add to the gauge.
    s.health > 70
      ? ''
      : `<div class="row"><span class="glyph">${s.health > 35 ? '🧡' : '💔'}</span><div><strong>Santé : ${Math.max(0, Math.round(s.health))} %</strong><p>${s.health > 35 ? 'Affaibli : la faim, le froid ou la maladie l’usent.' : 'En danger de mort : il lui faut manger et se réchauffer.'}</p></div></div>`,
    `<div class="row"><span class="glyph">${DREAMS[s.dream].emoji}</span><div><strong>${escapeHtml(DREAMS[s.dream].label)}</strong><p>${escapeHtml(DREAMS[s.dream].desc)}</p><p class="bonus">${s.fulfilled ? '✨ Ce rêve s’est réalisé.' : `Son rêve : ${escapeHtml(DREAMS[s.dream].goal)}`}</p></div></div>`,
    craft
      ? `<div class="row"><span class="glyph">${craft.emoji}</span><div><strong>${escapeHtml(craft.title)}</strong><p>${escapeHtml(craft.desc)}</p><p class="bonus">Un peu plus d’aisance dans cet ouvrage, qui l’attire avant les autres.</p></div></div>`
      : `<div class="row"><span class="glyph">${child ? '🧸' : '🌱'}</span><div><strong>${child ? 'Pas encore de métier' : 'Touche-à-tout'}</strong><p>${child ? 'Joue, et regarde faire les grands.' : 'Son métier viendra de ce que ses mains feront le plus.'}</p></div></div>`,
    '<h3>Famille</h3>',
    family.length ? `<dl>${family.join('')}</dl>` : `<p class="empty">${state.settlers.indexOf(s) < 2 && !s.parents ? 'Parmi les deux premiers à avoir ouvert les yeux.' : 'A ouvert les yeux sans parents, comme les tout premiers : le village est sa famille.'}</p>`,
    '<h3>Ce qui compte pour ' + escapeHtml(s.name) + '</h3>',
    memory,
  ].join('');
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

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function providerName(id: string): string {
  return PROVIDERS.find((p) => p.id === id)?.name ?? (id === 'custom' ? 'Serveur LLM_URL' : id);
}
