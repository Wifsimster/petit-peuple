import type { SkillId } from './catalog';
import { childrenOf, of } from './people';
import { DAY_LENGTH, seasonOf, yearNumber } from './seasons';
import { ADULT_AGE, knows, voiceLevel } from './sim';
import { THINGS } from './things';
import { homeName } from './towns';
import { skillName } from './trails';
import type { GameState, SeasonId, Settler, ThingId, WorkshopKind } from './types';
import { pick, rand } from './world';

/**
 * What they say to each other, and what they do when they think. Words only:
 * who talks to whom, and what comes of it, is decided in `daily.ts`.
 *
 * A dialogue is a list of lines said in turn, the first one by whoever came
 * to talk. There are three ways of talking (cries and gestures, single words,
 * sentences), like everything a settler says.
 *
 * Placeholders: {a} the one who came, {b} the other, {x} a third person,
 * {q} what they are looking for. Nobody here is a « il » or an « elle ».
 */

type Script = readonly string[];
type ByVoice = readonly [readonly Script[], readonly Script[], readonly Script[]];

// ---------------------------------------------------------------- studying

export type Place = 'fire' | 'tree' | 'rock' | 'bush' | 'shore' | 'field' | 'home' | 'shrine' | 'store' | 'camp' | WorkshopKind;

export interface Study {
  /** Where one goes to think about it. */
  place: Place;
  /** What it looks like from outside: « frotte deux bouts de bois ». */
  doing: string;
  /** What they mutter meanwhile: a cry, a word, a sentence. */
  hunch: readonly [string, string, string];
}

export const STUDIES: Record<SkillId, Study> = {
  forage: { place: 'bush', doing: 'goûte une baie du bout de la langue', hunch: ['Mmh ? *lèche une baie*', 'Rouge… bon ?', 'Celle-ci est sucrée, celle-là pique.'] },
  gather_wood: { place: 'tree', doing: 'soulève une branche morte, puis une autre', hunch: ['Hin ! *tire une branche*', 'Bois. Porter ?', 'Ça se porte bien sur l’épaule.'] },
  gather_stone: { place: 'rock', doing: 'soupèse des cailloux, un par un', hunch: ['Toc ? *tape deux cailloux*', 'Dur ! Lourd !', 'Celui-ci sonne clair quand on le tape.'] },
  stone_tools: { place: 'rock', doing: 'frappe deux pierres et regarde les éclats', hunch: ['Tac ! Oh ! *montre l’éclat*', 'Coupe ! Attention !', 'Si je frappe en biais, l’éclat est tranchant.'] },
  demonstration: { place: 'camp', doing: 'refait dix fois le même geste, très lentement', hunch: ['Hé ! *montre ses mains*', 'Regarde. Pareil.', 'Il faut montrer, pas pousser.'] },
  protolanguage: { place: 'camp', doing: 'répète des sons en montrant les choses', hunch: ['Ba ? Bo ! *montre l’eau*', 'Eau. Eau !', 'Toujours le même son pour la même chose…'] },
  fire: { place: 'camp', doing: 'frotte deux bouts de bois, encore et encore', hunch: ['Fff… *souffle sur ses mains*', 'Chaud ! Fumée !', 'Ça chauffe… il manque un petit quelque chose.'] },
  cooking: { place: 'fire', doing: 'pousse une racine au bord des braises, pour voir', hunch: ['Mmmh ! *renifle*', 'Chaud… bon ?', 'C’est plus tendre quand ça a chauffé.'] },
  shelter: { place: 'tree', doing: 'appuie des branches les unes contre les autres', hunch: ['Hop ! *se glisse dessous*', 'Dedans. Sec !', 'Avec deux de plus, le vent ne passe plus.'] },
  speech: { place: 'camp', doing: 'met des mots bout à bout et s’étonne du résultat', hunch: ['Ba bo ba… ?', 'Moi… vouloir… dire…', 'L’ordre des mots change tout !'] },
  fishing: { place: 'shore', doing: 'suit des yeux les poissons, sans bouger', hunch: ['Oh ! *plonge la main*', 'Vite ! Parti…', 'Ils reviennent toujours à l’ombre de ce rocher.'] },
  symbols: { place: 'rock', doing: 'trace des signes du doigt dans la poussière', hunch: ['Oh… *dessine un rond*', 'Rond. Soleil ?', 'Ce rond, ça pourrait vouloir dire « nous ».'] },
  storytelling: { place: 'fire', doing: 'se raconte tout bas une histoire, avec les gestes', hunch: ['Hou ! *fait la bête*', 'Avant… grande bête…', 'Et si je gardais la bête pour la fin ?'] },
  ritual: { place: 'rock', doing: 'dispose des fleurs en cercle, en silence', hunch: ['… *pose une fleur*', 'Doucement… sacré.', 'Refaire le même geste, ensemble, à la même heure…'] },
  art: { place: 'rock', doing: 'écrase de l’ocre et en couvre une pierre', hunch: ['Oh ! *mains rouges*', 'Rouge ! Bête !', 'La courbe de la roche, c’est déjà un dos de bison.'] },
  sewing: { place: 'home', doing: 'assemble deux peaux avec un os pointu', hunch: ['Aïe ! *suce son doigt*', 'Trou. Fil. Tenir !', 'Des petits points, bien serrés.'] },
  tally: { place: 'camp', doing: 'aligne des cailloux et y met un doigt chacun', hunch: ['Hin, hin, hin… *trois doigts*', 'Un. Un. Beaucoup !', 'Une encoche par lune, et on ne se trompe plus.'] },
  pottery: { place: 'shore', doing: 'pétrit de la boue et y creuse un creux', hunch: ['Splotch ! *rit*', 'Mou… puis dur !', 'Au soleil, ça fend. Et près du feu ?'] },
  apprenticeship: { place: 'camp', doing: 'réfléchit à la façon d’apprendre aux plus jeunes', hunch: ['Hé ? *mime*', 'Petit, essayer !', 'On retient mieux ce qu’on a raté soi-même.'] },
  megaliths: { place: 'rock', doing: 'fait rouler une grosse pierre sur des rondins', hunch: ['Hhhan ! *pousse*', 'Rouler ! Grosse !', 'À dix, avec des rondins, elle viendrait.'] },
  storage: { place: 'home', doing: 'creuse un trou au sec et y range des graines', hunch: ['Chut… *cache des graines*', 'Garder. Après.', 'Au sec et en hauteur, les souris n’y viendront pas.'] },
  farming: { place: 'bush', doing: 'enfonce des graines dans la terre et attend', hunch: ['Hop. *recouvre de terre*', 'Dormir, graine.', 'Là où j’avais craché les pépins, ça a poussé !'] },
  chop: { place: 'tree', doing: 'étudie de quel côté tomberait cet arbre', hunch: ['Tac ? *tape le tronc*', 'Tomber… où ?', 'Une entaille en bas, une autre plus haut…'] },
  husbandry: { place: 'field', doing: 'tend une poignée d’herbe à une bête', hunch: ['Bêêê ? *tend la main*', 'Doux. Venir !', 'Elle revient tous les matins, maintenant.'] },
  masonry: { place: 'rock', doing: 'empile des pierres et les regarde tomber', hunch: ['Oh non ! *ramasse*', 'Tomber ! Encore !', 'En quinconce, elles se tiennent les unes les autres.'] },
  tokens: { place: 'home', doing: 'range de petits jetons d’argile par formes', hunch: ['Clic, clic. *trie*', 'Rond, panier. Pointu, bois.', 'Un jeton par panier : plus de disputes !'] },
  temple: { place: 'shrine', doing: 'arpente le sanctuaire et compte ses pas', hunch: ['Oooh… *lève les bras*', 'Haut ! Pour le ciel !', 'Il faudrait qu’on se sente petit en entrant.'] },
  wheel: { place: 'tree', doing: 'fait rouler une rondelle de bois et court derrière', hunch: ['Hiii ! *court après*', 'Rouler ! Partie !', 'Et si on en mettait deux, avec un bâton entre ?'] },
  writing: { place: 'home', doing: 'grave des signes dans l’argile fraîche', hunch: ['Tic, tic. *grave*', 'Signe. Rester.', 'Si je le grave, on le lira même quand je dormirai.'] },
  phonetic: { place: 'home', doing: 'murmure des syllabes et leur cherche un signe', hunch: ['Ba, be, bi… ?', 'Signe… son !', 'Un signe pour un son, pas pour une chose !'] },
  school: { place: 'camp', doing: 'dessine dans le sable une leçon pour les petits', hunch: ['Hé hé ! *appelle*', 'Tous assis. Écouter.', 'Tous ensemble, le matin, à l’ombre du grand arbre.'] },
  alphabet: { place: 'home', doing: 'raye des signes, un par un, pour n’en garder que quelques-uns', hunch: ['Trop ! *efface*', 'Moins. Mieux.', 'Une vingtaine suffit pour tout dire.'] },
};

/** How someone thinks about an undertaking of their own, which the game knows only by its name. */
export const OWN_STUDY: Study = { place: 'camp', doing: 'essaie, rate, recommence', hunch: ['Hin ? *se gratte la tête*', 'Pas encore…', 'Je tiens quelque chose, je le sens.'] };

/** What anyone may mutter while thinking, whatever it is about: a study lasts for a while, and nobody says the same thing all along. */
const MUSINGS: readonly [readonly string[], readonly string[], readonly string[]] = [
  ['Hmm…', 'Hin ? *se gratte la tête*', 'Oh ? *recommence*'],
  ['Pas encore…', 'Presque !', 'Encore. Essayer.', 'Pourquoi ?'],
  [
    'Attends, attends… non.', 'Et dans l’autre sens ?', 'Hier, ça marchait presque.', 'Si j’enlève ce morceau…', 'Une dernière fois, et j’arrête.', 'Ça y est ! … ah non.',
    'C’est tout bête, en fait. Mais quoi ?', 'Il me faudrait trois mains.', 'Chut. Je crois que ça vient.', 'Qui a encore déplacé mes affaires ?', 'Je vois, je vois… je ne vois rien.', 'La nuit porte conseil, il paraît.',
  ],
];

/**
 * Something to mutter while studying: often about what they study, and never what someone else is
 * saying right now. It draws nothing from the world's own chance: a word more or less changes no story.
 */
export function musing(state: GameState, s: Settler, study: Study): string {
  const voice = voiceLevel(state);
  const said = new Set(state.settlers.map((o) => o.say?.text));
  const hunch = study.hunch[voice];
  const from = Math.floor(state.time) + s.id * 7;
  if (from % 5 < 2 && !said.has(hunch)) return hunch;
  const lines = MUSINGS[voice];
  return lines.map((_, i) => lines[(from + i) % lines.length]!).find((line) => !said.has(line)) ?? hunch;
}

// ------------------------------------------------------------------- lines

/** Chatting while cries, then single words, are all they have. */
const SIMPLE: readonly [readonly Script[], readonly Script[]] = [
  [
    ['Hou ?', 'Ha !'],
    ['Oh ! *montre un oiseau*', 'Oooh…'],
    ['Hi hi ! *grimace*', 'Ha ha ha !'],
    ['Mmmh ? *tend une baie*', 'Miam ! ♥'],
    ['*lui touche l’épaule*', '*sourit*'],
    ['Ba ba ba !', 'Ba ? Ba !'],
    ['Grrr ! *mime une bête*', 'Aaah ! *fait semblant de fuir*'],
    ['*montre le ciel*', 'Oooh…', '*reste là*'],
  ],
  [
    ['Toi, bien ?', 'Bien ! Toi ?'],
    ['Ciel gris…', 'Pluie ! Rentrer.'],
    ['Miam ! Beaucoup !', 'Garder un peu ?', 'Un peu.'],
    ['Froid, nuit…', 'Ensemble. Chaud !'],
    ['Oiseau ! Là !', 'Joli… Parti !'],
    ['Moi, fatigue.', 'Asseoir. Là.'],
    ['{x} ? Où ?', 'Là-bas. Bois.'],
    ['Drôle, {x} !', 'Hi hi ! Oui !'],
    ['Demain, loin ?', 'Loin ! Voir !'],
  ],
];

/** What a dialogue may lean on. */
interface Scene {
  state: GameState;
  a: Settler;
  b: Settler;
  x: Settler | null;
  season: SeasonId;
}

interface Topic {
  lines: readonly Script[];
  /** When it makes sense to bring it up. */
  when?: (c: Scene) => boolean;
  weight?: number;
}

const young = (s: Settler): boolean => s.age < ADULT_AGE;
const longing = (c: Scene, dream: Settler['dream']): boolean => c.a.dream === dream || c.b.dream === dream;

const TOPICS: readonly Topic[] = [
  {
    weight: 1.6,
    lines: [
      ['Tu as bien dormi ?', 'Comme une pierre. Et toi ?', 'J’ai rêvé que je volais.'],
      ['Quelle journée !', 'Assieds-toi, on dirait que tu as porté la montagne.'],
      ['Tu fais quoi, demain ?', 'La même chose qu’aujourd’hui. En mieux.'],
      ['Je te cherchais.', 'Me voilà. C’était pourtant une bonne cachette !'],
      ['Tu crois que la mer s’arrête quelque part ?', 'Elle doit bien se reposer, elle aussi.'],
      ['Écoute…', 'Je n’entends rien.', 'Justement. C’est beau, non ?'],
      ['Montre tes mains.', 'Pourquoi ?', 'On dirait une carte du pays.'],
      ['J’ai trouvé un caillou qui te ressemble.', 'Il est beau, au moins ?', 'Il est têtu.'],
      ['Tu te souviens de notre première rencontre ?', 'Tu avais de la terre jusqu’aux oreilles.'],
      ['On devrait installer un banc, ici.', 'On est très bien par terre.', 'Avec un banc, on resterait plus longtemps.'],
      ['Tu chantes, en travaillant ?', 'Moi ? Jamais.', 'Alors les arbres imitent très bien ta voix.'],
      ['J’ai mal au dos.', 'C’est l’âge.', 'C’est le bois. Le bois !'],
      ['Tu sais siffler ?', 'Fffff…', 'Presque !'],
      ['Si tu étais une bête, tu serais laquelle ?', 'Une qui dort l’hiver.'],
      ['Devine ce que j’ai dans la main.', 'Rien ?', 'Tu triches !'],
      ['Tu as de la mousse dans les cheveux.', 'C’est exprès. Ça tient chaud.'],
      ['J’ai croisé un crabe, ce matin.', 'Et alors ?', 'Il m’a laissé passer. Très poli.'],
      ['À quoi tu penses ?', 'À rien.', 'Moi aussi. On pense pareil !'],
      ['On a marché longtemps ?', 'Assez pour avoir faim.', 'J’ai toujours marché assez pour avoir faim.'],
      ['Il y a un oiseau qui me suit.', 'Il croit peut-être que tu es un arbre.'],
      ['Tu crois que les pierres nous écoutent ?', 'Si oui, elles gardent bien les secrets.'],
      ['Ce matin, le soleil est arrivé en retard.', 'C’est toi qui te lèves trop tôt.'],
      ['Garde-moi une place près du feu, ce soir.', 'Je te la chauffe déjà.'],
    ],
  },
  { when: (c) => c.season === 'spring', lines: [['Les arbres sont en fleurs !', 'Ça sent si bon que j’en oublie de travailler.'], ['Tu entends les oiseaux ?', 'Ils parlent de nous, à tous les coups.'], ['J’ai vu un lapereau, ce matin.', 'Où ça ? Où ça ?']] },
  { when: (c) => c.season === 'summer', lines: [['Quelle chaleur…', 'Viens, on met les pieds dans l’eau.'], ['Les jours sont longs.', 'Tant mieux, je n’ai pas fini de te raconter.'], ['Il y a des lucioles, le soir.', 'Ce sont des étoiles qui ont eu envie de descendre.']] },
  { when: (c) => c.season === 'autumn', lines: [['L’hiver approche.', 'On a rentré de quoi tenir ?', 'Un panier de plus, et je dormirai tranquille.'], ['Regarde cette feuille !', 'Elle est plus rouge que le feu.'], ['Il faut ramasser avant les gelées.', 'Je t’aide. À deux, c’est deux fois moins long.']] },
  { when: (c) => c.season === 'winter', lines: [['Tu as les mains gelées !', 'Laisse-les dans les tiennes, alors.'], ['Le printemps va revenir ?', 'Il est toujours revenu.'], ['La neige efface tout.', 'Sauf nos pas. On sait qui va voir qui…'], ['Encore une nuit et j’attrape des glaçons au nez.', 'Viens dormir plus près du feu.']] },
  {
    when: (c) => !!c.x,
    weight: 1.6,
    lines: [
      ['Tu as vu {x}, ce matin ?', 'Oui, avec un de ces sourires !', 'Il se passe quelque chose…'],
      ['{x} travaille trop.', 'Va le lui dire, toi !', 'Moi ? Jamais de la vie.'],
      ['Je crois que {x} prépare une surprise.', 'Chut ! Tu vas tout gâcher.'],
      ['Que ferait-on sans {x} ?', 'Deux fois plus de bêtises.'],
      ['{x} m’a fait rire aux larmes.', 'Raconte !', 'Je ne peux pas, je vais recommencer.'],
    ],
  },
  { when: (c) => c.b.things.some((t) => t.by === c.a.name && t.from === c.a.name), weight: 2, lines: [['Tu l’as gardé, ce que je t’avais offert ?', 'Bien sûr. Je dors avec.'], ['Mon cadeau, il te sert ?', 'À te garder près de moi, oui.']] },
  { when: (c) => c.a.things.some((t) => t.by === c.a.name), lines: [['Regarde ce que j’ai fait de mes mains.', 'C’est toi, ça ? Sans aide ?', 'Avec les doigts, surtout.']] },
  { when: (c) => !!c.b.craft && !young(c.b), weight: 1.4, lines: [['Tu m’apprendras, un jour ?', 'C’est facile : tu rates cent fois, et après, ça vient.'], ['Comment tu fais pour ne jamais te lasser ?', 'Je parle à mes outils. Ils sont de bon conseil.'], ['On dit que personne ne fait ça mieux que toi.', 'Qui, « on » ?', 'Moi.']] },
  { when: (c) => knows(c.state, 'fishing') && c.season !== 'winter', lines: [['Il était grand comme ça !', 'Hier, il était grand comme ci.', 'Il a grandi depuis.'], ['Ça mord, en ce moment ?', 'Surtout les moustiques.']] },
  { when: (c) => knows(c.state, 'cooking'), lines: [['Qu’est-ce qui sent si bon ?', 'Hier soir.', 'Et ce soir ?', 'Pareil, en plus cuit.'], ['Tu as goûté la soupe ?', 'Trois fois. Pour être sûr.']] },
  { when: (c) => knows(c.state, 'farming'), lines: [['Les épis montent.', 'Ils m’arrivent déjà au genou !', 'Parce que tu te baisses.'], ['Tu crois que la terre se fatigue ?', 'Comme nous. Un peu de repos, et elle recommence.']] },
  { when: (c) => knows(c.state, 'husbandry'), lines: [['La chèvre a encore mangé ma ceinture.', 'Elle a bon goût.', 'La ceinture aussi, apparemment.']] },
  { when: (c) => knows(c.state, 'art'), lines: [['C’est quoi, ce que tu as peint ?', 'Un cerf.', 'Ah. Je le tenais à l’envers.']] },
  { when: (c) => knows(c.state, 'storytelling'), lines: [['Elle était vraie, l’histoire d’hier soir ?', 'Tout, sauf la fin, le début et le milieu.']] },
  { when: (c) => knows(c.state, 'writing'), lines: [['Tu as écrit quoi, là ?', '« Ne pas toucher. »', 'Je ne sais pas lire. J’ai touché.']] },
  { when: (c) => c.state.buildings.some((b) => b.progress < 1), lines: [['Ça avance, là-bas !', 'Encore quelques jours, et on aura les pieds au sec.'], ['Il est droit, ce mur ?', 'Il est droit si tu penches la tête.']] },
  { when: (c) => (c.a.partner !== null && c.a.partner !== c.b.id), lines: [['Vous deux, vous faites plaisir à voir.', 'Répète-le plus fort, qu’on t’entende d’ici !']] },
  { when: (c) => longing(c, 'explorer'), lines: [['Un jour, j’irai voir ce qu’il y a derrière.', 'Et tu reviendras ?', 'Pour te raconter, oui.'], ['De là-haut, on voit tout le pays.', 'Et nous, on nous voit ?', 'Tout petits. Mais on nous voit.']] },
  { when: (c) => longing(c, 'singer'), lines: [['La la laaa… ♪', 'Encore ! Je connais le refrain.'], ['J’ai un air dans la tête depuis ce matin.', 'Donne-le-moi, je le garderai un peu. ♪']] },
  { when: (c) => longing(c, 'gardener'), lines: [['J’ai parlé aux pousses, ce matin.', 'Et elles t’ont répondu ?', 'Elles ont grandi. C’est une réponse.']] },
  { when: (c) => longing(c, 'builder'), lines: [['Un jour, je bâtirai plus haut que les arbres.', 'Et si tu tombes ?', 'Tu seras dessous, voilà tout.']] },
  { when: (c) => longing(c, 'sage'), lines: [['Pourquoi l’eau descend toujours ?', 'Parce qu’elle a le temps.', 'Ce n’est pas une réponse. C’est mieux.']] },
  { when: (c) => !!c.state.belief, lines: [['Tu crois qu’on nous regarde, de là-haut ?', 'Ce matin, oui. Il faisait trop beau.'], ['J’ai laissé une fleur au sanctuaire.', 'Pour qui ?', 'Pour dire merci. Je ne sais pas trop à qui.']] },
  { when: (c) => c.state.ancestors.length > 0, weight: 0.8, lines: [['Je pense à ceux qui ne sont plus là.', 'Moi aussi. Surtout quand il fait beau.']] },
  { when: (c) => c.a.elder || c.b.elder, lines: [['De mon temps, on n’avait rien de tout ça.', 'Tu dis ça chaque jour !', 'Et chaque jour, il y en a davantage.'], ['Tu as des cheveux tout blancs.', 'C’est la neige d’il y a longtemps. Elle est restée.']] },
  { when: (c) => young(c.a) && !young(c.b), weight: 5, lines: [['Pourquoi le ciel est bleu ?', 'Demande-lui, il est juste là.'], ['C’est quand, qu’on devient grand ?', 'Quand on ne pose plus la question.'], ['Tu me portes ?', 'Hop ! Tu pèses plus lourd qu’hier.'], ['C’était comment, quand tu avais mon âge ?', 'Pareil. En plus bruyant.']] },
  { when: (c) => young(c.b) && !young(c.a), weight: 5, lines: [['Tu as encore grandi !', 'C’est toi qui rapetisses.'], ['Qu’est-ce que tu caches, là ?', 'Rien ! *referme les mains*', 'Ce « rien » a des pattes…'], ['Tu m’aides ?', 'Oui ! Je porte tout !', 'Commence par celui-là.']] },
  { when: (c) => young(c.a) && young(c.b), weight: 12, lines: [['On joue à la bête ?', 'C’est toi la bête !', 'Non, c’est toi !'], ['J’ai trouvé un ver.', 'Montre !', 'Il s’appelle Grand-Père.'], ['Le dernier au rocher a perdu !', 'Même pas vrai, je suis déjà là-bas !']] },
  { when: (c) => c.state.happening?.kind === 'rainbow', weight: 4, lines: [['Tu as vu, dans le ciel ?', 'Chut. Ne le fais pas fuir.']] },
  { when: (c) => c.state.happening?.kind === 'dry', weight: 3, lines: [['Toujours pas de pluie…', 'Hier, j’ai cru sentir une goutte. C’était mon front.']] },
  { when: (c) => c.state.mourning > c.state.time, weight: 6, lines: [['Ça fait un vide.', 'Viens là.', '…'], ['Je me retourne encore pour lui parler.', 'Moi aussi. On devrait continuer.']] },
  { when: (c) => childrenOf(c.state, c.a).some((o) => o.parents?.includes(c.b.id)), weight: 4, lines: [['Le petit a tes yeux.', 'Et ton appétit, hélas.'], ['Tu te rends compte ? C’est nous qui l’avons fait.', 'C’est encore ce qu’on a fait de mieux.']] },
];

const QUARRELS: ReadonlyArray<{ about: string; lines: ByVoice }> = [
  { about: 'pour une histoire de panier', lines: [[['Hé ! *tire*', 'Grrr ! *tire aussi*']], [['À moi !', 'Non ! Moi !']], [['C’est mon panier !', 'Il était par terre !', 'Par terre, mais à moi !'], ['Tu n’as rien rapporté, aujourd’hui.', 'Et toi, tu comptes les baies des autres ?']]] },
  { about: 'à propos d’un caillou', lines: [[['Hé ! *montre le caillou*', 'Pfff !']], [['Caillou ! À moi !', 'Prends ! Pfff !']], [['Tu as jeté mon caillou ?!', 'C’était un caillou…', 'C’était LE caillou !']]] },
  { about: 'sur la meilleure façon de s’y prendre', lines: [[['Hin ! *refait le geste*', 'Hmpf ! *fait autrement*']], [['Pas comme ça !', 'Si ! Comme ça !']], [['On ne fait pas du tout comme ça.', 'On a toujours fait comme ça !', 'Eh bien, on a toujours eu tort !']]] },
  { about: 'à cause d’un ronflement', lines: [[['Rrrrr ! *imite*', 'Grrr !']], [['Toi, bruit ! Nuit !', 'Moi ? Jamais !']], [['Tu as ronflé toute la nuit.', 'Je dormais, comment veux-tu que je le sache ?', 'Tout le village le sait !']]] },
  { about: 'pour une part de repas', lines: [[['Hé ! Miam ! *montre l’assiette vide*', 'Hi hi…']], [['Ma part !', 'Trop tard.']], [['Tu as fini ma part !', 'Tu avais le dos tourné…', 'Une seconde ! J’ai tourné le dos une seconde !']]] },
  { about: 'pour une place près du feu', lines: [[['Hé ! *pousse un peu*', 'Hmpf ! *pousse aussi*']], [['Là ! Ma place !', 'Assis. Trop tard.']], [['C’est ma place, ici.', 'Elle porte ton nom, peut-être ?', 'Elle porte la forme de mes fesses !']]] },
  { about: 'au sujet d’un outil cassé', lines: [[['Oh ! *montre les morceaux*', '… *regarde ailleurs*']], [['Cassé ! Toi !', 'Pas moi !']], [['Il était entier, hier.', 'Il était fatigué. Il est tombé tout seul.', 'Sur ton pied, peut-être ?']]] },
  { about: 'pour une promesse oubliée', lines: [[['Mmh ! *tape du pied*', 'Hin ?']], [['Toi, dire oui !', 'Moi ? Quand ?']], [['Tu avais promis de m’aider.', 'C’était aujourd’hui ?', 'C’était hier. Et avant-hier.']]] },
  { about: 'pour savoir qui a raison', lines: [[['Hin-hin ! *hoche la tête*', 'Hon-hon ! *secoue la tête*']], [['Moi, vrai !', 'Non ! Moi, vrai !']], [['J’ai raison, et tu le sais.', 'Si tu avais raison, tu crierais moins fort.', 'JE NE CRIE PAS !']]] },
  { about: 'pour un mot de trop', lines: [[['Grrr !', 'Grrr !']], [['Méchant !', 'Toi, méchant !']], [['Répète un peu ?', 'Tu as très bien entendu.', 'Alors je n’ai plus rien à te dire.']]] },
];

const BY_MOOD: Record<Exclude<Mood, 'chat' | 'quarrel'>, ByVoice> = {
  makeup: [
    [['… *tend une baie*', '… *la prend* ♥'], ['Mmh… *baisse les yeux*', 'Oooh. *ouvre les bras*']],
    [['Pardon. Moi, bête.', 'Moi aussi. Ami ?'], ['Fini, fâché ?', 'Fini ! ♥']],
    [
      ['Je ne sais même plus pourquoi on se dispute.', 'Moi non plus. C’était grave ?', 'Très. Viens là.'],
      ['J’ai eu tort.', 'Moi aussi, un peu.', 'Un peu ?', 'Bon. Beaucoup.'],
      ['Tu me manques.', 'Je suis à dix pas.', 'C’est neuf de trop.'],
    ],
  ],
  tender: [
    [['Oh… *rougit*', 'Oh… *rougit aussi*'], ['♥ ?', '♥ !']],
    [['Toi… joli sourire.', 'Toi aussi. ♥'], ['Rester ? Avec moi ?', 'Rester. ♥']],
    [
      ['Tu… enfin… tu as bien travaillé.', 'Tu voulais dire autre chose ?', 'Oui.'],
      ['Je passais par là.', 'C’est la troisième fois, aujourd’hui.', 'C’est un très joli « là ».'],
      ['Tes yeux ont la couleur de l’eau.', 'Laquelle ? Elle change tout le temps.', 'Justement.'],
      ['Je n’arrive pas à dormir.', 'Moi non plus.', 'On n’a qu’à ne pas dormir ensemble.'],
    ],
  ],
  couple: [
    [['Mmmh ♥', '♥']],
    [['Bien, ici. Toi, moi.', 'Bien. ♥']],
    [
      ['Tu te vois vieillir ici ?', 'Avec toi ? Je me vois même râler ici.'],
      ['Regarde, le ciel change de couleur.', 'Pose ta tête là. Il changera encore.'],
      ['Tu es bien, là ?', 'Maintenant ? Oui. Demande-moi encore demain.'],
      ['On n’a rien dit depuis une heure.', 'C’est ce qu’on fait de mieux.'],
    ],
  ],
  think: [
    [['Hin ? *montre, essaie*', 'Oh ! *essaie autrement*']],
    [['Moi, idée !', 'Dire ! Vite !']],
    [
      ['Côté {q}, j’ai essayé autrement.', 'Et alors ?', 'Alors j’ai raté autrement. On avance !'],
      ['Et si, côté {q}, on demandait à {x} ?', 'Bonne idée. À trois, on se trompera moins.'],
      ['J’en rêve la nuit : {q}, encore {q}…', 'Moi aussi. Tu crois que c’est le même rêve ?'],
      ['Regarde ce que j’ai compris hier.', 'Attends, refais-le. Doucement.', 'Tu vois ?', 'Je vois !'],
    ],
  ],
  gift: [
    [['Hé ! *tend les mains*', 'Oooh ! ♥']],
    [['Pour toi !', 'Moi ? Oh ! Merci ! ♥']],
    [
      ['Tiens. C’est pour toi.', 'Pour moi ? Tu l’as fait de tes mains ?', 'Ça se voit tant que ça ?'],
      ['Ferme les yeux et tends les mains.', '…', 'Voilà !', 'Oh ! Je ne le quitterai plus.'],
      ['Ce n’est pas grand-chose…', 'C’est tout, au contraire. ♥'],
    ],
  ],
  care: [
    [['Oooh… *lui touche le front*', 'Mmmh… ♥']],
    [['Boire. Dormir.', 'Merci… ♥']],
    [
      ['Bois ça, c’est chaud.', 'Tu es une vraie braise dans l’hiver.'],
      ['Je reste là jusqu’à ce que tu dormes.', 'Alors je ne vais pas dormir tout de suite.'],
      ['Montre ton front. Oh là là.', 'C’est grave ?', 'C’est chaud. Moi, je m’inquiète pour rien.'],
    ],
  ],
};

export type Mood = 'chat' | 'quarrel' | 'makeup' | 'tender' | 'couple' | 'think' | 'gift' | 'care';

function fill(line: string, words: Record<string, string>): string {
  return line.replace(/\{([a-z])\}/g, (_, key: string) => words[key] ?? '');
}

/** What these two say to each other, line by line, and what a quarrel was about. `subject` is what they are looking for, if anything. */
export function dialogue(state: GameState, a: Settler, b: Settler, mood: Mood, subject = ''): { lines: string[]; about: string } {
  const voice = voiceLevel(state);
  const others = state.settlers.filter((s) => s !== a && s !== b);
  const x = others.length ? pick(state, others) : null;
  let about = '';
  let pool: readonly Script[];
  if (mood === 'quarrel') {
    const quarrel = pick(state, QUARRELS);
    about = quarrel.about;
    pool = quarrel.lines[voice];
  } else if (mood !== 'chat') pool = BY_MOOD[mood][voice];
  else if (voice < 2) pool = SIMPLE[voice as 0 | 1];
  else {
    const scene: Scene = { state, a, b, x, season: seasonOf(state) };
    const open = TOPICS.filter((t) => !t.when || t.when(scene));
    let roll = rand(state) * open.reduce((n, t) => n + (t.weight ?? 1), 0);
    pool = (open.find((t) => (roll -= t.weight ?? 1) < 0) ?? (open[0] as Topic)).lines;
  }
  // Without a third person or a subject, the lines that need one are left out.
  const usable = pool.filter((script) => script.every((l) => (x || !l.includes('{x}')) && (subject || !l.includes('{q}'))));
  const script = usable.length ? pick(state, usable) : ['…', '…'];
  const words = { a: a.name, b: b.name, x: x?.name ?? '', q: subject };
  return { lines: script.map((l) => fill(l, words)), about };
}

// ------------------------------------------------------- evenings by the fire

const TALES: ByVoice = [
  [
    ['Hou… *ouvre de grands yeux*', 'GRAOU ! *bondit*', 'Hi hi hi !'],
    ['*montre la lune, puis chacun d’eux*', 'Oooh…'],
  ],
  [
    ['Avant… nuit. Noir. Froid.', 'Puis… chaud ! Lumière !', 'Nous, ensemble !'],
    ['Grande bête ! Grandes dents !', 'Moi, courir ! Vite !', 'Bête… mangé ma chaussure !'],
  ],
  [
    ['On raconte qu’une baleine dort sous nos pieds.', 'Quand elle se retourne, la terre tremble.', 'Alors, ce soir, parlons doucement…'],
    ['Autrefois, la lune et la mer étaient mariées.', 'La lune est partie trop haut.', 'Depuis, la mer essaie de la rejoindre, deux fois par jour.'],
    ['C’est l’histoire d’un renard qui voulait une ombre plus grande.', 'Il a attendu le soir, et il l’a eue.', 'Puis la nuit la lui a reprise. Il en rit encore.'],
    ['Savez-vous pourquoi les arbres ne parlent plus ?', 'Parce qu’on ne les a pas laissés finir leur phrase.', 'Demain, posez la main sur l’écorce, et attendez.'],
    ['Il y avait une étoile qui avait peur du noir.', 'Toutes les autres se sont serrées autour d’elle.', 'C’est depuis ce temps-là qu’elles forment des dessins.'],
    ['Un jour, une tortue a parié d’arriver avant la pluie.', 'Elle a marché tout l’été, sans s’arrêter.', 'La pluie est arrivée en même temps qu’elle. On n’a jamais su qui avait gagné.'],
    ['Le premier feu n’a pas été allumé, on l’a apprivoisé.', 'Il mordait. On lui a donné du bois, un peu chaque jour.', 'Et depuis, s’il s’éteint, c’est qu’on l’a oublié.'],
    ['Il était une fois un caillou qui voulait voir la mer.', 'Il a attendu mille ans qu’un enfant lui donne un coup de pied.', 'Alors, demain, soyez gentils avec les cailloux.'],
    ['Le vent, autrefois, avait une maison.', 'Il l’a tant fait claquer qu’elle s’est envolée.', 'Quand il siffle, c’est qu’il la cherche encore.'],
    ['Une nuit, l’ours a mangé la moitié de la lune.', 'Il a eu si mal au ventre qu’il a dormi tout l’hiver.', 'La lune a repoussé, et lui recommence chaque année.'],
    ['Écoutez… Vous entendez ce craquement ?', 'C’est le bois qui se souvient du temps où il était un arbre.', 'Il raconte des histoires de nids. Moi, je ne fais que traduire.'],
    ['Au fond de la forêt vit une bête que personne n’a vue.', 'Elle laisse des traces en forme de cœur.', 'Certains disent que c’est un cerf qui marche sur deux pattes. Moi, je préfère ne pas savoir.'],
    ['Un pêcheur a pris un jour un poisson qui parlait.', 'Le poisson a promis trois vœux. Le pêcheur a demandé du sel.', 'Il était très bon, à ce qu’il paraît.'],
    ['Avant nous, tout ici appartenait aux oiseaux.', 'Ils tenaient conseil sur le grand rocher, tous les matins.', 'C’est toujours le cas : ils discutent encore pour savoir s’ils nous gardent.'],
    ['On dit que chaque flocon porte le prénom de quelqu’un.', 'Le premier qui se pose sur ta main, c’est le tien.', 'S’il fond, c’est qu’il est arrivé.'],
  ],
];

const SONGS: ByVoice = [
  [['Hou, hou-hou… ♪', 'Hou-hou, houuu… ♪']],
  [['Feu, feu, joli feu… ♪', 'Danse, danse, avec nous… ♪']],
  [
    ['Le vent s’en va, le vent revient… ♪', 'Et moi je reste avec les miens… ♪', 'La la la, avec les miens… ♪'],
    ['Petite flamme, garde la nuit… ♪', 'Garde ceux que j’aime endormis… ♪'],
    ['Un pas dans l’eau, un pas sur terre… ♪', 'Et le troisième vers la lumière… ♪'],
    ['J’avais un panier, il était percé… ♪', 'Toutes mes baies s’y sont sauvées… ♪', 'Et moi je cours, et moi je cours derrière ! ♪'],
    ['Dors, petite île, dors sur l’eau… ♪', 'La lune t’a mis son manteau… ♪'],
    ['Qui a volé la peau de l’ours ? ♪', 'C’est pas moi ! ♪', 'Qui a couru, couru, couru ? ♪', 'Ah… ça, c’est moi ! ♪'],
    ['Pierre sur pierre, main dans la main… ♪', 'Ce qu’on commence tiendra demain… ♪'],
  ],
];

export interface Tale {
  lines: string[];
  /** What it was about, as it follows « raconte »: « la première récolte ». */
  about: string;
}

/** Their own past, as someone tells it by the fire once they can talk: only things that really happened here. */
function history(state: GameState, teller: Settler): Tale[] {
  const out: Tale[] = [];
  const add = (about: string, ...lines: string[]): void => void out.push({ about, lines });
  for (const dead of state.ancestors.slice(-4)) {
    if (dead.name === teller.name) continue;
    add(`des souvenirs ${of(dead.name)}`, `Ce soir, je voudrais parler ${of(dead.name)}.`, 'Le premier rire du matin, c’était toujours le sien.', 'Tant qu’on en parle, la place n’est pas vide.');
  }
  for (const [id, first] of Object.entries(state.firsts) as Array<[ThingId, { by: string; time: number }]>) {
    if (state.time - first.time < 3 * DAY_LENGTH || rand(state) < 0.5) continue;
    add(`comment ${first.by} a fait ${THINGS[id].name}`, `Vous vous rappelez ? ${THINGS[id].name.replace(/^./, (c) => c.toUpperCase())}, et personne n’en avait jamais vu.`, `${first.by} n’en avait pas dormi de la nuit !`, 'Et le lendemain, tout le monde en voulait.');
  }
  if (knows(state, 'fire')) add('le temps d’avant le feu', 'Avant le feu, on dormait serrés comme des galets.', 'Et puis une étincelle, une toute petite…', '… et la nuit a reculé d’un pas. Elle n’est jamais revenue.');
  if (knows(state, 'shelter')) add('le premier toit', 'Le premier toit fuyait de partout.', 'On avait plus d’eau dedans que dehors !', 'Mais c’était chez nous.');
  if (knows(state, 'farming')) add('la première récolte', 'Enterrer de quoi manger ! On se croyait fous.', 'Et la terre nous a tout rendu. Au centuple.');
  if (state.doom.toll.hunger) add('la saison de la faim', 'Il y a eu un temps où les paniers étaient vides.', 'On s’est partagé une baie à trois.', 'C’est pour ça qu’on garde toujours un panier de plus.');
  if (state.doom.toll.war) add('la nuit des pillards', 'Ils sont venus à l’aube, avec des cris.', 'On a eu peur. Et puis on s’est tenu la main.', 'Ils ont pris les paniers. Pas ça.');
  const years = yearNumber(state) - 1;
  if (years > 0) add('leurs premiers jours', `Voilà ${years > 1 ? `${years} ans` : 'un an'} que tout a commencé.`, 'On ne savait rien. Absolument rien.', 'Regardez-nous, maintenant.');
  const far = state.realm.settlements[state.realm.settlements.length - 1];
  if (state.town) add(`le départ ${of(homeName(state))}`, 'On est partis un matin, sans oser se retourner.', 'Ceux qui sont restés voient les mêmes étoiles que nous.', `À ${homeName(state)}, ce soir, quelqu’un parle peut-être de nous.`);
  else if (far) add(`le départ pour ${far.name}`, 'Ceux qui sont partis voient les mêmes étoiles que nous.', `À ${far.name}, ce soir, quelqu’un raconte peut-être notre histoire.`);
  const last = state.known[state.known.length - 1];
  if (last && state.known.length > 6) add('tout ce qu’ils ont appris', 'Quand j’y pense… on ne savait même pas cueillir une baie.', `Et maintenant : ${skillName(state, last).toLowerCase()} !`, 'Je me demande ce que les petits sauront, un jour.');
  return out;
}

/** Something to tell, or to sing, by the fire tonight: their own past more often than not, or an old tale. */
export function eveningTale(state: GameState, teller: Settler, song: boolean): Tale {
  const voice = voiceLevel(state);
  if (song) return { lines: [...pick(state, SONGS[voice])], about: 'une chanson' };
  const past = voice === 2 ? history(state, teller) : [];
  if (past.length && rand(state) < 0.65) return pick(state, past);
  return { lines: [...pick(state, TALES[voice])], about: 'une très vieille histoire' };
}

/** What the others let out while they listen, and while they dance. */
export const LISTENING: readonly [readonly string[], readonly string[], readonly string[]] = [
  ['Oooh…', 'Hin !', 'Hi hi !'],
  ['Encore !', 'Oh ! Vrai ?', 'Peur !'],
  ['Encore une !', 'Et après ?', 'Je m’en souviens !', 'C’est vrai, ça ?', 'Raconte la fin !'],
];
export const DANCING: readonly [readonly string[], readonly string[], readonly string[]] = [
  ['Hou ! Hou !', 'Hé !'],
  ['Danse ! Danse !', 'Hop ! Hop !'],
  ['Allez, tout le monde !', 'Plus vite !', 'Tourne ! ♪', 'Mes pieds ! Attention à mes pieds !'],
];
