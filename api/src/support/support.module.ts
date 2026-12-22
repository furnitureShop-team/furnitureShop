import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard.js';
import { SupportController } from './support.controller.js';
import { SupportAdminController } from './support-admin.controller.js';
import { SupportService } from './support.service.js';

@Module({
  imports: [AuthModule, PrismaModule, NotificationsModule, RealtimeModule],
  controllers: [SupportController, SupportAdminController],
  providers: [SupportService, OptionalJwtAuthGuard],
})
export class SupportModule {}
