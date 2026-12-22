import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Role } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { UpdateUserRoleDto } from './update-user-role.dto.js';

describe('UpdateUserRoleDto', () => {
  it.each([Role.MANAGER, Role.WAREHOUSE, Role.USER])(
    'accepts %s',
    async (role) => {
      const dto = plainToInstance(UpdateUserRoleDto, { role });
      await expect(validate(dto)).resolves.toHaveLength(0);
    },
  );

  it.each([Role.ADMIN, 'UNKNOWN', undefined])('rejects %s', async (role) => {
    const dto = plainToInstance(UpdateUserRoleDto, { role });
    const errors = await validate(dto);
    expect(errors.map(({ property }) => property)).toEqual(['role']);
  });
});
