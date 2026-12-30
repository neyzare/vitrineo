import {
  type ConnectDomainRequest,
  type DomainTransferCodeRequest,
  PASSWORD_MAX_LENGTH,
  type PurchaseDomainRequest,
} from '@weboria/shared-types';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class SearchDomainsQueryDto {
  @IsString()
  @MaxLength(100)
  q!: string;
}

export class HostnameDto implements ConnectDomainRequest, PurchaseDomainRequest {
  @IsString()
  @MaxLength(260)
  hostname!: string;
}

export class TransferCodeDto implements DomainTransferCodeRequest {
  @IsOptional()
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password?: string;
}

export class DomainCheckQueryDto {
  @IsString()
  @MaxLength(260)
  domain!: string;

  /** Jeton interne, vérifié par InternalQueryTokenGuard. */
  @IsString()
  @MaxLength(200)
  token!: string;
}
