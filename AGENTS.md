# Guide de contribution pour les agents (`AGENTS.md`)

Ce fichier définit les conventions d'architecture, d'écriture et de style du support **Formation API REST** afin de garantir l'homogénéité des contributions sur l'ensemble du dépôt.

---

## 1. Principe directeur : privilégier les comportements par défaut d'Astro / Starlight

Ce dépôt est un **support de formation statique**, pas un portail sur mesure comme `../portail-animation-dev` :

- **Utiliser en priorité les composants et mécanismes natifs de Starlight** : `<CardGrid>`, `<Card>`, `<LinkCard>`, `<Tabs>` / `<TabItem>`, `<Steps>`, `<Badge>`, encadrés Markdown `:::note` / `:::tip` / `:::caution` / `:::danger`, `sidebar` déclarative dans `astro.config.mjs` et recherche Pagefind par défaut.
- **Éviter le code personnalisé superflu** : ne pas réécrire de composants de grilles, de cartes, de barre de titre ou de surcharges de mise en page Starlight (`components: { ... }`), et ne pas accumuler de CSS sur mesure quand le style natif Starlight convient.
- **Rester minimal lorsqu'un besoin spécifique existe** : n'ajouter du code dans `src/components/`, `src/utils/` ou `src/styles/custom.css` que si aucun comportement natif ne le couvre, sous forme d'adaptation légère réutilisant les composants et variables CSS Starlight (`--sl-*`).
- **Documenter le code et la configuration** : tout code spécifique (`src/components/`, `src/utils/`, `src/pages/`, `src/starlight/`, `src/styles/custom.css`) ou option ajoutée dans `astro.config.mjs` doit être brièvement commenté en français pour expliquer *pourquoi* il existe.

---

## 2. Stack, environnement et commandes

- **Framework :** Astro + Starlight (`base: '/formation-api-rest'`, `site: 'https://gaetan-varlet.github.io'`).
- **Gestionnaire de paquets :** `pnpm` uniquement (`pnpm-lock.yaml`).
- **Langue :** contenu, titres, commentaires de code et messages de commit en **français**.
- **Autonomie réseau :** ne jamais ajouter de dépendance CDN externe chargée à l'exécution (polices, icônes, scripts). Toute ressource (dont `@iconify-json/devicon` et `@iconify-json/lucide`) doit être embarquée localement et rendue au build.
- **Commandes :**
  - `pnpm dev` (ou `astro dev --background`, géré via `astro dev stop`, `astro dev status` et `astro dev logs`) : serveur de développement (`http://localhost:4321/formation-api-rest/`)
  - `pnpm build` : build statique dans `dist/`, optimisation des images et indexation Pagefind
  - `pnpm preview` : prévisualisation du build final (indispensable pour tester la recherche Pagefind)
- **Documentation officielle Astro :** https://docs.astro.build ([routing](https://docs.astro.build/en/guides/routing/), [composants](https://docs.astro.build/en/basics/astro-components/), [content collections](https://docs.astro.build/en/guides/content-collections/), [styles](https://docs.astro.build/en/guides/styling/)).

---

## 3. Structure du contenu et navigation

- **Organisation des cours :** `src/content/docs/` est découpé en 3 espaces alignés sur les URLs et la navigation :
  - `fondamentaux/` : tronc commun agnostique du langage (`introduction`, `protocole-http`, `architecture`) ;
  - `java/` : parcours Java / Spring Boot (`spring-boot/`, `api-rest/`, `acces-donnees/`, `fichiers/`, `securite/`, `tests/`, `deploiement/`) ;
  - `python/` : parcours Python / FastAPI (`fastapi/`, `acces-donnees/`, etc.).
- **Navigation dans la sidebar (`astro.config.mjs`) :**
  - Les parcours sont cloisonnés avec `starlight-sidebar-topics` (un onglet par parcours, `link` défini **sans** le préfixe `/formation-api-rest`).
  - L'ordre des pages et les liens *Précédent / Suivant* sont définis explicitement dans le tableau `items` de chaque parcours. Toute nouvelle page doit y être déclarée via son `slug`.
- **Contenus partagés entre parcours (`src/partials/`) :**
  - **Arborescence miroir par domaine :** ranger chaque bloc commun dans un unique fichier `src/partials/<domaine>/<concept>.md`, nommé d'après le **concept agnostique** (jamais d'après un outil ou framework).
  - **Extraction au fil de l'eau :** ne créer un partial qu'au moment où un deuxième parcours en a réellement besoin (sauf page quasi 100 % conceptuelle déjà prévue des deux côtés).
  - **Étanchéité des liens et médias :** aucun lien interne vers `/java/` ou `/python/` dans un partial (liens externes ou `/formation-api-rest/fondamentaux/.../` uniquement). Les chemins d'images relatifs sont résolus par Astro depuis le fichier partial lui-même.
  - **Rendu et sommaire automatiques :** `markdown.processedDirs` (`['./src/partials']`) active les encadrés `:::` et ancres Starlight dans les partials, et `src/starlight/merge-partial-toc.ts` fusionne automatiquement leurs titres (`getHeadings()`) dans le sommaire de droite.
- **Rester en `.md` par défaut :** n'utiliser `.mdx` que lorsque la page importe réellement un composant ou un partial (`<Tabs>`, `<Steps>`, `<Card>`, `<TechIcon>`, `<Badge>`, `<MonPartial />`, etc.). Lors de la conversion d'une page `.md` en `.mdx`, toujours supprimer l'ancien fichier `.md` pour éviter les doublons.
- **Niveaux de titres :** Starlight génère le `<h1>` à partir du `title` du frontmatter. Dans le corps des pages, commencer par `##` (`H2`) puis `###` (`H3`) sans saut de niveau.
- **Liens internes :** toujours préfixer par `/formation-api-rest/...` avec slash final (ex. `/formation-api-rest/java/spring-boot/presentation-spring/`).
- **Images et schémas :** placer les assets dans `src/assets/images/` et les référencer en chemin relatif depuis le Markdown (ex. `../../../assets/images/client-serveur.svg` depuis `fondamentaux/`, `../../../../assets/images/...` depuis `java/<module>/` ou `python/<module>/`).

---

## 4. Pédagogie, rédaction homogène et icônes

### Pédagogie : le principe avant l'outil

Avant de présenter une solution Java / Spring Boot (annotation, bibliothèque, configuration), poser le problème d'ingénierie et le principe agnostique qui la justifient, afin que le lecteur puisse transposer la démarche s'il change de langage ou de framework.

- **Séparation principe / implémentation :** ouvrir directement sur le problème universel et ses invariants, puis faire la transition vers l'implémentation Java / Spring Boot. Les premières lignes d'une page (ou d'une section introduisant un nouvel arbitrage) doivent rester exactes si l'on remplace Spring Boot par un autre framework ou langage (aucun nom de classe, d'annotation ou de plugin spécifique avant la transition).
- **Titres porteurs du principe :**
  - dans le corps des pages (`##` / `###`), nommer l'intention ou le mécanisme plutôt que le seul outil (ex. *« Corriger en local, vérifier en CI »* plutôt que *« Utilisation de Spotless »*) ;
  - pour le `title` de page (sidebar et recherche Pagefind), conserver le format `Principe (Outil)` lorsqu'il facilite la recherche directe d'une fiche ;
  - lors de tout renommage d'un titre `##` / `###`, vérifier et mettre à jour les éventuels liens internes pointant vers son ancre (`#...`).
- **Pas de modèle mécanique :** ne pas ajouter de titre *« Intention »* ni d'encadré `:::note` systématique ; intégrer le principe dans un paragraphe d'ouverture direct (3 à 5 lignes max).
- **Neutralité sur les outils :**
  - dans l'exposé du principe, ne citer **aucun outil tiers concurrent** d'autres écosystèmes ; s'appuyer uniquement sur des standards/protocoles consensuels (HTTP, SQL, Git, OIDC/OAuth2, OpenAPI, ISO 8601 / UTC…) ou des catégories génériques (*formateur automatique*, *parseur CSV*, *pool de connexions*, *serveur de bouchon HTTP*) ;
  - dans l'implémentation Java / Spring Boot, lorsqu'une bibliothèque n'est pas un standard incontesté (ex. CSV, PDF/Excel, formatage, génération de mappers, BDD/Gherkin, proxy JDBC…), la présenter explicitement comme **l'implémentation retenue ici**, sans la faire passer pour le seul choix valable.
- **Granularité :**
  - **Niveau page :** pour toute fiche centrée sur une solution technique ou une bibliothèque ; inutile sur les pages purement conceptuelles (`architecture`, `protocole-http`, `strategie-tests`…) ou purement mécaniques (`hello-world`, configuration CI pure).
  - **Niveau section (`##`) :** uniquement lorsqu'une section introduit un nouvel arbitrage d'architecture ou de conception (ex. timeouts, batching, gestion des erreurs, stratégie de cache, mode d'exécution de tests).
  - **Niveau chapitre :** ne pas créer de pages d'index artificielles si le besoin est déjà couvert par la première page du chapitre.

### Icônes SVG (`TechIcon` / `Card`)

- Utiliser exclusivement le résolveur local `src/utils/tech-icons.ts` (`@iconify-json/devicon` et `@iconify-json/lucide`) via :
  - `src/components/TechIcon.astro` pour les icônes inline dans le texte ou les tableaux (`<TechIcon name="..." />`) ;
  - `src/components/Card.astro` pour les cartes Starlight (`<Card title="..." icon="...">`) : ce wrapper minimal passe le SVG résolu au `<Card>` natif de Starlight afin de conserver intégralement son rendu et ses thèmes par défaut.
- Vérifier le contraste de toute nouvelle icône Devicon en **thème clair et thème sombre** (si une icône Devicon est monochrome trop sombre, utiliser un équivalent Lucide héritant de `currentColor` via `ICON_ALIASES` dans `src/utils/tech-icons.ts`).

### Règles rédactionnelles Markdown / MDX

- **Zéro emoji dans les titres (`##`, `###`), les titres d'encadrés (`:::tip[...]`) et les `<summary>`**.
- **Zéro emoji décoratif devant les listes à puces ou les liens** (`🌐`, `🧪`, `📘`, `🎯`, `💡`…) : utiliser `<TechIcon name="..." />` pour les icônes inline, ou un encadré natif Starlight. Les symboles `✅` / `⚠️` restent tolérés uniquement dans les schémas ASCII en blocs de code texte brut ou comparatifs.
- **Encadrés natifs Starlight obligatoires :** utiliser `:::note[Titre]`, `:::tip[Titre]`, `:::caution[Titre]` ou `:::danger[Titre]` à la place des citations `>` pour les notes, astuces et avertissements. Réserver `>` aux vraies citations.
- **Séparateurs `---` :** ne pas multiplier les filets horizontaux inutiles entre sections quand l'espacement naturel des titres `##` suffit.

---

## 5. Accessibilité (RGAA) et styles

- **Lecteurs d'écran :**
  - Privilégier le HTML sémantique natif et une hiérarchie de titres stricte sans saut de niveau.
  - Fournir un `alt` explicite sur chaque image informative et accompagner les schémas complexes d'une transcription textuelle dans un bloc `<details><summary>...</summary>...</details>`.
  - Marquer les icônes décoratives avec `aria-hidden="true"` (géré automatiquement par `TechIcon` et `Card`).
- **Contraste et navigation clavier :** vérifier la lisibilité en mode clair et en mode sombre, ne jamais transmettre une information uniquement par la couleur et préserver les indicateurs de focus natifs Starlight.
- **CSS centralisé et minimal (`src/styles/custom.css`) :** s'appuyer sur les variables Starlight (`--sl-color-*`, `--sl-card-*`, `--sl-text-*`) et conserver `custom.css` aussi court que possible.

---

## 6. Mise à jour des dépendances

- **Vérification proactive (sans gaspiller de ressources) :** lors d'une session impliquant des modifications dans le dépôt (au maximum **une fois par session**, jamais sur une simple question), vérifier localement la date du dernier commit touchant `pnpm-lock.yaml` via `git log -1 --format=%ci -- pnpm-lock.yaml`.
  - Si elle date de **moins de 72 h** : ne rien faire (aucun appel réseau).
  - Si elle date de **plus de 72 h** (ou sur demande explicite) : lancer `pnpm outdated`.
- **Si des mises à jour sont disponibles :**
  1. Pour les **mises à jour mineures / patchs** (compatibles avec `package.json`) : appliquer `pnpm update` puis lancer `pnpm build` pour valider le build complet.
  2. Pour les **mises à jour majeures** (risque de *breaking changes*) : les signaler à l'utilisateur sans les appliquer automatiquement.
  3. Préparer un **commit dédié** (ex. `chore(deps): mise à jour des dépendances`), séparé des autres modifications.
  4. **Avant de commiter, demander à l'utilisateur de vérifier** (ex. via `pnpm preview` / `pnpm dev`) qu'il n'y a aucune régression visuelle ou fonctionnelle — **en précisant les paquets mis à jour (ancienne → nouvelle version), la nature des changements et les points prioritaires à contrôler** — **sauf** si l'absence de régression peut être garantie avec certitude sans vérification humaine (ex. correctif patch interne vérifié par build et contrôle du rendu généré).
- **Version de `pnpm` (`packageManager`) :** lors d'une passe de mise à jour des dépendances, vérifier la dernière version stable publiée (`pnpm view pnpm version`) : appliquer les mises à jour mineures/patch dans `packageManager` (et resynchroniser `pnpm-lock.yaml`, `pnpm` 12+ basculant automatiquement sur la version déclarée) et signaler les versions majeures à l'utilisateur avant modification.
- **GitHub Actions (`.github/workflows/*.yml`) :** `pnpm outdated` ne couvrant pas les workflows CI, vérifier également les versions majeures et éventuelles dépréciations de runtime (ex. Node.js) des actions (`actions/checkout`, `withastro/action`, `actions/deploy-pages`) et les signaler à l'utilisateur avant modification.

---

## 7. Vérifications avant livraison

1. Vérifier qu'aucun dossier ne contient à la fois `page.md` et `page.mdx`.
2. En cas de renommage d'un titre `##` / `###`, vérifier qu'aucun lien interne vers une ancre (`#...`) n'a été cassé.
3. Exécuter `pnpm build` dans le répertoire du dépôt et vérifier que toutes les pages compilent sans erreur.
4. En cas d'ajout ou de modification d'icônes, vérifier dans le HTML généré sous `dist/` que les icônes sont bien rendues en `<svg>` (`card-tech-icon` / `tech-icon-inline`).

---

## 8. Messages de commit

- Utiliser le format **Conventional Commits** en français (`feat(scope): ...`, `fix(scope): ...`, `docs: ...`, `refactor: ...`, `chore: ...`).
- Formuler les descriptions avec un **nom** plutôt qu'un verbe à l'infinitif (ex. `ajout de ...`, `simplification de ...`, `correction de ...`).
- Privilégier des commits atomiques (un changement logique cohérent par commit).
