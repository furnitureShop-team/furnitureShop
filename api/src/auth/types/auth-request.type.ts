import type { Request } from 'express';
import type { Role } from '@prisma/client';

export type AuthRequest = Request & {
  user?: {
    id: string;
    role: Role;
  };
};
