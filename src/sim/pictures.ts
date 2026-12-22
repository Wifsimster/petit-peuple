import { AXIS_DEFS, type AxisId } from './axes';
import { MONUMENTS } from './history';
import type { Direction } from './types';

/**
 * What a work of their own looks like. Their mind invents freely, and names in
 * plain French: a « Fête des moissons » shows sheaves, a « Tour des étoiles » a
 * spyglass. The name speaks first, then what it says of itself; failing both,
 * the domain it belongs to. Nothing is stored: the same words always give the
 * same picture.
 */

/**
 * Beginnings of words, without accents. The first line that fits wins, whatever the order of the words: in « Fête des
 * moissons » or « Tour des étoiles », the second one is the one to draw, so the precise lines come before the vague ones.
 */
const WORDS: ReadonlyArray<readonly [emoji: string, stems: string]> = [
  // What the hands hold, whatever it is made for.
  ['💧', 'puits|fontaine|source|citerne|aqueduc|canal|canaux|rigole|irrigation|bain'],
  ['🌙', 'lune|lunaison'],
  ['🔭', 'etoile|astre|ciel|celeste|astronom|comete|eclipse|relativite'],
  ['🔍', 'optique|loupe|lentille|microscope|microbe|experiment|enquete|genome|adn'],
  ['🌾', 'moisson|recolte|semaill|semence|champ$|ble|epi|cereale|labour|charrue'],
  ['🍞', 'pain|farine|four|boulang|galette'],
  ['🍲', 'repas|banquet|festin|soupe|cuisine|cuisson|marmite'],
  ['🍯', 'miel|ruche|abeille'],
  ['🍇', 'vigne|vin|verger|fruit|baie'],
  ['🐟', 'poisson|peche|filet|harpon|nasse'],
  ['🐴', 'cheval|chevaux|attelage|cavalier'],
  ['🐐', 'troupeau|elevage|berger|bergerie|mouton|chevre|laine|fromage|lait'],
  ['⛵', 'barque|bateau|navire|navigation|voile|voilier|pirogue|flotte|colombien'],
  ['⚓', 'ponton|port|quai|chantier naval'],
  ['🛒', 'marche$|etal|commerce|marchand|caravane|troc|echange|foire|comptoir'],
  ['🔘', 'monnaie|or d afrique|jeton|piece|tresor|impot|taxe|salaire|banque'],
  ['📊', 'recensement|registre|compte|compter|tenir les comptes|inventaire|statistique|demographi|milliard'],
  ['📐', 'geometri|mesure|demontrer|calcul|nombre|algebre|mathemat|zero|arpent|plan'],
  ['🧺', 'grenier|reserve|panier|provision|silo|vannerie'],
  ['🏺', 'poterie|jarre|argile|ceramique|amphore'],
  ['🪡', 'aiguille|couture|tissu|tissage|tisser|vetement|etoffe|soie|fil|corde'],
  ['⚒️', 'forge|fonde|fondeur|bronze|fer|metal|acier|cuivre|enclume'],
  ['🛞', 'roue|chariot|brouette|charrette'],
  ['⚙️', 'moulin|machine|vapeur|usine|mecani|engrenage|horloge|conteneur'],
  ['💡', 'electri|ampoule|ordinateur|internet'],
  ['📖', 'texte|livre$|manuscrit|roman|auteur|imprimerie|journaux|lecture|poeme|poesie|priere ecrite|prieres ecrit'],
  ['📚', 'archive|bibliotheque'],
  ['📜', 'papier|parchemin|edit|charte|constitution|declaration|traite|chronique'],
  ['✍️', 'ecriture|ecrire|lettre|scribe|signe'],
  ['🎭', 'theatre|masque|comedie|cinema|spectacle'],
  ['🎨', 'peinture|peindre|fresque|couleur|teinture|pigment|art'],
  ['🎶', 'musique|chant$|flute|tambour|danse|bal|chanson|choeur'],
  ['🌙', 'recit|conte$|legende|veillee|nuit|soir'],
  ['🌿', 'simples$|herbe|remede|tisane|plante|medecine|guerisseu|hopital|hopitaux|soin|soigner|vaccin'],
  ['🤒', 'epidemie|fievre|maladie|quarantaine'],
  // Those who gather, and what they agree on.
  ['🎓', 'ecole|universite|lecon|concours|eleve|savant|enseigne|academie'],
  ['🧒', 'apprenti|enfant|jeunesse'],
  ['🧓', 'ancien|aine|vieux|cheveux blancs'],
  ['⚖️', 'loi|droit|justice|juge|tribunal|abolition|egalite|suffrage|vote'],
  ['🤝', 'conseil|assemblee|citoyen|pacte|alliance|entraide|voisin|lien|accord|confrerie|guilde|organisation|union'],
  ['👐', 'partage|part|don|offrande|commun|hospitalite|accueil'],
  ['🛠️', 'corvee|atelier|outil|travaux|chantier|artisan|metier'],
  ['🛕', 'temple|sanctuaire|monastere|moine|autel|cloitre'],
  ['🙏', 'priere|religion|croyance|culte|prophete|sage|foi|benediction|tolerance|rite|dieu|esprit'],
  ['🕯️', 'ancetre|sepulture|tombe|memoire|souvenir|deuil|bougie|lampe|lanterne'],
  ['🗿', 'pierre|statue|stele|obelisque|fondateur|monument'],
  ['🗼', 'tour|phare|beffroi|guet|vigie'],
  ['⚔️', 'rempart|palissade|guerre|garde$|milice|defense|armee'],
  ['🕊️', 'paix|treve|pardon'],
  ['🗺️', 'empire|royaume|carte|frontiere|exploration|expedition|mondial|monde'],
  ['🌆', 'ville|cite|urbain|metropole'],
  ['🏘️', 'village|hameau|quartier|chefferie|place$'],
  ['🏠', 'maison|brique|toit|foyer|mur|chaume|halle|auberge'],
  ['🧭', 'route|chemin|sentier|voyage|boussole|pont|balise'],
  ['📯', 'cor|signal|messager|message|poste$|annonce|crieur'],
  ['🔥', 'feu|braise|flamme|charbon|fumee|fumage'],
  ['🌷', 'jardin|fleur|potager|parc|bouquet'],
  ['🌳', 'arbre|foret|bois|bosquet|clairiere'],
  ['🌱', 'graine|pousse|jachere|compost|engrais|greffe'],
  ['❄️', 'hiver|neige|glace|glaciere'],
  ['🌊', 'mer|maree|vague|digue|ocean'],
  ['👪', 'famille|mariage|noces|naissance|berceau|parent'],
  ['🎶', 'fete|joie|carnaval'],
  ['🧠', 'idee|pensee|philosophi|theorie|evolution|debat|question'],
];

const plain = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
/** Short stems, and those that end with a « $ », are whole words (« art », « chant » but not « chantier »); the others may go on (« étoile » in « étoilée »). */
const LEXICON = WORDS.map(([emoji, stems]) => [emoji, new RegExp(`\\b(?:${stems.split('|').map((w) => (w.length < 5 || w.endsWith('$') ? `${w.replace('$', '')}(?:s|x|es)?\\b` : w)).join('|')})`)] as const);

const seen = new Map<string, string | null>();
/** The picture some words call for, or null when they name nothing one could draw. */
function drawnBy(words: string): string | null {
  const known = seen.get(words);
  if (known !== undefined) return known;
  const text = plain(words);
  const found = LEXICON.find(([, stems]) => stems.test(text))?.[0] ?? null;
  if (seen.size > 2000) seen.clear();
  seen.set(words, found);
  return found;
}

/** The emoji that stands for something of their own making. */
export function pictureFor(item: { name: string; desc?: string; axis?: AxisId }, fallback = '💡'): string {
  return drawnBy(item.name) ?? (item.axis ? AXIS_DEFS[item.axis].emoji : (item.desc && drawnBy(item.desc)) || fallback);
}

/** The same for what they are only setting out after: the plans of a building already have its shape. */
export function questPicture(quest: Direction): string {
  if (quest.kind === 'building') return quest.shape ? MONUMENTS[quest.shape].emoji : '📐';
  return quest.kind === 'colony' ? '🏘️' : pictureFor(quest, quest.kind === 'custom' ? '🌿' : '💡');
}
