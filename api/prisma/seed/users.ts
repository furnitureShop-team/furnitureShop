import type { Prisma } from '@prisma/client';
import { fixture } from './helpers.ts';

export async function seedUsers(
  db: Prisma.TransactionClient,
  demoPasswordHash: string,
): Promise<void> {
  await db.user.upsert(
    fixture('user', {
      email: 'buyer@example.test',
      username: 'demo_buyer',
      displayName: 'Demo Customer',
      password: demoPasswordHash,
      phone: '+996000000001',
      role: 'USER',
      userType: 'INDIVIDUAL',
    }),
  );

  await db.user.upsert(
    fixture('company', {
      email: 'company@example.test',
      username: 'demo_company',
      displayName: 'Demo Company',
      password: demoPasswordHash,
      phone: '+996000000002',
      role: 'USER',
      userType: 'COMPANY',
      companyName: 'Demo Furniture Company',
      inn: '00000000000000',
      okpo: '00000000',
    }),
  );

  await db.user.upsert(
    fixture('manager', {
      email: 'manager@example.test',
      username: 'demo_manager',
      displayName: 'Demo Manager',
      password: demoPasswordHash,
      phone: '+996000000003',
      role: 'MANAGER',
      userType: 'INDIVIDUAL',
    }),
  );

  await db.user.upsert(
    fixture('warehouse', {
      email: 'warehouse@example.test',
      username: 'demo_warehouse',
      displayName: 'Demo Warehouse Staff',
      password: demoPasswordHash,
      phone: '+996000000005',
      role: 'WAREHOUSE',
      userType: 'INDIVIDUAL',
    }),
  );
}
