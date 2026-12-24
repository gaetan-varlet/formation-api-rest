---
title: "Les tests unitaires"
---

Un **test unitaire** vérifie rapidement et de façon déterministe une unité de logique métier en mémoire, sans base de données ni serveur HTTP (selon la structure *Given / When / Then* ou *Arrange / Act / Assert*). On ne recourt à des doublures (*mocks* / *stubs*) que lorsqu'il faut isoler un collaborateur externe.

En Java / Spring Boot, les classes de test se placent dans `src/test/java` (dans le même package que la classe testée) et se terminent par **`Test`** pour être exécutées lors de `mvn test`, en s'appuyant sur **JUnit 5**, **AssertJ** et **Mockito** (embarqués par le starter de test Spring Boot).

*(Comme vu dans [Stratégies de tests](/formation-api-rest/java/tests/strategie-tests/), privilégiez les tests unitaires purs sur la logique métier sans dépendance technique.)*

## Test unitaire pur (sans framework ni doublure)

Pour une règle de calcul ou un validateur sans dépendance externe, JUnit 5 et AssertJ suffisent — l'exécution prend quelques millisecondes :

```java title="TarifCalculateurTest.java"
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class TarifCalculateurTest {

    private final TarifCalculateur calculateur = new TarifCalculateur();

    @Test
    void appliqueRemiseDe10PourCentDesSixBouteilles() {
        double prixUnitaire = 20.0;
        int quantite = 6;

        double total = calculateur.calculerTotal(prixUnitaire, quantite);

        // 6 × 20 € = 120 €, avec 10 % de remise -> 108 €
        assertThat(total).isEqualTo(108.0);
    }
}
```

## Isoler un collaborateur avec une doublure (Mockito)

Une doublure (*stub* / *mock*) remplace un collaborateur externe (accès à la base, autre service) par un comportement simulé, afin de tester uniquement la logique de la classe ciblée sans infrastructure.

En Java, **Mockito** (embarqué par le starter de test Spring Boot) initialise ces doublures avec `@ExtendWith(MockitoExtension.class)`, `@Mock` et `@InjectMocks` :

```java title="src/test/java/fr/insee/formationapirest/service/VinServiceTest.java"
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class VinServiceTest {

    @Mock
    private VinRepository vinRepository;

    @InjectMocks
    private VinService vinService;

    @Test
    void recupererTousLesVins() {
        // Given
        Vin vin1 = creerVin(1L, "Château 1", "Saint-Julien", 10.0);
        Vin vin2 = creerVin(2L, "Château 2", "Pomerol", 25.0);
        when(vinRepository.findAll()).thenReturn(List.of(vin1, vin2));

        // When
        List<Vin> vinsRetournes = vinService.getAll();

        // Then
        assertThat(vinsRetournes).hasSize(2);
        assertThat(vinsRetournes.get(0).getChateau()).isEqualTo("Château 1");
    }

    @Test
    void getByIdLeveExceptionSiVinInconnu() {
        // Given
        when(vinRepository.findById(99L)).thenReturn(Optional.empty());

        // When / Then
        assertThatThrownBy(() -> vinService.getById(99L))
            .isInstanceOf(VinInconnuException.class);
    }

    private Vin creerVin(Long id, String chateau, String appellation, double prix) {
        Vin vin = new Vin();
        vin.setId(id);
        vin.setChateau(chateau);
        vin.setAppellation(appellation);
        vin.setPrix(prix);
        return vin;
    }
}
```

:::tip[Bonnes pratiques JUnit 5 & Mockito]
- **Pas de `public` requis :** en JUnit 5, les classes et méthodes `@Test` peuvent rester en visibilité package-private.
- **Stubber dans chaque test plutôt que dans `@BeforeEach` :** cela garde chaque scénario autonome et évite d'avoir à contourner le mode strict par défaut de Mockito avec `@MockitoSettings(strictness = Strictness.LENIENT)` lorsqu'un test n'utilise pas tous les `when(...)` du `setUp()`.
- **Privilégier `AssertJ` (`assertThat`, `assertThatThrownBy`) :** plus lisible et mieux typé que les assertions JUnit classiques.
:::
