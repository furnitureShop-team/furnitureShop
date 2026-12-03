import { Role } from '@prisma/client';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { ProductsController } from './products.controller.js';
import { ROLES_KEY } from '../common/decorators/roles.decorator.js';

describe('ProductsController restore access', () => {
  it('allows only administrators to restore products', () => {
    expect(
      Reflect.getMetadata(ROLES_KEY, ProductsController.prototype.restore),
    ).toEqual([Role.ADMIN]);

    const guard = new RolesGuard(new Reflector());
    const context = (role: Role) =>
      ({
        getHandler: () => ProductsController.prototype.restore,
        getClass: () => ProductsController,
        switchToHttp: () => ({
          getRequest: () => ({ user: { id: 'user-1', role } }),
        }),
      }) as unknown as ExecutionContext;

    expect(guard.canActivate(context(Role.ADMIN))).toBe(true);
    expect(guard.canActivate(context(Role.MANAGER))).toBe(false);
    expect(guard.canActivate(context(Role.USER))).toBe(false);
    expect(guard.canActivate(context(Role.WAREHOUSE))).toBe(false);
  });
});

describe('ProductsController admin characteristics access', () => {
  it('allows only administrators to get product characteristics', () => {
    expect(
      Reflect.getMetadata(
        ROLES_KEY,
        ProductsController.prototype.findAdminCharacteristics,
      ),
    ).toEqual([Role.ADMIN]);

    const guard = new RolesGuard(new Reflector());

    const context = (role: Role) =>
      ({
        getHandler: () => ProductsController.prototype.findAdminCharacteristics,
        getClass: () => ProductsController,
        switchToHttp: () => ({
          getRequest: () => ({ user: { id: 'user-1', role } }),
        }),
      }) as unknown as ExecutionContext;

    expect(guard.canActivate(context(Role.ADMIN))).toBe(true);
    expect(guard.canActivate(context(Role.MANAGER))).toBe(false);
    expect(guard.canActivate(context(Role.USER))).toBe(false);
    expect(guard.canActivate(context(Role.WAREHOUSE))).toBe(false);
  });
});
