import {
  type CreateMediaUploadRequest,
  MEDIA_MAX_BYTES,
  MEDIA_UPLOAD_TYPES,
  type MediaUploadType,
} from '@weboria/shared-types';
import { IsIn, IsInt, Max, Min } from 'class-validator';

export class CreateMediaUploadDto implements CreateMediaUploadRequest {
  @IsIn(MEDIA_UPLOAD_TYPES, { message: 'Format accepté : JPEG, PNG ou WebP.' })
  contentType!: MediaUploadType;

  @IsInt()
  @Min(1)
  @Max(MEDIA_MAX_BYTES, { message: 'Photo trop lourde : 10 Mo au maximum.' })
  size!: number;
}
