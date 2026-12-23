import type { SkillId } from './catalog';
import type { Place } from './talk';
import type { WorkKind, WorkshopKind } from './types';
import type { Gain } from './workshops';

/**
 * What they hold in their hands. A tool is born in one of the places of the
 * village, the day someone there has the time and the idea for it; the creator
 * may also put it in their hands sooner, against some inspiration. Either way
 * it is then seen at work: everyone has a use for everything.
 */

export const TOOL_IDS = [
  'basket', 'digger', 'rope', 'scraper', 'axe', 'pick', 'wedge', 'sledge', 'lamp', 'pestle', 'needle', 'packframe', 'adze', 'drill', 'hooks',
  'net', 'trap', 'paddle', 'drum', 'hoe', 'sickle', 'winnow', 'pot', 'yoke', 'spindle', 'shaduf', 'mold', 'plumb', 'gnomon', 'potwheel',
  'scale', 'bellows', 'bronze', 'stylus',
] as const;
export type ToolId = (typeof TOOL_IDS)[number];

export interface ToolDef {
  id: ToolId;
  /** « Filets » */
  name: string;
  /** One of them, the first: « un filet ». */
  one: string;
  emoji: string;
  desc: string;
  requires: SkillId[];
  inspirationCost: number;
  keywords: string[];
  /** Said when the creator gives it. */
  thanks: string;
  /** Where it is made. */
  at: WorkshopKind;
  /** The making of it: « noue un filet, maille après maille ». */
  making: string;
  gain: Gain;
  /** What it looks like at work, one afternoon like another. */
  use: { doing: string; going: string; place: Place; span: number; craft?: WorkKind; summery?: boolean };
  /** What is known of the real ones. */
  fact: string;
}

const tool = (id: ToolId, def: Omit<ToolDef, 'id'>): ToolDef => ({ id, ...def });

export const TOOLS: Record<ToolId, ToolDef> = {
  basket: tool('basket', {
    name: 'Paniers tressés', one: 'un grand panier', emoji: '🧺',
    desc: 'Chaque cueillette rapporte deux fois plus de nourriture.',
    requires: ['forage'], inspirationCost: 12, keywords: ['panier', 'corbeille', 'vannerie', 'sac'], thanks: 'Des paniers ! On peut en porter plein !',
    at: 'rack', making: 'croise des joncs secs, un dessus, un dessous', gain: {},
    use: { doing: 'répare une anse avec trois brins de jonc', going: 'va réparer un panier', place: 'rack', span: 22, craft: 'forage' },
    fact: 'Un panier pourrit vite, mais il laisse son empreinte : à Pavlov, en République tchèque, des fragments d’argile gardent celle de vanneries ou de tissus vieux de plus de 26 000 ans.',
  }),
  digger: tool('digger', {
    name: 'Bâtons à fouir', one: 'un bâton à fouir', emoji: '🥢',
    desc: 'La pointe est durcie au feu : les racines viennent toutes seules, ou presque.',
    requires: ['forage', 'gather_wood', 'fire'], inspirationCost: 10, keywords: ['baton a fouir', 'fouir', 'deterrer', 'racine'], thanks: 'Ça gratte, ça creuse ! Regarde cette racine !',
    at: 'woodshed', making: 'durcit une pointe de bois dans les braises', gain: { forage: 0.08 },
    use: { doing: 'déterre des racines au bâton', going: 'part déterrer des racines', place: 'bush', span: 24, craft: 'forage', summery: true },
    fact: 'À Poggetti Vecchi, en Italie, on a retrouvé des bâtons à fouir en buis, travaillés au feu, vieux d’environ 170 000 ans.',
  }),
  rope: tool('rope', {
    name: 'Cordes tressées', one: 'une longue corde', emoji: '🪢',
    desc: 'Trois brins qui tiennent mieux qu’un gros : tout ce qui se lève et se noue va plus vite.',
    requires: ['gather_wood', 'demonstration'], inspirationCost: 14, keywords: ['une corde', 'des cordes', 'ficelle', 'cordage'], thanks: 'Tire ! Tire plus fort ! Elle tient !',
    at: 'rack', making: 'tord trois brins d’écorce l’un sur l’autre', gain: { build: 0.04 },
    use: { doing: 'love une corde autour de son coude', going: 'va ranger les cordes', place: 'rack', span: 20, craft: 'build' },
    fact: 'Dans l’abri du Maras, en Ardèche, un minuscule bout de cordelette à trois brins, fait par des Néandertaliens, a entre 41 000 et 52 000 ans.',
  }),
  scraper: tool('scraper', {
    name: 'Grattoirs', one: 'un grattoir', emoji: '🪒',
    desc: 'Un éclat au bord arrondi : il racle le bois, l’os et la peau sans les percer.',
    requires: ['stone_tools', 'gather_stone'], inspirationCost: 14, keywords: ['grattoir', 'racloir', 'racler'], thanks: 'Tout lisse ! Touche, touche !',
    at: 'knap', making: 'arrondit le bord d’un éclat, à petits coups', gain: { work: 0.03 },
    use: { doing: 'racle un manche pour qu’il ne pique plus les doigts', going: 'va racler un manche', place: 'home', span: 22, craft: 'wood' },
    fact: 'Le grattoir est l’un des outils de pierre les plus communs du Paléolithique récent : l’usure de son bord raconte souvent le raclage de peaux sèches.',
  }),
  axe: tool('axe', {
    name: 'Haches affûtées', one: 'une hache bien affûtée', emoji: '🪓',
    desc: 'Chaque arbre abattu donne bien plus de bois.',
    requires: ['chop'], inspirationCost: 40, keywords: ['hache affutee', 'cognee', 'affut'], thanks: 'Elle coupe toute seule, cette hache !',
    at: 'knap', making: 'polit une lame de hache sur la pierre mouillée', gain: {},
    use: { doing: 'ébranche un tronc, à petits coups secs', going: 'part ébrancher un tronc', place: 'tree', span: 24, craft: 'wood' },
    fact: 'Polir une hache demandait des heures sur un bloc de grès mouillé. On trouve encore en forêt ces rochers creusés de longues rainures.',
  }),
  pick: tool('pick', {
    name: 'Pics en bois de cerf', one: 'un pic en bois de cerf', emoji: '🦌',
    desc: 'Les cerfs perdent leurs bois chaque année : de quoi décrocher la pierre sans casser la pierre.',
    requires: ['gather_stone', 'stone_tools'], inspirationCost: 18, keywords: ['pic en bois', 'bois de cerf', 'ramure', 'carriere'], thanks: 'Merci le cerf ! Et toc !',
    at: 'knap', making: 'scie les pointes d’un bois de cerf, sauf une', gain: { stone: 0.08 },
    use: { doing: 'décolle un bloc au pic, en faisant levier', going: 'part décrocher un bloc', place: 'rock', span: 26, craft: 'stone' },
    fact: 'Au fond des mines de silex de Grimes Graves, en Angleterre, creusées à partir de 2650 av. J.-C. environ, on a ramassé par centaines les pics en bois de cerf laissés par les mineurs.',
  }),
  wedge: tool('wedge', {
    name: 'Coins et maillets', one: 'un coin et son maillet', emoji: '🪅',
    desc: 'On ouvre le tronc dans le sens du fil, et il se fend en planches.',
    requires: ['chop', 'stone_tools'], inspirationCost: 24, keywords: ['maillet', 'fendre', 'planche'], thanks: 'Crac ! Il s’est ouvert comme un fruit !',
    at: 'woodshed', making: 'taille des coins et leur trouve un bon maillet', gain: { wood: 0.06 },
    use: { doing: 'fend un tronc au coin et au maillet', going: 'part fendre du bois', place: 'tree', span: 24, craft: 'wood' },
    fact: 'À Star Carr, en Angleterre, des planches fendues dans des troncs il y a environ 11 000 ans comptent parmi les plus vieux travaux de charpente connus en Europe.',
  }),
  sledge: tool('sledge', {
    name: 'Traîneaux', one: 'un traîneau', emoji: '🛷',
    desc: 'Ce qui glisse pèse moins que ce qui se porte.',
    requires: ['chop', 'demonstration'], inspirationCost: 26, keywords: ['traineau', 'luge', 'glisser', 'patin'], thanks: 'Je monte ! Tire-moi ! Encore !',
    at: 'woodshed', making: 'courbe deux patins à la vapeur', gain: { wood: 0.04, stone: 0.05 },
    use: { doing: 'tire un traîneau chargé en soufflant', going: 'va charger le traîneau', place: 'rock', span: 22, craft: 'stone' },
    fact: 'Sur l’île Jokhov, dans l’Arctique sibérien, on attelait déjà des chiens à des traîneaux de bois il y a environ 9 000 ans.',
  }),
  lamp: tool('lamp', {
    name: 'Lampes à graisse', one: 'une petite lampe', emoji: '🪔',
    desc: 'Une pierre creuse, un peu de graisse, une mèche de mousse : la nuit recule d’un pas.',
    requires: ['fire', 'gather_stone'], inspirationCost: 16, keywords: ['lampe', 'lanterne', 'bougie'], thanks: 'Un tout petit feu, pour moi ? Dans ma main ?',
    at: 'knap', making: 'creuse une pierre en forme de cuillère', gain: { mood: 1 },
    use: { doing: 'nettoie une lampe et coupe la mèche', going: 'va préparer les lampes', place: 'home', span: 18 },
    fact: 'Dans la grotte de Lascaux, une belle lampe de grès rose, en forme de cuillère, attendait au fond du puits depuis environ 21 000 ans.',
  }),
  pestle: tool('pestle', {
    name: 'Pilons et mortiers', one: 'un mortier et son pilon', emoji: '⚗',
    desc: 'Ce qui était dur devient bon : graines, écorces, herbes amères.',
    requires: ['forage', 'gather_stone'], inspirationCost: 16, keywords: ['pilon', 'mortier', 'broyer'], thanks: 'Pom, pom, pom ! C’est aussi un tambour !',
    at: 'healer', making: 'creuse un mortier en tournant une pierre dans une autre', gain: { meal: 0.04 },
    use: { doing: 'pile des graines, en rythme', going: 'va piler des graines', place: 'home', span: 24, craft: 'forage' },
    fact: 'Les Natoufiens, au Proche-Orient, creusaient des mortiers profonds à même la roche il y a plus de 12 000 ans, avant l’essor de l’agriculture.',
  }),
  needle: tool('needle', {
    name: 'Aiguilles à chas', one: 'une aiguille à chas', emoji: '🪡',
    desc: 'Un petit trou au bout d’un os très fin, et le fil suit enfin.',
    requires: ['sewing', 'stone_tools'], inspirationCost: 22, keywords: ['aiguille', 'un chas'], thanks: 'Aïe ! Elle pique ! Elle est parfaite !',
    at: 'tannery', making: 'perce le chas d’une aiguille, en retenant son souffle', gain: { warm: 1 },
    use: { doing: 'reprise une manche trouée', going: 'va reprendre une manche', place: 'tannery', span: 24 },
    fact: 'Les plus vieilles aiguilles à chas connues ont été trouvées en Sibérie : elles ont environ 40 000 ans, et l’une des plus belles vient de la grotte de Denisova.',
  }),
  packframe: tool('packframe', {
    name: 'Hottes', one: 'une hotte', emoji: '🧳',
    desc: 'Tout le poids passe dans le dos : on rentre plus vite, les mains libres.',
    requires: ['sewing', 'gather_wood'], inspirationCost: 20, keywords: ['hotte', 'sac a dos', 'claie', 'porter sur le dos'], thanks: 'Mes mains ! Elles ne portent plus rien !',
    at: 'tannery', making: 'lace une claie de noisetier sur deux bretelles', gain: { walk: 0.08 },
    use: { doing: 'ajuste les bretelles d’une hotte', going: 'va régler une hotte', place: 'tannery', span: 18 },
    fact: 'Près d’Ötzi, l’homme des glaces mort dans les Alpes vers 3300 av. J.-C., on a retrouvé une armature de noisetier courbé : sans doute celle de sa hotte.',
  }),
  adze: tool('adze', {
    name: 'Herminettes', one: 'une herminette', emoji: '🔧',
    desc: 'Une hache qui aurait tourné la tête : elle aplanit les poutres.',
    requires: ['chop', 'stone_tools', 'shelter'], inspirationCost: 28, keywords: ['herminette', 'erminette', 'aplanir', 'charpente'], thanks: 'La poutre est toute plate ! On pourrait dormir dessus !',
    at: 'knap', making: 'ligature une lame de travers au bout d’un manche', gain: { build: 0.05 },
    use: { doing: 'aplanit une poutre à l’herminette', going: 'va aplanir une poutre', place: 'tree', span: 26, craft: 'build' },
    fact: 'Vers 5100 av. J.-C., des charpentiers du Néolithique ont taillé à l’herminette de pierre le puits de chêne d’Altscherbitz, en Allemagne. Ses planches se sont conservées jusqu’à nous.',
  }),
  drill: tool('drill', {
    name: 'Forets à archet', one: 'un foret à archet', emoji: '🪛',
    desc: 'La corde de l’archet fait tourner la pointe : perles, manches et chevilles ont enfin leur trou.',
    requires: ['stone_tools', 'art'], inspirationCost: 28, keywords: ['foret', 'percer', 'archet', 'perle'], thanks: 'Ça tourne, ça tourne… et hop, un trou !',
    at: 'knap', making: 'monte une pointe de silex au bout d’un axe bien droit', gain: { mood: 1 },
    use: { doing: 'perce une perle, l’archet qui va et vient', going: 'va percer des perles', place: 'knap', span: 26, craft: 'stone' },
    fact: 'À Mehrgarh, au Pakistan, on perçait des perles avec de fines pointes de silex, et même des dents, il y a environ 7 000 ans.',
  }),
  hooks: tool('hooks', {
    name: 'Hameçons', one: 'un hameçon', emoji: '🪝',
    desc: 'Le poisson mord, et cette fois il reste.',
    requires: ['fishing'], inspirationCost: 18, keywords: ['hamecon', 'ligne de peche', 'appat'], thanks: 'Il a mordu ! Il a mordu !',
    at: 'smokehouse', making: 'use un coquillage jusqu’à en faire un crochet', gain: { fish: 0.06 },
    use: { doing: 'surveille trois lignes à la fois', going: 'va poser ses lignes', place: 'shore', span: 28, craft: 'fish', summery: true },
    fact: 'Dans la grotte de Sakitari, sur l’île d’Okinawa, on a retrouvé des hameçons taillés dans des coquillages il y a environ 23 000 ans.',
  }),
  net: tool('net', {
    name: 'Filets', one: 'un filet', emoji: '🥅',
    desc: 'Une seule main n’attrape qu’un poisson. Mille nœuds en attrapent dix.',
    requires: ['fishing', 'gather_wood'], inspirationCost: 26, keywords: ['filet', 'maille', 'epervier'], thanks: 'Ils sont tous dedans ! Tous !',
    at: 'boatyard', making: 'noue un filet, maille après maille', gain: { fish: 0.08 },
    use: { doing: 'lance le filet et le ramène à deux mains', going: 'part lancer le filet', place: 'shore', span: 26, craft: 'fish', summery: true },
    fact: 'Le filet d’Antrea, en Carélie, noué en écorce de saule il y a plus de 10 000 ans, mesurait sans doute près de trente mètres de long.',
  }),
  trap: tool('trap', {
    name: 'Nasses', one: 'une nasse', emoji: '🪤',
    desc: 'Un panier où l’on entre facilement et dont on ne sort pas. Elle travaille la nuit.',
    requires: ['fishing', 'demonstration'], inspirationCost: 24, keywords: ['nasse', 'casier', 'piege a poisson'], thanks: 'Elle a pêché pendant que je dormais !',
    at: 'boatyard', making: 'tresse une nasse d’osier au col bien serré', gain: { fish: 0.05 },
    use: { doing: 'relève une nasse et regarde ce qu’il y a dedans', going: 'va relever les nasses', place: 'shore', span: 20, craft: 'fish', summery: true },
    fact: 'Dans l’ancien estuaire de la Liffey, à Dublin, des pièges à poissons en noisetier tressé étaient encore dans la vase, vieux de près de 8 000 ans.',
  }),
  paddle: tool('paddle', {
    name: 'Pagaies', one: 'une pagaie', emoji: '🚣',
    desc: 'On va enfin où l’on veut, et non plus où l’eau veut.',
    requires: ['fishing', 'chop'], inspirationCost: 24, keywords: ['pagaie', 'pagayer', 'aviron'], thanks: 'À gauche ! Non, l’autre gauche !',
    at: 'boatyard', making: 'amincit une pagaie jusqu’à ce qu’elle soit légère', gain: { fish: 0.04 },
    use: { doing: 's’entraîne à pagayer sans quitter la rive', going: 'va essayer sa pagaie', place: 'shore', span: 18, craft: 'fish', summery: true },
    fact: 'À Star Carr, en Angleterre, on a retrouvé un objet de bois vieux d’environ 11 000 ans qui ressemble fort à une pagaie. La barque, elle, n’a pas été retrouvée.',
  }),
  drum: tool('drum', {
    name: 'Tambours', one: 'un tambour', emoji: '🥁',
    desc: 'Une peau bien tendue, et les pieds bougent sans demander la permission.',
    requires: ['art', 'sewing'], inspirationCost: 26, keywords: ['tambour', 'percussion', 'rythme', 'tam tam'], thanks: 'Boum ! Boum boum ! Encore !',
    at: 'dancefloor', making: 'tend une peau mouillée sur un tronc creux', gain: { mood: 1 },
    use: { doing: 'cherche un rythme et finit par le trouver', going: 'va jouer du tambour', place: 'dancefloor', span: 22 },
    fact: 'À Gangshang, en Chine, dans une tombe vieille d’environ 5 000 ans, 90 plaques osseuses de crocodile se trouvaient tout près d’un tambour en terre cuite : c’est sans doute ce qui reste de sa peau.',
  }),
  hoe: tool('hoe', {
    name: 'Houes', one: 'une houe', emoji: '⛏️',
    desc: 'Les champs poussent plus vite et donnent davantage.',
    requires: ['farming'], inspirationCost: 50, keywords: ['houe', 'beche', 'binette', 'pioche'], thanks: 'La terre est toute douce maintenant.',
    at: 'knap', making: 'emmanche une lame large au bout d’un long bâton', gain: {},
    use: { doing: 'casse les mottes à la houe', going: 'va casser les mottes', place: 'field', span: 24, craft: 'farm', summery: true },
    fact: 'Avant l’araire, tout se travaillait à la main. Dans la vieille Mésopotamie, un poème met en scène la dispute de la houe et de l’araire, et c’est la houe qui gagne.',
  }),
  sickle: tool('sickle', {
    name: 'Faucilles', one: 'une faucille', emoji: '🪃',
    desc: 'Une poignée d’épis à chaque geste, et rien ne tombe.',
    requires: ['farming', 'stone_tools'], inspirationCost: 34, keywords: ['faucille', 'moissonner', 'serpe'], thanks: 'Zwip ! Zwip ! Et voilà la gerbe !',
    at: 'mill', making: 'colle des lames de silex dans un manche courbe', gain: { harvest: 0.08 },
    use: { doing: 'affûte sa faucille et coupe l’herbe des bordures', going: 'va couper l’herbe des bordures', place: 'field', span: 22, craft: 'farm', summery: true },
    fact: 'À Ohalo II, au bord du lac de Tibériade, des lames de silex gardent le lustre des céréales sauvages qu’elles ont coupées il y a environ 23 000 ans.',
  }),
  winnow: tool('winnow', {
    name: 'Fourches et vans', one: 'une fourche à vanner', emoji: '🔱',
    desc: 'On lance tout en l’air : le vent garde la paille, le sol garde le grain.',
    requires: ['farming', 'gather_wood'], inspirationCost: 30, keywords: ['fourche', 'vanner', 'battre le ble', 'fleau'], thanks: 'J’ai de la paille partout, même dans le cou !',
    at: 'mill', making: 'choisit une branche à trois dents et l’écorce', gain: { harvest: 0.05 },
    use: { doing: 'lance le grain en l’air et laisse faire le vent', going: 'va vanner le grain', place: 'field', span: 24, craft: 'farm', summery: true },
    fact: 'Dans la tombe égyptienne de Menna, peinte vers 1400 av. J.-C., on vanne le grain à pleines pelles de bois, un foulard blanc noué sur les cheveux.',
  }),
  pot: tool('pot', {
    name: 'Marmites', one: 'une marmite', emoji: '🥘',
    desc: 'Tout mijote ensemble, et rien ne tombe dans les braises.',
    requires: ['pottery', 'cooking'], inspirationCost: 32, keywords: ['marmite', 'casserole', 'chaudron', 'mijoter', 'ragout'], thanks: 'Je peux lécher le fond ?',
    at: 'potter', making: 'lisse le ventre d’une marmite avec un galet', gain: { meal: 0.05 },
    use: { doing: 'touille la marmite et goûte, puis regoûte', going: 'va voir où en est la marmite', place: 'fire', span: 24 },
    fact: 'Les plus vieux pots connus, à Xianrendong, en Chine, ont environ 20 000 ans. Leurs tessons portent des traces de feu et de suie : on cuisinait sans doute dedans.',
  }),
  yoke: tool('yoke', {
    name: 'Palanches', one: 'une palanche', emoji: '🚰',
    desc: 'Un bâton sur les épaules, un seau de chaque côté, et pas une goutte à terre. Ou presque.',
    requires: ['farming', 'gather_wood'], inspirationCost: 28, keywords: ['palanche', 'porter de l eau', 'seaux', 'arroser'], thanks: 'Deux seaux ! J’ai deux seaux ! Poussez-vous !',
    at: 'well', making: 'creuse un bâton à la forme de ses épaules', gain: { growth: 0.03 },
    use: { doing: 'arrose les jeunes pousses, un seau de chaque côté', going: 'porte de l’eau aux champs', place: 'field', span: 22, craft: 'farm', summery: true },
    fact: 'Dans une tombe de Beni Hassan, en Égypte, vers 1900 av. J.-C., des jardiniers arrosent des carrés de légumes avec des jarres pendues à une palanche.',
  }),
  spindle: tool('spindle', {
    name: 'Fuseaux', one: 'un fuseau', emoji: '🧵',
    desc: 'Il tourne, il descend, et la laine devient du fil.',
    requires: ['sewing', 'farming'], inspirationCost: 28, keywords: ['fuseau', 'quenouille', 'de la laine'], thanks: 'Il tourne tout seul ! Regarde, il danse !',
    at: 'weaver', making: 'perce un galet bien rond pour lester un fuseau', gain: { mood: 1 },
    use: { doing: 'file la laine en regardant passer le monde', going: 'va filer un peu de laine', place: 'home', span: 28 },
    fact: 'À Nahal Ein Gev II, près du lac de Tibériade, une centaine de galets percés vieux de 12 000 ans pourraient compter parmi les plus anciens poids de fuseau connus.',
  }),
  shaduf: tool('shaduf', {
    name: 'Chadoufs', one: 'un chadouf', emoji: '⛲',
    desc: 'Une perche, un contrepoids, un seau : l’eau monte presque sans effort.',
    requires: ['farming', 'masonry'], inspirationCost: 44, keywords: ['chadouf', 'contrepoids', 'bascule'], thanks: 'C’est le caillou qui travaille à ma place !',
    at: 'well', making: 'cherche le bon contrepoids au bout d’une perche', gain: { growth: 0.08 },
    use: { doing: 'fait basculer le chadouf, seau après seau', going: 'va puiser au chadouf', place: 'shore', span: 24, craft: 'farm', summery: true },
    fact: 'Un sceau-cylindre du temps d’Akkad, vers 2200 av. J.-C., semble déjà montrer quelqu’un qui puise l’eau avec une perche à contrepoids. On s’en sert encore le long du Nil.',
  }),
  mold: tool('mold', {
    name: 'Moules à briques', one: 'un moule à briques', emoji: '🪟',
    desc: 'Quatre planchettes, et toutes les briques sont sœurs.',
    requires: ['masonry'], inspirationCost: 40, keywords: ['moule', 'brique', 'moulage'], thanks: 'Pareille ! Pareille ! Encore pareille !',
    at: 'brickyard', making: 'assemble quatre planchettes bien d’équerre', gain: { build: 0.06 },
    use: { doing: 'remplit le moule, tasse, démoule, recommence', going: 'va mouler des briques', place: 'brickyard', span: 24, craft: 'build' },
    fact: 'Un moule à briques en bois, avec sa poignée, a été retrouvé à Kahoun, en Égypte : il a environ 3 800 ans, et on ferait les mêmes aujourd’hui.',
  }),
  plumb: tool('plumb', {
    name: 'Fils à plomb', one: 'un fil à plomb', emoji: '📐',
    desc: 'Une pierre au bout d’un fil ne ment jamais : le mur est droit, ou il ne l’est pas.',
    requires: ['masonry', 'tally'], inspirationCost: 40, keywords: ['fil a plomb', 'equerre'], thanks: 'Ce mur penche. Celui-là aussi. Oh là là.',
    at: 'brickyard', making: 'noue une pierre ronde au bout d’un fil', gain: { build: 0.04 },
    use: { doing: 'vérifie un mur, un œil fermé, la langue tirée', going: 'va vérifier un mur', place: 'home', span: 18, craft: 'build' },
    fact: 'Les bâtisseurs des pyramides avaient déjà le fil à plomb, vers 2600 av. J.-C. : à Gizeh, on en a retrouvé un poids de calcaire percé, qui porte le nom de Khéops.',
  }),
  gnomon: tool('gnomon', {
    name: 'Bâtons d’ombre', one: 'un bâton d’ombre', emoji: '⏳',
    desc: 'L’ombre raccourcit, puis rallonge : on sait quand semer sans se tromper.',
    requires: ['megaliths', 'farming', 'tally'], inspirationCost: 42, keywords: ['gnomon', 'baton d ombre', 'cadran', 'solstice'], thanks: 'Mon ombre aussi raccourcit ! Vous croyez que je sers à quelque chose ?',
    at: 'suncircle', making: 'peint des anneaux de couleur sur une longue baguette', gain: { growth: 0.03, ideas: 0.02 },
    use: { doing: 'marque le bout de l’ombre d’un petit caillou', going: 'va mesurer l’ombre', place: 'suncircle', span: 20, craft: 'shrine' },
    fact: 'À Taosi, en Chine, une tombe d’environ 2000 av. J.-C. contenait une longue baguette peinte d’anneaux de couleur : sans doute une règle à mesurer l’ombre du soleil.',
  }),
  potwheel: tool('potwheel', {
    name: 'Tours de potier', one: 'un tour de potier', emoji: '🌀',
    desc: 'La terre tourne, les mains ne bougent presque pas, et le pot monte.',
    requires: ['pottery', 'wheel'], inspirationCost: 50, keywords: ['tour de potier', 'tournette', 'tourner la terre'], thanks: 'J’ai la tête qui tourne plus que le pot !',
    at: 'potter', making: 'équilibre un plateau rond sur un pivot', gain: { store: 10 },
    use: { doing: 'fait tourner la terre et monter un vase', going: 'va tourner un pot', place: 'potter', span: 28, craft: 'stone' },
    fact: 'Au Proche-Orient, on finissait déjà des bols sur un plateau tournant entre 4500 et 4000 av. J.-C. Le tour lancé, rapide, viendra bien plus tard.',
  }),
  scale: tool('scale', {
    name: 'Balances', one: 'une balance', emoji: '⚖',
    desc: 'Deux plateaux et des cailloux tous pareils : plus personne ne se dispute.',
    requires: ['tokens', 'tally'], inspirationCost: 50, keywords: ['balance', 'peser'], thanks: 'Je pèse exactement trois paniers et une grenouille !',
    at: 'guesthouse', making: 'règle le fléau d’une balance, un grain à la fois', gain: { store: 10 },
    use: { doing: 'pèse le grain et vérifie deux fois', going: 'va peser le grain', place: 'store', span: 22 },
    fact: 'Des pierres taillées à des poids bien réguliers circulaient en Égypte et en Mésopotamie vers 3000 av. J.-C. : la balance était née.',
  }),
  bellows: tool('bellows', {
    name: 'Soufflets', one: 'un soufflet', emoji: '🪗',
    desc: 'Un poumon de peau qui ne se fatigue pas, et le feu devient blanc.',
    requires: ['sewing', 'masonry', 'tokens'], inspirationCost: 52, keywords: ['soufflet', 'attiser'], thanks: 'Pffff… pffff… il respire !',
    at: 'foundry', making: 'coud une peau sur un pot, avec un tuyau au bout', gain: { work: 0.03 },
    use: { doing: 'appuie sur le soufflet, un pied après l’autre', going: 'va souffler sur le foyer', place: 'foundry', span: 22, craft: 'stone' },
    fact: 'Dans la tombe de Rekhmirê, en Égypte, vers 1450 av. J.-C., des fondeurs piétinent des soufflets de peau en tirant une ficelle pour les regonfler.',
  }),
  bronze: tool('bronze', {
    name: 'Lames de bronze', one: 'une lame de bronze', emoji: '🪚',
    desc: 'Un peu d’étain dans le cuivre, et la lame ne plie plus.',
    requires: ['masonry', 'tokens', 'chop'], inspirationCost: 60, keywords: ['bronze', 'etain', 'une scie'], thanks: 'Je me vois dedans ! Bonjour moi !',
    at: 'foundry', making: 'coule le bronze dans un moule de pierre', gain: { work: 0.05, wood: 0.04 },
    use: { doing: 'scie une planche bien droite', going: 'va scier des planches', place: 'woodshed', span: 24, craft: 'wood' },
    fact: 'Au Proche-Orient, l’habitude de mêler de l’étain au cuivre se répand au cours du IIIᵉ millénaire av. J.-C. : le métal fond mieux, et durcit davantage.',
  }),
  stylus: tool('stylus', {
    name: 'Calames', one: 'un calame', emoji: '🖋',
    desc: 'Un roseau taillé en biais : un coin dans l’argile, et c’est un mot.',
    requires: ['writing'], inspirationCost: 54, keywords: ['calame', 'stylet', 'roseau taille'], thanks: 'J’ai écrit mon nom ! Enfin, je crois.',
    at: 'archive', making: 'taille un roseau en biais et l’essaie sur l’argile', gain: { ideas: 0.04 },
    use: { doing: 'écrit une ligne, la lisse du pouce, la récrit', going: 'va écrire un peu', place: 'archive', span: 26 },
    fact: 'À Uruk, en Irak, on écrivait dans l’argile au roseau taillé vers 3300 av. J.-C. Les premières tablettes parlent surtout de grain, de bêtes et de bière.',
  }),
};
