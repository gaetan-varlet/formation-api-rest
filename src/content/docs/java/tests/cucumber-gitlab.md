---
title: "Intégration Cucumber dans GitLab CI"
---

:::caution[Page à revoir]
Cette page est en cours de révision : les exemples `.gitlab-ci.yml` ci-dessous restent à compléter sur la transmission des artefacts entre jobs, les noms des rapports et les règles GitLab Pages.
:::

## Réduire les logs dans le pipeline

GitLab CI tronque la console du job au-delà d'une taille limite configurable côté runner (souvent quelques Mo par défaut). Pour éviter qu'un échec de test soit masqué par des milliers de lignes de trace, désactivez le proxy SQL, passez les logs applicatifs en `INFO` et remplacez le plugin Cucumber `pretty` par `summary` :

```yaml title=".gitlab-ci.yml"
variables:
  MAVEN_TEST_OPTS: >-
    -Dapp.datasource-proxy.enabled=false
    -Dlog.level=INFO
    -Dlogging.level.fr.insee=INFO
    -Dcucumber.plugin=summary,html:target/rapport-cucumber.html,junit:target/junit.xml

job_tests_build:
  script:
    - mvn clean verify $MAVEN_TEST_OPTS
```

Rôle de chaque option :

- **`-Dapp.datasource-proxy.enabled=false`** : désactive totalement `datasource-proxy` afin de ne logguer aucune requête SQL (voir [Logger les requêtes SQL (datasource-proxy)](/formation-api-rest/java/acces-donnees/datasource-proxy/)).
- **`-Dlog.level=INFO` et `-Dlogging.level.fr.insee=INFO`** : coupe les logs `DEBUG` et `TRACE`, y compris si un scénario démarre `Application.main(...)` qui recharge `application.properties`.
- **`-Dcucumber.plugin=summary,...`** : remplace `pretty` (qui imprime tous les steps et tables Gherkin sur stdout) par `summary` (n'affiche que le bilan final et les éventuels échecs), tout en conservant `html` (rapport lisible pour GitLab Pages) et `junit` (onglet *Tests* GitLab). D'autres plugins (`json`, `usage`) ne sont utiles que si un outil tiers les exploite. Pour que cette surcharge fonctionne, `cucumber.plugin` doit être défini dans `src/test/resources/junit-platform.properties` et non via `@ConfigurationParameter` sur `CucumberRunnerIT` (voir [Tests BDD avec Cucumber](/formation-api-rest/java/tests/cucumber/)).

## Publier le rapport sur GitLab Pages

```yaml title=".gitlab-ci.yml"
pages:
  stage: deploy-reports
  needs:
    - job_tests_build
  script:
    - mkdir public
    - mv ./target/rapport-cucumber.html public/rapport-cucumber.html
  artifacts:
    paths:
      - public/
  allow_failure: true
  only:
    - main
```
