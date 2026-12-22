import {
  BadRequestException,
  Logger,
  UnauthorizedException,
  type ArgumentsHost,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpExceptionFilter } from './http-exception.filter.js';

describe('HttpExceptionFilter', () => {
  const request = { method: 'PATCH', url: '/products/test-product' };
  const response = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;
  const internalDetail = 'Internal database detail';
  const clientVersion = Prisma.prismaVersion.client;
  let filter: HttpExceptionFilter;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    filter = new HttpExceptionFilter();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function expectResponse(status: number, message: string | string[]) {
    expect(response.status).toHaveBeenCalledExactlyOnceWith(status);
    expect(response.json).toHaveBeenCalledExactlyOnceWith({
      statusCode: status,
      message,
      path: request.url,
      timestamp: expect.any(String),
    });
  }

  it('maps Prisma input validation to a safe HTTP 400', () => {
    filter.catch(
      new Prisma.PrismaClientValidationError(internalDetail, { clientVersion }),
      host,
    );

    expectResponse(400, 'Invalid request data');
    expect(Logger.prototype.error).not.toHaveBeenCalled();
  });

  it('preserves Nest HTTP exceptions and validation messages', () => {
    const messages = ['name must be a string'];
    filter.catch(new BadRequestException(messages), host);

    expectResponse(400, messages);
    expect(Logger.prototype.error).not.toHaveBeenCalled();
  });

  it.each([
    ['P2002', 409, 'Unique constraint violation on field: slug'],
    ['P2003', 409, 'Foreign key constraint violation'],
    ['P2025', 404, 'Record not found'],
    ['P2020', 500, 'Database error'],
  ])('preserves the response for %s', (code, status, message) => {
    filter.catch(
      new Prisma.PrismaClientKnownRequestError(internalDetail, {
        code,
        clientVersion,
        meta: { target: ['slug'] },
      }),
      host,
    );

    expectResponse(status, message);
    expect(Logger.prototype.error).toHaveBeenCalledTimes(
      status === 500 ? 1 : 0,
    );
  });

  it('passes a machine-readable code through', () => {
    filter.catch(
      new UnauthorizedException({
        message: 'Google sign-in failed',
        code: 'GOOGLE_LINK_PASSWORD_REQUIRED',
        internal: 'not exposed',
      }),
      host,
    );

    expect(response.json).toHaveBeenCalledExactlyOnceWith({
      statusCode: 401,
      message: 'Google sign-in failed',
      code: 'GOOGLE_LINK_PASSWORD_REQUIRED',
      path: request.url,
      timestamp: expect.any(String),
    });
  });

  it('returns a generic HTTP 500 and logs an unexpected error', () => {
    const error = new Error(internalDetail);
    filter.catch(error, host);

    expectResponse(500, 'Internal server error');
    expect(Logger.prototype.error).toHaveBeenCalledExactlyOnceWith(
      `[PATCH] ${request.url} - Status: 500`,
      error.stack,
    );
  });
});
