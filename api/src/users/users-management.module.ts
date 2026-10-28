import { Module } from '@nestjs/common';
import { UsersModule } from './users.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { UsersController } from './users.controller.js';

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [UsersController],
})
export class UsersManagementModule {}
