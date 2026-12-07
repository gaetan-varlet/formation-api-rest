package fr.insee.formationapirest.config;

import java.util.Arrays;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationEnvironmentPreparedEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.EnumerablePropertySource;
import org.springframework.core.env.Environment;

/**
 * Listener Spring permettant de journaliser au démarrage toutes les propriétés effectivement
 * résolues par Spring Boot tout en masquant les secrets, afin de diagnostiquer facilement la
 * configuration d'un environnement.
 *
 * <p><strong>Pourquoi {@link ApplicationEnvironmentPreparedEvent} ?</strong> Cet événement est
 * déclenché très tôt dans le cycle de démarrage : l'environnement et toutes ses sources (fichiers
 * {@code application*.properties}, variables d'environnement, options {@code -D}, arguments CLI)
 * sont prêts, mais aucun bean Spring ni connexion à la base de données n'a encore été initialisé.
 * Les propriétés sont donc visibles dans les logs même si l'application échoue ensuite à démarrer.
 *
 * <p><strong>Enregistrement obligatoire dans {@code main()} :</strong> l'événement survenant avant
 * la création de l'{@code ApplicationContext}, cette classe ne doit pas être annotée
 * {@code @Component}. Elle doit être enregistrée explicitement au lancement :
 *
 * <pre>{@code
 * SpringApplication sa = new SpringApplication(FormationApiRestApplication.class);
 * sa.addListeners(new PropertiesLogger());
 * sa.run(args);
 * }</pre>
 *
 * <p><strong>Limite :</strong> les propriétés déclarées plus tard via {@code @PropertySource} sur
 * des classes {@code @Configuration} ne sont pas encore chargées à ce stade.
 */
public class PropertiesLogger implements ApplicationListener<ApplicationEnvironmentPreparedEvent> {

    private static final Logger log = LoggerFactory.getLogger(PropertiesLogger.class);

    private static final String MASQUE = "******";

    private static final String MASQUE_IDENTIFIANTS_URL = "://" + MASQUE + "@";

    private static final String SEPARATEUR =
            "============================================================================";

    /*
     * Toute clé contenant l'un de ces mots-clés (insensible à la casse) voit sa valeur remplacée
     * par MASQUE.
     * - "sun.java.command" est inclus car la JVM y expose la ligne de commande complète, qui peut
     *   contenir des secrets passés via -D... ou --...
     * - Des mots trop génériques ("key", "auth", "authorization") sont volontairement exclus afin de
     *   ne pas masquer à tort des propriétés non sensibles comme "keycloak.auth-server-url" ou
     *   "springdoc.swagger-ui.oauth.use-pkce-with-authorization-code-grant". Pour les en-têtes
     *   d'autorisation, on privilégie des motifs plus ciblés ("authorization-header",
     *   "authorization_header").
     */
    private static final Set<String> MOTS_CLES_SENSIBLES =
            Set.of(
                    "password",
                    "pwd",
                    "passphrase",
                    "jeton",
                    "token",
                    "secret",
                    "credential",
                    "apikey",
                    "api-key",
                    "api_key",
                    "private-key",
                    "private_key",
                    "authorization-header",
                    "authorization_header",
                    "sun.java.command");

    /*
     * Complète le masquage par nom de clé en neutralisant les identifiants "user:password"
     * directement présents dans une URL (ex. JDBC, proxy HTTP).
     * Précompilé en constante pour éviter toute recompilation à chaque propriété parcourue.
     * L'exclusion de ':' côté utilisateur et les quantificateurs possessifs ('++') garantissent
     * un temps d'exécution linéaire sans backtracking (prévention ReDoS).
     */
    private static final Pattern PATTERN_IDENTIFIANTS_URL =
            Pattern.compile("://[^:/@\\s]++:[^/@\\s]++@");

    @Override
    public void onApplicationEvent(ApplicationEnvironmentPreparedEvent event) {
        // Évite le parcours et la résolution des propriétés si le niveau INFO est désactivé
        if (!log.isInfoEnabled()) {
            return;
        }

        ConfigurableEnvironment environment = event.getEnvironment();

        log.info(SEPARATEUR);
        log.info("                            Valeurs des properties                          ");
        log.info(SEPARATEUR);

        environment.getPropertySources().stream()
                .<String>mapMulti((source, consumer) -> {
                    // Les sources Spring internes non énumérables (ex. "random",
                    // "jndiProperties") ne peuvent pas lister leurs clés et sont ignorées
                    // silencieusement
                    if (source instanceof EnumerablePropertySource<?> enumerable) {
                        Arrays.stream(enumerable.getPropertyNames()).forEach(consumer);
                    }
                })
                .filter(Objects::nonNull)
                // Évite les doublons lorsqu'une clé est surchargée dans plusieurs sources tout en
                // affichant sa valeur effective triée alphabétiquement pour faciliter la lecture
                .distinct()
                .sorted()
                .forEach(cle -> log.info("{} = {}", cle, resoudreValeurMasquee(cle, environment)));

        log.info(SEPARATEUR);
    }

    private static String resoudreValeurMasquee(String cle, Environment environment) {
        String valeur;
        try {
            valeur = environment.getProperty(cle);
        } catch (IllegalArgumentException e) {
            // Empêche qu'un placeholder ${...} introuvable ne fasse échouer le démarrage de
            // l'application uniquement pour la journalisation
            return "<impossible à résoudre : " + e.getMessage() + ">";
        }

        // Retourne "" plutôt que le masque afin de distinguer une propriété vide d'un secret
        // renseigné
        if (valeur == null || valeur.isBlank()) {
            return "";
        }
        if (estCleSensible(cle)) {
            return MASQUE;
        }
        return masquerIdentifiantsDansUrl(valeur);
    }

    private static boolean estCleSensible(String cle) {
        // Normalisation avec Locale.ROOT pour rester indépendant de la locale système
        String cleMinuscule = cle.toLowerCase(Locale.ROOT);
        return MOTS_CLES_SENSIBLES.stream().anyMatch(cleMinuscule::contains);
    }

    private static String masquerIdentifiantsDansUrl(String valeur) {
        // Ne remplace que le couple "utilisateur:motDePasse" situé entre "://" et "@".
        // Si la valeur ne contient pas d'identifiants dans l'URL (ex. "https://api.exemple.fr"),
        // elle est retournée intacte en clair ; sinon, seule la partie identifiants est masquée
        // (ex. "jdbc:postgresql://user:secret@host/db" -> "jdbc:postgresql://******@host/db").
        return PATTERN_IDENTIFIANTS_URL.matcher(valeur).replaceAll(MASQUE_IDENTIFIANTS_URL);
    }
}
