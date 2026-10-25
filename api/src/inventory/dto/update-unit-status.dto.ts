import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateUnitStatusDto {
  @IsIn(['WRITTEN_OFF', 'LOST'])
  status: 'WRITTEN_OFF' | 'LOST';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
