import { Role } from '@prisma/client';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { ROLES_KEY } from '../common/decorators/roles.decorator.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { InventoryController } from './inventory.controller.js';

describe('InventoryController role restrictions', () => {
  it('allows warehouse staff and admins to use inventory operations', () => {
    expect(Reflect.getMetadata(ROLES_KEY, InventoryController)).toEqual([
      Role.WAREHOUSE,
      Role.ADMIN,
    ]);
  });

  it('reserves warehouse configuration for admins', () => {
    expect(
      Reflect.getMetadata(
        ROLES_KEY,
        InventoryController.prototype.createWarehouse,
      ),
    ).toEqual([Role.ADMIN]);
    expect(
      Reflect.getMetadata(
        ROLES_KEY,
        InventoryController.prototype.updateWarehouse,
      ),
    ).toEqual([Role.ADMIN]);
  });

  it('allows only warehouse staff and admins through the inventory role guard', () => {
    const guard = new RolesGuard(new Reflector());
    const context = (role: Role) =>
      ({
        getHandler: () => InventoryController.prototype.findUnits,
        getClass: () => InventoryController,
        switchToHttp: () => ({
          getRequest: () => ({ user: { id: 'user-1', role } }),
        }),
      }) as unknown as ExecutionContext;

    expect(guard.canActivate(context(Role.WAREHOUSE))).toBe(true);
    expect(guard.canActivate(context(Role.ADMIN))).toBe(true);
    expect(guard.canActivate(context(Role.MANAGER))).toBe(false);
    expect(guard.canActivate(context(Role.USER))).toBe(false);
  });

  it('keeps warehouse creation admin-only in the role guard', () => {
    const guard = new RolesGuard(new Reflector());
    const context = (role: Role) =>
      ({
        getHandler: () => InventoryController.prototype.createWarehouse,
        getClass: () => InventoryController,
        switchToHttp: () => ({
          getRequest: () => ({ user: { id: 'user-1', role } }),
        }),
      }) as unknown as ExecutionContext;

    expect(guard.canActivate(context(Role.ADMIN))).toBe(true);
    expect(guard.canActivate(context(Role.WAREHOUSE))).toBe(false);
  });
});
