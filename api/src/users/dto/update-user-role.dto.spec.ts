import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Role } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { UpdateUserRoleDto } from './update-user-role.dto.js';

describe('UpdateUserRoleDto', () => {
  it('accepts the warehouse role', async () => {
    const dto = plainToInstance(UpdateUserRoleDto, { role: Role.WAREHOUSE });
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('does not allow assigning the admin role through role management', async () => {
    const dto = plainToInstance(UpdateUserRoleDto, { role: Role.ADMIN });
    await expect(validate(dto)).resolves.not.toHaveLength(0);
  });
});
