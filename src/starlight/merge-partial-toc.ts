import path from 'node:path';
import type { MarkdownHeading } from 'astro';
import { defineRouteMiddleware, type StarlightRouteData } from '@astrojs/starlight/route-data';

/**
 * Middleware Starlight exécuté uniquement au build pour compléter le sommaire de droite
 * (« Sur cette page ») avec les titres provenant des partials importés depuis `src/partials/`.
 *
 * Pourquoi ce fichier existe :
 * Starlight construit `starlightRoute.toc` uniquement à partir des titres écrits directement
 * dans le fichier de la page ; les titres présents dans un fichier `.md`/`.mdx` importé sont
 * donc absents du sommaire par défaut.
 *
 * Fonctionnement en 3 étapes :
 * 1. Repérer les partials importés dans la page `.mdx` et récupérer leurs titres déjà calculés
 *    par Astro (`getHeadings()`), ce qui garantit des ancres (`#slug`) strictement exactes.
 * 2. Entrelacer ces titres avec ceux de la page dans leur ordre réel d'apparition.
 * 3. Reconstruire l'arbre hiérarchique `starlightRoute.toc.items`.
 */

type TocItem = NonNullable<StarlightRouteData['toc']>['items'][number];
type PartialModule = { getHeadings?: () => MarkdownHeading[] };

// Chargement eager au build : zéro JavaScript côté client et accès direct à `getHeadings()`.
const partialModules = import.meta.glob<PartialModule>('/src/partials/**/*.{md,mdx}', {
	eager: true,
});

// Import par défaut d'un partial Markdown/MDX : `import MonBloc from '../../../partials/mon-bloc.md';`
const IMPORT_PATTERN = /^import\s+([A-Z][A-Za-z0-9_]*)\s+from\s+['"]([^'"]+\.(?:md|mdx))['"]\s*;?$/;
// Titre Markdown ATX (`## ...`, `### ...`) déclaré directement dans la page
const HEADING_PATTERN = /^#{1,6}\s+/;
// Invocation JSX auto-fermante d'un partial importé : `<MonBloc />`
const COMPONENT_PATTERN = /^<([A-Z][A-Za-z0-9_]*)\s*\/>$/;
// Délimiteur de bloc de code clôturé (``` ou ~~~) à ignorer lors de l'analyse
const FENCE_PATTERN = /^(`{3,}|~{3,})/;

/**
 * Met à jour le marqueur de bloc de code courant selon la ligne lue.
 * Retourne le marqueur d'ouverture tant que le bloc n'est pas refermé par au moins
 * autant de caractères identiques, ou `null` en dehors de tout bloc de code.
 */
function nextFenceMarker(line: string, currentFence: string | null): string | null {
	const match = FENCE_PATTERN.exec(line.trimStart());
	if (!match) return currentFence;
	const marker = match[1];
	if (!currentFence) return marker;
	return marker[0] === currentFence[0] && marker.length >= currentFence.length
		? null
		: currentFence;
}

/**
 * Retourne uniquement les lignes situées hors des blocs de code clôturés (``` / ~~~),
 * afin d'éviter d'interpréter un commentaire `#`, un exemple d'import ou une balise JSX
 * affiché dans un bloc de code.
 */
function linesOutsideCodeFences(body: string): string[] {
	const lines: string[] = [];
	let fence: string | null = null;

	for (const line of body.split(/\r?\n/)) {
		const updatedFence = nextFenceMarker(line, fence);
		if (updatedFence !== fence) {
			fence = updatedFence;
			continue;
		}
		if (!fence) {
			lines.push(line);
		}
	}

	return lines;
}

/**
 * Associe chaque nom de composant importé depuis `src/partials/` à la liste des titres
 * extraits par Astro lors de la compilation de ce partial.
 */
function extractImportedPartialHeadings(
	lines: string[],
	pageFilePath: string
): Map<string, MarkdownHeading[]> {
	const imported = new Map<string, MarkdownHeading[]>();
	// Normalisation en séparateurs POSIX pour correspondre aux clés de `import.meta.glob`
	const pageDir = path.posix.dirname('/' + pageFilePath.replaceAll('\\', '/'));

	for (const line of lines) {
		const match = IMPORT_PATTERN.exec(line.trim());
		if (!match) continue;

		const [, componentName, importPath] = match;
		const resolvedPath = path.posix.normalize(path.posix.join(pageDir, importPath));
		const headings = partialModules[resolvedPath]?.getHeadings?.();
		if (headings && headings.length > 0) {
			imported.set(componentName, headings);
		}
	}

	return imported;
}

/**
 * Reconstruit la liste plate des titres dans l'ordre du document en alternant
 * les titres propres de la page et ceux insérés par chaque `<Composant />` partial.
 */
function interleaveHeadings(
	lines: string[],
	ownHeadings: MarkdownHeading[],
	partialHeadings: Map<string, MarkdownHeading[]>
): MarkdownHeading[] {
	const merged: MarkdownHeading[] = [];
	let ownIndex = 0;

	for (const line of lines) {
		if (HEADING_PATTERN.test(line)) {
			const heading = ownHeadings[ownIndex++];
			if (heading) merged.push(heading);
			continue;
		}

		const componentMatch = COMPONENT_PATTERN.exec(line.trim());
		if (!componentMatch) continue;

		const extraHeadings = partialHeadings.get(componentMatch[1]);
		if (extraHeadings) merged.push(...extraHeadings);
	}

	// Filet de sécurité si un titre propre n'a pas été consommé par la détection ATX.
	if (ownIndex < ownHeadings.length) {
		merged.push(...ownHeadings.slice(ownIndex));
	}

	return merged;
}

/**
 * Insère une entrée de sommaire au bon niveau d'imbrication selon sa profondeur (`h2`, `h3`, etc.),
 * en reproduisant la logique de `generateToC` interne à Starlight.
 */
function injectTocChild(items: TocItem[], item: TocItem): void {
	const lastItem = items.at(-1);
	if (!lastItem || lastItem.depth >= item.depth) {
		items.push(item);
		return;
	}
	injectTocChild(lastItem.children, item);
}

/**
 * Reconstruit l'arbre hiérarchique du sommaire en conservant l'entrée « Vue d'ensemble » (`_top`)
 * en tête et en ne retenant que les niveaux configurés (`minHeadingLevel`..`maxHeadingLevel`).
 */
function buildTocItems(
	headings: MarkdownHeading[],
	overviewItem: TocItem,
	minHeadingLevel: number,
	maxHeadingLevel: number
): TocItem[] {
	const items: TocItem[] = [{ ...overviewItem, children: [] }];
	const visibleHeadings = headings.filter(
		({ depth }) => depth >= minHeadingLevel && depth <= maxHeadingLevel
	);

	for (const heading of visibleHeadings) {
		injectTocChild(items, { ...heading, children: [] });
	}

	return items;
}

/**
 * Point d'entrée du middleware Starlight : ne traite que les pages `.mdx` ayant un sommaire actif
 * et important au moins un partial issu de `src/partials/`.
 */
export const onRequest = defineRouteMiddleware((context) => {
	const { starlightRoute } = context.locals;
	const { toc, entry } = starlightRoute;
	if (!toc || !entry.body || !entry.filePath.endsWith('.mdx')) return;

	const lines = linesOutsideCodeFences(entry.body);
	const partialHeadings = extractImportedPartialHeadings(lines, entry.filePath);
	if (partialHeadings.size === 0) return;

	const overviewItem = toc.items[0];
	if (!overviewItem) return;

	const mergedHeadings = interleaveHeadings(lines, starlightRoute.headings, partialHeadings);
	starlightRoute.headings = mergedHeadings;
	starlightRoute.toc = {
		...toc,
		items: buildTocItems(mergedHeadings, overviewItem, toc.minHeadingLevel, toc.maxHeadingLevel),
	};
});
