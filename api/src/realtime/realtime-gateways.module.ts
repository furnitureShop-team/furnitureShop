import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { RealtimeModule } from './realtime.module.js';
import { StaffGateway } from './staff.gateway.js';
import { SupportGateway } from './support.gateway.js';

/** The Socket.IO endpoints; imported once, by AppModule. */
@Module({
  imports: [AuthModule, PrismaModule, RealtimeModule],
  providers: [StaffGateway, SupportGateway],
})
export class RealtimeGatewaysModule {}
