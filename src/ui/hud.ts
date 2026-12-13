import type { UiSound } from '../audio/sound';
import { INSTINCT, TALKING, describeTask, type Mind } from '../llm/mind';
import { PROVIDERS } from '../llm/providers';
import { LIMITS, TALKS, compact, spentInAll, spentToday, type Talk, type Tally } from '../llm/usage';
import { EFFECT_LABELS, ERAS, MANNA, SKILLS, SKILL_IDS, TOOLS, TOOL_IDS, type SkillId, type ToolId } from '../sim/catalog';
import { HISTORY_AGES, MONUMENTS, SPECIALITIES, annalDate, monumentCost, monuments } from '../sim/history';
import { ELDER_WISDOM } from '../sim/life';
import { CRAFTS, TRAITS, childrenOf, parentsOf, partnerOf, siblingsOf } from '../sim/people';
import { DAY_LENGTH, SEASONS, seasonOf } from '../sim/seasons';
import {
  ADULT_AGE,
  MIND_STAGES,
  averageMood,
  dayNumber,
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
} from '../sim/sim';
import { SOURCES } from '../sim/sources';
import type { Building, GameState, Settler } from '../sim/types';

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
function sourceLink(id: SkillId): string {
  const source = SOURCES[id];
  // Only a web address may become a link, whatever ends up in the data.
  if (!source || !/^https?:\/\//i.test(source.url)) return '';
  return `<a class="source" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">Source : ${escapeHtml(source.label)}</a>`;
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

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
  private readonly badge = el('llm-badge');
  private readonly prayers = el('prayers');
  private readonly research = el('research');
  private readonly teachable = el('teachable');
  private readonly known = el('known');
  private readonly journal = el('journal');
  private readonly input = el<HTMLInputElement>('say-input');
  private readonly homeDialog = el<HTMLDialogElement>('home');
  private readonly homeProviders = el('home-providers');
  private readonly homeNote = el('home-note');
  private readonly homeUsage = el('home-usage');
  private readonly homeLimit = el<HTMLSelectElement>('home-limit');
  private readonly homeTalk = el<HTMLSelectElement>('home-talk');
  private readonly homeMute = el<HTMLInputElement>('home-mute');
  private readonly homeVolume = el<HTMLInputElement>('home-volume');
  private readonly soundChip = el<HTMLButtonElement>('sound-toggle');
  private readonly brand = el('brand');
  private readonly toShrine = el<HTMLButtonElement>('to-shrine');
  private readonly shrine = el<HTMLDialogElement>('shrine');
  private readonly shrineTitle = el('shrine-title');
  private readonly shrineDesc = el('shrine-desc');
  private readonly shrineNotion = el('shrine-notion');
  private readonly shrineChat = el('shrine-chat');
  private readonly shrineInput = el<HTMLInputElement>('shrine-input');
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
  /** True while a settler is thinking about what was just said at the sanctuary. */
  waiting = false;
  /** Last line of the conversation already read aloud. */
  private spoken = 0;
  /** What the player ticked on the home screen; null until they touch it. */
  private homeChoice: string | null = null;
  private fresh = false;
  private firstFound: string = INSTINCT;
  private mind: Mind | null = null;

  constructor(
    private readonly actions: HudActions,
    private readonly sound: SoundSettings,
  ) {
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
    const form = el<HTMLFormElement>('say');
    const input = this.input;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      actions.say(text);
    });
    el('to-home').addEventListener('click', () => actions.home());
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
    const send = (): void => {
      const text = this.shrineInput.value.trim();
      if (!text) return;
      this.shrineInput.value = '';
      actions.commune(text, this.asIdea);
      this.shrineIdea.setAttribute('aria-pressed', 'false');
      this.shrineInput.placeholder = 'Parle-leur, pose une question…';
    };
    el<HTMLFormElement>('shrine-form').addEventListener('submit', (e) => {
      e.preventDefault();
      send();
    });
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
    this.soundChip.addEventListener('click', () => {
      this.sound.muted = !this.sound.muted;
      this.showSound();
      actions.ui('click');
    });
    this.showSound();
    el('home-new').addEventListener('click', () => {
      if (!confirm('Recommencer un monde tout neuf ? Le village actuel sera perdu.')) return;
      this.fresh = true;
      this.homeDialog.close();
    });
    // The home screen is where the game starts: Escape does not skip it.
    this.homeDialog.addEventListener('cancel', (e) => e.preventDefault());
    this.homeDialog.addEventListener('close', () => {
      actions.ui('open');
      actions.start(this.selected(), this.fresh);
    });
  }

  /** The three sound controls say the same thing: the checkbox, the slider and the chip of the top bar. */
  private showSound(): void {
    const muted = this.sound.muted;
    const percent = Math.round(this.sound.volume * 100);
    this.homeMute.checked = muted;
    if (this.homeVolume.value !== String(percent)) this.homeVolume.value = String(percent);
    this.soundChip.textContent = muted || percent === 0 ? '🔇' : '🔊';
    this.soundChip.title = muted ? 'Remettre le son' : 'Couper le son';
    this.soundChip.setAttribute('aria-pressed', String(muted));
  }

  private get asIdea(): boolean {
    return this.shrineIdea.getAttribute('aria-pressed') === 'true';
  }

  /** True while the player is at the sanctuary: the settlers then speak to them directly. */
  get communing(): boolean {
    return this.shrine.open;
  }

  openShrine(): void {
    if (this.shrine.open || this.toShrine.hidden || this.homeDialog.open) return;
    this.actions.ui('open');
    this.shrine.showModal();
    this.shrineInput.focus();
  }

  /** The sanctuary shows either the conversation or the chronicle. */
  private showTab(annals: boolean): void {
    this.shrineTalk.hidden = annals;
    this.shrineAnnals.hidden = !annals;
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
        this.shrineInput.value = result[0]?.transcript ?? '';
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

  private updateShrine(state: GameState): void {
    const open = !!sanctuary(state);
    this.toShrine.hidden = !open;
    if (!open) {
      if (this.shrine.open) this.shrine.close();
      return;
    }
    const place = knows(state, 'temple') ? '🛕' : knows(state, 'megaliths') ? '🗿' : '🙏';
    this.set(this.toShrine, `${place} ${escapeHtml(state.belief?.name ?? 'Sanctuaire')}`);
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
    if (this.shrineIdea.textContent !== label) this.shrineIdea.textContent = label;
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
    const lines = state.chat.map((l) => `<div class="line ${l.kind}">${escapeHtml(l.text)}</div>`);
    for (const p of state.prayers) lines.push(`<div class="line prayer">🙏 « ${escapeHtml(p.text)} »</div>`);
    if (this.waiting) lines.push('<div class="line">…</div>');
    const before = this.last.get(this.shrineChat);
    this.set(this.shrineChat, lines.join('') || '<div class="empty">Le sanctuaire est silencieux. Dis-leur quelque chose.</div>');
    if (before !== this.last.get(this.shrineChat)) this.shrineChat.scrollTop = this.shrineChat.scrollHeight;
    for (const l of state.chat) {
      if (l.id <= this.spoken) continue;
      this.spoken = l.id;
      if (l.kind === 'settler' && this.shrineVoice.checked) this.speak(l.text);
    }
  }

  /** The mind ticked on the home screen: the player's pick, else their last choice, else the first one found. */
  private selected(): string {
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
    el('home-play').textContent = resume ? `Continuer · ${resume}` : 'Commencer';
    el('home-new').hidden = !resume;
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
        `<span class="chip" title="Nourriture">🍓 ${n(state.stock.food)}<small>/${cap}</small></span>`,
        `<span class="chip" title="Bois">🪵 ${n(state.stock.wood)}</span>`,
        `<span class="chip" title="Pierre">🪨 ${n(state.stock.stone)}</span>`,
        `<span class="chip" title="Habitants / lits">👥 ${state.settlers.length}${housing(state) ? `<small>/${housing(state)}</small>` : ''}</span>`,
        `<span class="chip" title="Humeur du village">${averageMood(state) > 60 ? '😊' : averageMood(state) > 40 ? '😐' : '😢'} ${n(averageMood(state))}</span>`,
        // Full means wasted: say so, since nothing else tells a player who is only watching.
        state.inspiration >= MAX_INSPIRATION - 0.5
          ? `<span class="chip full" title="Ton inspiration déborde : tout ce qui vient en plus est perdu. Enseigne-leur quelque chose, offre un outil ou souffle une idée.">✨ ${n(state.inspiration)} <small>pleine !</small></span>`
          : `<span class="chip" title="Ton inspiration : elle sert à enseigner et à offrir. Le premier câlin du jour à chaque colon en donne aussi.">✨ ${n(state.inspiration)} <small class="rate">+${(inspirationRate(state) * 60).toFixed(0)}/min</small></span>`,
      ].join(''),
    );
    this.set(this.brand, escapeHtml(state.people?.name ?? 'Petit Peuple'));
    // A long name is cut with an ellipsis: the whole of it stays one hover away.
    const title = state.people ? `${state.people.name} : le nom que ton peuple s’est donné` : 'Petit Peuple';
    if (this.brand.title !== title) this.brand.title = title;
    this.updateShrine(state);
    const hint = knows(state, 'forage') ? 'Parle à ton peuple…' : 'Parle à ton peuple… « Cueillez les baies des buissons »';
    if (this.input.placeholder !== hint) this.input.placeholder = hint;
    this.set(this.clock, `${isNight(state) ? '🌙' : SEASONS[seasonOf(state)].emoji} ${SEASONS[seasonOf(state)].name} · Jour ${dayNumber(state)}`);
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
      `<div class="bar"><i style="width:${Math.min(100, (done / cost) * 100).toFixed(0)}%"></i></div>`;
    this.set(
      this.research,
      (current
        ? `💡 Ils réfléchissent à : <strong>${SKILLS[current].emoji} ${SKILLS[current].name}</strong>${bar(state.research.progress, SKILLS[current].ideaCost)}`
        : quest
          ? `${QUEST_LEADS[quest.kind ?? 'invention']} <strong>${escapeHtml(quest.name)}</strong><br><small>${escapeHtml(quest.desc)}${
              quest.kind === 'colony' ? '' : ` · ${EFFECT_LABELS[quest.effect]}`
            }</small>${bar(quest.progress, quest.cost)}`
          : knows(state, 'writing')
            ? '🧭 L’Histoire a commencé : ils choisissent leur prochaine voie…'
            : '💡 Ils n’ont plus d’idées à creuser seuls. À toi de les guider !') + historyHtml(state),
    );

    this.set(this.teachable, this.teachableHtml(state));
    const knownChips = [
      ...state.known.map(
        (id) => {
          const tip = `${ERAS[SKILLS[id].era]}, ${SKILLS[id].date}. ${SKILLS[id].fact}`;
          const body = `${SKILLS[id].emoji} ${SKILLS[id].name}`;
          const source = SOURCES[id];
          // A click on what they know opens where it can be checked.
          return source && /^https?:\/\//i.test(source.url)
            ? `<a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(`${tip} Source : ${source.label} (clic pour l’ouvrir).`)}">${body}</a>`
            : `<span title="${escapeHtml(tip)}">${body}</span>`;
        },
      ),
      ...state.tools.map((id) => `<span class="tool" title="${escapeHtml(TOOLS[id].desc)}">${TOOLS[id].emoji} ${TOOLS[id].name}</span>`),
      ...state.inventions.map(
        (i) => `<span class="invention" title="${escapeHtml(`${i.desc} (${EFFECT_LABELS[i.effect]})`)}">🧭 ${escapeHtml(i.name)}</span>`,
      ),
      ...monuments(state)
        .filter((b) => b.progress >= 1 && b.monument)
        .map((b) => {
          const m = b.monument!;
          return `<span class="monument" title="${escapeHtml(`${MONUMENTS[m.shape].label} : ${m.desc} (${EFFECT_LABELS[m.effect]})`)}">${MONUMENTS[m.shape].emoji} ${escapeHtml(m.name)}</span>`;
        }),
      ...state.customs.map((c) => `<span class="custom" title="${escapeHtml(`Coutume : ${c.desc} (${EFFECT_LABELS[c.effect]}, à demi-force)`)}">🌿 ${escapeHtml(c.name)}</span>`),
    ];
    this.set(this.known, knownChips.join('') || '<span class="empty">Rien encore. Tout est à apprendre.</span>');

    this.set(
      this.journal,
      state.log
        .slice(-7)
        .map((e) => `<div class="entry ${e.kind}${state.time - e.time > 45 ? ' old' : ''}">${escapeHtml(e.text)}</div>`)
        .join(''),
    );

    this.updateMind(mind);
  }

  private teachableHtml(state: GameState): string {
    const can = (cost: number): string => (state.inspiration + 1e-9 >= cost ? '' : ' disabled');
    const price = (cost: number): string => (cost > 0 ? `${cost} ✨` : 'offert');
    const cards: string[] = [];
    const locked: string[] = [];
    let hidden = 0;

    const skills = [...SKILL_IDS].sort((a, b) => Number(SKILLS[b].revelation) - Number(SKILLS[a].revelation));
    for (const id of skills) {
      const def = SKILLS[id];
      const status = skillStatus(state, id);
      if (status === 'known') continue;
      if (status === 'available') {
        const alone = !def.revelation || knows(state, 'writing');
        const tag = alone
          ? `<span class="tag alone" title="Ils finiront par le trouver seuls. L’enseigner leur fait gagner du temps.">${state.research.id === id ? 'ils cherchent' : 'ils y viendront'}</span>`
          : '<span class="tag" title="Ils ne le trouveront jamais seuls.">révélation</span>';
        cards.push(
          `<div class="card"><header>${def.emoji} ${def.name}${tag}</header><p>${escapeHtml(def.desc)}</p>
           <p class="fact"><strong>${ERAS[def.era]} · ${escapeHtml(def.date)}</strong><br>${escapeHtml(def.fact)}${sourceLink(id)}</p>
           <button data-teach="${id}"${can(def.inspirationCost)}>Enseigner · ${price(def.inspirationCost)}</button></div>`,
        );
        continue;
      }
      // Show only the next step: further knowledge stays a mystery.
      const missing = missingFor(state, def.requires);
      if (missing.every((m) => skillStatus(state, m) === 'available')) {
        locked.push(
          `<div class="card locked"><header>🔒 ${def.name}</header><p>Il leur faut d’abord : ${missing.map((m) => SKILLS[m].name).join(', ')}.</p></div>`,
        );
      } else {
        hidden++;
      }
    }
    for (const id of TOOL_IDS) {
      const def = TOOLS[id];
      if (hasTool(state, id) || missingFor(state, def.requires).length) continue;
      cards.push(
        `<div class="card"><header>${def.emoji} ${def.name}<span class="tag">cadeau</span></header><p>${escapeHtml(def.desc)}</p>
         <button data-gift="${id}"${can(def.inspirationCost)}>Offrir · ${price(def.inspirationCost)}</button></div>`,
      );
    }
    if (knows(state, 'forage')) {
      cards.push(
        `<div class="card"><header>🍞 Manne<span class="tag">miracle</span></header><p>${MANNA.food} rations tombent du ciel, pour les jours de disette.</p>
         <button data-manna="1"${can(MANNA.inspirationCost)}>Faire pleuvoir · ${price(MANNA.inspirationCost)}</button></div>`,
      );
    }
    const more = hidden ? `<div class="empty">… et ${hidden} savoir${hidden > 1 ? 's' : ''} encore mystérieux.</div>` : '';
    return cards.join('') + locked.join('') + more;
  }

  private providersHtml(mind: Mind, selected: string): string {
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
    if (selected !== INSTINCT && !mind.found.some((c) => c.providerId === selected)) {
      rows.push(
        `<label class="provider down"><input type="radio" name="mind" value="${escapeHtml(selected)}" checked><span><strong>🧠 ${escapeHtml(
          providerName(selected),
        )}</strong><small>Ne répond pas pour l’instant. Le jeu se reconnectera tout seul à son retour.</small></span></label>`,
      );
    }
    rows.push(
      `<label class="provider"><input type="radio" name="mind" value="${INSTINCT}"${
        selected === INSTINCT ? ' checked' : ''
      }><span><strong>🌱 Sans LLM, à l’instinct</strong><small>Ils reconnaissent des mots-clés (« feu », « cueillir »…) et répondent par quelques phrases toutes faites.</small></span></label>`,
    );
    return rows.join('');
  }

  /** What the game spent on the ticked mind, and what kind of account pays for it. */
  private usageHtml(mind: Mind, selected: string): string {
    if (selected === INSTINCT) return '<p class="note">Sans LLM, ton peuple ne consomme rien.</p>';
    const conn = mind.found.find((c) => c.providerId === selected);
    const subscription = PROVIDERS.find((p) => p.id === selected)?.kind === 'cli';
    const line = (t: Tally): string => {
      if (!t.requests) return 'rien encore';
      const tokens = t.input + t.output ? ` · ${compact(t.input)} jetons lus, ${compact(t.output)} écrits` : '';
      const cost = t.cost ? ` · ≈ ${t.cost.toFixed(2).replace('.', ',')} $` : '';
      return `${t.requests} message${t.requests > 1 ? 's' : ''}${tokens}${cost}`;
    };
    const today = spentToday(mind.book, selected);
    const all = spentInAll(mind.book, selected);
    const limit = mind.book.limit;
    const account = conn?.account ? capitalize(escapeHtml(conn.account)) : subscription ? 'Abonnement' : 'Serveur local, rien n’est facturé';
    const reached = limit > 0 && today.requests >= limit;
    return [
      '<dl>',
      `<dt>Compte</dt><dd>${account}</dd>`,
      `<dt>Aujourd’hui</dt><dd>${line(today)}${limit ? ` (limite : ${limit})` : ''}</dd>`,
      `<dt>Depuis le début</dt><dd>${line(all)}</dd>`,
      '</dl>',
      reached ? '<p class="warn">Limite du jour atteinte : ton peuple suit son instinct jusqu’à demain.</p>' : '',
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
    this.badge.classList.toggle('ok', mind.status === 'connected' && !mind.capped);
    this.badge.classList.toggle('warn', (mind.status === 'absent' && mind.choice !== null) || mind.capped);
    this.badge.title = conn && mind.model ? `${conn.providerName} · modèle ${mind.model}, effort ${mind.effort.label} : réglés par le jeu selon l’âge de ta civilisation.` : (this.badge.textContent ?? '');
    this.set(
      this.badge,
      conn && mind.capped
        ? `🌱 Instinct · limite du jour atteinte`
        : conn
        ? `🧠 ${escapeHtml(conn.providerName)} · ${mind.model ? MIND_STAGES[mind.stage] : 'l’esprit s’éveille…'}${mind.busy ? ' …' : ''}`
        : mind.status === 'instinct'
          ? '🌱 Instinct'
          : mind.choice === null || mind.status === 'searching'
            ? '🔎 Recherche d’un esprit…'
            : `🌱 Instinct · ${escapeHtml(providerName(mind.choice))} ne répond pas`,
    );
    if (!this.homeDialog.open) return;
    this.firstFound = mind.found[0]?.providerId ?? INSTINCT;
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
          : 'Rien trouvé pour l’instant. Le jeu reconnaît tout seul un abonnement Claude, ChatGPT ou GitHub Copilot déjà connecté par son outil en ligne de commande (<code>claude</code>, <code>codex</code>, <code>copilot</code>), ou un serveur local (Ollama, LM Studio, llama.cpp…). Il apparaîtra ici dès qu’il répond.',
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
  const c = state.colony;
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
  if (!knows(state, 'writing')) return '';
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
  if (state.expedition) parts.push(`🎒 Départ décidé pour <strong>${escapeHtml(state.expedition.name)}</strong><br><small>Ils attendent un beau matin et des paniers pleins.</small>`);
  if (state.colony) {
    const c = state.colony;
    parts.push(`🏘️ <strong>${escapeHtml(c.name)}</strong> · ${Math.floor(c.pop)} habitants<br><small>${SPECIALITIES[c.speciality].emoji} ${escapeHtml(capitalize(SPECIALITIES[c.speciality].label))}</small>`);
  }
  const age = HISTORY_AGES[Math.max(0, state.era)];
  if (age) parts.push(`<small>📜 ${escapeHtml(capitalize(age.name))}</small>`);
  return parts.map((p) => `<div class="site">${p}</div>`).join('');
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
  const hunger = s.hunger > 70 ? 'le ventre plein' : s.hunger > 40 ? 'un petit creux' : s.hunger > 15 ? 'faim' : 'le ventre qui crie';
  const memory = s.memory.length
    ? `<ul>${[...s.memory].reverse().map((m) => `<li>${escapeHtml(m)}</li>`).join('')}</ul>`
    : '<p class="empty">Rien de marquant encore. Un câlin, peut-être ?</p>';
  return [
    // « ancien·ne » : nobody here is a « il » or an « elle », and every other word on the card is invariable.
    `<header><strong>${escapeHtml(s.name)}</strong><span class="tag${s.elder ? ' elder' : ''}">${child ? 'enfant' : s.elder ? 'ancien·ne' : 'adulte'}</span></header>`,
    `<p class="now">${escapeHtml(capitalize(describeTask(s)))} · ${mood} · ${hunger}${s.cold ? ' · 🥶 a froid' : ''}${s.sick > 0 ? ' · 🤧 a un rhume, se repose' : ''}</p>`,
    s.elder
      ? `<div class="row"><span class="glyph">🧓</span><div><strong>Parmi les anciens du village</strong><p>Cheveux blancs et longue mémoire : laisse les lourdes charges aux plus jeunes, et raconte le passé aux petits.</p><p class="bonus">Ses idées comptent pour ${ELDER_WISDOM}, et les enfants grandissent plus vite à ses côtés.</p></div></div>`
      : '',
    `<div class="row" title="${escapeHtml(trait.bonus)}"><span class="glyph">${trait.emoji}</span><div><strong>${escapeHtml(trait.label)}</strong><p>${escapeHtml(trait.desc)}</p><p class="bonus">${escapeHtml(trait.bonus)}</p></div></div>`,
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
