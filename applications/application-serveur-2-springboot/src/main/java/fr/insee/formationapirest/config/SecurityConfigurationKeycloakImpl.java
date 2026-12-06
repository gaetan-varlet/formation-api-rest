package fr.insee.formationapirest.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.annotation.web.configurers.AuthorizeHttpRequestsConfigurer;
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer.FrameOptionsConfig;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Configuration de la sécurité HTTP de l'API (Spring Security) : API stateless sécurisée par
 * jetons JWT Keycloak, CORS et droits d'accès sur les routes.
 */
@ConditionalOnProperty(name = "formationapirest.security", havingValue = "keycloak")
@Configuration
// Active l'annotation standard Jakarta @RolesAllowed("...") sur les contrôleurs
@EnableMethodSecurity(jsr250Enabled = true)
public class SecurityConfigurationKeycloakImpl {

    private static final String[] URLS_SWAGGER = {
        "/", "/swagger-ui.html", "/swagger-ui/**", "/v3/api-docs/**"
    };
    private static final String[] URLS_PUBLIQUES = {"/vin", "/vin/**", "/hello"};
    private static final String[] URLS_AUTHENTIFIEES = {"/mon-nom", "/hello-secured"};
    private static final String[] URLS_ADMIN = {"/environnement"};

    private final boolean h2ConsoleEnabled;

    public SecurityConfigurationKeycloakImpl(
            @Value("${spring.h2.console.enabled:false}") boolean h2ConsoleEnabled) {
        this.h2ConsoleEnabled = h2ConsoleEnabled;
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) {
        // Active le CORS avant les contrôles de sécurité
        http.cors(Customizer.withDefaults());
        // Protection CSRF inutile pour une API stateless sans authentification par cookie
        http.csrf(AbstractHttpConfigurer::disable);
        // Aucune HttpSession serveur créée et aucun cookie JSESSIONID envoyé : chaque appel doit
        // embarquer son jeton JWT
        http.sessionManagement(
                session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS));
        // Valide les jetons JWT (Bearer ou DPoP) selon la config Keycloak d'application.properties
        http.oauth2ResourceServer(
                oauth2 -> oauth2.jwt(Customizer.withDefaults()).dPoP(Customizer.withDefaults()));
        http.authorizeHttpRequests(this::configurerAutorisationsUrls);
        // La console H2 utilise des <frame> HTML : on les autorise uniquement en local
        // (en production, X-Frame-Options reste à DENY par défaut contre le clickjacking)
        if (h2ConsoleEnabled) {
            http.headers(headers -> headers.frameOptions(FrameOptionsConfig::sameOrigin));
        }
        return http.build();
    }

    private void configurerAutorisationsUrls(
            AuthorizeHttpRequestsConfigurer<HttpSecurity>.AuthorizationManagerRequestMatcherRegistry
                    authorize) {
        authorize
                .requestMatchers(HttpMethod.GET, URLS_SWAGGER)
                .permitAll()
                .requestMatchers(HttpMethod.GET, URLS_PUBLIQUES)
                .permitAll()
                .requestMatchers(URLS_AUTHENTIFIEES)
                .authenticated()
                .requestMatchers(URLS_ADMIN)
                .hasRole("ADMIN_TOUCAN");
        // Console H2 autorisée uniquement en local si activée
        if (h2ConsoleEnabled) {
            authorize.requestMatchers("/h2-console/**").permitAll();
        }
        // Toutes les autres requêtes exigent au minimum un jeton JWT valide
        authorize.anyRequest().authenticated();
    }
}
