<div align="center">

<img src="public/logo.svg" alt="" width="120" />

# Petit Peuple

**Un jeu de civilisation tout doux, isométrique, de plus en plus *idle*.**
Tu veilles sur un petit peuple, de ses premiers pas jusqu'à ses grandes villes.

[![Dernière version](https://img.shields.io/github/v/release/Wifsimster/petit-peuple?label=version&color=e0a322)](https://github.com/Wifsimster/petit-peuple/releases/latest)
[![Tests et publication](https://img.shields.io/github/actions/workflow/status/Wifsimster/petit-peuple/release.yml?branch=main&label=tests)](https://github.com/Wifsimster/petit-peuple/actions)

### [⬇️ Télécharger pour Windows](https://github.com/Wifsimster/petit-peuple/releases/latest/download/PetitPeuple-x64.msi)

<sub>PC Intel ou AMD · rien d'autre à installer · se met à jour tout seul</sub>

![Une ville de Petit Peuple](docs/ville.png)

</div>

## Le jeu en quatre idées

| | |
| :-: | --- |
| 🌱 | **Tu es leur créatrice, ou leur créateur.** Deux petits êtres naissent sans rien savoir : tu leur transmets leurs premiers savoirs. |
| ✨ | **Ta seule monnaie est l'inspiration.** Elle monte seule ; tu la dépenses pour enseigner, offrir un outil ou faire un petit miracle. |
| 🏡 | **Ils vivent leur vie sans toi.** Ils cueillent, bâtissent, ont des enfants, cherchent par eux-mêmes. Plus ils en savent, moins tu as à faire. |
| 📜 | **Leur histoire suit la nôtre, puis devient la leur.** De la pierre taillée à l'écriture, chaque étape vient de l'archéologie. Ensuite, ils choisissent seuls. |

## En images

| | |
| :-: | :-: |
| ![Le menu](docs/menu.png) | ![L'introduction](docs/introduction.png) |
| **Un vrai menu** : continuer, nouvelle partie, charger, paramètres | **Une introduction** courte, puis une visite guidée facultative |
| ![L'hiver](docs/hiver.png) | ![La fiche d'un colon](docs/colon.png) |
| **Un monde qui résiste, doucement** : saisons, aléas, anciens | **Des colons qui sont quelqu'un** : caractère, métier, famille, mémoire |
| ![Le sanctuaire](docs/sanctuaire.png) | ![La civilisation](docs/civilisation.png) |
| **Le sanctuaire** : leur parler, à l'écrit ou à la voix, leur souffler des idées | **Huit axes de civilisation**, chacun avec son histoire et ses sources |
| ![La carte du monde](docs/carte.png) | ![Les parties](docs/parties.png) |
| **Des pionniers** fondent des villages, jusqu'à la mégalopole | **Des sauvegardes sur ton disque**, automatiques et manuelles |

## Ce que tu y trouves

- 🗿 **32 savoirs dans l'ordre de l'archéologie**, du Paléolithique à l'âge du bronze. Chaque carte donne sa date, le fait qui la fonde et sa source.
- 🧠 **Un peuple qui te répond.** Le jeu détecte tout seul un assistant déjà connecté sur ta machine (Claude, Codex, GitHub Copilot, Ollama, LM Studio…), sans clé d'API. Sans assistant, il joue « à l'instinct ».
- 🙏 **Une croyance et un nom qu'ils se donnent**, et qu'ils changent à chaque grande étape.
- 🌍 **Une civilisation complète** : religion, politique, démographie, techniques, sciences, économie, arts, société. Après l'écriture, c'est eux qui inventent la suite.
- 🏙️ **Du campement à la mégalopole** : neuf rangs, des pionniers qui partent fonder des villages, une carte du monde.
- 💾 **Rien ne se perd** : la partie s'enregistre sur ton ordinateur toutes les 5 secondes, avec trois sauvegardes automatiques et autant de manuelles que tu veux (`Ctrl+S`).
- 🫶 **Un jeu gentil** : personne ne meurt de faim, de froid ni de maladie.

## Installer

| | |
| --- | --- |
| **Windows (presque tous les PC)** | [`PetitPeuple-x64.msi`](https://github.com/Wifsimster/petit-peuple/releases/latest/download/PetitPeuple-x64.msi) : double-clique, puis lance « Petit Peuple » depuis le Bureau. |
| **Sans installation** | [`PetitPeuple-win-x64.zip`](https://github.com/Wifsimster/petit-peuple/releases/latest/download/PetitPeuple-win-x64.zip) : dézippe et lance `Petit Peuple.cmd`. |
| **PC Snapdragon (ARM64)** | Les fichiers `arm64` de la [page des versions](https://github.com/Wifsimster/petit-peuple/releases/latest). Sur un autre PC, Windows les refuse. |
| **Linux, macOS** | Depuis les sources, voir ci-dessous. |

Le jeu s'ouvre dans ton navigateur ; une petite fenêtre noire reste ouverte pendant la partie. Rien n'est signé : au premier lancement, Windows peut afficher un avertissement (« Informations complémentaires », puis « Exécuter quand même »). À chaque lancement, le jeu vérifie s'il existe une version plus récente et s'installe tout seul.

## Depuis les sources

Il faut seulement Node 24 et pnpm.

```sh
pnpm install
pnpm start   # construit le jeu et l'ouvre sur http://localhost:4173
pnpm dev     # développement
pnpm test    # tous les tests
```

TypeScript strict, Vite, Vitest. Aucune dépendance à l'exécution ; images et sons sont dessinés et synthétisés par le code.

## Pour aller plus loin

📖 **[Le détail complet](docs/REFERENCE.md)** : la frise archéologique et ses sources, l'échelle des neuf rangs, les règles des pionniers, le rythme mesuré, le fonctionnement des sauvegardes et de la mise à jour, l'architecture du code.
