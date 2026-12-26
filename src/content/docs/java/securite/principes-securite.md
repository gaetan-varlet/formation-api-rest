---
title: "Principes de sécurité"
---

Sécuriser une API REST consiste à répondre à deux questions distinctes : **qui appelle** (*authentification*, prouver une identité) et **que peut-il faire** (*autorisation*, contrôler les droits sur une route ou une donnée). Avant de passer à la mise en œuvre technique, il est utile de comprendre pourquoi une API REST ne s'authentifie pas de la même façon qu'une application web classique, et quelles options existent entre un front-end JavaScript et une API.

## L'authentification HTTP (en-tête `Authorization`)

Le protocole HTTP prévoit un mécanisme standard pour contrôler l'accès à une ressource : si la requête ne prouve pas qui appelle, le serveur répond **`401 Unauthorized`**, et le client retransmet sa preuve dans l'en-tête **`Authorization`** selon deux formats courants :

- **`Basic`** : identifiant et mot de passe encodés en Base64 (`Authorization: Basic ...`).
- **`Bearer`** : jeton d'accès signé obtenu auprès d'un serveur d'authentification (`Authorization: Bearer <jeton>`).

![Diagramme de séquence d'authentification HTTP Basic et rappel du mode Bearer avec jeton JWT](../../../../assets/images/authentification.svg "Cinématique d'authentification HTTP")

<details>
<summary>Transcription textuelle du schéma</summary>

1. Le client envoie `GET /home` sans en-tête `Authorization`.
2. Le serveur répond `401 Unauthorized` avec `WWW-Authenticate: Basic realm="localhost"`.
3. Le client renvoie `GET /home` avec `Authorization: Basic YWxpc2U6cGFzc3dvcmQ=` (identifiants encodés en Base64).
4. Le serveur vérifie les identifiants et répond `200 OK`.
- En mode **Bearer / Keycloak (OIDC)**, le client obtient d'abord un jeton JWT signé puis envoie `Authorization: Bearer <token>`.

</details>

Dans un navigateur, cette preuve d'identité peut transiter par cet en-tête **`Authorization`** **ou** par un **cookie de session**, selon l'architecture choisie.

## Application web classique vs API REST + Front JS

La manière de gérer l'authentification dépend directement de l'architecture choisie (voir aussi [Architecture](/formation-api-rest/fondamentaux/architecture/#architecture-traditionnelle-vs-architecture-découplée)) :

- **Application web classique (rendu côté serveur avec moteur de templates) :** le serveur génère les pages HTML complètes. Pour authentifier l'utilisateur, il peut s'appuyer sur un formulaire local **ou, très couramment en entreprise, sur un serveur d'identité comme Keycloak** : la différence avec une API REST ne tient pas à l'usage de Keycloak, mais à la façon de conserver l'état connecté. Une fois l'utilisateur authentifié, le serveur web ouvre une **session serveur** (un espace mémoire qui mémorise l'utilisateur connecté) et renvoie au navigateur un **cookie** contenant l'identifiant de cette session. Le navigateur joint ensuite **automatiquement** ce cookie à chaque requête suivante.
  - *Conséquence sur la montée en charge :* le serveur garde un état (*stateful*). Si plusieurs instances de l'application tournent en parallèle, elles doivent partager ces sessions (ou rediriger un utilisateur toujours vers la même instance).
  - *Conséquence sécurité :* comme le navigateur envoie automatiquement le cookie même depuis un autre site, un attaquant peut vous faire déclencher une action à votre insu (attaque **CSRF**). Pour s'en protéger, on configure l'attribut **`SameSite`** du cookie et on vérifie un **jeton CSRF** secret sur chaque action *(ces mécanismes sont détaillés juste ci-dessous)*.
- **Architecture découplée (Front JS + API REST) :** le navigateur charge une application statique (HTML/JS/CSS) qui appelle ensuite une API REST retournant des données JSON. Cette API est généralement conçue **sans état (*stateless*)** : elle ne garde aucune session utilisateur en mémoire entre deux appels. Pour prouver qui appelle sur chaque requête, le client envoie généralement un **jeton signé** (un petit texte cryptographique, obtenu lors de la connexion auprès d'un serveur d'identité comme Keycloak, qui atteste de l'identité et des droits de l'utilisateur) dans un en-tête HTTP — ou, dans certaines variantes, via un cookie protégé. N'importe quelle instance de l'API peut ainsi vérifier ce jeton et répondre. Le front et l'API étant souvent servis sur des origines différentes, le navigateur impose également des règles d'autorisation (**CORS**, détaillé ci-dessous).

![Diagrammes de séquence unidirectionnels comparant une application web classique avec rendu serveur (8 étapes avec redirection vers Keycloak, retour vers l'application, session mémoire et cookie) et une architecture découplée Front JS + API REST (6 étapes avec serveur statique, Keycloak et API REST sans session)](../../../../assets/images/auth-web-vs-api.svg "Application web classique vs Front JS + API REST")

<details>
<summary>Transcription textuelle du schéma</summary>

1. **Application web classique (rendu serveur) :**
   1. Le navigateur envoie `GET /accueil` au serveur web (sans cookie).
   2. Le serveur web répond par une redirection vers Keycloak.
   3. L'utilisateur se connecte sur Keycloak.
   4. Keycloak redirige le navigateur vers l'application web (utilisateur authentifié).
   5. Le navigateur revient sur le serveur web, qui crée une session en mémoire.
   6. Le serveur web renvoie la page HTML et pose un cookie de session.
   7. Au clic suivant, le navigateur envoie `GET /page` avec le cookie (ajouté automatiquement).
   8. Le serveur web retrouve la session en mémoire et renvoie la page HTML.
   - Le serveur est **avec état (*stateful*)** et nécessite une **protection CSRF** (`SameSite` + jeton CSRF).
2. **Front JS + API REST (découplée — cas courant) :**
   1. Le navigateur envoie `GET /` au serveur statique (1re visite).
   2. Le serveur statique renvoie le Front JS (HTML / JS / CSS).
   3. Le navigateur est redirigé vers la page de connexion de Keycloak.
   4. Keycloak renvoie le navigateur sur le Front JS avec un jeton signé (JWT).
   5. Le Front JS envoie sa requête HTTP vers l'API REST avec `Authorization: Bearer <jeton>`.
   6. L'API REST vérifie la signature du jeton sans conserver de session en mémoire, puis renvoie les données JSON.
   - L'API est **sans état (*stateless*)** ; d'autres variantes de connexion existent et sont détaillées plus bas.

</details>

### Comprendre le risque CSRF et ses protections

Le terme **CSRF** (*Cross-Site Request Forgery*, « falsification de requête inter-sites ») désigne une attaque qui profite du fait qu'un navigateur envoie **automatiquement** les cookies d'un site, même lorsque la requête est déclenchée depuis un autre site. On s'en protège en combinant l'attribut **`SameSite`** sur le cookie et un **jeton CSRF** secret.

![Diagrammes de séquence détaillés d'une attaque CSRF : sans protection (connexion légitime, cookie mémorisé, visite du site piégé qui renvoie un faux formulaire caché, envoi automatique du cookie sur POST /virements, virement exécuté) et avec protection (cookie SameSite=Lax et jeton CSRF secret, requête reçue sans cookie ni jeton, rejet 403 Forbidden)](../../../../assets/images/csrf-vulnerable-vs-protege.svg "Attaque CSRF : sans protection vs protégée")

<details>
<summary>Transcription textuelle du schéma</summary>

1. **Sans protection (vulnérable) :**
   1. Vous vous connectez légitimement sur `ma-banque.fr`.
   2. `ma-banque.fr` demande au navigateur de mémoriser `Cookie: JSESSIONID=abc123`.
   3. Plus tard (même l'onglet `ma-banque.fr` fermé), vous visitez `site-piege.com`.
   4. `site-piege.com` renvoie un faux formulaire HTML caché (`POST /virements`).
   5. Votre navigateur envoie `POST /virements (1 000 €)` à `ma-banque.fr` en y **ajoutant automatiquement** `JSESSIONID=abc123`.
   6. `ma-banque.fr` voit un cookie valide et exécute le virement.
2. **Avec protection (bloqué) :**
   1. Lors de la connexion, `ma-banque.fr` pose un cookie `SameSite=Lax` et associe un jeton CSRF secret à la session.
   2. `site-piege.com` renvoie le faux formulaire, mais ne peut pas lire ni deviner ce jeton secret.
   3. Votre navigateur envoie `POST /virements` sans cookie (bloqué par `SameSite=Lax`) et sans jeton CSRF.
   4. `ma-banque.fr` répond `403 Forbidden` : le virement est bloqué. En mode API `Bearer` (sans cookie), le navigateur n'envoie rien tout seul.

</details>

<details>
<summary>Pour aller plus loin : voir le faux formulaire HTML, SameSite et le jeton CSRF en détail</summary>

**Exemple de faux formulaire caché hébergé sur `https://site-piege.com` :**

```html
<form action="https://ma-banque.fr/virements" method="POST">
  <input type="hidden" name="destinataire" value="pirate" />
  <input type="hidden" name="montant" value="1000" />
</form>
<script>document.forms[0].submit();</script>
```

**L'attribut `SameSite` du cookie**

Lorsque `ma-banque.fr` crée le cookie de session, il peut y ajouter une consigne **`SameSite`** qui indique au navigateur s'il a le droit de joindre ce cookie quand la requête part d'un *autre* site (`site-piege.com`) :

- **`SameSite=Strict` :** le navigateur n'envoie le cookie **que** si vous naviguez déjà sur `ma-banque.fr` (jamais si la requête part d'un autre site, même lorsque vous cliquez sur un lien reçu par e-mail : il faudra vous reconnecter).
- **`SameSite=Lax` *(compromis le plus courant)* :** le navigateur envoie le cookie lors d'une navigation normale par lien (`GET` pour ouvrir une page), mais **ne l'envoie pas** pour un formulaire `POST` caché ou un appel déclenché depuis `site-piege.com`. Dans notre exemple, la requête `POST /virements` arrive sans cookie et est donc rejetée.
- **`SameSite=None; Secure` :** le navigateur envoie le cookie **dans tous les cas**, y compris depuis un autre site (l'attribut `Secure` impose alors l'usage de HTTPS). Cette valeur est parfois nécessaire lorsque deux domaines distincts doivent partager un cookie, mais elle n'offre **aucune protection contre le CSRF** : le jeton CSRF devient alors indispensable.

**Le jeton CSRF**

En complément de `SameSite`, le serveur demande une preuve supplémentaire qu'un site tiers ne peut pas fabriquer :

1. Lorsque vous ouvrez le *vrai* formulaire de virement sur `ma-banque.fr`, le serveur génère un code aléatoire secret lié à votre session (ex. `csrf=9f3k2...`) et l'insère dans un champ caché du formulaire (ou le transmet pour que le Front JS le place dans un en-tête HTTP).
2. Quand vous validez depuis `ma-banque.fr`, la requête contient à la fois votre cookie `JSESSIONID=abc123` **et** `csrf=9f3k2...`.
3. Depuis `site-piege.com`, l'attaquant peut déclencher l'envoi automatique de votre cookie, **mais le navigateur lui interdit de lire le contenu des pages de `ma-banque.fr`** : il ne peut ni lire ni deviner ce code aléatoire. La requête piégée arrive sans le bon jeton CSRF et `ma-banque.fr` la bloque immédiatement.

</details>

:::tip[Pourquoi ce risque disparaît sans cookie (en-tête HTTP d'authentification)]
Le cookie est bien **créé par le serveur légitime** (`ma-banque.fr`), puis mémorisé par le navigateur. L'attaque CSRF ne fonctionne que parce que le navigateur **ajoute ce cookie automatiquement** à toute requête dirigée vers `ma-banque.fr`, même quand elle est déclenchée depuis `site-piege.com` (sans que ce site ait besoin de lire le cookie).

À l'inverse, lorsque l'API attend un jeton dans un en-tête HTTP (ex. `Authorization: Bearer <jeton>`, détaillé dans la section suivante), c'est au code JavaScript du vrai site de l'ajouter explicitement :

- **Le navigateur ne l'envoie jamais automatiquement** lors d'une requête déclenchée par `site-piege.com`.
- **Le faux site ne peut pas non plus lire ce jeton** pour l'utiliser lui-même : le navigateur cloisonne strictement chaque site (la mémoire JavaScript et le stockage de `ma-banque.fr` sont inaccessibles à `site-piege.com`).

La seule façon pour un attaquant de voler ce jeton serait d'exécuter son code malveillant *à l'intérieur* de `ma-banque.fr` elle-même — c'est une autre attaque, appelée **XSS**, expliquée juste ci-dessous.

**En pratique :** sur une API sans état (*stateless*) authentifiée **uniquement** par en-tête `Authorization: Bearer` (sans cookie), la protection CSRF n'est **pas utile** et peut être désactivée côté serveur. Elle redevient en revanche indispensable dès qu'un cookie d'authentification est utilisé (même sur une API sans état).
:::

### Comprendre le risque XSS (injection de script)

Contrairement au CSRF (où l'attaque part d'un *autre* site), une faille **XSS** (*Cross-Site Scripting*) permet à un attaquant d'injecter du code JavaScript malveillant **à l'intérieur même de votre vrai site** — par exemple via un commentaire ou un champ texte contenant `<script>...</script>` enregistré en base puis réaffiché tel quel aux autres utilisateurs.

Comme ce script s'exécute *dans* votre site, le navigateur lui fait pleinement confiance : il peut lire tout ce qui est accessible au JavaScript (notamment le `localStorage`, pour voler un jeton non protégé) ou appeler votre API au nom de l'utilisateur connecté.

Deux lignes de défense complémentaires s'appliquent :

- **Neutraliser les saisies avant affichage** (échappement HTML ou assainissement) : voir les exemples concrets dans [Neutralisation des entrées utilisateur](/formation-api-rest/java/securite/neutralisation-entrees/).
- **Limiter l'exposition des jetons côté navigateur** : ne jamais les stocker durablement dans `localStorage`, et privilégier le stockage en mémoire + **DPoP** ou un cookie **`HttpOnly`** *(détaillés ci-dessous)*.

### CORS (*Cross-Origin Resource Sharing*)

Par défaut, un navigateur applique une règle de sécurité appelée **Same-Origin Policy** : une page web ouverte sur un site n'a **pas le droit de lire la réponse** d'un appel JavaScript envoyé vers une autre adresse (autre domaine, port ou protocole).

Imaginez que vous travailliez sur le réseau interne de votre entreprise et que vous visitiez un site piégé (`https://site-piege.com`) : sans cette règle, ce site pourrait demander à votre navigateur d'appeler votre API interne (`https://api-interne.entreprise.fr/annuaire`) et de lui renvoyer tout le contenu !

Le problème, c'est que cette même règle bloque aussi **votre propre application front-end** lorsqu'elle n'est pas hébergée à la même adresse que l'API (ex. `https://mon-front.insee.fr` qui appelle `https://api.insee.fr`). C'est exactement à cela que sert **CORS** : l'API renvoie un en-tête (`Access-Control-Allow-Origin`) qui dit au navigateur *« j'autorise uniquement telle adresse précise à lire mes réponses »*.

Pour les appels d'API utilisant du JSON, une méthode comme `PUT`/`DELETE` ou un en-tête `Authorization`, le navigateur vérifie cette permission **avant** d'envoyer la vraie requête, grâce à une demande préparatoire **`OPTIONS`** (*preflight*) :

![Diagramme de séquence CORS avec requête préliminaire OPTIONS preflight entre le navigateur front-end et une API sur une autre origine](../../../../assets/images/cors-preflight.svg "CORS : Preflight request")

<details>
<summary>Transcription textuelle du schéma</summary>

1. Le navigateur (ex. `https://mon-front.insee.fr`) envoie automatiquement une requête préliminaire `OPTIONS /vins` vers l'API (`https://api.insee.fr`) pour vérifier s'il peut effectuer un `POST /vins`.
2. L'API répond `200 OK` avec l'en-tête `Access-Control-Allow-Origin: https://mon-front.insee.fr`, autorisant l'origine et la méthode.
3. Le navigateur envoie alors la requête réelle `POST /vins`.
4. L'API répond `201 Created` avec l'en-tête `Access-Control-Allow-Origin` ; sans autorisation CORS valide, le navigateur bloque l'accès à la réponse.

</details>

:::caution[Ce que CORS protège — et ce qu'il ne remplace pas]
- **Ne jamais autoriser tous les sites (`*`) sur une API sensible :** si vous configurez CORS pour accepter n'importe quelle origine, vous désactivez la protection du navigateur décrite ci-dessus — un `site-piege.com` peut alors lire les données renvoyées par une API accessible depuis votre poste (intranet ou protégée par cookie).
- **CORS ne bloque pas une attaque CSRF (si on utilise des cookies) :** CORS empêche un site tiers de **lire la réponse**, mais pas d'envoyer un faux formulaire HTML caché (comme le `POST /virements` vu plus haut). Le site piégé ne voit pas le résultat, **mais le virement a quand même été exécuté** : d'où l'utilité de `SameSite` et du jeton CSRF.
- **CORS ne s'applique que dans un navigateur :** un outil comme `curl`, Postman ou un script sur un autre serveur ignore totalement CORS. Ce qui protège réellement vos données, c'est toujours l'**authentification** et la **vérification des droits** côté API.
:::

## Les différentes façons d'authentifier un front JS auprès d'une API REST

Dans une architecture découplée, trois grandes approches permettent de prouver l'identité de l'utilisateur à chaque appel. Elles sont **indépendantes du langage ou du framework** utilisé pour développer l'API.

### 1. L'API gère les comptes elle-même

Sans serveur d'authentification externe, l'API vérifie elle-même l'identifiant et le mot de passe stockés dans sa base :

- **Identifiants envoyés à chaque requête (HTTP *Basic*) :** le client transmet `identifiant:mot_de_passe` à chaque appel, sans cookie ni session serveur. En production avec un front JS, cette option est déconseillée : le navigateur doit conserver le vrai mot de passe en mémoire, et le serveur doit recalculer la vérification cryptographique du mot de passe (volontairement lente) sur chaque requête. Elle reste pratique pour des **tests locaux ou de petits scripts techniques**.
- **Connexion unique (`POST /login`) puis session ou jeton maison :** l'API vérifie les identifiants une seule fois, puis renvoie un cookie de session ou un **jeton signé** généré par ses soins. C'est plus simple sur un petit projet autonome, mais chaque application doit tout réimplémenter (stockage sécurisé des mots de passe, réinitialisation, double authentification, révocation) et il n'y a pas de **connexion unique (*SSO*, *Single Sign-On*)** permettant de passer d'une application à l'autre sans se reconnecter.

### 2. Déléguer à un serveur d'authentification + jeton dans un en-tête HTTP (approche retenue ici)

L'API confie l'authentification à un **fournisseur d'identité** spécialisé (selon les standards **OAuth2 / OpenID Connect**, par exemple Keycloak). L'utilisateur se connecte auprès de ce serveur, qui délivre un **jeton signé** (format **JWT**, *JSON Web Token*) contenant son identité et ses rôles.

- Le front JS transmet ce jeton à l'API dans un en-tête HTTP (`Authorization: Bearer <jeton>`).
- L'API se contente de vérifier mathématiquement la signature du jeton grâce aux clés publiques publiées par le fournisseur d'identité : pas de session serveur, pas de cookie d'authentification, donc **pas de risque CSRF**.
- **Point de vigilance côté front :** comme le code JavaScript manipule le jeton, il ne faut **pas** le stocker dans le `localStorage` du navigateur. En cas de faille **XSS**, un attaquant pourrait lire ce stockage et voler le jeton. On privilégie le stockage en mémoire JavaScript (le temps de l'onglet), renforcé par **PKCE** et **DPoP** *(détaillés ci-dessous)*.

<details>
<summary>Pour aller plus loin : comment PKCE et DPoP renforcent cette approche</summary>

- **PKCE (*Proof Key for Code Exchange*) — sécuriser l'étape de connexion :** lors du retour depuis Keycloak, l'URL contient un court code temporaire. Grâce à PKCE, le Front JS génère un secret temporaire unique au moment de partir vers la page de connexion, et doit le représenter à Keycloak pour échanger le code contre le jeton. Même si un attaquant intercepte ce code au passage, il ne peut pas obtenir de jeton à votre place.
- **DPoP (*Demonstrating Proof-of-Possession*) — empêcher la réutilisation d'un jeton volé :** le navigateur génère une clé cryptographique privée non copiable, et Keycloak lie le jeton à cette clé. À chaque appel vers l'API, le Front JS joint une petite signature prouvant qu'il détient bien cette clé : même si un attaquant réussissait à copier le texte du jeton, il lui serait inutilisable ailleurs — depuis une autre machine, un autre navigateur, un autre onglet sur un autre site, ou encore depuis un outil sur la même machine (`curl`, Postman…).

</details>

### 3. Déléguer à un serveur d'authentification + cookie protégé (approche *BFF*)

Pour que le code JavaScript du navigateur ne manipule **jamais** le jeton, on peut passer par un intermédiaire serveur — appelé **BFF** (*Backend For Frontend*) — qui gère la connexion auprès du fournisseur d'identité et place la preuve d'authentification dans un **cookie `HttpOnly`**. L'attribut `HttpOnly` interdit à tout script JavaScript de lire ou d'exfiltrer le jeton hors du navigateur (même si, en cas de faille XSS active, un attaquant peut encore déclencher des actions depuis la page ouverte). Ce n'est pas forcément une solution « absolument plus sûre » que l'approche précédente lorsqu'elle est renforcée par **PKCE** et **DPoP** : l'écart de sécurité est aujourd'hui réduit, et en contrepartie du cookie **la protection CSRF redevient obligatoire**.

<details>
<summary>Pour aller plus loin : deux façons de mettre en œuvre un BFF (serveur dédié ou porté par l'API)</summary>

- **Serveur intermédiaire dédié (BFF ou passerelle) :** un petit composant serveur conserve la session et les jetons, communique avec le navigateur par cookie `HttpOnly`, puis ajoute lui-même l'en-tête `Authorization: Bearer <jeton>` lorsqu'il appelle l'API métier. L'API métier reste ainsi purement sans état et inchangée.
- **Porté directement par l'API en mode sans état :** l'API expose elle-même les routes de connexion (`/auth/login`, `/auth/callback`, déconnexion, rafraîchissement) et place **directement le jeton signé (JWT)** dans le cookie `HttpOnly`, plutôt qu'un identifiant de session en mémoire. Elle peut en parallèle continuer à accepter l'en-tête `Authorization: Bearer <jeton>` pour Swagger, les tests ou d'autres clients techniques. Aucune session serveur n'est stockée (la montée en charge horizontale reste simple), mais **trois points de vigilance** s'appliquent :
  1. **La protection CSRF redevient indispensable :** dès qu'un navigateur envoie automatiquement un cookie d'authentification à chaque appel, il faut combiner l'attribut `SameSite` et un jeton CSRF.
  2. **Taille limitée d'un cookie (~4 Ko) :** au-delà, le navigateur peut rejeter ou tronquer le cookie. Un jeton JWT contenant beaucoup de rôles ou de groupes peut dépasser cette limite.
  3. **Couplage et même domaine :** le front et l'API doivent partager le même domaine (ou un reverse-proxy commun) pour que le cookie circule proprement, et la logique de connexion (URLs de retour, secret client) est couplée à l'API.

</details>

![Trois stratégies d'authentification entre un front JS et une API REST : comptes gérés par l'API, serveur d'identité avec en-tête Bearer, et serveur d'identité avec cookie HttpOnly (approche BFF)](../../../../assets/images/auth-api-strategies.svg "3 stratégies d'authentification Front JS + API REST")

<details>
<summary>Transcription textuelle du schéma</summary>

1. **Comptes gérés par l'API (sans serveur d'identité) :** le navigateur envoie `Basic` (`id:mdp` à chaque appel) ou appelle `POST /login` ; l'API vérifie le mot de passe en base et renvoie un cookie de session ou un jeton maison. Simple pour tester, mais l'API porte toute la sécurité des mots de passe et il n'y a pas de SSO.
2. **Serveur d'identité + en-tête Bearer (approche retenue ici) :** le navigateur (Front JS) se connecte au serveur d'identité (ex. Keycloak), garde le jeton signé (JWT) en mémoire JS, puis l'envoie dans `Authorization: Bearer <JWT>` (éventuellement avec DPoP) vers l'API REST sans état. Pas de session ni de cookie (pas de CSRF), mais éviter `localStorage` (risque XSS).
3. **Serveur d'identité + cookie protégé HttpOnly (BFF) :** le navigateur échange uniquement un cookie `HttpOnly` (invisible au JS) avec un BFF dédié ou des routes `/auth` portées par l'API. Ce composant dialogue avec le serveur d'identité (OIDC / JWT) et transmet ou vérifie le jeton côté API métier. Forte protection XSS, mais protection CSRF nécessaire et limite d'environ 4 Ko si le JWT est placé directement dans le cookie.

</details>

### En résumé : quelle approche choisir ?

- **Tests locaux ou petit projet isolé sans SSO :** comptes gérés par l'API (`HTTP Basic` pour tester, ou `POST /login` maison).
- **Standard API REST moderne multi-clients *(approche retenue ici)* :** serveur d'identité (ex. Keycloak) + en-tête `Authorization: Bearer <jeton>` (en mémoire JS, avec PKCE et DPoP) — sans session ni CSRF, compatible SPA, mobile et outils.
- **Ne jamais manipuler de jeton côté JavaScript :** approche **BFF** avec cookie `HttpOnly` (en contrepartie d'une protection CSRF obligatoire et d'un intermédiaire ou de routes `/auth` à gérer).

## Quand une API appelle une autre API

Lorsqu'il n'y a pas de navigateur ni d'utilisateur humain devant l'écran, deux mécanismes s'appuient tous deux sur un jeton `Authorization: Bearer <jeton>` auprès du fournisseur d'identité (ex. Keycloak) :

- **Compte de service dédié *(cas le plus courant)* :** l'API appelante possède son propre compte technique, demande un jeton en son propre nom au fournisseur d'identité, puis appelle l'API cible avec ce jeton.
- **Transmission du jeton de l'utilisateur *(moins courant, mais parfois nécessaire)* :** l'API appelante transfère le jeton de l'utilisateur reçu dans la requête initiale afin d'agir *en son nom* (utile lorsque l'API cible doit appliquer les droits propres à cet utilisateur ou tracer qui a déclenché l'action).

Dans les deux cas, du point de vue de l'API cible, le contrôle de sécurité reste strictement identique : elle vérifie la signature et les droits portés par le jeton reçu.

:::tip[Mise en œuvre]
Passez maintenant à la mise en pratique de l'authentification **fournisseur d'identité + en-tête `Bearer`** et de la configuration **CORS** avec Spring Boot dans [Sécuriser son API avec Spring Security et Keycloak](/formation-api-rest/java/securite/spring-security-keycloak/).
:::
