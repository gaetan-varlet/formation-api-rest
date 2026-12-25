---
title: "Filtres et intercepteurs"
---

Certaines responsabilités d'une API sont **transversales** à toutes les routes : journaliser les appels, compresser les réponses, gérer les appels multi-origines (CORS) ou contrôler la sécurité. Pour **mutualiser** ces traitements au lieu de les dupliquer dans chaque contrôleur, un serveur HTTP fait passer chaque appel par une **chaîne de filtres** : chacun peut agir **avant** le contrôleur (contrôler un accès, logger l'entrée) puis **après** (ajouter un en-tête, compresser la réponse, mesurer la durée).

## Chaîne de filtres HTTP (Filtres Servlet)

En Java / Spring Boot, cette chaîne repose sur un **filtre Servlet** (`jakarta.servlet.Filter`), placé en amont du contrôleur pour intercepter les requêtes et réponses HTTP :

![La chaîne des filtres](../../../../assets/images/filter-chain.svg "La chaîne des filtres")

### Appliquer un filtre à toutes les routes (`@Component`)

En annotant la classe avec `@Component`, le filtre s'applique automatiquement à **toutes** les URLs de l'application :

```java title="SimpleFilter.java"
import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@Order(2) // Ordre d'exécution dans la chaîne des filtres
public class SimpleFilter implements Filter {

    @Override
    public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
            throws IOException, ServletException {

        HttpServletRequest httpRequest = (HttpServletRequest) request;
        log.info("Début de la requête {}", httpRequest.getRequestURI());

        chain.doFilter(request, response); // Passe la main au filtre suivant / contrôleur

        log.info("Fin de la requête {}", httpRequest.getRequestURI());
    }
}
```

### Restreindre un filtre à certaines routes (`FilterRegistrationBean`)

Pour n'appliquer un filtre qu'à un motif d'URL précis (par exemple `/vins/*`), **retirez `@Component`** de la classe du filtre et déclarez un `FilterRegistrationBean` dans une classe `@Configuration` :

```java title="PartialFilter.java"
@Slf4j
public class PartialFilter implements Filter {

    @Override
    public void doFilter(ServletRequest request, ServletResponse response, FilterChain chain)
            throws IOException, ServletException {

        HttpServletRequest req = (HttpServletRequest) request;
        HttpServletResponse res = (HttpServletResponse) response;

        log.info("Requête sur /vins : {} {}", req.getMethod(), req.getRequestURI());
        chain.doFilter(request, response);
        log.info("Réponse /vins (Content-Type) : {}", res.getContentType());
    }
}
```

```java title="FilterConfig.java"
@Configuration
public class FilterConfig {

    @Bean
    public FilterRegistrationBean<PartialFilter> loggingFilter() {
        FilterRegistrationBean<PartialFilter> registrationBean = new FilterRegistrationBean<>();
        registrationBean.setFilter(new PartialFilter());
        registrationBean.addUrlPatterns("/vins/*");
        registrationBean.setOrder(3);
        return registrationBean;
    }
}
```

## Compresser les réponses HTTP

Lorsque les réponses JSON sont volumineuses, le serveur peut les compresser à la volée si le client annonce qu'il supporte la compression via l'en-tête **`Accept-Encoding: gzip`** (le serveur renvoie alors **`Content-Encoding: gzip`** et le navigateur décompresse automatiquement).

:::note[En pratique avec Spring Boot]
Avec le serveur embarqué de Spring Boot (Tomcat/Jetty/Undertow), il suffit d'activer `server.compression.enabled=true` dans `application.properties` (voir [Packaging et configuration par environnement](/formation-api-rest/java/deploiement/packaging-environnements/#activer-la-compression-des-réponses-http)).

Dans d'anciennes architectures `.war` sur serveur externe, on utilisait parfois une bibliothèque tierce comme [Ziplet](https://github.com/ziplet/ziplet) enregistrée via `FilterRegistrationBean` *(attention : Ziplet 2.x repose sur l'ancien namespace `javax.servlet`)*.
:::

<details>
<summary>Exemple historique avec Ziplet (hérité javax.servlet)</summary>

```xml title="pom.xml"
<dependency>
    <groupId>com.github.ziplet</groupId>
    <artifactId>ziplet</artifactId>
    <version>2.4.1</version>
</dependency>
```

```java title="ZipletConfig.java"
@Configuration
public class ZipletConfig {

    @Bean
    public FilterRegistrationBean<CompressingFilter> compressingFilter() {
        FilterRegistrationBean<CompressingFilter> registrationBean = new FilterRegistrationBean<>();
        registrationBean.setFilter(new CompressingFilter());
        registrationBean.setOrder(1);
        return registrationBean;
    }
}
```

</details>

## Intercepter au niveau du contrôleur (`HandlerInterceptor`)

Deux niveaux d'interception répondent à des besoins distincts : un **filtre bas niveau** agit sur la requête HTTP brute avant le routage (idéal pour sécurité, CORS, compression, logs globaux), alors qu'un **intercepteur applicatif** s'exécute après le routage, juste autour du contrôleur ciblé (utile quand on a besoin de connaître la méthode métier appelée ou ses annotations).

Avec Spring MVC, un **filtre Servlet** intervient au niveau Tomcat (avant Spring Security et le routage), tandis qu'un **intercepteur Spring** se situe à l'intérieur du `DispatcherServlet`, juste autour des méthodes `@RestController` (ce qui donne accès au `HandlerMethod` ciblé, à ses annotations, etc.).

1. Implémentez l'interface **`HandlerInterceptor`** (`@Component`) en redéfinissant tout ou partie des 3 méthodes :
   - **`preHandle(...)`** : exécutée **avant** le contrôleur ; retourne `true` pour poursuivre l'appel, ou `false` pour l'interrompre.
   - **`postHandle(...)`** : exécutée **après** le contrôleur (avant le rendu éventuel d'une vue).
   - **`afterCompletion(...)`** : exécutée en toute fin de traitement de la requête (y compris en cas d'exception, utile pour nettoyer un `ThreadLocal` ou mesurer la durée totale).
2. Enregistrez l'intercepteur auprès de Spring MVC en implémentant **`WebMvcConfigurer`** (`addInterceptors(InterceptorRegistry registry)`).

:::note[Lien avec Spring Security]
Spring Security s'appuie directement sur cette chaîne de filtres Servlet via un bean `SecurityFilterChain` exécuté avant vos contrôleurs. Avant de le configurer, découvrez les [Principes de sécurité](/formation-api-rest/java/securite/principes-securite/), puis leur mise en œuvre dans [Sécuriser son API avec Spring Security et Keycloak](/formation-api-rest/java/securite/spring-security-keycloak/).
:::
