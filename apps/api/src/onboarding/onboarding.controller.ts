import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ONBOARDING_STEP_SCHEMAS, type OnboardingAnswerKey } from '@vitrio/site-schema';
import type {
  AiGenerationResponse,
  LaunchChecklistResponse,
  OnboardingResponse,
  SiretLookupResponse,
  SlugAvailabilityResponse,
} from '@vitrio/shared-types';
import { CurrentUser } from '../auth/decorators';
import type { RequestSite, RequestUser } from '../common/http/request';
import { CurrentSite, SiteAccessGuard, SiteRoles } from '../sites/site-access.guard';
import { StartOnboardingDto } from './onboarding.dto';
import { OnboardingService } from './onboarding.service';
import { SiretLookupService } from './siret-lookup.service';

/** Démarrage de l'inscription et vérifications sans site (sous-domaine, SIRET). */
@Controller('onboarding')
export class OnboardingController {
  constructor(
    private readonly onboarding: OnboardingService,
    private readonly siret: SiretLookupService,
  ) {}

  /** Étape Métier : crée le site, ou reprend celui en cours de création. */
  @Post()
  start(
    @CurrentUser() user: RequestUser,
    @Body() body: StartOnboardingDto,
  ): Promise<OnboardingResponse> {
    return this.onboarding.start(user.id, body);
  }

  @Get('slug-availability')
  slugAvailability(@Query('slug') slug = ''): Promise<SlugAvailabilityResponse> {
    return this.onboarding.slugAvailability(String(slug).slice(0, 80));
  }

  @Get('siret/:siret')
  siretLookup(
    @CurrentUser() user: RequestUser,
    @Param('siret') siret: string,
  ): Promise<SiretLookupResponse> {
    return this.siret.lookup(user.id, siret);
  }
}

/** Assistant d'un site en cours de création : réponses, rédaction IA, mise en ligne. */
@Controller('sites/:siteId/onboarding')
@UseGuards(SiteAccessGuard)
@SiteRoles('OWNER')
export class SiteOnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Get()
  get(@CurrentSite() site: RequestSite): Promise<OnboardingResponse> {
    return this.onboarding.get(site.id);
  }

  @Get('generation')
  generation(@CurrentSite() site: RequestSite): Promise<AiGenerationResponse> {
    return this.onboarding.generation(site.id);
  }

  @Post('generation')
  requestGeneration(
    @CurrentSite() site: RequestSite,
    @CurrentUser() user: RequestUser,
  ): Promise<AiGenerationResponse> {
    return this.onboarding.requestGeneration(site.id, user.id);
  }

  @Post('launch')
  launch(@CurrentSite() site: RequestSite): Promise<OnboardingResponse> {
    return this.onboarding.launch(site.id);
  }

  @Get('checklist')
  checklist(@CurrentSite() site: RequestSite): Promise<LaunchChecklistResponse> {
    return this.onboarding.checklist(site.id);
  }

  /** Réponse d'une étape (`activity`, `style`…), validée par son schéma Zod. */
  @Put(':step')
  saveStep(
    @CurrentSite() site: RequestSite,
    @Param('step') step: string,
    @Body() body: unknown,
  ): Promise<OnboardingResponse> {
    if (!Object.hasOwn(ONBOARDING_STEP_SCHEMAS, step)) throw new NotFoundException();
    return this.onboarding.saveStep(site.id, step as OnboardingAnswerKey, body);
  }
}
