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
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { OptionalJwtAuthGuard } from '../common/guards/optional-jwt-auth.guard.js';
import type { AuthRequest } from '../auth/types/auth-request.type.js';
import { SupportService, type SupportVisitor } from './support.service.js';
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

// Signed in (optional access token): the account's conversation.
// A guest: the conversation of the session cookie.
const visitorOf = (request: AuthRequest): SupportVisitor => {
  // An expired or revoked access token must not fall back to the guest
  // chat: a 401 makes the storefront refresh the token and retry.
  if (request.headers.authorization && !request.user) {
    throw new UnauthorizedException();
  }
  return {
    token: readSupportSessionToken(request.headers.cookie),
    userId: request.user?.id ?? null,
  };
};

/**
 * The storefront visitor's own conversation. No account is needed: a guest
 * is identified by the httpOnly session cookie set when the conversation
 * starts, a signed-in customer by the account. Nobody can address another
 * conversation.
 */
@Controller('support/conversation')
@UseGuards(OptionalJwtAuthGuard)
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Get()
  get(@Req() request: AuthRequest) {
    return this.support.getVisitorConversation(visitorOf(request));
  }

  @Post()
  @Throttle({ default: { limit: 3, ttl: 10 * 60_000 } })
  async start(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
    @Body() dto: StartConversationDto,
  ) {
    const { token, conversation } = await this.support.start(
      visitorOf(request),
      dto.name,
      dto.message,
    );
    if (token) {
      response.cookie(SUPPORT_COOKIE, token, getSupportCookieOptions());
    }
    return { conversation };
  }

  @Get('messages')
  messages(
    @Req() request: AuthRequest,
    @Query() query: SupportMessagesQueryDto,
  ) {
    return this.support.visitorMessages(visitorOf(request), query.before);
  }

  @Post('messages')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  send(@Req() request: AuthRequest, @Body() dto: SendSupportMessageDto) {
    return this.support.sendCustomerMessage(visitorOf(request), dto.body);
  }

  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  read(@Req() request: AuthRequest) {
    return this.support.markReadByCustomer(visitorOf(request));
  }
}
