import { ConflictException } from '@nestjs/common';

export class ResourceInUseException extends ConflictException {
  constructor(resource: string, relation: string) {
    super(`${resource} cannot be deleted because it is used in ${relation}`);
  }
}
