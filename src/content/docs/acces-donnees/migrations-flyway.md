---
title: "Migrations de schéma SQL (Flyway)"
---

:::caution[Page en construction]
Cette page pose uniquement les principes des migrations de schéma SQL versionnées. La mise en œuvre pratique avec Spring Boot et Flyway sera complétée ultérieurement.
:::

En développement local ou en test sur une base jetable, un simple script `schema.sql` rejoué sur une base vide suffit. En revanche, dès qu'une application vit en production avec des données réelles, on ne peut plus recréer les tables à zéro à chaque déploiement : le schéma de la base doit évoluer **de façon incrémentale, reproductible et versionnée**, au même titre que le code applicatif.

## Principe d'un outil de migration versionné

Un outil de migration de base de données applique au schéma SQL la même discipline que Git au code source :

- **Scripts versionnés et ordonnés :** chaque évolution du schéma (création de table, ajout de colonne, contrainte, index) est écrite dans un script SQL numéroté et versionné dans le dépôt (`V1__...`, `V2__...`, `V3__...`).
- **Table d'historique en base :** l'outil maintient une table technique dans la base qui enregistre chaque migration déjà exécutée, sa date d'application et son empreinte cryptographique (*checksum*).
- **Exécution automatique et idempotente au démarrage :** lors d'un déploiement, l'outil compare les scripts embarqués dans le livrable avec la table d'historique et n'exécute que les scripts manquants, dans l'ordre exact. Tous les environnements (local, recette, production) convergent ainsi vers exactement le même schéma.
- **Immuabilité des migrations appliquées :** un script déjà joué sur un environnement partagé ne se modifie jamais rétroactivement (la vérification d'empreinte bloque le démarrage en cas d'écart) ; toute correction passe par un nouveau script (`V(n+1)`).

:::caution[Règle d'or : ne plus modifier le schéma à la main]
Un outil de migration ne se fie qu'à sa table d'historique : il **ignore** les modifications exécutées manuellement en base. Si tout ou partie d'un script a déjà été joué à la main (par exemple sur une base de développement), la migration échouera au démarrage suivant (*table ou colonne déjà existante*) et bloquera le lancement de l'application — il faudra alors réinitialiser la base de développement ou annuler les modifications manuelles avant de relancer l'outil.

- **Une fois l'outil en place :** toute évolution de schéma (même en développement) doit passer par un script versionné, jamais par une requête manuelle.
- **Cas d'une base déjà existante :** pour adopter un outil de migration sur une base déjà en place sans rejouer sa création initiale, on utilise un mécanisme de **point de référence (*baseline*)** qui initialise la table d'historique à l'état existant et ne joue que les migrations suivantes.
:::

:::note[Schéma (DDL) vs données (DML) : que mettre dans une migration ?]
Un outil de migration est d'abord conçu pour faire évoluer la **structure de la base (DDL)**, pas pour gérer des données applicatives :

- **À éviter :**
  - **Données métier, personnelles ou sensibles :** chaque script est versionné en clair dans Git et embarqué dans le livrable — aucune donnée sensible, nominative ou spécifique à un environnement ne doit y figurer.
  - **Jeux de données de démonstration ou de test :** ils n'ont pas leur place en production (les isoler dans une configuration dédiée au local ou aux tests).
  - **Reprises de données volumineuses :** exécutées au démarrage, elles peuvent rallonger le lancement jusqu'à faire échouer les sondes de démarrage de l'orchestrateur ; préférer un traitement batch dédié.
- **Acceptables ponctuellement :** de petits **référentiels techniques non sensibles** indispensables au code (ex. table de statuts fixes) ou une **transformation structurelle légère** directement liée à un changement de schéma (ex. remplir une nouvelle colonne `NOT NULL` par calcul à partir d'une colonne existante, sans donnée en dur).
:::

## Pourquoi ne pas déléguer les migrations à l'ORM ?

| Approche | Fonctionnement | Limites en production |
| :--- | :--- | :--- |
| **Script unique (`schema.sql`)** | Recrée les tables sur une base vide au démarrage | Ne gère pas l'évolution d'une base existante contenant déjà des données |
| **Génération automatique par l'ORM** *(ex. `ddl-auto=update`)* | Compare les entités du code à la base et tente d'adapter les tables | Ne supprime pas les colonnes obsolètes, ne gère pas les renommages ni les reprises de données, risque d'écarts silencieux entre environnements |
| **Migrations SQL versionnées** | Applique séquentiellement des scripts SQL explicites et historisés | Nécessite d'écrire un script par évolution, mais garantit maîtrise totale, relecture en Merge Request et reproductibilité stricte |

## Mise en œuvre avec Spring Boot et Flyway *(à venir)*

Dans l'écosystème Java / Spring Boot, **Flyway** est l'outil de migration orienté SQL (*SQL-first*) retenu dans ce support (parmi d'autres solutions comme Liquibase, qui propose également des formats déclaratifs XML/YAML).

*Section à compléter ultérieurement : ajout des dépendances (`flyway-core` et module SGBD), arborescence `src/main/resources/db/migration/V1__...sql`, adoption sur une base existante (`baseline-on-migrate`), articulation avec la validation du schéma côté ORM (`spring.jpa.hibernate.ddl-auto=validate`) et comportement entre base locale/tests et PostgreSQL en production.*
