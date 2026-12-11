import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '../prisma/prisma.module.js';
import { BannersController } from './banners.controller.js';
import { BannersService } from './banners.service.js';
import { AuthModule } from '../auth/auth.module.js';

@Module({
  imports: [ConfigModule, PrismaModule, AuthModule],
  controllers: [BannersController],
  providers: [BannersService],
})
export class BannersModule {}
