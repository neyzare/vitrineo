import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { SiteCacheModule } from '../site-cache/site-cache.module';
import { SitesModule } from '../sites/sites.module';
import { ContentController } from './content.controller';
import { ContentService } from './content.service';
import { PreviewTokenService } from './preview-token.service';
import { SitePublisher } from './site-publisher.service';

@Module({
  imports: [SitesModule, SiteCacheModule, MediaModule],
  controllers: [ContentController],
  providers: [ContentService, PreviewTokenService, SitePublisher],
  exports: [PreviewTokenService, SitePublisher],
})
export class ContentModule {}
