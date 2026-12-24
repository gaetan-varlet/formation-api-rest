---
title: "Gestion des dates et du temps (java.time)"
---

Manipuler des dates dans une API REST est une source fréquente de bugs subtils : décalage d'un jour dans un autre fuseau, changements d'heure été/hiver ou écarts entre poste local et serveur en UTC. Pour les éviter entre la base de données, le contrat JSON (ISO-8601) et le client, il faut choisir une représentation adaptée à chaque besoin (une date sans heure, un instant précis, une durée…) et ne pas dépendre implicitement de l'horloge ou du fuseau de la machine.

## Quelques repères : UTC, décalage et fuseau horaire

Trois notions fondamentales suffisent à lever la plupart des ambiguïtés liées aux dates dans un système distribué :

- **UTC (*Coordinated Universal Time*) :** l'heure de référence mondiale, continue et **sans changement d'heure** (notée `Z` en ISO-8601). **GMT** (*Greenwich Mean Time*) désigne dans la pratique le même méridien (`UTC+0`), mais UTC est le standard technique utilisé en informatique.
- **Décalage horaire (*offset*, ex. `+01:00`, `+02:00`) :** la différence entre une heure locale et UTC **à un instant précis**. Il ne dit pas où l'on se trouve ni quand l'heure changera.
- **Fuseau horaire (*time zone*, ex. `Europe/Paris`) :** une zone géographique qui définit **quel décalage s'applique à chaque date** *(pour `Europe/Paris` : `+01:00` en hiver, `+02:00` en été)*. C'est ce changement de décalage qui crée deux cas particuliers par an : fin mars le créneau `02:00–03:00` n'existe pas, et fin octobre il se produit deux fois (`02:30` en `+02:00`, puis `02:30` en `+01:00`).

## Distinguer les 5 représentations temporelles (`java.time`)

Depuis Java 8, le package **`java.time`** fournit des types immuables et explicites qui remplacent `java.util.Date` et `Calendar`. Le choix du type détermine quelles informations l'objet porte en mémoire, son format JSON et la colonne SQL associée.

![Anatomie des types java.time pour un même instant](../../../../assets/images/java-time-anatomie.svg "Anatomie des types java.time")

<details>
<summary>Transcription textuelle de l'anatomie des types java.time</summary>

Pour un même instant — le **15 janvier 2026 à 10 h 00 heure de Paris** (`Europe/Paris`, `UTC+01:00` en hiver, soit `09:00:00Z` en UTC) :
- **`LocalDate`** : date seule (`2026-01-15`) · SQL `DATE`.
- **`LocalDateTime`** : date + heure (`2026-01-15T10:00:00`), sans décalage ni fuseau · SQL `TIMESTAMP`.
- **`Instant`** : point exact en UTC pur (`2026-01-15T09:00:00Z`) · SQL `TIMESTAMP WITH TIME ZONE` (choix par défaut en entité JPA).
- **`OffsetDateTime`** : date + heure + décalage fixe (`2026-01-15T10:00:00+01:00`), sans règles de changement d'heure · utile en DTO JSON / logs (à éviter en entité JPA).
- **`ZonedDateTime`** : date + heure + décalage + fuseau et règles été/hiver (`2026-01-15T10:00:00+01:00[Europe/Paris]`) · réservé aux calculs calendaires en Java (ni stocké tel quel en SQL, ni exposé en JSON).

</details>

Trois points d'attention complètent ce schéma :

- **`OffsetDateTime` — utile dans les contrats REST (DTO), à éviter dans les entités JPA :** son intérêt se situe au niveau des échanges JSON et des logs : exposer `2026-01-15T10:00:00+01:00` (lisible directement en heure française tout en restant sans ambiguïté) ou recevoir en entrée des dates ISO-8601 avec offset. En revanche, **évitez-le dans une entité JPA** : Hibernate ré-applique le fuseau de la JVM à la relecture (cf. ci-dessous), ce qui fait varier le JSON renvoyé entre votre poste (`+01:00`) et la CI/prod (`Z`) et peut casser des tests. Le bon pattern consiste à stocker un **`Instant`** dans l'entité JPA, puis à convertir explicitement dans le mapper si le DTO attend l'heure locale : `instant.atZone(ZoneId.of("Europe/Paris")).toOffsetDateTime()` (ou via `clock.getZone()`).
- **`OffsetDateTime` vs `ZonedDateTime` sur un calcul :** avec `.plusMonths(6)`, `2026-01-15T10:00+01:00` reste bloqué à `+01:00` (`2026-07-15T10:00+01:00`), alors que `ZonedDateTime` bascule automatiquement à l'heure d'été (**`2026-07-15T10:00+02:00[Europe/Paris]`**).
- **Ne jamais stocker une date pure en `Instant` :** une date de naissance ou d'échéance (`LocalDate` en Java, `DATE` en SQL) ne dépend pas d'un fuseau ; stockée à `2026-01-15T00:00:00Z`, elle s'afficherait le **14 janvier** après conversion en heure locale dans un fuseau négatif *(ex. `UTC-04:00` en Martinique)*.

## En base (`SELECT` / DBeaver) vs en Java

Prenons un exemple concret : votre API enregistre **le 15 janvier 2026 à 10 h 00 heure de Paris** (soit `09:00:00` en UTC).

**Cas 1 — Colonne `TIMESTAMP WITH TIME ZONE` (`Instant` ou `OffsetDateTime`) :**
1. **À l'écriture (`INSERT`) :** que Java envoie un `Instant` (`2026-01-15T09:00:00Z`) ou un `OffsetDateTime` (`2026-01-15T10:00:00+01:00`), PostgreSQL convertit la valeur en **UTC pur** (`2026-01-15 09:00:00`) et ne garde **aucun décalage**. Les deux écrivent exactement la même donnée en base.
2. **Lors d'un `SELECT` dans DBeaver :** PostgreSQL convertit automatiquement l'instant UTC stocké dans le **fuseau de votre connexion SQL** (affiché par `SHOW timezone;`). Sur un poste en France (`Europe/Paris`), DBeaver affiche `2026-01-15 10:00:00+01` ; sur un client réglé en `UTC`, la même ligne s'affiche `2026-01-15 09:00:00+00`.
3. **À la relecture en Java (JPA / Hibernate) :**
   **Hibernate et le driver JDBC ignorent le fuseau configuré dans le code applicatif** et s'appuient par défaut sur le fuseau de la JVM (celui du système : `Europe/Paris` sur un poste en France, `UTC` dans un conteneur Docker/Kubernetes ou un runner CI, sauf configuration explicite `spring.jpa.properties.hibernate.jdbc.time_zone=UTC`).
   - Sur un champ **`Instant`**, vous récupérez toujours `2026-01-15T09:00:00Z`, identique en local et sur le serveur.
   - Sur un champ **`OffsetDateTime`**, Hibernate relit l'instant UTC et lui ré-applique le décalage de la JVM : `2026-01-15T10:00:00+01:00` sur votre poste, mais `2026-01-15T09:00:00Z` en CI/prod — **le décalage d'origine est perdu** *(un `05:00-04:00` saisi en Martinique sera relu en `+01:00` à Paris ou `Z` en UTC)*.

**Cas 2 — Colonne `TIMESTAMP` sans fuseau (`LocalDateTime`) :**
1. **À l'écriture (`INSERT`) :** `LocalDateTime.of(2026, 1, 15, 10, 0)` est stocké littéralement tel quel : `2026-01-15 10:00:00`, sans aucune notion de fuseau.
2. **Lors d'un `SELECT` dans DBeaver :** tout le monde voit `2026-01-15 10:00:00`, que le client SQL soit en `Europe/Paris`, en `UTC` ou ailleurs.
3. **À la relecture en Java (JPA / Hibernate) :** vous récupérez toujours exactement `2026-01-15T10:00:00`, sans écart entre local et serveur *(à condition de toujours créer vos dates avec un fuseau explicite via `Clock`, et jamais `LocalDateTime.now()`, qui utiliserait le fuseau de la JVM)*. *(Pour une colonne `DATE` + `LocalDate`, le comportement est identique sans l'heure : `2026-01-15` partout.)*

:::note[Cas particulier : conserver un fuseau d'origine en base]
Si votre métier a réellement besoin de retenir le fuseau d'un utilisateur (par exemple pour un agenda multi-fuseaux ou une tâche planifiée future récurrente à « 9 h 00 locales » en `America/Martinique` vs `Europe/Paris`), stockez l'`Instant` (ou `LocalDateTime`) **et** le nom du fuseau IANA dans une colonne `VARCHAR` séparée (`"America/Martinique"`), puis reconstruisez le `ZonedDateTime` en Java.
:::

## Côté client (navigateur / JavaScript)

Le type choisi dans le contrat JSON a un impact direct sur un front-end (React, Angular, Vue…) qui parse les dates avec `new Date(isoString)` :

- **`Instant` (`...Z`) et `OffsetDateTime` (`...+01:00`) :** les deux sont **transparents et identiques** pour `new Date(...)`. Le navigateur connaît l'instant exact et le convertit automatiquement dans le fuseau de l'utilisateur (`10 h 00` à Paris, `05 h 00` en Martinique `UTC-04:00`).
- **`LocalDateTime` (`2026-01-15T10:00:00`, sans `Z` ni `+01:00`) :** `new Date(...)` suppose que l'heure est dans le fuseau local du navigateur. Un traitement terminé à `10 h 00` à Paris apparaît à `10 h 00` en Martinique alors qu'il n'est que `05 h 00` chez l'utilisateur, ce qui fausse aussi les délais relatifs *(« dans 5 heures » au lieu de « il y a 5 minutes »)*.
- **Piège JS sur `LocalDate` (`2026-01-15`, sans heure) :** `new Date("2026-01-15")` est interprété par JavaScript comme **minuit UTC** (`00:00Z`), soit la veille à `20 h 00` en Martinique (`14/01/2026`) — un bug invisible en métropole (`01 h 00` le `15/01`). Côté front, formatez avec `{ timeZone: "UTC" }` ou un parser dédié (`parseISO` de `date-fns`).

## Durée physique (`Duration`) vs calcul calendaire (`Period`)

`java.time` distingue deux façons d'ajouter ou de mesurer du temps :

- **Durée physique (`Duration`, `plusHours`, `plusSeconds`) :** temps exact au chronomètre, indépendant des changements d'heure *(ex. expiration d'un token `Duration.ofSeconds(240)`, alerte sur les 24 dernières heures)*.
- **Écart calendaire (`Period`, `plusDays`, `plusMonths`) :** temps humain lié à l'heure affichée sur le calendrier *(ex. « demain à 10 h 00 » ou « dans 6 mois à 10 h 00 »)*.

La veille du passage à l'heure d'été à Paris (samedi 28 mars 2026 à 10 h 00, `UTC+01:00`), la différence est immédiate sur un `ZonedDateTime` :

```java
ZonedDateTime samedi = ZonedDateTime.of(2026, 3, 28, 10, 0, 0, 0, ZoneId.of("Europe/Paris"));

samedi.plusDays(1);   // 2026-03-29T10:00+02:00[Europe/Paris] -> 10h00 locale (23 h écoulées)
samedi.plusHours(24); // 2026-03-29T11:00+02:00[Europe/Paris] -> 11h00 locale (24 h exactes)
```

Seul `ZonedDateTime` fait cette différence lors d'un changement d'heure : sur `LocalDateTime` et `OffsetDateTime`, `.plusDays(1)` et `.plusHours(24)` donnent toujours la même heure *(mais `Period.ofMonths(1)` reste utile pour les mois de 28 à 31 jours)*. Sur `Instant`, seuls les ajouts de durée fixe (`Duration`, secondes, heures, jours de 24 h) sont supportés : `Period.ofMonths(1)` lève une `UnsupportedTemporalTypeException`.

### Mesurer le temps d'exécution d'un traitement

Pour chronométrer la durée d'un appel ou d'une méthode (ex. pour un log), il faut distinguer deux sources de temps :

- **Horloge murale** *(l'heure officielle affichée par le système, comme une horloge accrochée au mur)* : un serveur la remet régulièrement à l'heure automatiquement (via **NTP**, *Network Time Protocol*), si bien qu'elle peut faire un léger saut en avant ou en arrière en plein traitement — ce qui fausse la durée calculée, voire produit un résultat **négatif**.
- **Horloge monotone** *(un compteur interne qui ne peut qu'avancer et ne recule jamais, comme un chronomètre de sport)* : sa valeur brute n'a aucun lien avec une date ou une heure ; elle sert uniquement à calculer la différence entre un début et une fin.

En Java, utilisez donc **`System.nanoTime()`** (horloge monotone) et évitez `System.currentTimeMillis()`, `Instant.now()` ou `Clock` (horloge murale) :

```java
long debut = System.nanoTime();
// ... traitement à chronométrer ...
long dureeMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - debut);
```

*(Pour chronométrer plusieurs étapes nommées dans une même méthode, Spring fournit aussi `org.springframework.util.StopWatch`, qui s'appuie sur `System.nanoTime()` en interne.)*

## Centraliser l'horloge et le fuseau avec `java.time.Clock`

En Java, appeler `.now()` sans argument (`LocalDateTime.now()`, `OffsetDateTime.now()`, `LocalDate.now()`) utilise **implicitement `ZoneId.systemDefault()`**, c'est-à-dire le fuseau de la machine ou du conteneur (souvent UTC en CI/Kubernetes, `Europe/Paris` sur un poste local). Pour éviter ce comportement caché et rendre le temps injectable, on déclare un `@Bean Clock` centralisé avec un `ZoneId` explicite :

```java title="src/main/java/.../config/TimeConfig.java"
@Configuration
public class TimeConfig {

    public static final ZoneId APP_ZONE = ZoneId.of("Europe/Paris");

    @Bean
    public Clock clock() {
        return Clock.system(APP_ZONE);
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

### Conversions courantes entre types

Pour convertir une date déjà connue (dans un DTO, une méthode `static` ou un mapper), inutile d'injecter `Clock` : `TimeConfig.APP_ZONE` *(ou `clock.getZone()` si `Clock` est déjà présent)* suffit sans dupliquer `"Europe/Paris"`. Pour revenir à un instant UTC pur, `.toInstant()` ne nécessite aucun fuseau :

```java
// Instant -> OffsetDateTime (ex. entité JPA -> DTO JSON en heure française)
OffsetDateTime odt = instant.atZone(TimeConfig.APP_ZONE).toOffsetDateTime();

// OffsetDateTime ou ZonedDateTime -> Instant (ex. DTO ou calcul -> entité JPA)
Instant depuisOdt = odt.toInstant();
Instant depuisZdt = zdt.toInstant();

// LocalDateTime -> Instant (interpréter une date locale dans le fuseau de l'appli)
Instant depuisLdt = ldt.atZone(TimeConfig.APP_ZONE).toInstant();
```

:::note[Bean `Clock` et réutilisabilité]
Spring Boot ne déclare pas de bean `Clock` par défaut. Si une classe utilitaire autonome (ex. client HTTP ou cache technique de token) est destinée à être copiée-collée dans d'autres projets qui n'ont pas de `TimeConfig`, évitez de lui imposer `Clock` en paramètre obligatoire (ou utilisez `ObjectProvider<Clock>` avec repli sur `Clock.systemUTC()`).
:::

## En résumé : quel type choisir ?

![Arbre de décision : quel type java.time choisir](../../../../assets/images/arbre-decision-java-time.svg "Quel type java.time choisir ?")

<details>
<summary>Transcription textuelle de l'arbre de décision</summary>

1. **Date pure sans heure** (naissance, facture, échéance au jour près) → **`LocalDate`** (`DATE`, JSON `2026-01-15`).
2. **Horodater un événement** (création, audit, import) → **`Instant`** (recommandé en JPA, `TIMESTAMP WITH TIME ZONE`, UTC pur).
3. **JSON en heure locale explicite (`+01:00`)** → **`OffsetDateTime`** en DTO/logs (stocker `Instant` en JPA, convertir via `Clock`).
4. **Calcul traversant un changement d'heure** → **`ZonedDateTime`** pour les calculs uniquement (ni en SQL ni en JSON), puis convertir en `Instant` ou `OffsetDateTime`.
5. **Horaire local sans fuseau (RDV, mono-fuseau)** → **`LocalDateTime`** (`TIMESTAMP`, en fixant `Europe/Paris` dans `Clock`).

</details>

:::tip[Les 2 réflexes à retenir]
- **Dans la majorité des projets :** `LocalDate` (`DATE`) pour les dates sans heure, `Instant` (`TIMESTAMP WITH TIME ZONE`) pour les horodatages en base, et un bean `Clock` sur `Europe/Paris` pour tout calcul lié à l'heure locale.
- **Contrat JSON en heure française (`+01:00`) :** gardez `Instant` dans l'entité JPA et convertissez en `OffsetDateTime` uniquement dans le mapper (`instant.atZone(TimeConfig.APP_ZONE).toOffsetDateTime()`).

Pour le tableau complet des types SQL (PostgreSQL / H2), voir [Correspondance des types Java et SQL](/formation-api-rest/java/acces-donnees/rappels-jpa/#correspondance-des-types-java-et-sql-postgresql--h2).
:::

Pour la mise en place complète et la simulation du temps en tests unitaires (`Clock.fixed(...)`) et d'intégration (`MutableClock`), voir [Simuler l'horloge en test (Clock)](/formation-api-rest/java/tests/simuler-horloge/).
