import { Module } from '@nestjs/common';
import { CartService } from './cart.service.js';
import { CartController } from './cart.controller.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthModule } from "../auth/auth.module.js";

@Module({
  imports: [
    PrismaModule,
    AuthModule,
  ],
  controllers: [CartController],
  providers: [CartService],
  exports: [CartService],
})
export class CartModule {}