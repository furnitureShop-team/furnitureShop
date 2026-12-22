import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard.js';
import type { AuthRequest } from '../auth/types/auth-request.type.js';
import { SupportService } from './support.service.js';
import {
  SendSupportMessageDto,
  StartConversationDto,
  SupportMessagesQueryDto,
} from './dto/support.dto.js';
import {
  SUPPORT_COOKIE,
  getSupportCookieOptions,
  readSupportSessionToken,
} from './support-session.js';

const sessionOf = (request: Request) =>
  readSupportSessionToken(request.headers.cookie);

/**
 * The storefront visitor's own conversation. No account is needed: the
 * httpOnly session cookie set when the conversation starts identifies it, so
 * a visitor can never address another conversation.
 */
@Controller('support/conversation')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Get()
  get(@Req() request: Request) {
    return this.support.getVisitorConversation(sessionOf(request));
  }

  @Post()
  @Throttle({ default: { limit: 3, ttl: 10 * 60_000 } })
  @UseGuards(OptionalJwtAuthGuard)
  async start(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
    @Body() dto: StartConversationDto,
  ) {
    const { token, conversation } = await this.support.start(
      sessionOf(request),
      dto.name,
      dto.message,
      request.user?.id,
    );
    response.cookie(SUPPORT_COOKIE, token, getSupportCookieOptions());
    return { conversation };
  }

  @Get('messages')
  messages(@Req() request: Request, @Query() query: SupportMessagesQueryDto) {
    return this.support.visitorMessages(sessionOf(request), query.before);
  }

  @Post('messages')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  send(@Req() request: Request, @Body() dto: SendSupportMessageDto) {
    return this.support.sendCustomerMessage(sessionOf(request), dto.body);
  }

  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  read(@Req() request: Request) {
    return this.support.markReadByCustomer(sessionOf(request));
  }
}
