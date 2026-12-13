# Petit Peuple

Un jeu de civilisation isométrique, mignon et de plus en plus *idle*. Deux petits êtres ouvrent
les yeux sans rien savoir : tu es leur créateur, tu leur parles, tu leur apprends à cueillir, à
faire du feu, à bâtir. Ils découvrent ensuite des choses seuls, et reviennent prier quand ils
sont bloqués. Leur esprit est un LLM détecté sur ta machine.

![Le village en hiver](docs/hiver.png)

## Télécharger (Windows)

La [dernière version](https://github.com/Wifsimster/petit-peuple/releases/latest) fournit un
installeur : télécharge `PetitPeuple-x64.msi`, double-clique dessus, puis lance « Petit Peuple »
depuis le Bureau ou le menu Démarrer. Rien d'autre à installer ; il se désinstalle depuis les
paramètres de Windows. Une version portable sans installation existe aussi
(`PetitPeuple-win-x64.zip`). Rien n'est signé : Windows peut afficher un avertissement.

Chaque push sur `main` passe les tests, construit les paquets et l'installeur MSI, les essaie sur une vraie
machine Windows (installation, lancement, désinstallation), puis publie une version avec semantic-release si les commits le demandent
(`feat:` pour une nouveauté, `fix:` pour une correction, selon les
[Conventional Commits](https://www.conventionalcommits.org/fr/)).

## Lancer

```sh
pnpm install
pnpm start      # construit le jeu, le sert avec son relais LLM et ouvre le navigateur
pnpm dev        # développement, http://localhost:5173
pnpm test       # simulation, couche LLM (faux serveur local), son, rythme
pnpm pacing     # frise mesurée d'une partie, par profil de joueur
```

`pnpm start` sert le jeu sur http://localhost:4173/ (port suivant s'il est pris ; `PORT=5000`
pour en choisir un, `NO_OPEN=1` pour ne pas ouvrir le navigateur). Le serveur n'écoute que sur
cette machine et refuse toute requête venue d'un autre nom d'hôte ou d'un autre site : le relais
utilise tes abonnements et ne doit jamais être joignable depuis le réseau. Seul Node 24 est
nécessaire, sans aucune dépendance à l'exécution.

## L'écran d'accueil

Tout le paramétrage se fait au lancement, jamais pendant la partie. Le bouton « ☰ Accueil » y
ramène.

![L'écran d'accueil](docs/accueil.png)

- **L'esprit de ton peuple** : le jeu repère les abonnements déjà connectés sur la machine et
  s'en sert tels quels, sans clé d'API : Claude Code (Claude Pro/Max), Codex (ChatGPT) et GitHub
  Copilot CLI. Les identifiants ne sont jamais lus : le serveur du jeu lance l'outil en
  sous-processus, outils désactivés, dans un dossier temporaire (`server/cli-agents.ts`). Les
  serveurs locaux sont reconnus aussi (Ollama, LM Studio, llama.cpp, Jan, KoboldCpp,
  text-generation-webui, GPT4All, vLLM) ; ailleurs que sur un port habituel :
  `LLM_URL=http://hôte:port pnpm start`.
- **Modèle et effort gérés par le jeu** : tu choisis le fournisseur, jamais le modèle. L'âge de
  la civilisation décide du modèle (du plus léger au plus lourd), de l'effort de réflexion et de
  la longueur des réponses.
- **Consommation** : compte détecté, ce que le jeu a consommé aujourd'hui et depuis le début
  (messages, jetons, valeur au tarif à l'usage quand l'outil la donne), et une **limite par
  jour**. La limite atteinte, le peuple suit son instinct jusqu'au lendemain. Seule la part du
  jeu est comptée : le quota restant d'un abonnement n'est pas lisible depuis son outil.
- **Bavardage** (Discret / Normal / Bavard) : combien les colons parlent d'eux-mêmes. Leurs
  répliques spontanées sont demandées par lots (une requête pour plusieurs colons), ce qui coûte
  près de trois fois moins par réplique. Quand c'est toi qui parles, ils répondent toujours.
- **Son** : volume et sourdine.
- **Sans LLM**, ou s'il tombe en cours de partie, le jeu continue « à l'instinct » (mots-clés,
  listes du jeu) et se reconnecte seul.

Le LLM ne décide jamais des règles : il comprend ta phrase, parle pour les colons, nomme et
imagine ; le jeu vérifie prérequis, coûts et effets, toujours pris dans des listes fermées.

## Une progression calée sur l'archéologie

Jusqu'à l'écriture, l'ordre des savoirs suit ce que l'on sait des premiers âges. Chaque carte
porte sa période, sa date, le fait qui la fonde et un lien vers sa source
(`src/sim/catalog.ts`, `src/sim/sources.ts`). Les 32 fiches ont été recoupées en ligne ; ce qui
reste débattu est dit comme tel.

| Période | Savoirs |
| --- | --- |
| Paléolithique inférieur | cueillette, bois, pierres, pierre taillée (Gona, Nyayanga), montrer le geste, protolangage, feu, cuisson, abris |
| Paléolithique moyen | langage articulé (os hyoïde de Kebara 2), pêche, symboles (Bizmoune, Blombos), récits, rites et sépultures (Qafzeh, Skhul, Tinshemet) |
| Paléolithique supérieur | art pariétal (Sulawesi, Chauvet), couture, entailles de comptage (Ishango), poterie, apprentis et maîtres (Étiolles) |
| Néolithique | sanctuaire de pierre (Göbekli Tepe), greniers (Dhra'), agriculture, hache polie, élevage, brique crue (Jéricho), jetons de compte, temple (Eridu) |
| Âge du bronze | roue, écriture (Uruk, Abydos), rébus phonétique, maison des tablettes (Nippur), alphabet (proto-sinaïtique) |

Trois axes traversent ces âges :

- **Le langage et les signes** : avant le protolangage, les colons ne s'expriment que par cris et
  gestes ; puis par mots isolés ; les phrases n'arrivent qu'avec le langage articulé. La règle
  vaut aussi pour le LLM. Viennent ensuite symboles, comptage, jetons, écriture, rébus, alphabet.
- **L'enseignement** : montrer le geste, apprentis auprès des maîtres (les enfants grandissent
  plus vite), puis l'école des scribes.
- **La religion** : rites et sépultures, sanctuaire de pierre, temple. Le lieu sacré se
  transforme à chaque étape.

Limites connues de cet ordre : la liste est une suite simple, alors que certains faits se
chevauchent (Göbekli Tepe, les greniers de Dhra' et les débuts de l'agriculture sont
contemporains ; la poterie précède l'agriculture en Asie orientale mais la suit au Proche-Orient ;
les peintures de Sulawesi sont plus anciennes que la période où la carte « art » est rangée).

## Boucle de jeu

1. Les colons ont faim, froid, ou plus d'idées : une **prière** apparaît.
2. Tu leur **parles** (texte libre) ou tu utilises le panneau : un savoir coûte de
   l'inspiration ✨, qui remonte avec le temps, la population et l'humeur. Le premier câlin du
   jour à chaque colon en donne aussi.
3. Les **révélations** (cueillette, pierre taillée, feu, agriculture, roue, écriture) ne viennent
   que de toi ; le reste, ils finissent par le trouver seuls.
4. La population plafonne tant qu'il manque une révélation (4 sans feu, 10 sans agriculture,
   24 sans écriture).
5. Le monde continue onglet fermé (rattrapage jusqu'à 2 h, sans malheur ni départ pendant ton
   absence).

**Rythme mesuré** (`pnpm pacing`, robots sur plusieurs graines) : un joueur attentif atteint le
feu vers 6 min, le langage articulé vers 15, le sanctuaire vers 27, l'agriculture vers 50 et
l'écriture vers 103 ; un joueur occasionnel vers 147 ; quelqu'un qui n'enseigne que les
révélations vers 180. Le nombre d'actions nécessaires par tranche de dix minutes baisse au fil
de la partie. Un vrai joueur sera plus lent que le robot.

## Des colons qui sont quelqu'un

Chaque colon a un **caractère** (huit, chacun avec un petit effet), un **métier** qui émerge de
ce qu'il fait vraiment, une **famille** et une **mémoire** courte de ce qui compte pour lui : ce
que tu lui as dit, un câlin, la naissance d'un enfant. Le LLM reçoit ce portrait quand il parle
pour lui. Un clic sur un colon le câline et ouvre sa fiche.

![La fiche d'un colon](docs/colon.png)

## Un monde qui résiste, doucement

- **Saisons** : trois jours chacune. L'hiver, plus rien ne pousse et le rivage gèle : on vit sur
  les réserves, d'où l'intérêt des greniers, de la poterie et du comptage.
- **Aléas** rares et bornés, chacun avec sa prière et son remède : sécheresse, gel, orage qui
  abîme un bâtiment, rhume ; et des bonheurs : banc de poissons, abondance, arc-en-ciel.
- **Anciens** : cheveux blancs, plus lents, ils racontent, ce qui nourrit les idées et fait
  grandir les enfants. Une fois les rites connus, un ancien peut « rejoindre les ancêtres »,
  rarement et sous de nombreuses gardes ; une pierre fleurie garde son souvenir près du
  sanctuaire. Personne ne meurt de faim, de froid, de maladie ni d'un orage.

## Le sanctuaire : converser, souffler des idées

Avec les rites, le village dresse un lieu sacré et **nomme lui-même sa croyance**. Le sanctuaire
ouvre une interface dédiée, par le bouton en haut à droite ou en cliquant sur la pierre :

- un **salon de discussion** avec la voix du sanctuaire, qui garde le fil ; les prières s'y
  affichent, et les colons t'y adressent la parole ;
- la **voix** : micro (reconnaissance vocale du navigateur) et lecture à voix haute ;
- le bouton **💡 Idée** : ce que tu suggères hors catalogue (une coutume, une règle, une fête)
  part d'un seul colon et se propage de bouche à oreille, plus vite le soir autour du feu.
  Adoptée par tout le village, l'idée devient une coutume ;
- la **chronique** : dès qu'ils écrivent, ils tiennent leurs annales, réécrites dans leur voix
  par le LLM quand il y en a un.

![Le sanctuaire](docs/sanctuaire.png)
![La chronique](docs/chronique.png)

**Le peuple se nomme lui-même**, puis se renomme à chaque grande étape : premiers mots, langage
articulé, agriculture, écriture.

## Après l'écriture, le LLM prend la main

Le catalogue historique épuisé, le peuple choisit lui-même sa voie. Une direction peut être une
invention, une coutume, un **bâtiment** qu'ils construisent vraiment (neuf formes dessinées :
tour, marché, forge, grande salle, bibliothèque, puits, ponton, statue, jardin), ou la fondation
d'un **village-fille** ailleurs sur l'île, qui commerce ensuite par caravane ou par barque. Noms
et descriptions sont libres ; forme, spécialité et effet viennent de listes fermées. Sans LLM,
le jeu suit ses propres listes.

![Le village-fille et sa caravane](docs/village-fille.png)

## Architecture

| Dossier | Rôle |
| --- | --- |
| `src/sim/` | Simulation pure et déterministe (aucun DOM) : monde, colons (`people.ts`), saisons et aléas (`seasons.ts`, `life.ts`), histoire après l'écriture (`history.ts`), sauvegarde. Tout l'état est un objet JSON. |
| `src/sim/catalog.ts` | Savoirs et outils, en données, avec dates, faits et coûts. |
| `src/llm/` | Détection, client, esprit (`Mind`), répliques par lots (`chatter.ts`), chronique (`scribe.ts`), consommation (`usage.ts`). |
| `server/` | Relais LLM (`relay.ts`), outils en ligne de commande (`cli-agents.ts`), serveur autonome (`standalone.ts`). |
| `src/render/` | Rendu isométrique Canvas 2D, entièrement dessiné en code. |
| `src/audio/` | Son entièrement synthétisé (Web Audio) : ambiance, musique générative, bruitages, babil. |
| `src/ui/` | Interface DOM autour du canvas. |
| `scripts/pacing.ts` | Mesure du rythme par profils de joueur. |

TypeScript strict, Vite, Vitest. Aucun fichier d'image ni de son.

## Sources

Chaque fiche du jeu renvoie à sa source (`src/sim/sources.ts`). Parmi les principales :

- [Qafzeh: Oldest Intentional Burial](https://humanorigins.si.edu/evidence/behavior/qafzeh-oldest-intentional-burial) (Smithsonian) ;
- [Morgan et al., 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4338549), *Nature Communications*, sur l'enseignement de la taille de la pierre ;
- [Wiessner, 2014](https://pmc.ncbi.nlm.nih.gov/articles/PMC4191796), sur les récits au coin du feu ;
- [Étiolles, un long apprentissage](https://archeologie.culture.gouv.fr/etiolles/en/long-apprenticeship) (ministère de la Culture) ;
- [Göbekli Tepe](https://dainst.org/en/research/projects/noslug/5746) (Institut archéologique allemand) ;
- [Zeder, 2008](https://pmc.ncbi.nlm.nih.gov/articles/PMC2575338), sur la domestication ;
- [Jetons et écriture](https://sites.utexas.edu/dsb/tokens/tokens-and-writing-the-cognitive-development/) (D. Schmandt-Besserat) ;
- [The Origins of Writing](https://www.metmuseum.org/essays/the-origins-of-writing) (Metropolitan Museum).

Quelques points n'ont pas pu être confirmés à la source et sont formulés prudemment dans les
fiches : l'âge de Kebara 2, les détails des maisons de Jéricho, les harpons de Katanda.
