import { Module } from '@nestjs/common';
import { AdminOtpService } from './admin-otp.service';
import { AdminController, AdminUnlockController } from './admin.controller';
import { AdminAccountGuard, AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';

@Module({
  controllers: [AdminController, AdminUnlockController],
  providers: [AdminService, AdminOtpService, AdminAccountGuard, AdminGuard],
})
export class AdminModule {}
