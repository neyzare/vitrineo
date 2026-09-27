import { Module } from '@nestjs/common';
import { SitesModule } from '../sites/sites.module';
import { LeadsController } from './leads.controller';
import { LeadsService } from './leads.service';

@Module({
  imports: [SitesModule],
  controllers: [LeadsController],
  providers: [LeadsService],
})
export class LeadsModule {}
