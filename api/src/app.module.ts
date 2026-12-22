import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { CatalogThrottlerGuard } from './common/guards/catalog-throttler.guard.js';
import { AuthModule } from './auth/auth.module.js';
import { getAuthRateLimits } from './auth/auth-rate-limit.config.js';
import { CartModule } from './cart/cart.module.js';
import { WishlistModule } from './wishlist/wishlist.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { BannersModule } from './banners/banners.module.js';
import { ProductsModule } from './products/products.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { UsersManagementModule } from './users/users-management.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.validation.js';
import { ContactsModule } from './contacts/contacts.module.js';
import { FinanceModule } from './finance/finance.module.js';
import { RealtimeGatewaysModule } from './realtime/realtime-gateways.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { SupportModule } from './support/support.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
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
    WishlistModule,
    AnalyticsModule,
    InventoryModule,
    ContactsModule,
    FinanceModule,
    RealtimeGatewaysModule,
    NotificationsModule,
    SupportModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: CatalogThrottlerGuard,
    },
  ],
})
export class AppModule {}
