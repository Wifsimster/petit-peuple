<img src="public/logo.svg" alt="" width="96" align="right" />

# Petit Peuple

Un jeu de civilisation isométrique, mignon et de plus en plus *idle*. Deux petits êtres ouvrent
les yeux sans rien savoir : tu es leur créateur, tu leur parles, tu leur apprends à cueillir, à
faire du feu, à bâtir. Ils découvrent ensuite des choses seuls, et reviennent prier quand ils
sont bloqués. Leur esprit est un LLM détecté sur ta machine.

![Le village en hiver](docs/hiver.png)

## Télécharger (Windows)

**[Télécharger l'installeur Windows](https://github.com/Wifsimster/petit-peuple/releases/latest/download/PetitPeuple-x64.msi)**
(`PetitPeuple-x64.msi`, pour presque tous les PC : processeur Intel ou AMD). Les fichiers `arm64` de la
[page des versions](https://github.com/Wifsimster/petit-peuple/releases/latest) ne concernent que les PC à
processeur Snapdragon : sur un autre PC, Windows les refuse (« pas pris en charge par ce type de
processeur »). Double-clique sur l'installeur, puis lance « Petit Peuple »
depuis le Bureau ou le menu Démarrer. Rien d'autre à installer ; il se désinstalle depuis les
paramètres de Windows. Une version portable sans installation existe aussi
(`PetitPeuple-win-x64.zip`). Rien n'est signé : Windows peut afficher un avertissement.

**Mise à jour automatique.** À chaque lancement, le jeu demande à GitHub quelle est la dernière
version. S'il en existe une plus récente, il la télécharge, vérifie son empreinte SHA-256 publiée
par GitHub, l'installe et se relance tout seul. La version installée par le MSI demande alors les
droits administrateur ; la version portable se remplace sans rien demander. Sans réseau, ou si
l'installation est refusée, le jeu démarre tel qu'il est et ne réessaie pas cette version de
lui-même. Pour s'en passer : variable d'environnement `NO_UPDATE=1`. Le village enregistré n'est
jamais touché.

Chaque push sur `main` passe les tests, construit les paquets et l'installeur MSI, les essaie sur une vraie
machine Windows (installation, lancement, désinstallation), puis publie une version avec semantic-release si les commits le demandent
(`feat:` pour une nouveauté, `fix:` pour une correction, selon les
[Conventional Commits](https://www.conventionalcommits.org/fr/)).

## Menu, introduction et visite guidée

Le jeu s'ouvre sur un menu : **Continuer**, **Nouvelle partie**, **Charger une partie**, **Paramètres**
(esprit du peuple, abonnement et consommation, limite, bavardage, son), **Comment jouer** et **Quitter**.
Une nouvelle partie commence par une introduction en quatre points, puis, si on le souhaite, par une
visite guidée de l'écran en onze étapes (flèches du clavier, Échap pour passer). Les deux se rouvrent
depuis « Comment jouer ».

Le logo est dessiné dans `public/logo.svg` ; `pnpm icons` en tire le favicon, l'icône Windows des
raccourcis (`favicon.ico`, 16 à 256 px) et les PNG.

## Sauvegardes

Les parties sont enregistrées **sur l'ordinateur**, par le petit serveur du jeu, et non plus seulement
dans le navigateur : `%APPDATA%\PetitPeuple\saves` sous Windows, `~/.local/share/petit-peuple/saves`
sous Linux, `~/Library/Application Support/PetitPeuple/saves` sous macOS.

- **Reprise** : la partie en cours est écrite toutes les 5 secondes, et quand l'onglet est masqué ou
  fermé. Au lancement, le jeu reprend la plus récente, même depuis un autre navigateur.
- **Automatiques** : trois sauvegardes tournantes par monde, une toutes les 5 minutes, pour revenir
  en arrière.
- **Manuelles** : bouton 💾 ou `Ctrl+S`, avec un nom ; elles restent jusqu'à ce qu'on les supprime.
- **Enregistrer et quitter** : écrit la partie, attend la confirmation du disque, puis arrête le jeu.
- **Export / import** d'une partie dans un fichier, pour la copier sur une autre machine.

Chaque écriture passe par un fichier temporaire vidé sur le disque puis renommé : une coupure laisse
l'ancienne sauvegarde ou la nouvelle, jamais un mélange. La version précédente est gardée en secours
(`.bak`), chaque fichier porte l'empreinte de son contenu, et un fichier abîmé est remplacé par son
secours à la lecture. Une partie supprimée passe d'abord par une corbeille (les 10 dernières). Les
réglages (esprit choisi, suivi de consommation, son) suivent le même chemin. Le stockage du navigateur
reste en filet de sécurité.

## Lancer

```sh
pnpm install
pnpm start      # construit le jeu, le sert avec son relais LLM et ouvre le navigateur
pnpm dev        # développement, http://localhost:5173
pnpm test       # simulation, couche LLM (faux serveur local), son, rythme
pnpm pacing     # frise mesurée d'une partie, par profil de joueur
pnpm pacing:long  # le long jeu : heures simulées pour atteindre chaque rang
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
d'un **village-fille** : le départ de quelques **pionniers**. Noms et descriptions sont libres ;
forme, spécialité et effet viennent de listes fermées. Sans LLM, le jeu suit ses propres listes.

![Le village-fille et sa caravane](docs/village-fille.png)

## Une civilisation complète, sur huit axes

Religion, politique, démographie, techniques, sciences, économie, arts et lettres, société et droit :
chaque axe a sa colonne vertébrale historique de douze étapes, de la préhistoire à aujourd'hui
(`src/sim/axes.ts`, 96 étapes datées et sourcées, où les désaccords entre spécialistes sont dits).

- **Jusqu'à l'écriture**, un axe avance avec les savoirs acquis : rites → sanctuaires de pierre → temples
  pour la religion, bandes → villages → chefferies → cités-États → royaumes pour la politique…
- **Après l'écriture**, le peuple mène : chaque invention, coutume ou édifice qu'il entreprend appartient
  à un axe (choisi par le LLM dans une liste fermée) et le fait avancer d'un pas, sous le nom qu'il lui a
  donné. L'étape historique du même rang reste affichée en écho : « dans notre histoire, à ce point :
  Monnaie frappée (VIIe s. av. J.-C.) ».
- **Sans LLM**, le peuple suit la colonne historique, en commençant par l'axe le plus en retard.
- **Le créateur** peut encourager un axe (20 ✨) : la prochaine entreprise ira de ce côté.
- **Un axe négligé** (quatre pas de retard) inquiète le peuple, qui le dit au journal et au sanctuaire.

Le panneau 🌍 « Civilisation » montre les huit axes, la route parcourue et la preuve de chaque étape.
Religions et régimes y sont décrits comme des institutions et des pratiques, sans classement.

## Du campement à la mégalopole

Les colons que l'on voit sont un **échantillon** : tant que le lieu est petit, ils sont tout le
monde ; dès qu'ils écrivent, une population bien plus nombreuse grandit derrière eux (jusqu'à
quarante visages à l'écran, des millions d'habitants dans le compteur). Elle croît au rythme de ce
que le village visible réussit vraiment : réserves, place pour les garder, humeur, toits, santé,
saison, et tout ce qu'ils ont inventé pour mieux manger, garder et travailler. Les malheurs la
ralentissent, jamais ils ne la font reculer.

Le foyer gravit une **échelle de neuf rangs** (`src/sim/ranks.ts`). Chaque rang demande une
population *et* quelque chose qui existe déjà dans le jeu ; arrivé au seuil sans l'avoir, le
peuple plafonne, le dit dans une prière, et son conseil finit par décider seul de bâtir ce qui
manque. Le village s'étoffe à l'écran à chaque marche (sentiers, rues pavées et enceinte, maisons
à étages, ligne de toits à l'horizon) et le peuple se renomme.

| Rang | Seuil | Il faut aussi | Ce que dit la fiche (source vérifiée en ligne) |
| --- | --- | --- | --- |
| ⛺ campement | — | — | bandes de chasseurs-cueilleurs : 28 adultes en moyenne sur 32 sociétés ([Hill et al. 2011](https://carta.anthropogeny.org/node/311043)) |
| 🔥 tribu | 6 | le feu | le « nombre de Dunbar » (150), hypothèse débattue ([Lindenfors et al. 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8103230/)) |
| 🛖 hameau | 10 | les abris | hameaux natoufiens d'Eynan, 50 à 80 personnes ([Bar-Yosef 1986](http://nrs.harvard.edu/urn-3:HUL.InstRepos:12211567)) |
| 🏡 village | 16 | agriculture, greniers | Çatalhöyük : 2 800 à 10 000 habitants, ou 600 à 800 selon une étude de 2024 ([Archaeology Magazine](https://archaeology.org/news/2024/05/21/240522-turkey-catalhoeyuek-population/)) |
| 🧺 bourg | 150 | écriture, un marché | Tell Brak, 50 ha, 5 500 à 8 250 habitants ([Oates et al. 2007](http://nrs.harvard.edu/urn-3:HUL.InstRepos:4269009), [McMahon 2020](https://link.springer.com/article/10.1007/s10814-019-09136-7)) |
| 🏘️ ville | 2 500 | un puits, 2 villages-filles | le mur et la tour de Jéricho, vers 8000 av. J.-C. ([Bar-Yosef 1986](http://nrs.harvard.edu/urn-3:HUL.InstRepos:12211567)) |
| 🏛️ cité | 40 000 | une grande halle, 4 filles dont un bourg | Uruk, 250 ha, quelque 50 000 habitants ([McMahon 2020](https://link.springer.com/article/10.1007/s10814-019-09136-7), [LWL-Museum](https://www.lwl.org/uruk/start_html/html/3xx/uruk-ausstellung/die-ausstellung/stadt-und-buerokratie-lang=en.html)) |
| 🌆 métropole | 1 000 000 | une maison des écrits, 7 filles dont 2 villes | la « cité-mère » ; Rome, un million ou 450 000 ([Storey 1997](https://doi.org/10.1017/S0003598X00085859)) ; Chang'an ([Univ. of Washington](https://depts.washington.edu/silkroad/exhibit/tang/essay2.html)) |
| 🌃 mégalopole | 20 000 000 | 10 filles dont 3 cités | Gottmann, 1961 : 37 millions d'habitants du New Hampshire à la Virginie ([EBSCO](https://www.ebsco.com/research-starters/social-sciences-and-humanities/megalopolis)) |

Le jeu est une miniature (deux êtres fondent une civilisation) : les premiers seuils le sont
aussi, et chaque fiche donne les vrais chiffres avec leur incertitude.

### Les pionniers et la carte du monde

Au-delà de l'île, un monde tiré de la graine : une trentaine de sites (côte, vallée du fleuve,
plaine, forêt, collines, île), chacun avec sa fertilité, sa spécialité et le rang qu'il peut
porter. Quand un foyer se sent à l'étroit pour son rang et qu'il en a les moyens, des **pionniers**
se préparent : ils prennent des provisions, attendent un beau matin (jamais en hiver, jamais
pendant un malheur), voyagent quelques jours en radeau ou en barque (plus rapide ; les îles demandent un
ponton), et fondent un village sur le meilleur site libre, ou renforcent un village-fille encore
fragile. Les filles grandissent, gravissent les mêmes rangs un pas derrière leur mère, et envoient
à leur tour leurs pionniers : le peuple se répand de site en site.

- Depuis le village, un départ est **personnel** : de jeunes adultes que l'on connaît (les couples
  ensemble, jamais un ancien, la voix du sanctuaire ni un parent de jeune enfant) s'en vont sous
  les yeux de tous, leurs familles en gardent le souvenir, et leurs noms restent ceux des
  fondateurs. Jamais pendant ton absence, jamais en dessous de seize visages. À partir de la
  ville, les départs ne sont plus que des nombres et une ligne du journal.
- En chemin, des **aléas** doux et bornés : un orage ou une rivière en crue retardent d'une
  demi-journée au plus, un bon présage fait presser le pas. Personne ne se perd.
- **Ton rôle** : ils décident seuls, mais tu peux leur dire où aller (au sanctuaire en texte
  libre, ou sur la carte : le LLM, ou les mots-clés sans lui, ramène ta phrase à l'un des six
  genres de lieu) et **bénir** leur départ (40 ✨ : ils voyagent plus vite et s'installent plus
  nombreux). Ils prient pour cela : « Où devons-nous aller ? », « La terre est dure ici… ».
- Les villages **commercent** avec le foyer par caravane ou par barque ; toutes routes
  confondues, jamais plus de trois caravanes pleines par jour, et jamais au-delà des réserves.
- Leurs **noms** sont demandés au LLM en une seule requête pour tous les lieux en attente,
  pendant le voyage ; sans réponse, le jeu puise dans ses propres listes.
- La **« Carte du monde »** (bouton 🗺️) montre terres et mers, sites, villages avec leur rang,
  routes, pionniers et caravanes en mouvement ; un clic ouvre la fiche d'un lieu.

De proche en proche, l'agriculture a traversé l'Europe à 0,6–1,3 km par an
([Pinhasi, Fort & Ammerman 2005](https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0030410)).

**Le long jeu, mesuré** (`pnpm pacing:long`, sans LLM, plusieurs graines) :
le bourg vient vers 2 h 45 de jeu, la ville vers 4 h 40, la cité vers 9 h 30, la métropole vers
19 h et la mégalopole vers 35 h (médianes sur quatre graines, à une demi-heure près) ; la première
fille est fondée vers 2 h, la cinquième vers 4 h 30, et tous les sites sont habités vers 12 h. Ce
sont des heures de jeu simulé : le rattrapage hors ligne en rend deux au plus par absence, si bien
que les derniers rangs se gagnent sur des jours. Un peuple laissé seul après l'écriture avance au
même pas : passé l'écriture, le créateur guide et bénit, il ne presse plus.

## Architecture

| Dossier | Rôle |
| --- | --- |
| `src/sim/` | Simulation pure et déterministe (aucun DOM) : monde, colons (`people.ts`), saisons et aléas (`seasons.ts`, `life.ts`), histoire après l'écriture (`history.ts`), sauvegarde. Tout l'état est un objet JSON. |
| `src/sim/catalog.ts` | Savoirs et outils, en données, avec dates, faits et coûts. |
| `src/sim/ranks.ts`, `src/sim/realm.ts` | Rangs et population au-delà des colons visibles ; carte du monde, villages-filles, pionniers, commerce. |
| `src/llm/` | Détection, client, esprit (`Mind`), répliques par lots (`chatter.ts`), chronique (`scribe.ts`), consommation (`usage.ts`). |
| `server/` | Relais LLM (`relay.ts`), outils en ligne de commande (`cli-agents.ts`), serveur autonome (`standalone.ts`). |
| `src/render/` | Rendu isométrique Canvas 2D, entièrement dessiné en code ; la carte du monde (`worldmap.ts`). |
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
