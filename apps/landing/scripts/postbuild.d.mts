// Types des fonctions du post-traitement, pour les tests (apps/landing/src/app/postbuild.spec.ts).
export function stripClientScripts(html: string): string;
export function pagePaths(root: string): string[];
export function sitemapXml(siteUrl: string, paths: readonly string[]): string;
export function robotsTxt(siteUrl: string, indexable: boolean): string;
export function siteUrlFrom(env: Record<string, string | undefined>): string;
export function filesWithLocalhost<T extends { content: string }>(files: readonly T[]): T[];
