import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@weboria/server-queues';
import { ContentModule } from '../content/content.module';
import { BillingModule } from '../billing/billing.module';
import { DomainsModule } from '../domains/domains.module';
import { InternalSitesModule } from '../internal-sites/internal-sites.module';
import { MediaModule } from '../media/media.module';
import { SitesModule } from '../sites/sites.module';
import {
  InternalOnboardingController,
  OnboardingController,
  SiteOnboardingController,
} from './onboarding.controller';
import { OnboardingService } from './onboarding.service';
import { SiretLookupService } from './siret-lookup.service';

@Module({
  imports: [
    SitesModule,
    ContentModule,
    MediaModule,
    InternalSitesModule,
    BillingModule,
    DomainsModule,
    BullModule.registerQueue({ name: QUEUES.ai }),
  ],
  controllers: [OnboardingController, SiteOnboardingController, InternalOnboardingController],
  providers: [OnboardingService, SiretLookupService],
})
export class OnboardingModule {}
