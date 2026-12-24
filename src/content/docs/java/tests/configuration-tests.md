---
title: "Configuration pour les tests"
---

Mettre en place l'outillage de test d'une API répond à trois objectifs : isoler les dépendances de test hors du livrable de production, dissocier la boucle rapide (tests unitaires) de la vérification complète (tests d'intégration), et mesurer la qualité réelle de la suite au-delà du simple pourcentage de lignes exécutées.

## Les bibliothèques de test

Une pile de test regroupe trois rôles complémentaires : un **moteur d'exécution**, des **assertions lisibles** et un outil de **doublures (*mocks*)** pour isoler les collaborateurs.

Avec Spring Boot, ajoutez la dépendance de test en portée `test` (pour ne pas l'embarquer dans le livrable final) — **elle est déjà fournie par défaut par Spring Initializr** lors de la création d'un projet Spring Web :

```xml title="pom.xml"
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-webmvc-test</artifactId>
    <scope>test</scope>
</dependency>
```

Ce starter embarque automatiquement l'écosystème standard de test Java / Spring :
- **JUnit 5** (moteur d'exécution et assertions de base) ;
- **Mockito** (création de doublures / *mocks*) ;
- **AssertJ** (assertions fluides `assertThat(...)`) ;
- **Hamcrest / JsonPath** (assertions sur les structures JSON) ;
- **Spring Test** (`@SpringBootTest`, `MockMvc`, `RestTestClient`…).

## Séparer tests rapides et tests d'intégration (Surefire vs Failsafe)

Pour garder une boucle de retour rapide au quotidien sans exécuter les tests longs à chaque compilation, on sépare les tests unitaires (rapides, en mémoire) des tests d'intégration (plus longs, avec contexte applicatif).

Maven assure cette séparation grâce à deux plugins :

| Plugin | Convention de nommage | Phase Maven | Usage typique |
| --- | --- | --- | --- |
| **Maven Surefire** | `*Test.java` | `mvn test` | Tests unitaires rapides (sans contexte Spring) |
| **Maven Failsafe** | `*IT.java` | `mvn verify` | Tests d'intégration / Cucumber |

**Maven Surefire** est déjà actif par défaut avec `spring-boot-starter-parent`. Pour activer **Maven Failsafe** et lancer les tests d'intégration lors de `mvn verify`, ajoutez simplement le plugin dans `pom.xml` :

```xml title="pom.xml"
<build>
    <plugins>
        <plugin>
            <groupId>org.apache.maven.plugins</groupId>
            <artifactId>maven-failsafe-plugin</artifactId>
        </plugin>
    </plugins>
</build>
```

### Lancer un test ciblé en ligne de commande

Sans passer par les boutons d'exécution de votre IDE, Maven permet de cibler une classe ou une méthode de test précise :

- **Tests unitaires (Surefire)** :

```bash
# Toute une classe de test
mvn test -Dtest=VinServiceTest

# Une unique méthode de test
mvn test -Dtest=VinServiceTest#doitRetournerLesVinsParAppellation
```

- **Tests d'intégration (Failsafe)** :

```bash
# Toute une classe *IT
mvn test-compile failsafe:integration-test failsafe:verify -Dit.test=VinControllerIT

# Une unique méthode de test d'intégration
mvn test-compile failsafe:integration-test failsafe:verify -Dit.test=VinControllerIT#doitListerLesVins
```

:::tip[Conserver les couleurs Spring Boot dans le terminal]
Si `spring.output.ansi.enabled=ALWAYS` est déjà défini dans `application.properties` (voir [Configuration des logs](/formation-api-rest/java/spring-boot/configuration-logs/)), les couleurs restent actives automatiquement. Sinon (mode `DETECT` par défaut), Spring Boot désactive les couleurs lorsque Surefire ou Failsafe exécutent les tests dans une JVM forkée sans console attachée (`System.console() == null`) : ajoutez alors `-Dspring.output.ansi.enabled=ALWAYS` à votre commande Maven.
:::

## Couverture de code avec JaCoCo

La **couverture de code** mesure quelles zones du code source sont réellement traversées pendant l'exécution des tests :

- **Lines coverage :** pourcentage de lignes de code dans lesquelles les tests sont passés.
- **Branches coverage :** pourcentage de branches conditionnelles (liées aux `if`/`else`, `switch`…) effectivement traversées.
- **Cyclomatic complexity :** complexité cyclomatique — nombre minimal de chemins indépendants pour parcourir tout un bloc de code (par exemple `1` sans `if`), donnant un indicateur du nombre de cas de test à mettre en œuvre.

:::caution[Limite de la couverture de code]
Un taux de couverture élevé (même 100 %) prouve uniquement que les lignes ont été **traversées**, pas que les résultats ont été correctement vérifiés par des assertions pertinentes.
:::

En Java / Maven, **JaCoCo** (*Java Code Coverage*) est l'outil standard retenu pour produire ces rapports :

- Génère un rapport HTML consultable localement dans `target/site/jacoco/index.html`.
- Génère un rapport exploitable par **SonarQube** (`target/jacoco.exec` / XML).
- Peut faire échouer le build si un seuil minimal de couverture n'est pas atteint (via le goal `check`).

### Configuration Maven

```xml title="pom.xml"
<!-- Génère les rapports de couverture de tests JaCoCo -->
<plugin>
    <groupId>org.jacoco</groupId>
    <artifactId>jacoco-maven-plugin</artifactId>
    <version>0.8.14</version>
    <executions>
        <execution>
            <id>default-prepare-agent</id>
            <goals>
                <goal>prepare-agent</goal>
            </goals>
        </execution>
        <execution>
            <id>default-report</id>
            <phase>verify</phase>
            <goals>
                <goal>report</goal>
            </goals>
        </execution>
    </executions>
</plugin>
```

## Tests de mutation avec PiTest

> *« Si vous voulez savoir si vos tests sont bons, introduisez un bug et regardez si vos tests échouent. »*

Pour dépasser les limites d'un simple pourcentage de couverture, le **mutation testing** vérifie si vos assertions détectent réellement les régressions :

1. Un outil de mutation injecte automatiquement de petits défauts (*mutations*) dans le code compilé (inverser un `>`, supprimer un appel de méthode, changer une constante…).
2. La suite de tests est relancée sur chaque mutant :
   - Si au moins un test échoue → la mutation est **tuée** (bon signe).
   - Si tous les tests continuent de passer → la mutation **survit** (assertion manquante ou code mort).
3. Le rapport (`target/pit-reports/index.html`) donne le pourcentage de mutations tuées.

En Java / Maven, **PiTest** est l'outil de tests de mutation retenu dans ce support.

### Configuration Maven et exécution

```xml title="pom.xml"
<plugin>
    <groupId>org.pitest</groupId>
    <artifactId>pitest-maven</artifactId>
    <version>1.12.0</version>
    <!-- Plugin requis pour le support de JUnit 5 -->
    <dependencies>
        <dependency>
            <groupId>org.pitest</groupId>
            <artifactId>pitest-junit5-plugin</artifactId>
            <version>1.1.2</version>
        </dependency>
    </dependencies>
</plugin>
```

Lancement manuel à la demande (recommandé, car l'analyse de mutation peut être longue) :

```bash
mvn clean test org.pitest:pitest-maven:mutationCoverage
```

*(Si vous souhaitez l'exécuter automatiquement dans votre cycle Maven, par exemple en CI lors de `verify`, ajoutez un bloc `<executions>` dans la déclaration du plugin :)*

```xml title="pom.xml (optionnel : exécution automatique)"
<executions>
    <execution>
        <id>pit-report</id>
        <phase>verify</phase>
        <goals>
            <goal>mutationCoverage</goal>
        </goals>
    </execution>
</executions>
```
