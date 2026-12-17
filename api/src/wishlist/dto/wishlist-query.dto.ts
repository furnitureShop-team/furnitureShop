import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { LocaleQueryDto } from '../../common/dto/locale-query.dto.js';

export class WishlistQueryDto extends LocaleQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  page = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 25;
}
