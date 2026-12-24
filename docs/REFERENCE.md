# Petit Peuple : le détail

Tout ce que le [README](../README.md) résume, en entier : règles, chiffres mesurés, sources.

## Télécharger (Windows)

**[Télécharger Petit Peuple pour Windows](https://github.com/Wifsimster/petit-peuple/releases/latest/download/PetitPeuple-x64-setup.exe)**
(`PetitPeuple-x64-setup.exe`). C'est le seul fichier publié : un installeur, sans droits administrateur
(il installe dans `%LOCALAPPDATA%\Petit Peuple`). Il marche sur les PC Intel ou AMD, et sur les PC
Snapdragon (ARM64) par l'émulation x64 de Windows 11. Double-clique dessus, puis lance « Petit Peuple »
depuis le Bureau ou le menu Démarrer. Rien d'autre à installer ; il se désinstalle depuis les
paramètres de Windows. Rien n'est signé : Windows peut afficher un avertissement.

**Le jeu ouvert pendant une installation.** Le jeu, ce sont deux processus : la fenêtre et le serveur
Node qu'elle lance (`resources\node.exe`). L'installeur et le désinstalleur arrêtent d'abord tout
processus lancé depuis le dossier du jeu (`src-tauri/installer-hooks.nsh`), sauf eux-mêmes. Sans cela,
un serveur encore en vie verrouillait les fichiers et la désinstallation de l'ancienne version échouait
(« Impossible de désinstaller le programme ! »). Le désinstalleur vit lui aussi dans ce dossier, et
l'installeur le lance sur place : de la 1.15.2 à la 1.18.0, il s'arrêtait lui-même avec le jeu. Avant sa
première page, l'installeur remplace donc le désinstalleur en place par le sien.

**Mise à jour dans le jeu.** Au lancement, puis toutes les quatre heures, le jeu demande à GitHub
quelle est la dernière version. S'il en existe une plus récente, il la télécharge pendant que tu
joues et vérifie son empreinte SHA-256 publiée par GitHub. Rien ne s'installe sans toi : la ligne
de version sous le menu et une pastille en haut de l'écran annoncent « v1.x prête à installer » ;
un clic ouvre la fenêtre des mises à jour, avec ce qui change (les notes de la version) et le
bouton **Installer et relancer**. Le jeu enregistre alors la partie, se ferme, s'installe et
revient tout seul, la page se recharge d'elle-même. « Vérifier maintenant » redemande à GitHub
sans attendre.

![La fenêtre des mises à jour](mise-a-jour.webp)

Le jeu télécharge l'installeur de la nouvelle version (`server/update.ts`), puis
`server/update.ps1` le lance une fois le jeu fermé, en mode passif (`/P /R`) : il installe par-dessus
et relance le jeu. Windows tue tout ce que le jeu a lancé quand sa fenêtre se ferme : le script se
relance donc d'abord lui-même par WMI, hors de portée du jeu, et le jeu ne se ferme qu'une fois ce
relais confirmé. Les versions 1.15.0 à 1.18.0 n'avaient pas ce relais : leur mise à jour ferme le jeu
sans rien installer, il faut installer une fois la nouvelle version à la main. Le pipeline de release
vérifie ce chemin de bout en bout sur Windows. Les anciens paquets (MSI, zip, fichier unique, ARM64), qui ne sont plus publiés,
ne trouvent plus leur fichier dans la version : ils annoncent seulement la nouvelle version et donnent le lien. Sans réseau,
ou si l'installation est refusée, le jeu continue tel qu'il est. Pour s'en passer : variable
d'environnement `NO_UPDATE=1`. Le village enregistré n'est jamais touché.

| Route | Rôle |
| --- | --- |
| `GET /update` | où en est la mise à jour (état, versions, avancement, notes) |
| `POST /update/check` | redemande à GitHub maintenant |
| `POST /update/install` | installe la version prête et relance le jeu |

Chaque push sur `main` passe les tests, construit l'installeur et l'essaie sur une vraie machine Windows
(installation par-dessus la 1.15.1 ouverte, lancement, désinstallation jeu ouvert), puis publie une version avec semantic-release si les commits le demandent
(`feat:` pour une nouveauté, `fix:` pour une correction, selon les
[Conventional Commits](https://www.conventionalcommits.org/fr/)).

## Menu, introduction et visite guidée

Le jeu s'ouvre sur un menu : **Continuer**, **Nouvelle partie**, **Charger une partie**, **Paramètres**
(esprit du peuple, abonnement et consommation, limite, bavardage, son), **Comment jouer** et **Quitter**.
Le numéro de version du jeu apparaît en bas du menu ; l'application Windows affiche celui de la release.
Une nouvelle partie commence par une introduction en cinq points, puis, si on le souhaite, par une
visite guidée de l'écran, une douzaine d'étapes au plus (flèches du clavier, Échap pour passer). Les deux se rouvrent
depuis « Comment jouer ».

![La visite guidée](visite.webp)

Le logo est la photo d'une habitante du jeu devant sa maison (`scripts/logo.ts`). `pnpm icons` la
prend avec Chrome et en tire le favicon, l'icône Windows des raccourcis (`favicon.ico`, 16 à 256 px ;
en dessous de 40 px, il ne reste que le visage) et les PNG.

La bande-annonce est tournée par le jeu lui-même (`scripts/film.ts`) : un seul peuple, du premier
matin aux ruines, filmé image par image, avec ses vrais bruits et l'air de ses danses, sur lequel
tombent les coupes. `pnpm film` laisse deux MP4 dans `film/` (carré et 16:9) ; il lui faut Chrome,
une carte graphique et ffmpeg.

## Sauvegardes

Les parties sont enregistrées **sur l'ordinateur**, par le petit serveur du jeu, et non plus seulement
dans le navigateur : `%APPDATA%\PetitPeuple\saves` sous Windows, `~/.local/share/petit-peuple/saves`
sous Linux, `~/Library/Application Support/PetitPeuple/saves` sous macOS.

- **Reprise** : la partie en cours est écrite toutes les 5 secondes, et quand l'onglet est masqué ou
  fermé. Au lancement, le jeu reprend la plus récente, même depuis un autre navigateur.
- **Automatiques** : trois sauvegardes tournantes par monde, une toutes les 5 minutes, pour revenir
  en arrière.
- **Manuelles** : bouton 💾 ou `Ctrl+S`, avec un nom ; elles restent jusqu'à ce qu'on les supprime.
- **Enregistrer et quitter** : un voile « À bientôt » se pose sur le village, la partie s'écrit, le disque
  confirme, puis le jeu s'arrête. La croix de la fenêtre fait la même chose sans rien montrer : la fenêtre
  disparaît aussitôt, et la partie s'écrit derrière elle (`leave_quietly` dans `src-tauri/src/main.rs`).
- **Export / import** d'une partie dans un fichier, pour la copier sur une autre machine.

Chaque écriture passe par un fichier temporaire vidé sur le disque puis renommé : une coupure laisse
l'ancienne sauvegarde ou la nouvelle, jamais un mélange. La version précédente est gardée en secours
(`.bak`), chaque fichier porte l'empreinte de son contenu, et un fichier abîmé est remplacé par son
secours à la lecture. Une partie supprimée passe d'abord par une corbeille (les 10 dernières). Les
réglages (esprit choisi, suivi de consommation, son) suivent le même chemin. Le stockage du navigateur
reste en filet de sécurité.

**Les parties d'avant les longues journées** (une journée durait trois minutes) sont étirées à la première
ouverture : le peuple se réveille le même jour de la même saison, chacun au même point de sa vie. Les
familles deviennent des liens, et les amitiés se nouent à partir de là. Un village déjà très peuplé
garde ses habitants.

## Lancer

```sh
pnpm install
pnpm start      # construit le jeu, le sert avec son relais LLM et ouvre le navigateur
pnpm tauri:dev  # fenêtre Tauri native en développement
pnpm tauri:build # construit l'installeur Windows (à lancer sous Windows)
pnpm dev        # développement web, http://localhost:5173
pnpm test       # simulation, couche LLM (faux serveur local), son, rythme
pnpm pacing     # frise mesurée d'une partie, par profil de joueur
pnpm pacing:long  # le long jeu : heures simulées pour atteindre chaque rang
```

`pnpm start` sert le jeu sur http://localhost:4173/ (port suivant s'il est pris ; `PORT=5000`
pour en choisir un, `NO_OPEN=1` pour ne pas ouvrir le navigateur). Le serveur n'écoute que sur
cette machine et refuse toute requête venue d'un autre nom d'hôte ou d'un autre site : le relais
utilise tes abonnements et ne doit jamais être joignable depuis le réseau. Seul Node 24 est
nécessaire, sans aucune dépendance à l'exécution.

## Les paramètres

Tout le paramétrage se fait depuis le menu (« Paramètres »), jamais pendant la partie. Le bouton
« ☰ Accueil » y ramène.

![Le menu](menu.webp)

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
  jour**. La limite atteinte, le monde se met en pause jusqu'au lendemain. Seule la part du
  jeu est comptée : le quota restant d'un abonnement n'est pas lisible depuis son outil.
- **Bavardage** (Discret / Normal / Bavard) : combien les colons parlent d'eux-mêmes. Leurs
  répliques spontanées sont demandées par lots (une requête pour plusieurs colons), ce qui coûte
  près de trois fois moins par réplique. Quand c'est toi qui parles, ils répondent toujours.
- **Son** : volume et sourdine, puis trois curseurs pour doser la **musique**, la **nature** (vent, mer, pluie,
  bêtes, feu) et le **village** (gestes, pas, voix, nouvelles). De quoi ne garder que les oiseaux pendant des heures.
- **Un assistant est requis** : sans LLM, le jeu ne démarre pas (le bouton attend, et dit quoi
  connecter). S'il tombe en cours de partie, ou si la limite du jour est atteinte, le monde se
  met en pause, l'annonce à l'écran, et reprend seul dès que l'assistant répond de nouveau.
  Seul le rattrapage hors ligne se fait sans lui.

Le LLM ne décide jamais des règles : il comprend ta phrase, parle pour les colons, nomme et
imagine ; le jeu vérifie prérequis, coûts et effets, toujours pris dans des listes fermées.

## L'image

Le monde est modelé en 3D par un moteur écrit pour lui (`src/render/engine/`, WebGL 2, aucune
bibliothèque) : maisons à colombages, arbres, bêtes et colons sont construits par le code, au
lancement. Aucun modèle ni aucune texture n'est chargé depuis un fichier.

![Une ville à la tombée de la nuit](nuit.webp)

- **Lumière** : le soleil tourne avec l'heure, les ombres s'allongent le soir ; la nuit, chaque
  fenêtre, lanterne et foyer éclaire ce qui l'entoure.
- **Terrain** : la côte serpente, la plage descend dans l'eau, l'intérieur ondule. La simulation, elle,
  garde ses cases : le centre de chacune reste ce qu'il est, personne ne marche sur l'eau.
- **Saisons** : les feuillages virent un arbre après l'autre, la neige se pose sur ce qui regarde le
  ciel, la mer se prend en glace au bord. Pluie, brume, sécheresse et gel changent la lumière.
- **Ville** (`town.ts`) : dès le rang de ville, les maisons de la foule, ses cours, ses vergers et ses
  étals remplissent les parcelles vides entre les murs ; à la métropole, des quartiers bordent la mer.

| Geste | Effet |
| --- | --- |
| Glisser, ou flèches | Se déplacer |
| Molette, `+` et `−` du pavé numérique, ou pincer | S'approcher |
| Clic droit (ou Maj) et glisser, touches `A` et `E`, ou deux doigts qui tournent | Tourner autour du village |
| `Début` (↖) | Remettre la vue droite |

**La qualité** se règle dans « Paramètres › Image » (`src/render/quality.ts`). En automatique, le jeu
part de ce que la carte graphique annonce, surveille le rythme des images et baisse d'un cran sous
38 images par seconde ; au dernier cran, c'est la finesse de l'image qui se resserre.

| | Ombres | Herbe | Contact, halos, flou | Modèles en entier |
| --- | --- | --- | --- | --- |
| **Basse** | une image sur deux | non | non | jamais |
| **Moyenne** | douces | clairsemée | halos | de très près |
| **Haute** | douces | fournie | tous | de près |
| **Ultra** | les plus fines | la plus dense | tous | dès la mi-distance |

De loin, chaque modèle laisse place à son **croquis** (`sketch`) : les mêmes dés, moitié moins de
feuilles et des arêtes sans biseau. Une métropole tient en 1 à 1,8 million de triangles et
200 appels de dessin ; ce qui sort du cadre, ombre comprise, n'est pas dessiné. Il faut une carte
graphique, même intégrée : sans accélération, le jeu le dit et ne démarre pas.

### La carte du monde, vue du ciel

La carte montre le même monde, de plus haut (`src/render/worldmap.ts`).

- **Le sol** (`src/render/worldscape.ts`) est peint par la carte graphique : collines en relief avec
  leurs ombres portées, plages, mer animée, écume, glace en hiver. Tout part des hauteurs du jeu
  (`relief`), calculées une seule fois ; une image ne fait que les colorer.
- **Les nuages** sont des boules de laine fondues les unes dans les autres, posées sur ce que personne
  n'a vu ; de longues houles les soulèvent et ils jettent leur ombre. Ce qui vient d'être découvert
  s'ouvre de proche en proche, depuis le bord connu, et ce qui l'a été pendant que personne ne
  regardait s'ouvre sous tes yeux au retour sur la carte (`Parting` dans `src/render/veil.ts`).
- **Les miniatures** (`src/render/miniatures.ts`) sont des photos prises par le studio avec les modèles
  de l'île : un hameau a ses huttes, une ville sa palissade, une cité ses remparts. La couleur des toits
  dit la spécialité du lieu : bleu pour les pêcheurs, or pour les fermiers, vert pour les bûcherons,
  gris pour les carriers, brique pour les artisans, violet pour les savants.
- **Bois, blés et sommets** suivent la nature des sites et la saison.
- **Les cartes postales** (`src/render/postcard.ts`) montrent un lieu comme on le verrait en y arrivant :
  ciel, rivage, fleuve ou collines peints selon la terre et la saison, et dessus les mêmes modèles. Le
  même lieu, à la même saison, donne toujours la même carte ; elles se peignent une par image.
- Tant que la carte est ouverte, le village en dessous n'est plus dessiné qu'une fois par seconde.

## L'interface

![L'écran de jeu](jeu.webp)

| Où | Quoi |
| --- | --- |
| En haut à gauche | Dans un village-fille, la **flèche** du retour ; la **plaque** du village (nom, rang, habitants ; un clic montre le prochain palier) et les **réserves** : la barre dit si elles sont pleines, la flèche ce qui monte ou descend sur une journée |
| En haut à droite | La saison et le jour, la vitesse, 🔭 **Flâner**, le menu |
| À droite | L'**inspiration**, puis tout ce qu'elle achète. « Dans l'histoire » déplie le récit et la source d'un savoir. La croix range le volet : il devient le bouton **Enseigner** du quai |
| En bas à droite | Le **quai** : Habitants, Savoirs, Bâtiments, Civilisation, Sanctuaire, Carte |
| À gauche | Leurs prières (à côté d'une liste ou d'une fiche, une seule, les autres d'un clic), la liste des **habitants** ou la fiche de l'un d'eux, les deux dernières grandes nouvelles du **journal** (elles s'effacent une fois lues ; un visage mène à la personne, un ⓘ à la fiche de la découverte) et le champ pour leur parler |
| Au centre, un instant | Les **grands moments** : savoir acquis, rang franchi, village fondé, malheur. Une naissance, une arrivée, une union, un deuil montrent le visage de qui les vit. Un clic en dit plus, ou mène à la personne |

| Touche | Effet |
| --- | --- |
| `Espace` | Pause, ou reprise |
| `1` `2` `3` | Vitesse ×1, ×2, ×4 |
| `P` `S` `B` `C` `M` | Habitants, Savoirs, Bâtiments et outils, Civilisation, Carte (la même touche referme) |
| `T` | Range le volet de droite, ou le ramène |
| `F` | Flâner : le regard va tout seul de l'un à l'autre ; `→` passe à la suite, `F` ou `Échap` quitte |
| `J` | Tout le journal, jour après jour |
| `G` | La gazette : ce qui s'est passé pendant ton absence, ou ces derniers jours |
| `H` | Cache l'interface, pour regarder ; `H` ou `Échap` la ramène |
| `Échap` | Referme ce qui est ouvert, puis ouvre le menu |

![Le volet et le journal rangés](degage.webp)

**De la place pour le village.** Le volet de droite et le journal se rangent d'une croix, et le restent d'une
partie à l'autre. Au repos, le champ pour leur parler n'est qu'une petite ligne au bord de l'image ; il
s'ouvre quand on écrit. Au-dessus ne passent que les grandes nouvelles (`newsworthy()` dans
`src/sim/gazette.ts`) : naissances, unions, découvertes, malheurs, réponses. Les cadeaux et les disputes
attendent dans le journal. Rangé, le parchemin compte les nouvelles qu'on n'a pas lues.

Toutes les fenêtres se quittent de la même façon (`src/ui/dialog.ts`) : la croix en haut à droite,
toujours à portée même quand on a fait défiler, `Échap`, ou un clic à côté. Avant ce qui ne se défait
pas (quitter ce peuple pour un autre, supprimer une partie, tout oublier), une question se pose dans le
jeu lui-même (`sure()`), jamais dans une boîte du navigateur. Quand quelque chose serait perdu, c'est la
réponse prudente que la touche `Entrée` donne.

Sur un téléphone ou une fenêtre étroite (760 px et moins), le quai devient une barre d'onglets et ce
qui se transmet une feuille que l'onglet « Enseigner » lève et range. La liste et la fiche y sont aussi
des feuilles : la personne que l'on suit se tient au-dessus.

![Le menu, la gazette et le premier jour sur un téléphone](telephone.webp)

**À la taille de la fenêtre** (`src/ui/size.ts`) : l'interface est dessinée pour une fenêtre d'environ
1500 × 820. Dans une plus grande, textes, panneaux, bulles, noms et carte du monde grandissent d'autant,
et le village est vu d'aussi près : un grand écran montre la même scène, en plus grand, au lieu de plus
de forêt autour. Dans une fenêtre basse (640 px de haut, un portable 1366 × 768), les fenêtres du jeu se
resserrent sans rien pousser dehors. *Paramètres › Image › Taille de l'interface* la veut plus petite
(× 0,9), plus grande (× 1,2) ou très grande (× 1,45), aussi loin que la fenêtre le permet. Les feuilles
de style restent écrites en pixels ; `scripts/rem.ts` les convertit au passage.

![La même scène dans une petite et une grande fenêtre](tailles.webp)

**En pause**, un bandeau le dit sous la barre du haut et l'image s'assombrit sur les bords ; un clic
dessus, ou `Espace`, relance le temps.

Un monde commence auprès d'eux : le regard se pose sur les deux premiers êtres et reste avec l'un d'eux
jusqu'à ce qu'une main fasse glisser le sol.

### La gazette

![La gazette du village](gazette.webp)

Ce qui s'est passé pendant qu'on regardait ailleurs, sur une page (`src/sim/gazette.ts`, `src/ui/gazette.ts`).

- **Quand elle vient** : elle s'ouvre d'elle-même quand on reprend une partie et qu'il y a de quoi raconter.
  Après dix minutes sans toucher au jeu, ou au retour d'une longue flânerie, une annonce la propose sans
  rien interrompre. Le reste du temps, la touche `G` ou le bouton du journal.
- **Ce qu'elle retient** : chaque ligne du journal sait ce qu'elle raconte (une naissance, une dispute, une
  découverte…) et de qui elle parle. Chaque sorte de nouvelle a un poids : la plus lourde fait la une, les
  autres se rangent en quatre rubriques, dans l'ordre des jours. « Et n autres nouvelles » déplie le reste.
- **Où elle mène** : un visage conduit à la personne, une découverte à sa fiche.
- **Une mémoire plus longue** : le journal garde 240 lignes. Quand il est plein, les petites choses anciennes
  s'effacent d'abord ; naissances, unions, deuils et découvertes restent. La première fois de chaque chose et
  les grands tournants (âges et rangs) ne s'effacent jamais, aussi longue que soit la partie.
- Les parties d'avant n'ont pas ces repères : la gazette y cite les lignes du journal telles quelles, et se
  remplit à mesure que la vie continue.

### Les regarder vivre

- **Habitants** (touche `P`, `src/ui/roster.ts`) : tout le monde, foyer par foyer, avec ce que chacun
  fait à l'instant et, s'il y a lieu, ce qui mérite un coup d'œil (fièvre, faim, froid, cœur gros, cœur
  qui bat). Un clic mène à cette personne et ouvre sa fiche.
- **Suivre** : l'image reste sur la personne dont la fiche est ouverte, où qu'elle aille. Glisser le sol
  la laisse partir, le bouton « Suivre » de la fiche la rattrape. Un toit ou un arbre qui passe devant
  elle s'éclaircit le temps qu'elle en sorte.
- **Flâner** (touche `F`, `src/ui/stroll.ts`) : l'interface s'efface et le regard se promène tout seul,
  de quelques secondes à une demi-minute par scène, avec une ligne pour dire qui c'est et ce qui se
  passe. Il choisit parmi ce qui a lieu à cet instant : une dispute, un cadeau ou un cœur qui bat
  passent avant un repas ; un visage ou un geste vu il y a peu passe après les autres ; une naissance,
  une arrivée ou une union l'appelle aussitôt ; le soir, il rejoint la veillée. Un clic sur la ligne, ou
  sur quelqu'un, s'arrête à ses côtés. L'écran reste allumé si le navigateur le permet. Rien de tout
  cela ne change le monde : la simulation n'en sait rien, et le hasard de la promenade est le sien.
- **D'où regarder** (`src/render/lookout.ts`) : l'œil tourne autour de quelqu'un jusqu'à ce que ni maison
  ni arbre ne le cache, montre un visage plutôt qu'un dos, une conversation de profil, et prend de la
  hauteur quand aucun côté n'est dégagé.
- **Bulles** (`src/render/bubbles.ts`) : elles se rangent l'une au-dessus de l'autre au lieu de se
  recouvrir ; dans une foule, celles qu'on ne pourrait pas lire attendent leur tour. La personne que
  l'on suit passe toujours la première. Au bord de l'image ou à côté d'un panneau, une bulle se
  décale pour rester entière, sa pointe toujours sur qui parle ; celle qui serait tout de même coupée ne
  se montre pas, et rien ne s'écrit derrière la barre du haut.

![Flâner dans le village](flaner.webp)

Tout ce que l'interface montre vient du monde lui-même.

- **Icônes** (`src/ui/icons.ts`) : les textes du jeu parlent en émojis, ce qui passe partout, y compris
  dans les réponses du LLM. À l'écran, chacun est remplacé par la **photo du modèle 3D** qu'on voit sur
  l'île (une bûche, un puits, une hutte…), ou par un petit dessin (`src/ui/drawn.ts`) quand il n'y a pas
  de modèle. Un émoji que personne n'a dessiné reste tel quel. Le même passage pose les espaces
  insécables du français, pour qu'un « ? » ne parte jamais seul à la ligne.
- **Portraits** : fiche d'un colon et journal montrent son vrai visage, avec son âge, le chapeau de son
  métier et sa mine du jour.
- **Le studio** (`src/render/studio.ts`) prend ces photos au lancement, dans un second petit contexte
  WebGL ; rien n'est enregistré.
- **Polices** : Fredoka pour les titres, Nunito pour le texte, toutes deux sous licence libre (OFL) et
  servies par le jeu (`public/fonts/`), sans appel au réseau.

### Leur démarche

![Cinq habitants marchent dans la neige, chacun à sa façon](marche.webp)

Chaque jambe a une hanche, un genou et une cheville. Le talon se pose, le pied s'aplatit, les orteils partent en
dernier ; la hauteur du bassin vient du pied qui porte, si bien qu'aucun pied ne s'enfonce ni ne flotte
(`src/render/gait.ts`, testé dans `tests/gait.test.ts`).

| Qui | Comment il ou elle marche |
| --- | --- |
| N'importe qui | un pas, un balancement et des bras à soi, tirés une fois pour toutes |
| Un enfant | sautille, genoux hauts ; en jouant, court les bras en l'air |
| Une personne âgée | petits pas, dos penché, canne en main |
| Quelqu'un de triste ou de malade | tête basse, pas courts, bras qui pendent |
| Quelqu'un de chargé | penché en arrière, genoux pliés, le pas lourd |
| Quelqu'un qui va travailler | l'outil sur l'épaule |

À ×2 ils trottent, à ×4 ils courent : les jambes ne font jamais plus de 2,6 tours par seconde, pour rester
lisibles. D'une posture à l'autre (s'asseoir, s'accroupir, parler), le corps passe en un tiers de seconde.
La neige garde les empreintes 50 secondes, le sable 16, et qui court soulève un peu de poussière.

## Des savoirs datés, un chemin libre

Les 32 savoirs du catalogue viennent de l'archéologie : chaque carte porte sa période, sa date, le
fait qui la fonde et un lien vers sa source (`src/sim/catalog.ts`, `src/sim/sources.ts`). Les fiches
ont été recoupées en ligne ; ce qui reste débattu est dit comme tel. L'ordre de l'histoire
(`history` dans chaque fiche) n'est **plus une règle** : chaque savoir est un palier d'un levier, et
seul le palier précédent du même levier est exigé (voir « Une expérience : jusqu'où un esprit les
mène »). La fiche dit encore ce que notre histoire avait trouvé d'abord.
Avec un LLM, ils restent en coulisse sous des noms que le peuple invente : voir « Leur propre arbre
de découvertes ».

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
3. **Rien ne leur est réservé** : tout savoir à leur portée, leur esprit peut le chercher seul, dès
   le premier jour. Enseigner leur fait gagner du temps, et chaque aide est notée dans la fiche du
   peuple.
4. Entre deux gestes, tu les **regardes vivre** : voir « Leur quotidien ».
5. La population plafonne tant qu'il leur manque un savoir vital : 4 sans feu, 10 sans
   agriculture. L'écriture est un savoir comme un autre : elle ne débloque ni n'attend rien.
6. Le monde continue onglet fermé (rattrapage jusqu'à 2 h, au pas de ×1, sans malheur ni départ pendant ton
   absence).

**Un temps long.** À ×1, une journée dure un quart d'heure, une saison 45 minutes, une année trois heures. Les
gens marchent d'un pas de promenade, et chaque phrase reste le temps d'être lue. Le jeu se laisse tourner
des heures : on suit l'histoire d'un village dont on connaît chaque visage. ×2 et ×4 sont là pour qui veut
avancer ; les bulles et les nouvelles y restent affichées aussi longtemps.

| Le peuple, avec un joueur attentif | À ×1 | À ×4 |
| --- | --- | --- |
| Le premier enfant | vers 1 h 20 | vers 20 min |
| 5 habitants | vers 2 h 30 | vers 40 min |
| 10 | vers 5 h | vers 1 h 15 |
| 20 | entre 10 et 12 h | vers 3 h |
| 25 | vers 19 h | vers 5 h |
| 34, tous avec un visage et un nom | vers 30 h | vers 7 h 30 |

Le rythme tient en un nombre, `PACE` (`src/sim/seasons.ts`) : 0,4 seconde au village par seconde réelle.
**Toutes les durées mesurées plus bas dans cette page sont en heures du village** (une journée y fait six
minutes) : à ×1, il faut les multiplier par 2,5 ; à ×2, par 1,25 ; à ×4, par 0,6.

Les nouveaux venus arrivent **un par un** : environ neuf minutes du village entre deux au tout début, un quart
d'heure dans un village de vingt. C'est l'enfant d'un couple, ou quelqu'un qui a vu la fumée depuis la
mer et demande à rester (une fois sur quatre, quand les deux sont possibles).

**Les savoirs, mesurés** (`pnpm pacing`, robots sur plusieurs graines, le jeu choisissant à la place du
LLM dans l'ordre de notre histoire) : un joueur attentif atteint le feu vers 5 min, le langage articulé
vers 23, les rites vers 1 h, l'agriculture vers 2 h et l'écriture vers 3 h 25 ; un joueur occasionnel, qui
ne répond qu'aux prières, voit son peuple écrire seul vers 5 h ; quelqu'un qui n'enseigne que six
grands pas (cueillette, pierre taillée, feu, agriculture, roue, écriture) vers 4 h 35. Quand tout est
appris, ils inventent encore six ou sept choses la première heure, puis une à trois par heure. Avec un
LLM, le rythme dépend de ses choix : c'est ce que l'expérience mesure. Un vrai joueur sera plus lent que
le robot.

## Des colons qui sont quelqu'un

Chaque colon a un **caractère** (huit, chacun avec un petit effet), un **métier** qui émerge de
ce qu'il fait vraiment, une **famille**, des **liens** avec les autres et une **mémoire** de ce qui compte
pour lui. Le LLM reçoit ce portrait quand il parle pour lui. Un clic sur un colon le câline et ouvre sa
fiche :

- **ce qu'il fait** à l'instant, et avec qui, toujours en tête de fiche ;
- **Les siens** : sa famille (qui partage sa vie, ses parents, ses frères et sœurs, ses enfants, y compris
  ceux qui ne sont plus, en gris), puis ses amitiés, ses brouilles, un cœur qui bat, avec la dernière
  chose qui s'est passée entre eux ;
- **Sa vie** : ses derniers jours, un dessin par moment, puis ses grands jours sur un fil, de sa naissance
  ou de son arrivée jusqu'à aujourd'hui. Un grand jour n'est jamais oublié pour faire place à un petit ;
- **Son caractère** : son tempérament, son rêve, son métier, et ses poches, avec ce qu'on lui a offert et
  de qui cela vient.

Un visage ou un nom souligné ouvre la fiche de cette personne, sur le même côté : on passe d'une vie à
l'autre sans quitter le village des yeux (`src/ui/person.ts` ; `src/ui/diary.ts` choisit les dessins et
réunit les moments qui vont ensemble).

![Les trois côtés d'une fiche](fiche.webp)

![La fiche d'un colon, dans le village](colon.webp)

On grandit pendant six jours (1 h 30 à ×1, un peu moins avec de bons maîtres), les cheveux blanchissent à
36 jours (9 h), et nul ne rejoint les ancêtres avant 60 jours (15 h).

## Leur quotidien

Ce qu'ils font dépend de l'heure, de la saison, de ce qu'ils savent, de leur caractère et de ce qu'ils
sont les uns pour les autres (`src/sim/daily.ts`).

| Moment | Ce qu'on voit |
| --- | --- |
| 🌅 Le matin | ils partent travailler ; les enfants suivent un parent et regardent faire |
| ☀️ Midi | ils mangent ensemble, si les réserves le permettent |
| 🌤️ L'après-midi | le travail, et du temps à soi : étudier, fabriquer, bavarder, se promener, jouer |
| 🌆 Le soir | le repas, les visites, les cadeaux |
| 🔥 La veillée | autour du feu : une histoire, une chanson, une danse, un bavardage ou le seul bruit du bois |
| 🌙 La nuit | ils dorment, les petits d'abord |

- **Ils étudient** ce que le peuple cherche en ce moment, chacun avec ses mains : frotter deux bouts de
  bois encore et encore, suivre des yeux les poissons, tracer des signes dans la poussière. C'est de là
  que viennent la plupart des idées, et la personne qui y a le plus pensé signe la découverte.
- **Ils fabriquent** (`things.ts`) : dix-sept objets, du collier de coquillages à la tablette avec un mot
  dessus, selon ce qu'ils savent faire. Le premier de chaque sorte est un événement ; beaucoup sont
  offerts, et chacun garde le nom de la personne qui l'a donné.
- **Ils ont leurs petites tâches** (`chores.ts`) : une vingtaine, comme puiser l'eau, raviver les braises,
  reboucher un toit, démêler les lignes, faire la leçon. Chaque métier a les siennes, et chaque lieu, chaque
  outil en ajoute une : voir « Des lieux et des outils ».
- **Ils se parlent** (`talk.ts`) : leurs mots viennent de leur vraie journée, de leur rêve, de ce qu'ils
  cherchent. Les histoires de la veillée racontent ce qui s'est vraiment passé au village.
- **Ils se lient** (`bonds.ts`) : personne ne reçoit d'ami. Un lien grandit avec les heures passées
  ensemble, s'abîme dans une dispute (deux par jour au plus, pour tout le village), se répare quand l'un
  des deux tend la main, et devient parfois de l'amour. Un couple prend un peu de temps avant son premier
  enfant, et n'a pas plus de trois petits.
- **Dans les temps durs**, plus personne ne s'assoit : ils n'ont du temps à eux que si rien ne presse.

Rien de tout cela n'est nécessaire à la survie, et rien n'est un décor : les idées viennent de l'étude,
les familles viennent des liens. Une journée se partage en sommeil (14 %), petites tâches (16 %), étude
(12 %), fabrication (12 %), veillée (10 %) et bavardages (10 %) ; le reste est travail, chemin et repas.
Le journal en dit environ une ligne toutes les deux ou trois minutes.

**On entend une conversation à la fois** (`src/render/hearing.ts`). À trente, ils ont plus de soixante
répliques par minute du village : personne ne peut lire cela. Une seule conversation s'écrit donc au-dessus
des têtes, celle qui se tient le plus près du milieu de l'image, jusqu'à ce qu'elle s'éteigne. Chaque
phrase reste au moins le temps d'être lue (de 3 à 7 secondes selon sa longueur), même si la vie est déjà
passée à autre chose. Une réponse au joueur, une découverte ou la personne que l'on suit passent toujours,
sans dépasser trois bulles. Mesuré à ×1 dans un village de trente-six : six bulles par minute au lieu de
soixante-sept.

![La veillée](veillee.webp)

## Des lieux et des outils

![Le mur des bâtiments et la fiche du four à pain](batiments.webp)

Un village n'est pas que des toits et des champs : il a un four, un puits, un coin pour les petits, des bains.
**33 lieux** (`src/sim/workshops.ts`) et **34 outils** (`src/sim/tools.ts`), chacun avec son modèle, sa
scène du quotidien, ses gens et un fait daté, vérifié à sa source.

- **Ils les bâtissent à leur idée**, un seul de chaque et un à la fois, quand ils en savent assez et sont assez
  nombreux. Un toit, un champ et un lit d'avance passent toujours avant. Entre deux lieux, les bâtisseurs
  soufflent un jour ou deux.
- **Chaque lieu a quelqu'un** (`src/sim/keepers.ts`) : le four n'est pas « un four », c'est celui de Zoé. On le
  confie à qui a le métier et le moins à faire déjà ; quand cette personne n'est plus là, une autre prend la
  suite, et le journal dit après qui.
- **Les outils naissent dans un lieu**, des mains de quelqu'un qu'on connaît, un par jour au plus. Tout le
  monde s'en sert ensuite : on voit la faucille aux champs, le filet au bord de l'eau, le tambour à la veillée.
- **Tu peux souffler l'idée d'un lieu** (12 ✨) : il passe avant les autres, et la moitié des bras suffit. Une
  idée à la fois. Tu peux aussi offrir un outil avant qu'ils n'y pensent. Dire « construisez un four » au
  sanctuaire ou dans le champ du bas fait la même chose.
- **Ce qu'ils apportent reste petit, exprès** : quelques pour cent (sauf les trois premiers outils du jeu, le
  panier, la hache et la houe). Mesuré sur six mondes, le peuple grandit au
  même rythme qu'avant : 34 habitants entre 11 et 13 h du village, avec ou sans eux.
- **Les villages-filles** ont les leurs, selon leur taille. Un hameau va chez les voisins.

Le mur (touche `B`, `src/ui/works.ts`) montre ce qui est là, ce qui est à leur portée et ce qui viendra plus
tard ; de ce que personne n'imagine encore, on ne voit que des ombres. Survoler un lieu dans le village dit qui
s'en occupe et ce qui s'y passe ; un clic ouvre sa fiche.

![Les trente-trois lieux](lieux.webp)

![Les trente-quatre outils](outils.webp)

<details>
<summary>Les 33 lieux : à partir de combien d'habitants, après quels savoirs, ce qu'ils apportent, ce qu'on y fait</summary>

| Lieu | Habitants | Après | Apporte | On y fait |
| --- | --- | --- | --- | --- |
| 🔪 Aire de taille | 2 | Pierre taillée, Ramassage des pierres | Pierre +5 % | grattoirs, haches affûtées, pics en bois de cerf, lampes à graisse, herminettes, forets à archet, houes |
| 🎏 Séchoir | 3 | Ramassage du bois, Maîtrise du feu | Cueillette +5 % | paniers tressés, cordes tressées |
| 🏚 Bûcher | 4 | Ramassage du bois, Huttes | Bois +5 % · Nuits plus douces | bâtons à fouir, coins et maillets, traîneaux |
| 🪦 Jardin des ancêtres | 4 | Rites et sépultures | Humeur +2 | – |
| 🪜 Tour de guet | 6 | Huttes, Ramassage des pierres | Humeur +1 | – |
| 🦬 Atelier des peaux | 6 | Couture | Nuits plus douces · Humeur +1 | aiguilles à chas, hottes |
| 🍵 Case aux remèdes | 7 | Cueillette, Huttes, Protolangage | Guérisons +25 % | pilons et mortiers |
| 🥓 Fumoir | 8 | Pêche au harpon, Cuisson, Huttes | Pêche +5 % · Réserves +5 | hameçons |
| 🎠 Coin des petits | 8 | Huttes, Ramassage du bois | Humeur +2 | – |
| 🎪 Aire de danse | 9 | Art pariétal, Rites et sépultures | Humeur +2 | tambours |
| 🥖 Four à pain | 9 | Agriculture, Cuisson | Repas +6 % | – |
| ⚱ Atelier du potier | 9 | Poterie | Réserves +10 | marmites, tours de potier |
| 🛶 Chantier des barques | 10 | Pêche au harpon, Pierre taillée, Hache polie | Pêche +8 % | filets, nasses, pagaies |
| 🐑 Enclos | 10 | Élevage | Moissons +5 % | – |
| 🥣 Maison des meules | 11 | Agriculture, Huttes | Moissons +5 % | faucilles, fourches et vans |
| 🪑 Maison commune | 12 | Huttes, Récits et veillées | Humeur +2 · Idées +3 % | – |
| 🍎 Verger | 12 | Agriculture | Cueillette +8 % | – |
| 🪣 Puits | 12 | Agriculture, Ramassage des pierres | Pousse des champs +5 % · Guérisons +10 % | palanches, chadoufs |
| 🧂 Saline | 13 | Poterie, Cuisson | Réserves +10 · Repas +3 % | – |
| 🧶 Atelier de tissage | 13 | Couture, Agriculture | Humeur +1 · Nuits plus douces | fuseaux |
| 🧱 Briqueterie | 14 | Brique crue | Chantiers +8 % | moules à briques, fils à plomb |
| 🍺 Brasserie | 15 | Poterie, Agriculture | Humeur +2 | – |
| 🐝 Rucher | 15 | Élevage, Poterie | Cueillette +5 % · Humeur +1 | – |
| 🌞 Cercle du soleil | 16 | Sanctuaire de pierre, Agriculture | Pousse des champs +5 % · Inspiration +3 % | bâtons d’ombre |
| 🧼 Lavoir | 17 | Couture, Brique crue | Guérisons +10 % · Humeur +1 | – |
| 🍷 Pressoir | 18 | Poterie, Agriculture, Grenier | Humeur +2 | – |
| 🐂 Étable à bœufs | 18 | Élevage, Roue | Pousse des champs +5 % · Moissons +3 % | – |
| 🧰 Atelier du charron | 19 | Roue | Bois +5 % · Pierre +5 % | – |
| 🔔 Fonderie | 20 | Poterie, Brique crue, Jetons de compte | Travail +5 % | soufflets, lames de bronze |
| 🗄 Salle des archives | 22 | Écriture | Idées +5 % | calames |
| 🏫 Petite école | 22 | Maison des tablettes | Idées +5 % | – |
| 🛏 Maison des hôtes | 24 | Roue, Jetons de compte, Huttes | Humeur +1 · Idées +3 % | balances |
| 🛁 Bains | 26 | Brique crue, Temple | Guérisons +15 % · Humeur +2 | – |

</details>

<details>
<summary>Ce qu'apporte chacun des 34 outils</summary>

| Outil | Apporte |
| --- | --- |
| Paniers tressés | Cueillette ×2 |
| Bâtons à fouir | Cueillette +8 % |
| Cordes tressées | Chantiers +4 % |
| Grattoirs | Travail +3 % |
| Haches affûtées | cinq bûches par arbre au lieu de trois |
| Pics en bois de cerf | Pierre +8 % |
| Coins et maillets | Bois +6 % |
| Traîneaux | Bois +4 % · Pierre +5 % |
| Lampes à graisse | Humeur +1 |
| Pilons et mortiers | Repas +4 % |
| Aiguilles à chas | Nuits plus douces |
| Hottes | Retours chargés +8 % |
| Herminettes | Chantiers +5 % |
| Forets à archet | Humeur +1 |
| Hameçons | Pêche +6 % |
| Filets | Pêche +8 % |
| Nasses | Pêche +5 % |
| Pagaies | Pêche +4 % |
| Tambours | Humeur +1 |
| Houes | Moissons et pousse des champs ×1,5 |
| Faucilles | Moissons +8 % |
| Fourches et vans | Moissons +5 % |
| Marmites | Repas +5 % |
| Palanches | Pousse des champs +3 % |
| Fuseaux | Humeur +1 |
| Chadoufs | Pousse des champs +8 % |
| Moules à briques | Chantiers +6 % |
| Fils à plomb | Chantiers +4 % |
| Bâtons d’ombre | Pousse des champs +3 % · Idées +2 % |
| Tours de potier | Réserves +10 |
| Balances | Réserves +10 |
| Soufflets | Travail +3 % |
| Lames de bronze | Travail +5 % · Bois +4 % |
| Calames | Idées +4 % |

</details>

## Un monde qui résiste, doucement

- **Saisons** : trois jours chacune. L'hiver, plus rien ne pousse et le rivage gèle : on vit sur
  les réserves, d'où l'intérêt des greniers, de la poterie et du comptage.
- **Le village s'étend** : huttes, maisons, greniers et sanctuaire se serrent autour du feu, les
  champs sont semés au-delà. Plus le village grossit, plus les champs sont loin.
- **Tout passe par leurs mains** : rien ne change d'un coup. Après un orage, ils réparent. Une
  fois la brique crue connue, ils démontent les huttes une à une et les rebâtissent en maisons
  (4 bois, 14 pierres, la hutte est inhabitable pendant le chantier). Un champ resté au milieu
  des maisons est déplacé : ils en sèment un nouveau plus loin, puis rendent l'ancien à l'herbe ;
  si une maison manque, elle est bâtie sur ce champ.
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

![Le sanctuaire](sanctuaire.webp)
![La chronique](chronique.webp)

**Le peuple se nomme lui-même**, puis se renomme à chaque grande étape : premiers mots, langage
articulé, agriculture, puis chaque rang à partir du village.

## Le peuple choisit sa voie dès le premier jour

À chaque carrefour (rien en cours), le LLM décide seul, en une requête, sans bloquer le jeu :
**chercher une découverte de son cru** (voir « Leur propre arbre de découvertes »), ou
**entreprendre quelque chose** tout de suite : une invention, une coutume, un **bâtiment** qu'ils construisent vraiment (neuf
formes dessinées : tour, marché, forge, grande salle, bibliothèque, puits, ponton, statue, jardin ;
il faut savoir s'abriter), ou la fondation d'un **village-fille** par quelques **pionniers**. Il
reçoit leur situation, leurs soucis, leur croyance, le visage de leur civilisation et **ce dont
rêvent ses membres**. Noms et descriptions sont libres ; forme, spécialité, effet et axe viennent
de listes fermées.

- **Une seule règle de prix**, du premier jour au dernier : une entreprise de leur cru coûte à peu
  près ce que coûte le savoir le plus proche, puis de plus en plus à mesure qu'il leur reste moins à
  apprendre (jusqu'à vingt fois plus quand ils savent tout) : ils prennent le temps de vivre avec chacune
  de leurs inventions. Leurs savoirs en portent une pour trois ; au-delà, chacune coûte 10 % de plus que
  la précédente.
- Leur histoire commence au premier jour : âges, pionniers, explorateurs et carte du monde ne
  dépendent d'aucun savoir, seulement de leur nombre, de leurs réserves et de ce qu'ils ont vu.
- **Personne ne choisit à sa place.** Dès qu'un LLM a mené le peuple, le jeu ne décide plus rien :
  un LLM qui se tait, ou dont le choix est refusé, laisse son peuple attendre, les idées en
  réserve. La raison d'un refus lui est donnée avant son choix suivant. Seul un monde qu'aucun LLM
  n'a jamais mené (les robots qui mesurent le rythme) avance seul, dans l'ordre de notre histoire.

## Leur propre arbre de découvertes

Avec un LLM, le joueur ne rencontre pas les 32 savoirs du catalogue sous leurs noms : chaque partie
fait pousser un arbre différent (`src/sim/trails.ts`).

- **Des capacités cachées.** Les savoirs du catalogue restent la mécanique du jeu (le feu réchauffe
  et lève le plafond de population, l'abri permet de bâtir, le langage donne les phrases…). Le LLM
  reçoit les capacités à leur portée décrites par ce qu'elles changent, jamais par leur nom.
- **Des pistes entrevues.** À chaque carrefour, il imagine jusqu'à 4 découvertes (`"kind":
  "discover"`) : un nom bien à eux, une phrase, un emoji, la capacité qu'elle donne (ou `none` pour
  une invention qui n'apporte qu'un effet) et ses fondations parmi ce qu'ils ont déjà acquis. Puis
  il choisit celle qu'ils cherchent. Les autres restent **entrevues** : dans l'arbre en pointillé,
  et dans le panneau, où le joueur peut les enseigner. Six au plus attendent à la fois.
- **Le jeu vérifie tout.** Une capacité hors de portée, déjà promise par une autre piste ou
  inventée fait écarter la découverte ; une fondation inconnue est retirée ; un nom déjà pris est
  refusé. Les prérequis (le palier précédent du levier) et les prix restent ceux du jeu.
- **Des noms qui restent.** Une capacité trouvée par une piste garde son nom partout : journal,
  arbre, axes de la civilisation, prières, ce que le LLM sait d'eux. La fiche d'une découverte faite
  dit, en bas, comment notre histoire l'a appelée, avec sa date et sa source.
- **Sans LLM**, le catalogue historique sert de secours, noms compris. Le panneau montre alors ses
  cartes datées, comme avant ; dès que le LLM a entrevu une piste, il ne montre plus que les siennes.

## Une expérience : jusqu'où un esprit les mène

Le jeu est une expérience de civilisation : selon le modèle qui pense pour eux, jusqu'où un peuple
va-t-il avant de péricliter ? Pour que la réponse dise quelque chose du modèle, le jeu le laisse
vraiment décider, et note tout (`src/sim/run.ts`).

- **Des leviers, pas une route.** Les 32 savoirs se rangent en 12 leviers, qu'on monte palier par
  palier (`LEVERS`, `src/sim/catalog.ts`) :

  | Levier | Paliers |
  | --- | --- |
  | Cueillir et pêcher | cueillette, pêche |
  | Cultiver et élever | agriculture, élevage |
  | Bois et pierre | bois, pierres |
  | Outils | pierre taillée, hache polie, roue |
  | Feu | feu, cuisson |
  | Conserver | poterie, greniers |
  | S'abriter et se vêtir | abris, couture, brique crue |
  | Parler | protolangage, langage articulé |
  | Signes et écriture | symboles, entailles, jetons, écriture, rébus, alphabet |
  | Transmettre | montrer le geste, apprentis, école |
  | Croire | rites, sanctuaire de pierre, temple |
  | Raconter et créer | récits, art |

  Le premier palier de chaque levier est ouvert dès le premier jour. Un peuple peut dresser un temple
  avant d'allumer un feu, et en vivre, ou en mourir : sans feu, il a froid et ne dépasse pas 4 âmes ;
  sans bois, son feu n'a rien à brûler.
- **Un prix unique.** La n-ième découverte coûte le n-ième plus petit prix du catalogue, quelle
  qu'elle soit (`IDEA_STEPS`, et `LESSON_STEPS` pour l'inspiration d'une leçon). Aucun ordre n'est
  plus rapide qu'un autre : seul le choix sépare les peuples.
- **Pas de rattrapage** : voir « Le peuple choisit sa voie dès le premier jour ».
- **Une fiche par peuple** : le temps passé par chaque modèle à le mener, ses choix appliqués, ses
  réponses illisibles et ses choix refusés, le plus haut rang atteint, et **chaque aide du
  créateur** (leçons, cadeaux, mannes, idées soufflées). Quand le peuple s'éteint, la fiche rejoint
  la « Mémoire des mondes » (200 peuples au plus).
- **Les esprits comparés.** Au bas de la « Mémoire des mondes », une barre par modèle, à la même échelle :
  jours vécus (médiane et record), puis peuples menés, âmes, rang, aides moyennes, part de choix valides. Un peuple compte pour le modèle qui l'a mené le plus longtemps. Un peuple très aidé
  en dit moins sur son esprit : pour une mesure propre, n'aide pas.

### Le banc d'essai

`pnpm bench` joue les mêmes îles avec plusieurs modèles d'un même serveur compatible OpenAI, sans
écran (`scripts/bench.ts`, réglages dans `tests/bench.test.ts`) :

```sh
BENCH_URL=http://localhost:11434 BENCH_MODELS=llama3.2:3b,qwen2.5:7b pnpm bench
```

| Réglage | Par défaut | Rôle |
| --- | --- | --- |
| `BENCH_URL` | — | le serveur, devant `/v1/…` (Ollama, LM Studio, ou `http://localhost:5173/llm/claude` avec `pnpm dev` pour un abonnement) |
| `BENCH_MODELS` | — | les modèles comparés, séparés par des virgules |
| `BENCH_SEEDS` | `1,2,3` | les îles |
| `BENCH_DAYS` | `120` | l'horizon, en jours de jeu |
| `BENCH_CALLS` | `400` | le plus de requêtes qu'un peuple peut coûter |
| `BENCH_OUT` | `bench-results.json` | le détail de chaque peuple |

Les conditions sont les mêmes pour tous : un seul modèle du début à la fin, aucune aide du
créateur, aucune mémoire des peuples d'avant, et le temps s'arrête pendant que le modèle réfléchit
(un serveur lent n'est pas un moins bon stratège). Un peuple s'arrête à sa chute, à l'horizon, ou
quand son budget de requêtes est épuisé. Le tableau classe les modèles par peuples encore en vie,
puis par jours vécus (médiane) ; il donne aussi les âmes et le rang record, les savoirs, la part de
choix valides et les requêtes faites. **Chaque requête est un vrai appel au serveur** : modèles ×
îles peuples, jusqu'à `BENCH_CALLS` requêtes chacun.

![Le village-fille et sa caravane](village-fille.webp)

## Le visage d'une civilisation, sur huit axes

Religion, politique, démographie, techniques, sciences, économie, arts et lettres, société et droit.
Les axes sont un **portrait**, pas une route à suivre : il n'y a ni étape imposée, ni total à atteindre.

- Chaque savoir appris et chaque invention, coutume ou édifice de leur cru compte pour **un pas**
  sur son axe, sous son propre nom (`SKILL_AXIS` pour les savoirs, l'axe choisi par le LLM pour le reste).
- Les barres comparent les axes entre eux : le panneau dit vers quoi le peuple penche. Un peuple
  de chanteurs et un peuple de maçons sont deux civilisations entières.
- **Le créateur** peut attirer leur regard vers un axe (20 ✨), dès le premier jour. Ils restent libres.
- **Quand le LLM se tait**, le jeu puise dans 96 étapes datées et sourcées de notre histoire (`src/sim/axes.ts`).

## Le brouillard et les explorateurs

Au premier jour, le peuple ne connaît que la clairière où il s'est éveillé : le reste de l'île est
sous les nuages (`state.seen`, `tickFog` et `startExplore` dans `src/sim/sim.ts`).

- Chacun voit à trois cases autour de lui ; ce qui n'a jamais été vu ne peut pas être exploité.
- Quand il manque quelque chose que personne n'a encore trouvé, quelqu'un part voir plus loin.
- Les **curieux** et ceux qui **rêvent d'horizons** y vont d'eux-mêmes, travail ou pas, et voient
  plus loin (quatre cases). Avoir découvert soixante cases réalise ce rêve.
- Le jour où tout est vu, le journal le dit et le brouillard disparaît. Les mondes d'avant cette
  version sont considérés comme déjà parcourus.

![Quelqu'un avance dans l'inconnu, et les nuages s'écartent](brouillard.webp)

### Les nuages, et comment ils s'en vont

Un nuage n'est pas un solide : c'est un amas de touffes molles, tournées vers l'œil, dont les bords
se perdent (`src/render/veil.ts` dit où elles sont, `FLUFF_FS` dans `src/render/engine/shaders.ts`
les peint).

- **Quatre touffes** sont calculées une fois au lancement (`src/render/assets/fluff.ts`) : pour
  chaque point, vers où la surface se tourne, son épaisseur, et les creux entre les bosses. La même
  touffe sert donc à midi et au clair de lune ; un bruit en mouvement en ronge les bords.
- **Dessous, une brume** couvre le sol, l'herbe et la mer (`u_veil`, un point par case) : rien de ce
  que personne n'a vu ne transparaît entre deux nuages.
- **Ils sont poussés** par la personne qui arrive, un peu déviés par le vent : le nuage se soulève,
  s'étale, se défait en lambeaux et fond, en 2,7 à 3,6 secondes. La vague part du plus proche
  (0,13 seconde par case) ; personne n'attend plus de quatre secondes.
- **Les arbres sortent de la brume** en silhouettes pâles, puis prennent leurs couleurs.
- Vérifié dans `tests/veil.test.ts` : ils couvrent tout l'inconnu et rien d'autre, s'ouvrent de
  proche en proche, ne reviennent jamais en arrière et ne bougent pas quand rien n'est découvert.

### Ce qu'on entend

Aucun fichier audio : tout est calculé en direct, à partir d'oscillateurs et de bruit. Le son ne
fait que lire la partie ; il n'y change jamais rien.

- **Les gestes s'entendent quand ils touchent.** L'image et le son comptent le même temps : la hache
  sonne quand elle entre dans le bois, le pas quand le pied se pose (herbe, sable, neige ou pavé).
  32 bruits en tout, du tour de potier à l'arbre qui tombe.
- **De là où l'on regarde.** Chaque bruit vient de son côté de l'image. De près on entend le grain,
  de loin il s'assourdit et prend l'écho ; du ciel il ne reste que le vent.
- **Les lieux vivent seuls** : l'eau du puits et des bains, les abeilles, les moutons, les poules, le
  bœuf, l'écho de l'école, le souffle de ceux qui dorment.
- **Le temps qu'il fait** : rafales, feuillages, ressac près de la côte, pluie et tonnerre ; la neige
  étouffe tout sauf la musique.
- **14 bêtes, chacune à son heure** : merle à l'aube et au crépuscule, coucou au printemps, pigeon et
  martinets l'été, corneilles à l'automne, mouettes sur la côte, chouette et grillons la nuit, loup
  au loin l'hiver, coq au réveil dès qu'on élève des bêtes.
- **Des voix** : une par personne, pour la vie. Elles suivent les voyelles de ce qui est écrit,
  montent quand on demande, et sont plus aiguës chez les enfants.
- **De vrais morceaux** (`compose` dans `src/audio/score.ts`) : une ouverture, un thème qui revient,
  un passage du milieu, une fin. La saison choisit le mode, la nuit et le deuil ralentissent, le rang
  ajoute des instruments (flûte et bois au campement, puis lyre, tambour, cordes et cloches). Chaque
  village a **sa mélodie**, tirée de sa graine, qui revient environ une fois sur deux. Entre deux
  morceaux, 40 à 150 secondes sans musique.
- **On danse en mesure** : à la veillée, la musique part sur le pas des danseurs, et ne s'en écarte pas
  de plus d'une image.
- **L'oreille s'habitue** : un bruit qui se répète s'efface peu à peu. 72 voix au plus, avec une part
  réservée à la musique et une autre aux nouvelles.
- Vérifié dans `tests/score.test.ts`, `tests/noises.test.ts` et `tests/sound.test.ts`.

## Un monde immense à découvrir

Au-delà de l'île, le monde est immense : jusqu'à **150 sites** sur plusieurs terres et archipels,
tirés de la graine (`relief`, `makeSites` dans `src/sim/realm.ts`). La carte d'autrefois, avec sa
grande terre et ses 27 sites, n'en est plus qu'une région : celle du foyer. Et au début, le peuple
n'en connaît rien : tout est sous les nuages, comme sur l'île.

- **Le brouillard du monde** est une grille de 40 × 40 cases (`realm.charted`, sauvegardée) ; un
  site est connu (`site.known`) dès que sa case a été vue. Les pionniers ne partent que vers un
  site connu, et ton souhait (« vers la côte ») ne choisit que parmi eux.
- **Ce qui lève le brouillard** : le regard depuis l'île, dès qu'elle est entièrement parcourue ou
  qu'un ponton est bâti (plus loin avec le ponton) ; chaque village-fille, autour de lui, un peu
  plus à chaque rang ; les pionniers, le long de leur route ; et les explorateurs.
- **Les explorateurs** partent d'eux-mêmes, du foyer comme des villages-filles : une poignée de
  gens en barque vont un peu au-delà du bord du monde connu, voient ce qui s'y trouve, et
  reviennent le raconter (« Les explorateurs reviennent : ils ont vu une côte et deux forêts. »).
  Jamais de départ en hiver ; une barque du foyer à la fois, quatre en mer au plus.
- **Ceux qui rêvent d'horizons** et les **curieux** les y poussent : avec un seul d'entre eux, le
  foyer envoie une expédition tous les quatre jours ; avec cinq, un peu plus d'une par jour ; sans
  aucun, tous les huit jours. L'expédition part à l'appel de l'un d'eux, qui en garde le souvenir ;
  chaque retour compte pour son rêve (dix cases, et quinze par terre découverte).
- **La mer garde parfois une barque** (une sur vingt, sur le chemin du retour) : le village
  s'attriste, mais ce qu'ils avaient vu reste connu. Personne ne quitte réellement le village :
  comme les pionniers des villes, les explorateurs sont des nombres.
- **La carte du monde** se parcourt : on la fait glisser, on zoome à la molette, à deux doigts, avec
  les boutons ou les touches (flèches, `+`, `-`, et `0` pour revenir sur leur île). Vus de loin, les
  villages ne montrent plus que leur nom.
- **Les anciennes sauvegardes** gardent tout : leurs sites sont les premiers du nouveau monde, sous
  les mêmes numéros et aux mêmes places, leurs villages et leurs pionniers aussi. Leur ancienne
  carte était visible en entier : toute la région du foyer est donc connue, et les terres
  lointaines attendent sous les nuages.
- **Mesuré sans LLM** (`pnpm pacing:long`) : 18 % du monde connu vers 8 h, 40 % vers 16 h, 58 %
  vers 24 h, 92 % vers 40 h ; tous les sites sont habités vers 55 h. Le brouillard ne
  retarde pas les rangs : à chaque heure, il y a bien plus de terres connues que de villages.

![Le monde sous les nuages](monde-brouillard.webp)

## Un monde qui peut tuer

Le monde n'est plus seulement doux : un peuple peut **s'effondrer et s'éteindre** (`src/sim/doom.ts`).

- Chaque colon a une **santé**. Le ventre vide (deux jours environ), le froid de la nuit et la
  fièvre l'usent ; enfants et anciens s'usent plus vite ; elle remonte dès que tout va bien. À zéro,
  il meurt.
- Des **cataclysmes** frappent sans prévenir, à partir du dixième jour puis tous les 10 à 20 jours :

  | | | Ce qu'il fait |
  | --- | --- | --- |
  | 🥀 | Famine | buissons et champs à nu trois jours, les trois quarts des réserves perdus |
  | 🥶 | Hiver meurtrier | en hiver : une nuit sans feu ni toit coûte un tiers de la santé |
  | 🌪️ | Tempête | jusqu'à trois bâtiments à terre, du bois emporté, des blessés |
  | 🔥 | Incendie | bâtiments en cendres, bois et vivres brûlés, des blessés |
  | ☠️ | Épidémie | la moitié du village malade trois jours, d'une fièvre qui tue |
  | 🌋 | Tremblement de terre | la moitié des bâtiments effondrés, des blessés |
  | 📉 | Crise | dès les jetons de compte : la moitié des réserves envolée, l'humeur en berne |
  | ⚔️ | Pillards | à partir de huit habitants : greniers vidés, des morts |
  | 🗡️ | Guerre entre les siens | un peuple nombreux et malheureux se déchire |

- Un peuple qui perd la moitié des siens connaît un **effondrement** ; quand il ne reste plus
  personne (ou qu'un dernier survivant reste seul trois jours), c'est **la fin** : le monde s'arrête.
- Deux égards demeurent : rien ne tue pendant les deux premiers jours, et rien ne frappe ni ne tue
  pendant ton absence.
- Mesure sans LLM, avec un créateur attentif : un peuple bien tenu traverse cent heures de jeu et
  atteint encore le rang de métropole.

### La dernière page

![La dernière page d'un peuple](fin.webp)

Les feux s'éteignent, le village reste seul cinq secondes, puis sa page s'ouvre (`src/ui/fallen.ts`), sur
une image du village tel qu'il est. Tout y est lu dans ses livres, rien n'est écrit d'avance
(`src/sim/saga.ts`) :

- **Leur histoire** : neuf dates au plus, de leur premier matin à la dernière personne. Chacune est choisie
  pour ce qu'elle dit que les autres ne disent pas encore, et pour le bout de leur vie dont on n'a encore
  rien raconté. Un jour écrit dans le journal et dans les annales n'est dit qu'une fois, avec leurs mots.
- **Leurs visages** : les soixante derniers à être partis, avec ce qui les a emportés. Les plus anciens, dont
  on n'a pas gardé les traits, sont comptés.
- **Ce qui les a emportés**, cause par cause, avec ce qu'ils n'ont jamais appris et qui les aurait aidés.
- **Ce qu'ils laissent**, leurs derniers mots, leur conseil au peuple suivant, et leur place parmi ceux d'avant.

### Les ruines

![Le même village, au jour 124 puis trente ans après](ruines.webp)

« Voir les ruines » mène au même endroit, un matin d'été, trente ans plus tard. Les toits se sont ouverts, le
lierre tient les murs, la mousse et le soleil ont mangé les couleurs, l'herbe a repris les rues et des arbres
ont poussé dans les maisons. Il ne reste de l'interface qu'une plaque : relire leur histoire, ouvrir le menu
ou veiller sur un nouveau peuple. La partie se garde comme une autre, et la reprendre rouvre leur page.

## La mémoire des mondes

Le jeu apprend d'une partie à l'autre (`src/save/lore.ts`, menu « Mémoire des mondes »).

![La mémoire des mondes](memoire.webp)

C'est un album (`src/ui/lore.ts`) : le peuple d'aujourd'hui et ce qui lui reste à vivre pour battre le
record, une page par peuple disparu (son plus haut rang, ses jours, ce qui l'a emporté, ses derniers mots,
sa leçon), puis ce qui tue le plus souvent, avec les leçons de chaque cause.

- Chaque première mort d'une cause, chaque effondrement et chaque fin laissent une **leçon** tirée
  des faits : le jour, la saison, les réserves, et ce que le peuple ne savait pas et qui l'aurait
  protégé. Quand un peuple s'éteint, son LLM écrit en plus ses derniers mots et sa propre leçon.
- Cette mémoire est rangée avec les réglages (donc recopiée sur le disque par le serveur) : elle
  survit à une nouvelle partie, à un autre navigateur et à une réinstallation.
- Le peuple suivant en hérite : son esprit **relit ces leçons avant chacun de ses choix**, il entend
  la légende du dernier peuple disparu, et même sans LLM il cherche d'abord ce qui a manqué aux
  précédents (du feu et des toits si l'on est mort de froid).

## Des colons qui ont chacun leur rêve

En plus de son caractère (huit tempéraments, hérités des parents sept fois sur dix), chaque colon
naît avec une **aspiration** tirée au hasard : horizons, bâtir, comprendre, grande famille, sacré,
terre, chansons, être deux. Elle figure sur sa fiche, dans ce que le LLM sait de lui quand il parle,
et dans ce que l'esprit du peuple sait de ses membres quand il choisit sa voie. Le jour où la vie la
lui donne, il en garde un souvenir, le journal le dit et son humeur monte (`src/sim/people.ts`).

## Du campement à la mégalopole

Pendant une trentaine d'heures à ×1, **chaque habitant a un visage et un nom**, jusqu'à trente-quatre. Au-delà,
une foule grandit derrière eux et ceux que l'on voit deviennent un **échantillon** (jusqu'à quarante
visages à l'écran, des millions d'habitants dans le compteur). Elle croît au rythme de ce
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
| 🧺 bourg | 150 | un marché | Tell Brak, 50 ha, 5 500 à 8 250 habitants ([Oates et al. 2007](http://nrs.harvard.edu/urn-3:HUL.InstRepos:4269009), [McMahon 2020](https://link.springer.com/article/10.1007/s10814-019-09136-7)) |
| 🏘️ ville | 2 500 | un puits, 2 villages-filles | le mur et la tour de Jéricho, vers 8000 av. J.-C. ([Bar-Yosef 1986](http://nrs.harvard.edu/urn-3:HUL.InstRepos:12211567)) |
| 🏛️ cité | 40 000 | une grande halle, 4 filles dont un bourg | Uruk, 250 ha, quelque 50 000 habitants ([McMahon 2020](https://link.springer.com/article/10.1007/s10814-019-09136-7), [LWL-Museum](https://www.lwl.org/uruk/start_html/html/3xx/uruk-ausstellung/die-ausstellung/stadt-und-buerokratie-lang=en.html)) |
| 🌆 métropole | 1 000 000 | une maison des écrits, 7 filles dont 2 villes | la « cité-mère » ; Rome, un million ou 450 000 ([Storey 1997](https://doi.org/10.1017/S0003598X00085859)) ; Chang'an ([Univ. of Washington](https://depts.washington.edu/silkroad/exhibit/tang/essay2.html)) |
| 🌃 mégalopole | 20 000 000 | 10 filles dont 3 cités | Gottmann, 1961 : 37 millions d'habitants du New Hampshire à la Virginie ([EBSCO](https://www.ebsco.com/research-starters/social-sciences-and-humanities/megalopolis)) |

Le jeu est une miniature (deux êtres fondent une civilisation) : les premiers seuils le sont
aussi, et chaque fiche donne les vrais chiffres avec leur incertitude.

### Les pionniers et la carte du monde

Au-delà de l'île, un monde tiré de la graine : jusqu'à 150 sites (côte, vallée du fleuve,
plaine, forêt, collines, île), chacun avec sa fertilité, sa spécialité et le rang qu'il peut
porter, que le peuple découvre peu à peu (voir « Un monde immense à découvrir »). Quand un foyer se sent à l'étroit pour son rang et qu'il en a les moyens, des **pionniers**
se préparent : ils prennent des provisions, attendent un beau matin (jamais en hiver, jamais
pendant un malheur), voyagent quelques jours en radeau ou en barque (plus rapide ; les îles demandent un
ponton), et fondent un village sur le meilleur site libre qu'ils connaissent, ou renforcent un village-fille encore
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
- Les tout premiers pionniers s'installent à l'autre bout de l'île : leur **hameau** se voit comme
  un vrai petit village (un toit pour trois ou quatre têtes, un champ pour quatre, un feu, des
  habitants qui vont et viennent, 16 âmes au plus), sur un terrain de trois cases autour de son
  feu que le village lui laisse.
- Quand le village a grandi jusqu'à sa porte (une maison à sept cases ou moins de son feu), que
  le hameau a au moins huit jours et que ce voisinage dure trois jours, les deux **fusionnent** :
  le hameau devient un quartier, ses toits et ses champs sont désormais ceux du village, ses
  habitants aussi, et son nom reste sur le lieu. Il compte toujours parmi les villages-filles
  fondés ; les pionniers suivants traversent l'eau.
- Leurs **noms** sont demandés au LLM en une seule requête pour tous les lieux en attente,
  pendant le voyage ; sans réponse, le jeu puise dans ses propres listes.
- La **« Carte du monde »** (bouton 🗺️) montre terres et mers, sites connus, villages avec leur
  rang, routes, pionniers, explorateurs et caravanes en mouvement, et des nuages sur ce que nul
  n'a vu. À côté (dessous, sur téléphone), trois listes : les **villages**, du plus grand au plus
  petit, ceux qui sont **en route**, et de quoi leur **montrer la voie**. Choisir un lieu, sur la
  carte ou dans une liste, y mène l'œil et ouvre sa fiche dans la même colonne, sans rien cacher de
  la carte : sa carte postale, ce qui lui manque pour grandir, sa mère et ses filles. Quand des
  pionniers arrivent pendant qu'on lit leur fiche, elle devient celle du village qu'ils fondent.
  De là, on entre dans n'importe quel village.

### Entrer dans un village

![Baie-des-Mouettes, un village-fille au bord de la mer](entrer.webp)

Tous les villages de la carte se visitent (`src/sim/towns.ts`) : « Entrer dans le village » sur sa fiche,
ou un double-clic, sur la carte comme sur le hameau de l'île. La flèche en haut à gauche ramène au premier
village, et dit s'il s'y est passé quelque chose entre-temps.

- **Un vrai village.** Tant que personne ne le regarde, un village-fille n'est que quelques nombres. Le jour
  où tu y entres, il devient un monde comme le premier : sa terre (la mer d'un côté sur une côte, un fleuve,
  une forêt…), ses toits, ses familles, son journal, sous les mêmes règles de vie. Son passé est rejoué à
  grands traits depuis le soir de sa fondation : unions, naissances, adieux, bâtiments.
- **Ce que disait la carte reste vrai** : autant d'habitants, le même rang, la même spécialité. On y voit
  trente visages au plus ; les autres sont sa foule.
- **On y retrouve les siens.** Qui a quitté le premier village y est, avec son caractère, son carnet et ses
  souvenirs. Quand le hameau de l'île rejoint le village, ses habitants gardent leur visage.
- **Un seul peuple.** Savoirs, outils, croyance et inspiration sont communs : ce que tu enseignes là-bas est
  su partout le soir même. Une visite ne rapporte ni idées ni inspiration, et rien de grave n'arrive là-bas.
- **Le premier village continue** pendant ce temps, à la même vitesse ; personne n'y meurt, et personne
  que tu connais n'en part sans toi, comme lorsque le jeu est fermé.
- **Chaque village est gardé** comme tu l'as laissé, avec la partie ; à la visite suivante, il a vécu les
  jours écoulés. Au-delà de 32 villages visités, le plus anciennement vu sera redessiné à la prochaine visite.

De proche en proche, l'agriculture a traversé l'Europe à 0,6–1,3 km par an
([Pinhasi, Fort & Ammerman 2005](https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.0030410)).

**Le long jeu, mesuré** (`pnpm pacing:long`, sans LLM, médianes sur trois graines) :

| Rang | Heures du village |
| --- | --- |
| hameau | 2 h |
| village | 3 h 30 |
| bourg | 15 h |
| ville | 24 h |
| cité | 46 h |
| métropole | 90 h |
| mégalopole | au-delà de 120 h |

La première fille est fondée vers 6 h 30, la cinquième vers 22 h, et tous les sites sont habités vers 55 h.
Le rattrapage hors ligne rend deux heures au plus par absence : les derniers rangs se gagnent sur des
semaines. Un peuple laissé seul avance au même pas : le créateur guide et bénit, il ne presse pas.

## Architecture

| Dossier | Rôle |
| --- | --- |
| `src/sim/` | Simulation pure et déterministe (aucun DOM) : monde, colons (`people.ts`), saisons et aléas (`seasons.ts`, `life.ts`), histoire du peuple (`history.ts`), sauvegarde. Tout l'état est un objet JSON. |
| `src/sim/daily.ts` | Leurs journées : à quoi chacun passe son temps, veillée, fêtes. S'appuie sur les liens (`bonds.ts`), les objets (`things.ts`), les petites tâches (`chores.ts`) et leurs paroles (`talk.ts`). |
| `src/sim/catalog.ts` | Savoirs, en données, avec dates, faits et coûts. |
| `src/sim/workshops.ts`, `src/sim/tools.ts`, `src/sim/keepers.ts` | Les lieux du village, les outils, et les gens qui tiennent les uns et fabriquent les autres. |
| `src/sim/ranks.ts`, `src/sim/realm.ts` | Rangs et population au-delà des colons visibles ; carte du monde, villages-filles, pionniers, commerce. |
| `src/sim/towns.ts` | Les villages-filles où l'on entre : leur terre, leur passé rejoué, ce qu'ils partagent avec le premier village, ce qu'un fichier en garde. |
| `src/llm/` | Détection, client, esprit (`Mind`), répliques par lots (`chatter.ts`), chronique (`scribe.ts`), consommation (`usage.ts`). |
| `server/` | Relais LLM (`relay.ts`), outils en ligne de commande (`cli-agents.ts`), serveur autonome (`standalone.ts`). |
| `src-tauri/` | L'application à fenêtre (Rust, Tauri) : elle lance le serveur de `server/` avec le Node embarqué, ouvre la fenêtre dessus, et se met à jour (`src/main.rs`). |
| `src/render/engine/` | Moteur 3D WebGL 2 : maillages en code (`mesh.ts`), nuanceurs (`shaders.ts`), ombres, eau, herbe et post-traitement (`stage.ts`). |
| `src/render/assets/` | Les modèles : maisons, monuments, nature, objets, colons et bêtes. |
| `src/render/` | Ce qu'on voit d'une partie : terrain (`land.ts`), plan de ville (`town.ts`), scène (`scene.ts`), colons animés (`folk.ts`), leur démarche (`gait.ts`) et leurs traces (`tracks.ts`), heure et saisons (`sky.ts`), caméra et point de vue (`camera.ts`, `lookout.ts`), bulles et noms (`overlay.ts`, `bubbles.ts`) ; la carte du monde (`worldmap.ts`), son sol et ses nuages (`worldscape.ts`), ses miniatures (`miniatures.ts`) ; les nuages de l'inconnu et leur départ (`veil.ts`). |
| `src/audio/` | Son entièrement synthétisé (Web Audio) : table de mixage (`sound.ts`), instruments (`kit.ts`), temps et bêtes (`air.ts`), gestes et lieux (`foley.ts`), voix (`voices.ts`), nouvelles (`events.ts`), composition (`score.ts`) et musiciens (`band.ts`). Ce que l'image dit à l'oreille : `scape.ts`, rempli par `src/render/noises.ts`. |
| `src/render/studio.ts` | Photographie les modèles pour les icônes, les portraits et la carte du monde. |
| `src/ui/` | Interface DOM autour du canvas : écran de jeu (`hud.ts`), réserves et tendances (`stores.ts`), grands moments (`herald.ts`), liste des habitants (`roster.ts`), fiche d'un colon (`person.ts`) et son carnet (`diary.ts`), bâtiments et outils (`works.ts`), promenade du regard (`stroll.ts`), gazette (`gazette.ts`), mémoire des mondes (`lore.ts`), dernière page d'un peuple et plaque de ses ruines (`fallen.ts`), carte du monde (`atlas.ts`, et ce qu'elle dit dans `places.ts`), passage d'un village à l'autre (`passage.ts`), fenêtres et questions (`dialog.ts`), taille de l'interface (`size.ts`), bulles d'aide (`tips.ts`), touches (`keys.ts`), icônes (`icons.ts`) et petits dessins (`drawn.ts`). |
| `scripts/pacing.ts` | Mesure du rythme par profils de joueur. |
| `scripts/rem.ts` | Convertit les pixels des feuilles de style en `rem`, pour que toute l'interface change de taille d'un coup. |

TypeScript strict, Vite, Vitest. Aucun fichier de modèle, de texture ni de son : seuls le logo, deux
polices et le grain du papier sont des fichiers.

## Sources

Chaque fiche du jeu, savoir, lieu ou outil, renvoie à sa source (`src/sim/sources.ts`). Parmi les principales :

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

## Arbre des savoirs dynamique

L'arbre s'ouvre par le bouton « 🌳 Savoirs » du quai, en bas à droite, ou par la touche `S`
(qui le referme aussi ; sans effet pendant qu'on écrit, sous un autre dialogue ou pendant
la visite guidée). Le bouton reste caché jusqu’au premier savoir acquis ; il porte le nombre
de savoirs acquis, son infobulle le détail (« 12 acquis · 1 en cours · 3 entrevus »), et il luit un
instant à chaque nouvelle acquisition. Dans le panneau de droite, la recherche en cours
est elle-même un bouton : il ouvre l'arbre centré sur ce nœud, cerclé d'or, sa lignée
éclairée.

En haut, **ce qu'ils cherchent aujourd'hui** : le sujet, pourquoi, où ils en sont, et les visages
de celles et ceux qui y réfléchissent à cet instant (cliquer sur un visage mène auprès de la
personne). À côté, leurs quatre dernières trouvailles et le jour où elles sont venues ; cliquer
sur l'une d'elles la montre à sa place dans l'arbre.

Dessous, l'arbre est une carte, une colonne par profondeur, où chaque fondation est un lien ;
survoler une découverte (ou l'atteindre au clavier) éclaire sa lignée, cliquer ouvre sa fiche,
faire glisser déplace la carte. Ce qui ne repose sur rien et ne porte rien (les créations sans
`requires`) ne s'empile plus au bord de l'arbre : c'est la liste « Leurs propres idées », sous la
carte, la plus récente d'abord. La teinte dit la nature (savoir, outil, invention, coutume,
édifice, voie), un bord en pointillé, une découverte seulement entrevue ; les pastilles comptent
chaque nature et ne montrent qu'elle quand on en choisit une. La fiche d'une découverte ouverte
depuis le journal ou une annonce mène aussi à « Sa place dans l'arbre ».

Chaque œuvre de leur cru a son image, tirée de ses mots (`src/sim/pictures.ts`) : une « Fête des
moissons » montre des épis, une « Tour des étoiles » une longue-vue. Le nom parle d'abord, puis
le domaine de civilisation, puis la description ; un édifice a l'image de ce qui est bâti sur
l'île. Rien n'est enregistré ni demandé au LLM : les mêmes mots donnent toujours la même image.

Les savoirs
archéologiques conservent leurs prérequis, sous les noms que le peuple leur a donnés ; pour ses
découvertes et créations libres, le LLM choisit les noms des fondations déjà acquises dans
`requires`. Pour une entreprise, une fondation inconnue ou une auto-dépendance fait refuser la
proposition ; pour une découverte, elle est simplement retirée. Les liens sont conservés dans les étapes de
civilisation et les sauvegardes. Les anciennes créations sans liens restent des
racines indépendantes : aucune filiation n'est inventée rétroactivement.
L'arbre n'annonce pas de technologies futures prédéfinies. Quand le jeu choisit
à la place d'un LLM silencieux, ses découvertes y apparaissent aussi.
