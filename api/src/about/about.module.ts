import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AboutController } from './about.controller.js';
import { AboutService } from './about.service.js';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [AboutController],
  providers: [AboutService],
})
export class AboutModule {}
