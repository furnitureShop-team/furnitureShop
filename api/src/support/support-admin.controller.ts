import {
  Body,
  Controller,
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
import { SupportService } from './support.service.js';
import {
  SendSupportMessageDto,
  SupportConversationsQueryDto,
  SupportMessagesQueryDto,
  UpdateSupportConversationDto,
} from './dto/support.dto.js';

/**
 * Manager side. Every ADMIN and MANAGER can read and answer any conversation;
 * the assigned manager is the one responsible (and notified).
 */
@Controller('support/conversations')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.MANAGER)
export class SupportAdminController {
  constructor(private readonly support: SupportService) {}

  @Get()
  list(@Query() query: SupportConversationsQueryDto) {
    return this.support.listConversations(query.status, query.cursor);
  }

  @Get(':id')
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.support.conversationForStaff(id);
  }

  @Get(':id/messages')
  messages(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: SupportMessagesQueryDto,
  ) {
    return this.support.staffMessages(id, query.before);
  }

  @Post(':id/messages')
  send(
    @Req() request: AuthRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SendSupportMessageDto,
  ) {
    return this.support.sendManagerMessage(id, request.user!.id, dto.body);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  read(
    @Req() request: AuthRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.support.markReadByManager(id, request.user!.id);
  }

  @Patch(':id')
  update(
    @Req() request: AuthRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSupportConversationDto,
  ) {
    return this.support.updateConversation(id, request.user!.id, dto);
  }
}
