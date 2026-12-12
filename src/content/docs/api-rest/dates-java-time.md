---
title: "Gestion des dates et du temps (java.time)"
---

Choisir le bon type `java.time` entre Java, JSON et SQL, et centraliser l'horloge avec `Clock`

## Quelques repères : UTC, décalage et fuseau horaire

Avant de choisir un type Java, trois notions suffisent à comprendre les classes de `java.time` :

- **UTC (*Coordinated Universal Time*) :** l'heure de référence mondiale, continue et **sans changement d'heure** (notée `Z` en ISO-8601). **GMT** (*Greenwich Mean Time*) désigne dans la pratique le même méridien (`UTC+0`), mais UTC est le standard technique utilisé en informatique.
- **Décalage horaire (*offset*, ex. `+01:00`, `+02:00`) :** la différence entre une heure locale et UTC **à un instant précis**. Il ne dit pas où l'on se trouve ni quand l'heure changera.
- **Fuseau horaire (*time zone*, ex. `Europe/Paris`) :** une zone géographique qui définit **quel décalage s'applique à chaque date** *(pour `Europe/Paris` : `+01:00` en hiver, `+02:00` en été)*. C'est ce changement de décalage qui crée deux cas particuliers par an : fin mars le créneau `02:00–03:00` n'existe pas, et fin octobre il se produit deux fois (`02:30` en `+02:00`, puis `02:30` en `+01:00`).

## Les types `java.time` : comparaison et choix

Depuis Java 8, le package **`java.time`** fournit des types immuables et explicites qui remplacent `java.util.Date` et `Calendar`. Le choix du type impacte directement le code Java, le contrat JSON sérialisé par Jackson et le type de colonne SQL côté PostgreSQL / H2.

Tous les exemples JSON ci-dessous représentent **le même instant** : le **15 janvier 2026 à 10 h 00 heure de Paris** (`Europe/Paris`, soit `UTC+01:00` en hiver, donc `09:00:00Z` en UTC). `OffsetDateTime` et `LocalDateTime` calculent cette heure locale à partir du fuseau (`ZoneId`) fourni lors de leur création.

| Type Java | JSON (ISO-8601) | SQL (PostgreSQL & H2) | Usage typique |
| :--- | :--- | :--- | :--- |
| `Instant` | `2026-01-15T09:00:00Z` | **`TIMESTAMP WITH TIME ZONE`** | Horodatage technique en UTC (création, audit, import, TTL) |
| `OffsetDateTime` | `2026-01-15T10:00:00+01:00` | **`TIMESTAMP WITH TIME ZONE`** | Horodatage exposé en heure locale avec son décalage fixe |
| `ZonedDateTime` | Déconseillé tel quel | Non stocké *(convertir)* | Calculs calendaires futurs en mémoire (changements d'heure) |
| `LocalDateTime` | `2026-01-15T10:00:00` | **`TIMESTAMP`** | Date + heure locale sans fuseau (`Europe/Paris` convenu) |
| `LocalDate` | `2026-01-15` | **`DATE`** | Date pure sans heure (naissance, facture, échéance au jour près) |

### Quel type choisir en pratique ?

- **`Instant` — le choix par défaut en base (entités JPA) et pour horodater un événement :**
  Toujours en UTC (`...Z`), sans ambiguïté lors des changements d'heure et **strictement identique entre un poste local et un serveur/CI** *(dont le fuseau système diffère souvent : `Europe/Paris` en local contre `UTC` dans un conteneur ou un runner CI)*. C'est le choix le plus fiable pour les entités JPA (dates de création, d'audit, d'import) : le front-end convertit ensuite à l'affichage dans le fuseau de l'utilisateur.
- **`OffsetDateTime` — utile dans les contrats REST (DTO), à éviter dans les entités JPA :**
  Son intérêt se situe au niveau des échanges JSON et des logs : exposer `2026-01-15T10:00:00+01:00` (lisible directement en heure française tout en restant sans ambiguïté) ou recevoir en entrée des dates ISO-8601 avec offset. En revanche, **évitez-le dans une entité JPA** : Hibernate ré-applique le fuseau de la JVM à la relecture (cf. ci-dessous), ce qui fait varier le JSON renvoyé entre votre poste (`+01:00`) et la CI/prod (`Z`) et peut casser des tests. Le bon pattern consiste à stocker un **`Instant`** dans l'entité JPA, puis à convertir explicitement dans le mapper si le DTO attend l'heure locale : `instant.atZone(clock.getZone()).toOffsetDateTime()`. *(Pour vraiment conserver en base le fuseau d'origine d'un utilisateur, ex. `America/Martinique`, il faut une colonne `VARCHAR` séparée.)*
- **`ZonedDateTime` — uniquement pour les calculs calendaires traversant un changement d'heure :**
  `OffsetDateTime` ne connaît que le chiffre `+01:00`, pas le fuseau `Europe/Paris` : en ajoutant 6 mois avec `.plusMonths(6)`, `2026-01-15T10:00+01:00` donne `2026-07-15T10:00+01:00` (il reste bloqué en `+01:00`). Avec `ZonedDateTime`, `2026-01-15T10:00+01:00[Europe/Paris]` donne **`2026-07-15T10:00+02:00[Europe/Paris]`** (passage automatique à l'heure d'été `+02:00`), avant d'être converti en `Instant` ou `OffsetDateTime` pour le stockage ou le JSON.
- **`LocalDate` et `LocalDateTime` — quand on n'a pas besoin de fuseau :**
  - Utilisez **`LocalDate`** (`DATE`) dès que l'heure n'a aucun sens métier (date de naissance, facture, fin d'échéance au jour près).
  - Réservez **`LocalDateTime`** (`TIMESTAMP`) à une date/heure locale liée à un fuseau unique convenu (`Europe/Paris`), en sachant qu'elle reste ambiguë 1 h par an au passage à l'heure d'hiver. *(Sur un existant mono-fuseau déjà en `LocalDateTime` + `TIMESTAMP`, inutile de tout migrer : verrouiller `Europe/Paris` dans le bean `Clock` élimine déjà les dérives entre CI/conteneur et poste local.)*

### En base (`SELECT` / DBeaver) vs en Java

Prenons un exemple concret : votre API enregistre **le 15 janvier 2026 à 10 h 00 heure de Paris** (soit `09:00:00` en UTC).

**Cas 1 — Colonne `TIMESTAMP WITH TIME ZONE` (`Instant` ou `OffsetDateTime`) :**
1. **À l'écriture (`INSERT`) :** que Java envoie un `Instant` (`2026-01-15T09:00:00Z`) ou un `OffsetDateTime` (`2026-01-15T10:00:00+01:00`), PostgreSQL convertit la valeur en **UTC pur** (`2026-01-15 09:00:00`) et ne garde **aucun décalage**. Les deux écrivent exactement la même donnée en base.
2. **Lors d'un `SELECT` dans DBeaver :** PostgreSQL convertit automatiquement l'instant UTC stocké dans le **fuseau de votre connexion SQL** (affiché par `SHOW timezone;`). Sur un poste en France (`Europe/Paris`), DBeaver affiche `2026-01-15 10:00:00+01` ; sur un client réglé en `UTC`, la même ligne s'affiche `2026-01-15 09:00:00+00`.
3. **À la relecture en Java (JPA / Hibernate) :**
   **Hibernate et le driver JDBC ignorent le `@Bean Clock` de l'application** et s'appuient par défaut sur le fuseau de la JVM (celui du système : `Europe/Paris` sur un poste en France, `UTC` dans un conteneur Docker/Kubernetes ou un runner CI, sauf configuration explicite `spring.jpa.properties.hibernate.jdbc.time_zone=UTC`).
   - Sur un champ **`Instant`**, vous récupérez toujours `2026-01-15T09:00:00Z`, identique en local et sur le serveur.
   - Sur un champ **`OffsetDateTime`**, Hibernate relit l'instant UTC et lui ré-applique le décalage de la JVM : `2026-01-15T10:00:00+01:00` sur votre poste, mais `2026-01-15T09:00:00Z` en CI/prod — **le décalage d'origine est perdu** *(un `05:00-04:00` saisi en Martinique sera relu en `+01:00` à Paris ou `Z` en UTC)*.

**Cas 2 — Colonne `TIMESTAMP` sans fuseau (`LocalDateTime`) :**
1. **À l'écriture (`INSERT`) :** `LocalDateTime.of(2026, 1, 15, 10, 0)` est stocké littéralement tel quel : `2026-01-15 10:00:00`, sans aucune notion de fuseau.
2. **Lors d'un `SELECT` dans DBeaver :** tout le monde voit `2026-01-15 10:00:00`, que le client SQL soit en `Europe/Paris`, en `UTC` ou ailleurs.
3. **À la relecture en Java (JPA / Hibernate) :** vous récupérez toujours exactement `2026-01-15T10:00:00`, sans écart entre local et serveur *(à condition de toujours créer vos dates avec `LocalDateTime.now(clock)` et jamais `LocalDateTime.now()`, qui utiliserait le fuseau de la JVM)*. *(Pour une colonne `DATE` + `LocalDate`, le comportement est identique sans l'heure : `2026-01-15` partout.)*

:::tip[Correspondance SQL complète]
Retrouvez le détail des types SQL portables PostgreSQL / H2 dans [Correspondance des types Java et SQL](/formation-api-rest/acces-donnees/rappels-jpa/#correspondance-des-types-java-et-sql-postgresql--h2).
:::

## Durée physique (`Duration`) vs calcul calendaire (`Period`)

`java.time` distingue deux façons d'ajouter ou de mesurer du temps :

- **Durée physique (`Duration`, `plusHours`, `plusSeconds`) :** temps exact au chronomètre, indépendant des changements d'heure *(ex. expiration d'un token `Duration.ofSeconds(240)`, alerte sur les 24 dernières heures)*.
- **Écart calendaire (`Period`, `plusDays`, `plusMonths`) :** temps humain lié à l'horloge murale *(ex. « demain à 10 h 00 » ou « dans 6 mois à 10 h 00 »)*.

La veille du passage à l'heure d'été à Paris (samedi 28 mars 2026 à 10 h 00, `UTC+01:00`), la différence est immédiate sur un `ZonedDateTime` :

```java
ZonedDateTime samedi = ZonedDateTime.of(2026, 3, 28, 10, 0, 0, 0, ZoneId.of("Europe/Paris"));

samedi.plusDays(1);   // 2026-03-29T10:00+02:00[Europe/Paris] -> 10h00 locale (23 h écoulées)
samedi.plusHours(24); // 2026-03-29T11:00+02:00[Europe/Paris] -> 11h00 locale (24 h exactes)
```

Seul `ZonedDateTime` fait cette différence lors d'un changement d'heure : sur `LocalDateTime` et `OffsetDateTime`, `.plusDays(1)` et `.plusHours(24)` donnent toujours la même heure *(mais `Period.ofMonths(1)` reste utile pour les mois de 28 à 31 jours)*. Sur `Instant`, seuls les ajouts de durée fixe (`Duration`, secondes, heures, jours de 24 h) sont supportés : `Period.ofMonths(1)` lève une `UnsupportedTemporalTypeException`.

## Centraliser l'horloge et le fuseau avec `java.time.Clock`

En Java, appeler `.now()` sans argument (`LocalDateTime.now()`, `OffsetDateTime.now()`, `LocalDate.now()`) utilise **implicitement `ZoneId.systemDefault()`**, c'est-à-dire le fuseau de la machine ou du conteneur (souvent UTC en CI/Kubernetes, `Europe/Paris` sur un poste local). Pour éviter ce comportement caché et rendre le temps injectable, on déclare un `@Bean Clock` centralisé avec un `ZoneId` explicite :

```java title="src/main/java/.../config/TimeConfig.java"
@Configuration
public class TimeConfig {

    @Bean
    public Clock clock() {
        return Clock.system(ZoneId.of("Europe/Paris"));
    }
}
```

`Clock` est une classe abstraite du JDK qui encapsule deux informations : l'**instant courant** (`instant()`) et le **fuseau horaire de référence** (`getZone()`). Une seule dépendance `Clock` injectée alimente ainsi tous les types `java.time` :

```java
// Exemple : clock sur Europe/Paris, le 15 janvier 2026 à 10h00
Instant horodatage = Instant.now(clock);        // 2026-01-15T09:00:00Z (instant() seul)
OffsetDateTime odt = OffsetDateTime.now(clock); // 2026-01-15T10:00:00+01:00
ZonedDateTime zdt = ZonedDateTime.now(clock);   // 2026-01-15T10:00:00+01:00[Europe/Paris]
LocalDateTime ldt = LocalDateTime.now(clock);   // 2026-01-15T10:00:00
LocalDate aujourdhui = LocalDate.now(clock);    // 2026-01-15

// Convertir un timestamp externe (1768467600000L = 09:00Z) avec le fuseau de l'application
LocalDateTime livraison = LocalDateTime.ofInstant(
    Instant.ofEpochMilli(epochMs),
    clock.getZone()
); // 2026-01-15T10:00:00
```

:::note[Bean `Clock` et réutilisabilité]
Spring Boot ne déclare pas de bean `Clock` par défaut. Si une classe utilitaire autonome (ex. client HTTP ou cache technique de token) est destinée à être copiée-collée dans d'autres projets qui n'ont pas de `TimeConfig`, évitez de lui imposer `Clock` en paramètre obligatoire (ou utilisez `ObjectProvider<Clock>` avec repli sur `Clock.systemUTC()`).
:::

Pour la mise en place complète et la simulation du temps en tests unitaires (`Clock.fixed(...)`) et d'intégration (`MutableClock`), voir [Simuler l'horloge en test (Clock)](/formation-api-rest/tests/simuler-horloge/).
