import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type {
  AdminInvoice,
  AdminOverviewResponse,
  AdminPromoCode,
  AdminSubscriber,
} from '@vitrio/shared-types';
import {
  CreateInvoiceDto,
  CreatePromoCodeDto,
  InvoicesQueryDto,
  UnlockAdminDto,
  UpdatePromoCodeDto,
} from './admin.dto';
import { AdminAuditInterceptor } from './admin-audit.interceptor';
import { AdminOtpService } from './admin-otp.service';
import { CurrentUser } from '../auth/decorators';
import type { RequestUser } from '../common/http/request';
import { AdminAccountGuard, AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';

/** Espace d'administration (écran `/admin` du dashboard), réservé aux comptes `ADMIN_EMAILS`. */
@Controller('admin')
@UseGuards(AdminGuard)
@UseInterceptors(AdminAuditInterceptor)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('overview')
  overview(): Promise<AdminOverviewResponse> {
    return this.admin.overview();
  }

  @Get('subscribers')
  subscribers(): Promise<AdminSubscriber[]> {
    return this.admin.subscribers();
  }

  @Get('invoices')
  invoices(@Query() query: InvoicesQueryDto): Promise<AdminInvoice[]> {
    return this.admin.invoices(query.siteId);
  }

  /** Facture ponctuelle pour un client. Le site vient de l'URL, vérifié par le service. */
  @Post('sites/:siteId/invoices')
  createInvoice(
    @Param('siteId', ParseUUIDPipe) siteId: string,
    @Body() body: CreateInvoiceDto,
  ): Promise<AdminInvoice> {
    return this.admin.createInvoice(siteId, body);
  }

  @Get('promo-codes')
  promoCodes(): Promise<AdminPromoCode[]> {
    return this.admin.promoCodes();
  }

  @Post('promo-codes')
  createPromoCode(@Body() body: CreatePromoCodeDto): Promise<AdminPromoCode> {
    return this.admin.createPromoCode(body);
  }

  @Patch('promo-codes/:id')
  updatePromoCode(
    @Param('id') id: string,
    @Body() body: UpdatePromoCodeDto,
  ): Promise<AdminPromoCode> {
    if (!/^promo_[A-Za-z0-9]+$/.test(id)) throw new NotFoundException();
    return this.admin.setPromoCodeActive(id, body.active);
  }
}

/** Second facteur : seule route joignable avant de l'avoir saisi. */
@Controller('admin/unlock')
@UseGuards(AdminAccountGuard)
export class AdminUnlockController {
  constructor(private readonly otp: AdminOtpService) {}

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  unlock(@CurrentUser() user: RequestUser, @Body() body: UnlockAdminDto): Promise<void> {
    return this.otp.unlock(user, body.code);
  }
}
