import { IsString, Matches, MaxLength } from 'class-validator';

export class UpdateDeliveryFeeDto {
  @IsString()
  @MaxLength(13)
  @Matches(/^\d{1,10}(?:\.\d{1,2})?$/, {
    message:
      'Delivery fee must be a non-negative amount with up to two decimal places',
  })
  deliveryFee: string;
}
