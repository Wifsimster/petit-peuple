/**
 * Everything the civilisation can learn or receive. The whole progression is
 * data: add an entry here, give it an effect in sim.ts, and it is in the game.
 *
 * The dates and the facts follow the archaeological record as closely as a
 * small game can. Where specialists disagree, the `fact` says so rather than
 * picking a side. Entries are listed in rough chronological order, which is
 * also the order the game explores them in when no mind leads.
 *
 * The order is NOT history's: every skill is a step on one of the LEVERS
 * below, and its only prerequisite is the step before it on the same lever.
 * Which lever a people pushes, and when, is its mind's own strategy: that is
 * what the game puts to the test.
 */

export const ERAS = [
  'Paléolithique inférieur',
  'Paléolithique moyen',
  'Paléolithique supérieur',
  'Néolithique',
  'Âge du bronze',
] as const;

export const SKILL_IDS = [
  'forage',
  'gather_wood',
  'gather_stone',
  'stone_tools',
  'demonstration',
  'protolanguage',
  'fire',
  'cooking',
  'shelter',
  'speech',
  'fishing',
  'symbols',
  'storytelling',
  'ritual',
  'art',
  'sewing',
  'tally',
  'pottery',
  'apprenticeship',
  'megaliths',
  'storage',
  'farming',
  'chop',
  'husbandry',
  'masonry',
  'tokens',
  'temple',
  'wheel',
  'writing',
  'phonetic',
  'school',
  'alphabet',
] as const;
export type SkillId = (typeof SKILL_IDS)[number];

export interface SkillDef {
  id: SkillId;
  name: string;
  emoji: string;
  /** Index into ERAS. */
  era: number;
  /** When it appears in the record, as specialists date it today. */
  date: string;
  /** The evidence, in one or two sentences, with its uncertainties. */
  fact: string;
  /** What it changes in the game, shown to the player and given to the LLM. */
  desc: string;
  /** The step before it on its lever (see LEVERS): the only thing the game requires. */
  requires: SkillId[];
  /** What history found first: shown in its card, and followed by the game when no mind leads. Never required. */
  history: SkillId[];
  /** Ideas the settlers need to find it by themselves. */
  ideaCost: number;
  /** Inspiration the creator spends to teach it. */
  inspirationCost: number;
  /** Words (without accents) that the instinct mode recognises. */
  keywords: string[];
  /** What a settler says when the skill is learnt, once they can speak. */
  eureka: string;
}

export const SKILLS: Record<SkillId, SkillDef> = {
  forage: {
    id: 'forage',
    name: "Cueillette",
    emoji: "🍓",
    era: 0,
    date: "depuis toujours",
    fact: "Comme les autres primates, les premiers humains vivent d’abord de ce qu’ils cueillent.",
    desc: "Cueillir les baies des buissons pour se nourrir.",
    requires: [],
    history: [],
    ideaCost: 10,
    inspirationCost: 0,
    keywords: ["cueill", "baie", "buisson", "fruit", "manger", "nourri", "recolt"],
    eureka: "Les petites boules rouges se mangent !",
  },
  gather_wood: {
    id: 'gather_wood',
    name: "Ramassage du bois",
    emoji: "🪵",
    era: 0,
    date: "geste premier",
    fact: "Le bois se conserve mal. Les plus anciens outils de bois tenus en main viennent de Marathousa (Grèce, ≈ 430 000 ans) ; les épieux de Schöningen (Allemagne), longtemps datés de 300 000 ans, en auraient plutôt 200 000.",
    desc: "Ramasser les branches tombées au pied des arbres.",
    requires: [],
    history: [],
    ideaCost: 8,
    inspirationCost: 5,
    keywords: ["bois", "branche", "brindille", "ramass"],
    eureka: "Les branches, ça peut servir !",
  },
  gather_stone: {
    id: 'gather_stone',
    name: "Ramassage des pierres",
    emoji: "🪨",
    era: 0,
    date: "geste premier",
    fact: "Les premiers tailleurs choisissent déjà leurs galets : à Gona (Éthiopie), les roches sont sélectionnées pour leur qualité.",
    desc: "Ramasser des pierres près des rochers.",
    requires: ['gather_wood'],
    history: [],
    ideaCost: 14,
    inspirationCost: 5,
    keywords: ["pierre", "caillou", "rocher", "roche", "galet"],
    eureka: "Les cailloux sont durs. J’aime bien les cailloux.",
  },
  stone_tools: {
    id: 'stone_tools',
    name: "Pierre taillée",
    emoji: "🪓",
    era: 0,
    date: "≈ 2,6 millions d’années, peut-être 2,9",
    fact: "Outils oldowayens de Gona (Éthiopie) ; ceux de Nyayanga (Kenya) ont entre 2,6 et 3 millions d’années. Ceux de Lomekwi (Kenya), datés de 3,3 millions d’années, sont encore débattus.",
    desc: "Frapper un galet pour en tirer un tranchant : tout le travail va plus vite.",
    requires: [],
    history: ['gather_stone'],
    ideaCost: 90,
    inspirationCost: 18,
    keywords: ["outil", "taill", "tranchant", "silex", "eclat", "couteau", "fabriqu"],
    eureka: "La pierre cassée, ça coupe !",
  },
  demonstration: {
    id: 'demonstration',
    name: "Montrer le geste",
    emoji: "🤲",
    era: 0,
    date: "≈ 1,7 Ma (hypothèse)",
    fact: "Dans une expérience sur 184 adultes (Morgan et al., 2015), la taille de la pierre se transmet mal par simple imitation et bien mieux quand quelqu’un enseigne. Les auteurs y voient l’indice d’un enseignement dès l’Acheuléen ; cela reste une hypothèse.",
    desc: "Les aînés montrent le geste aux plus jeunes : les idées se perdent moins.",
    requires: [],
    history: ['stone_tools'],
    ideaCost: 40,
    inspirationCost: 10,
    keywords: ["montr", "demontr", "imit", "geste", "regarde comment"],
    eureka: "Regarde mes mains… comme ça !",
  },
  protolanguage: {
    id: 'protolanguage',
    name: "Protolangage",
    emoji: "🗨️",
    era: 0,
    date: "date inconnue (hypothèse)",
    fact: "Les paroles ne se fossilisent pas. Beaucoup de chercheurs supposent chez Homo erectus un protolangage : des mots isolés, sans grammaire.",
    desc: "Nommer les choses par des mots isolés : les idées circulent un peu mieux.",
    requires: [],
    history: [],
    ideaCost: 30,
    inspirationCost: 10,
    keywords: ["mot", "nommer", "protolang", "appeler"],
    eureka: "Baie ! Feu ! Toi !",
  },
  fire: {
    id: 'fire',
    name: "Maîtrise du feu",
    emoji: "🔥",
    era: 0,
    date: "≈ 1 million d’années, courante vers 400 000 ans",
    fact: "Traces de feu dans la grotte de Wonderwerk (Afrique du Sud) il y a un million d’années. Les foyers ne deviennent courants que vers 400 000 à 300 000 ans : on l’allume avec de la pyrite à Barnham (Angleterre), on l’entretient à Qesem (Levant).",
    desc: "Allumer et entretenir un feu de camp : chaleur et lumière la nuit.",
    requires: [],
    history: ['gather_wood', 'stone_tools'],
    ideaCost: 60,
    inspirationCost: 12,
    keywords: ["feu", "flamme", "allum", "chaleur", "chauff", "froid", "bruler", "foyer"],
    eureka: "Ça brille et ça chauffe !",
  },
  cooking: {
    id: 'cooking',
    name: "Cuisson",
    emoji: "🍲",
    era: 0,
    date: "au moins 780 000 ans",
    fact: "À Gesher Benot Ya’aqov (Israël), des dents de carpes chauffées indiquent des poissons cuits il y a 780 000 ans. L’idée que la cuisson a façonné notre évolution bien plus tôt (R. Wrangham) reste discutée.",
    desc: "Cuire la nourriture sur le feu : elle nourrit bien mieux.",
    requires: ['fire'],
    history: ['fire', 'forage'],
    ideaCost: 30,
    inspirationCost: 12,
    keywords: ["cuisin", "cuire", "cuisson", "griller", "soupe"],
    eureka: "C’est meilleur quand c’est chaud !",
  },
  shelter: {
    id: 'shelter',
    name: "Huttes",
    emoji: "🛖",
    era: 0,
    date: "≈ 400 000 ans (discuté)",
    fact: "Les huttes de Terra Amata (Nice) sont souvent citées comme les plus anciennes, mais leur interprétation est contestée. À Kalambo Falls (Zambie), deux troncs assemblés par une encoche ont au moins 476 000 ans.",
    desc: "Construire des huttes de branchages pour dormir à l’abri et agrandir la famille.",
    requires: [],
    history: ['gather_wood'],
    ideaCost: 30,
    inspirationCost: 12,
    keywords: ["hutte", "abri", "cabane", "constru", "batir", "toit", "dormir"],
    eureka: "Un toit rien que pour nous !",
  },
  speech: {
    id: 'speech',
    name: "Langage articulé",
    emoji: "💬",
    era: 1,
    date: "au moins 100 000 ans, sans doute bien plus",
    fact: "Aucune preuve directe. L’os hyoïde du Néandertalien Kebara 2 (≈ 60 000 ans) ressemble au nôtre, et Néandertal partageait notre version du gène FOXP2 : la parole pourrait remonter à notre ancêtre commun.",
    desc: "Parler vraiment, avec des phrases : ils se comprennent, et tu les comprends.",
    requires: ['protolanguage'],
    history: ['protolanguage'],
    ideaCost: 200,
    inspirationCost: 45,
    keywords: ["parole", "parler", "langage", "langue", "phrase", "grammaire"],
    eureka: "Je… je peux te dire ce que je pense !",
  },
  fishing: {
    id: 'fishing',
    name: "Pêche au harpon",
    emoji: "🐟",
    era: 1,
    date: "≈ 90 000 ans (discuté)",
    fact: "Harpons en os barbelés de Katanda (R. D. Congo), trouvés avec des restes de poissons-chats. Leur âge, environ 90 000 ans, a été contesté, et l’on mangeait déjà du poisson bien avant.",
    desc: "Pêcher depuis le rivage : une nourriture qui ne s’épuise pas.",
    requires: ['forage'],
    history: ['stone_tools'],
    ideaCost: 200,
    inspirationCost: 20,
    keywords: ["pech", "poisson", "riviere", "mer", "harpon"],
    eureka: "Il y a à manger dans l’eau !",
  },
  symbols: {
    id: 'symbols',
    name: "Symboles et parures",
    emoji: "🐚",
    era: 1,
    date: "≈ 140 000 à 75 000 ans",
    fact: "Ocre gravée de croisillons (≈ 77 000 ans) et perles de coquillage (≈ 75 000 ans) de la grotte de Blombos (Afrique du Sud). Les perles de Bizmoune (Maroc) sont plus anciennes encore : au moins 142 000 ans.",
    desc: "Graver des signes, porter des perles : chacun se sent appartenir au groupe.",
    requires: [],
    history: ['speech'],
    ideaCost: 260,
    inspirationCost: 25,
    keywords: ["symbole", "signe", "perle", "parure", "collier", "ocre", "grav"],
    eureka: "Ce trait veut dire « nous ».",
  },
  storytelling: {
    id: 'storytelling',
    name: "Récits et veillées",
    emoji: "🌙",
    era: 1,
    date: "non datable (observation actuelle)",
    fact: "Chez les Ju/’hoansi du Kalahari, l’anthropologue Polly Wiessner a observé que les conversations de nuit autour du feu sont surtout des récits, quand celles du jour parlent d’économie et de griefs. Rien ne dit quand cet usage est né.",
    desc: "Se raconter des histoires autour du feu : les idées viennent plus vite.",
    requires: [],
    history: ['speech', 'fire'],
    ideaCost: 280,
    inspirationCost: 25,
    keywords: ["veillee", "histoire", "racont", "conte", "recit", "chanson", "chant"],
    eureka: "Encore une histoire ! Encore !",
  },
  ritual: {
    id: 'ritual',
    name: "Rites et sépultures",
    emoji: "🙏",
    era: 1,
    date: "≈ 100 000 ans",
    fact: "À Qafzeh, Skhul et Tinshemet (Israël), il y a 120 000 à 90 000 ans, des morts sont enterrés, parfois avec de l’ocre rouge et des restes d’animaux. Ce sont les plus anciennes sépultures admises ; ce que ces gens croyaient reste inconnu.",
    desc: "Honorer les morts et dresser un lieu sacré : une croyance naît, et ils viennent t’y parler.",
    requires: [],
    history: ['symbols'],
    ideaCost: 300,
    inspirationCost: 30,
    keywords: ["rite", "rituel", "sepulture", "enterr", "croyance", "sacre", "autel", "temple", "sanctuaire", "eglise", "priere", "prier"],
    eureka: "Ceux qui sont partis nous regardent encore.",
  },
  art: {
    id: 'art',
    name: "Art pariétal",
    emoji: "🖐️",
    era: 2,
    date: "au moins 51 000 ans, peut-être 68 000",
    fact: "À Sulawesi (Indonésie), une scène peinte a au moins 51 200 ans ; sur l’île voisine de Muna, une main au pochoir en aurait au moins 67 800 (étude de 2026). Grotte Chauvet (Ardèche) : ≈ 36 000 ans.",
    desc: "Peindre sur la roche : le village est plus heureux, et toi plus inspiré.",
    requires: ['storytelling'],
    history: ['symbols'],
    ideaCost: 600,
    inspirationCost: 30,
    keywords: ["peint", "dessin", "grotte", "art", "fresque", "main"],
    eureka: "Regarde, c’est nous sur le mur !",
  },
  sewing: {
    id: 'sewing',
    name: "Couture",
    emoji: "🪡",
    era: 2,
    date: "≈ 50 000 à 40 000 ans",
    fact: "Les plus anciennes aiguilles à chas en os viennent de Sibérie, dont celle de la grotte de Denisova ; leur âge exact et leur auteur restent incertains. Des poinçons en os perçaient déjà les peaux il y a 61 000 ans à Sibudu (Afrique du Sud).",
    desc: "Coudre des vêtements ajustés : le froid de la nuit ne les attriste plus guère.",
    requires: ['shelter'],
    history: ['stone_tools'],
    ideaCost: 600,
    inspirationCost: 30,
    keywords: ["coudre", "couture", "aiguille", "vetement", "habit", "peau"],
    eureka: "Plus jamais froid aux genoux !",
  },
  tally: {
    id: 'tally',
    name: "Marques de comptage",
    emoji: "🦴",
    era: 2,
    date: "≈ 25 000 à 20 000 ans",
    fact: "Os d’Ishango (R. D. Congo), couvert d’encoches groupées. Y voir un outil de calcul reste une interprétation débattue.",
    desc: "Entailler un os pour compter : les réserves sont mieux tenues.",
    requires: ['symbols'],
    history: ['symbols'],
    ideaCost: 700,
    inspirationCost: 35,
    keywords: ["compt", "encoche", "entaille", "nombre", "chiffre", "calcul"],
    eureka: "Un trait, une baie. Deux traits, deux baies !",
  },
  pottery: {
    id: 'pottery',
    name: "Poterie",
    emoji: "🏺",
    era: 2,
    date: "≈ 20 000 ans",
    fact: "Tessons de la grotte de Xianrendong (Chine) : la poterie y précède l’agriculture de dix mille ans.",
    desc: "Cuire des pots d’argile : on garde davantage de réserves.",
    requires: [],
    history: ['fire'],
    ideaCost: 750,
    inspirationCost: 35,
    keywords: ["poterie", "pot", "argile", "jarre", "vase", "terre cuite"],
    eureka: "La boue cuite garde l’eau !",
  },
  apprenticeship: {
    id: 'apprenticeship',
    name: "Apprentis et maîtres",
    emoji: "🧒",
    era: 2,
    date: "≈ 15 000 ans",
    fact: "À Étiolles (Essonne), les meilleurs silex sont taillés par des maîtres près du foyer ; plus loin, apprentis et enfants s’exercent sur de moins bons blocs, et leurs erreurs se lisent encore dans la pierre.",
    desc: "Les enfants apprennent auprès des meilleurs : ils grandissent plus vite et les idées viennent mieux.",
    requires: ['demonstration'],
    history: ['demonstration', 'speech'],
    ideaCost: 850,
    inspirationCost: 40,
    keywords: ["apprenti", "maitre", "apprentissage", "former les enfants", "eduqu"],
    eureka: "Encore raté… montre-moi encore !",
  },
  megaliths: {
    id: 'megaliths',
    name: "Sanctuaire de pierre",
    emoji: "🗿",
    era: 3,
    date: "≈ 9 500 av. J.-C.",
    fact: "À Göbekli Tepe (Turquie), des chasseurs-cueilleurs dressent de grands piliers en T sculptés d’animaux. Longtemps décrit comme un pur sanctuaire, le site livre aussi des traces de vie quotidienne : son rôle exact est débattu.",
    desc: "Dresser de grandes pierres sculptées : le sanctuaire grandit, et ta voix leur parvient mieux.",
    requires: ['ritual'],
    history: ['ritual', 'art'],
    ideaCost: 1100,
    inspirationCost: 50,
    keywords: ["megalithe", "pilier", "menhir", "pierre dressee", "grand sanctuaire"],
    eureka: "Tous ensemble, on a levé la grande pierre !",
  },
  storage: {
    id: 'storage',
    name: "Grenier",
    emoji: "🧺",
    era: 3,
    date: "≈ 9 300 av. J.-C.",
    fact: "Greniers surélevés de Dhra’ (Jordanie), bâtis avant même la domestication des céréales.",
    desc: "Construire un grenier pour garder bien plus de réserves.",
    requires: ['pottery'],
    history: ['shelter', 'gather_stone'],
    ideaCost: 1000,
    inspirationCost: 40,
    keywords: ["grenier", "stock", "reserve", "entrepot", "garder", "conserver"],
    eureka: "On ne manquera plus de rien !",
  },
  farming: {
    id: 'farming',
    name: "Agriculture",
    emoji: "🌾",
    era: 3,
    date: "≈ 9 500 à 8 500 av. J.-C.",
    fact: "Croissant fertile : on cultive longtemps des céréales encore sauvages (engrain, amidonnier, orge) ; leurs formes domestiques ne s’imposent que vers 8 500 av. J.-C. L’agriculture naît aussi, indépendamment, en Chine, en Nouvelle-Guinée et en Amérique.",
    desc: "Semer et récolter des champs tout près du camp.",
    requires: [],
    history: ['stone_tools', 'storage', 'speech'],
    ideaCost: 1200,
    inspirationCost: 80,
    keywords: ["agricult", "cultiv", "champ", "semer", "graine", "plant", "potager", "ble", "cereale"],
    eureka: "On met une graine, et ça repousse ?!",
  },
  chop: {
    id: 'chop',
    name: "Hache polie",
    emoji: "🌲",
    era: 3,
    date: "Néolithique",
    fact: "Les haches de pierre polie emmanchées servent à abattre les arbres pour les champs et les maisons. Le polissage est pourtant bien plus ancien : un éclat de hache polie trouvé en Australie a 44 000 à 49 000 ans.",
    desc: "Abattre les arbres : beaucoup plus de bois, mais ils mettent du temps à repousser.",
    requires: ['stone_tools'],
    history: ['stone_tools', 'gather_wood'],
    ideaCost: 2000,
    inspirationCost: 60,
    keywords: ["abatt", "couper", "arbre", "bucheron", "hache", "defrich"],
    eureka: "Tiiimber ! Pardon, l’arbre.",
  },
  husbandry: {
    id: 'husbandry',
    name: "Élevage",
    emoji: "🐐",
    era: 3,
    date: "≈ 9 000 à 8 500 av. J.-C.",
    fact: "Moutons et chèvres sont d’abord menés en troupeaux entre le sud-est de l’Anatolie et le nord du Zagros, sans changer encore d’aspect. Le chien, lui, accompagne les chasseurs depuis au moins 15 000 ans.",
    desc: "Élever chèvres et moutons : les champs fumés donnent moitié plus.",
    requires: ['farming'],
    history: ['farming'],
    ideaCost: 3000,
    inspirationCost: 110,
    keywords: ["elev", "chevre", "mouton", "troupeau", "betail", "domestiqu", "animal"],
    eureka: "Elle me suit partout, la chèvre !",
  },
  masonry: {
    id: 'masonry',
    name: "Brique crue",
    emoji: "🏠",
    era: 3,
    date: "IXe millénaire av. J.-C.",
    fact: "À Jéricho, au Néolithique précéramique A, des maisons rondes sont bâties en briques de terre crue : c’est l’un des plus anciens villages permanents connus. Les dates varient selon les auteurs, entre 9 500 et 8 500 av. J.-C.",
    desc: "Bâtir de vraies maisons, pour quatre habitants.",
    requires: ['sewing'],
    history: ['shelter', 'farming'],
    ideaCost: 3800,
    inspirationCost: 120,
    keywords: ["brique", "maison", "mur", "macon", "pise"],
    eureka: "Une maison qui ne s’envole pas !",
  },
  tokens: {
    id: 'tokens',
    name: "Jetons de compte",
    emoji: "🔘",
    era: 3,
    date: "≈ 7 500 av. J.-C.",
    fact: "Petits jetons d’argile du Proche-Orient. D. Schmandt-Besserat y voit un système de compte des biens et l’ancêtre de l’écriture : thèse influente, mais discutée, car rien ne prouve qu’un jeton ait eu partout le même sens.",
    desc: "Compter grains et bêtes avec des jetons d’argile : encore plus de réserves bien tenues.",
    requires: ['tally'],
    history: ['tally', 'storage', 'farming'],
    ideaCost: 5000,
    inspirationCost: 150,
    keywords: ["jeton", "calcul", "comptab", "inventaire"],
    eureka: "Un jeton, un mouton. Personne ne triche !",
  },
  temple: {
    id: 'temple',
    name: "Temple",
    emoji: "🛕",
    era: 3,
    date: "≈ 5 400 av. J.-C.",
    fact: "À Eridu (Mésopotamie), un petit sanctuaire de brique crue est rebâti au même endroit, toujours plus grand, pendant plus de deux millénaires. À Uruk, c’est dans l’enceinte du temple que l’on retrouvera les premières tablettes.",
    desc: "Un temple de brique garde les offrandes : réserves plus grandes, et ton inspiration grandit.",
    requires: ['megaliths'],
    history: ['megaliths', 'masonry'],
    ideaCost: 5000,
    inspirationCost: 150,
    keywords: ["temple", "pretre", "offrande", "ziggourat"],
    eureka: "La maison de notre croyance touche le ciel !",
  },
  wheel: {
    id: 'wheel',
    name: "Roue",
    emoji: "🛞",
    era: 4,
    date: "≈ 3 500 av. J.-C.",
    fact: "Les véhicules à roues apparaissent presque en même temps en Mésopotamie, dans le Caucase et en Europe (vase de Bronocice en Pologne, ornières de Flintbek en Allemagne). On ignore où la roue a été inventée.",
    desc: "La roue et le chariot : chacun rapporte deux fois plus à chaque voyage.",
    requires: ['chop'],
    history: ['chop', 'pottery', 'husbandry'],
    ideaCost: 7000,
    inspirationCost: 170,
    keywords: ["roue", "chariot", "rouler", "charrette", "brouette"],
    eureka: "Ça roule ! Ça rouuule !",
  },
  writing: {
    id: 'writing',
    name: "Écriture",
    emoji: "📜",
    era: 4,
    date: "≈ 3 300 av. J.-C.",
    fact: "Tablettes proto-cunéiformes d’Uruk (Mésopotamie) : d’abord de la comptabilité. Les premiers hiéroglyphes d’Abydos (Égypte) sont de la même époque.",
    desc: "Fixer les comptes puis les mots dans l’argile : les savoirs ne se perdent plus.",
    requires: ['tokens'],
    history: ['tokens', 'storytelling'],
    ideaCost: 8000,
    inspirationCost: 190,
    keywords: ["ecri", "tablette", "cuneiforme", "hieroglyphe", "scribe", "lire"],
    eureka: "Nos histoires ne s’oublieront plus jamais.",
  },
  phonetic: {
    id: 'phonetic',
    name: "Signes phonétiques",
    emoji: "🔤",
    era: 4,
    date: "≈ 3 000 av. J.-C.",
    fact: "Principe du rébus : un signe vaut pour un son. Quelques exemples seulement entre 3 200 et 3 000 av. J.-C., surtout pour des noms propres ; l’écriture phonétique ne devient régulière en Mésopotamie qu’après 2 600 av. J.-C.",
    desc: "Écrire les sons et plus seulement les choses : les idées vont plus vite.",
    requires: ['writing'],
    history: ['writing'],
    ideaCost: 2500,
    inspirationCost: 120,
    keywords: ["phonet", "rebus", "syllab", "son"],
    eureka: "Ce signe-là, il se dit « ba » !",
  },
  school: {
    id: 'school',
    name: "Maison des tablettes",
    emoji: "🎓",
    era: 4,
    date: "IIIe–IIe millénaire av. J.-C.",
    fact: "À Nippur, la « maison F » (XVIIIe siècle av. J.-C.) a livré près de 1 500 fragments d’exercices d’élèves scribes. L’edubba, « maison des tablettes », était souvent la maison d’un maître plutôt qu’une grande école.",
    desc: "Les anciens enseignent aux enfants : les idées viennent encore plus vite.",
    requires: ['apprenticeship'],
    history: ['writing', 'masonry', 'apprenticeship'],
    ideaCost: 3000,
    inspirationCost: 140,
    keywords: ["ecole", "enseign", "transm", "eleve", "maitre"],
    eureka: "Les petits en savent déjà plus que nous !",
  },
  alphabet: {
    id: 'alphabet',
    name: "Alphabet",
    emoji: "🔡",
    era: 4,
    date: "≈ 1 900 à 1 550 av. J.-C. (discuté)",
    fact: "Inscriptions du Sinaï (Serabit el-Khadim) et d’Égypte (Ouadi el-Hol) : une trentaine de signes suffisent. Leur date est débattue, vers 1 850 ou vers 1 550 av. J.-C. L’alphabet phénicien (≈ 1 050 av. J.-C.), puis le grec et le nôtre en descendent.",
    desc: "Une poignée de lettres pour tout écrire : chacun peut apprendre à lire.",
    requires: ['phonetic'],
    history: ['phonetic'],
    ideaCost: 3500,
    inspirationCost: 160,
    keywords: ["alphabet", "lettre", "abecedaire"],
    eureka: "Vingt-deux petits signes, et tout est dit !",
  },
};

/**
 * The levers a people can push: each skill is one step on exactly one of them,
 * reached once the step before it is theirs. Nothing else is imposed: a people
 * may raise temples before it lights a fire, and live (or die) with it.
 */
export interface LeverDef {
  id: string;
  name: string;
  emoji: string;
  steps: readonly SkillId[];
}

export const LEVERS: readonly LeverDef[] = [
  { id: 'wild', name: 'Cueillir et pêcher', emoji: '🍓', steps: ['forage', 'fishing'] },
  { id: 'farm', name: 'Cultiver et élever', emoji: '🌾', steps: ['farming', 'husbandry'] },
  { id: 'matter', name: 'Bois et pierre', emoji: '🪵', steps: ['gather_wood', 'gather_stone'] },
  { id: 'tools', name: 'Outils', emoji: '🪓', steps: ['stone_tools', 'chop', 'wheel'] },
  { id: 'fire', name: 'Feu', emoji: '🔥', steps: ['fire', 'cooking'] },
  { id: 'keep', name: 'Conserver', emoji: '🏺', steps: ['pottery', 'storage'] },
  { id: 'shelter', name: 'S’abriter et se vêtir', emoji: '🛖', steps: ['shelter', 'sewing', 'masonry'] },
  { id: 'speech', name: 'Parler', emoji: '🗣️', steps: ['protolanguage', 'speech'] },
  { id: 'signs', name: 'Signes et écriture', emoji: '✍️', steps: ['symbols', 'tally', 'tokens', 'writing', 'phonetic', 'alphabet'] },
  { id: 'teaching', name: 'Transmettre', emoji: '👐', steps: ['demonstration', 'apprenticeship', 'school'] },
  { id: 'belief', name: 'Croire', emoji: '🕯️', steps: ['ritual', 'megaliths', 'temple'] },
  { id: 'story', name: 'Raconter et créer', emoji: '🎨', steps: ['storytelling', 'art'] },
];

/** The lever a skill belongs to, and its step on it (0 for the first). */
export function leverOf(id: SkillId): { lever: LeverDef; step: number } {
  const lever = LEVERS.find((l) => l.steps.includes(id)) as LeverDef;
  return { lever, step: lever.steps.indexOf(id) };
}

/**
 * What a discovery costs depends only on how many they already made, never on
 * which one it is: the n-th costs the n-th smallest of the catalogue's prices,
 * so any order takes the same time and only the choice tells peoples apart.
 */
export const IDEA_STEPS: readonly number[] = SKILL_IDS.map((id) => SKILLS[id].ideaCost).sort((a, b) => a - b);
export const LESSON_STEPS: readonly number[] = SKILL_IDS.map((id) => SKILLS[id].inspirationCost).sort((a, b) => a - b);

export const TOOL_IDS = ['basket', 'axe', 'hoe'] as const;
export type ToolId = (typeof TOOL_IDS)[number];

export interface ToolDef {
  id: ToolId;
  name: string;
  emoji: string;
  desc: string;
  requires: SkillId[];
  inspirationCost: number;
  keywords: string[];
  thanks: string;
}

export const TOOLS: Record<ToolId, ToolDef> = {
  basket: {
    id: 'basket',
    name: 'Paniers tressés',
    emoji: '🧺',
    desc: 'Chaque cueillette rapporte deux fois plus de nourriture.',
    requires: ['forage'],
    inspirationCost: 12,
    keywords: ['panier', 'corbeille', 'vannerie', 'sac'],
    thanks: 'Des paniers ! On peut en porter plein !',
  },
  axe: {
    id: 'axe',
    name: 'Haches affûtées',
    emoji: '🪓',
    desc: 'Chaque arbre abattu donne bien plus de bois.',
    requires: ['chop'],
    inspirationCost: 40,
    keywords: ['hache affutee', 'cognee', 'affut'],
    thanks: 'Elle coupe toute seule, cette hache !',
  },
  hoe: {
    id: 'hoe',
    name: 'Houes',
    emoji: '⛏️',
    desc: 'Les champs poussent plus vite et donnent davantage.',
    requires: ['farming'],
    inspirationCost: 50,
    keywords: ['houe', 'beche', 'binette', 'pioche'],
    thanks: 'La terre est toute douce maintenant.',
  },
};

/** A small miracle the creator can always afford to consider. */
export const MANNA = {
  inspirationCost: 8,
  food: 12,
  keywords: ['manne', 'miracle', 'pluie de', 'donne a manger', 'nourris les', 'offre'],
} as const;

/**
 * Once the record of the first ages is exhausted, the people choose their own
 * way. Whatever they (or the LLM that thinks for them) come up with, its effect
 * in the game is one of these.
 */
export const EFFECTS = ['food', 'work', 'ideas', 'carry', 'mood', 'storage'] as const;
export type EffectKind = (typeof EFFECTS)[number];

export const EFFECT_LABELS: Record<EffectKind, string> = {
  food: 'récoltes plus abondantes',
  work: 'travail plus rapide',
  ideas: 'idées plus vives',
  carry: 'charges plus lourdes',
  mood: 'village plus heureux',
  storage: 'réserves plus grandes',
};

/**
 * The directions they take when no LLM leads: what the early Bronze Age world
 * went on to do, in rough order.
 */
/** The beliefs they come to when no LLM imagines one for them. */
export const FALLBACK_BELIEFS: ReadonlyArray<{ name: string; desc: string }> = [
  { name: 'Le culte des Ancêtres', desc: 'Ceux qui sont partis veillent encore sur le village.' },
  { name: 'L’Esprit de la Forêt', desc: 'Chaque arbre a une âme, et la forêt entière les écoute.' },
  { name: 'La Grande Sœur du Ciel', desc: 'Une voix douce, là-haut, leur a tout appris.' },
  { name: 'Les Veilleurs du Feu', desc: 'La flamme ne doit jamais s’éteindre : elle porte leurs paroles.' },
];

/**
 * The names they give themselves when no LLM finds one, by rank: single
 * words, then speech, then the farmers' village, then the people of history.
 */
export const FALLBACK_NAMES: ReadonlyArray<ReadonlyArray<string>> = [
  ['Nous', 'Les Ba', 'Mou-Mou'],
  ['Ceux du Feu', 'Les Enfants de la Clairière', 'Le Clan de l’Île'],
  ['Le Peuple des Moissons', 'Les Gens du Grenier', 'Le Village des Champs'],
  ['La Cité des Tablettes', 'Le Royaume de l’Île', 'Les Gardiens des Signes'],
];

export const FALLBACK_DIRECTIONS: ReadonlyArray<{ name: string; desc: string; effect: EffectKind }> = [
  { name: 'Irrigation', desc: 'Des canaux mènent l’eau du fleuve jusqu’aux champs.', effect: 'food' },
  { name: 'Araire', desc: 'Un soc de bois tiré par des bœufs ouvre la terre.', effect: 'food' },
  { name: 'Calendrier', desc: 'Compter les lunes dit quand semer.', effect: 'ideas' },
  { name: 'Bronze', desc: 'Cuivre et étain mêlés font des outils qui ne plient pas.', effect: 'work' },
  { name: 'Voile', desc: 'Le vent pousse les barques chargées.', effect: 'carry' },
  { name: 'Poids et mesures', desc: 'Des pierres étalons pour peser juste.', effect: 'storage' },
  { name: 'Routes', desc: 'Des chemins empierrés relient les villages.', effect: 'carry' },
  { name: 'Arithmétique', desc: 'Additionner, partager, prévoir.', effect: 'ideas' },
  { name: 'Remèdes', desc: 'Les plantes qui soignent sont notées et transmises.', effect: 'mood' },
  { name: 'Lois écrites', desc: 'Les règles sont gravées pour que nul ne les ignore.', effect: 'mood' },
];
