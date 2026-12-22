import { Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { SSR_CATALOG } from '../decorators/ssr-catalog.decorator.js';

export function validateSsrCatalogSecret(value: unknown): void {
  if (value === undefined || value === '') return;
  if (
    typeof value !== 'string' ||
    value !== value.trim() ||
    Buffer.byteLength(value) < 32
  ) {
    throw new Error(
      'SSR_CATALOG_SECRET must contain at least 32 bytes without surrounding whitespace',
    );
  }
}

@Injectable()
export class CatalogThrottlerGuard extends ThrottlerGuard {
  private ssrSecret = '';

  override async onModuleInit(): Promise<void> {
    validateSsrCatalogSecret(process.env.SSR_CATALOG_SECRET);
    this.ssrSecret = process.env.SSR_CATALOG_SECRET ?? '';
    await super.onModuleInit();
  }

  protected override async handleRequest(
    props: ThrottlerRequest,
  ): Promise<boolean> {
    if (!this.reflector.get<boolean>(SSR_CATALOG, props.context.getHandler())) {
      return super.handleRequest(props);
    }

    return super.handleRequest({
      ...props,
      getTracker: async (req, context) => {
        const secret: unknown = req.headers['x-ssr-catalog-secret'];
        const ip: unknown = req.headers['x-ssr-client-ip'];
        if (
          req.method === 'GET' &&
          this.ssrSecret &&
          typeof secret === 'string' &&
          typeof ip === 'string' &&
          isIP(ip) &&
          Buffer.byteLength(secret) === Buffer.byteLength(this.ssrSecret) &&
          timingSafeEqual(Buffer.from(secret), Buffer.from(this.ssrSecret))
        ) {
          // Retain the library's IPv4/IPv6 normalization and all quota handling.
          return `ssr:${await super.getTracker({ ip })}`;
        }
        return props.getTracker(req, context);
      },
    });
  }
}
