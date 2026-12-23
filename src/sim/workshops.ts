import { TOOLS, type SkillId } from './catalog';
import { ADULT_AGE, DAY_LENGTH } from './seasons';
import type { Building, GameState, Settler, WorkKind, WorkshopKind } from './types';

/**
 * The places of a village that is more than roofs and fields: where bread is
 * baked, hides are scraped, honey is robbed, the little ones play. One of each,
 * raised by the people themselves when they know enough and are enough, and
 * each in the care of somebody one can name.
 *
 * What a place brings is kept small on purpose. It is there to be looked at,
 * and to give everyone a corner of the village that is theirs.
 */

/** What a place or a tool makes a little easier. `store`, `mood` and `warm` are points, everything else is a share: 0.05 is five per cent. */
export type GainKey = 'forage' | 'wood' | 'stone' | 'harvest' | 'growth' | 'fish' | 'build' | 'work' | 'ideas' | 'faith' | 'meal' | 'health' | 'walk' | 'warm' | 'store' | 'mood';
export type Gain = Partial<Record<GainKey, number>>;

const GAIN_LABELS: Record<GainKey, string> = {
  forage: 'Cueillette',
  wood: 'Bois',
  stone: 'Pierre',
  harvest: 'Moissons',
  growth: 'Pousse des champs',
  fish: 'Pêche',
  build: 'Chantiers',
  work: 'Travail',
  ideas: 'Idées',
  faith: 'Inspiration',
  meal: 'Repas',
  health: 'Guérisons',
  walk: 'Retours chargés',
  warm: 'Nuits plus douces',
  store: 'Réserves',
  mood: 'Humeur',
};
const POINTS: readonly GainKey[] = ['store', 'mood'];

/** « Pêche +8 % · Humeur +1 », for a card. */
export const gainText = (gain: Gain): string =>
  (Object.entries(gain) as Array<[GainKey, number]>).map(([k, v]) => (k === 'warm' ? GAIN_LABELS[k] : `${GAIN_LABELS[k]} +${POINTS.includes(k) ? v : `${Math.round(v * 100)} %`}`)).join(' · ');

export interface WorkshopDef {
  /** « four à pain » */
  name: string;
  /** « le four à pain » */
  the: string;
  emoji: string;
  desc: string;
  requires: readonly SkillId[];
  /** Fewer people than that have better things to do. */
  pop: number;
  wood: number;
  stone: number;
  /** Seconds of work for one pair of hands. */
  time: number;
  /** It has to touch the water. */
  shore?: boolean;
  /** Makes no sense before that. */
  when?: (state: GameState) => boolean;
  gain: Gain;
  /** What whoever tends it is known for: « Cuit le pain de tout le monde ». */
  keeps: string;
  /** The daily scene: « sort le pain du four », « va voir le four ». */
  doing: string;
  going: string;
  span: number;
  craft?: WorkKind;
  /** Said of the day it is finished. */
  first: string;
  /** What whoever is there says to themselves, once they have words. */
  says: readonly [string, string, ...string[]];
  /** What is known of the real ones. */
  fact: string;
}

export const WORKSHOPS: Record<WorkshopKind, WorkshopDef> = {
  knap: {
    name: 'aire de taille', the: 'l’aire de taille', emoji: '🔪',
    desc: 'Une grosse pierre pour s’asseoir, une autre pour frapper, et des éclats partout.',
    requires: ['stone_tools', 'gather_stone'], pop: 2, wood: 2, stone: 6, time: 60, gain: { stone: 0.05 },
    keeps: 'Taille la pierre mieux que personne', doing: 'détache un éclat, le tourne, recommence', going: 'va s’asseoir à l’aire de taille', span: 26, craft: 'stone',
    first: 'Une grosse pierre plate, un tas de rognons : on taillera ici, et plus au milieu du chemin.',
    says: ['La pierre prévient toujours avant de casser.', 'Attention où tu mets les pieds !', 'Celle-ci, elle sonne juste.'],
    fact: 'À Boxgrove, en Angleterre, des éclats retombés autour d’une personne agenouillée montrent encore où l’on taillait un biface, il y a près de 480 000 ans.',
  },
  rack: {
    name: 'séchoir', the: 'le séchoir', emoji: '🎏',
    desc: 'Des perches où sèchent les herbes, le poisson et les joncs.',
    requires: ['gather_wood', 'fire'], pop: 3, wood: 8, stone: 0, time: 60, gain: { forage: 0.05 },
    keeps: 'Sait quand il va pleuvoir, et rentre tout', doing: 'retourne ce qui sèche et chasse les mouettes', going: 'va voir ce qui sèche', span: 20, craft: 'forage',
    first: 'Quatre perches et une corde : ce qui sèche au vent ne pourrit plus par terre.',
    says: ['Pas touche, la mouette.', 'Demain ce sera sec, si le vent tient.', 'Ça sent bon le foin.'],
    fact: 'Sécher est sans doute l’une des plus vieilles façons de garder la nourriture, mais une perche ne laisse qu’un trou dans le sol : personne ne peut dater la première.',
  },
  woodshed: {
    name: 'bûcher', the: 'le bûcher', emoji: '🏚',
    desc: 'Du bois bien rangé, à l’abri, prêt pour l’hiver.',
    requires: ['gather_wood', 'shelter'], pop: 4, wood: 12, stone: 0, time: 70, gain: { wood: 0.05, warm: 1 },
    keeps: 'Range le bois au cordeau', doing: 'empile les bûches, écorce vers le ciel', going: 'va ranger du bois', span: 22, craft: 'wood',
    first: 'Le bois dort maintenant sous un toit, et le feu ne fume plus les lendemains de pluie.',
    says: ['Écorce vers le ciel, toujours.', 'Avec ça, on passe l’hiver.', 'Qui a encore pris celle du dessous ?'],
    fact: 'Le bois mis de côté finit brûlé : les fouilles retrouvent les foyers, presque jamais le bûcher. Son âge reste inconnu.',
  },
  ancestors: {
    name: 'jardin des ancêtres', the: 'le jardin des ancêtres', emoji: '🪦',
    desc: 'Des pierres, des fleurs, et le nom de chacun.',
    requires: ['ritual'], pop: 4, wood: 2, stone: 10, time: 90, when: (state) => state.ancestors.length > 0, gain: { mood: 2 },
    keeps: 'Se souvient du nom de tout le monde', doing: 'arrache les herbes entre les pierres, tout doucement', going: 'va au jardin des ancêtres', span: 22, craft: 'shrine',
    first: 'On a choisi un coin calme, avec du soleil le matin. Chacun a sa pierre, et ses fleurs.',
    says: ['Bonjour vous. Il a fait beau, aujourd’hui.', 'Je vous ai mis des bleues, cette fois.', 'Les petits ont encore grandi, vous savez.'],
    fact: 'Dans la grotte de Taforalt, au Maroc, on revenait enterrer les siens au même endroit il y a environ 15 000 ans : c’est l’un des plus vieux cimetières connus.',
  },
  lookout: {
    name: 'tour de guet', the: 'la tour de guet', emoji: '🪜',
    desc: 'Une plate-forme sur quatre pieux, d’où l’on voit venir la pluie et les amis.',
    requires: ['shelter', 'gather_stone'], pop: 6, wood: 16, stone: 4, time: 110, gain: { mood: 1 },
    keeps: 'Voit tout venir de là-haut', doing: 'scrute l’horizon, la main au-dessus des yeux', going: 'va à la tour de guet', span: 28,
    first: 'De là-haut on voit toute l’île, et la mer derrière. Personne ne veut plus redescendre.',
    says: ['Rien à l’horizon. Une voile ? Non, une mouette.', 'D’ici, on dirait des fourmis. Coucou !', 'La pluie sera là avant ce soir.'],
    fact: 'La tour de Jéricho, haute de plus de huit mètres, a été bâtie vers 8300 av. J.-C. Ce qu’on y faisait se discute encore : se défendre, se protéger des crues, ou suivre le soleil.',
  },
  tannery: {
    name: 'atelier des peaux', the: 'l’atelier des peaux', emoji: '🦬',
    desc: 'Des cadres où les peaux se tendent, et un baquet qui ne sent pas la rose.',
    requires: ['sewing'], pop: 6, wood: 10, stone: 4, time: 90, gain: { warm: 1, mood: 1 },
    keeps: 'Assouplit les peaux, et sent un peu fort', doing: 'racle une peau tendue, à grands gestes', going: 'va à l’atelier des peaux', span: 28,
    first: 'On l’a mis sous le vent, à la demande générale.',
    says: ['On s’habitue à l’odeur. Enfin, moi.', 'Plus on la frotte, plus elle est douce.', 'Celle-là fera deux manteaux, un grand et un petit.'],
    fact: 'Dans la grotte des Contrebandiers, au Maroc, des outils en os vieux de 90 000 à 120 000 ans ont sans doute servi à travailler le cuir et la fourrure.',
  },
  healer: {
    name: 'case aux remèdes', the: 'la case aux remèdes', emoji: '🍵',
    desc: 'Des bouquets qui pendent au plafond, et une tisane toujours au chaud.',
    requires: ['forage', 'shelter', 'protolanguage'], pop: 7, wood: 12, stone: 2, time: 100, gain: { health: 0.25 },
    keeps: 'A une tisane pour chaque chagrin', doing: 'pile des feuilles et goûte du bout de la langue', going: 'va à la case aux remèdes', span: 26, craft: 'forage',
    first: 'Les herbes ont trouvé leur maison. La première visite a été pour une écharde.',
    says: ['Celle-ci pour la toux, celle-là pour les gros chagrins.', 'C’est amer, donc c’est bon.', 'Tire la langue. Encore. Bon.'],
    fact: 'Sur les dents d’un Néandertalien d’El Sidrón, en Espagne, on a retrouvé des traces de plantes amères, sans doute l’achillée et la camomille : peut-être des remèdes, il y a environ 49 000 ans.',
  },
  smokehouse: {
    name: 'fumoir', the: 'le fumoir', emoji: '🥓',
    desc: 'Une cabane sans fenêtre, pleine de fumée et de poissons dorés.',
    requires: ['fishing', 'cooking', 'shelter'], pop: 8, wood: 12, stone: 4, time: 90, gain: { fish: 0.05, store: 5 },
    keeps: 'Fume le poisson et tousse un peu', doing: 'accroche des poissons dans la fumée', going: 'va au fumoir', span: 24, craft: 'fish',
    first: 'Ce qui sort de là a la couleur du miel, et se garde toute une saison.',
    says: ['Pas trop de flammes, que de la fumée !', 'Hum. Encore une nuit.', 'Kof kof… il est prêt.'],
    fact: 'Au Japon, à Kakoinohara, deux fosses reliées par un conduit, creusées il y a environ 13 000 ans, ont pu servir à fumer la viande. C’est l’interprétation la plus courante.',
  },
  playground: {
    name: 'coin des petits', the: 'le coin des petits', emoji: '🎠',
    desc: 'Une balançoire, un tronc à grimper, un tas de sable.',
    requires: ['shelter', 'gather_wood'], pop: 8, wood: 12, stone: 0, time: 70, when: (state) => state.settlers.some((s) => s.age < ADULT_AGE), gain: { mood: 2 },
    keeps: 'Répare la balançoire et compte les bosses', doing: 'pousse la balançoire', going: 'va au coin des petits', span: 24,
    first: 'Les petits l’ont essayé avant même que la dernière corde soit nouée.',
    says: ['Plus haut ? Encore plus haut ?', 'Chacun son tour !', 'Bon, à moi maintenant.'],
    fact: 'En Ukraine, vers 3800 av. J.-C., on modelait de petits animaux d’argile montés sur roues. Des jouets, pense-t-on souvent, ou des objets rituels.',
  },
  dancefloor: {
    name: 'aire de danse', the: 'l’aire de danse', emoji: '🎪',
    desc: 'De la terre bien battue, des guirlandes, et un tambour qui attend.',
    requires: ['art', 'ritual'], pop: 9, wood: 10, stone: 4, time: 80, gain: { mood: 2 },
    keeps: 'Mène la danse', doing: 'répète un pas, tout bas, en comptant', going: 'va à l’aire de danse', span: 22,
    first: 'Le soir même, il a fallu la rebattre : tout le monde avait dansé.',
    says: ['Et un, et deux, et on tourne.', 'Ce soir, tout le monde danse. Même toi.', 'Qui a encore laissé des cailloux ?'],
    fact: 'Sur un bol de pierre de Nevalı Çori, en Turquie, deux personnages aux bras levés semblent danser de part et d’autre d’une créature qui ressemble à une tortue. Il a environ 10 000 ans.',
  },
  oven: {
    name: 'four à pain', the: 'le four à pain', emoji: '🥖',
    desc: 'Une voûte de terre où la galette gonfle enfin.',
    requires: ['farming', 'cooking'], pop: 9, wood: 6, stone: 10, time: 110, gain: { meal: 0.06 },
    keeps: 'Cuit le pain de tout le monde', doing: 'enfourne les galettes et surveille la croûte', going: 'va allumer le four', span: 28, craft: 'farm',
    first: 'La première fournée a disparu avant de refroidir.',
    says: ['Attention, c’est chaud. C’est chaud, j’ai dit !', 'La croûte chante : c’est prêt.', 'Une pour toi, une pour le chemin.'],
    fact: 'Les plus vieilles miettes de pain connues viennent de Shubayqa, en Jordanie : il y a environ 14 400 ans, on cuisait des galettes bien avant de cultiver le blé.',
  },
  potter: {
    name: 'atelier du potier', the: 'l’atelier du potier', emoji: '⚱',
    desc: 'De l’argile, un four, et des étagères de pots pas tous bien droits.',
    requires: ['pottery'], pop: 9, wood: 8, stone: 10, time: 110, gain: { store: 10 },
    keeps: 'A toujours de la terre sous les ongles', doing: 'monte un pot, colombin après colombin', going: 'va à l’atelier du potier', span: 30, craft: 'stone',
    first: 'Le premier pot sorti du four était tordu. On l’a gardé, à la meilleure place.',
    says: ['Il penche ? C’est son caractère.', 'Doucement, ça sèche !', 'Encore un et je m’arrête. Encore un.'],
    fact: 'À Yarim Tepe, en Irak, des fours de potier où le feu était séparé des pots fonctionnaient déjà vers 6000 av. J.-C.',
  },
  boatyard: {
    name: 'chantier des barques', the: 'le chantier des barques', emoji: '🛶',
    desc: 'Un tronc que l’on creuse, et l’eau juste à côté.',
    requires: ['fishing', 'stone_tools', 'chop'], pop: 10, wood: 20, stone: 2, time: 130, shore: true, gain: { fish: 0.08 },
    keeps: 'Parle aux barques comme à des amies', doing: 'évide un tronc, copeau après copeau', going: 'va au chantier des barques', span: 30, craft: 'fish',
    first: 'La première barque a tourné sur elle-même, puis elle a flotté. Applaudissements sur la rive.',
    says: ['Elle flottera. Presque sûr.', 'Un peu plus léger de ce côté…', 'Ne monte pas dedans, ce n’est pas fini !'],
    fact: 'La pirogue de Pesse, aux Pays-Bas, creusée dans un pin vers 8000 av. J.-C., est la plus vieille embarcation jamais retrouvée.',
  },
  pen: {
    name: 'enclos', the: 'l’enclos', emoji: '🐑',
    desc: 'Une barrière, une auge, et des bêtes qui ont toutes un nom.',
    requires: ['husbandry'], pop: 10, wood: 14, stone: 0, time: 80, gain: { harvest: 0.05 },
    keeps: 'Appelle chaque bête par son nom', doing: 'remplit l’auge au milieu des bêtes', going: 'va à l’enclos', span: 24, craft: 'farm',
    first: 'Les bêtes ont fait le tour, senti la barrière, et décidé que c’était chez elles.',
    says: ['Doucement, il y en a pour tout le monde.', 'Celle-là, elle comprend tout.', 'Qui a mangé la barrière ?'],
    fact: 'À Aşıklı Höyük, en Turquie, les sols gardent la trace de moutons parqués entre les maisons dès 8200 av. J.-C. environ.',
  },
  mill: {
    name: 'maison des meules', the: 'la maison des meules', emoji: '🥣',
    desc: 'Une rangée de meules : on moud ensemble, et on se raconte tout.',
    requires: ['farming', 'shelter'], pop: 11, wood: 10, stone: 14, time: 120, gain: { harvest: 0.05 },
    keeps: 'Connaît tous les secrets : on parle, en moulant', doing: 'pousse la meule, encore et encore', going: 'va à la maison des meules', span: 28, craft: 'farm',
    first: 'On n’y moud pas plus vite, mais on n’y est jamais dans son coin.',
    says: ['Et après, qu’est-ce qu’elle a répondu ?', 'Mes bras… mes pauvres bras.', 'De la farine jusque dans les oreilles.'],
    fact: 'Au palais occidental d’Ébla, en Syrie, seize meules étaient en place dans une même pièce vers 1700 av. J.-C. : on devait y moudre le grain côte à côte.',
  },
  commons: {
    name: 'maison commune', the: 'la maison commune', emoji: '🪑',
    desc: 'Un grand toit, des bancs tout autour, et de la place pour tout le monde.',
    requires: ['shelter', 'storytelling'], pop: 12, wood: 22, stone: 10, time: 170, gain: { mood: 2, ideas: 0.03 },
    keeps: 'Garde la porte ouverte et les bancs en rond', doing: 'remet les bancs en rond', going: 'va à la maison commune', span: 22, craft: 'build',
    first: 'Pour la première fois, tout le village a tenu sous un seul toit. Il y a eu un silence, puis un grand rire.',
    says: ['Qui a pris mon banc ?', 'Ici, chacun parle à son tour. En principe.', 'Ça résonne. Hou hou !'],
    fact: 'À Wadi Faynan 16, en Jordanie, une grande salle bordée de banquettes servait sans doute déjà à se réunir il y a plus de 11 000 ans.',
  },
  orchard: {
    name: 'verger', the: 'le verger', emoji: '🍎',
    desc: 'Des arbres en rang, plantés pour ceux qui viendront après.',
    requires: ['farming'], pop: 12, wood: 8, stone: 0, time: 80, gain: { forage: 0.08 },
    keeps: 'Plante des arbres pour plus tard', doing: 'cueille les fruits sur la pointe des pieds', going: 'va au verger', span: 24, craft: 'forage',
    first: 'On a replanté les plus beaux, en rang, tout près. Plus besoin de courir l’île pour un fruit.',
    says: ['Dans dix ans, tu me diras merci.', 'Un ver ! Il a bon goût, lui aussi.', 'Celle-ci, je la garde pour ce soir.'],
    fact: 'Des figues trouvées à Gilgal, près de Jéricho, viendraient d’arbres plantés de main humaine vers 9400 av. J.-C. L’idée est discutée.',
  },
  well: {
    name: 'puits', the: 'le puits', emoji: '🪣',
    desc: 'De l’eau claire au milieu du village, même quand la pluie boude.',
    requires: ['farming', 'gather_stone'], pop: 12, wood: 6, stone: 18, time: 150, gain: { growth: 0.05, health: 0.1 },
    keeps: 'Remonte l’eau et les nouvelles', doing: 'remonte un seau en tirant sur la corde', going: 'va au puits', span: 18,
    first: 'On a creusé, creusé, et la terre s’est mise à briller. Personne n’a parlé pendant un moment.',
    says: ['Écoute l’écho : ho ho !', 'Elle est si froide qu’elle pique les dents.', 'Il y a une grenouille. Elle habite là, maintenant.'],
    fact: 'À Mylouthkia, sur l’île de Chypre, des puits profonds de plusieurs mètres ont été creusés dès 8300 av. J.-C. environ.',
  },
  saltworks: {
    name: 'saline', the: 'la saline', emoji: '🧂',
    desc: 'L’eau s’en va au soleil, le sel reste.',
    requires: ['pottery', 'cooking'], pop: 13, wood: 6, stone: 10, time: 100, shore: true, gain: { store: 10, meal: 0.03 },
    keeps: 'Laisse l’eau partir et garde le sel', doing: 'ratisse le sel en petits tas blancs', going: 'va à la saline', span: 26, craft: 'fish',
    first: 'Au fond des bassins, une poudre blanche. Quelqu’un a goûté, puis tout le monde.',
    says: ['Pas trop de vent… voilà, comme ça.', 'Goûte. Une pincée, pas une poignée !', 'On dirait de la neige qui ne fond pas.'],
    fact: 'En Roumanie, à Lunca-Poiana Slatinei, on tirait du sel d’une source salée à l’aide du feu dès 6050 av. J.-C. environ : c’est l’une des plus vieilles salines connues.',
  },
  weaver: {
    name: 'atelier de tissage', the: 'l’atelier de tissage', emoji: '🧶',
    desc: 'Un métier à tisser, et des écheveaux de toutes les couleurs.',
    requires: ['sewing', 'farming'], pop: 13, wood: 14, stone: 4, time: 110, gain: { mood: 1, warm: 1 },
    keeps: 'Tisse les couleurs du village', doing: 'passe le fil, tasse, recommence', going: 'va à l’atelier de tissage', span: 30,
    first: 'Un fil dessus, un fil dessous : au soir, on tenait un morceau d’étoffe grand comme la main.',
    says: ['Dessus, dessous. Dessus, dessous.', 'Zut. Trois rangs à refaire.', 'Du bleu, il me faudrait plus de bleu.'],
    fact: 'À Çatalhöyük, en Turquie, on a retrouvé des étoffes vieilles d’environ 8 500 ans, faites avec les fibres de l’écorce du chêne.',
  },
  brickyard: {
    name: 'briqueterie', the: 'la briqueterie', emoji: '🧱',
    desc: 'De la boue, de la paille, un peu de soleil : voilà des murs.',
    requires: ['masonry'], pop: 14, wood: 6, stone: 8, time: 90, gain: { build: 0.08 },
    keeps: 'Compte les briques en dormant', doing: 'démoule des briques et les met à sécher', going: 'va à la briqueterie', span: 26, craft: 'build',
    first: 'Cent briques en ligne au soleil. Une chèvre a marché dessus : ses pattes y sont encore.',
    says: ['Quatre-vingt-dix-huit, quatre-vingt-dix-neuf…', 'Ne marche pas dessus ! Trop tard.', 'Plus de paille, elle va se fendre.'],
    fact: 'Les premières briques de Jéricho, il y a plus de 10 000 ans, étaient modelées à la main et séchées au soleil. Plus tard, on y enfonçait les pouces : les empreintes se voient encore.',
  },
  brewery: {
    name: 'brasserie', the: 'la brasserie', emoji: '🍺',
    desc: 'De grandes jarres où le grain fermente en faisant des bulles.',
    requires: ['pottery', 'farming'], pop: 15, wood: 10, stone: 10, time: 110, gain: { mood: 2 },
    keeps: 'Écoute les jarres faire des bulles', doing: 'remue la cuve et respire un grand coup', going: 'va à la brasserie', span: 26, craft: 'farm',
    first: 'On l’avait oubliée au soleil, cette bouillie. Elle pétillait. Quelqu’un a osé.',
    says: ['Chut. Tu l’entends ? Elle travaille.', 'C’est pour la fête. Enfin, je goûte.', 'Ça mousse, ça mousse !'],
    fact: 'À Hiérakonpolis, en Égypte, des rangées de grandes cuves chauffées servaient à brasser la bière vers 3600 av. J.-C.',
  },
  apiary: {
    name: 'rucher', the: 'le rucher', emoji: '🐝',
    desc: 'Des ruches de paille, et un bourdonnement qui rend calme.',
    requires: ['husbandry', 'pottery'], pop: 15, wood: 8, stone: 2, time: 80, gain: { forage: 0.05, mood: 1 },
    keeps: 'Se fait rarement piquer', doing: 'soulève un couvercle en parlant tout bas aux abeilles', going: 'va voir les ruches', span: 26, craft: 'forage',
    first: 'Les abeilles ont pris leurs aises le jour même. Personne n’ose plus courir dans ce coin.',
    says: ['Bonjour mesdames. Je ne fais que passer.', 'Ne bouge pas. Elle va repartir.', 'Aïe. Bon. Une seule.'],
    fact: 'Un relief du temple solaire de Niouserrê, en Égypte, montre la récolte du miel dans des ruches vers 2400 av. J.-C.',
  },
  suncircle: {
    name: 'cercle du soleil', the: 'le cercle du soleil', emoji: '🌞',
    desc: 'Des pieux en rond, et deux portes où le soleil passe au bon moment.',
    requires: ['megaliths', 'farming'], pop: 16, wood: 18, stone: 8, time: 160, gain: { growth: 0.05, faith: 0.03 },
    keeps: 'Sait quel jour on est', doing: 'aligne deux pieux, un œil fermé', going: 'va au cercle du soleil', span: 26, craft: 'shrine',
    first: 'Au matin le plus court, le soleil est entré tout droit par la porte. On a compris qu’il reviendrait.',
    says: ['Encore trois jours et il passera là, juste là.', 'Pousse-toi, tu me fais de l’ombre.', 'Il est temps de semer. C’est lui qui le dit.'],
    fact: 'À Goseck, en Allemagne, un cercle de palissades bâti vers 4900 av. J.-C. laissait passer, par deux de ses portes, le lever et le coucher du soleil au solstice d’hiver.',
  },
  washhouse: {
    name: 'lavoir', the: 'le lavoir', emoji: '🧼',
    desc: 'Des pierres plates au bord de l’eau, et beaucoup d’éclaboussures.',
    requires: ['sewing', 'masonry'], pop: 17, wood: 10, stone: 12, time: 100, shore: true, gain: { health: 0.1, mood: 1 },
    keeps: 'Lave tout, même ce qu’on ne lui a pas demandé', doing: 'frotte le linge sur la pierre et le rince', going: 'va au lavoir', span: 24,
    first: 'Le linge sent la rivière. On s’y retrouve, on s’y éclabousse, on y rit fort.',
    says: ['Elle était de quelle couleur, cette tunique ?', 'Hé ! J’en ai jusque dans les oreilles !', 'Frotte là. Non, là.'],
    fact: 'On a dû laver au bord de l’eau aussi longtemps qu’on a porté des étoffes, mais une pierre plate au bord d’une rivière ne raconte rien aux archéologues : il n’y a pas de date sûre.',
  },
  press: {
    name: 'pressoir', the: 'le pressoir', emoji: '🍷',
    desc: 'Une cuve basse où l’on entre pieds nus.',
    requires: ['pottery', 'farming', 'storage'], pop: 18, wood: 12, stone: 12, time: 120, gain: { mood: 2 },
    keeps: 'A les pieds violets', doing: 'foule les grappes, pieds nus, en se tenant au bord', going: 'va au pressoir', span: 24, craft: 'farm',
    first: 'Tout le monde a voulu fouler. Tout le monde a les pieds violets.',
    says: ['Ça glisse ! Ça glisse !', 'Il faudra attendre. Longtemps. Dommage.', 'J’en ai entre les orteils.'],
    fact: 'Dans la grotte d’Areni-1, en Arménie, un pressoir, une cuve et des jarres attendaient là depuis environ 4100 av. J.-C., pépins compris.',
  },
  stable: {
    name: 'étable à bœufs', the: 'l’étable à bœufs', emoji: '🐂',
    desc: 'De la paille fraîche, et une grosse tête qui dépasse.',
    requires: ['husbandry', 'wheel'], pop: 18, wood: 20, stone: 6, time: 130, gain: { growth: 0.05, harvest: 0.03 },
    keeps: 'Murmure à l’oreille des bœufs', doing: 'brosse un bœuf qui ferme les yeux', going: 'va à l’étable', span: 26, craft: 'farm',
    first: 'Ils sont entrés sans qu’on les pousse, et se sont couchés dans la paille en soupirant.',
    says: ['Tu as une très bonne tête, toi.', 'Il me marche sur le pied. Il le fait exprès.', 'Là… là… tout doux.'],
    fact: 'En Europe du Sud-Est, on faisait déjà tirer des charges par des bovins vers 6000 av. J.-C. : l’effort se lit dans les os de leurs pattes.',
  },
  cartwright: {
    name: 'atelier du charron', the: 'l’atelier du charron', emoji: '🧰',
    desc: 'Des roues contre le mur, des copeaux jusqu’aux genoux.',
    requires: ['wheel'], pop: 19, wood: 20, stone: 6, time: 130, gain: { wood: 0.05, stone: 0.05 },
    keeps: 'Entend une roue qui grince à l’autre bout de l’île', doing: 'ajuste une roue sur son essieu', going: 'va à l’atelier du charron', span: 28, craft: 'wood',
    first: 'La première roue a roulé toute seule jusqu’à la mer. On l’a repêchée en riant.',
    says: ['Elle est ronde. Enfin, ronde…', 'Un peu de graisse, et plus un bruit.', 'Retiens-la ! Retiens-la !'],
    fact: 'La plus vieille roue de bois retrouvée avec son essieu vient des marais de Ljubljana, en Slovénie : elle a environ 5 200 ans.',
  },
  foundry: {
    name: 'fonderie', the: 'la fonderie', emoji: '🔔',
    desc: 'Un foyer si chaud que la pierre verte y pleure du cuivre.',
    requires: ['pottery', 'masonry', 'tokens'], pop: 20, wood: 16, stone: 18, time: 160, gain: { work: 0.05 },
    keeps: 'Fait pleurer les pierres', doing: 'souffle sur le creuset, les joues toutes rouges', going: 'va à la fonderie', span: 30, craft: 'stone',
    first: 'La pierre verte a fondu, et une goutte rouge a roulé au fond du creuset. Silence. Puis des cris de joie.',
    says: ['Recule. Encore. Voilà.', 'Il faut qu’il soit blanc, le feu. Pas jaune : blanc.', 'Regarde comme ça coule…'],
    fact: 'À Belovode, en Serbie, on tirait déjà du cuivre d’un minerai noir et vert vers 5000 av. J.-C.',
  },
  archive: {
    name: 'salle des archives', the: 'la salle des archives', emoji: '🗄',
    desc: 'Des étagères de tablettes, rangées avec une patience infinie.',
    requires: ['writing'], pop: 22, wood: 18, stone: 14, time: 150, gain: { ideas: 0.05 },
    keeps: 'Retrouve n’importe quelle tablette', doing: 'range une tablette, puis la déplace, puis la remet', going: 'va à la salle des archives', span: 28,
    first: 'Ce que l’on oubliait d’un hiver à l’autre dort maintenant sur une étagère.',
    says: ['Chut.', 'C’était ici. Je l’avais mise ici.', 'Trois paniers prêtés, deux rendus. Je m’en souviens.'],
    fact: 'Au palais d’Ébla, en Syrie, des milliers de tablettes étaient rangées debout sur des étagères quand un incendie les a cuites, vers 2300 av. J.-C., et sauvées.',
  },
  schoolhouse: {
    name: 'petite école', the: 'la petite école', emoji: '🏫',
    desc: 'Des bancs trop hauts, de l’argile à graver, et des fous rires.',
    requires: ['school'], pop: 22, wood: 16, stone: 12, time: 140, gain: { ideas: 0.05 },
    keeps: 'Répète, répète encore, et ne se fâche presque jamais', doing: 'montre un signe et attend que ça vienne', going: 'va ouvrir l’école', span: 30,
    first: 'Le premier matin, personne n’osait entrer. Le premier soir, personne ne voulait sortir.',
    says: ['Tout le monde ensemble. Non, ensemble !', 'C’est presque ça. Recommence.', 'Qui a mangé son argile ?'],
    fact: 'À Nippur, en Irak, une petite maison des années 1740 av. J.-C. a livré plus de mille tablettes d’élèves, souvent en morceaux, pleines d’exercices et de textes appris par cœur.',
  },
  guesthouse: {
    name: 'maison des hôtes', the: 'la maison des hôtes', emoji: '🛏',
    desc: 'Des lits toujours faits pour qui arrive de loin.',
    requires: ['wheel', 'tokens', 'shelter'], pop: 24, wood: 22, stone: 14, time: 160, gain: { mood: 1, ideas: 0.03 },
    keeps: 'Garde toujours un lit de fait', doing: 'secoue les couvertures à la porte', going: 'va à la maison des hôtes', span: 24,
    first: 'Un lit de plus que de personnes : c’est la première fois. Il est pour quelqu’un qu’on ne connaît pas encore.',
    says: ['Il faut toujours un lit de trop.', 'Racontez-moi : c’est comment, là-bas ?', 'Essuyez vos pieds !'],
    fact: 'Au XXIe siècle av. J.-C., le roi Shulgi d’Ur se vantait d’avoir bâti, au bord des routes, des maisons où le voyageur surpris par la nuit trouvait refuge « comme dans une ville bien bâtie ».',
  },
  baths: {
    name: 'bains', the: 'les bains', emoji: '🛁',
    desc: 'Un grand bassin de brique, de l’eau tiède, et plus personne ne boude.',
    requires: ['masonry', 'temple'], pop: 26, wood: 12, stone: 30, time: 190, gain: { health: 0.15, mood: 2 },
    keeps: 'Garde l’eau tiède et les secrets', doing: 'verse de l’eau tiède dans le bassin', going: 'va préparer les bains', span: 24,
    first: 'On n’a plus vu personne de l’après-midi. Tout le monde en est sorti fripé et content.',
    says: ['Encore un petit peu… encore un petit peu.', 'Pas de course au bord !', 'Mes doigts sont tout fripés.'],
    fact: 'Le grand bain de Mohenjo-daro, au Pakistan, un bassin de brique étanché au bitume, a été construit au IIIe millénaire av. J.-C.',
  },
};

/** « à l’aire de taille », « au séchoir », « aux bains ». */
export const inside = (the: string): string => (the.startsWith('les ') ? `aux ${the.slice(4)}` : the.startsWith('le ') ? `au ${the.slice(3)}` : `à ${the}`);

export const WORKSHOP_KINDS = Object.keys(WORKSHOPS) as WorkshopKind[];

/** How else the creator may call a place when asking for it, without accents. */
export const PLACE_WORDS: Record<WorkshopKind, readonly string[]> = {
  knap: ['tailler la pierre', 'aire de taille'],
  rack: ['sechoir', 'faire secher'],
  woodshed: ['bucher', 'abri a bois', 'ranger le bois'],
  ancestors: ['ancetres', 'cimetiere', 'tombe'],
  lookout: ['guet', 'vigie', 'mirador'],
  tannery: ['tannerie', 'atelier des peaux', 'tanner'],
  healer: ['remedes', 'guerisseu', 'infirmerie', 'hopital'],
  smokehouse: ['fumoir'],
  playground: ['coin des petits', 'balancoire', 'aire de jeu', 'jouer'],
  dancefloor: ['aire de danse', 'piste de danse', 'danser'],
  oven: ['un four', 'le four', 'boulangerie', 'cuire le pain'],
  potter: ['potier'],
  boatyard: ['chantier des barques', 'chantier naval', 'des barques', 'des bateaux'],
  pen: ['enclos', 'bergerie'],
  mill: ['meule', 'moulin'],
  commons: ['maison commune', 'salle commune', 'maison du peuple'],
  orchard: ['verger', 'pommier'],
  well: ['un puits', 'le puits'],
  saltworks: ['saline', 'marais salant'],
  weaver: ['tissage', 'tisserand', 'metier a tisser'],
  brickyard: ['briqueterie', 'des briques'],
  brewery: ['brasserie', 'biere'],
  apiary: ['rucher', 'ruches'],
  suncircle: ['cercle du soleil', 'cercle de pierres'],
  washhouse: ['lavoir'],
  press: ['pressoir'],
  stable: ['etable', 'boeufs'],
  cartwright: ['charron', 'atelier des roues'],
  foundry: ['fonderie', 'fondre le metal'],
  archive: ['archives', 'bibliotheque'],
  schoolhouse: ['petite ecole', 'une ecole', 'l ecole'],
  guesthouse: ['maison des hotes', 'auberge'],
  baths: ['des bains', 'les bains', 'thermes'],
};
export const isWorkshop = (kind: string): kind is WorkshopKind => Object.hasOwn(WORKSHOPS, kind);

// ---------------------------------------------------------------- queries

/** The place of a kind, once it stands. */
export const placeOf = (state: GameState, kind: WorkshopKind): Building | undefined => state.buildings.find((b) => b.kind === kind && b.progress >= 1);
/** The places someone answers for. */
export const keptBy = (state: GameState, s: Settler): WorkshopKind[] => state.buildings.flatMap((b) => (b.keeper === s.id && b.progress >= 1 && isWorkshop(b.kind) ? [b.kind] : []));

/** What is still missing before a place can be thought of. */
export function lacking(state: GameState, kind: WorkshopKind): { skills: SkillId[]; people: number; other: boolean } {
  const def = WORKSHOPS[kind];
  return { skills: def.requires.filter((r) => !state.known.includes(r)), people: Math.max(0, def.pop - state.settlers.length), other: !!def.when && !def.when(state) };
}

/** An idea whispered by the creator does not wait for as many people as they would by themselves: half of them will do. */
export const enoughFor = (state: GameState, kind: WorkshopKind): boolean => state.settlers.length * 2 >= WORKSHOPS[kind].pop;

/** Whether they could build it now. */
export function possible(state: GameState, kind: WorkshopKind): boolean {
  if (state.buildings.some((b) => b.kind === kind)) return false;
  const { skills, people, other } = lacking(state, kind);
  return !skills.length && !other && (people === 0 || (state.wish === kind && enoughFor(state, kind)));
}

/** The idea the creator whispered, as long as something can still come of it. */
export const wished = (state: GameState): WorkshopKind | null => (state.wish && possible(state, state.wish) ? state.wish : null);

/** How long the builders catch their breath between two places, in days: less when a grown village still lacks many of them. */
const BREATH = 1.3;
const HURRY = 0.6;

/** The next place this village would like to have, or none for now; `room` tells whether one could stand anywhere. */
export function nextPlace(state: GameState, room: (kind: WorkshopKind) => boolean): WorkshopKind | null {
  let last = -Infinity;
  for (const b of state.buildings) {
    if (!isWorkshop(b.kind)) continue;
    if (b.progress < 1) return null;
    last = Math.max(last, b.since ?? 0);
  }
  const wish = wished(state);
  if (wish && room(wish)) return wish;
  const open = WORKSHOP_KINDS.filter((k) => possible(state, k));
  // A daughter village is raised in one go, and so is what stands in it.
  if (!state.town && state.time - last < (open.length > 6 ? HURRY : BREATH) * DAY_LENGTH) return null;
  return open.find(room) ?? null;
}

const summed = new WeakMap<GameState, { time: number; buildings: number; tools: number; sum: Gain }>();

/** Everything their places and their tools make easier, added up: once per moment, since everybody asks for it at every step. */
export function gains(state: GameState): Gain {
  const last = summed.get(state);
  if (last && last.time === state.time && last.buildings === state.buildings.length && last.tools === state.tools.length) return last.sum;
  const sum: Gain = {};
  const add = (gain: Gain | undefined): void => {
    for (const key in gain) sum[key as GainKey] = (sum[key as GainKey] ?? 0) + (gain[key as GainKey] as number);
  };
  for (const b of state.buildings) if (b.progress >= 1 && isWorkshop(b.kind)) add(WORKSHOPS[b.kind].gain);
  for (const id of state.tools) add(TOOLS[id].gain);
  summed.set(state, { time: state.time, buildings: state.buildings.length, tools: state.tools.length, sum });
  return sum;
}
