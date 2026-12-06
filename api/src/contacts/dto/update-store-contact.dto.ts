import { PartialType } from '@nestjs/mapped-types';
import { CreateStoreContactDto } from './create-store-contact.dto.js';

export class UpdateStoreContactDto extends PartialType(CreateStoreContactDto, {
  skipNullProperties: false,
}) {}
