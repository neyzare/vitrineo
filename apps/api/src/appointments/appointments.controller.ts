import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import type { AppointmentSettings } from '@weboria/site-schema';
import type { AppointmentsResponse } from '@weboria/shared-types';
import type { RequestSite } from '../common/http/request';
import { FeatureGuard, RequiresFeature } from '../sites/feature.guard';
import { CurrentSite, SiteAccessGuard } from '../sites/site-access.guard';
import { AppointmentsService } from './appointments.service';

/** Prise de rendez-vous en ligne (Premium) : réglages et rendez-vous du site. */
@Controller('sites/:siteId/appointments')
@UseGuards(SiteAccessGuard, FeatureGuard)
@RequiresFeature('appointments')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  overview(@CurrentSite() site: RequestSite): Promise<AppointmentsResponse<AppointmentSettings>> {
    return this.appointments.overview(site.id);
  }

  /** Réglages validés par `appointmentSettingsSchema` (listes fermées, plages horaires). */
  @Put('settings')
  saveSettings(
    @CurrentSite() site: RequestSite,
    @Body() body: unknown,
  ): Promise<AppointmentSettings> {
    return this.appointments.saveSettings(site.id, body);
  }

  @Post(':appointmentId/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  cancel(
    @CurrentSite() site: RequestSite,
    @Param('appointmentId', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND }))
    id: string,
  ): Promise<void> {
    return this.appointments.cancel(site.id, id);
  }
}
