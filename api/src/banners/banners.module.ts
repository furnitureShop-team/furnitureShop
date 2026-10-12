import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { BannersController } from './banners.controller.js';
import { BannersService } from './banners.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [BannersController],
  providers: [BannersService],
})
export class BannersModule {}
