// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightSidebarTopics from 'starlight-sidebar-topics';

/**
 * Plugin rehype exécuté au build sur chaque page Markdown/MDX :
 * il parcourt l'AST HTML (HAST) généré pour détecter les liens externes (`http://` ou `https://`)
 * sans `target` explicite, les ouvrir dans un nouvel onglet de façon sécurisée
 * (`target="_blank"`, `rel="noopener noreferrer"`), puis y ajouter :
 * 1. une icône SVG Lucide (`external-link`) purement visuelle (`aria-hidden="true"`) ;
 * 2. un libellé `.sr-only` (« (nouvel onglet) ») annoncé par les lecteurs d'écran.
 */
function rehypeExternalLinks() {
	/** @param {any} node */
	function visit(node) {
		if (!node || typeof node !== 'object') return;
		if (
			node.type === 'element' &&
			node.tagName === 'a' &&
			typeof node.properties?.href === 'string' &&
			/^https?:\/\//.test(node.properties.href) &&
			!node.properties.target
		) {
			node.properties.target = '_blank';
			node.properties.rel = 'noopener noreferrer';
			node.children ??= [];
			node.children.push(
				{
					type: 'element',
					tagName: 'span',
					properties: { 'aria-hidden': 'true', className: ['external-link-icon'] },
					children: [
						{
							type: 'element',
							tagName: 'svg',
							properties: {
								viewBox: '0 0 24 24',
								fill: 'none',
								stroke: 'currentColor',
								strokeWidth: '2',
								strokeLinecap: 'round',
								strokeLinejoin: 'round',
							},
							children: [
								{
									type: 'element',
									tagName: 'path',
									properties: { d: 'M15 3h6v6' },
									children: [],
								},
								{
									type: 'element',
									tagName: 'path',
									properties: { d: 'M10 14 21 3' },
									children: [],
								},
								{
									type: 'element',
									tagName: 'path',
									properties: { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' },
									children: [],
								},
							],
						},
					],
				},
				{
					type: 'element',
					tagName: 'span',
					properties: { className: ['sr-only'] },
					children: [{ type: 'text', value: ' (nouvel onglet)' }],
				}
			);
			return;
		}
		if (Array.isArray(node.children)) {
			for (const child of node.children) visit(child);
		}
	}
	return visit;
}

// Configuration principale d'Astro (https://docs.astro.build/en/reference/configuration-reference/)
export default defineConfig({
	// URL publique racine et sous-chemin GitHub Pages (utilisés pour les URLs canoniques, le sitemap et le RSS)
	site: 'https://gaetan-varlet.github.io',
	base: '/formation-api-rest',

	// Branchement du plugin rehypeExternalLinks sur toutes les pages .md et .mdx
	markdown: {
		rehypePlugins: [rehypeExternalLinks],
	},

	integrations: [
		starlight({
			title: 'Formation API REST',

			// Feuille de style globale chargée en complément du thème natif Starlight
			customCss: ['./src/styles/custom.css'],

			// Affiche automatiquement en bas de page la date du dernier commit Git
			lastUpdated: true,

			// Ajoute un lien « Modifier cette page » pointant directement vers l'éditeur GitHub
			editLink: {
				baseUrl: 'https://github.com/gaetan-varlet/formation-api-rest/edit/main/',
			},

			// Balise <link rel="alternate"> pour permettre aux lecteurs/agrégateurs de découvrir le flux RSS
			head: [
				{
					tag: 'link',
					attrs: {
						rel: 'alternate',
						type: 'application/rss+xml',
						title: 'Formation API REST — Flux RSS',
						href: '/formation-api-rest/rss.xml',
					},
				},
			],

			// Langue par défaut du site : traduit l'interface Starlight en français et pose lang="fr" sur <html>
			defaultLocale: 'root',
			locales: {
				root: {
					label: 'Français',
					lang: 'fr',
				},
			},

			// Icônes de liens externes/flux affichées dans l'en-tête en haut à droite
			social: [
				{
					icon: 'github',
					label: 'GitHub',
					href: 'https://github.com/gaetan-varlet/formation-api-rest',
				},
				{
					icon: 'rss',
					label: 'Flux RSS',
					href: '/formation-api-rest/rss.xml',
				},
			],

			// Applique le pipeline Markdown Starlight (encadrés `:::`, ancres de titres) aux partials partagés
			markdown: {
				processedDirs: ['./src/partials'],
			},

			// Fusionne dans le sommaire de droite les titres des partials importés depuis `src/partials/`
			routeMiddleware: './src/starlight/merge-partial-toc.ts',

			// Navigation cloisonnée en 3 parcours (starlight-sidebar-topics) : un seul dépôt et un socle
			// commun de principes, sans mélanger les fiches Java / Spring Boot et Python / FastAPI.
			// Les badges `variant: 'caution'` signalent les fiches encore à compléter, actualiser ou obsolètes.
			plugins: [
				starlightSidebarTopics([
					{
						label: 'Fondamentaux',
						link: '/fondamentaux/introduction/',
						icon: 'open-book',
						items: [
							{
								label: 'Fondamentaux',
								items: [
									{ slug: 'fondamentaux/introduction' },
									{ slug: 'fondamentaux/protocole-http' },
									{ slug: 'fondamentaux/architecture' },
								],
							},
						],
					},
					{
						label: 'Java / Spring Boot',
						link: '/java/spring-boot/exemple-java-ee/',
						icon: 'seti:spring',
						items: [
							{
								label: 'Démarrer avec Spring Boot',
								items: [
									{ slug: 'java/spring-boot/exemple-java-ee' },
									{ slug: 'java/spring-boot/presentation-spring' },
									{ slug: 'java/spring-boot/injection-dependances' },
									{ slug: 'java/spring-boot/hello-world' },
									{ slug: 'java/spring-boot/modele-execution-http' },
									{ slug: 'java/spring-boot/configuration-bdd' },
									{ slug: 'java/spring-boot/configuration-logs' },
									{ slug: 'java/spring-boot/configuration-spring-boot' },
									{ slug: 'java/spring-boot/properties-logger' },
									{ slug: 'java/spring-boot/formatage-spotless' },
								],
							},
							{
								label: "Développement d'API REST",
								items: [
									{ slug: 'java/api-rest/creation-crud' },
									{ slug: 'java/api-rest/annotations' },
									{ slug: 'java/api-rest/gestion-erreurs' },
									{ slug: 'java/api-rest/contrats-api' },
									{ slug: 'java/api-rest/dates-java-time' },
									{ slug: 'java/api-rest/swagger' },
									{ slug: 'java/api-rest/consommation-api-rest' },
								],
							},
							{
								label: 'Accès aux données SQL & Performance',
								items: [
									{ slug: 'java/acces-donnees/rappels-jpa' },
									{
										slug: 'java/acces-donnees/migrations-flyway',
										badge: { text: 'À compléter', variant: 'caution' },
									},
									{ slug: 'java/acces-donnees/datasource-proxy' },
									{ slug: 'java/acces-donnees/spring-data-jpa' },
									{ slug: 'java/acces-donnees/jdbc-et-batching' },
									{ slug: 'java/acces-donnees/extraction-gros-volumes' },
									{ slug: 'java/acces-donnees/streaming' },
									{ slug: 'java/acces-donnees/cache' },
								],
							},
							{
								label: 'Gestion des fichiers',
								items: [
									{ slug: 'java/fichiers/upload' },
									{ slug: 'java/fichiers/download-csv' },
									{ slug: 'java/fichiers/download-pdf-excel' },
									{ slug: 'java/fichiers/stockage-s3' },
								],
							},
							{
								label: 'Filtres & Sécurité',
								items: [
									{ slug: 'java/securite/filtres' },
									{ slug: 'java/securite/principes-securite' },
									{ slug: 'java/securite/spring-security-keycloak' },
									{ slug: 'java/securite/neutralisation-entrees' },
								],
							},
							{
								label: 'Tests',
								items: [
									{ slug: 'java/tests/strategie-tests' },
									{ slug: 'java/tests/configuration-tests' },
									{ slug: 'java/tests/tests-unitaires' },
									{ slug: 'java/tests/tests-integration' },
									{ slug: 'java/tests/cucumber' },
									{ slug: 'java/tests/api-externes' },
									{
										slug: 'java/tests/tests-contrats',
										badge: { text: 'À tester', variant: 'caution' },
									},
									{ slug: 'java/tests/simuler-horloge' },
									{
										slug: 'java/tests/bdd-tests',
										badge: { text: 'À compléter', variant: 'caution' },
									},
									{
										slug: 'java/tests/cucumber-gitlab',
										badge: { text: 'À revoir', variant: 'caution' },
									},
								],
							},
							{
								label: 'Production & Déploiement',
								items: [
									{
										slug: 'java/deploiement/actuator',
										badge: { text: 'À actualiser', variant: 'caution' },
									},
									{ slug: 'java/deploiement/scheduling' },
									{ slug: 'java/deploiement/packaging-environnements' },
									{ slug: 'java/deploiement/kubernetes' },
									{
										slug: 'java/deploiement/jar-vm',
										label: 'Déploiement JAR sur VM',
										badge: { text: 'Obsolète', variant: 'caution' },
									},
									{
										slug: 'java/deploiement/war-vm',
										label: 'Déploiement WAR sur VM',
										badge: { text: 'Obsolète', variant: 'caution' },
									},
								],
							},
						],
					},
					{
						label: 'Python / FastAPI',
						link: '/python/fastapi/demarrer-fastapi/',
						icon: 'seti:python',
						badge: { text: 'Aperçu', variant: 'caution' },
						items: [
							{
								label: 'Démarrer avec FastAPI',
								items: [
									{
										slug: 'python/fastapi/demarrer-fastapi',
										badge: { text: 'À compléter', variant: 'caution' },
									},
								],
							},
							{
								label: 'Accès aux données SQL',
								items: [
									{
										slug: 'python/acces-donnees/migrations-alembic',
										badge: { text: 'À compléter', variant: 'caution' },
									},
								],
							},
						],
					},
				]),
			],
		}),
	],
});
