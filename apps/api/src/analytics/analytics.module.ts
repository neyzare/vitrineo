import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module';
import { VisibilityController } from './visibility.controller';
import { VisibilityService } from './visibility.service';

/**
 * Lecture des statistiques pour le dashboard. La collecte (routes des sites) est dans
 * InternalSitesModule ; l'écriture et l'agrégation dans le worker.
 */
@Module({
  imports: [IntegrationsModule],
  controllers: [VisibilityController],
  providers: [VisibilityService],
})
export class AnalyticsModule {}
