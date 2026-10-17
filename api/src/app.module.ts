import { Module } from '@nestjs/common';
import { OrdersModule } from './orders/orders.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ProductsModule } from './products/products.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { BannersModule } from './banners/banners.module.js';
import { AuthModule } from './auth/auth.module.js';
import { UsersManagementModule } from './users/users-management.module.js';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    UsersManagementModule,
    ProductsModule,
    CategoriesModule,
    OrdersModule,
    BannersModule,
  ],
})
export class AppModule {}
