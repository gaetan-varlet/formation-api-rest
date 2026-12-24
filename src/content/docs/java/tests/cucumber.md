---
title: "Tests BDD avec Cucumber"
---

## Principes

Des spécifications écrites dans un document séparé divergent vite du code réellement déployé et testé. Le **BDD** (*Behavior-Driven Development*) répond à ce problème en décrivant les comportements attendus par des exemples concrets lisibles par tous (`Given / When / Then`), reliés au code par une couche d'adaptation (*glue*) : les mêmes scénarios servent alors de tests automatisés et de documentation vivante.

- **Arbitrage coût / bénéfice :** cette approche est pertinente lorsque les scénarios sont partagés ou relus hors du code ; à l'inverse, si seuls des développeurs lisent les tests, la couche de *glue* ajoute un coût de maintenance à peser face à des tests classiques en code.
- **Implémentation retenue ici :** **Cucumber** (avec la syntaxe **Gherkin** et l'API **`cucumber-java8`**) est l'outil BDD optionnel retenu dans ce support, utilisable aussi bien en tests unitaires qu'en tests d'intégration Spring Boot.

## Documentation vivante (*Living Documentation*)

Généré automatiquement à chaque exécution de la suite, le rapport HTML reste toujours synchronisé avec les scénarios réellement vérifiés par le code :

![Rapport Cucumber](../../../../assets/images/cucumber-report.png)

## Tests unitaires avec Cucumber

Utilisés en mode unitaire, les scénarios vérifient la logique métier isolée en mémoire, sans serveur ni base de données.

### Bibliothèques

```xml title="pom.xml"
<properties>
    <cucumber.version>8.1.0</cucumber.version>
</properties>

<dependencies>
    <dependency>
        <groupId>org.junit.platform</groupId>
        <artifactId>junit-platform-suite</artifactId>
        <scope>test</scope>
    </dependency>
    <dependency>
        <groupId>io.cucumber</groupId>
        <artifactId>cucumber-java8</artifactId>
        <version>${cucumber.version}</version>
        <scope>test</scope>
    </dependency>
    <dependency>
        <groupId>io.cucumber</groupId>
        <artifactId>cucumber-junit-platform-engine</artifactId>
        <version>${cucumber.version}</version>
        <scope>test</scope>
    </dependency>
</dependencies>
```

### Configuration du runner JUnit

```java title="CucumberRunnerTest.java"
import static io.cucumber.junit.platform.engine.Constants.*;

@Suite
@IncludeEngines("cucumber")
@SelectPackages("features")
@ConfigurationParameter(key = GLUE_PROPERTY_NAME, value = "fr.insee.formationapirest.unittests")
public class CucumberRunnerTest {
}
```

Les plugins de sortie sont déclarés dans `src/test/resources/junit-platform.properties` :

```properties title="src/test/resources/junit-platform.properties"
cucumber.plugin=pretty, html:target/rapport-cucumber.html, junit:target/junit.xml
```

- `pretty` : affiche chaque scénario et step dans la console en local ;
- `html:target/rapport-cucumber.html` : génère le rapport visuel (publiable sur GitLab Pages) ;
- `junit:target/junit.xml` : alimente l'onglet *Tests* des Merge Requests GitLab *(d'autres plugins comme `json` ou `usage` sont optionnels si un outil tiers en a besoin)*.

:::tip[Pourquoi déclarer `cucumber.plugin` dans `junit-platform.properties` ?]
Dans JUnit Platform, `@ConfigurationParameter` posé sur le runner (`CucumberRunnerTest` / `CucumberRunnerIT`) a une priorité **supérieure** aux options `-D...` passées en ligne de commande. En déclarant `cucumber.plugin` dans `junit-platform.properties`, vous gardez l'affichage `pretty` en local tout en pouvant le remplacer par `summary` dans le pipeline CI via `-Dcucumber.plugin=...` (voir [Intégration Cucumber dans GitLab CI](/formation-api-rest/java/tests/cucumber-gitlab/)).
:::

### Écriture d'une première feature et de sa glue

Un fichier `.feature` décrit le comportement attendu avec trois mots-clés : **`Given`** (état initial), **`When`** (action exécutée) et **`Then`** (résultat vérifié). Les barres `| ... |` forment un tableau (`DataTable`) lisible directement dans la spécification :

```gherkin title="vins.feature"
Feature: Obtenir les vins

    Scenario: obtenir tous les vins quand il y en a 3 en base
        Given des vins avec les attributs suivants
            | chateau   | appellation  | prix |
            | Château 1 | Saint-Julien | 10.5 |
            | Château 2 | Pomerol      | 25   |
            | Château 3 | Pomerol      | 30   |
        When je récupère tous les vins
        Then le nombre de vins est 3
```

La classe de **glue** implémente `En` *(fournie par `cucumber-java8`)* pour relier chaque phrase Gherkin à du code Java dans son constructeur :

- **`Before(...)` :** réinitialise le mock et le service avant chaque scénario pour éviter tout effet de bord.
- **`DataTable` :** `dataTable.asMaps()` transforme les lignes du tableau Gherkin en `Map<String, String>` (nom de colonne → valeur).
- **`{int}` :** capture un entier directement depuis la phrase Gherkin et le passe en argument de la lambda.

```java title="VinGlue.java"
public class VinGlue implements En {
    private VinRepoMock vinRepository;
    private VinService vinService;
    private List<Vin> vins;

    public VinGlue() {
        Before(() -> {
            vinRepository = new VinRepoMock();
            vinService = new VinService(vinRepository);
        });

        Given("des vins avec les attributs suivants", (DataTable dataTable) -> {
            List<Vin> toSave = dataTable.asMaps().stream().map(this::transformMapToVin).toList();
            toSave.forEach(vinRepository::save);
        });

        When("je récupère tous les vins", () -> {
            vins = vinService.findAll(null);
        });

        Then("le nombre de vins est {int}", (Integer nbExpected) -> {
            assertThat(vins).hasSize(nbExpected);
        });
    }

    private Vin transformMapToVin(Map<String, String> line) {
        return Vin.builder()
            .chateau(line.get("chateau"))
            .appellation(line.get("appellation"))
            .prix(Double.valueOf(line.get("prix")))
            .build();
    }
}
```

Pour isoler `VinService` sans base de données ni framework de mock, `VinRepoMock` implémente simplement `VinRepository` en mémoire avec une `List<Vin>` :

```java title="VinRepoMock.java"
public class VinRepoMock implements VinRepository {

    private final List<Vin> vins = new ArrayList<>();

    @Override
    public List<Vin> findAll() {
        return this.vins;
    }

    @Override
    public List<Vin> findByAppellation(String app) {
        return this.vins.stream().filter(v -> v.getAppellation().equals(app)).toList();
    }

    @Override
    public Vin save(Vin vin) {
        vins.add(vin);
        return vin;
    }
}
```

### Paramétrer une étape (`{string}`)

```gherkin
Scenario: obtenir tous les vins d'une appellation
    Given des vins avec les attributs suivants
        | chateau   | appellation  | prix |
        | Château 1 | Saint-Julien | 10.5 |
        | Château 2 | Pomerol      | 25   |
        | Château 3 | Pomerol      | 30   |
    When je récupère tous les vins de l'appellation "Pomerol"
    Then le nombre de vins est 2
```

```java
When("je récupère tous les vins de l'appellation {string}", (String appellation) -> {
    vins = vinService.findAll(appellation);
});
```

:::note[Un seul contexte Spring, deux runners si vous faites aussi des TU en Cucumber]
Écrire des tests unitaires en Cucumber fonctionne très bien tant qu'ils restent **sans contexte Spring** ni préparation lourde entre scénarios : ils s'exécutent en quelques millisecondes et permettent de garder un seul formalisme pour toute l'équipe.

Si vous utilisez Cucumber **à la fois** pour les tests unitaires (`mvn test`) et pour les tests d'intégration (`mvn verify`), vous aurez **deux runners** distincts (`CucumberRunnerTest` sans Spring et `CucumberRunnerIT` avec Spring), mais **une seule** classe `@CucumberContextConfiguration` (`ContextConfigurationIT`). *(Si vos tests unitaires sont en JUnit classique sans Cucumber, un seul runner `CucumberRunnerIT` suffit.)*

Dans ce cas de cohabitation, dès que `cucumber-spring` est dans le `pom.xml`, Cucumber l'active par défaut pour tous les runners et échoue s'il ne trouve pas de `@CucumberContextConfiguration` côté unitaire. Pour garder `CucumberRunnerTest` en Java pur sans Spring, ajoutez dessus :

```java
@ConfigurationParameter(
    key = OBJECT_FACTORY_PROPERTY_NAME,
    value = "io.cucumber.core.backend.DefaultObjectFactory"
)
```

Pensez aussi à séparer les dossiers de `.feature` (ex. `features.unittests` et `features.it`) pour que `CucumberRunnerTest` et `CucumberRunnerIT` n'exécutent pas les mêmes scénarios. Si vous souhaitez générer deux rapports HTML distincts entre les deux runners, surchargez `cucumber.plugin` au niveau de la configuration Maven Surefire / Failsafe (ou via `@ConfigurationParameter`).
:::

## Tests d'intégration avec Spring Boot

Les mêmes scénarios peuvent également piloter l'application complète et sa base de données de test.

### Configuration du contexte et du runner `*IT`

Pour les tests d'intégration, ajoutez la dépendance `cucumber-spring` afin que Spring injecte vos services, `MockMvc` ou utilitaires de test dans les classes de glue :

```xml title="pom.xml"
<dependency>
    <groupId>io.cucumber</groupId>
    <artifactId>cucumber-spring</artifactId>
    <version>${cucumber.version}</version>
    <scope>test</scope>
</dependency>
```

Une **unique** classe porte `@CucumberContextConfiguration` et `@SpringBootTest` pour l'ensemble des tests d'intégration :

```java title="ContextConfigurationIT.java"
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
    "spring.datasource.driver-class-name=org.h2.Driver",
    "spring.datasource.url=jdbc:h2:mem:testdb"
})
@CucumberContextConfiguration
public class ContextConfigurationIT {
}
```

Le runner `CucumberRunnerIT` (suffixé `*IT` pour être exécuté lors de `mvn verify` via Maven Failsafe) pointe vers les scénarios et le package de glue d'intégration :

```java title="CucumberRunnerIT.java"
import static io.cucumber.junit.platform.engine.Constants.*;

@Suite
@IncludeEngines("cucumber")
@SelectPackages("features")
@ConfigurationParameter(key = GLUE_PROPERTY_NAME, value = "fr.insee.formationapirest.integrationtests")
public class CucumberRunnerIT {
}
```

Les plugins configurés dans `junit-platform.properties` restent ainsi surchargeables en CI via `-Dcucumber.plugin=...` (voir [Intégration Cucumber dans GitLab CI](/formation-api-rest/java/tests/cucumber-gitlab/)).

### Préparer et nettoyer la base de données (`BddGlue`)

L'utilitaire [DatabaseManager.java](https://github.com/gaetan-varlet/formation-api-rest/blob/master/applications/application-serveur-2-springboot/src/test/java/fr/insee/formationapirest/integrationtests/utils/DatabaseManager.java) fournit deux opérations réutilisables entre chaque scénario :

- `void insertInTable(String nomSchema, String nomTable, List<Map<String, String>> data)` pour insérer un jeu de données depuis un `DataTable`.
- `void clearDatabase()` pour réinitialiser la base.

```java title="BddGlue.java"
public class BddGlue implements En {

    private static final String PUBLIC = "public";

    public BddGlue(DatabaseManager databaseManager) {
        Before(databaseManager::clearDatabase);

        Given("les vins", (DataTable dataTable) -> {
            List<Map<String, String>> dataToSave = dataTableToListMaps(dataTable);
            databaseManager.insertInTable(PUBLIC, "vin", dataToSave);
        });
    }

    public static List<Map<String, String>> dataTableToListMaps(DataTable dataTable) {
        List<Map<String, String>> dataAsMaps = new ArrayList<>();
        for (Map<String, String> row : dataTable.asMaps()) {
            Map<String, String> normalized = new HashMap<>(row);
            normalized.replaceAll((_, value) -> normalizeCell(value));
            dataAsMaps.add(normalized);
        }
        return dataAsMaps;
    }

    private static String normalizeCell(String value) {
        if ("[empty]".equals(value)) {
            return "";
        }
        if ("[blank]".equals(value)) {
            return " ";
        }
        return value;
    }
}
```

### Tests de lecture et de création

```gherkin title="get-vins.feature"
Feature: Obtenir les vins

    Background: création d'un jeu de données pour vérifier les données renvoyées
        Given les vins
            | chateau   | appellation  | prix |
            | Château 1 | Saint-Julien | 10.5 |
            | Château 2 | Pomerol      | 25   |
            | Château 3 | Pomerol      | 30   |

    Scenario: obtenir tous les vins quand il y a 3 vins en base
        When je récupère tous les vins
        Then le nombre de vins est 3
        Then le vin du chateau "Château 1" de l'appellation "Saint-Julien" à 10.5€ est renvoyé
        Then le vin du chateau "Château 2" de l'appellation "Pomerol" à 25€ est renvoyé
        Then le vin du chateau "Château 3" de l'appellation "Pomerol" à 30€ est renvoyé

    Scenario Outline: obtenir tous les vins d'une appellation existante
        When je récupère tous les vins de l'appellation "<appellation>"
        Then le nombre de vins est <nombre_vins>
        Then le vin du chateau "<chateau>" de l'appellation "<appellation>" à <prix>€ est renvoyé
        Examples: appellation existante
            | appellation  | nombre_vins | chateau   | prix |
            | Saint-Julien | 1           | Château 1 | 10.5 |
            | Pomerol      | 2           | Château 2 | 25   |
```

```gherkin title="create-vins.feature"
Feature: Créer des vins

    Scenario Outline: créer un vin avec des informations justes
        Given je veux créer un vin avec les attributs suivants
            | chateau   | appellation   | prix   |
            | <chateau> | <appellation> | <prix> |
        When je récupère tous les vins
        Then le nombre de vins est 1
        Then le vin du chateau "<chateau>" de l'appellation "<appellation>" à <prix>€ est renvoyé
        Examples:
            | chateau   | appellation | prix |
            | Chateau 1 | app1        | 5    |
            | Chateau 2 | toto        | 1.23 |

    Scenario Outline: créer un vin avec des informations erronées (<testCase>)
        Given je veux créer un vin avec les attributs suivants
            | chateau   | appellation   | prix   |
            | <chateau> | <appellation> | <prix> |
        When je récupère tous les vins
        Then le nombre de vins est 0
        Then j'ai le message d'erreur suivant "<message>"
        Examples:
            | testCase                     | chateau                                             | appellation | prix | message                                                                                                                                   |
            | nom de château trop long     | 123456789012345678901234567890123456789012345678901 | toto        | 5    | le vin renseigné (Vin(id=null, chateau=123456789012345678901234567890123456789012345678901, appellation=toto, prix=5.0)) n'est pas valide |
            | nom de château non renseigné |                                                     | toto        | 5    | le vin renseigné (Vin(id=null, chateau=null, appellation=toto, prix=5.0)) n'est pas valide                                                |
```

```java title="VinGlue.java"
@Slf4j
public class VinGlue implements En {
    private List<Vin> vins;
    private String exception;

    public VinGlue(VinService vinService) {
        Given("je veux créer un vin avec les attributs suivants", (DataTable dataTable) -> {
            try {
                List<Map<String, String>> line = dataTable.asMaps();
                vinService.add(transformMapToVin(line.getFirst()));
                exception = null;
            } catch (Exception e) {
                log.debug("ERREUR lors de la recherche d'anomalies", e);
                exception = e.getMessage();
            }
        });

        When("je récupère tous les vins", () -> {
            vins = vinService.findAll(null);
        });

        When("je récupère tous les vins de l'appellation {string}", (String app) -> {
            vins = vinService.findAll(app);
        });

        Then("le nombre de vins est {int}", (Integer nbExpected) -> {
            assertThat(vins).hasSize(nbExpected);
        });

        Then("le vin du chateau {string} de l'appellation {string} à {double}€ est renvoyé",
                (String chateau, String appellation, Double prix) -> {
                    List<Vin> vinsFiltres = vins.stream()
                        .filter(v -> v.getChateau().equals(chateau) && v.getAppellation().equals(appellation))
                        .toList();
                    assertThat(vinsFiltres).hasSize(1);
                    assertThat(vinsFiltres.getFirst().getPrix()).isEqualTo(prix);
                });

        Then("j'ai le message d'erreur suivant {string}", (String expectedError) -> {
            assertThat(exception).isEqualTo(expectedError);
        });
    }
}
```

### Contrôle des droits d'accès

Pour valider la sécurité sans dépendre d'un serveur d'identité réel, on simule l'absence d'authentification (`401`), un rôle insuffisant (`403`) et le rôle autorisé (`200`).

Avec Spring Security, ajoutez `spring-security-test` pour injecter une authentification simulée via des tags Gherkin (`@WithRoleToto`, `@WithRoleAdmin`) :

```xml title="pom.xml"
<dependency>
    <groupId>org.springframework.security</groupId>
    <artifactId>spring-security-test</artifactId>
    <scope>test</scope>
</dependency>
```

```gherkin title="security.feature"
Feature: Tester les droits d'accès

    Scenario: impossibilité d'accéder au endpoint /hello-secured sans jeton
        When je fais une requête HTTP en GET sur l'url "/hello-secured"
        Then j'obtiens un code retour HTTP 401

    @WithRoleToto
    Scenario: impossibilité d'accéder au endpoint /hello-secured avec un mauvais rôle
        When je fais une requête HTTP en GET sur l'url "/hello-secured"
        Then j'obtiens un code retour HTTP 403

    @WithRoleAdmin
    Scenario: possibilité d'accéder au endpoint /hello-secured avec le rôle admin
        When je fais une requête HTTP en GET sur l'url "/hello-secured"
        Then j'obtiens un code retour HTTP 200
```

```java title="SecurityGlue.java"
public class SecurityGlue implements En {
    private static final String ROLE_PREFIX = "ROLE_";
    private ResultActions result;
    private Authentication currentAuthentication;

    public SecurityGlue(MockMvc mockMvc) {
        After(() -> {
            this.currentAuthentication = null;
            SecurityContextHolder.clearContext();
        });

        Before("@WithRoleAdmin", () -> {
            this.currentAuthentication = buildAuth("admin", "ADMIN_APPLI");
            SecurityContextHolder.getContext().setAuthentication(this.currentAuthentication);
        });

        Before("@WithRoleToto", () -> {
            this.currentAuthentication = buildAuth("toto", "TOTO");
            SecurityContextHolder.getContext().setAuthentication(this.currentAuthentication);
        });

        When("je fais une requête HTTP en GET sur l'url {string}", (String url) -> {
            MockHttpServletRequestBuilder requestBuilder = MockMvcRequestBuilders.get(url);
            if (this.currentAuthentication != null) {
                requestBuilder.with(authentication(this.currentAuthentication));
            }
            result = mockMvc.perform(requestBuilder);
        });

        Then("j'obtiens un code retour HTTP {int}", (Integer codeReponse) -> {
            result.andExpect(MockMvcResultMatchers.status().is(codeReponse));
        });
    }

    private Authentication buildAuth(String username, String role) {
        return new UsernamePasswordAuthenticationToken(
            username,
            "N/A",
            AuthorityUtils.createAuthorityList(ROLE_PREFIX + role)
        );
    }
}
```

## Lancer un fichier ou un scénario ciblé en ligne de commande

Si votre éditeur (comme VS Code) ne propose pas de bouton de lancement directement dans les fichiers `.feature`, vous pouvez cibler un fichier ou un scénario précis via Maven Failsafe :

```bash
# Tout un fichier .feature
mvn test-compile failsafe:integration-test failsafe:verify \
  -Dit.test=CucumberRunnerIT \
  -Dcucumber.features=src/test/resources/features/vins.feature

# Un unique scénario (en indiquant le numéro de ligne du Scenario)
mvn test-compile failsafe:integration-test failsafe:verify \
  -Dit.test=CucumberRunnerIT \
  -Dcucumber.features=src/test/resources/features/vins.feature:10

# Ou tous les scénarios portant un tag précis
mvn test-compile failsafe:integration-test failsafe:verify \
  -Dit.test=CucumberRunnerIT \
  -Dcucumber.filter.tags="@monTag"
```

Si `spring.output.ansi.enabled=ALWAYS` n'est pas déjà défini dans `application.properties`, ajoutez `-Dspring.output.ansi.enabled=ALWAYS` à la commande pour conserver la coloration ANSI des logs Spring Boot dans le terminal (voir [Configuration pour les tests](/formation-api-rest/java/tests/configuration-tests/#lancer-un-test-ciblé-en-ligne-de-commande)).
