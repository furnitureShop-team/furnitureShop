import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import type { AuthRequest } from '../auth/types/auth-request.type.js';
import { NotificationsService } from './notifications.service.js';
import { ListNotificationsQueryDto } from './dto/list-notifications-query.dto.js';

// Every endpoint works on the caller's own notifications only.
@Controller('notifications')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.MANAGER, Role.WAREHOUSE)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@Req() request: AuthRequest, @Query() query: ListNotificationsQueryDto) {
    return this.notifications.list(request.user!.id, {
      status: query.status,
      cursor: query.cursor,
      limit: query.limit,
    });
  }

  @Get('unread-count')
  async unreadCount(@Req() request: AuthRequest) {
    return { count: await this.notifications.unreadCount(request.user!.id) };
  }

  @Patch(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  markRead(
    @Req() request: AuthRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.notifications.markRead(request.user!.id, id);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  markAllRead(@Req() request: AuthRequest) {
    return this.notifications.markAllRead(request.user!.id);
  }

  // Declared before ':id' so that "read" is not taken for an id.
  @Delete('read')
  clearRead(@Req() request: AuthRequest) {
    return this.notifications.clearRead(request.user!.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Req() request: AuthRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.notifications.remove(request.user!.id, id);
  }
}
