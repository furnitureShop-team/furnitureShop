import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { OrdersModule } from './orders/orders.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ProductsModule } from './products/products.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { BannersModule } from './banners/banners.module.js';
import { AuthModule } from './auth/auth.module.js';
import { UsersManagementModule } from './users/users-management.module.js';
import { CartModule } from './cart/cart.module.js';
import { getAuthRateLimits } from './auth/auth-rate-limit.config.js';

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      useFactory: () => {
        getAuthRateLimits();

        return [
          {
            ttl: 60_000,
            limit: 60,
          },
        ];
      },
    }),
    PrismaModule,
    AuthModule,
    UsersManagementModule,
    ProductsModule,
    CategoriesModule,
    OrdersModule,
    BannersModule,
    CartModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
