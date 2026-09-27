import type { SiteContent } from './site-content.schema';

/**
 * Retire du contenu les images qui ne viennent pas du stockage de médias Vitrio : une image
 * chez un tiers transmettrait l'adresse IP de chaque visiteur (suivi), contraire à la politique
 * de confidentialité des sites. `isAllowed` reçoit l'URL de chaque image.
 */
export function withoutForeignMedia(
  content: SiteContent,
  isAllowed: (url: string) => boolean,
): SiteContent {
  return {
    ...content,
    sections: content.sections.map((section) => {
      switch (section.type) {
        case 'hero':
          return section.image && !isAllowed(section.image.url)
            ? { ...section, image: undefined }
            : section;
        case 'services':
          return {
            ...section,
            items: section.items.map((item) =>
              item.image && !isAllowed(item.image.url) ? { ...item, image: undefined } : item,
            ),
          };
        case 'gallery':
          return { ...section, items: section.items.filter((item) => isAllowed(item.image.url)) };
        default:
          return section;
      }
    }),
  };
}

/** Vrai pour une URL https sur l'hôte des médias (`S3_PUBLIC_URL`). Sans hôte configuré : aucune. */
export function mediaHostMatcher(publicUrl: string | undefined): (url: string) => boolean {
  if (!publicUrl) return () => false;
  const host = new URL(publicUrl).hostname;
  return (url) => {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' && parsed.hostname === host;
    } catch {
      return false;
    }
  };
}
