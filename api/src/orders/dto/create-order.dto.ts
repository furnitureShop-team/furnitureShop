import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsPhoneNumber,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { DeliveryMethod, PaymentMethod } from '@prisma/client';
import { trimString } from '../../common/utils/trim-string.transform.js';

export class CreateOrderItemDto {
  @Transform(trimString)
  @IsUUID('4', { message: 'Invalid product ID format' })
  productId: string;

  @IsInt()
  @Min(1, { message: 'Quantity must be greater than or equal to 1' })
  @Max(1000, {
    message: 'Quantity must not exceed 1000',
  })
  quantity: number;
}

export class CreateOrderDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  customerName: string;

  @Transform(trimString)
  @IsPhoneNumber('KG')
  @MaxLength(32)
  customerPhone: string;

  @Transform(trimString)
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  customerEmail?: string;

  @Transform(trimString)
  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  @Transform(trimString)
  @IsEnum(DeliveryMethod)
  deliveryMethod: DeliveryMethod;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  deliveryAddress?: string;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  comment?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];
}
