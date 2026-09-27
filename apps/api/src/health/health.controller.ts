import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/decorators';

/** Sonde de santé : publique (load balancer, supervision). */
@Public()
@Controller('health')
export class HealthController {
  @Get()
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
