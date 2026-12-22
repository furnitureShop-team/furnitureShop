import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import type { NotificationStatus } from '../notifications.service.js';

export class ListNotificationsQueryDto {
  /** unread: the "New" list; read: the history; omitted: everything */
  @IsOptional()
  @IsIn(['unread', 'read'])
  status?: NotificationStatus;

  /** id of the last notification of the previous page */
  @IsOptional()
  @IsUUID()
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}
