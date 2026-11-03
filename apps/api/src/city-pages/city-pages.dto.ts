import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CITY_PAGES_MAX } from '@weboria/site-schema';
import type { CityPagesGenerationRequest } from '@weboria/shared-types';

export class CityPagesGenerationDto implements CityPagesGenerationRequest {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CITY_PAGES_MAX)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(60, { each: true })
  cities!: string[];
}
