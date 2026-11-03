import {
  HEX_COLOR,
  type PublishRequest,
  type SaveDraftRequest,
  SITE_STYLES,
  type SiteStyle,
} from '@weboria/shared-types';
import { IsIn, IsInt, IsObject, Matches, Max, Min } from 'class-validator';

/**
 * Brouillon envoyé par l'éditeur. Le contenu n'est vérifié ici que dans sa forme (un objet) :
 * il est validé en entier par `siteContentSchema` (Zod) dans le service, qui renvoie les
 * erreurs par champ.
 */
export class SaveDraftDto implements SaveDraftRequest {
  @IsObject()
  content!: Record<string, unknown>;

  @Matches(HEX_COLOR, { message: 'Couleur au format #RRGGBB.' })
  primaryColor!: string;

  @IsIn(SITE_STYLES)
  style!: SiteStyle;

  @IsInt()
  @Min(0)
  @Max(2_000_000_000)
  revision!: number;
}

export class PublishDto implements PublishRequest {
  @IsInt()
  @Min(1)
  @Max(2_000_000_000)
  revision!: number;
}
