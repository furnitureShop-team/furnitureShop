import { SupportConversationStatus } from '@prisma/client';
import {
  Equals,
  IsEnum,
  IsOptional,
  IsUUID,
  ValidateIf,
} from 'class-validator';
import { SUPPORT_MESSAGE_MAX_LENGTH, SupportText } from './support-text.js';

export class StartConversationDto {
  /**
   * The name managers see. Required from guests; a signed-in customer
   * writes under the account's name.
   */
  @IsOptional()
  @SupportText(2, 60, { singleLine: true })
  name?: string;

  @SupportText(1, SUPPORT_MESSAGE_MAX_LENGTH)
  message: string;
}

export class SendSupportMessageDto {
  @SupportText(1, SUPPORT_MESSAGE_MAX_LENGTH)
  body: string;
}

export class SupportMessagesQueryDto {
  /** id of the oldest message already loaded */
  @IsOptional()
  @IsUUID()
  before?: string;
}

export class SupportConversationsQueryDto {
  @IsOptional()
  @IsEnum(SupportConversationStatus)
  status?: SupportConversationStatus;

  @IsOptional()
  @IsUUID()
  cursor?: string;
}

export class UpdateSupportConversationDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(SupportConversationStatus)
  status?: SupportConversationStatus;

  /** Take over the conversation (become the responsible manager). */
  @ValidateIf((_, value) => value !== undefined)
  @Equals(true)
  assignedToMe?: true;
}
