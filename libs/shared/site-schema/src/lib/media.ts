import { isMediaUrl, type Media, type SiteContent } from './site-content.schema';
import { STOCK_IMAGES, type StockImage } from './stock-images';

/**
 * Retire du contenu les images qui ne viennent pas du stockage de médias Weboria : une image
 * chez un tiers transmettrait l'adresse IP de chaque visiteur (suivi), contraire à la politique
 * de confidentialité des sites. `isAllowed` reçoit l'URL de chaque image.
 */
export function withoutForeignMedia(
  content: SiteContent,
  isOwn: (url: string) => boolean,
  isStock: (url: string) => boolean = () => false,
): SiteContent {
  // En-tête et services : photos du client ou de la banque ; galerie : photos du client seules.
  const isAllowed = (url: string) => isOwn(url) || isStock(url);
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
          return { ...section, items: section.items.filter((item) => isOwn(item.image.url)) };
        default:
          return section;
      }
    }),
  };
}

/** Toutes les images d'un contenu (héros, services, réalisations). */
export function contentMedia(content: SiteContent): Media[] {
  return content.sections.flatMap((section) => {
    switch (section.type) {
      case 'hero':
        return section.image ? [section.image] : [];
      case 'services':
        return section.items.flatMap((item) => (item.image ? [item.image] : []));
      case 'gallery':
        return section.items.map((item) => item.image);
      default:
        return [];
    }
  });
}

/**
 * Dossier public des images d'un site dans le stockage (`<S3_PUBLIC_URL>/sites/<siteId>/`).
 * Une image n'est acceptée dans le contenu d'un site que sous ce préfixe : un site ne peut
 * pas afficher les photos d'un autre.
 */
export function siteMediaPrefix(publicUrl: string, siteId: string): string {
  return `${publicUrl.replace(/\/+$/, '')}/sites/${siteId}/`;
}

/**
 * Chemin sous le préfixe : segments de caractères sûrs, extension en fin de nom. Ni `.` en
 * début de segment, ni `%`, ni `\`, ni requête : rien que le navigateur puisse réécrire vers
 * un autre dossier (`%2e%2e/`, `..\`).
 */
const SAFE_MEDIA_PATH = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*(?:\.[A-Za-z0-9]+)*$/;

/**
 * Vrai pour une image du stockage de médias (`S3_PUBLIC_URL`, chemin compris), et du dossier
 * du site quand `siteId` est donné. Sans stockage configuré : aucune.
 */
export function mediaHostMatcher(
  publicUrl: string | undefined,
  siteId?: string,
): (url: string) => boolean {
  if (!publicUrl) return () => false;
  const prefix = siteId ? siteMediaPrefix(publicUrl, siteId) : `${publicUrl.replace(/\/+$/, '')}/`;
  return (url) =>
    isMediaUrl(url) &&
    url.startsWith(prefix) &&
    SAFE_MEDIA_PATH.test(url.slice(prefix.length)) &&
    isCanonicalUrl(url);
}

/** Vrai quand le navigateur lirait l'URL telle quelle, sans la normaliser. */
function isCanonicalUrl(url: string): boolean {
  try {
    return new URL(url).href === url;
  } catch {
    return false;
  }
}

/** Préfixe des photos de la banque d'ambiance (`<S3_PUBLIC_URL>/stock/`). */
export function stockMediaPrefix(publicUrl: string): string {
  return `${publicUrl.replace(/\/+$/, '')}/stock/`;
}

/** Photo de la banque prête à placer dans un contenu (adresse absolue, dimensions, texte). */
export function stockMedia(publicUrl: string, image: StockImage): Media {
  return {
    url: `${stockMediaPrefix(publicUrl)}${image.file}`,
    alt: image.alt,
    width: image.width,
    height: image.height,
  };
}

/**
 * Vrai pour une photo de la banque, à l'adresse exacte d'une entrée du catalogue (jamais un
 * autre fichier du dossier `stock/`). Sans stockage configuré : aucune.
 */
export function stockMediaMatcher(publicUrl: string | undefined): (url: string) => boolean {
  if (!publicUrl) return () => false;
  const prefix = stockMediaPrefix(publicUrl);
  const urls = new Set(
    Object.values(STOCK_IMAGES).flatMap((images) =>
      images.map((image) => `${prefix}${image.file}`),
    ),
  );
  return (url) => urls.has(url);
}

/** Images de l'en-tête et des services (où la banque est permise), puis celles de la galerie. */
export function placedMedia(content: SiteContent): { ambiance: Media[]; gallery: Media[] } {
  const ambiance: Media[] = [];
  const gallery: Media[] = [];
  for (const section of content.sections) {
    if (section.type === 'hero' && section.image) ambiance.push(section.image);
    if (section.type === 'services') {
      for (const item of section.items) if (item.image) ambiance.push(item.image);
    }
    if (section.type === 'gallery') gallery.push(...section.items.map((item) => item.image));
  }
  return { ambiance, gallery };
}
