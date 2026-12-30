import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { QUEUES } from '@weboria/server-queues';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GoogleAuthService } from './google-auth.service';
import { PasswordHasher } from './password-hasher.service';
import { ReauthService } from './reauth.service';
import { SessionGuard } from './session.guard';
import { SessionService } from './session.service';

@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.notifications })],
  controllers: [AuthController],
  providers: [
    AuthService,
    GoogleAuthService,
    PasswordHasher,
    ReauthService,
    SessionService,
    // Toute route exige une session, sauf @Public().
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
  exports: [ReauthService],
})
export class AuthModule {}
